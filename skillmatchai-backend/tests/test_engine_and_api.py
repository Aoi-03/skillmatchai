from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

# Ensure backend root is importable
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from api import routes, storage  # noqa: E402
from api.ml_engine import get_embedding_engine, solve_optimal_allocation  # noqa: E402
from api.schemas import (  # noqa: E402
    AllocationRequest,
    LockedAssignment,
    ScoringSettings,
    Task,
    Volunteer,
)
from api.service import run_allocation  # noqa: E402
from config import settings  # noqa: E402
from main import app  # noqa: E402


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    db_file = tmp_path / "test_skillmatch.db"
    monkeypatch.setattr(settings, "database_path", str(db_file))
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "groq_api_key", "")
    monkeypatch.setattr(settings, "api_auth_key", "")
    monkeypatch.setattr(settings, "twilio_account_sid", "")
    monkeypatch.setattr(settings, "twilio_auth_token", "")
    monkeypatch.setattr(settings, "twilio_from_number", "")
    monkeypatch.setattr(settings, "bland_api_key", "")
    monkeypatch.setattr(settings, "rate_limit_requests", 100)
    monkeypatch.setattr(settings, "base_retry_delay_seconds", 0.01)
    routes.clear_rate_limits()
    get_embedding_engine().clear_cache()
    storage.init_db()
    yield


def _sample_volunteers() -> list[Volunteer]:
    return [
        Volunteer(
            id="vol-1",
            name="Dr. Sarah Chen",
            skills=["Medical", "Data Analysis", "Public Health"],
            availability="available",
            experience_level="Expert",
            location="San Francisco, CA",
            languages=["English", "Mandarin"],
            success_rate=96.0,
        ),
        Volunteer(
            id="vol-2",
            name="Priya Patel",
            skills=["Python", "Software Engineering", "Teaching"],
            availability="available",
            experience_level="Senior",
            location="Austin, TX",
            languages=["English"],
            success_rate=91.0,
        ),
        Volunteer(
            id="vol-3",
            name="Kofi Mensah",
            skills=["Grant Writing", "Nonprofit Compliance", "Research"],
            availability="on-leave",
            experience_level="Senior",
            location="Washington, DC",
            languages=["English"],
            success_rate=89.0,
        ),
        Volunteer(
            id="vol-4",
            name="Nadia Osei",
            skills=["IT Support", "Hardware", "Windows"],
            availability="available",
            experience_level="Junior",
            location="Atlanta, GA",
            languages=["English"],
            success_rate=70.0,
        ),
    ]


def _sample_tasks() -> list[Task]:
    return [
        Task(
            id="task-1",
            title="Community Health Survey",
            required_skills=["Medical", "Data Analysis"],
            urgency_level="High",
            category="Healthcare",
            location="San Francisco, CA",
        ),
        Task(
            id="task-2",
            title="Youth Coding Workshop",
            required_skills=["Python", "Teaching"],
            urgency_level="Medium",
            category="Education",
            location="Remote",
        ),
        Task(
            id="task-3",
            title="Grant Writing Support",
            required_skills=["Grant Writing", "Nonprofit Compliance"],
            urgency_level="Critical",
            category="Administration",
            location="Remote",
        ),
    ]


def test_schema_validation_rejects_empty_inputs():
    with pytest.raises(ValueError):
        Volunteer(id="v1", name="Test", skills=["   "], availability="available")

    with pytest.raises(ValueError):
        Task(id="t1", title="Test", required_skills=[], urgency_level="High")

    with pytest.raises(ValueError):
        AllocationRequest(volunteers=[], tasks=_sample_tasks())


@pytest.mark.asyncio
async def test_optimal_solver_respects_availability_and_threshold():
    vols = _sample_volunteers()
    tasks = _sample_tasks()
    scoring = ScoringSettings(strict_availability=True, min_feasible_score=40)

    out = await solve_optimal_allocation(vols, tasks, scoring)
    by_task = {m.task_id: m for m in out.matches}

    assert by_task["task-1"].volunteer_id == "vol-1"
    assert by_task["task-2"].volunteer_id == "vol-2"
    # vol-3 (Grant Writer) is on-leave, and vol-4 (IT Support) does not match Grant Writing
    assert by_task["task-3"].volunteer_id == "unassigned"
    assert by_task["task-3"].confidence_score == 0
    assert by_task["task-3"].status == "unmatched"

    # Strict 1-to-1 uniqueness across matched volunteers
    assigned_vols = [m.volunteer_id for m in out.matches if m.volunteer_id != "unassigned"]
    assert len(assigned_vols) == len(set(assigned_vols))


