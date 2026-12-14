"""Hybrid semantic embedding, multi-factor compatibility scoring, and exact bipartite solver."""

from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass
from typing import Callable, Awaitable

import httpx
import numpy as np
from scipy.optimize import linear_sum_assignment

from config import settings
from .schemas import LockedAssignment, ScoringSettings, Task, Volunteer

logger = logging.getLogger("skillmatch.ml")

# Domain taxonomy clusters used to normalize synonyms and bolster semantic similarity
# when exact wording differs (e.g., "Software Engineering" <-> "Python").
SKILL_CLUSTERS: dict[str, set[str]] = {
    "healthcare": {
        "medical", "medicine", "healthcare", "public health", "pediatrics", "nutrition",
        "nursing", "first aid", "cpr", "triage", "clinical", "health", "dietitian",
        "mental health", "psychology", "counseling", "crisis intervention", "cbt", "therapy",
    },
    "technology": {
        "python", "javascript", "typescript", "software engineering", "software", "coding",
        "programming", "web development", "it support", "hardware", "windows", "linux",
        "data science", "data analysis", "analytics", "sql", "machine learning", "ai", "excel",
    },
    "legal": {
        "law", "legal", "advocacy", "attorney", "compliance", "nonprofit compliance",
        "documentation", "negotiation", "policy", "regulation", "contracts", "immigration",
    },
    "logistics": {
        "logistics", "supply chain", "physical labor", "team coordination", "coordination",
        "operations", "inventory", "distribution", "emergency", "disaster relief", "driving",
    },
    "finance": {
        "accounting", "finance", "budgeting", "excel", "grant writing", "fundraising",
        "auditing", "bookkeeping", "financial literacy", "economics",
    },
    "education": {
        "teaching", "training", "workshop facilitation", "facilitation", "public speaking",
        "communication", "coaching", "mentoring", "pedagogy", "literacy", "tutoring",
    },
    "social_services": {
        "social work", "case management", "community outreach", "refugee support", "patience",
        "communication", "arabic", "french", "spanish", "mandarin", "translation", "bilingual",
    },
    "environment": {
        "environmental science", "environment", "gis", "data collection", "reporting",
        "iso 14001", "sustainability", "sanitation", "water", "audit", "conservation",
    },
}

AVAILABILITY_ELIGIBLE = {"available", "active", "open", "ready", "yes", "true"}

URGENCY_MULTIPLIER: dict[str, float] = {
    "Critical": 1.00,
    "High": 0.65,
    "Medium": 0.30,
    "Low": 0.00,
}

EXPERIENCE_SCORE: dict[str, float] = {
    "Expert": 100.0,
    "Senior": 85.0,
    "Mid": 70.0,
    "Junior": 55.0,
}


