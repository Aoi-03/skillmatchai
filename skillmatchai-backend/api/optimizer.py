import math
import re
from dataclasses import dataclass
from .schemas import (
    AllocationItem,
    AssignedMember,
    BackupCandidate,
    FeedbackRule,
    OptimizationOptions,
    ShortageAlert,
    Task,
    Volunteer,
)

# ── Skill normalization & disaster-relief semantic ontology ───────────────────

SKILL_ALIASES: dict[str, str] = {
    "cpr": "cardiopulmonary resuscitation",
    "emt": "emergency medical technician",
    "rn": "nursing",
    "bls": "basic life support",
    "wash": "water sanitation hygiene",
    "gis": "geospatial mapping",
    "py": "python",
    "js": "javascript",
    "ml": "machine learning",
    "ai": "artificial intelligence",
    "nss": "national service scheme relief",
    "ncc": "national cadet corps rescue",
    "phlebotomy": "blood collection",
    "ops": "logistics",
}

SKILL_CLUSTERS: dict[str, set[str]] = {
    "medical_emergency": {
        "medical", "first aid", "triage", "emergency medical technician",
        "cardiopulmonary resuscitation", "basic life support", "nursing",
        "paramedic", "trauma care", "doctor", "mbbs", "healthcare",
        "public health", "pediatrics", "clinical", "patient care",
    },
    "blood_camp": {
        "blood collection", "blood bank", "donor screening", "hemoglobin testing",
        "nursing", "medical", "sterilization", "laboratory", "phlebotomy",
        "health camp", "registration",
    },
    "flood_rescue": {
        "swift water rescue", "swimming", "boat operation", "life saving",
        "flood rescue", "disaster response", "evacuation", "rope rescue",
        "national cadet corps rescue", "search and rescue", "rescue",
        "emergency response",
    },
    "wash_sanitation": {
        "water sanitation hygiene", "water purification", "chlorination",
        "sanitation", "hygiene", "public health", "environmental science",
        "water testing", "waste management",
    },
    "relief_logistics": {
        "logistics", "supply chain", "inventory", "distribution",
        "crowd management", "team coordination", "shelter management",
        "food distribution", "driving", "heavy vehicle", "warehouse",
        "national service scheme relief", "field coordination",
    },
    "data_coordination": {
        "python", "data analysis", "geospatial mapping", "damage mapping",
        "excel", "spreadsheets", "reporting", "survey", "data collection",
        "communication", "radio comms", "documentation",
    },
    "mental_health": {
        "psychology", "counseling", "crisis intervention", "trauma counseling",
        "social work", "child protection", "community outreach",
    },
    "power_comms": {
        "electrical", "solar", "generator repair", "ham radio",
        "telecommunications", "it support", "network setup",
    },
}

# Precomputed reverse index: normalized skill -> cluster names
_SKILL_TO_CLUSTERS: dict[str, set[str]] = {}
for _cluster, _terms in SKILL_CLUSTERS.items():
    for _term in _terms:
        _SKILL_TO_CLUSTERS.setdefault(_term, set()).add(_cluster)

# ── Hooghly, Nadia & West Bengal geospatial zone coordinates (lat, lon) ───────

WB_LOCATIONS: dict[str, tuple[float, float, str]] = {
    "chinsurah": (22.9012, 88.3967, "Hooghly"),
    "hooghly": (22.9012, 88.3967, "Hooghly"),
    "chandannagar": (22.8671, 88.3674, "Hooghly"),
    "serampore": (22.7525, 88.3426, "Hooghly"),
    "singur": (22.8115, 88.2323, "Hooghly"),
    "arambagh": (22.8819, 87.7834, "Hooghly"),
    "tarakeswar": (22.8878, 88.0156, "Hooghly"),
    "pandua": (23.0767, 88.2825, "Hooghly"),
    "bansberia": (22.9679, 88.4044, "Hooghly"),
    "uttarpara": (22.6625, 88.3471, "Hooghly"),
    "dankuni": (22.6716, 88.2932, "Hooghly"),
    "adisaptagram": (22.9522, 88.3821, "Hooghly"),
    "kalyani": (22.9751, 88.4345, "Nadia"),
    "nadia": (23.4000, 88.5000, "Nadia"),
    "krishnanagar": (23.4013, 88.4906, "Nadia"),
    "nabadwip": (23.4088, 88.3657, "Nadia"),
    "ranaghat": (23.1790, 88.5673, "Nadia"),
    "santipur": (23.2528, 88.4357, "Nadia"),
    "chakdaha": (23.0811, 88.5186, "Nadia"),
    "tehatta": (23.7224, 88.5269, "Nadia"),
    "howrah": (22.5958, 88.2636, "Howrah"),
    "kolkata": (22.5726, 88.3639, "Kolkata"),
    "remote": (22.8500, 88.3800, "Remote"),
}

