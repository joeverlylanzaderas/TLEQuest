// mobile/src/constants/referenceSetups.ts
// Sample table settings a teacher can choose for a quest. Taken from the Accepted photos of the training dataset:
// plate in the middle, glass at the upper right, fork and spoon placed in a valid way, napkin on the plate,
// beside the fork, or holding the cutlery. Knife and bowl are optional.
// Keys must match REFERENCE_SETUP_CHOICES in backend/apps/quests/models.py.
export type ReferenceSetupKey =
  | 'napkin_on_plate' | 'napkin_rose' | 'napkin_left' | 'cutlery_right'
  | 'fork_spoon_right' | 'napkin_tucked' | 'tucked_beside_plate';

export interface ReferenceSetup {
  key: ReferenceSetupKey;
  label: string;
  description: string;
}

export const REFERENCE_SETUPS: ReferenceSetup[] = [
  { key: 'napkin_on_plate', label: 'Napkin on the plate', description: 'Napkin folded or rolled on the plate. Fork on the left, knife and spoon on the right.' },
  { key: 'napkin_rose', label: 'Napkin shaped on the plate', description: 'Napkin shaped (for example a rose) in the middle of the plate. Fork on the left, knife and spoon on the right. Bowl at the upper left is optional.' },
  { key: 'napkin_left', label: 'Napkin beside the fork', description: 'Napkin on the far left, then the fork, the plate, and the knife and spoon on the right.' },
  { key: 'cutlery_right', label: 'Fork, knife and spoon on the right', description: 'Napkin on the left of the plate. Fork, knife and spoon together on the right.' },
  { key: 'fork_spoon_right', label: 'Fork and spoon on the right', description: 'Napkin on the left of the plate. Fork and spoon together on the right (no knife).' },
  { key: 'napkin_tucked', label: 'Cutlery in the napkin (on the plate)', description: 'Fork and spoon tucked in the folded napkin on the plate. Bowl at the upper left is optional.' },
  { key: 'tucked_beside_plate', label: 'Cutlery in the napkin (beside the plate)', description: 'Fork and spoon tucked in the napkin, placed beside the plate.' },
];

export function setupByKey(key: string): ReferenceSetup | undefined {
  return REFERENCE_SETUPS.find((s) => s.key === key);
}
