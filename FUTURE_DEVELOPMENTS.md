# Future Developments Roadmap — SkillMatch AI

This roadmap outlines prioritized architectural, machine learning, backend, and frontend improvements to evolve SkillMatch AI from an LLM-prompted prototype into a production-ready volunteer allocation platform for NGOs.

---

## 1. Hybrid ML + Combinatorial Optimization Engine

Replace single-shot LLM assignment with a deterministic, scalable, and explainable 4-stage pipeline that makes the simulated steps in `TerminalEngine` real:

### Stage 1 — Semantic Skill Embeddings & Taxonomy Normalization
- Generate real vector embeddings for volunteer skills and task requirements (e.g., via Gemini `text-embedding-004` or a local `sentence-transformers` model like `all-mpnet-base-v2`, which outputs 768-dim vectors).
- Cache skill embeddings in memory / Redis / pgvector so repeated skills aren't re-embedded on every run.
- Normalize synonyms and related competencies (e.g., `"Software Engineering"` ↔ `"Python"`, `"Crisis Intervention"` ↔ `"Counseling"`).

### Stage 2 — Multi-Factor Compatibility Matrix
- Compute a deterministic $V \times T$ score matrix combining:
  - **Semantic skill similarity** (cosine similarity between volunteer skill set and task required skills).
  - **Hard constraint masks:** exclude volunteers with `availability != "available"`, enforce required languages, certifications, or location/remote constraints.
  - **Operational weights:** prioritize `urgency_level` (`Critical` > `High` > `Medium` > `Low`), deadline proximity, volunteer `experienceLevel`, and `estimatedHours` capacity.

### Stage 3 — Exact Mathematical Assignment Solver
- Feed the compatibility matrix into a **Bipartite Matching / Linear Assignment solver** (e.g., `scipy.optimize.linear_sum_assignment` for strict 1-to-1 matching, or **Google OR-Tools CP-SAT** for capacity-constrained many-to-one / multi-volunteer task staffing).
- **Guarantees:** globally optimal total match score, zero duplicate assignments on single-capacity volunteers, deterministic reproducibility, and sub-second execution even for hundreds of volunteers and tasks.
- Compute **calibrated confidence scores** directly from normalized skill coverage, semantic similarity, and constraint satisfaction rather than uncalibrated LLM guesses.

### Stage 4 — Targeted LLM Reasoning & Gap Analysis
- Use Gemini (with `responseSchema` structured JSON output) strictly for **post-optimization explanation and gap analysis**:
  - Generate concise `allocation_reasoning` for each solver-selected match.
  - For unmatched tasks, explain the exact missing skills and recommend upskilling or recruitment priorities.
  - Because the solver handles the combinatorics, reasoning generation can be batched in parallel chunks, eliminating the `4096`-token output bottleneck.

---

## 2. Backend Reliability, Security & API Enhancements

- **Structured Output & Strict Validation:**
  - Enable Gemini `responseMimeType: "application/json"` with `responseSchema` (and JSON mode on Groq), then validate every returned allocation against a Pydantic output model (`confidence_score` bounded `0–100`, valid `task_id` / `volunteer_id` membership).
- **Resilient HTTP Client & Error Handling:**
  - Manage a shared `httpx.AsyncClient` via FastAPI `lifespan` for connection pooling.
  - Pass the Gemini API key via the `x-goog-api-key` header instead of the URL query string, and fail fast if `gemini_api_key` is unset.
  - Retry transient `5xx` (`500`, `502`, `503`, `504`) responses with jittered exponential backoff and cap total request duration.
- **Security & Access Control:**
  - Restrict `CORSMiddleware` `allow_origins` via an environment-configured allowlist.
  - Add API authentication (JWT / OAuth / org API keys) and per-tenant rate limiting (`slowapi` or API gateway) to protect LLM quotas.
  - Isolate untrusted user data from system instructions (structured JSON inputs / delimited fields) to mitigate prompt injection.