URGENCY_ORDER = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
UNAVAILABLE_STATUSES = {"on-leave", "on leave", "unavailable", "no-show", "busy", "inactive"}


def normalize_skill(skill: str) -> str:
    cleaned = re.sub(r"[^a-z0-9+\s]", " ", skill.lower()).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return SKILL_ALIASES.get(cleaned, cleaned)


def sanitize_text_for_prompt(text: str, max_len: int = 120) -> str:
    """Strip control characters and prompt-injection markers from untrusted text."""
    cleaned = re.sub(r"[\r\n\t]+", " ", str(text))
    cleaned = re.sub(r"[<>`{}]", "", cleaned)
    return cleaned.strip()[:max_len]


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 1)


def _extract_location_key(loc: str) -> str | None:
    low = loc.lower()
    for key in WB_LOCATIONS:
        if key in low:
            return key
    return None


def compute_zone_proximity(vol_loc: str, vol_district: str, task_loc: str) -> tuple[str, float | None, int]:
    """Return (zone_label, distance_km, proximity_score_0_to_20)."""
    v_norm = vol_loc.strip().lower()
    t_norm = task_loc.strip().lower()

    if t_norm == "remote" or v_norm == "remote":
        return "Remote Ready", 0.0, 18

    v_key = _extract_location_key(v_norm)
    t_key = _extract_location_key(t_norm)

    if v_key and t_key:
        v_lat, v_lon, v_dist = WB_LOCATIONS[v_key]
        t_lat, t_lon, t_dist = WB_LOCATIONS[t_key]
        dist_km = _haversine_km(v_lat, v_lon, t_lat, t_lon)
        if v_key == t_key or dist_km <= 6.0:
            return "Same Block", dist_km, 20
        if v_dist == t_dist or dist_km <= 25.0:
            return "Same District", dist_km, 15
        if dist_km <= 55.0:
            return "Adjacent District", dist_km, 10
        return "Cross-District", dist_km, 4

    if v_norm and t_norm and (v_norm in t_norm or t_norm in v_norm):
        return "Same Block", None, 20
    if vol_district and vol_district.lower() in t_norm:
        return "Same District", None, 15
    return "General", None, 10


def _skill_similarity(req_raw: str, vol_skills_norm: list[str]) -> tuple[float, str | None]:
    """Return best similarity in [0.0, 1.0] and the matching volunteer skill."""
    req = normalize_skill(req_raw)
    if not req:
        return 0.0, None

    req_clusters = _SKILL_TO_CLUSTERS.get(req, set())
    if not req_clusters:
        for term, clusters in _SKILL_TO_CLUSTERS.items():
            if term in req or req in term:
                req_clusters |= clusters

    req_tokens = set(req.split())
    best = 0.0
    best_vol_skill: str | None = None

    for vs in vol_skills_norm:
        if vs == req:
            return 1.0, vs
        if req in vs or vs in req:
            if 0.9 > best:
                best, best_vol_skill = 0.9, vs
            continue

        vs_clusters = _SKILL_TO_CLUSTERS.get(vs, set())
        if not vs_clusters:
            for term, clusters in _SKILL_TO_CLUSTERS.items():
                if term in vs or vs in term:
                    vs_clusters |= clusters

        if req_clusters & vs_clusters:
            if 0.78 > best:
                best, best_vol_skill = 0.78, vs
            continue

        vs_tokens = set(vs.split())
        overlap = len(req_tokens & vs_tokens) / max(len(req_tokens | vs_tokens), 1)
        if overlap >= 0.4 and overlap * 0.85 > best:
            best, best_vol_skill = overlap * 0.85, vs

    return best, best_vol_skill


@dataclass
class CandidateEvaluation:
    volunteer: Volunteer
    score: int
    eligible: bool
    ineligible_reason: str
    matched_skills: list[str]
    missing_skills: list[str]
    zone_match: str
    distance_km: float | None
    certification_status: str
    breakdown: dict[str, int]
    reasoning: str


def is_volunteer_available(volunteer: Volunteer) -> bool:
    return volunteer.availability.strip().lower() not in UNAVAILABLE_STATUSES


