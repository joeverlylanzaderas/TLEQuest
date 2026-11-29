# backend/apps/feedback/models.py
from django.conf import settings
from django.db import models

from apps.core.models import TimestampedModel
from . import questions


class AppReview(TimestampedModel):
    """One tester's answers to the usability + functionality questionnaire.
    Each user has one review; sending it again replaces the earlier answers (submit_count goes up)."""
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="app_review")
    role = models.CharField(max_length=20)                     # copy of the user's role when they answered
    grade_section = models.CharField(max_length=80, blank=True)  # students only
    phone_model = models.CharField(max_length=80)
    android_version = models.CharField(max_length=30, blank=True)
    app_version = models.CharField(max_length=30, blank=True)

    overall_rating = models.PositiveSmallIntegerField()         # 1-5 stars
    sus_answers = models.JSONField(default=list)                # 10 numbers, 1-5, in form order
    sus_score = models.FloatField(default=0)                    # 0-100, worked out when saved
    functionality_answers = models.JSONField(default=list)      # 12 numbers, 1-5
    feature_checklist = models.JSONField(default=dict)          # {feature_key: "full" | "partly" | "none"}
    extra_answers = models.JSONField(default=dict)              # {key: 1-5}
    recommend_score = models.PositiveSmallIntegerField(null=True, blank=True)  # 0-10
    would_use_again = models.CharField(max_length=10, blank=True)

    liked = models.TextField(blank=True)
    confusing = models.TextField(blank=True)
    broken = models.TextField(blank=True)
    change = models.TextField(blank=True)

    submit_count = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["-updated_at"]

    def save(self, *args, **kwargs):
        if len(self.sus_answers) == 10:
            self.sus_score = questions.sus_score(self.sus_answers)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user.username} ({self.role}) SUS {self.sus_score}"
