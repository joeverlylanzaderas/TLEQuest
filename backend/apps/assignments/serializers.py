# backend/apps/assignments/serializers.py
from rest_framework import serializers
from apps.quests.models import Quest, QuestStep
from apps.classrooms.models import Group
from .models import QuestAssignment, QuestProgress, StepCompletion, ChecklistItemCompletion


class QuestAssignmentSerializer(serializers.ModelSerializer):
    quest_title = serializers.CharField(source="quest.title", read_only=True)
    group_name = serializers.CharField(source="group.group_name", read_only=True)
    leader_at_assignment = serializers.StringRelatedField()

    class Meta:
        model = QuestAssignment
        fields = [
            "id", "quest", "quest_title", "group", "group_name",
            "quest_mode", "leader_at_assignment", "start_date", "due_date", "created_at",
        ]
        read_only_fields = fields


class AssignQuestSerializer(serializers.Serializer):
    quest = serializers.PrimaryKeyRelatedField(queryset=Quest.objects.all())
    quest_mode = serializers.ChoiceField(choices=QuestAssignment.QuestMode.choices)
    start_date = serializers.DateTimeField(required=False, allow_null=True)
    due_date = serializers.DateTimeField(required=False, allow_null=True)
    # Optional: assign only to these groups. Omitted = every group in the quest's classes.
    group_ids = serializers.ListField(
        child=serializers.IntegerField(), required=False, allow_empty=False
    )

    def validate_quest(self, value):
        if not value.is_published:
            raise serializers.ValidationError("Cannot assign an unpublished quest.")
        if not Group.objects.filter(class_obj__in=value.classes.all()).exists():
            raise serializers.ValidationError(
                "None of this quest's classes have groups yet — create groups first."
            )
        return value

    def validate(self, attrs):
        start, due = attrs.get("start_date"), attrs.get("due_date")
        if start and due and due < start:
            raise serializers.ValidationError({"due_date": "The due date cannot be before the start date."})
        group_ids = attrs.get("group_ids")
        if group_ids:
            valid = set(
                Group.objects.filter(
                    id__in=group_ids, class_obj__in=attrs["quest"].classes.all()
                ).values_list("id", flat=True)
            )
            if set(group_ids) - valid:
                raise serializers.ValidationError(
                    {"group_ids": "Some groups do not belong to this quest's classes."}
                )
        return attrs


class QuestAssignmentDueDateSerializer(serializers.Serializer):
    """PATCH body: any of start_date / due_date (send null to clear one)."""
    start_date = serializers.DateTimeField(required=False, allow_null=True)
    due_date = serializers.DateTimeField(required=False, allow_null=True)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Send start_date and/or due_date.")
        instance = self.context.get("instance")
        start = attrs["start_date"] if "start_date" in attrs else getattr(instance, "start_date", None)
        due = attrs["due_date"] if "due_date" in attrs else getattr(instance, "due_date", None)
        if start and due and due < start:
            raise serializers.ValidationError({"due_date": "The due date cannot be before the start date."})
        return attrs


class ChecklistItemCompletionSerializer(serializers.ModelSerializer):
    checklist_text = serializers.CharField(source="step_checklist.checklist_text", read_only=True)
    order_index = serializers.IntegerField(source="step_checklist.order_index", read_only=True)

    class Meta:
        model = ChecklistItemCompletion
        fields = ["id", "step_checklist", "checklist_text", "order_index", "is_checked", "checked_at"]
        read_only_fields = ["id", "step_checklist", "checklist_text", "order_index", "checked_at"]


class ChecklistItemToggleSerializer(serializers.Serializer):
    is_checked = serializers.BooleanField()


