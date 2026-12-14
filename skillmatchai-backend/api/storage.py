"""Lightweight SQLite persistence for volunteers, tasks, scoring settings, and allocation runs."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config import settings
from .schemas import (
    AllocationResponse,
    CallLogItem,
    ManualOverrideRequest,
    RunDetail,
    RunSummary,
    ScoringSettings,
    Task,
    Volunteer,
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _get_conn() -> sqlite3.Connection:
    db_path = Path(settings.database_path)
    if db_path.parent and str(db_path.parent) not in ("", "."):
        db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS volunteers (
                id TEXT PRIMARY KEY,
                data_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                data_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                data_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS runs (
                run_id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                campaign_name TEXT NOT NULL,
                volunteer_count INTEGER NOT NULL,
                task_count INTEGER NOT NULL,
                matched_count INTEGER NOT NULL,
                unmatched_count INTEGER NOT NULL,
                avg_confidence REAL NOT NULL,
                embedding_provider TEXT NOT NULL,
                reasoning_provider TEXT NOT NULL,
                elapsed_ms INTEGER NOT NULL,
                response_json TEXT NOT NULL,
                volunteers_json TEXT NOT NULL DEFAULT '[]',
                tasks_json TEXT NOT NULL DEFAULT '[]'
            );
            """
        )
        cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(runs)").fetchall()
        }
        if "volunteers_json" not in cols:
            conn.execute(
                "ALTER TABLE runs ADD COLUMN volunteers_json TEXT NOT NULL DEFAULT '[]'"
            )
        if "tasks_json" not in cols:
            conn.execute(
                "ALTER TABLE runs ADD COLUMN tasks_json TEXT NOT NULL DEFAULT '[]'"
            )
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS call_logs (
                call_id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL,
                task_id TEXT NOT NULL,
                volunteer_id TEXT NOT NULL,
                priority_rank INTEGER NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                data_json TEXT NOT NULL
            );
            """
        )


def list_volunteers() -> list[Volunteer]:
    with _get_conn() as conn:
        rows = conn.execute("SELECT data_json FROM volunteers ORDER BY rowid ASC").fetchall()
    return [Volunteer.model_validate_json(r["data_json"]) for r in rows]


def replace_volunteers(volunteers: list[Volunteer]) -> list[Volunteer]:
    now = _utc_now()
    with _get_conn() as conn:
        conn.execute("DELETE FROM volunteers")
        conn.executemany(
            "INSERT INTO volunteers (id, data_json, updated_at) VALUES (?, ?, ?)",
            [(v.id, v.model_dump_json(), now) for v in volunteers],
        )
    return volunteers


def upsert_volunteer(volunteer: Volunteer) -> Volunteer:
    now = _utc_now()
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO volunteers (id, data_json, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at
            """,
            (volunteer.id, volunteer.model_dump_json(), now),
        )
    return volunteer


def delete_volunteer(volunteer_id: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute("DELETE FROM volunteers WHERE id = ?", (volunteer_id,))
    return cur.rowcount > 0


def list_tasks() -> list[Task]:
    with _get_conn() as conn:
        rows = conn.execute("SELECT data_json FROM tasks ORDER BY rowid ASC").fetchall()
    return [Task.model_validate_json(r["data_json"]) for r in rows]


def replace_tasks(tasks: list[Task]) -> list[Task]:
    now = _utc_now()
    with _get_conn() as conn:
        conn.execute("DELETE FROM tasks")
        conn.executemany(
            "INSERT INTO tasks (id, data_json, updated_at) VALUES (?, ?, ?)",
            [(t.id, t.model_dump_json(), now) for t in tasks],
        )
    return tasks


def upsert_task(task: Task) -> Task:
    now = _utc_now()
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO tasks (id, data_json, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at
            """,
            (task.id, task.model_dump_json(), now),
        )
    return task


def delete_task(task_id: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    return cur.rowcount > 0


def get_scoring_settings() -> ScoringSettings:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT data_json FROM app_settings WHERE key = 'scoring'"
        ).fetchone()
    if not row:
        return ScoringSettings()
    return ScoringSettings.model_validate_json(row["data_json"])


def save_scoring_settings(scoring: ScoringSettings) -> ScoringSettings:
    now = _utc_now()
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO app_settings (key, data_json, updated_at) VALUES ('scoring', ?, ?)
            ON CONFLICT(key) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at
            """,
            (scoring.model_dump_json(), now),
        )
    return scoring


def save_run(
    response: AllocationResponse,
    volunteers: list[Volunteer],
    tasks: list[Task],
) -> None:
    d = response.diagnostics
    vols_json = json.dumps([v.model_dump() for v in volunteers])
    tasks_json = json.dumps([t.model_dump() for t in tasks])
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO runs (
                run_id, timestamp, campaign_name, volunteer_count, task_count,
                matched_count, unmatched_count, avg_confidence,
                embedding_provider, reasoning_provider, elapsed_ms,
                response_json, volunteers_json, tasks_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                response.run_id,
                response.timestamp,
                response.campaign_name,
                len(volunteers),
                len(tasks),
                d.matched_count,
                d.unmatched_count,
                d.avg_confidence,
                d.embedding_provider,
                d.reasoning_provider,
                d.elapsed_ms,
                response.model_dump_json(),
                vols_json,
                tasks_json,
            ),
        )


