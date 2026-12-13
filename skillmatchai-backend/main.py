import os
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from logging_config import setup_logging
from api.routes import router

setup_logging()

app = FastAPI(
    title="SkillMatch AI API",
    version="2.0.0",
    description="Hybrid deterministic + AI disaster-relief volunteer allocation engine",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api/v1")


@app.get("/")
async def root():
    return {"service": "SkillMatch AI API", "version": "2.0.0", "health": "/api/v1/health"}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
