// admin-web/src/api/feedback.ts
import { apiClient } from './client';
import type { FeedbackResponse, FeedbackSummary, Role } from '../types/feedback';

const roleParams = (role?: Role | '') => (role ? { role } : {});

export async function getFeedbackSummary(role?: Role | ''): Promise<FeedbackSummary> {
  const { data } = await apiClient.get<FeedbackSummary>('/feedback/summary/', { params: roleParams(role), timeout: 20000 });
  return data;
}

export async function getFeedbackResponses(role?: Role | ''): Promise<FeedbackResponse[]> {
  const { data } = await apiClient.get<FeedbackResponse[]>('/feedback/responses/', { params: roleParams(role), timeout: 20000 });
  return data;
}

/** Downloads every response as a CSV file (one row per tester). */
export async function downloadFeedbackCsv(role?: Role | ''): Promise<void> {
  const res = await apiClient.get('/feedback/export/', { params: roleParams(role), responseType: 'blob', timeout: 30000 });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'tlequest_feedback.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Deletes one response (for example a test review). */
export async function deleteFeedbackResponse(id: number): Promise<void> {
  await apiClient.delete(`/feedback/responses/${id}/`, { timeout: 20000 });
}
