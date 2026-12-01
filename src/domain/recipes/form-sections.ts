/**
 * Progressive disclosure of the recipe form (§106): which optional section each field lives in,
 * and a compact summary of the advanced data so it stays visible while the sections are closed.
 * Pure on purpose: the form page only renders what these functions decide.
 */

/** The seven "Añadir más detalles" subsections, in display order. */
export const DETAIL_SECTIONS = [
  'description',
  'times',
  'organisation',
  'equipment',
  'storage',
  'notes',
  'timers',
] as const;
export type DetailSection = (typeof DETAIL_SECTIONS)[number];

/** DOM id of a section's title, used to scroll to it. */
export const sectionDomId = (section: DetailSection) => `recipe-details-${section}`;

/** `null` means the field is part of the basic form, always visible. */
export function sectionForField(path: string): DetailSection | null {
  const [root, , leaf] = path.split('.');
  switch (root) {
    case 'description':
    case 'difficulty':
      return 'description';
    case 'activeMinutes':
    case 'passiveMinutes':
      return 'times';
    case 'categories':
    case 'tagKeys':
      return 'organisation';
    case 'equipmentStatus':
    case 'methods':
    case 'optionalUtensils':
      return 'equipment';
    case 'storageNotes':
    case 'freezingNotes':
    case 'reheatingNotes':
      return 'storage';
    case 'notes':
    case 'sourceUrl':
    case 'sourceAuthor':
      return 'notes';
    case 'steps':
      return leaf === 'timer' ? 'timers' : null;
    default:
      return null;
  }
}

/** Subset of the form values the summary reads. */
export interface DetailValues {
  description: string;
  difficulty: '' | 'easy' | 'medium' | 'hard';
  activeMinutes: string;
  passiveMinutes: string;
  categories: readonly string[];
  tagKeys: readonly string[];
  equipmentStatus: 'unspecified' | 'none' | 'defined';
  methods: readonly { label: string; utensils: readonly string[] }[];
  optionalUtensils: readonly string[];
  storageNotes: string;
  freezingNotes: string;
  reheatingNotes: string;
  notes: string;
  sourceUrl: string;
  sourceAuthor: string;
  steps: readonly { body: string; timer: string }[];
}

/** What each section holds, as data the UI turns into short, translated text. */
export interface DetailSummary {
  description: { description: boolean; difficulty: DetailValues['difficulty'] };
  times: { active: number | null; passive: number | null };
  organisation: { categories: number; tags: number };
  equipment: { status: DetailValues['equipmentStatus']; methods: number; optional: number };
  storage: { storage: boolean; freezing: boolean; reheating: boolean };
  notes: { notes: boolean; source: boolean };
  timers: { count: number };
}

const filled = (v: string) => v.trim() !== '';
const minutes = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);

export function summariseDetails(values: DetailValues): DetailSummary {
  const methods = values.methods.filter((m) => m.utensils.length > 0);
  return {
    description: { description: filled(values.description), difficulty: values.difficulty },
    times: { active: minutes(values.activeMinutes), passive: minutes(values.passiveMinutes) },
    organisation: { categories: values.categories.length, tags: values.tagKeys.length },
    equipment: {
      status: values.equipmentStatus,
      methods: values.equipmentStatus === 'defined' ? methods.length : 0,
      optional: values.optionalUtensils.length,
    },
    storage: {
      storage: filled(values.storageNotes),
      freezing: filled(values.freezingNotes),
      reheating: filled(values.reheatingNotes),
    },
    notes: {
      notes: filled(values.notes),
      source: filled(values.sourceUrl) || filled(values.sourceAuthor),
    },
    timers: { count: values.steps.filter((s) => filled(s.body) && filled(s.timer)).length },
  };
}

/** True when the section holds something the person (or the classifier) entered. */
export function sectionHasData(summary: DetailSummary, section: DetailSection): boolean {
  switch (section) {
    case 'description':
      return summary.description.description || summary.description.difficulty !== '';
    case 'times':
      return summary.times.active !== null || summary.times.passive !== null;
    case 'organisation':
      return summary.organisation.categories + summary.organisation.tags > 0;
    case 'equipment':
      return summary.equipment.status !== 'unspecified' || summary.equipment.optional > 0;
    case 'storage':
      return summary.storage.storage || summary.storage.freezing || summary.storage.reheating;
    case 'notes':
      return summary.notes.notes || summary.notes.source;
    case 'timers':
      return summary.timers.count > 0;
  }
}

export function sectionsWithData(summary: DetailSummary): DetailSection[] {
  return DETAIL_SECTIONS.filter((section) => sectionHasData(summary, section));
}
