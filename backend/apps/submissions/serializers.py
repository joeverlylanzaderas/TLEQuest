# backend/apps/submissions/serializers.py
from rest_framework import serializers
from apps.classrooms.models import GroupMember
from apps.assignments.models import QuestProgress
from .models import Submission


class SubmissionCreateSerializer(serializers.ModelSerializer):
    """Written by the current group leader. quest_assignment/group come
    from the URL; student is set from request.user in the view."""
    class Meta:
        model = Submission
        fields = ["id", "image_url", "classifier_result", "confidence_score", "generated_feedback"]

    def validate(self, attrs):
        quest_assignment = self.context["quest_assignment"]
        group = self.context["group"]

        member_ids = list(GroupMember.objects.filter(group=group).values_list("student_id", flat=True))
        finished_ids = set(
            QuestProgress.objects.filter(
                quest_assignment=quest_assignment, student_id__in=member_ids, completed_at__isnull=False
            ).values_list("student_id", flat=True)
        )
        unfinished = [sid for sid in member_ids if sid not in finished_ids]
        if unfinished:
            raise serializers.ValidationError(
                f"Cannot submit yet — {len(unfinished)} group member(s) haven't finished their checklists."
            )
        return attrs


class TeacherReviewSerializer(serializers.ModelSerializer):
    """The star rating is required. 1-3 stars = the group must resubmit; 4-5 stars = good,
    unless the teacher ticks allow_resubmit (a fallback to let the group try again)."""
    class Meta:
        model = Submission
        fields = ["teacher_feedback", "teacher_rating", "allow_resubmit"]
        extra_kwargs = {"teacher_rating": {"allow_null": False, "required": False}}

    def validate(self, attrs):
        rating = attrs.get("teacher_rating", getattr(self.instance, "teacher_rating", None))
        if rating is None:
            raise serializers.ValidationError({"teacher_rating": "Please give a star rating from 1 to 5."})
        return attrs

    def update(self, instance, validated_data):
        rating = validated_data.get("teacher_rating", instance.teacher_rating)
        allow = validated_data.get("allow_resubmit", instance.allow_resubmit)
        instance.resubmission_requested = rating <= 3 or bool(allow)
        return super().update(instance, validated_data)


class SubmissionSerializer(serializers.ModelSerializer):
    """Read serializer."""
    student_username = serializers.CharField(source="student.username", read_only=True)
    quest_title = serializers.CharField(source="quest_assignment.quest.title", read_only=True)
    group_name = serializers.CharField(source="group.group_name", read_only=True)
    is_reviewed = serializers.BooleanField(source="reviewed_at", read_only=True)  # truthy check via serializer
    # NEW — surfaces who actually left the review, now that it's tracked
    # explicitly (reviewed_by on the model) instead of only being
    # inferable from the quest's owning teacher.
    reviewed_by_username = serializers.CharField(source="reviewed_by.username", read_only=True, default=None)
    # Real names for display (the app shows these instead of the login username)
    student_name = serializers.SerializerMethodField()
    reviewed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = [
            "id", "quest_assignment", "quest_title", "group", "group_name",
            "student", "student_username", "image_url", "classifier_result",
            "confidence_score", "generated_feedback", "teacher_feedback",
            "teacher_rating", "allow_resubmit", "resubmission_requested",
            "is_reviewed", "reviewed_by", "reviewed_by_username",
            "student_name", "reviewed_by_name",
            "submitted_at", "reviewed_at",
        ]
        read_only_fields = fields

    @staticmethod
    def _display_name(user):
        if user is None:
            return None
        prof = getattr(user, "profile", None)
        full = f"{prof.first_name} {prof.last_name}".strip() if prof else ""
        return full or user.username

    def get_student_name(self, obj):
        return self._display_name(obj.student)

    def get_reviewed_by_name(self, obj):
        return self._display_name(obj.reviewed_by)