import os
from contextlib import asynccontextmanager

import httpx
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import router
from api.storage import init_db
from config import settings
from logging_config import setup_logging

setup_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    timeout = httpx.Timeout(settings.request_timeout_seconds, connect=10.0)
    app.state.http_client = httpx.AsyncClient(timeout=timeout)
    try:
        yield
    finally:
        await app.state.http_client.aclose()


app = FastAPI(
    title="SkillMatch AI API",
    version="2.0.0",
    description="Hybrid semantic embedding, bipartite linear assignment, and AI reasoning engine",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.parsed_allowed_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key"],
)


@app.get("/")
async def root():
    return {
        "service": "SkillMatch AI API",
        "version": "2.0.0",
        "status": "ok",
        "docs": "/docs",
        "health": "/health",
        "providers_status": "/api/v1/providers/status",
    }


@app.get("/health")
async def root_health():
    return {"status": "ok", "version": "2.0.0"}


app.include_router(router, prefix="/api/v1")

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
