# SkillMatch AI — Disaster & Volunteer Resource Allocation

**Built for SEVA First Innovation Challenge 2026 (Disaster Management & Community Safety)**

SkillMatch AI is a hybrid deterministic + AI volunteer-to-task allocation platform built for disaster relief groups, NSS units, and NGOs (with built-in support for West Bengal districts such as Hooghly & Nadia). Upload CSV/JSON rosters, add tasks in 10 seconds, or load the one-click Hooghly Flood Relief scenario to generate constraint-verified team allocations, Top-3 backup queues, critical skill-gap alerts, and bilingual (English / Bengali / Hindi) WhatsApp/SMS dispatch messages.

---

## Key Capabilities

- **3-Stage Hybrid Allocation Engine**:
  1. **Deterministic Constraint & Pre-Scoring Layer (`api/optimizer.py`)**: Skill normalization & disaster-relief synonym ontology, availability filtering, strict safety/certification gating (e.g., `MBBS`, `Phlebotomy`, `Swift-Water Certified`), Hooghly/Nadia geospatial block proximity (`km`), volunteer capacity limits (`max_tasks`), and Top-K shortlisting so large rosters never overflow LLM token limits.
  2. **AI Semantic Reasoning (`api/service.py`)**: Gemini 2.0 Flash (`responseMimeType: application/json`) with automatic failover to Groq Llama 3.1 8B over sanitized JSON (`<INPUT_DATA_JSON>`), followed by post-LLM constraint guardrails.
  3. **Zero-502 Offline Deterministic Fallback**: Automatically solves locally when cloud APIs are unreachable or when **Offline Disaster Mode** is toggled in `/settings`.
- **Multi-Volunteer Team Staffing & Shortage Alerts**: Assigns full task teams (`volunteers_needed`) and highlights exact skill or certification shortages (`ShortageAlert`).
- **Top-3 Backup Queue & 1-Click No-Show Swap**: Instant backup promotion (`Swap`) if a lead volunteer becomes unreachable, automatically recording negative feedback for subsequent runs.
- **Coordinator Feedback Loop**: `Confirm` / `Reject + Reason` actions stored and passed back into `/api/v1/optimize-allocation` as `feedback_history`.
- **Multilingual Field Dispatch**: One-click WhatsApp/SMS dispatch formatter in **English**, **Bengali (বাংলা)**, and **Hindi (हिन्दी)**.
- **Full End-to-End Workspace**: `/dashboard`, `/volunteers`, `/tasks`, and `/settings` share live persisted state via `AllocationContext`.

---

## Repository Structure

```text
skillmatchai/           # Next.js 15 frontend (App Router, TypeScript, Tailwind, Recharts)
skillmatchai-backend/   # FastAPI backend (Python, Pydantic v2, httpx, hybrid optimizer)
```

---

## Local Setup

### 1. Backend (`skillmatchai-backend`)

```bash
cd skillmatchai-backend
pip install -r requirements.txt
cp .env.example .env
# Optional: add GEMINI_API_KEY and GROQ_API_KEY in .env
# (Offline deterministic solver works even without API keys)
python main.py
```

- Runs on `http://localhost:8000`
- Health endpoint: `GET /api/v1/health`
- Interactive docs: `http://localhost:8000/docs`
- Run unit & API tests:
  ```bash
  python -m unittest discover -s tests -v
  ```

### 2. Frontend (`skillmatchai`)

```bash
cd skillmatchai
npm install
cp .env.example .env
# Set NEXT_PUBLIC_API_URL=http://localhost:8000 for local development
npm run dev
```

- Runs on `http://localhost:4028`
- Quality checks:
  ```bash
  npm run type-check
  npm run lint
  npm run build
  ```

---

## API Reference

### `GET /api/v1/health`
Reports readiness of Gemini, Groq, and the built-in offline deterministic solver.

### `POST /api/v1/optimize-allocation`
Accepts `volunteers`, `tasks`, optional `feedback_history`, and `options` (`prefer_local_zone`, `strict_certification`, `offline_mode`, `allow_multi_volunteer`, `top_k_shortlist`). Backward-compatible with minimal legacy volunteer/task schemas (`id`, `name`, `skills`, `availability` and `id`, `title`, `required_skills`, `urgency_level`).

Returns:
- `allocations`: Primary volunteer + `team_members`, `confidence_score`, `allocation_reasoning`, `zone_match`, `distance_km`, `certification_status`, `backup_candidates` (top 3), and `score_breakdown`.
- `shortage_alerts`: Critical/warning alerts for unassigned or partially staffed tasks.
- `stage_metrics`: Real `engine_mode` (`gemini` | `groq` | `deterministic_fallback`), `duration_ms`, `shortlisted_pairs`, `volunteers_filtered_out`, and `constraints_enforced`.

---

## Deployment

- **Backend**: Deployed on Railway using `skillmatchai-backend/Procfile` (`uvicorn main:app --host 0.0.0.0 --port $PORT`). Configure `GEMINI_API_KEY` and `GROQ_API_KEY` in Railway environment variables.
- **Frontend**: Deployed on Vercel (`skillmatchai/` root directory). Configure `NEXT_PUBLIC_API_URL` to point to the Railway backend URL.
