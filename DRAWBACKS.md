# Existing Drawbacks — SkillMatch AI

This document details the technical, architectural, algorithmic, and UX drawbacks observed across the `skillmatchai` (Next.js frontend) and `skillmatchai-backend` (FastAPI backend) codebase.

---

## 1. ML / Algorithmic & Core Matching Drawbacks

### 1.1 Theatrical ML Pipeline vs. Actual Implementation
- **File:** `skillmatchai/src/app/dashboard/components/TerminalEngine.tsx` vs. `skillmatchai-backend/api/service.py`
- The frontend `TerminalEngine` displays simulated terminal logs claiming to:
  - *"Generating skill embeddings (dim=768)..."*
  - *"Computing skill vectors for N volunteers..."*
  - *"Running cosine similarity matrix (V×T)..."*
  - *"Applying availability and priority weights..."*
- In reality, `skillmatchai-backend/api/service.py` performs **no embedding generation, no cosine similarity computation, no mathematical weighting, and no combinatorial optimization**. Every step before `"Sending allocation request to Gemini AI..."` is purely a timed UI animation (`6000ms` hardcoded delay before firing the `fetch` request).

### 1.2 Unconstrained LLM Prompting Instead of Mathematical Optimization
- The entire matching logic is delegated to a single zero-shot prompt sent to `gemini-2.0-flash` (or `llama-3.1-8b-instant` on Groq as fallback) via `_build_prompt()`.
- **No hard constraint enforcement:**
  - Nothing prevents the LLM from assigning the same `volunteer_id` to multiple tasks (violating the prompt's *"one-to-one"* instruction).
  - `Volunteer.availability` is an unconstrained `str` in `api/schemas.py`, and the prompt never explicitly instructs the model to skip volunteers marked `"assigned"` or `"on-leave"`.
  - Nothing guarantees that returned `task_id` or `volunteer_id` values actually exist in the request payload, or that every input task appears in the response.
- **Uncalibrated confidence scores:** `confidence_score` (1–100) is an LLM-generated token rather than a mathematically derived similarity or probability metric. Scores are non-deterministic (`temperature: 0.2`) and can differ drastically when falling back from Gemini 2.0 Flash to Llama 3.1 8B.
- **Severe scalability limits:** Both `_call_gemini` and `_call_groq` cap responses at `4096` output tokens (`maxOutputTokens: 4096` / `max_tokens: 4096`). Passing the entire volunteer roster and task list in a single prompt breaks down for medium-to-large datasets (~30–50+ tasks with reasoning text), causing truncated JSON arrays and `502` parse failures.

### 1.3 No Output Schema Validation
- **File:** `skillmatchai-backend/api/service.py` (`_sanitize_response`)
- `_sanitize_response` strips markdown fences and slices from the first `[` to the last `]` before calling `json.loads()`.
- There is no Pydantic validation on the parsed LLM response (no verification of required keys `task_id`, `volunteer_id`, `confidence_score`, `allocation_reasoning`, no range clamping for `0–100`, and no fallback/repair if the LLM returns an object wrapper like `{"allocations": [...]}` or trailing text containing `]`).
- Neither Gemini's structured output (`responseMimeType: "application/json"` / `responseSchema`) nor Groq's JSON mode is enabled.

### 1.4 Ignored Domain Signals in API & Parsers
- `skillmatchai/src/lib/mockData.ts` models rich operational attributes (`experienceLevel`, `location`, `languages`, `deadline`, `estimatedHours`, `successRate`, `category`), yet `api/schemas.py` and `src/lib/api.ts` only accept `id`, `name`, `skills`, `availability` (volunteers) and `id`, `title`, `required_skills`, `urgency_level` (tasks). Geographic constraints, time-window conflicts, workload capacity, and language requirements cannot be factored into matching.

---

## 2. Backend Reliability, Security & Architecture Drawbacks

### 2.1 Zero Authentication, Authorization, or Rate Limiting
- **File:** `skillmatchai-backend/main.py`
- `CORSMiddleware` is configured with `allow_origins=["*"]`, `allow_methods=["*"]`, and `allow_headers=["*"]`.
- `POST /api/v1/optimize-allocation` has no API key, JWT auth, or rate limiting, leaving the deployed backend open to unauthorized callers exhausting the owner's Gemini and Groq API quotas.

### 2.2 API Key Handling & Missing Fast-Fail Validation
- **File:** `skillmatchai-backend/api/service.py` (lines 11–14, 62–105)
- `GEMINI_URL` interpolates `settings.gemini_api_key` directly into the URL query string at module import time (`?key=...`). Unlike `_call_groq` (which checks `if not settings.groq_api_key`), `_call_gemini` does not check for an empty key before making HTTP requests, and query-string keys risk accidental exposure in HTTP proxy/debug logs.

### 2.3 Incomplete Retry & Connection Pooling Logic
- **File:** `skillmatchai-backend/api/service.py`
- Only HTTP `429` and `httpx.TimeoutException` trigger retries. Transient server errors (`500`, `502`, `503`) from Gemini or Groq hit `response.raise_for_status()`, fall into `except Exception`, and immediately abort all remaining retries for that provider.
- A brand-new `httpx.AsyncClient` is created inside the retry loop on every attempt instead of reusing a persistent client/connection pool.
- Worst-case sequential retries across Gemini (3 × 40s timeout + 15s backoff) and Groq (3 × 40s timeout + 15s backoff) can exceed 4 minutes, far beyond typical browser/Vercel/reverse-proxy timeouts.

### 2.4 Prompt Injection Vulnerability
- **File:** `skillmatchai-backend/api/service.py` (`_build_prompt`)
- Untrusted CSV/JSON values (`title`, `skills`, `availability`, `required_skills`) are interpolated directly into plain-text f-strings without escaping or structural isolation, allowing maliciously crafted input rows to inject instructions into the LLM prompt.

### 2.5 No Persistence, Health Check, or Dead-Code Cleanup
- **No database:** All allocations are stateless and ephemeral; refreshing the browser wipes results.
- **No health endpoint:** `api/routes.py` only exposes `POST /api/v1/optimize-allocation` (no `GET /health` for Railway/container readiness probes).
- **Dead code:** `HF_URL` (`mistralai/Mistral-7B-Instruct-v0.2`) is defined on line 16 of `service.py` and never referenced.

---

## 3. Frontend Bugs, State Disconnection & UX Drawbacks

### 3.1 Critical JSON Parsing Bug (`skills.split('|')` on Arrays)
- **File:** `skillmatchai/src/lib/api.ts` (lines 44–71)
- Both `parseVolunteers` and `parseTasks` parse `.json` files via `JSON.parse(text)` and then unconditionally call `r.skills.split('|')` and `r.required_skills.split('|')`.
- While the root `README.md` documents JSON payloads with string arrays (`"skills": ["Python", "Teaching"]`), uploading a JSON file using arrays crashes at runtime with `TypeError: r.skills.split is not a function`.

### 3.2 Fragile Custom CSV Parser & Unsafe CSV Export
- **CSV Import (`src/lib/api.ts`, `parseCSVRows`):** Uses `line.split(',')` instead of an RFC-4180 parser. Any quoted field containing a comma (e.g., `"San Francisco, CA"` or `"Python, SQL"`) splits into extra columns and corrupts row alignment.
- **CSV Export (`src/app/dashboard/components/ResultsSection.tsx`, `exportToCSV`):**
  - Triggers a download even when `filtered.length === 0`.
  - Replaces `"` with `'` instead of standard CSV double-quote escaping (`""`).
  - Does not sanitize leading formula characters (`=`, `+`, `-`, `@`), exposing Excel/Sheets users to CSV formula injection.

### 3.3 Disconnected State Across Pages (Mock Data Hardcoded in `/volunteers` and `/tasks`)
- **Files:** `src/app/dashboard/page.tsx`, `src/app/volunteers/components/VolunteersTable.tsx`, `src/app/tasks/components/TasksTable.tsx`
- `AllocationProvider` only wraps `DashboardPage`, not `AppLayout` or `RootLayout`.
- Navigating to `/volunteers` or `/tasks` always renders static `MOCK_VOLUNTEERS` and `MOCK_TASKS` regardless of what the user uploaded or matched on `/dashboard`.
- Header counts are hardcoded and inconsistent with the mock arrays (e.g., `VolunteersHeader.tsx` claims `"24 registered volunteers · 19 currently assigned · 1 on leave"` while `MOCK_VOLUNTEERS` contains 12 entries).

### 3.4 Broken Links, Non-Functional Buttons & Hardcoded Demo Values
- **Missing `/settings` route:** `Sidebar.tsx` links to `/settings`, which results in a 404 (`not-found.tsx`).
- **Stubbed action buttons:** `"Add Task"` (`TasksHeader.tsx`), `"Add Volunteer"` (`VolunteersHeader.tsx`), View (`Eye`) / Edit (`Edit2`) row actions, `"Assign volunteer"` (`UserPlus` — only shows a toast), and `"Not signed in"` profile button (`Sidebar.tsx`) have no real modals, forms, or state updates.
- **Hardcoded dates & fallbacks:**
  - `DashboardHeader.tsx`: `"SPRING CAMPAIGN 2026"` and `"Last run: 2h ago"`.
  - `ResultsSection.tsx`: `"Last updated Apr 10, 2026 at 17:09"`.
  - `TasksTable.tsx`: `const today = new Date('2026-04-10')` for deadline urgency calculations.
  - `KPIBentoGrid.tsx`: falls back to `79%` utilization and `24` volunteers when no roster is uploaded.
- **File clear bug (`UploadSection.tsx`):** Clicking the `X` button to remove an uploaded file clears local component state (`setParsedVolunteers([])`), but never clears `AllocationContext` (`setVolunteers([])` / `setTasks([])`) and does not reset `inputRef.current.value`, preventing immediate re-upload of the same filename.

---

## 4. Build, Configuration & Testing Drawbacks

- **Type & lint errors ignored on build (`skillmatchai/next.config.mjs`):** `typescript: { ignoreBuildErrors: true }` and `eslint: { ignoreDuringBuilds: true }` allow broken types or lint issues to pass `npm run build` silently.
- **Misconfigured `start` script (`skillmatchai/package.json`):** `"start"` executes `next dev -p 4028` instead of `next start` (which is tucked under `"serve"`).
- **Leftover scaffolding & unused `.env` secrets (`skillmatchai/src/app/layout.tsx`, `skillmatchai/.env`):**
  - `layout.tsx` loads external scripts from `static.rocket.new` (`rocket-web.js` and `rocket-shot.js`).
  - `skillmatchai/.env` is tracked/present in the repo with unused placeholder variables (`SUPABASE`, `OPENAI`, `ANTHROPIC`, `PERPLEXITY`, `STRIPE`, `GA`, `ADSENSE`) alongside a hardcoded `NEXT_PUBLIC_API_URL`.
- **Zero automated tests:** There are no backend unit/API tests (`pytest`) and no frontend unit or E2E tests (Vitest/Jest/Playwright) anywhere in the repository.

