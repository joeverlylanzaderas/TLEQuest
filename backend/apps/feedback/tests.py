# backend/apps/feedback/tests.py
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User
from . import questions
from .models import AppReview


def payload(**over):
    data = {
        "grade_section": "Grade 8 - Stella", "phone_model": "Samsung A15", "android_version": "14", "overall_rating": 5,
        "sus_answers": [5, 1, 5, 1, 5, 1, 5, 1, 5, 1], "functionality_answers": [4] * 12,
        "feature_checklist": {"login": "full", "submit_photo": "partly", "nonsense": "full"},
        "extra_answers": {"sample_helped": 5, "workload_lessened": 4},
        "recommend_score": 10, "would_use_again": "yes", "liked": "Easy", "confusing": "", "broken": "", "change": "",
    }
    data.update(over)
    return data


class SusScoreTests(TestCase):
    def test_perfect_and_worst(self):
        self.assertEqual(questions.sus_score([5, 1] * 5), 100.0)
        self.assertEqual(questions.sus_score([1, 5] * 5), 0.0)
        self.assertEqual(questions.sus_score([3] * 10), 50.0)


class FeedbackApiTests(TestCase):
    def setUp(self):
        self.student = User.objects.create_user("S1", "pw", role="student")
        self.teacher = User.objects.create_user("T1", "pw", role="teacher")
        self.admin = User.objects.create_user("A1", "pw", role="admin")
        self.c = APIClient()

    def test_student_submits_and_resubmits(self):
        self.c.force_authenticate(self.student)
        self.assertEqual(self.c.get("/api/feedback/mine/").json(), {"submitted": False})
        r = self.c.post("/api/feedback/mine/", payload(), format="json")
        self.assertEqual(r.status_code, 201, r.content)
        rev = AppReview.objects.get(user=self.student)
        self.assertEqual(rev.sus_score, 100.0)
        self.assertEqual(rev.feature_checklist, {"login": "full", "submit_photo": "partly"})  # unknown key dropped
        self.assertEqual(rev.extra_answers, {"sample_helped": 5})  # teacher-only key dropped
        r = self.c.post("/api/feedback/mine/", payload(overall_rating=3), format="json")
        self.assertEqual(r.status_code, 200)
        rev.refresh_from_db()
        self.assertEqual((rev.overall_rating, rev.submit_count), (3, 2))
        self.assertEqual(AppReview.objects.count(), 1)

    def test_validation(self):
        self.c.force_authenticate(self.student)
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(sus_answers=[5] * 9), format="json").status_code, 400)
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(functionality_answers=[6] * 12), format="json").status_code, 400)
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(grade_section=""), format="json").status_code, 400)
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(phone_model=""), format="json").status_code, 400)
        self.c.force_authenticate(self.teacher)  # teachers do not need a grade section
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(grade_section=""), format="json").status_code, 201)

    def test_admin_cannot_review_and_only_admin_sees_results(self):
        self.c.force_authenticate(self.admin)
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(), format="json").status_code, 403)
        self.c.force_authenticate(self.student)
        for url in ("summary/", "responses/", "export/"):
            self.assertEqual(self.c.get("/api/feedback/" + url).status_code, 403)

    def test_summary_responses_export(self):
        self.c.force_authenticate(self.student)
        self.c.post("/api/feedback/mine/", payload(), format="json")
        self.c.force_authenticate(self.teacher)
        self.c.post("/api/feedback/mine/", payload(sus_answers=[3] * 10, recommend_score=5, would_use_again="maybe"), format="json")
        self.c.force_authenticate(self.admin)
        s = self.c.get("/api/feedback/summary/").json()
        self.assertEqual(s["total"], 2)
        self.assertEqual(s["sus"]["mean"], 75.0)
        self.assertEqual(s["sus"]["by_role"], {"student": 100.0, "teacher": 50.0})
        self.assertEqual(s["recommend"]["nps"], 0)  # one promoter, one detractor
        self.assertEqual(s["response_rate"]["student"], {"responded": 1, "total": 1})
        only_t = self.c.get("/api/feedback/summary/?role=teacher").json()
        self.assertEqual(only_t["total"], 1)
        self.assertEqual(len(self.c.get("/api/feedback/responses/?q=Samsung").json()), 2)
        csv_text = self.c.get("/api/feedback/export/").content.decode("utf-8")
        self.assertIn("SUS10", csv_text)
        self.assertEqual(len(csv_text.strip().splitlines()), 3)

    def test_questions_follow_role(self):
        self.c.force_authenticate(self.teacher)
        q = self.c.get("/api/feedback/questions/").json()
        self.assertEqual(len(q["sus"]), 10)
        self.assertEqual(len(q["functionality"]), 12)
        self.assertIn("create_quest", [f["key"] for f in q["features"]])

    def test_admin_can_delete_a_review(self):
        self.c.force_authenticate(self.student)
        self.c.post("/api/feedback/mine/", payload(), format="json")
        rev = AppReview.objects.get(user=self.student)
        self.assertEqual(self.c.delete(f"/api/feedback/responses/{rev.id}/").status_code, 403)  # not an admin
        self.c.force_authenticate(self.admin)
        self.assertEqual(self.c.delete(f"/api/feedback/responses/{rev.id}/").status_code, 204)
        self.assertFalse(AppReview.objects.exists())
        self.assertEqual(self.c.delete(f"/api/feedback/responses/{rev.id}/").status_code, 404)
        self.c.force_authenticate(self.student)  # the tester can send a fresh review
        self.assertEqual(self.c.post("/api/feedback/mine/", payload(), format="json").status_code, 201)
