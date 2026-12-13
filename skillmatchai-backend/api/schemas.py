from typing import Literal
from pydantic import BaseModel, Field, field_validator


class Volunteer(BaseModel):
    id: str
    name: str
    skills: list[str]
    availability: str = "available"
    location: str = "Hooghly"
    district: str = ""
    certifications: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=lambda: ["Bengali", "Hindi"])
    max_tasks: int = Field(default=1, ge=1, le=5)
    verified: bool = False
    phone: str = ""

    @field_validator("skills")
    @classmethod
    def skills_not_empty(cls, v: list[str]) -> list[str]:
        cleaned = [s.strip() for s in v if s and s.strip()]
        if not cleaned:
            raise ValueError("skills array cannot be empty")
        return cleaned

    @field_validator("certifications", "languages", mode="before")
    @classmethod
    def clean_optional_list(cls, v: object) -> list[str]:
        if v is None:
            return []
        if isinstance(v, list):
            return [str(item).strip() for item in v if str(item).strip()]
        if isinstance(v, str):
            return [s.strip() for s in v.replace(";", "|").split("|") if s.strip()]
        return []


class Task(BaseModel):
    id: str
    title: str
    required_skills: list[str]
    urgency_level: Literal["Critical", "High", "Medium", "Low"]
    location: str = "Hooghly"
    category: str = "Relief"
    required_certifications: list[str] = Field(default_factory=list)
    volunteers_needed: int = Field(default=1, ge=1, le=20)
    language_preference: str = ""
    shift_hours: int = Field(default=6, ge=1, le=72)

    @field_validator("required_skills")
    @classmethod
    def required_skills_not_empty(cls, v: list[str]) -> list[str]:
        cleaned = [s.strip() for s in v if s and s.strip()]
        if not cleaned:
            raise ValueError("required_skills array cannot be empty")
        return cleaned

    @field_validator("required_certifications", mode="before")
    @classmethod
    def clean_certs(cls, v: object) -> list[str]:
        if v is None:
            return []
        if isinstance(v, list):
            return [str(item).strip() for item in v if str(item).strip()]
        if isinstance(v, str):
            return [s.strip() for s in v.replace(";", "|").split("|") if s.strip()]
        return []


class FeedbackRule(BaseModel):
    task_id: str
    task_title: str = ""
    volunteer_id: str
    volunteer_name: str = ""
    decision: Literal["confirmed", "rejected"]
    reason: str = ""


class OptimizationOptions(BaseModel):
    prefer_local_zone: bool = True
    strict_certification: bool = True
    offline_mode: bool = False
    allow_multi_volunteer: bool = True
    top_k_shortlist: int = Field(default=5, ge=2, le=12)


class AllocationRequest(BaseModel):
    volunteers: list[Volunteer]
    tasks: list[Task]
    feedback_history: list[FeedbackRule] = Field(default_factory=list)
    options: OptimizationOptions = Field(default_factory=OptimizationOptions)

    @field_validator("volunteers")
    @classmethod
    def volunteers_not_empty(cls, v: list[Volunteer]) -> list[Volunteer]:
        if not v:
            raise ValueError("volunteers array cannot be empty")
        return v

    @field_validator("tasks")
    @classmethod
    def tasks_not_empty(cls, v: list[Task]) -> list[Task]:
        if not v:
            raise ValueError("tasks array cannot be empty")
        return v


class BackupCandidate(BaseModel):
    volunteer_id: str
    volunteer_name: str
    confidence_score: int
    location: str
    zone_match: str
    reasoning: str


class AssignedMember(BaseModel):
    volunteer_id: str
    volunteer_name: str
    confidence_score: int
    location: str
    zone_match: str
    phone: str = ""
    verified: bool = False
    matched_skills: list[str] = Field(default_factory=list)
    reasoning: str = ""


class AllocationItem(BaseModel):
    task_id: str
    volunteer_id: str
    volunteer_name: str
    confidence_score: int = Field(ge=0, le=100)
    allocation_reasoning: str
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)
    zone_match: str = "General"
    distance_km: float | None = None
    certification_status: str = "Not Required"
    volunteers_needed: int = 1
    team_members: list[AssignedMember] = Field(default_factory=list)
    backup_candidates: list[BackupCandidate] = Field(default_factory=list)
    score_breakdown: dict[str, int] = Field(default_factory=dict)


class ShortageAlert(BaseModel):
    task_id: str
    task_title: str
    urgency_level: str
    location: str
    needed: int
    assigned: int
    missing_skills: list[str] = Field(default_factory=list)
    missing_certifications: list[str] = Field(default_factory=list)
    severity: Literal["critical", "warning"]
    message: str


class StageMetrics(BaseModel):
    engine_mode: Literal["gemini", "groq", "deterministic_fallback"]
    cached: bool = False
    duration_ms: int
    volunteers_total: int
    volunteers_available: int
    volunteers_filtered_out: int
    tasks_total: int
    candidates_evaluated: int
    shortlisted_pairs: int
    constraints_enforced: list[str] = Field(default_factory=list)


class AllocationResponse(BaseModel):
    allocations: list[AllocationItem]
    shortage_alerts: list[ShortageAlert] = Field(default_factory=list)
    stage_metrics: StageMetrics