def list_runs(limit: int = 50) -> list[RunSummary]:
    with _get_conn() as conn:
        rows = conn.execute(
            """
            SELECT run_id, timestamp, campaign_name, volunteer_count, task_count,
                   matched_count, unmatched_count, avg_confidence,
                   embedding_provider, reasoning_provider, elapsed_ms
            FROM runs
            ORDER BY timestamp DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [RunSummary(**dict(r)) for r in rows]


def get_run_detail(run_id: str) -> RunDetail | None:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT response_json, volunteers_json, tasks_json FROM runs WHERE run_id = ?",
            (run_id,),
        ).fetchone()
    if not row:
        return None
    resp = AllocationResponse.model_validate_json(row["response_json"])
    vols = [Volunteer.model_validate(item) for item in json.loads(row["volunteers_json"] or "[]")]
    tasks = [Task.model_validate(item) for item in json.loads(row["tasks_json"] or "[]")]
    return RunDetail(response=resp, volunteers=vols, tasks=tasks)


def delete_run(run_id: str) -> bool:
    with _get_conn() as conn:
        cur = conn.execute("DELETE FROM runs WHERE run_id = ?", (run_id,))
    return cur.rowcount > 0


def get_latest_run() -> AllocationResponse | None:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT response_json FROM runs ORDER BY timestamp DESC LIMIT 1"
        ).fetchone()
    if not row:
        return None
    return AllocationResponse.model_validate_json(row["response_json"])


def override_latest_allocation(
    task_id: str,
    override: ManualOverrideRequest,
) -> AllocationResponse | None:
    latest = get_latest_run()
    if not latest:
        return None

    vol_map: dict[str, Volunteer] = {v.id: v for v in list_volunteers()}
    task_map: dict[str, Task] = {t.id: t for t in list_tasks()}

    updated = False
    for item in latest.allocations:
        if item.task_id == task_id:
            item.volunteer_id = override.volunteer_id
            item.is_locked = override.is_locked
            if override.volunteer_id == "unassigned":
                item.confidence_score = 0
                item.status = "unmatched"
                item.allocation_reasoning = (
                    override.reason
                    or "Manually unassigned by coordinator for review."
                )
            else:
                vol = vol_map.get(override.volunteer_id)
                task = task_map.get(task_id)
                if vol and task:
                    vol_norm = {s.lower() for s in vol.skills}
                    item.matched_skills = [
                        s for s in task.required_skills if s.lower() in vol_norm
                    ]
                    item.missing_skills = [
                        s for s in task.required_skills if s.lower() not in vol_norm
                    ]
                    coverage = (
                        round(100 * len(item.matched_skills) / len(task.required_skills))
                        if task.required_skills
                        else 100
                    )
                    item.skill_match_score = float(coverage)
                    item.confidence_score = max(item.confidence_score, max(50, coverage))
                else:
                    item.confidence_score = max(item.confidence_score, 85)
                item.status = override.status or ("confirmed" if override.is_locked else "matched")
                item.allocation_reasoning = (
                    override.reason
                    or f"Manually assigned and locked by coordinator to {vol.name if vol else override.volunteer_id}."
                )
            updated = True
            break

    if not updated:
        return None

    matched_items = [a for a in latest.allocations if a.status != "unmatched"]
    latest.diagnostics.matched_count = len(matched_items)
    latest.diagnostics.unmatched_count = len(latest.allocations) - len(matched_items)
    latest.diagnostics.avg_confidence = (
        round(sum(a.confidence_score for a in matched_items) / len(matched_items), 1)
        if matched_items
        else 0.0
    )

    with _get_conn() as conn:
        conn.execute(
            """
            UPDATE runs
            SET matched_count = ?, unmatched_count = ?, avg_confidence = ?, response_json = ?
            WHERE run_id = ?
            """,
            (
                latest.diagnostics.matched_count,
                latest.diagnostics.unmatched_count,
                latest.diagnostics.avg_confidence,
                latest.model_dump_json(),
                latest.run_id,
            ),
        )
    return latest


# ── Calling Agent Call Logs ───────────────────────────────────────────────────


def save_call_logs(items: list[CallLogItem]) -> None:
    if not items:
        return
    with _get_conn() as conn:
        conn.executemany(
            """
            INSERT INTO call_logs (
                call_id, run_id, task_id, volunteer_id, priority_rank,
                status, created_at, data_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(call_id) DO UPDATE SET
                status=excluded.status,
                data_json=excluded.data_json
            """,
            [
                (
                    c.call_id,
                    c.run_id,
                    c.task_id,
                    c.volunteer_id,
                    c.priority_rank,
                    c.status,
                    c.created_at,
                    c.model_dump_json(),
                )
                for c in items
            ],
        )


def list_call_logs(limit: int = 100) -> list[CallLogItem]:
    with _get_conn() as conn:
        rows = conn.execute(
            """
            SELECT data_json FROM call_logs
            ORDER BY created_at DESC, priority_rank ASC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [CallLogItem.model_validate_json(r["data_json"]) for r in rows]


def get_call_log(call_id: str) -> CallLogItem | None:
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT data_json FROM call_logs WHERE call_id = ?",
            (call_id,),
        ).fetchone()
    if not row:
        return None
    return CallLogItem.model_validate_json(row["data_json"])


def update_call_log(item: CallLogItem) -> CallLogItem:
    with _get_conn() as conn:
        conn.execute(
            """
            UPDATE call_logs SET status = ?, data_json = ? WHERE call_id = ?
            """,
            (item.status, item.model_dump_json(), item.call_id),
        )
    return item


def clear_call_logs() -> None:
    with _get_conn() as conn:
        conn.execute("DELETE FROM call_logs")

