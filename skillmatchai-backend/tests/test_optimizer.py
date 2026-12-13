import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from api.optimizer import (  # noqa: E402
    build_candidate_matrix,
    compute_zone_proximity,
    normalize_skill,
    solve_deterministic_allocation,
)
from api.schemas import FeedbackRule, OptimizationOptions, Task, Volunteer  # noqa: E402


class TestOptimizer(unittest.TestCase):
    def test_skill_normalization_and_synonyms(self):
        self.assertEqual(normalize_skill("  CPR! "), "cardiopulmonary resuscitation")
        self.assertEqual(normalize_skill("GIS"), "geospatial mapping")

    def test_zone_proximity_hooghly_nadia(self):
        label, km, score = compute_zone_proximity("Arambagh", "Hooghly", "Arambagh")
        self.assertEqual(label, "Same Block")
        self.assertEqual(score, 20)
        self.assertEqual(km, 0.0)

        label2, km2, score2 = compute_zone_proximity("Chinsurah", "Hooghly", "Kalyani")
        self.assertIsNotNone(km2)
        self.assertLess(km2, 20.0)
        self.assertGreaterEqual(score2, 15)

    def test_constraints_certification_capacity_and_backups(self):
        volunteers = [
            Volunteer(
                id="v1",
                name="Dr. Ananya Sen",
                skills=["First Aid", "Triage", "Medical"],
                availability="available",
                location="Chinsurah",
                certifications=["MBBS", "BLS"],
                verified=True,
                max_tasks=1,
            ),
            Volunteer(
                id="v2",
                name="Rohan Das",
                skills=["First Aid", "Logistics"],
                availability="available",
                location="Chinsurah",
                certifications=[],
                verified=False,
                max_tasks=1,
            ),
            Volunteer(
                id="v3",
                name="Suman Pal",
                skills=["First Aid", "Medical"],
                availability="on-leave",
                location="Chinsurah",
                certifications=["MBBS"],
                verified=True,
                max_tasks=1,
            ),
            Volunteer(
                id="v4",
                name="Meera Roy",
                skills=["Crowd Management", "Distribution", "Logistics"],
                availability="available",
                location="Arambagh",
                certifications=["NSS Certified"],
                verified=True,
                max_tasks=1,
            ),
            Volunteer(
                id="v5",
                name="Arjun Bose",
                skills=["Logistics", "Supply Chain"],
                availability="available",
                location="Singur",
                certifications=[],
                verified=False,
                max_tasks=1,
            ),
        ]
        tasks = [
            Task(
                id="t-med",
                title="Emergency Flood Triage",
                required_skills=["Triage", "First Aid"],
                urgency_level="Critical",
                location="Chinsurah",
                required_certifications=["MBBS"],
                volunteers_needed=1,
            ),
            Task(
                id="t-rescue",
                title="Swift-Water Boat Rescue",
                required_skills=["Swift Water Rescue", "Boat Operation"],
                urgency_level="Critical",
                location="Arambagh",
                required_certifications=["Swift-Water Certified"],
                volunteers_needed=2,
            ),
            Task(
                id="t-relief",
                title="Relief Ration Distribution",
                required_skills=["Logistics", "Distribution"],
                urgency_level="High",
                location="Arambagh",
                volunteers_needed=2,
            ),
        ]

        opts = OptimizationOptions(strict_certification=True, offline_mode=True)
        matrix = build_candidate_matrix(volunteers, tasks, [], opts)
        allocs, alerts = solve_deterministic_allocation(volunteers, tasks, matrix, opts)

        by_id = {a.task_id: a for a in allocs}

        # t-med must pick v1 (v3 is on-leave, v2 lacks MBBS)
        self.assertEqual(by_id["t-med"].volunteer_id, "v1")
        self.assertEqual(by_id["t-med"].certification_status, "Verified")

        # t-rescue has no certified swimmer -> unassigned + critical shortage alert
        self.assertEqual(by_id["t-rescue"].volunteer_id, "unassigned")
        self.assertEqual(by_id["t-rescue"].confidence_score, 0)
        self.assertTrue(any(al.task_id == "t-rescue" and al.severity == "critical" for al in alerts))

        # t-relief needs 2 volunteers -> v4 + v5/v2
        self.assertEqual(len(by_id["t-relief"].team_members), 2)
        assigned_relief_ids = {m.volunteer_id for m in by_id["t-relief"].team_members}
        self.assertIn("v4", assigned_relief_ids)
        self.assertNotIn("v1", assigned_relief_ids)  # v1 max_tasks=1 already used

    def test_feedback_rejection_excludes_candidate(self):
        volunteers = [
            Volunteer(id="v1", name="Vol One", skills=["Logistics"], availability="available", location="Hooghly"),
            Volunteer(id="v2", name="Vol Two", skills=["Logistics"], availability="available", location="Hooghly"),
        ]
        tasks = [
            Task(id="t1", title="Supply Truck", required_skills=["Logistics"], urgency_level="High", location="Hooghly")
        ]
        feedback = [
            FeedbackRule(task_id="t1", volunteer_id="v1", decision="rejected", reason="Too far from camp")
        ]
        opts = OptimizationOptions(offline_mode=True)
        matrix = build_candidate_matrix(volunteers, tasks, feedback, opts)
        allocs, _ = solve_deterministic_allocation(volunteers, tasks, matrix, opts)
        self.assertEqual(allocs[0].volunteer_id, "v2")


class TestAPI(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_health_and_backward_compatible_payload(self):
        h = self.client.get("/api/v1/health")
        self.assertEqual(h.status_code, 200)
        self.assertEqual(h.json()["status"], "ok")

        # Minimal legacy payload (no optional disaster fields) must still work cleanly
        payload = {
            "volunteers": [
                {"id": "vol-1", "name": "Riya Sen", "skills": ["Python", "GIS"], "availability": "available"},
                {"id": "vol-2", "name": "Amit Roy", "skills": ["First Aid", "Logistics"], "availability": "available"},
            ],
            "tasks": [
                {
                    "id": "task-1",
                    "title": "Flood Damage Mapping",
                    "required_skills": ["Data Analysis", "Geospatial Mapping"],
                    "urgency_level": "High",
                }
            ],
            "options": {"offline_mode": True},
        }
        res = self.client.post("/api/v1/optimize-allocation", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(len(data["allocations"]), 1)
        self.assertEqual(data["allocations"][0]["volunteer_id"], "vol-1")
        self.assertEqual(data["stage_metrics"]["engine_mode"], "deterministic_fallback")


if __name__ == "__main__":
    unittest.main()
