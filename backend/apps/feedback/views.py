# backend/apps/feedback/views.py
import csv
from collections import Counter

from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.audit import log_action
from apps.accounts.models import User
from apps.accounts.permissions import IsAdmin
from . import questions
from .models import AppReview
from .serializers import AppReviewReadSerializer, AppReviewWriteSerializer


def _tester_role(user):
    return user.role if user.role in ("student", "teacher") else None


class QuestionsView(APIView):
    """The questionnaire wording for the signed-in user's role."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        role = _tester_role(request.user) or request.query_params.get("role") or "student"
        return Response(questions.questionnaire(role))


class MyReviewView(APIView):
    """GET: my review (or {"submitted": false}). POST/PUT: send it, or send it again to replace the earlier answers."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        review = AppReview.objects.filter(user=request.user).select_related("user", "user__profile").first()
        if not review:
            return Response({"submitted": False})
        return Response({"submitted": True, "review": AppReviewReadSerializer(review).data})

    def post(self, request):
        role = _tester_role(request.user)
        if not role:
            return Response({"detail": "Only students and teachers can review the app."}, status=status.HTTP_403_FORBIDDEN)
        ser = AppReviewWriteSerializer(data=request.data, context={"role": role})
        ser.is_valid(raise_exception=True)
        existing = AppReview.objects.filter(user=request.user).first()
        if existing:
            for k, v in ser.validated_data.items():
                setattr(existing, k, v)
            existing.role = role
            existing.submit_count += 1
            existing.save()
            review = existing
        else:
            review = AppReview.objects.create(user=request.user, role=role, **ser.validated_data)
        return Response({"submitted": True, "review": AppReviewReadSerializer(review).data},
                        status=status.HTTP_200_OK if existing else status.HTTP_201_CREATED)

    put = post


# ---- developer (admin) side ---------------------------------------------------------------------------------

def _mean(values):
    values = [v for v in values if v is not None]
    return round(sum(values) / len(values), 2) if values else None


def _filtered(request):
    qs = AppReview.objects.select_related("user", "user__profile")
    role = request.query_params.get("role")
    if role in ("student", "teacher"):
        qs = qs.filter(role=role)
    return qs


