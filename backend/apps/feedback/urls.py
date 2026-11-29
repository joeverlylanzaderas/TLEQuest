# backend/apps/feedback/urls.py
from django.urls import path
from .views import QuestionsView, MyReviewView, AdminSummaryView, AdminResponsesView, AdminResponseDetailView, AdminExportView

urlpatterns = [
    path("questions/", QuestionsView.as_view(), name="feedback_questions"),
    path("mine/", MyReviewView.as_view(), name="feedback_mine"),
    path("summary/", AdminSummaryView.as_view(), name="feedback_summary"),
    path("responses/", AdminResponsesView.as_view(), name="feedback_responses"),
    path("responses/<int:pk>/", AdminResponseDetailView.as_view(), name="feedback_response_detail"),
    path("export/", AdminExportView.as_view(), name="feedback_export"),
]
