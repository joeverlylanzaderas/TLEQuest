// mobile/src/utils/submissionCache.ts
// The Submissions list keeps what it loaded here, so the Submission detail screen can open
// instantly with the same data (it still refreshes from the server right after).
import { Submission } from '../types/submissions';

const byId = new Map<number, Submission>();
let all: Submission[] = [];

export function rememberSubmissions(list: Submission[]) {
  all = list;
  list.forEach((s) => byId.set(s.id, s));
}

export function cachedSubmission(id: number): Submission | null {
  return byId.get(id) ?? null;
}

export function rememberSubmission(s: Submission) {
  byId.set(s.id, s);
  all = all.some((x) => x.id === s.id) ? all.map((x) => (x.id === s.id ? s : x)) : [...all, s];
}

/** True when this is the group's newest submission for its quest (older ones are history). */
export function isLatestFor(s: Submission, list: Submission[] = all): boolean {
  return !list.some(
    (x) => x.quest_assignment === s.quest_assignment && x.id !== s.id && new Date(x.submitted_at).getTime() > new Date(s.submitted_at).getTime(),
  );
}

/** "Nov 26 · 1:22 PM" */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

