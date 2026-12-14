import re
from typing import Literal
from pydantic import BaseModel, Field, field_validator


UrgencyLevel = Literal["Critical", "High", "Medium", "Low"]
ExperienceLevel = Literal["Junior", "Mid", "Senior", "Expert"]
TaskStatus = Literal["open", "matched", "confirmed", "completed"]
DisasterSeverity = Literal["Catastrophic", "Severe", "Moderate", "Minor"]
CallStatus = Literal[
    "queued",
    "dialing",
    "ringing",
    "answered",
    "confirmed",
    "declined",
    "failed",
    "skipped_no_phone",
    "skipped_threshold",
]


class Volunteer(BaseModel):
    id: str
    name: str
    skills: list[str]
    availability: str = "available"
    phone_number: str | None = None
    role: str | None = None
    experience_level: ExperienceLevel | None = None
    location: str | None = None
    languages: list[str] = Field(default_factory=list)
    success_rate: float | None = Field(default=None, ge=0, le=100)
    max_tasks: int = Field(default=1, ge=1, le=20)
    max_hours: float | None = Field(default=None, gt=0)
    total_matches: int = Field(default=0, ge=0)
    last_active: str | None = None

    @field_validator("skills")
    @classmethod
    def skills_not_empty(cls, v: list[str]) -> list[str]:
        cleaned = [s.strip() for s in v if s and s.strip()]
        if not cleaned:
            raise ValueError("skills array cannot be empty")
        return cleaned

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            return None
        digits = re.sub(r"\D", "", stripped)
        if len(digits) < 7 or len(digits) > 15:
            raise ValueError("phone_number must contain between 7 and 15 digits")
        if stripped.startswith("+"):
            return f"+{digits}"
        return stripped


class Task(BaseModel):
    id: str
    title: str
    required_skills: list[str]
    urgency_level: UrgencyLevel
    category: str | None = None
    deadline: str | None = None
    estimated_hours: float | None = Field(default=None, gt=0)
    location: str | None = None
    required_languages: list[str] = Field(default_factory=list)
    status: TaskStatus = "open"

    @field_validator("required_skills")
    @classmethod
    def required_skills_not_empty(cls, v: list[str]) -> list[str]:
        cleaned = [s.strip() for s in v if s and s.strip()]
        if not cleaned:
            raise ValueError("required_skills array cannot be empty")
        return cleaned


class LockedAssignment(BaseModel):
    task_id: str
    volunteer_id: str


class ScoringSettings(BaseModel):
    campaign_name: str = "Spring Campaign 2026"
    skill_weight: float = Field(default=0.65, ge=0.0, le=1.0)
    urgency_weight: float = Field(default=0.20, ge=0.0, le=1.0)
    operational_weight: float = Field(default=0.15, ge=0.0, le=1.0)
    matched_threshold: int = Field(default=75, ge=1, le=100)
    min_feasible_score: int = Field(default=35, ge=0, le=99)
    strict_availability: bool = True
    strict_location: bool = False
    use_llm_reasoning: bool = True
    auto_call_on_match: bool = False
    disaster_severity: DisasterSeverity = "Severe"
    disaster_name: str = "Regional Emergency Response"


class AllocationRequest(BaseModel):
    volunteers: list[Volunteer]
    tasks: list[Task]
    locked_assignments: list[LockedAssignment] = Field(default_factory=list)
    settings: ScoringSettings | None = None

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


class AllocationItem(BaseModel):
    task_id: str
    volunteer_id: str
    confidence_score: int = Field(ge=0, le=100)
    allocation_reasoning: str
    skill_match_score: float = Field(default=0.0, ge=0.0, le=100.0)
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)
    is_locked: bool = False
    status: Literal["matched", "partial", "unmatched", "confirmed"] = "unmatched"


class SolverDiagnostics(BaseModel):
    embedding_provider: str
    embedding_dim: int
    solver: str
    reasoning_provider: str
    matrix_shape: list[int]
    matched_count: int
    unmatched_count: int
    avg_confidence: float
    elapsed_ms: int


class AllocationResponse(BaseModel):
    run_id: str
    timestamp: str
    campaign_name: str
    allocations: list[AllocationItem]
    diagnostics: SolverDiagnostics


class RunSummary(BaseModel):
    run_id: str
    timestamp: str
    campaign_name: str
    volunteer_count: int
    task_count: int
    matched_count: int
    unmatched_count: int
    avg_confidence: float
    embedding_provider: str
    reasoning_provider: str
    elapsed_ms: int


class RunDetail(BaseModel):
    response: AllocationResponse
    volunteers: list[Volunteer] = Field(default_factory=list)
    tasks: list[Task] = Field(default_factory=list)


class ManualOverrideRequest(BaseModel):
    volunteer_id: str
    is_locked: bool = True
    status: Literal["matched", "partial", "unmatched", "confirmed"] | None = None
    reason: str | None = None


class CallDispatchRequest(BaseModel):
    run_id: str | None = None
    disaster_severity: DisasterSeverity = "Severe"
    disaster_name: str = "Regional Emergency Response"
    include_partial: bool = True
    task_ids: list[str] | None = None
    use_ai_script: bool = True


class CallLogItem(BaseModel):
    call_id: str
    run_id: str
    task_id: str
    task_title: str
    volunteer_id: str
    volunteer_name: str
    phone_number: str | None = None
    disaster_severity: DisasterSeverity
    urgency_level: UrgencyLevel
    priority_rank: int
    priority_score: float
    confidence_score: int
    status: CallStatus
    provider: str
    script: str
    dtmf_response: str | None = None
    external_call_sid: str | None = None
    error_detail: str | None = None
    created_at: str
    updated_at: str


class CallDispatchResponse(BaseModel):
    dispatch_id: str
    disaster_severity: DisasterSeverity
    disaster_name: str
    provider: str
    total_queued: int
    dispatched_count: int
    skipped_count: int
    calls: list[CallLogItem]


class CallAcknowledgeRequest(BaseModel):
    decision: Literal["confirmed", "declined", "no-answer"]
    dtmf_digit: str | None = None
