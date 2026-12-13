import logging
import time
from collections import defaultdict, deque
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from config import settings
from .schemas import AllocationRequest, AllocationResponse
from .service import run_allocation

logger = logging.getLogger("skillmatch.routes")
router = APIRouter()

_REQUEST_LOG: dict[str, deque[float]] = defaultdict(deque)


def _is_rate_limited(client_ip: str) -> bool:
    now = time.monotonic()
    window = _REQUEST_LOG[client_ip]
    while window and now - window[0] > 60.0:
        window.popleft()
    if len(window) >= settings.rate_limit_per_minute:
        return True
    window.append(now)
    return False


@router.get("/health")
async def health_check():
    gemini_ready = bool(settings.gemini_api_key and "your-gemini" not in settings.gemini_api_key)
    groq_ready = bool(settings.groq_api_key and "your-groq" not in settings.groq_api_key)
    return {
        "status": "ok",
        "gemini_configured": gemini_ready,
        "groq_configured": groq_ready,
        "offline_fallback_ready": True,
        "mode": "hybrid_ai" if (gemini_ready or groq_ready) else "deterministic_offline",
    }


@router.post("/optimize-allocation", response_model=AllocationResponse)
async def optimize_allocation(payload: AllocationRequest, request: Request):
    client_ip = request.client.host if request.client else "unknown"
    if _is_rate_limited(client_ip):
        return JSONResponse(
            status_code=429,
            content={"error": True, "message": "Rate limit exceeded. Please wait a minute before retrying."},
        )

    logger.info(
        "Allocation request received",
        extra={
            "volunteer_count": len(payload.volunteers),
            "task_count": len(payload.tasks),
            "offline_mode": payload.options.offline_mode,
        },
    )

    result = await run_allocation(payload)

    logger.info(
        "Allocation complete",
        extra={
            "allocation_count": len(result.allocations),
            "shortage_count": len(result.shortage_alerts),
            "engine_mode": result.stage_metrics.engine_mode,
            "duration_ms": result.stage_metrics.duration_ms,
        },
    )
    return result
