# backend/apps/quests/models.py
from django.db import models
from django.conf import settings
from apps.core.models import TimestampedModel
from apps.classrooms.models import Class


# Sample table settings a teacher can show to students on a practice quest. They come from the Accepted photos of
# the training dataset (plate, glass at the upper right, fork and spoon placed in a valid way; knife and bowl optional).
# Keep the keys in sync with mobile/src/constants/referenceSetups.ts.
REFERENCE_SETUP_CHOICES = {
    "napkin_on_plate": "Napkin on the plate",
    "napkin_rose": "Napkin shaped on the plate",
    "napkin_left": "Napkin beside the fork",
    "cutlery_right": "Fork, knife and spoon on the right",
    "fork_spoon_right": "Fork and spoon on the right",
    "napkin_tucked": "Cutlery in the napkin (on the plate)",
    "tucked_beside_plate": "Cutlery in the napkin (beside the plate)",
}


class Quest(TimestampedModel):
    class TableSettingType(models.TextChoices):
        TABLE_SETTING = "table_setting", "Table Setting"
        NAPKIN_FOLDING = "napkin_folding", "Napkin Folding"

    classes = models.ManyToManyField(Class, related_name="quests", blank=True)
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="quests_created",
        limit_choices_to={"role": "teacher"},
    )
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    table_setting_type = models.CharField(max_length=30, choices=TableSettingType.choices)
    order_index = models.PositiveIntegerField(default=0)
    is_published = models.BooleanField(default=False)
    # Optional cover photo, uploaded to Cloudinary by the teacher's app.
    cover_image_url = models.URLField(max_length=500, blank=True, default="")
    # Sample table settings (keys of REFERENCE_SETUP_CHOICES) shown to students. Empty = none, e.g. for assessment.
    reference_setups = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ["order_index"]

    def __str__(self):
        return self.title

    @property
    def total_steps(self):
        return self.steps.count()


class QuestStep(TimestampedModel):
    quest = models.ForeignKey(Quest, on_delete=models.CASCADE, related_name="steps")
    step_order = models.PositiveIntegerField()
    title = models.CharField(max_length=150)
    instruction = models.TextField()
    image_hint = models.ImageField(upload_to="quest_step_hints/", blank=True, null=True)
    is_final_step = models.BooleanField(default=False)
    is_required = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["quest", "step_order"], name="unique_step_order_per_quest")
        ]
        ordering = ["quest", "step_order"]

    def __str__(self):
        return f"{self.quest.title} — {self.title}"


class StepChecklist(TimestampedModel):
    quest_step = models.ForeignKey(QuestStep, on_delete=models.CASCADE, related_name="checklist_items")
    checklist_text = models.CharField(max_length=255)
    order_index = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["quest_step", "order_index"]

    def __str__(self):
        return f"{self.quest_step} — {self.checklist_text}"