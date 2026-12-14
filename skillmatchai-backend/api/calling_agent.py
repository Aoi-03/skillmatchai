"""Priority-ordered emergency calling agent with Twilio Voice + AI script + simulator."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import AsyncGenerator
from xml.sax.saxutils import escape as xml_escape

import httpx

from config import settings
from . import storage
from .schemas import (
    AllocationItem,
    AllocationResponse,
    CallAcknowledgeRequest,
    CallDispatchRequest,
    CallDispatchResponse,
    CallLogItem,
    CallStatus,
    DisasterSeverity,
    Task,
    UrgencyLevel,
    Volunteer,
)
from .service import _post_with_retries, _extract_interactions_text, _sanitize_json_object

logger = logging.getLogger("skillmatch.calling")

GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1/interactions"

SEVERITY_SCORE: dict[DisasterSeverity, float] = {
    "Catastrophic": 400.0,
    "Severe": 300.0,
    "Moderate": 200.0,
    "Minor": 100.0,
}

SEVERITY_ALLOWED_URGENCIES: dict[DisasterSeverity, set[UrgencyLevel]] = {
    "Catastrophic": {"Critical", "High", "Medium", "Low"},
    "Severe": {"Critical", "High", "Medium"},
    "Moderate": {"Critical", "High"},
    "Minor": {"Critical"},
}

URGENCY_SCORE: dict[UrgencyLevel, float] = {
    "Critical": 400.0,
    "High": 300.0,
    "Medium": 200.0,
    "Low": 100.0,
}

SCRIPT_SYSTEM_INSTRUCTION = (
    "You are an emergency volunteer dispatch voice agent. "
    "Generate concise, calm, authoritative voice alert scripts (max 45 words each) "
    "suitable for text-to-speech phone alerts. "
    "Include the disaster severity, task title, urgency level, and ask the volunteer to "
    "press 1 to confirm deployment or press 2 if unavailable. "
    "Return JSON: {\"scripts\": [{\"task_id\": \"...\", \"script\": \"...\"}]}."
)

SCRIPT_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "scripts": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "string"},
                    "script": {"type": "string"},
                },
                "required": ["task_id", "script"],
            },
        }
    },
    "required": ["scripts"],
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _deterministic_voice_script(
    disaster_name: str,
    severity: DisasterSeverity,
    task: Task,
    volunteer: Volunteer,
    alloc: AllocationItem,
) -> str:
    first_name = volunteer.name.split()[0] if volunteer.name else "Volunteer"
    loc_text = f" in {task.location}" if task.location else ""
    skills_text = (
        ", ".join(alloc.matched_skills[:2])
        if alloc.matched_skills
        else ", ".join(task.required_skills[:2])
    )
    return (
        f"Hello {first_name}, this is the SkillMatch {severity} alert for {disaster_name}. "
        f"You are priority-matched for {task.urgency_level}-urgency task {task.title}{loc_text} "
        f"using your {skills_text} skills. "
        f"Press 1 to confirm immediate deployment, or press 2 if unavailable."
    )


async def _generate_ai_voice_scripts(
    candidates: list[tuple[AllocationItem, Task, Volunteer]],
    disaster_name: str,
    severity: DisasterSeverity,
    client: httpx.AsyncClient,
) -> dict[str, str]:
    """Optionally upgrades scripts via Gemini without sending volunteer phone/name PII."""
    if not candidates or not settings.gemini_api_key:
        return {}

    payload = {
        "disaster_name": disaster_name,
        "disaster_severity": severity,
        "assignments": [
            {
                "task_id": task.id,
                "task_title": task.title,
                "urgency_level": task.urgency_level,
                "location": task.location,
                "matched_skills": alloc.matched_skills or task.required_skills,
            }
            for alloc, task, _vol in candidates[:20]
        ],
    }
    headers = {
        "x-goog-api-key": settings.gemini_api_key,
        "Api-Revision": "2026-05-20",
        "Content-Type": "application/json",
    }
    body = {
        "model": settings.gemini_model,
        "system_instruction": SCRIPT_SYSTEM_INSTRUCTION,
        "input": json.dumps(payload, ensure_ascii=False),
        "generation_config": {"thinking_level": "low", "max_output_tokens": 32768},
        "response_format": SCRIPT_JSON_SCHEMA,
        "store": False,
    }
    data = await _post_with_retries(client, GEMINI_INTERACTIONS_URL, headers, body, "Gemini-Voice")
    if not data:
        return {}
    try:
        raw_text = _extract_interactions_text(data)
        parsed = _sanitize_json_object(raw_text)
        return {
            item["task_id"]: item["script"].strip()
            for item in parsed.get("scripts", [])
            if item.get("task_id") and item.get("script")
        }
    except Exception:
        return {}


def build_twiml_response(script: str, gather_action_url: str | None = None) -> str:
    safe_script = xml_escape(script)
    if gather_action_url:
        safe_url = xml_escape(gather_action_url)
        return (
            '<?xml version="1.0" encoding="UTF-8"?>'
            "<Response>"
            f'<Gather numDigits="1" timeout="10" action="{safe_url}" method="POST">'
            f'<Say voice="Polly.Joanna">{safe_script}</Say>'
            "</Gather>"
            '<Say voice="Polly.Joanna">No input received. Coordinator will follow up. Goodbye.</Say>'
            "</Response>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        "<Response>"
        f'<Say voice="Polly.Joanna">{safe_script}</Say>'
        "</Response>"
    )


async def _place_twilio_call(
    to_number: str,
    script: str,
    call_id: str,
    client: httpx.AsyncClient,
) -> tuple[CallStatus, str | None, str | None]:
    """Places a live Twilio Voice call via REST API; returns (status, sid, error_detail)."""
    sid = settings.twilio_account_sid.strip()
    token = settings.twilio_auth_token.strip()
    from_number = settings.twilio_from_number.strip()

    gather_url = (
        f"{settings.calling_public_base_url.rstrip('/')}/api/v1/calling-agent/gather/{call_id}"
        if settings.calling_public_base_url.strip()
        else None
    )
    twiml = build_twiml_response(script, gather_url)
    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Calls.json"

    try:
        resp = await client.post(
            url,
            auth=(sid, token),
            data={"To": to_number, "From": from_number, "Twiml": twiml},
        )
        if resp.status_code >= 400:
            return "failed", None, f"Twilio HTTP {resp.status_code}: {resp.text[:200]}"
        payload = resp.json()
        return "dialing", payload.get("sid"), None
    except Exception as exc:
        return "failed", None, str(exc)


BLAND_CALLS_URL = "https://api.bland.ai/v1/calls"


async def _place_bland_call(
    to_number: str,
    script: str,
    call_id: str,
    client: httpx.AsyncClient,
) -> tuple[CallStatus, str | None, str | None]:
    """Places an outbound AI voice call via Bland AI REST API."""
    api_key = settings.bland_api_key.strip()
    body: dict[str, object] = {
        "phone_number": to_number,
        "task": (
            f"Deliver this urgent disaster volunteer dispatch alert clearly and ask the volunteer "
            f"to confirm or decline deployment: {script}"
        ),
        "first_sentence": script,
        "wait_for_greeting": True,
        "record": False,
        "metadata": {"skillmatch_call_id": call_id},
    }
    if settings.calling_public_base_url.strip():
        body["webhook"] = (
            f"{settings.calling_public_base_url.rstrip('/')}/api/v1/calling-agent/bland-webhook/{call_id}"
        )

    try:
        resp = await client.post(
            BLAND_CALLS_URL,
            headers={"Authorization": api_key, "Content-Type": "application/json"},
            json=body,
        )
        if resp.status_code >= 400:
            return "failed", None, f"Bland HTTP {resp.status_code}: {resp.text[:200]}"
        payload = resp.json()
        return "dialing", payload.get("call_id"), None
    except Exception as exc:
        return "failed", None, str(exc)


def _compute_priority_score(
    severity: DisasterSeverity,
    urgency: UrgencyLevel,
    confidence: int,
    is_locked: bool,
) -> float:
    return round(
        SEVERITY_SCORE[severity]
        + URGENCY_SCORE[urgency]
        + float(confidence)
        + (25.0 if is_locked else 0.0),
        1,
    )


def _resolve_run_and_entities(
    run_id: str | None,
) -> tuple[AllocationResponse | None, list[Volunteer], list[Task]]:
    if run_id:
        detail = storage.get_run_detail(run_id)
        if detail:
            return (
                detail.response,
                detail.volunteers or storage.list_volunteers(),
                detail.tasks or storage.list_tasks(),
            )
        return None, [], []

    latest = storage.get_latest_run()
    if not latest:
        return None, [], []
    detail = storage.get_run_detail(latest.run_id)
    if detail:
        return (
            detail.response,
            detail.volunteers or storage.list_volunteers(),
            detail.tasks or storage.list_tasks(),
        )
    return latest, storage.list_volunteers(), storage.list_tasks()


def _prepare_priority_candidates(
    req: CallDispatchRequest,
    response: AllocationResponse,
    volunteers: list[Volunteer],
    tasks: list[Task],
) -> list[tuple[AllocationItem, Task, Volunteer, float, CallStatus | None]]:
    vol_map = {v.id: v for v in volunteers}
    task_map = {t.id: t for t in tasks}
    allowed_urgencies = SEVERITY_ALLOWED_URGENCIES[req.disaster_severity]
    allow_partial = req.include_partial or req.disaster_severity in ("Catastrophic", "Severe")

    selected_task_ids = set(req.task_ids) if req.task_ids else None
    rows: list[tuple[AllocationItem, Task, Volunteer, float, CallStatus | None]] = []

    for alloc in response.allocations:
        if selected_task_ids is not None and alloc.task_id not in selected_task_ids:
            continue
        if alloc.status == "unmatched" or alloc.volunteer_id == "unassigned":
            continue
        task = task_map.get(alloc.task_id)
        vol = vol_map.get(alloc.volunteer_id)
        if not task or not vol:
            continue

        prio_score = _compute_priority_score(
            req.disaster_severity,
            task.urgency_level,
            alloc.confidence_score,
            alloc.is_locked,
        )

        skip_status: CallStatus | None = None
        if not vol.phone_number:
            skip_status = "skipped_no_phone"
        elif task.urgency_level not in allowed_urgencies and selected_task_ids is None:
            skip_status = "skipped_threshold"
        elif alloc.status == "partial" and not allow_partial and selected_task_ids is None:
            skip_status = "skipped_threshold"

        rows.append((alloc, task, vol, prio_score, skip_status))

    # Sort highest priority first (Catastrophic/Critical/highest confidence)
    rows.sort(key=lambda item: item[3], reverse=True)
    return rows


async def dispatch_priority_calls(
    req: CallDispatchRequest,
    http_client: httpx.AsyncClient | None = None,
) -> CallDispatchResponse:
    response, volunteers, tasks = _resolve_run_and_entities(req.run_id)
    if not response:
        raise ValueError("No optimization run found. Run matchmaking before dispatching calls.")

    ranked = _prepare_priority_candidates(req, response, volunteers, tasks)
    if settings.twilio_configured():
        provider = "twilio-voice"
    elif settings.bland_configured():
        provider = "bland-ai"
    else:
        provider = "ai-voice-simulator"

    eligible_for_ai = [
        (alloc, task, vol) for alloc, task, vol, _score, skip in ranked if skip is None
    ]

    async def _run_calls(client: httpx.AsyncClient) -> CallDispatchResponse:
        ai_scripts: dict[str, str] = {}
        if req.use_ai_script and eligible_for_ai:
            ai_scripts = await _generate_ai_voice_scripts(
                eligible_for_ai, req.disaster_name, req.disaster_severity, client
            )

        now = _utc_now()
        call_items: list[CallLogItem] = []
        dispatched_count = 0
        skipped_count = 0

        for idx, (alloc, task, vol, prio_score, skip_status) in enumerate(ranked, start=1):
            call_id = f"call-{uuid.uuid4().hex[:10]}"
            base_script = _deterministic_voice_script(
                req.disaster_name, req.disaster_severity, task, vol, alloc
            )
            script = ai_scripts.get(task.id, base_script)
            name_parts = (vol.name or "").split()
            volunteer_first = name_parts[0] if name_parts else ""
            if volunteer_first and volunteer_first not in script and task.id in ai_scripts:
                script = f"Hello {volunteer_first}, {script[0].lower()}{script[1:]}"

            ext_sid: str | None = None
            err_detail: str | None = None

            if skip_status is not None:
                status: CallStatus = skip_status
                skipped_count += 1
            elif settings.twilio_configured() and vol.phone_number:
                status, ext_sid, err_detail = await _place_twilio_call(
                    vol.phone_number, script, call_id, client
                )
                if status != "failed":
                    dispatched_count += 1
            elif settings.bland_configured() and vol.phone_number:
                status, ext_sid, err_detail = await _place_bland_call(
                    vol.phone_number, script, call_id, client
                )
                if status != "failed":
                    dispatched_count += 1
            else:
                status = "ringing"
                dispatched_count += 1

            call_items.append(
                CallLogItem(
                    call_id=call_id,
                    run_id=response.run_id,
                    task_id=task.id,
                    task_title=task.title,
                    volunteer_id=vol.id,
                    volunteer_name=vol.name,
                    phone_number=vol.phone_number,
                    disaster_severity=req.disaster_severity,
                    urgency_level=task.urgency_level,
                    priority_rank=idx,
                    priority_score=prio_score,
                    confidence_score=alloc.confidence_score,
                    status=status,
                    provider=provider,
                    script=script,
                    external_call_sid=ext_sid,
                    error_detail=err_detail,
                    created_at=now,
                    updated_at=now,
                )
            )

        storage.save_call_logs(call_items)
        return CallDispatchResponse(
            dispatch_id=f"disp-{uuid.uuid4().hex[:8]}",
            disaster_severity=req.disaster_severity,
            disaster_name=req.disaster_name,
            provider=provider,
            total_queued=len(call_items),
            dispatched_count=dispatched_count,
            skipped_count=skipped_count,
            calls=call_items,
        )

    if http_client is not None:
        return await _run_calls(http_client)
    async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
        return await _run_calls(client)


async def dispatch_priority_calls_stream(
    req: CallDispatchRequest,
    http_client: httpx.AsyncClient | None = None,
) -> AsyncGenerator[str, None]:
    """Streams live priority-ordered calling progress via SSE."""
    try:
        yield f"data: {json.dumps({'type': 'stage', 'message': f'Building {req.disaster_severity} priority call queue...', 'progress': 20})}\n\n"
        result = await dispatch_priority_calls(req, http_client=http_client)
        for idx, call in enumerate(result.calls, start=1):
            pct = min(95, 25 + int((idx / max(1, len(result.calls))) * 70))
            msg = (
                f"#{call.priority_rank} [{call.urgency_level}] {call.volunteer_name} "
                f"({call.phone_number or 'no phone'}) → {call.status}"
            )
            yield f"data: {json.dumps({'type': 'call', 'message': msg, 'progress': pct, 'call': call.model_dump()})}\n\n"
            await asyncio.sleep(0.05)
        yield f"data: {json.dumps({'type': 'complete', 'progress': 100, 'result': result.model_dump()})}\n\n"
    except Exception as exc:
        logger.exception("Calling agent stream failed")
        yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"


def acknowledge_call(
    call_id: str, ack: CallAcknowledgeRequest
) -> CallLogItem | None:
    item = storage.get_call_log(call_id)
    if not item:
        return None

    if ack.decision == "confirmed":
        item.status = "confirmed"
        item.dtmf_response = ack.dtmf_digit or "1"
    elif ack.decision == "declined":
        item.status = "declined"
        item.dtmf_response = ack.dtmf_digit or "2"
    else:
        item.status = "answered"
        item.dtmf_response = ack.dtmf_digit or "none"

    item.updated_at = _utc_now()
    storage.update_call_log(item)
    return item
