# backend/apps/feedback/serializers.py
from rest_framework import serializers

from . import questions
from .models import AppReview


def _likert_list(value, length, label):
    if not isinstance(value, list) or len(value) != length:
        raise serializers.ValidationError(f"{label}: answer all {length} statements.")
    for v in value:
        if not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 5:
            raise serializers.ValidationError(f"{label}: every answer must be a number from 1 to 5.")
    return value


class AppReviewWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = AppReview
        fields = [
            "grade_section", "phone_model", "android_version", "app_version", "overall_rating",
            "sus_answers", "functionality_answers", "feature_checklist", "extra_answers",
            "recommend_score", "would_use_again", "liked", "confusing", "broken", "change",
        ]
        extra_kwargs = {
            "phone_model": {"required": True, "allow_blank": False},
            "grade_section": {"required": False, "allow_blank": True},
            "android_version": {"required": False, "allow_blank": True},
            "app_version": {"required": False, "allow_blank": True},
            "recommend_score": {"required": False, "allow_null": True},
            "would_use_again": {"required": False, "allow_blank": True},
        }

    def validate_overall_rating(self, v):
        if not 1 <= v <= 5:
            raise serializers.ValidationError("Choose 1 to 5 stars.")
        return v

    def validate_sus_answers(self, v):
        return _likert_list(v, len(questions.SUS_ITEMS), "Usability")

    def validate_functionality_answers(self, v):
        return _likert_list(v, len(questions.FUNCTIONALITY_ITEMS), "Functionality")

    def validate_recommend_score(self, v):
        if v is not None and not 0 <= v <= 10:
            raise serializers.ValidationError("Choose a number from 0 to 10.")
        return v

    def validate_would_use_again(self, v):
        if v and v not in {c for c, _ in questions.WOULD_USE_CHOICES}:
            raise serializers.ValidationError("Choose yes, maybe or no.")
        return v

    def validate(self, attrs):
        role = self.context["role"]
        allowed = {k for k, _ in questions.features_for(role)}
        checklist = attrs.get("feature_checklist") or {}
        if not isinstance(checklist, dict):
            raise serializers.ValidationError({"feature_checklist": "Send the checklist as key and answer pairs."})
        valid = {c for c, _ in questions.CHECKLIST_CHOICES}
        clean = {}
        for k, v in checklist.items():
            if k in allowed and v in valid:   # unknown features / blanks are dropped, a blank means "not tried"
                clean[k] = v
        attrs["feature_checklist"] = clean

        extra_allowed = {k for k, _ in questions.EXTRA_ITEMS[role]}
        extra = attrs.get("extra_answers") or {}
        if not isinstance(extra, dict):
            raise serializers.ValidationError({"extra_answers": "Send the answers as key and number pairs."})
        extra_clean = {}
        for k, v in extra.items():
            if k in extra_allowed:
                if not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 5:
                    raise serializers.ValidationError({"extra_answers": "Every answer must be a number from 1 to 5."})
                extra_clean[k] = v
        attrs["extra_answers"] = extra_clean

        if role == "student" and not (attrs.get("grade_section") or "").strip():
            raise serializers.ValidationError({"grade_section": "Enter your grade level and section."})
        for key in ("grade_section", "phone_model", "android_version", "app_version", "liked", "confusing", "broken", "change"):
            if key in attrs and isinstance(attrs[key], str):
                attrs[key] = attrs[key].strip()
        return attrs


def _full_name(user):
    try:
        p = user.profile
        return " ".join(x for x in [p.first_name, p.last_name] if x).strip()
    except Exception:
        return ""


class AppReviewReadSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    full_name = serializers.SerializerMethodField()
    sus_label = serializers.SerializerMethodField()
    functionality_mean = serializers.SerializerMethodField()

    class Meta:
        model = AppReview
        fields = [
            "id", "username", "full_name", "role", "grade_section", "phone_model", "android_version", "app_version",
            "overall_rating", "sus_answers", "sus_score", "sus_label", "functionality_answers", "functionality_mean",
            "feature_checklist", "extra_answers", "recommend_score", "would_use_again",
            "liked", "confusing", "broken", "change", "submit_count", "created_at", "updated_at",
        ]

    def get_full_name(self, obj):
        return _full_name(obj.user)

    def get_sus_label(self, obj):
        return questions.sus_label(obj.sus_score)

    def get_functionality_mean(self, obj):
        a = obj.functionality_answers
        return round(sum(a) / len(a), 2) if a else None