class AdminSummaryView(APIView):
    """Scores and chart data for the admin page. ?role=student|teacher narrows it to one group."""
    permission_classes = [IsAdmin]

    def get(self, request):
        reviews = list(_filtered(request))
        n = len(reviews)

        scores = [r.sus_score for r in reviews if len(r.sus_answers) == 10]
        sus_items = []
        for i, text in enumerate(questions.SUS_ITEMS):
            col = [r.sus_answers[i] for r in reviews if len(r.sus_answers) == 10]
            raw = _mean(col)
            contrib = _mean([(a - 1) if i % 2 == 0 else (5 - a) for a in col])  # 0-4, higher is better for every item
            sus_items.append({"number": i + 1, "text": text, "positive": i % 2 == 0, "mean": raw, "contribution": contrib})
        sus_mean = _mean(scores)
        sus_by_role = {}
        for role in ("student", "teacher"):
            sus_by_role[role] = _mean([r.sus_score for r in reviews if r.role == role])
        sus_buckets = Counter()
        for s in scores:
            sus_buckets[min(int(s // 10) * 10, 90)] += 1

        func_items = []
        for i, text in enumerate(questions.FUNCTIONALITY_ITEMS):
            col = [r.functionality_answers[i] for r in reviews if len(r.functionality_answers) == 12]
            group = next(k for (k, _g, lo, hi) in questions.FUNCTIONALITY_SUBSCALES if lo <= i < hi)
            func_items.append({"number": i + 1, "text": text, "group": group, "mean": _mean(col)})
        subscales = []
        for key, label, lo, hi in questions.FUNCTIONALITY_SUBSCALES:
            vals = [v["mean"] for v in func_items[lo:hi]]
            subscales.append({"key": key, "label": label, "mean": _mean(vals)})
        all_func = [sum(r.functionality_answers) / 12 for r in reviews if len(r.functionality_answers) == 12]

        ratings = Counter(r.overall_rating for r in reviews)

        checklist = {}
        for role in ("student", "teacher"):
            rows = []
            role_reviews = [r for r in reviews if r.role == role]
            for key, label in questions.features_for(role):
                c = Counter(r.feature_checklist.get(key) for r in role_reviews)
                rows.append({"key": key, "label": label, "full": c["full"], "partly": c["partly"], "none": c["none"],
                             "untried": c[None]})
            checklist[role] = rows

        extra = {}
        for role in ("student", "teacher"):
            role_reviews = [r for r in reviews if r.role == role]
            extra[role] = [
                {"key": k, "text": t, "mean": _mean([r.extra_answers.get(k) for r in role_reviews]),
                 "n": sum(1 for r in role_reviews if r.extra_answers.get(k) is not None)}
                for k, t in questions.EXTRA_ITEMS[role]
            ]

        rec = [r.recommend_score for r in reviews if r.recommend_score is not None]
        prom = sum(1 for v in rec if v >= 9)
        det = sum(1 for v in rec if v <= 6)
        nps = round((prom - det) * 100 / len(rec)) if rec else None
        rec_dist = Counter(rec)

        would = Counter(r.would_use_again for r in reviews if r.would_use_again)
        devices = Counter(r.phone_model.strip().title() for r in reviews if r.phone_model.strip())
        android = Counter(r.android_version.strip() for r in reviews if r.android_version.strip())

        students_total = User.objects.filter(role="student", is_active=True).count()
        teachers_total = User.objects.filter(role="teacher", is_active=True).count()
        responded = Counter(r.role for r in AppReview.objects.all())

        return Response({
            "total": n,
            "response_rate": {
                "student": {"responded": responded["student"], "total": students_total},
                "teacher": {"responded": responded["teacher"], "total": teachers_total},
            },
            "rating": {"mean": _mean([r.overall_rating for r in reviews]), "distribution": {str(i): ratings[i] for i in range(1, 6)}},
            "sus": {
                "mean": sus_mean, "label": questions.sus_label(sus_mean), "by_role": sus_by_role,
                "min": min(scores) if scores else None, "max": max(scores) if scores else None,
                "items": sus_items,
                "distribution": [{"range": f"{b}-{b + 10 if b < 90 else 100}", "count": sus_buckets[b]} for b in range(0, 100, 10)],
            },
            "functionality": {"mean": _mean(all_func), "subscales": subscales, "items": func_items},
            "checklist": checklist,
            "extra": extra,
            "recommend": {
                "nps": nps, "mean": _mean(rec), "promoters": prom, "detractors": det, "passives": len(rec) - prom - det,
                "distribution": [{"score": i, "count": rec_dist[i]} for i in range(0, 11)],
            },
            "would_use": {k: would[k] for k, _ in questions.WOULD_USE_CHOICES},
            "devices": [{"name": k, "count": v} for k, v in devices.most_common(10)],
            "android": [{"name": k, "count": v} for k, v in android.most_common(10)],
        })


class AdminResponsesView(APIView):
    """Every response with its full answers. ?role=, ?q= (searches name, username, device and the comments)."""
    permission_classes = [IsAdmin]

    def get(self, request):
        qs = _filtered(request)
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(
                Q(user__username__icontains=q) | Q(phone_model__icontains=q) | Q(liked__icontains=q) | Q(confusing__icontains=q)
                | Q(broken__icontains=q) | Q(change__icontains=q) | Q(user__profile__first_name__icontains=q)
                | Q(user__profile__last_name__icontains=q)
            )
        return Response(AppReviewReadSerializer(qs, many=True).data)


class AdminResponseDetailView(APIView):
    """DELETE one response (for example a test review). The tester can send a new one afterwards. The deletion is written to the audit log."""
    permission_classes = [IsAdmin]

    def delete(self, request, pk):
        review = get_object_or_404(AppReview.objects.select_related("user"), pk=pk)
        log_action(request, "feedback.delete", review.user, role=review.role, sus_score=review.sus_score)
        review.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminExportView(APIView):
    """All responses as one CSV (one row per tester, one column per question) for SPSS / Excel."""
    permission_classes = [IsAdmin]

    def get(self, request):
        qs = _filtered(request)
        resp = HttpResponse(content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="tlequest_feedback.csv"'
        resp.write("﻿")  # so Excel opens the UTF-8 file correctly
        w = csv.writer(resp)
        feature_cols = [(f"S_{k}", k) for k, _ in questions.STUDENT_FEATURES] + [(f"T_{k}", k) for k, _ in questions.TEACHER_FEATURES]
        extra_cols = [k for role in ("student", "teacher") for k, _ in questions.EXTRA_ITEMS[role]]
        w.writerow(
            ["username", "name", "role", "grade_section", "phone_model", "android_version", "app_version", "submitted_at", "times_sent",
             "overall_rating"]
            + [f"SUS{i}" for i in range(1, 11)] + ["SUS_score"]
            + [f"F{i}" for i in range(1, 13)] + ["F_mean"]
            + [c for c, _ in feature_cols] + extra_cols
            + ["recommend_0_10", "would_use_again", "liked", "confusing", "broken", "change"]
        )
        for r in qs:
            fm = round(sum(r.functionality_answers) / 12, 2) if len(r.functionality_answers) == 12 else ""
            prefix = "S" if r.role == "student" else "T"
            row = [
                r.user.username, AppReviewReadSerializer().get_full_name(r), r.role, r.grade_section, r.phone_model, r.android_version,
                r.app_version, r.updated_at.strftime("%Y-%m-%d %H:%M"), r.submit_count, r.overall_rating,
            ]
            row += r.sus_answers + [""] * (10 - len(r.sus_answers)) + [r.sus_score]
            row += r.functionality_answers + [""] * (12 - len(r.functionality_answers)) + [fm]
            row += [r.feature_checklist.get(k, "") if col.startswith(prefix) else "" for col, k in feature_cols]
            row += [r.extra_answers.get(k, "") for k in extra_cols]
            row += [r.recommend_score if r.recommend_score is not None else "", r.would_use_again, r.liked, r.confusing, r.broken, r.change]
            w.writerow(row)
        return resp