@pytest.mark.asyncio
async def test_solver_prioritizes_critical_task_in_contention():
    vols = [
        Volunteer(
            id="vol-expert",
            name="Only Expert",
            skills=["Emergency", "Logistics", "First Aid"],
            availability="available",
        )
    ]
    tasks = [
        Task(
            id="task-low",
            title="Routine Supply Check",
            required_skills=["Logistics", "First Aid"],
            urgency_level="Low",
        ),
        Task(
            id="task-crit",
            title="Disaster Response Dispatch",
            required_skills=["Logistics", "First Aid"],
            urgency_level="Critical",
        ),
    ]
    out = await solve_optimal_allocation(vols, tasks, ScoringSettings())
    by_task = {m.task_id: m for m in out.matches}

    assert by_task["task-crit"].volunteer_id == "vol-expert"
    assert by_task["task-low"].volunteer_id == "unassigned"


@pytest.mark.asyncio
async def test_solver_honors_locked_assignments_and_capacity():
    vols = [
        Volunteer(
            id="vol-a",
            name="Alice",
            skills=["Python", "Teaching"],
            availability="available",
            max_tasks=2,
        ),
        Volunteer(
            id="vol-b",
            name="Bob",
            skills=["Accounting", "Excel"],
            availability="available",
            max_tasks=1,
        ),
    ]
    tasks = [
        Task(id="t1", title="Coding Class", required_skills=["Python"], urgency_level="High"),
        Task(id="t2", title="Mentoring", required_skills=["Teaching"], urgency_level="Medium"),
        Task(id="t3", title="Bookkeeping", required_skills=["Accounting"], urgency_level="High"),
    ]
    locks = [LockedAssignment(task_id="t3", volunteer_id="vol-b")]
    out = await solve_optimal_allocation(vols, tasks, ScoringSettings(), locked_assignments=locks)
    by_task = {m.task_id: m for m in out.matches}

    assert by_task["t3"].volunteer_id == "vol-b"
    assert by_task["t3"].is_locked is True
    assert by_task["t3"].status == "confirmed"
    assert by_task["t1"].volunteer_id == "vol-a"
    assert by_task["t2"].volunteer_id == "vol-a"


@pytest.mark.asyncio
async def test_solver_enforces_strict_location_and_language():
    vols = [
        Volunteer(
            id="v-ny",
            name="NY Volunteer",
            skills=["Legal", "Advocacy"],
            availability="available",
            location="New York, NY",
            languages=["English", "Spanish"],
        )
    ]
    tasks = [
        Task(
            id="t-la",
            title="LA Clinic",
            required_skills=["Legal", "Advocacy"],
            urgency_level="High",
            location="Los Angeles, CA",
            required_languages=["Spanish"],
        )
    ]
    strict_out = await solve_optimal_allocation(
        vols, tasks, ScoringSettings(strict_location=True)
    )
    assert strict_out.matches[0].volunteer_id == "unassigned"

    flex_out = await solve_optimal_allocation(
        vols, tasks, ScoringSettings(strict_location=False)
    )
    assert flex_out.matches[0].volunteer_id == "v-ny"