def normalize_skill(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9+#\s]", " ", text.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _skill_clusters_for(norm_skill: str) -> set[str]:
    matched_clusters: set[str] = set()
    tokens = set(norm_skill.split())
    for cluster_name, terms in SKILL_CLUSTERS.items():
        if norm_skill in terms or any(t in norm_skill or norm_skill in t for t in terms):
            matched_clusters.add(cluster_name)
        elif tokens & terms:
            matched_clusters.add(cluster_name)
    return matched_clusters


def _token_jaccard(a: str, b: str) -> float:
    ta = set(a.split())
    tb = set(b.split())
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


class EmbeddingEngine:
    """Generates and caches L2-normalized semantic embeddings with Gemini + local fallback."""

    LOCAL_SPACE = "local-semantic-projection-768"

    def __init__(self, dim: int = 768) -> None:
        self.dim = dim
        # Keyed by (embedding_space, text) so remote and local vector spaces never mix
        self._cache: dict[tuple[str, str], np.ndarray] = {}

    def clear_cache(self) -> None:
        self._cache.clear()

    def _local_embed(self, text: str) -> np.ndarray:
        norm = normalize_skill(text)
        vec = np.zeros(self.dim, dtype=np.float32)

        tokens = norm.split()
        clusters = _skill_clusters_for(norm)

        features: list[tuple[str, float]] = []
        for tok in tokens:
            features.append((f"tok:{tok}", 2.0))
            padded = f"^{tok}$"
            for n in (3, 4):
                for idx in range(max(0, len(padded) - n + 1)):
                    features.append((f"ng:{padded[idx:idx + n]}", 0.7))
        for cl in clusters:
            features.append((f"cluster:{cl}", 2.5))

        if not features:
            features.append((f"raw:{norm}", 1.0))

        for feat, weight in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=16).digest()
            idx1 = int.from_bytes(digest[0:4], "little") % self.dim
            idx2 = int.from_bytes(digest[4:8], "little") % self.dim
            sign1 = 1.0 if (digest[8] & 1) == 0 else -1.0
            sign2 = 1.0 if (digest[9] & 1) == 0 else -1.0
            vec[idx1] += sign1 * weight
            vec[idx2] += sign2 * (weight * 0.75)

        norm_val = float(np.linalg.norm(vec))
        if norm_val > 0:
            vec /= norm_val
        return vec

    async def _fetch_gemini_embeddings(
        self, texts: list[str], client: httpx.AsyncClient
    ) -> list[np.ndarray] | None:
        if not settings.gemini_api_key or not texts:
            return None

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_embedding_model}:batchEmbedContents"
        )
        headers = {
            "x-goog-api-key": settings.gemini_api_key,
            "Content-Type": "application/json",
        }

        vectors: list[np.ndarray] = []
        batch_size = 64
        try:
            for start in range(0, len(texts), batch_size):
                chunk = texts[start : start + batch_size]
                body = {
                    "requests": [
                        {
                            "model": f"models/{settings.gemini_embedding_model}",
                            "content": {"parts": [{"text": t}]},
                            "taskType": "SEMANTIC_SIMILARITY",
                            "outputDimensionality": self.dim,
                        }
                        for t in chunk
                    ]
                }
                resp = await client.post(url, json=body, headers=headers)
                if resp.status_code != 200:
                    logger.warning(
                        "Gemini embedding API returned non-200; using local semantic fallback",
                        extra={"status_code": resp.status_code},
                    )
                    return None
                payload = resp.json()
                embeddings = payload.get("embeddings", [])
                if len(embeddings) != len(chunk):
                    return None
                for item in embeddings:
                    arr = np.asarray(item.get("values", []), dtype=np.float32)
                    if arr.shape != (self.dim,):
                        return None
                    n = float(np.linalg.norm(arr))
                    if n > 0:
                        arr = arr / n
                    vectors.append(arr)
            return vectors
        except Exception as exc:
            logger.warning(
                "Gemini embedding request failed; using local semantic fallback",
                extra={"detail": str(exc)},
            )
            return None

    async def embed_texts(
        self, texts: list[str], client: httpx.AsyncClient | None = None
    ) -> tuple[dict[str, np.ndarray], str]:
        unique = list(dict.fromkeys(t.strip() for t in texts if t and t.strip()))

        if settings.gemini_api_key and client is not None:
            remote_space = settings.gemini_embedding_model
            missing_remote = [t for t in unique if (remote_space, t) not in self._cache]
            remote_ok = True
            if missing_remote:
                remote_vecs = await self._fetch_gemini_embeddings(missing_remote, client)
                if remote_vecs is not None:
                    for text, vec in zip(missing_remote, remote_vecs):
                        self._cache[(remote_space, text)] = vec
                else:
                    remote_ok = False
            if remote_ok:
                return {t: self._cache[(remote_space, t)] for t in unique}, remote_space

        local_space = self.LOCAL_SPACE
        for text in unique:
            if (local_space, text) not in self._cache:
                self._cache[(local_space, text)] = self._local_embed(text)
        return {t: self._cache[(local_space, t)] for t in unique}, local_space


_shared_embedding_engine = EmbeddingEngine(dim=settings.embedding_dim)


def get_embedding_engine() -> EmbeddingEngine:
    return _shared_embedding_engine


