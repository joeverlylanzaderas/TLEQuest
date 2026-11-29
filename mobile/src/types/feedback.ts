// mobile/src/types/feedback.ts
export interface ReviewQuestionnaire {
  likert: { value: number; label: string }[];
  sus: string[];
  functionality: { text: string; group: string }[];
  checklist_choices: { value: 'full' | 'partly' | 'none'; label: string }[];
  features: { key: string; label: string }[];
  extra: { key: string; text: string }[];
  recommend_label: string;
  would_use_label: string;
  would_use_choices: { value: string; label: string }[];
  comments: { key: 'liked' | 'confusing' | 'broken' | 'change'; label: string; required: boolean }[];
}

export interface ReviewAnswers {
  grade_section: string;
  phone_model: string;
  android_version: string;
  app_version: string;
  overall_rating: number;
  sus_answers: number[];
  functionality_answers: number[];
  feature_checklist: Record<string, 'full' | 'partly' | 'none'>;
  extra_answers: Record<string, number>;
  recommend_score: number | null;
  would_use_again: string;
  liked: string;
  confusing: string;
  broken: string;
  change: string;
}

export interface MyReview {
  submitted: boolean;
  review?: ReviewAnswers & { updated_at: string; submit_count: number };
}
