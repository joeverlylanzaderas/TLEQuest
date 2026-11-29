# backend/apps/feedback/admin.py
from django.contrib import admin
from .models import AppReview


@admin.register(AppReview)
class AppReviewAdmin(admin.ModelAdmin):
    list_display = ("user", "role", "overall_rating", "sus_score", "phone_model", "updated_at")
    list_filter = ("role", "overall_rating")
    search_fields = ("user__username", "phone_model", "liked", "confusing", "broken", "change")
    readonly_fields = ("created_at", "updated_at", "sus_score")
