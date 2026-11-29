// admin-web/src/types/feedback.ts
export type Role = 'student' | 'teacher';

export interface FeedbackSummary {
  total: number;
  response_rate: Record<Role, { responded: number; total: number }>;
  rating: { mean: number | null; distribution: Record<string, number> };
  sus: {
    mean: number | null; label: string; by_role: Record<Role, number | null>; min: number | null; max: number | null;
    items: { number: number; text: string; positive: boolean; mean: number | null; contribution: number | null }[];
    distribution: { range: string; count: number }[];
  };
  functionality: {
    mean: number | null;
    subscales: { key: string; label: string; mean: number | null }[];
    items: { number: number; text: string; group: string; mean: number | null }[];
  };
  checklist: Record<Role, { key: string; label: string; full: number; partly: number; none: number; untried: number }[]>;
  extra: Record<Role, { key: string; text: string; mean: number | null; n: number }[]>;
  recommend: {
    nps: number | null; mean: number | null; promoters: number; passives: number; detractors: number;
    distribution: { score: number; count: number }[];
  };
  would_use: Record<string, number>;
  devices: { name: string; count: number }[];
  android: { name: string; count: number }[];
}

export interface FeedbackResponse {
  id: number; username: string; full_name: string; role: Role; grade_section: string; phone_model: string;
  android_version: string; app_version: string; overall_rating: number; sus_answers: number[]; sus_score: number; sus_label: string;
  functionality_answers: number[]; functionality_mean: number | null; feature_checklist: Record<string, 'full' | 'partly' | 'none'>;
  extra_answers: Record<string, number>; recommend_score: number | null; would_use_again: string;
  liked: string; confusing: string; broken: string; change: string; submit_count: number; created_at: string; updated_at: string;
}