@dataclass
class SolvedMatch:
    task_id: str
    volunteer_id: str
    confidence_score: int
    skill_match_score: float
    matched_skills: list[str]
    missing_skills: list[str]
    is_locked: bool
    status: str  # matched | partial | unmatched | confirmed


@dataclass
class OptimizationOutput:
    matches: list[SolvedMatch]
    embedding_provider: str
    embedding_dim: int
    matrix_shape: list[int]


def _pair_skill_similarity(
    vol_skill: str,
    req_skill: str,
    vectors: dict[str, np.ndarray],
) -> float:
    nv = normalize_skill(vol_skill)
    nr = normalize_skill(req_skill)
    if nv == nr:
        return 1.0

    vv = vectors.get(vol_skill.strip())
    rv = vectors.get(req_skill.strip())
    cosine = float(np.clip(np.dot(vv, rv), 0.0, 1.0)) if vv is not None and rv is not None else 0.0

    vc = _skill_clusters_for(nv)
    rc = _skill_clusters_for(nr)
    cluster_sim = (len(vc & rc) / len(vc | rc)) if (vc and rc) else 0.0

    tok_sim = _token_jaccard(nv, nr)
    substr_bonus = 0.25 if (nv in nr or nr in nv) and min(len(nv), len(nr)) >= 3 else 0.0

    score = 0.50 * cosine + 0.30 * cluster_sim + 0.20 * max(tok_sim, substr_bonus)
    return float(np.clip(score, 0.0, 0.99))


def _is_volunteer_available(v: Volunteer, strict_availability: bool) -> bool:
    if not strict_availability:
        return True
    avail = v.availability.strip().lower()
    return avail in AVAILABILITY_ELIGIBLE


def _operational_alignment(
    v: Volunteer, t: Task, strict_location: bool
) -> tuple[float, bool]:
    """Returns (operational_score 0..100, is_feasible)."""
    # Hours constraint
    if v.max_hours is not None and t.estimated_hours is not None and t.estimated_hours > v.max_hours:
        return 0.0, False

    # Language constraint
    lang_score = 75.0
    if t.required_languages:
        vol_langs = {l.strip().lower() for l in v.languages} | {
            normalize_skill(s) for s in v.skills
        }
        req_langs = {l.strip().lower() for l in t.required_languages}
        overlap = len(req_langs & vol_langs)
        if overlap == 0:
            return 0.0, False
        lang_score = 100.0 * (overlap / len(req_langs))

    # Location constraint
    loc_score = 75.0
    if t.location and v.location:
        tl = t.location.strip().lower()
        vl = v.location.strip().lower()
        if tl == "remote" or tl == vl:
            loc_score = 100.0
        elif strict_location:
            return 0.0, False
        else:
            loc_score = 45.0
    elif t.location and t.location.strip().lower() == "remote":
        loc_score = 100.0

    exp_score = EXPERIENCE_SCORE.get(v.experience_level or "", 72.0)
    hist_score = float(v.success_rate) if v.success_rate is not None else 75.0
    avail_bonus = 100.0 if v.availability.strip().lower() in AVAILABILITY_ELIGIBLE else 20.0

    op_score = (
        0.30 * exp_score
        + 0.25 * hist_score
        + 0.20 * loc_score
        + 0.15 * lang_score
        + 0.10 * avail_bonus
    )
    return float(np.clip(op_score, 0.0, 100.0)), True


