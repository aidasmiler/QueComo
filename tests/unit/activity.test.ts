import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEAL_TIMES,
  dayGuidance,
  focusOf,
  hintsForSlot,
  isDemanding,
  mealTimesFrom,
} from '@/domain/activity/guidance';
import {
  activeOccurrences,
  formatTime,
  isoWeekday,
  parseTime,
  resolveOccurrences,
  type ActivityOverride,
  type RoutineVersion,
} from '@/domain/activity/occurrences';

// Week of Monday 14 December 2026.
const MON = '2026-12-14';
const SUN = '2026-12-20';

const routine = (fields: Partial<RoutineVersion> & { id: string }): RoutineVersion => ({
  name: 'Gimnasio',
  activity_type: 'strength',
  weekdays: [2, 4],
  start_time: '18:00:00',
  duration_minutes: 90,
  intensity: 'moderate',
  notes: null,
  valid_from: '2026-11-01',
  valid_to: null,
  paused_from: null,
  ...fields,
});

const override = (fields: Partial<ActivityOverride> & { id: string }): ActivityOverride => ({
  status: 'changed',
  routine_id: null,
  occurrence_date: null,
  plan_date: MON,
  name: null,
  activity_type: null,
  start_time: null,
  duration_minutes: null,
  intensity: null,
  notes: null,
  ...fields,
});

// Aída's example: football Mon/Wed 20:00–21:30, gym Tue/Thu 18:00–19:30, Sunday match (variable).
const football = routine({
  id: 'f',
  name: 'Fútbol',
  activity_type: 'team_sport',
  weekdays: [1, 3],
  start_time: '20:00',
  intensity: 'high',
});
const gym = routine({ id: 'g' });
const match = routine({
  id: 'm',
  name: 'Partido',
  activity_type: 'team_sport',
  weekdays: [7],
  start_time: null,
  duration_minutes: null,
  intensity: 'high',
});
const ROUTINE = [football, gym, match];

const summary = (list: ReturnType<typeof resolveOccurrences>) =>
  list.map(
    (o) => `${o.date} ${o.name} ${o.start === null ? '—' : formatTime(o.start)} ${o.status}`,
  );

describe('times and weekdays', () => {
  it('parses and formats wall-clock times', () => {
    expect(parseTime('18:30')).toBe(1110);
    expect(parseTime('07:05:00')).toBe(425);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime(null)).toBeNull();
    expect(formatTime(1110)).toBe('18:30');
    expect(formatTime(1440 + 15)).toBe('00:15');
  });

  it('numbers weekdays from Monday', () => {
    expect(isoWeekday(MON)).toBe(1);
    expect(isoWeekday(SUN)).toBe(7);
  });
});

