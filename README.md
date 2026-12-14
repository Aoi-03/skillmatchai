# SkillMatch AI

An AI-powered volunteer-to-task allocation platform built for NGOs. Upload a volunteer roster and a task database (or manage them directly in the workspace), run the hybrid semantic embedding + Hungarian linear assignment engine, and get globally optimal allocations with calibrated confidence scores and grounded AI reasoning.

---

## Repository Structure

```
skillmatchai/           # Next.js 15 frontend
skillmatchai-backend/   # FastAPI backend (Hybrid ML + Optimal Solver + SQLite)
.github/workflows/      # CI pipeline (pytest, tsc, eslint, vitest, next build)
DRAWBACKS.md            # Audit of original prototype limitations
FUTURE_DEVELOPMENTS.md  # Architectural & ML roadmap executed in v2.0
```

---

## How It Works (v2.0 Hybrid Pipeline)

1. Upload a CSV or JSON volunteer roster and task database (or load the sample NGO dataset) on `/dashboard`, or manage records directly on `/volunteers` and `/tasks`.
2. Click **"Run Matchmaking Engine"** to stream real-time optimization stages via `POST /api/v1/optimize-allocation/stream` (with JSON endpoint `POST /api/v1/optimize-allocation`).
3. **Stage 1 — Semantic Embeddings (`api/ml_engine.py`):** Generates cached 768-dim skill vectors using Gemini (`gemini-embedding-001`) when configured, or deterministic domain-taxonomy + n-gram semantic projections locally.
4. **Stage 2 — Compatibility Matrix:** Builds a $V \times T$ score matrix combining skill coverage, semantic cosine similarity, availability/location/language/capacity hard constraints, and urgency priority boosts.
5. **Stage 3 — Exact Combinatorial Solver:** Solves the global bipartite linear assignment via `scipy.optimize.linear_sum_assignment` respecting coordinator-locked pairs, capacity slots, and minimum feasibility cutoffs.
6. **Stage 4 — Grounded Reasoning:** Batches matches to Gemini (`gemini-4-hydrogen` via Interactions API) or Groq (`llama-3.1-8b-instant`) with JSON schema validation and deterministic skill-gap fallback.
7. Review KPI cards, historical/confidence charts, matched vs. missing skill pills, lock or manually override matches, and export formula-safe RFC-4180 CSV schedules.

---

## Frontend (`skillmatchai/`)

### Tech Stack

- Next.js 15 (App Router) & React 19
- TypeScript (strict type checking enabled on build)
- Tailwind CSS & Recharts
- PapaParse (RFC-4180 CSV ingestion) & Vitest (unit tests)
- Sonner (toast notifications)

### Key Routes & Files

- `/dashboard` — Data ingestion (CSV/JSON upload & single-entry form), live SSE terminal engine, KPI grid, confidence & run-history charts, coordinator override table, and live Calling Agent panel
- `/volunteers` — Live workspace roster with search, availability filtering, phone numbers, and Add/Edit/View/Delete modals
- `/tasks` — Live task database with urgency/deadline tracking, manual volunteer assignment, and CRUD modals
- `/calling-agent` — Automated disaster-severity Calling Agent console with priority queue, live dispatch stream, and call status acknowledgments
- `/history` — Persistent local session history backed by IndexedDB (`src/lib/localDb.ts`) with full replay/export
- `/settings` — Scoring weights, feasibility thresholds, strict constraint toggles, and live provider readiness
- `src/lib/csv.ts` — RFC-4180 CSV + JSON array/string ingestion and formula-safe CSV export
- `src/lib/localDb.ts` — IndexedDB local session persistence (`session history` & draft snapshots)
- `src/lib/AllocationContext.tsx` — Unified app-wide state hydrated from IndexedDB and the backend SQLite store

### Local Setup

```bash
cd skillmatchai
npm install
cp .env.example .env
# set NEXT_PUBLIC_API_URL in .env (defaults to http://localhost:8000)
npm run dev
```

Runs on `http://localhost:4028`.

### Available Scripts

```bash
npm run dev          # Start dev server on port 4028
npm run build        # Production build (with type & lint checks)
npm run start        # Start production build on port 4028
npm run lint         # Run ESLint + Prettier checks
npm run type-check   # TypeScript check
npm test             # Run Vitest unit tests
```

---

## Backend (`skillmatchai-backend/`)

### Tech Stack

- Python 3.12+
- FastAPI & Uvicorn
- NumPy & SciPy (`scipy.optimize.linear_sum_assignment`)
- httpx (shared async client pool)
- Pydantic v2 & pydantic-settings
- SQLite (`skillmatch.db` persistence)

### Local Setup

```bash
cd skillmatchai-backend
python -m venv .venv
# Windows: .venv\Scripts\pip install -r requirements-dev.txt
# macOS/Linux: .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env
python main.py
```

Runs on `http://localhost:8000`. Interactive API docs at `http://localhost:8000/docs`.

### Environment Variables

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Google Gemini API key (optional; enables `gemini-embedding-001` & `gemini-4-hydrogen`) |
| `GROQ_API_KEY` | Groq API key fallback (`llama-3.1-8b-instant`) |
| `ALLOWED_ORIGINS` | Comma-separated CORS allowlist (defaults to `http://localhost:4028,http://127.0.0.1:4028`) |
| `API_AUTH_KEY` | Optional `X-API-Key` / Bearer token enforced across API endpoints |
| `DATABASE_PATH` | SQLite file path (defaults to `skillmatch.db`) |
| `TWILIO_ACCOUNT_SID` | Optional Twilio Account SID for live outbound PSTN voice calls |
| `TWILIO_AUTH_TOKEN` | Optional Twilio Auth Token |
| `TWILIO_FROM_NUMBER` | Optional Twilio caller number (`+E.164`) |
| `CALLING_PUBLIC_BASE_URL` | Optional public base URL for Twilio/Bland webhook callbacks |
| `BLAND_API_KEY` | Optional Bland AI API key for outbound AI voice calls |

### Key Endpoints

- `GET /health` & `GET /api/v1/health` — Readiness check
- `GET /api/v1/providers/status` — Active embedding, LLM, and calling provider readiness
- `POST /api/v1/optimize-allocation` — Solve & persist optimal allocation
- `POST /api/v1/optimize-allocation/stream` — SSE stream of pipeline stages + final allocation
- `GET /api/v1/runs`, `GET /api/v1/runs/latest` — Historical optimization runs
- `PATCH /api/v1/allocations/{task_id}` — Coordinator manual assignment & lock override
- `GET/PUT/POST/DELETE /api/v1/volunteers` & `/api/v1/tasks` — Persistent CRUD (including volunteer phone numbers)
- `POST /api/v1/calling-agent/dispatch` & `/dispatch/stream` — Priority-ordered disaster Calling Agent dispatch (Twilio Voice, Bland AI, or simulator)
- `GET /api/v1/calling-agent/logs` & `POST /api/v1/calling-agent/acknowledge/{call_id}` — Call log history and confirmation tracking
- `GET/PUT /api/v1/settings` — Campaign & scoring configuration

### Running Tests

```bash
cd skillmatchai-backend
pytest -v
```