class StepCompletionSerializer(serializers.ModelSerializer):
    checklist_completions = ChecklistItemCompletionSerializer(many=True, read_only=True)
    step_order = serializers.IntegerField(source="quest_step.step_order", read_only=True)
    instruction = serializers.CharField(source="quest_step.instruction", read_only=True)
    is_locked = serializers.SerializerMethodField()

    class Meta:
        model = StepCompletion
        fields = [
            "id", "quest_step", "step_order", "instruction", "is_locked",
            "completed_by", "image_url", "completed_at", "checklist_completions",
        ]
        read_only_fields = ["id", "completed_by", "completed_at", "checklist_completions"]

    def get_is_locked(self, obj):
        previous_step = QuestStep.objects.filter(
            quest=obj.quest_step.quest, step_order__lt=obj.quest_step.step_order
        ).order_by("-step_order").first()
        if previous_step is None:
            return False
        prev_completion = StepCompletion.objects.filter(
            quest_progress=obj.quest_progress, quest_step=previous_step
        ).first()
        return not (prev_completion and prev_completion.completed_at is not None)


class QuestProgressSerializer(serializers.ModelSerializer):
    step_completions = StepCompletionSerializer(many=True, read_only=True)
    student_username = serializers.CharField(source="student.username", read_only=True)
    student_name = serializers.SerializerMethodField()
    quest_title = serializers.CharField(source="quest_assignment.quest.title", read_only=True)
    quest_mode = serializers.CharField(source="quest_assignment.quest_mode", read_only=True)
    quest_cover_image_url = serializers.CharField(source="quest_assignment.quest.cover_image_url", read_only=True)
    table_setting_type = serializers.CharField(source="quest_assignment.quest.table_setting_type", read_only=True)
    total_steps = serializers.IntegerField(source="quest_assignment.quest.total_steps", read_only=True)
    percent_complete = serializers.SerializerMethodField()
    review_status = serializers.SerializerMethodField()
    teacher_feedback = serializers.SerializerMethodField()
    teacher_rating = serializers.SerializerMethodField()
    reviewed_at = serializers.SerializerMethodField()

    class Meta:
        model = QuestProgress
        fields = [
            "id", "quest_assignment", "quest_title", "quest_mode", "quest_cover_image_url", "table_setting_type",
            "group", "student", "student_username", "student_name", "current_step", "total_steps",
            "percent_complete", "points_earned", "badge_earned", "started_at",
            "completed_at", "step_completions",
            "review_status", "teacher_feedback", "teacher_rating", "reviewed_at",
        ]
        read_only_fields = [
            "id", "quest_assignment", "group", "student", "student_username",
            "total_steps", "percent_complete", "step_completions",
        ]

    def get_student_name(self, obj):
        prof = getattr(obj.student, "profile", None)
        full = f"{prof.first_name} {prof.last_name}".strip() if prof else ""
        return full or obj.student.username

    def _reviewed_submission(self, obj):
        from apps.submissions.models import Submission
        return (
            Submission.objects.filter(quest_assignment_id=obj.quest_assignment_id, reviewed_at__isnull=False)
            .order_by("-reviewed_at").first()
        )

    def get_review_status(self, obj):
        """'none' = nothing submitted yet, 'waiting' = submitted, waiting for
        the teacher's review, 'reviewed' = teacher left a good review (final
        points + badge released), 'resubmit' = the teacher asked the group to
        submit again (1-3 stars, or "allow resubmit" ticked)."""
        from apps.submissions.models import Submission
        latest = (
            Submission.objects.filter(quest_assignment_id=obj.quest_assignment_id)
            .order_by("-submitted_at", "-id").first()
        )
        if latest is None:
            return "none"
        if latest.reviewed_at is None:
            return "waiting"
        return "resubmit" if latest.resubmission_requested else "reviewed"

    def get_teacher_feedback(self, obj):
        sub = self._reviewed_submission(obj)
        return sub.teacher_feedback if sub else ""

    def get_teacher_rating(self, obj):
        sub = self._reviewed_submission(obj)
        return sub.teacher_rating if sub else None

    def get_reviewed_at(self, obj):
        sub = self._reviewed_submission(obj)
        return sub.reviewed_at if sub else None

    def get_percent_complete(self, obj):
        total = obj.quest_assignment.quest.total_steps
        if total == 0:
            return 0
        done = obj.step_completions.filter(completed_at__isnull=False).count()
        return round((done / total) * 100)