@pytest.mark.asyncio
async def test_gemini_reasoning_uses_header_and_hides_pii(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")

    captured_requests: list[tuple[str, dict, dict]] = []

    async def fake_post(url: str, json: dict | None = None, headers: dict | None = None):
        captured_requests.append((url, json or {}, headers or {}))
        if "batchEmbedContents" in url:
            req_count = len((json or {}).get("requests", []))
            return httpx.Response(
                200,
                json={"embeddings": [{"values": [0.1] * 768} for _ in range(req_count)]},
                request=httpx.Request("POST", url),
            )
        return httpx.Response(
            200,
            json={
                "steps": [
                    {
                        "type": "model_output",
                        "content": [
                            {
                                "type": "text",
                                "text": '{"reasons": [{"task_id": "task-1", "allocation_reasoning": "Medical and Data Analysis match verified."}]}',
                            }
                        ],
                    }
                ]
            },
            request=httpx.Request("POST", url),
        )

    mock_client = AsyncMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(side_effect=fake_post)

    req = AllocationRequest(
        volunteers=[_sample_volunteers()[0]],
        tasks=[_sample_tasks()[0]],
    )
    res = await run_allocation(req, http_client=mock_client)

    assert res.diagnostics.reasoning_provider == settings.gemini_model
    assert res.allocations[0].allocation_reasoning == "Medical and Data Analysis match verified."

    # Verify API key is in header, NOT query string, and volunteer PII name is omitted
    for url, body, headers in captured_requests:
        assert "fake-gemini-key" not in url
        assert headers.get("x-goog-api-key") == "fake-gemini-key"
        assert "Dr. Sarah Chen" not in json.dumps(body)


@pytest.mark.asyncio
async def test_gemini_retry_and_groq_fallback(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")
    monkeypatch.setattr(settings, "groq_api_key", "fake-groq-key")
    monkeypatch.setattr(settings, "max_retries", 2)

    calls: list[str] = []

    async def fake_post(url: str, json: dict | None = None, headers: dict | None = None):
        calls.append(url)
        if "batchEmbedContents" in url:
            return httpx.Response(503, json={"error": "busy"}, request=httpx.Request("POST", url))
        if "generativelanguage.googleapis.com" in url:
            return httpx.Response(429, json={"error": "rate limit"}, request=httpx.Request("POST", url))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '{"reasons": [{"task_id": "task-1", "allocation_reasoning": "Fallback Groq explanation."}]}'
                        }
                    }
                ]
            },
            request=httpx.Request("POST", url),
        )

    mock_client = AsyncMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(side_effect=fake_post)

    req = AllocationRequest(
        volunteers=[_sample_volunteers()[0]],
        tasks=[_sample_tasks()[0]],
    )
    res = await run_allocation(req, http_client=mock_client)

    assert res.diagnostics.embedding_provider == "local-semantic-projection-768"
    assert res.diagnostics.reasoning_provider == f"groq/{settings.groq_model}"
    assert res.allocations[0].allocation_reasoning == "Fallback Groq explanation."
    assert any("groq.com" in u for u in calls)