- **Operational Endpoints & Streaming:**
  - Add `GET /health` and `GET /api/v1/providers/status` for Railway health checks and live engine status.
  - Add an SSE (`text/event-stream`) or WebSocket endpoint for `POST /api/v1/optimize-allocation` so `TerminalEngine` displays real backend progress instead of a hardcoded 6-second timer.

---

## 3. Persistence, Human-in-the-Loop Workflows & Multi-Campaign Support

- **Database Layer (PostgreSQL / Supabase):**
  - Persist volunteers, tasks, campaigns, historical allocation runs, and match outcomes.
  - Track historical volunteer `successRate`, completed hours, and feedback to improve future match weighting (closed-loop learning).
- **Interactive Reassignment & Approvals:**
  - Allow coordinators to lock specific volunteer-task pairs, manually reassign unmatched or low-confidence tasks, and re-run optimization around locked constraints.
  - Add volunteer confirmation workflows (accept/decline task invitations via email/SMS/Slack webhooks) with automatic fallback recommendations if a volunteer declines.
- **Campaign & Settings Management (`/settings`):**
  - Implement the missing `/settings` page to configure matching weights (skill vs. urgency vs. location), confidence thresholds (`matched` vs. `partial`), primary/fallback AI providers, and campaign metadata.

---

## 4. Frontend Correctness, Unified State & UX Improvements

- **Lift Global State Across All Routes:**
  - Move `AllocationProvider` to `AppLayout` or `RootLayout` (or adopt TanStack Query + backend persistence) so `/dashboard`, `/volunteers`, and `/tasks` reflect live uploaded rosters, real task statuses, and live allocation results instead of `MOCK_VOLUNTEERS` / `MOCK_TASKS`.
- **Robust Ingestion & Export:**
  - Replace `parseCSVRows` with `papaparse` to properly support quoted commas, multiline fields, and CRLF line endings.
  - Fix JSON parsing in `parseVolunteers` / `parseTasks` to accept both string arrays (`["Python", "Teaching"]`) and pipe-separated strings, and surface clear schema validation errors.
  - Add downloadable sample CSV/JSON templates directly inside `UploadSection`.
  - Harden `exportToCSV` with RFC-4180 quote escaping, disabled state when empty, and CSV formula-injection sanitization.
  - Fix file-clear behavior in `UploadSection` so clearing resets both `AllocationContext` and `inputRef.current.value`.
- **Complete CRUD & Real-Time UI Metadata:**
  - Wire up `"Add Volunteer"`, `"Add Task"`, `"View"`, `"Edit"`, and `"Assign Volunteer"` modals/drawers.
  - Replace all hardcoded timestamps and dates (`"SPRING CAMPAIGN 2026"`, `"Last updated Apr 10, 2026"`, `new Date('2026-04-10')`, and fallback `79%` / `24` KPI values) with dynamic state.

---

## 5. Engineering Quality, CI/CD & Testing

- **Re-enable Build Checks:** Remove `ignoreBuildErrors: true` and `ignoreDuringBuilds: true` in `next.config.mjs`, and fix `package.json` `"start"` to run `next start`.
- **Clean Up Unused Scaffolding:** Remove `rocket.new` third-party analytics scripts from `layout.tsx`, remove unused `HF_URL` from `service.py`, and purge unused env keys from `skillmatchai/.env` (keeping only `.env.example` tracked in git).
- **Automated Test Suite & CI Pipeline:**
  - **Backend (`pytest`):** Unit tests for schema validation, response sanitization, constraint enforcement, solver optimality, and mocked Gemini/Groq fallback/retry behavior.
  - **Frontend (`Vitest` + `Playwright`):** Unit tests for CSV/JSON parsers and KPI calculations, plus E2E tests covering upload → allocation → filtering → export flows.
  - **GitHub Actions CI:** Run `tsc --noEmit`, `eslint`, `next build`, and `pytest` on every pull request.

