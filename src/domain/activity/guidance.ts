/**
 * Meal guidance around planned activities (PRODUCT_SPEC §114.5). Pure, no I/O.
 *
 * Deliberately simple and explainable: it places a short hint on the meals before and after each
 * activity, using the person's usual meal times, the time left until training, the kind of
 * activity, its intensity and its duration. It never computes calories or macronutrient amounts
 * and never changes the menu: the UI shows the hint and, at most, recipe ideas the person can add.
 */
import { MEAL_SLOTS, type MealSlot } from '@/domain/planner/week';
import { activeOccurrences, endOf, formatTime, parseTime, type Occurrence } from './occurrences';

export type MealTimes = Record<MealSlot, number>;

/** Usual Spanish meal times, used when the person has not set their own. */
export const DEFAULT_MEAL_TIMES: MealTimes = {
  breakfast: 8 * 60 + 30,
  lunch: 14 * 60,
  snack: 17 * 60 + 30,
  dinner: 21 * 60,
};

export function mealTimesFrom(
  row: Partial<Record<MealSlot, string | null>> | null | undefined,
): MealTimes {
  const times = { ...DEFAULT_MEAL_TIMES };
  for (const slot of MEAL_SLOTS) {
    const parsed = parseTime(row?.[slot] ?? null);
    if (parsed !== null) times[slot] = parsed;
  }
  return times;
}

/** How an activity is treated; types with similar needs share a focus. */
export type Focus = 'strength' | 'endurance' | 'team' | 'mobility' | 'general';

export function focusOf(type: Occurrence['type']): Focus {
  switch (type) {
    case 'strength':
      return 'strength';
    case 'running':
    case 'cardio':
    case 'swimming':
    case 'cycling':
      return 'endurance';
    case 'team_sport':
      return 'team';
    case 'yoga_mobility':
      return 'mobility';
    default:
      return 'general';
  }
}

/** Light sessions (low intensity or mobility) need no special meals. */
export function isLight(o: Pick<Occurrence, 'type' | 'intensity'>): boolean {
  return o.intensity === 'low' || focusOf(o.type) === 'mobility';
}

/** Long or intense sessions: energy before them matters more. */
export function isDemanding(o: Pick<Occurrence, 'type' | 'intensity' | 'duration'>): boolean {
  if (isLight(o)) return false;
  return o.intensity === 'high' || (o.duration ?? 0) >= 75;
}

/**
 * pre_light   → less than 1 h before: something light and easy to digest, nothing heavy.
 * pre_energy  → 1–3 h before: a meal with energy (carbohydrates), not too heavy or fatty.
 * pre_snack   → no meal in the 3 h before a demanding session: a small snack 1–2 h before helps.
 * post        → the first meal within 3 h after: recovery (protein, and carbohydrates when
 *               the session was long, intense or endurance).
 * post_late   → the session ends after the usual dinner: a quick, realistic dinner afterwards.
 */
export type HintKind = 'pre_light' | 'pre_energy' | 'pre_snack' | 'post' | 'post_late';

/** Recipe ideas the UI can look for in the household's recipes. */
export type IdeaTag = 'high_protein' | 'snack' | 'quick' | 'light';

export interface MealHint {
  slot: MealSlot;
  kind: HintKind;
  focus: Focus;
  demanding: boolean;
  activityKey: string;
  activityName: string;
  /** Activity start/end and the meal time, "HH:MM", for the explanation. */
  activityStart: string;
  activityEnd: string | null;
  mealTime: string;
  /** Minutes between the meal and the activity (before or after). */
  gapMinutes: number;
  ideas: IdeaTag[];
}

export type DayStatus = 'none' | 'rest' | 'training' | 'light';

export interface DayGuidance {
  date: string;
  /**
   * none: the person has no routine at all (show nothing).
   * rest: no activity today: usual balanced menu, no special advice.
   * light: only light activities: no special advice either.
   * training: at least one non-light activity.
   */
  status: DayStatus;
  hints: MealHint[];
  /** Activities without a known time: guidance cannot be placed on a meal. */
  untimed: Occurrence[];
}