class QuestProgressDetailSerializer(QuestProgressSerializer):
    """Full detail for the Quest Overview / Step Details / Progress screens:
    every step of the quest (even untouched ones), with checklist state and a
    computed status. Used only on the detail endpoint, so the list stays light."""
    quest_id = serializers.IntegerField(source="quest_assignment.quest_id", read_only=True)
    quest_description = serializers.CharField(source="quest_assignment.quest.description", read_only=True)
    quest_reference_setups = serializers.ListField(source="quest_assignment.quest.reference_setups", read_only=True)
    due_date = serializers.DateTimeField(source="quest_assignment.due_date", read_only=True)
    group_name = serializers.CharField(source="group.group_name", read_only=True)
    is_group_leader = serializers.SerializerMethodField()
    steps = serializers.SerializerMethodField()
    group_progress = serializers.SerializerMethodField()

    class Meta(QuestProgressSerializer.Meta):
        fields = QuestProgressSerializer.Meta.fields + [
            "quest_id", "quest_description", "quest_reference_setups", "due_date", "group_name",
            "is_group_leader", "steps", "group_progress",
        ]

    def get_group_progress(self, obj):
        """How many group members finished all their steps. The leader can only
        submit when everyone has (the server enforces it too)."""
        from apps.classrooms.models import GroupMember
        members = list(
            GroupMember.objects.filter(group_id=obj.group_id).select_related("student__profile")
        )
        finished = set(
            QuestProgress.objects.filter(
                quest_assignment_id=obj.quest_assignment_id,
                student_id__in=[m.student_id for m in members], completed_at__isnull=False,
            ).values_list("student_id", flat=True)
        )
        pending = []
        for m in members:
            if m.student_id in finished:
                continue
            prof = getattr(m.student, "profile", None)
            name = f"{prof.first_name} {prof.last_name}".strip() if prof else ""
            pending.append(name or m.student.username)
        return {"total": len(members), "finished": len(finished), "pending_names": pending}

    def get_is_group_leader(self, obj):
        request = self.context.get("request")
        return bool(request and obj.group.leader_id == request.user.id)

    def get_steps(self, obj):
        quest = obj.quest_assignment.quest
        completions = {sc.quest_step_id: sc for sc in obj.step_completions.all()}

        # Points per step (what the step is worth, and what this student already got for it).
        # Final-step points and badges are held until the teacher reviews the final output.
        from apps.rewards.models import QuestStepReward, StudentReward, Reward
        from apps.rewards.services import is_held_reward
        step_rewards = {}
        for sr in QuestStepReward.objects.filter(quest_step__quest=quest).select_related("reward", "quest_step"):
            step_rewards.setdefault(sr.quest_step_id, []).append(sr)
        earned = {}
        for row in StudentReward.objects.filter(
            student_id=obj.student_id, quest_step_reward__quest_step__quest=quest,
        ).values("quest_step_reward__quest_step_id", "points_awarded"):
            sid = row["quest_step_reward__quest_step_id"]
            earned[sid] = earned.get(sid, 0) + (row["points_awarded"] or 0)

        result = []
        previous_completed = True  # the first step is never locked

        for step in quest.steps.all():
            sc = completions.get(step.id)
            checked_ids = set()
            if sc:
                checked_ids = {c.step_checklist_id for c in sc.checklist_completions.all() if c.is_checked}

            is_completed = bool(sc and sc.completed_at)
            if is_completed:
                step_status = "completed"
            elif previous_completed:
                step_status = "available"
            else:
                step_status = "locked"

            rewards = step_rewards.get(step.id, [])
            result.append({
                "id": step.id,
                "points": sum(sr.awarded_points for sr in rewards),
                "points_earned": earned.get(step.id, 0),
                "points_held": any(is_held_reward(sr) and sr.awarded_points for sr in rewards),
                "has_badge": any(sr.reward.reward_type == Reward.RewardType.BADGE for sr in rewards),
                "step_order": step.step_order,
                "title": step.title,
                "instruction": step.instruction,
                "is_final_step": step.is_final_step,
                "status": step_status,
                "checklist_items": [
                    {
                        "id": item.id,
                        "checklist_text": item.checklist_text,
                        "order_index": item.order_index,
                        "is_checked": item.id in checked_ids,
                    }
                    for item in step.checklist_items.all()
                ],
            })
            previous_completed = is_completed

        return result