# backend/apps/feedback/urls.py
from django.urls import path
from .views import QuestionsView, MyReviewView, AdminSummaryView, AdminResponsesView, AdminExportView

urlpatterns = [
    path("questions/", QuestionsView.as_view(), name="feedback_questions"),
    path("mine/", MyReviewView.as_view(), name="feedback_mine"),
    path("summary/", AdminSummaryView.as_view(), name="feedback_summary"),
    path("responses/", AdminResponsesView.as_view(), name="feedback_responses"),
    path("export/", AdminExportView.as_view(), name="feedback_export"),
]
