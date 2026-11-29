// mobile/src/api/feedback.ts
import { apiClient } from './client';
import { MyReview, ReviewAnswers, ReviewQuestionnaire } from '../types/feedback';

export async function getReviewQuestions(): Promise<ReviewQuestionnaire> {
  const { data } = await apiClient.get<ReviewQuestionnaire>('/feedback/questions/');
  return data;
}

export async function getMyReview(): Promise<MyReview> {
  const { data } = await apiClient.get<MyReview>('/feedback/mine/');
  return data;
}

export async function sendMyReview(answers: ReviewAnswers): Promise<MyReview> {
  const { data } = await apiClient.post<MyReview>('/feedback/mine/', answers);
  return data;
}