const PRE_WINDOW = 180;
const PRE_LIGHT = 60;
const POST_WINDOW = 180;
/** Assumed length when none is given, only to place the post-activity hint. */
const ASSUMED_DURATION = 60;

function ideasFor(kind: HintKind, focus: Focus, demanding: boolean): IdeaTag[] {
  switch (kind) {
    case 'pre_light':
    case 'pre_snack':
      return ['snack', 'light'];
    case 'pre_energy':
      return ['quick'];
    case 'post':
      return focus === 'strength' || focus === 'team' || demanding ? ['high_protein'] : [];
    case 'post_late':
      return ['quick', 'high_protein'];
  }
}

/**
 * Guidance for one day. `occurrences` are that day's activities (cancelled ones are ignored);
 * `hasRoutine` tells apart "no activity today" from "the person does not use this feature".
 */
export function dayGuidance(
  date: string,
  occurrences: readonly Occurrence[],
  mealTimes: MealTimes,
  hasRoutine: boolean,
): DayGuidance {
  const active = activeOccurrences(occurrences).filter((o) => o.date === date);
  if (active.length === 0) {
    return { date, status: hasRoutine ? 'rest' : 'none', hints: [], untimed: [] };
  }
  const untimed = active.filter((o) => o.start === null);
  const timed = active.filter((o) => o.start !== null);
  const status: DayStatus = active.every(isLight) ? 'light' : 'training';
  const slots = [...MEAL_SLOTS].sort((a, b) => mealTimes[a] - mealTimes[b]);
  const hints: MealHint[] = [];

  for (const o of timed) {
    if (isLight(o)) continue;
    const start = o.start ?? 0;
    const end = endOf(o) ?? start + ASSUMED_DURATION;
    const focus = focusOf(o.type);
    const demanding = isDemanding(o);
    const base = {
      focus,
      demanding,
      activityKey: o.key,
      activityName: o.name,
      activityStart: formatTime(start),
      activityEnd: endOf(o) === null ? null : formatTime(end),
    };

    // Before: the last meal at or before the start.
    const before = [...slots].reverse().find((slot) => mealTimes[slot] <= start);
    if (before) {
      const gap = start - mealTimes[before];
      let kind: HintKind | null = null;
      if (gap < PRE_LIGHT) kind = 'pre_light';
      else if (gap <= PRE_WINDOW) kind = 'pre_energy';
      else if (demanding) kind = 'pre_snack';
      if (kind) {
        hints.push({
          ...base,
          slot: before,
          kind,
          mealTime: formatTime(mealTimes[before]),
          gapMinutes: gap,
          ideas: ideasFor(kind, focus, demanding),
        });
      }
    }

    // After: the first meal at or after the end, within the recovery window.
    const after = slots.find((slot) => mealTimes[slot] >= end);
    if (after && mealTimes[after] - end <= POST_WINDOW) {
      hints.push({
        ...base,
        slot: after,
        kind: 'post',
        mealTime: formatTime(mealTimes[after]),
        gapMinutes: mealTimes[after] - end,
        ideas: ideasFor('post', focus, demanding),
      });
    } else if (!after) {
      // Ends after the last usual meal (typically dinner): the dinner is eaten afterwards.
      const last = slots[slots.length - 1] ?? 'dinner';
      // Unless that meal was already well before the session (then it is a pre-activity meal).
      if (mealTimes[last] > start - PRE_LIGHT) {
        const duplicate = hints.findIndex((h) => h.activityKey === o.key && h.slot === last);
        if (duplicate >= 0) hints.splice(duplicate, 1);
        hints.push({
          ...base,
          slot: last,
          kind: 'post_late',
          mealTime: formatTime(end),
          gapMinutes: 0,
          ideas: ideasFor('post_late', focus, demanding),
        });
      }
    }
  }

  hints.sort(
    (a, b) =>
      MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot) || a.kind.localeCompare(b.kind),
  );
  return { date, status, hints, untimed };
}

/** Hints for one meal, at most one per activity and kind. */
export function hintsForSlot(guidance: DayGuidance, slot: MealSlot): MealHint[] {
  return guidance.hints.filter((h) => h.slot === slot);
}