describe('resolveOccurrences', () => {
  it('1–2 · expands a routine with several activities, days and times', () => {
    expect(summary(resolveOccurrences(ROUTINE, [], MON, SUN))).toEqual([
      '2026-12-14 Fútbol 20:00 planned',
      '2026-12-15 Gimnasio 18:00 planned',
      '2026-12-16 Fútbol 20:00 planned',
      '2026-12-17 Gimnasio 18:00 planned',
      '2026-12-20 Partido — planned',
    ]);
  });

  it('allows different activities on the same day, sorted by time', () => {
    const run = routine({
      id: 'r',
      name: 'Carrera',
      activity_type: 'running',
      weekdays: [1],
      start_time: '07:00',
    });
    const list = resolveOccurrences([football, run], [], MON, MON);
    expect(list.map((o) => o.name)).toEqual(['Carrera', 'Fútbol']);
  });

  it('3 · adds one-off activities, several on a day', () => {
    const extras = [
      override({
        id: 'x1',
        status: 'extra',
        plan_date: '2026-12-19',
        name: 'Partido',
        activity_type: 'team_sport',
        start_time: '11:00',
        intensity: 'high',
      }),
      override({
        id: 'x2',
        status: 'extra',
        plan_date: '2026-12-19',
        name: 'Paseo en bici',
        activity_type: 'cycling',
        intensity: 'low',
      }),
    ];
    const list = resolveOccurrences(ROUTINE, extras, '2026-12-19', '2026-12-19');
    expect(summary(list)).toEqual([
      '2026-12-19 Partido 11:00 extra',
      '2026-12-19 Paseo en bici — extra',
    ]);
  });

  it('4 · a cancelled session stays visible but does not count', () => {
    const cancel = override({
      id: 'c',
      status: 'cancelled',
      routine_id: 'g',
      occurrence_date: '2026-12-17',
      plan_date: '2026-12-17',
    });
    const list = resolveOccurrences(ROUTINE, [cancel], '2026-12-17', '2026-12-17');
    expect(summary(list)).toEqual(['2026-12-17 Gimnasio 18:00 cancelled']);
    expect(activeOccurrences(list)).toEqual([]);
  });

  it('5 · moves a session to another time and another day without counting it twice', () => {
    const time = override({
      id: 'o1',
      routine_id: 'f',
      occurrence_date: '2026-12-16',
      plan_date: '2026-12-16',
      start_time: '18:00',
    });
    const day = override({
      id: 'o2',
      routine_id: 'g',
      occurrence_date: '2026-12-17',
      plan_date: '2026-12-18',
    });
    const list = resolveOccurrences(ROUTINE, [time, day], MON, SUN);
    expect(summary(list)).toEqual([
      '2026-12-14 Fútbol 20:00 planned',
      '2026-12-15 Gimnasio 18:00 planned',
      '2026-12-16 Fútbol 18:00 changed',
      '2026-12-18 Gimnasio 18:00 changed',
      '2026-12-20 Partido — planned',
    ]);
    expect(list.find((o) => o.date === '2026-12-18')).toMatchObject({
      moved: true,
      originalDate: '2026-12-17',
      key: 'r:g:2026-12-17',
    });
  });

  it('finds a session moved into the range from outside it, and drops one moved out', () => {
    const intoNextWeek = override({
      id: 'o',
      routine_id: 'g',
      occurrence_date: '2026-12-17',
      plan_date: '2026-12-21',
    });
    expect(summary(resolveOccurrences([gym], [intoNextWeek], MON, SUN))).toEqual([
      '2026-12-15 Gimnasio 18:00 planned',
    ]);
    expect(summary(resolveOccurrences([gym], [intoNextWeek], '2026-12-21', '2026-12-27'))).toEqual([
      '2026-12-21 Gimnasio 18:00 changed',
      '2026-12-22 Gimnasio 18:00 planned',
      '2026-12-24 Gimnasio 18:00 planned',
    ]);
  });

  it('6 · D/E · changes type, duration or intensity of one session only', () => {
    const change = override({
      id: 'o',
      routine_id: 'g',
      occurrence_date: '2026-12-15',
      plan_date: '2026-12-15',
      name: 'Carrera',
      activity_type: 'running',
      duration_minutes: 45,
      intensity: 'high',
    });
    const list = resolveOccurrences([gym], [change], MON, SUN);
    expect(list[0]).toMatchObject({
      name: 'Carrera',
      type: 'running',
      duration: 45,
      intensity: 'high',
      start: 1080,
      status: 'changed',
    });
    expect(list[1]).toMatchObject({
      name: 'Gimnasio',
      type: 'strength',
      duration: 90,
      intensity: 'moderate',
      status: 'planned',
    });
  });

  it('7 · one-off changes do not alter the following weeks', () => {
    const changes = [
      override({
        id: 'c',
        status: 'cancelled',
        routine_id: 'g',
        occurrence_date: '2026-12-15',
        plan_date: '2026-12-15',
      }),
      override({
        id: 'o',
        routine_id: 'f',
        occurrence_date: '2026-12-16',
        plan_date: '2026-12-16',
        intensity: 'low',
      }),
    ];
    const next = resolveOccurrences(ROUTINE, changes, '2026-12-21', '2026-12-27');
    expect(next.every((o) => o.status === 'planned')).toBe(true);
    expect(next.find((o) => o.date === '2026-12-23')?.intensity).toBe('high');
  });

  it('8 · never duplicates a session (one override per session)', () => {
    const changes = [
      override({
        id: 'o',
        routine_id: 'g',
        occurrence_date: '2026-12-15',
        plan_date: '2026-12-16',
      }),
    ];
    const list = resolveOccurrences([gym], changes, MON, SUN);
    expect(list.filter((o) => o.key === 'r:g:2026-12-15')).toHaveLength(1);
    expect(list).toHaveLength(2);
  });

  it('9 · keeps history: versions, pauses and ended routines', () => {
    const v1 = routine({ id: 'v1', start_time: '18:00', valid_to: '2026-12-15' });
    const v2 = routine({ id: 'v2', start_time: '19:00', valid_from: '2026-12-16' });
    expect(summary(resolveOccurrences([v1, v2], [], MON, SUN))).toEqual([
      '2026-12-15 Gimnasio 18:00 planned',
      '2026-12-17 Gimnasio 19:00 planned',
    ]);
    const paused = routine({ id: 'p', paused_from: '2026-12-16' });
    expect(summary(resolveOccurrences([paused], [], MON, SUN))).toEqual([
      '2026-12-15 Gimnasio 18:00 planned',
    ]);
  });
});