def evaluate_pair(
    volunteer: Volunteer,
    task: Task,
    feedback_history: list[FeedbackRule],
    options: OptimizationOptions,
) -> CandidateEvaluation:
    """Deterministically evaluate a volunteer-task pair across skills, certs, zone, and feedback."""
    if not is_volunteer_available(volunteer):
        return CandidateEvaluation(
            volunteer=volunteer,
            score=0,
            eligible=False,
            ineligible_reason=f"Availability is '{volunteer.availability}'",
            matched_skills=[],
            missing_skills=list(task.required_skills),
            zone_match="General",
            distance_km=None,
            certification_status="Unavailable",
            breakdown={"skill": 0, "proximity": 0, "certification": 0, "urgency": 0, "feedback": 0},
            reasoning=f"Ineligible: {volunteer.name} is currently {volunteer.availability}.",
        )

    # Check feedback rejection for exact pair
    rejected_rule = next(
        (
            f
            for f in feedback_history
            if f.task_id == task.id and f.volunteer_id == volunteer.id and f.decision == "rejected"
        ),
        None,
    )
    if rejected_rule:
        return CandidateEvaluation(
            volunteer=volunteer,
            score=0,
            eligible=False,
            ineligible_reason=f"Rejected by coordinator ({rejected_rule.reason or 'manual override'})",
            matched_skills=[],
            missing_skills=list(task.required_skills),
            zone_match="General",
            distance_km=None,
            certification_status="Rejected",
            breakdown={"skill": 0, "proximity": 0, "certification": 0, "urgency": 0, "feedback": -100},
            reasoning=f"Excluded per coordinator feedback: {rejected_rule.reason or 'rejected previously'}.",
        )

    # Certifications check
    vol_certs_norm = {normalize_skill(c) for c in volunteer.certifications}
    req_certs_norm = [normalize_skill(c) for c in task.required_certifications]
    missing_certs = [
        raw
        for raw, norm in zip(task.required_certifications, req_certs_norm)
        if not any(norm in vc or vc in norm for vc in vol_certs_norm)
    ]

    if req_certs_norm and missing_certs:
        cert_status = "Missing Required Cert"
        cert_score = 0
        if options.strict_certification:
            return CandidateEvaluation(
                volunteer=volunteer,
                score=0,
                eligible=False,
                ineligible_reason=f"Missing required certification(s): {', '.join(missing_certs)}",
                matched_skills=[],
                missing_skills=list(task.required_skills),
                zone_match="General",
                distance_km=None,
                certification_status=cert_status,
                breakdown={"skill": 0, "proximity": 0, "certification": 0, "urgency": 0, "feedback": 0},
                reasoning=f"Safety gate: lacks {', '.join(missing_certs)}.",
            )
    elif req_certs_norm:
        cert_status = "Verified"
        cert_score = 15 if volunteer.verified else 12
    else:
        cert_status = "Verified" if volunteer.verified else "Not Required"
        cert_score = 12 if volunteer.verified else 8

    # Skill matching (up to 60 points)
    vol_skills_norm = [normalize_skill(s) for s in volunteer.skills]
    matched_skills: list[str] = []
    missing_skills: list[str] = []
    total_sim = 0.0

    for req_raw in task.required_skills:
        sim, _ = _skill_similarity(req_raw, vol_skills_norm)
        total_sim += sim
        if sim >= 0.65:
            matched_skills.append(req_raw)
        else:
            missing_skills.append(req_raw)

    avg_sim = total_sim / max(len(task.required_skills), 1)
    skill_score = round(avg_sim * 60)

    # Require minimum semantic relevance so completely unrelated volunteers aren't forced in
    if avg_sim < 0.25:
        return CandidateEvaluation(
            volunteer=volunteer,
            score=round(avg_sim * 40),
            eligible=False,
            ineligible_reason="No relevant skill overlap",
            matched_skills=[],
            missing_skills=list(task.required_skills),
            zone_match="General",
            distance_km=None,
            certification_status=cert_status,
            breakdown={"skill": skill_score, "proximity": 0, "certification": cert_score, "urgency": 0, "feedback": 0},
            reasoning=f"Skill gap: none of {volunteer.skills} align with {', '.join(task.required_skills)}.",
        )

    # Proximity score (up to 20 points)
    zone_label, dist_km, raw_prox = compute_zone_proximity(
        volunteer.location, volunteer.district, task.location
    )
    prox_score = raw_prox if options.prefer_local_zone else round(raw_prox * 0.5)

    # Language & urgency alignment bonus (up to 8 points)
    lang_bonus = 0
    if task.language_preference:
        pref = task.language_preference.strip().lower()
        if any(pref in l.lower() for l in volunteer.languages):
            lang_bonus = 4
    urgency_bonus = 4 if task.urgency_level in ("Critical", "High") and avg_sim >= 0.75 else 2

    # Positive coordinator feedback bonus
    confirmed_bonus = 5 if any(
        f.task_id == task.id and f.volunteer_id == volunteer.id and f.decision == "confirmed"
        for f in feedback_history
    ) else 0

    total_score = min(99, max(1, skill_score + prox_score + cert_score + lang_bonus + urgency_bonus + confirmed_bonus))

    dist_note = f" ({dist_km} km away)" if dist_km is not None else ""
    reason_parts = [
        f"Matched {len(matched_skills)}/{len(task.required_skills)} required skills ({', '.join(matched_skills) or 'semantic transfer'})",
        f"{zone_label}{dist_note}",
    ]
    if cert_status == "Verified":
        reason_parts.append("safety-verified")
    if missing_skills:
        reason_parts.append(f"partial gap on {', '.join(missing_skills)}")

    return CandidateEvaluation(
        volunteer=volunteer,
        score=total_score,
        eligible=True,
        ineligible_reason="",
        matched_skills=matched_skills,
        missing_skills=missing_skills,
        zone_match=zone_label,
        distance_km=dist_km,
        certification_status=cert_status,
        breakdown={
            "skill": skill_score,
            "proximity": prox_score,
            "certification": cert_score,
            "urgency": lang_bonus + urgency_bonus,
            "feedback": confirmed_bonus,
        },
        reasoning="; ".join(reason_parts) + ".",
    )