async def solve_optimal_allocation(
    volunteers: list[Volunteer],
    tasks: list[Task],
    scoring: ScoringSettings,
    locked_assignments: list[LockedAssignment] | None = None,
    http_client: httpx.AsyncClient | None = None,
    progress_cb: Callable[[str, str], Awaitable[None]] | None = None,
) -> OptimizationOutput:
    """Runs embedding generation, compatibility matrix construction, and Hungarian matching."""
    engine = get_embedding_engine()

    # Collect all unique skill strings & composite profiles for batch embedding
    all_texts: list[str] = []
    vol_profiles: dict[str, str] = {}
    task_profiles: dict[str, str] = {}

    for v in volunteers:
        all_texts.extend(v.skills)
        prof = f"{v.role or 'Volunteer'}: {', '.join(v.skills)}"
        vol_profiles[v.id] = prof
        all_texts.append(prof)

    for t in tasks:
        all_texts.extend(t.required_skills)
        prof = f"{t.title} ({t.category or t.urgency_level}): {', '.join(t.required_skills)}"
        task_profiles[t.id] = prof
        all_texts.append(prof)

    if progress_cb:
        await progress_cb(
            "embed",
            f"Generating semantic skill embeddings (dim={engine.dim}) for {len(volunteers)} volunteers and {len(tasks)} tasks...",
        )

    vectors, emb_provider = await engine.embed_texts(all_texts, client=http_client)

    if progress_cb:
        await progress_cb(
            "matrix",
            f"Computing {len(volunteers)}×{len(tasks)} cosine similarity and constraint compatibility matrix...",
        )

    vol_idx_by_id = {v.id: idx for idx, v in enumerate(volunteers)}
    task_idx_by_id = {t.id: idx for idx, t in enumerate(tasks)}

    n_v = len(volunteers)
    n_t = len(tasks)
    conf_matrix = np.zeros((n_v, n_t), dtype=np.float64)
    skill_matrix = np.zeros((n_v, n_t), dtype=np.float64)
    utility_matrix = np.zeros((n_v, n_t), dtype=np.float64)
    feasible_matrix = np.zeros((n_v, n_t), dtype=bool)
    matched_skills_map: dict[tuple[int, int], list[str]] = {}
    missing_skills_map: dict[tuple[int, int], list[str]] = {}

    # Normalize confidence weights across skill + operational dimensions
    denom = scoring.skill_weight + scoring.operational_weight
    w_skill = (scoring.skill_weight / denom) if denom > 0 else 0.80
    w_op = (scoring.operational_weight / denom) if denom > 0 else 0.20

    for i, v in enumerate(volunteers):
        v_avail = _is_volunteer_available(v, scoring.strict_availability)
        v_vec = vectors.get(vol_profiles[v.id])

        for j, t in enumerate(tasks):
            req_sims: list[float] = []
            matched: list[str] = []
            missing: list[str] = []

            for req in t.required_skills:
                best = max(_pair_skill_similarity(vs, req, vectors) for vs in v.skills)
                req_sims.append(best)
                if best >= 0.45:
                    matched.append(req)
                else:
                    missing.append(req)

            coverage = (sum(req_sims) / len(req_sims)) * 100.0
            t_vec = vectors.get(task_profiles[t.id])
            prof_cos = (
                float(np.clip(np.dot(v_vec, t_vec), 0.0, 1.0)) * 100.0
                if v_vec is not None and t_vec is not None
                else coverage
            )
            skill_score = 0.80 * coverage + 0.20 * prof_cos
            op_score, op_feasible = _operational_alignment(v, t, scoring.strict_location)

            conf = float(np.clip(round(w_skill * skill_score + w_op * op_score), 0.0, 100.0))
            urg_mult = URGENCY_MULTIPLIER.get(t.urgency_level, 0.30)
            utility = conf * (1.0 + scoring.urgency_weight * urg_mult)

            skill_matrix[i, j] = round(skill_score, 1)
            conf_matrix[i, j] = conf
            utility_matrix[i, j] = utility
            feasible_matrix[i, j] = bool(v_avail and op_feasible)
            matched_skills_map[(i, j)] = matched
            missing_skills_map[(i, j)] = missing

    # Process locked assignments first
    locked_task_to_vol: dict[str, str] = {}
    vol_used_slots: dict[str, int] = {v.id: 0 for v in volunteers}
    for lock in locked_assignments or []:
        if (
            lock.task_id in task_idx_by_id
            and lock.volunteer_id in vol_idx_by_id
            and lock.task_id not in locked_task_to_vol
        ):
            vol = volunteers[vol_idx_by_id[lock.volunteer_id]]
            if vol_used_slots[vol.id] < vol.max_tasks:
                locked_task_to_vol[lock.task_id] = lock.volunteer_id
                vol_used_slots[vol.id] += 1

    if progress_cb:
        await progress_cb(
            "solve",
            f"Solving global bipartite linear assignment (Hungarian algorithm) with {len(locked_task_to_vol)} locked pair(s)...",
        )

    unlocked_task_indices = [
        j for j, t in enumerate(tasks) if t.id not in locked_task_to_vol
    ]

    # Expand remaining volunteer capacity into slots
    slot_to_vol_idx: list[int] = []
    for i, v in enumerate(volunteers):
        remaining = max(0, v.max_tasks - vol_used_slots[v.id])
        # Cap expansion at number of unlocked tasks to keep matrix compact
        for _ in range(min(remaining, len(unlocked_task_indices))):
            slot_to_vol_idx.append(i)

    unlocked_assignment: dict[int, int] = {}  # task_idx -> vol_idx

    if slot_to_vol_idx and unlocked_task_indices:
        n_slots = len(slot_to_vol_idx)
        n_ut = len(unlocked_task_indices)
        infeasible_cost = 1e9
        # Rectangular matrix: [n_slots, n_ut + n_slots]
        # Real task columns take -utility when feasible & >= min_feasible_score; dummy columns cost 0.0.
        cost_matrix = np.zeros((n_slots, n_ut + n_slots), dtype=np.float64)
        cost_matrix[:, :n_ut] = infeasible_cost

        for r, v_idx in enumerate(slot_to_vol_idx):
            for c, t_idx in enumerate(unlocked_task_indices):
                conf = conf_matrix[v_idx, t_idx]
                if feasible_matrix[v_idx, t_idx] and conf >= scoring.min_feasible_score:
                    cost_matrix[r, c] = -max(1e-3, utility_matrix[v_idx, t_idx])

        row_ind, col_ind = linear_sum_assignment(cost_matrix)
        for r, c in zip(row_ind, col_ind):
            if c < n_ut and cost_matrix[r, c] < 0.0:
                t_idx = unlocked_task_indices[c]
                v_idx = slot_to_vol_idx[r]
                unlocked_assignment[t_idx] = v_idx

    matches: list[SolvedMatch] = []
    for j, t in enumerate(tasks):
        if t.id in locked_task_to_vol:
            v_id = locked_task_to_vol[t.id]
            v_idx = vol_idx_by_id[v_id]
            conf = max(1, int(conf_matrix[v_idx, j]))
            matches.append(
                SolvedMatch(
                    task_id=t.id,
                    volunteer_id=v_id,
                    confidence_score=conf,
                    skill_match_score=float(skill_matrix[v_idx, j]),
                    matched_skills=matched_skills_map[(v_idx, j)],
                    missing_skills=missing_skills_map[(v_idx, j)],
                    is_locked=True,
                    status="confirmed",
                )
            )
        elif j in unlocked_assignment:
            v_idx = unlocked_assignment[j]
            v = volunteers[v_idx]
            conf = int(conf_matrix[v_idx, j])
            status = "matched" if conf >= scoring.matched_threshold else "partial"
            matches.append(
                SolvedMatch(
                    task_id=t.id,
                    volunteer_id=v.id,
                    confidence_score=conf,
                    skill_match_score=float(skill_matrix[v_idx, j]),
                    matched_skills=matched_skills_map[(v_idx, j)],
                    missing_skills=missing_skills_map[(v_idx, j)],
                    is_locked=False,
                    status=status,
                )
            )
        else:
            matches.append(
                SolvedMatch(
                    task_id=t.id,
                    volunteer_id="unassigned",
                    confidence_score=0,
                    skill_match_score=0.0,
                    matched_skills=[],
                    missing_skills=list(t.required_skills),
                    is_locked=False,
                    status="unmatched",
                )
            )

    return OptimizationOutput(
        matches=matches,
        embedding_provider=emb_provider,
        embedding_dim=engine.dim,
        matrix_shape=[n_v, n_t],
    )