describe('dayGuidance', () => {
  const day = (date: string, overrides: ActivityOverride[] = [], times = DEFAULT_MEAL_TIMES) =>
    dayGuidance(date, resolveOccurrences(ROUTINE, overrides, date, date), times, true);

  it('football at 20:00–21:30: energy at the afternoon snack, a quick dinner afterwards', () => {
    const g = day(MON);
    expect(g.status).toBe('training');
    expect(g.hints.map((h) => [h.slot, h.kind, h.gapMinutes])).toEqual([
      ['snack', 'pre_energy', 150],
      ['dinner', 'post_late', 0],
    ]);
    expect(hintsForSlot(g, 'dinner')[0]).toMatchObject({
      mealTime: '21:30',
      activityEnd: '21:30',
      ideas: ['quick', 'high_protein'],
    });
  });

  it('gym at 18:00–19:30: a light snack just before, recovery at dinner', () => {
    const g = day('2026-12-15');
    expect(g.hints.map((h) => [h.slot, h.kind, h.focus, h.ideas])).toEqual([
      ['snack', 'pre_light', 'strength', ['snack', 'light']],
      ['dinner', 'post', 'strength', ['high_protein']],
    ]);
  });

  it("uses the person's own meal times", () => {
    const times = mealTimesFrom({ snack: '19:15', dinner: '22:00:00' });
    expect(times).toEqual({ ...DEFAULT_MEAL_TIMES, snack: 1155, dinner: 1320 });
    const g = day('2026-12-15', [], times);
    // Snack at 19:15 is during the session, so the previous meal (lunch, 4 h before) is too far:
    // a moderate 90-min session is demanding (≥ 75 min) → suggest a snack.
    expect(g.hints.map((h) => [h.slot, h.kind])).toEqual([
      ['lunch', 'pre_snack'],
      ['dinner', 'post'],
    ]);
  });

  it('a variable-time match is listed but not placed on a meal', () => {
    const g = day(SUN);
    expect(g.status).toBe('training');
    expect(g.hints).toEqual([]);
    expect(g.untimed.map((o) => o.name)).toEqual(['Partido']);
  });

  it('11 · cancelling a session removes its advice; a rest day gets none', () => {
    const cancel = override({
      id: 'c',
      status: 'cancelled',
      routine_id: 'g',
      occurrence_date: '2026-12-15',
      plan_date: '2026-12-15',
    });
    expect(day('2026-12-15', [cancel])).toMatchObject({ status: 'rest', hints: [] });
    expect(day('2026-12-18')).toMatchObject({ status: 'rest', hints: [] });
    expect(dayGuidance('2026-12-18', [], DEFAULT_MEAL_TIMES, false).status).toBe('none');
  });

  it('a moved session advises on its new time', () => {
    const earlier = override({
      id: 'o',
      routine_id: 'f',
      occurrence_date: '2026-12-16',
      plan_date: '2026-12-16',
      start_time: '18:00',
    });
    const g = day('2026-12-16', [earlier]);
    expect(g.hints.map((h) => [h.slot, h.kind])).toEqual([
      ['snack', 'pre_light'],
      ['dinner', 'post'],
    ]);
  });

  it('light sessions (low intensity or yoga) need no special meals', () => {
    const yoga = routine({
      id: 'y',
      name: 'Yoga',
      activity_type: 'yoga_mobility',
      weekdays: [5],
      start_time: '19:00',
      duration_minutes: 60,
      intensity: 'moderate',
    });
    const g = dayGuidance(
      '2026-12-18',
      resolveOccurrences([yoga], [], '2026-12-18', '2026-12-18'),
      DEFAULT_MEAL_TIMES,
      true,
    );
    expect(g).toMatchObject({ status: 'light', hints: [] });
  });

  it('tells strength, endurance and team sports apart and weighs intensity and duration', () => {
    expect(focusOf('strength')).toBe('strength');
    expect(focusOf('running')).toBe('endurance');
    expect(focusOf('swimming')).toBe('endurance');
    expect(focusOf('team_sport')).toBe('team');
    expect(focusOf('yoga_mobility')).toBe('mobility');
    expect(isDemanding({ type: 'running', intensity: 'moderate', duration: 45 })).toBe(false);
    expect(isDemanding({ type: 'running', intensity: 'moderate', duration: 90 })).toBe(true);
    expect(isDemanding({ type: 'cycling', intensity: 'low', duration: 180 })).toBe(false);
    // An easy endurance run gets no protein-first ideas after it; a strength session does.
    const run = routine({
      id: 'r',
      name: 'Carrera',
      activity_type: 'running',
      weekdays: [6],
      start_time: '11:00',
      duration_minutes: 45,
    });
    const g = dayGuidance(
      '2026-12-19',
      resolveOccurrences([run], [], '2026-12-19', '2026-12-19'),
      DEFAULT_MEAL_TIMES,
      true,
    );
    expect(g.hints.map((h) => [h.slot, h.kind, h.ideas])).toEqual([
      ['breakfast', 'pre_energy', ['quick']],
      ['lunch', 'post', []],
    ]);
  });

  it('a morning session before breakfast gets recovery at breakfast', () => {
    const early = routine({
      id: 'e',
      name: 'Gimnasio',
      weekdays: [5],
      start_time: '07:00',
      duration_minutes: 60,
    });
    const g = dayGuidance(
      '2026-12-18',
      resolveOccurrences([early], [], '2026-12-18', '2026-12-18'),
      DEFAULT_MEAL_TIMES,
      true,
    );
    expect(g.hints.map((h) => [h.slot, h.kind, h.gapMinutes])).toEqual([['breakfast', 'post', 30]]);
  });
});