def build_candidate_matrix(
    volunteers: list[Volunteer],
    tasks: list[Task],
    feedback_history: list[FeedbackRule],
    options: OptimizationOptions,
) -> dict[str, list[CandidateEvaluation]]:
    """Evaluate all pairs and return sorted candidate lists per task_id."""
    matrix: dict[str, list[CandidateEvaluation]] = {}
    for task in tasks:
        evals = [evaluate_pair(v, task, feedback_history, options) for v in volunteers]
        eligible_evals = [e for e in evals if e.eligible]
        eligible_evals.sort(key=lambda e: (-e.score, e.distance_km if e.distance_km is not None else 999.0))
        matrix[task.id] = eligible_evals
    return matrix


def solve_deterministic_allocation(
    volunteers: list[Volunteer],
    tasks: list[Task],
    matrix: dict[str, list[CandidateEvaluation]],
    options: OptimizationOptions,
    llm_overrides: dict[str, list[dict]] | None = None,
) -> tuple[list[AllocationItem], list[ShortageAlert]]:
    """
    Capacity-aware optimizer prioritizing Critical tasks with fewest eligible candidates (MRV).
    Honors valid LLM selections while guaranteeing hard constraints and generating Top-3 backups.
    """
    vol_map = {v.id: v for v in volunteers}
    remaining_capacity = {v.id: v.max_tasks for v in volunteers if is_volunteer_available(v)}

    # Sort tasks: Critical first, then scarcest eligible pool
    ordered_tasks = sorted(
        tasks,
        key=lambda t: (URGENCY_ORDER.get(t.urgency_level, 3), len(matrix.get(t.id, []))),
    )

    allocations_by_task: dict[str, AllocationItem] = {}
    shortage_alerts: list[ShortageAlert] = []

    for task in ordered_tasks:
        needed = task.volunteers_needed if options.allow_multi_volunteer else 1
        candidates = matrix.get(task.id, [])
        eval_by_vol = {c.volunteer.id: c for c in candidates}

        chosen: list[tuple[CandidateEvaluation, int, str]] = []
        chosen_ids: set[str] = set()

        # 1. Try validated LLM recommendations first if provided
        if llm_overrides and task.id in llm_overrides:
            for pick in llm_overrides[task.id]:
                if len(chosen) >= needed:
                    break
                vid = str(pick.get("volunteer_id", "")).strip()
                if vid in eval_by_vol and remaining_capacity.get(vid, 0) > 0 and vid not in chosen_ids:
                    ev = eval_by_vol[vid]
                    llm_score = pick.get("confidence_score")
                    score = int(llm_score) if isinstance(llm_score, (int, float)) and 1 <= llm_score <= 100 else ev.score
                    # Keep score anchored within +-15 of deterministic ground truth
                    score = max(1, min(99, round((score + ev.score) / 2)))
                    reason = str(pick.get("allocation_reasoning", "")).strip() or ev.reasoning
                    chosen.append((ev, score, reason))
                    chosen_ids.add(vid)
                    remaining_capacity[vid] -= 1

        # 2. Fill remaining slots deterministically by highest score + availability
        for ev in candidates:
            if len(chosen) >= needed:
                break
            vid = ev.volunteer.id
            if vid not in chosen_ids and remaining_capacity.get(vid, 0) > 0:
                chosen.append((ev, ev.score, ev.reasoning))
                chosen_ids.add(vid)
                remaining_capacity[vid] -= 1

        # 3. Collect Top-3 backup candidates from remaining unassigned/eligible pool
        backups: list[BackupCandidate] = []
        for ev in candidates:
            if ev.volunteer.id in chosen_ids:
                continue
            backups.append(
                BackupCandidate(
                    volunteer_id=ev.volunteer.id,
                    volunteer_name=ev.volunteer.name,
                    confidence_score=ev.score,
                    location=ev.volunteer.location,
                    zone_match=ev.zone_match,
                    reasoning=(
                        ev.reasoning
                        if remaining_capacity.get(ev.volunteer.id, 0) > 0
                        else f"Backup (currently allocated elsewhere) — {ev.reasoning}"
                    ),
                )
            )
            if len(backups) >= 3:
                break

        if not chosen:
            # Diagnose why task is unassigned (certification vs skill vs availability)
            missing_certs = list(task.required_certifications)
            cert_msg = (
                f"Requires {', '.join(missing_certs)} certification."
                if missing_certs and options.strict_certification
                else ""
            )
            reason = (
                f"No eligible volunteer with {', '.join(task.required_skills)} available. {cert_msg}".strip()
            )
            allocations_by_task[task.id] = AllocationItem(
                task_id=task.id,
                volunteer_id="unassigned",
                volunteer_name="Unassigned",
                confidence_score=0,
                allocation_reasoning=reason,
                matched_skills=[],
                missing_skills=list(task.required_skills),
                zone_match="Unassigned",
                distance_km=None,
                certification_status="Missing Required Cert" if missing_certs else "Unverified",
                volunteers_needed=needed,
                team_members=[],
                backup_candidates=[],
                score_breakdown={"skill": 0, "proximity": 0, "certification": 0, "urgency": 0, "feedback": 0},
            )
            shortage_alerts.append(
                ShortageAlert(
                    task_id=task.id,
                    task_title=task.title,
                    urgency_level=task.urgency_level,
                    location=task.location,
                    needed=needed,
                    assigned=0,
                    missing_skills=list(task.required_skills),
                    missing_certifications=missing_certs,
                    severity="critical",
                    message=f"{task.title} ({task.location}): 0/{needed} staffed — {reason}",
                )
            )
            continue

        lead_ev, lead_score, lead_reason = chosen[0]
        team_members = [
            AssignedMember(
                volunteer_id=ev.volunteer.id,
                volunteer_name=ev.volunteer.name,
                confidence_score=sc,
                location=ev.volunteer.location,
                zone_match=ev.zone_match,
                phone=vol_map[ev.volunteer.id].phone,
                verified=vol_map[ev.volunteer.id].verified,
                matched_skills=ev.matched_skills,
                reasoning=rsn,
            )
            for ev, sc, rsn in chosen
        ]

        if len(chosen) < needed:
            shortage_alerts.append(
                ShortageAlert(
                    task_id=task.id,
                    task_title=task.title,
                    urgency_level=task.urgency_level,
                    location=task.location,
                    needed=needed,
                    assigned=len(chosen),
                    missing_skills=lead_ev.missing_skills,
                    missing_certifications=[],
                    severity="critical" if task.urgency_level == "Critical" else "warning",
                    message=f"{task.title} ({task.location}): partial team {len(chosen)}/{needed} filled — need {needed - len(chosen)} more volunteer(s).",
                )
            )

        allocations_by_task[task.id] = AllocationItem(
            task_id=task.id,
            volunteer_id=lead_ev.volunteer.id,
            volunteer_name=lead_ev.volunteer.name,
            confidence_score=lead_score,
            allocation_reasoning=lead_reason,
            matched_skills=lead_ev.matched_skills,
            missing_skills=lead_ev.missing_skills,
            zone_match=lead_ev.zone_match,
            distance_km=lead_ev.distance_km,
            certification_status=lead_ev.certification_status,
            volunteers_needed=needed,
            team_members=team_members,
            backup_candidates=backups,
            score_breakdown=lead_ev.breakdown,
        )

    # Preserve input task order in final output
    ordered_allocations = [allocations_by_task[t.id] for t in tasks]
    return ordered_allocations, shortage_alerts