@pytest.mark.asyncio
async def test_batch_chunking_for_large_rosters(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")
    llm_batch_calls = 0

    async def fake_post(url: str, json: dict | None = None, headers: dict | None = None):
        nonlocal llm_batch_calls
        if "batchEmbedContents" in url:
            req_count = len((json or {}).get("requests", []))
            return httpx.Response(
                200,
                json={"embeddings": [{"values": [0.05] * 768} for _ in range(req_count)]},
                request=httpx.Request("POST", url),
            )
        llm_batch_calls += 1
        items = json_loads_input((json or {}).get("input", "{}"))
        reasons = [
            {
                "task_id": it["task_id"],
                "allocation_reasoning": f"Chunked reason for {it['task_id']}",
            }
            for it in items
        ]
        return httpx.Response(
            200,
            json={
                "steps": [
                    {
                        "type": "model_output",
                        "content": [{"type": "text", "text": json.dumps({"reasons": reasons})}],
                    }
                ]
            },
            request=httpx.Request("POST", url),
        )

    mock_client = AsyncMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(side_effect=fake_post)

    vols = [
        Volunteer(
            id=f"v-{i}",
            name=f"Vol {i}",
            skills=[f"Skill{i}", "Communication"],
            availability="available",
        )
        for i in range(45)
    ]
    tasks = [
        Task(
            id=f"t-{i}",
            title=f"Task {i}",
            required_skills=[f"Skill{i}"],
            urgency_level="Medium",
        )
        for i in range(45)
    ]
    res = await run_allocation(AllocationRequest(volunteers=vols, tasks=tasks), http_client=mock_client)

    assert len(res.allocations) == 45
    assert llm_batch_calls == 3  # 20 + 20 + 5


def json_loads_input(raw: str) -> list[dict]:
    return json.loads(raw).get("items", [])


def test_api_endpoints_crud_persistence_override_and_stream():
    with TestClient(app) as client:
        root_resp = client.get("/")
        assert root_resp.status_code == 200
        assert root_resp.json()["status"] == "ok"
        assert client.get("/health").status_code == 200
        assert client.get("/api/v1/health").status_code == 200
        status_resp = client.get("/api/v1/providers/status")
        assert status_resp.status_code == 200
        assert status_resp.json()["embedding_dim"] == 768

        payload = {
            "volunteers": [v.model_dump() for v in _sample_volunteers()],
            "tasks": [t.model_dump() for t in _sample_tasks()],
        }

        opt_resp = client.post("/api/v1/optimize-allocation", json=payload)
        assert opt_resp.status_code == 200
        data = opt_resp.json()
        assert len(data["allocations"]) == 3
        assert data["diagnostics"]["solver"] == "scipy.optimize.linear_sum_assignment"

        # History & CRUD persistence
        assert len(client.get("/api/v1/runs").json()) == 1
        assert client.get("/api/v1/runs/latest").json()["run_id"] == data["run_id"]
        detail_resp = client.get(f"/api/v1/runs/{data['run_id']}")
        assert detail_resp.status_code == 200
        assert len(detail_resp.json()["volunteers"]) == 4
        assert len(detail_resp.json()["tasks"]) == 3
        assert len(client.get("/api/v1/volunteers").json()) == 4
        assert len(client.get("/api/v1/tasks").json()) == 3

        # Manual override
        override_resp = client.patch(
            "/api/v1/allocations/task-3",
            json={"volunteer_id": "vol-4", "is_locked": True, "reason": "Emergency override"},
        )
        assert override_resp.status_code == 200
        overridden = {a["task_id"]: a for a in override_resp.json()["allocations"]}
        assert overridden["task-3"]["volunteer_id"] == "vol-4"
        assert overridden["task-3"]["is_locked"] is True

        # Settings CRUD
        new_settings = {
            "campaign_name": "Winter Relief 2026",
            "skill_weight": 0.7,
            "urgency_weight": 0.2,
            "operational_weight": 0.1,
            "matched_threshold": 80,
            "min_feasible_score": 40,
            "strict_availability": True,
            "strict_location": False,
            "use_llm_reasoning": False,
        }
        put_set = client.put("/api/v1/settings", json=new_settings)
        assert put_set.status_code == 200
        assert client.get("/api/v1/settings").json()["campaign_name"] == "Winter Relief 2026"

        # SSE stream endpoint
        with client.stream("POST", "/api/v1/optimize-allocation/stream", json=payload) as stream:
            assert stream.status_code == 200
            events = [
                json.loads(line[6:])
                for line in stream.iter_lines()
                if line.startswith("data: ")
            ]
        stages = [e.get("stage") for e in events if e.get("type") == "stage"]
        assert "ingest" in stages
        assert "embed" in stages
        assert "solve" in stages
        assert any(e.get("type") == "complete" for e in events)

        runs_after = client.get("/api/v1/runs").json()
        assert len(runs_after) == 2
        del_resp = client.delete(f"/api/v1/runs/{runs_after[0]['run_id']}")
        assert del_resp.status_code == 200
        assert len(client.get("/api/v1/runs").json()) == 1


def test_api_auth_and_rate_limit(monkeypatch):
    monkeypatch.setattr(settings, "api_auth_key", "secret-token-123")
    monkeypatch.setattr(settings, "rate_limit_requests", 2)

    with TestClient(app) as client:
        assert client.get("/api/v1/providers/status").status_code == 401
        assert (
            client.get(
                "/api/v1/providers/status",
                headers={"Authorization": "Bearer secret-token-123"},
            ).status_code
            == 200
        )

        payload = {
            "volunteers": [_sample_volunteers()[0].model_dump()],
            "tasks": [_sample_tasks()[0].model_dump()],
        }
        headers = {"X-API-Key": "secret-token-123"}
        assert client.post("/api/v1/optimize-allocation", json=payload, headers=headers).status_code == 200
        assert client.post("/api/v1/optimize-allocation", json=payload, headers=headers).status_code == 200
        assert client.post("/api/v1/optimize-allocation", json=payload, headers=headers).status_code == 429


def test_volunteer_phone_validation_and_calling_agent_priority():
    with pytest.raises(ValueError):
        Volunteer(
            id="bad-phone",
            name="Bad Phone",
            skills=["Medical"],
            phone_number="123",
        )

    v_ok = Volunteer(
        id="ok-phone",
        name="Dr. Sarah Chen",
        skills=["Medical", "First Aid"],
        phone_number="+1 (415) 555-0199",
    )
    assert v_ok.phone_number == "+14155550199"

    with TestClient(app) as client:
        vols = [
            Volunteer(
                id="v-crit",
                name="Alice Medic",
                skills=["Medical", "First Aid"],
                availability="available",
                phone_number="+14155550101",
            ).model_dump(),
            Volunteer(
                id="v-low",
                name="Bob Tech",
                skills=["Python", "IT Support"],
                availability="available",
                phone_number="+14155550102",
            ).model_dump(),
            Volunteer(
                id="v-nophone",
                name="No Phone Vol",
                skills=["Logistics"],
                availability="available",
            ).model_dump(),
        ]
        tasks = [
            Task(
                id="t-low",
                title="IT Setup",
                required_skills=["Python", "IT Support"],
                urgency_level="Low",
            ).model_dump(),
            Task(
                id="t-crit",
                title="Emergency Triage",
                required_skills=["Medical", "First Aid"],
                urgency_level="Critical",
            ).model_dump(),
            Task(
                id="t-log",
                title="Supply Drop",
                required_skills=["Logistics"],
                urgency_level="High",
            ).model_dump(),
        ]
        assert client.post("/api/v1/optimize-allocation", json={"volunteers": vols, "tasks": tasks}).status_code == 200

        # Minor severity only dials Critical tasks
        minor_disp = client.post(
            "/api/v1/calling-agent/dispatch",
            json={"disaster_severity": "Minor", "disaster_name": "Local Storm"},
        )
        assert minor_disp.status_code == 200
        minor_data = minor_disp.json()
        assert minor_data["dispatched_count"] == 1
        by_task_minor = {c["task_id"]: c for c in minor_data["calls"]}
        assert by_task_minor["t-crit"]["status"] == "ringing"
        assert by_task_minor["t-low"]["status"] == "skipped_threshold"
        assert by_task_minor["t-log"]["status"] == "skipped_no_phone"

        # Catastrophic severity dials Critical before High before Low in priority rank order
        cat_disp = client.post(
            "/api/v1/calling-agent/dispatch",
            json={"disaster_severity": "Catastrophic", "disaster_name": "Major Earthquake"},
        )
        assert cat_disp.status_code == 200
        cat_calls = cat_disp.json()["calls"]
        assert cat_calls[0]["task_id"] == "t-crit"
        assert cat_calls[0]["priority_rank"] == 1
        assert cat_calls[1]["task_id"] == "t-log"
        assert cat_calls[2]["task_id"] == "t-low"
        assert cat_calls[2]["status"] == "ringing"

        # Acknowledge & Twilio gather webhook
        call_id = cat_calls[0]["call_id"]
        ack_resp = client.post(
            f"/api/v1/calling-agent/logs/{call_id}/acknowledge",
            json={"decision": "confirmed", "dtmf_digit": "1"},
        )
        assert ack_resp.status_code == 200
        assert ack_resp.json()["status"] == "confirmed"

        call_id_2 = cat_calls[2]["call_id"]
        twiml_resp = client.post(
            f"/api/v1/calling-agent/gather/{call_id_2}",
            content="Digits=2",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        assert twiml_resp.status_code == 200
        assert "<Response>" in twiml_resp.text
        logs_map = {c["call_id"]: c for c in client.get("/api/v1/calling-agent/logs").json()}
        assert logs_map[call_id_2]["status"] == "declined"


@pytest.mark.asyncio
async def test_twilio_voice_dispatch_when_configured(monkeypatch):
    from api.calling_agent import dispatch_priority_calls
    from api.schemas import CallDispatchRequest

    monkeypatch.setattr(settings, "twilio_account_sid", "AC123456")
    monkeypatch.setattr(settings, "twilio_auth_token", "auth_tok")
    monkeypatch.setattr(settings, "twilio_from_number", "+15550009999")

    vols = [
        Volunteer(
            id="v1",
            name="Alice Medic",
            skills=["Medical"],
            availability="available",
            phone_number="+14155550101",
        )
    ]
    tasks = [
        Task(
            id="t1",
            title="Emergency Clinic",
            required_skills=["Medical"],
            urgency_level="Critical",
        )
    ]
    req = AllocationRequest(volunteers=vols, tasks=tasks)
    opt_res = await run_allocation(req)
    storage.replace_volunteers(vols)
    storage.replace_tasks(tasks)
    storage.save_run(opt_res, vols, tasks)

    captured: list[tuple[str, dict]] = []

    async def fake_post(url: str, auth=None, data: dict | None = None, **kwargs):
        captured.append((url, data or {}))
        return httpx.Response(
            201,
            json={"sid": "CA999888777"},
            request=httpx.Request("POST", url),
        )

    mock_client = AsyncMock(spec=httpx.AsyncClient)
    mock_client.post = AsyncMock(side_effect=fake_post)

    disp = await dispatch_priority_calls(
        CallDispatchRequest(
            run_id=opt_res.run_id,
            disaster_severity="Catastrophic",
            disaster_name="Flood Alert",
            use_ai_script=False,
        ),
        http_client=mock_client,
    )
    assert disp.provider == "twilio-voice"
    assert disp.dispatched_count == 1
    assert disp.calls[0].status == "dialing"
    assert disp.calls[0].external_call_sid == "CA999888777"
    assert "api.twilio.com" in captured[0][0]
    assert captured[0][1]["To"] == "+14155550101"


@pytest.mark.asyncio
async def test_bland_ai_dispatch_and_webhook_confirmation(monkeypatch):
    from fastapi.testclient import TestClient
    from api.calling_agent import dispatch_priority_calls
    from api.schemas import CallDispatchRequest
    from main import app

    monkeypatch.setattr(settings, "bland_api_key", "bland-test-key-123")

    vols = [
        Volunteer(
            id="v_bland",
            name="Rohan Rescue",
            skills=["Medical"],
            availability="available",
            phone_number="+919876543210",
        )
    ]
    tasks = [
        Task(
            id="t_bland",
            title="Coastal Triage",
            required_skills=["Medical"],
            urgency_level="Critical",
        )
    ]
    req = AllocationRequest(volunteers=vols, tasks=tasks)
    opt_res = await run_allocation(req)
    storage.replace_volunteers(vols)
    storage.replace_tasks(tasks)
    storage.save_run(opt_res, vols, tasks)

    captured: list[tuple[str, dict, dict]] = []

    async def fake_bland_post(self, url: str, headers=None, json=None, **kwargs):
        captured.append((url, headers or {}, json or {}))
        return httpx.Response(
            200,
            json={"status": "success", "call_id": "bland-call-123"},
            request=httpx.Request("POST", url),
        )

    with monkeypatch.context() as mp:
        mp.setattr(httpx.AsyncClient, "post", fake_bland_post)
        disp = await dispatch_priority_calls(
            CallDispatchRequest(
                run_id=opt_res.run_id,
                disaster_severity="Catastrophic",
                disaster_name="Cyclone Alert",
                use_ai_script=False,
            ),
        )

    assert disp.provider == "bland-ai"
    assert disp.dispatched_count == 1
    assert disp.calls[0].status == "dialing"
    assert disp.calls[0].external_call_sid == "bland-call-123"
    assert len(captured) == 1
    assert captured[0][0] == "https://api.bland.ai/v1/calls"
    assert captured[0][1]["Authorization"] == "bland-test-key-123"
    assert captured[0][2]["phone_number"] == "+919876543210"

    client = TestClient(app)
    webhook_resp = client.post(
        f"/api/v1/calling-agent/bland-webhook/{disp.calls[0].call_id}",
        json={"summary": "Yes, I confirm deployment"},
    )
    assert webhook_resp.status_code == 200
    assert webhook_resp.json()["received"] is True
    updated = storage.get_call_log(disp.calls[0].call_id)
    assert updated is not None
    assert updated.status == "confirmed"
    assert updated.dtmf_response == "voice-yes"
