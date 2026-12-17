#!/usr/bin/env node
/**
 * PGlite checks for the personal activity routine
 * (supabase/migrations/20261217120000_activity_routines.sql):
 * - routines, one-off changes and meal times are visible to their owner only, never to a member
 *   of the same household;
 * - one-off changes must point at a real session of the routine, at most one per session;
 * - editing a routine with past sessions keeps the old version for the past and moves future
 *   changes to the new one; deleting keeps past sessions; pausing alone creates no version.
 * Usage: npm run db:verify.
 */
import { A, B, C, setup } from './lib/pglite.mjs';

let failures = 0;
const fail = (msg) => {
  console.error('FAIL:', msg);
  failures++;
};
const eq = (label, actual, expected) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log('ok:', label);
  else fail(`${label}: expected ${e}, got ${a}`);
};

const ALL = [1, 2, 3, 4, 5, 6, 7];

async function world() {
  const c = await setup();
  // B shares A's household: the routine must stay private anyway.
  const token = (await c.as(A, `select token from public.create_household_invitation($1)`, [c.h]))
    .rows[0].token;
  await c.as(B, `select public.accept_household_invitation($1)`, [token]);
  const today = (await c.db.query(`select current_date::text as d`)).rows[0].d;
  const day = async (offset) =>
    (await c.db.query(`select ($1::date + $2::int)::text as d`, [today, offset])).rows[0].d;
  const isodow = async (iso) =>
    (await c.db.query(`select extract(isodow from $1::date)::int as n`, [iso])).rows[0].n;
  const save = (who, id, fields = {}) =>
    c.as(
      who,
      `select public.save_activity_routine($1, $2, $3, $4, $5::smallint[], $6::time, $7::smallint, $8, $9, $10) as id`,
      [
        id,
        fields.today ?? today,
        fields.name ?? 'Gimnasio',
        fields.type ?? 'strength',
        fields.weekdays ?? [2, 4],
        fields.start ?? '18:00',
        fields.duration ?? 90,
        fields.intensity ?? 'moderate',
        fields.notes ?? null,
        fields.paused ?? false,
      ],
    );
  // A routine whose first version started three weeks ago (direct insert, as an old client would).
  const pastRoutine = async (weekdays = ALL) =>
    (
      await c.as(
        A,
        `insert into public.activity_routines (name, activity_type, weekdays, start_time, duration_minutes, intensity, valid_from)
         values ('Fútbol', 'team_sport', $1::smallint[], '20:00', 90, 'high', $2) returning id`,
        [weekdays, await day(-21)],
      )
    ).rows[0].id;
  const override = (who, fields) =>
    c.as(
      who,
      `insert into public.activity_overrides (status, routine_id, occurrence_date, plan_date, name, activity_type, start_time, intensity)
       values ($1, $2, $3, $4, $5, $6, $7::time, $8) returning id`,
      [
        fields.status,
        fields.routine ?? null,
        fields.occurrence ?? null,
        fields.plan,
        fields.name ?? null,
        fields.type ?? null,
        fields.start ?? null,
        fields.intensity ?? null,
      ],
    );
  return { ...c, today, day, isodow, save, pastRoutine, override };
}

const mustAffect = (r) => {
  if (!r.affectedRows) throw new Error('0 rows');
};

const denied = {
  'household mate reads the routine': async (w) => {
    await w.save(A, null);
    const r = await w.as(B, `select * from public.activity_routines`);
    if (r.rows.length === 0) throw new Error('hidden');
  },
  'household mate reads one-off changes': async (w) => {
    await w.override(A, {
      status: 'extra',
      plan: w.today,
      name: 'Partido',
      type: 'team_sport',
      intensity: 'high',
    });
    const r = await w.as(B, `select * from public.activity_overrides`);
    if (r.rows.length === 0) throw new Error('hidden');
  },
  'household mate reads meal times': async (w) => {
    await w.as(A, `insert into public.user_meal_times (dinner) values ('21:30')`);
    const r = await w.as(B, `select * from public.user_meal_times`);
    if (r.rows.length === 0) throw new Error('hidden');
  },
  'household mate edits the routine': async (w) => {
    const id = (await w.save(A, null)).rows[0].id;
    await w.save(B, id, { name: 'Mío' });
  },
  'household mate renames the routine directly': async (w) => {
    const id = (await w.save(A, null)).rows[0].id;
    mustAffect(await w.as(B, `update public.activity_routines set name = 'x' where id = $1`, [id]));
  },
  'household mate deletes the routine': async (w) => {
    const id = (await w.save(A, null)).rows[0].id;
    await w.as(B, `select public.end_activity_routine($1, $2)`, [id, w.today]);
  },
  'household mate cancels a session of the routine': async (w) => {
    const id = await w.pastRoutine();
    await w.override(B, { status: 'cancelled', routine: id, occurrence: w.today, plan: w.today });
  },
  'routine created for someone else': (w) =>
    w.as(
      A,
      `insert into public.activity_routines (user_id, name, activity_type, weekdays, valid_from)
       values ($1, 'x', 'other', '{1}', current_date)`,
      [C],
    ),
  'change on a day the routine does not train': async (w) => {
    const id = (await w.save(A, null, { weekdays: [await w.isodow(w.today)] })).rows[0].id;
    const tomorrow = await w.day(1);
    await w.override(A, { status: 'cancelled', routine: id, occurrence: tomorrow, plan: tomorrow });
  },
  'change before the routine existed': async (w) => {
    const id = (await w.save(A, null, { weekdays: ALL })).rows[0].id;
    const d = await w.day(-7);
    await w.override(A, { status: 'cancelled', routine: id, occurrence: d, plan: d });
  },
  'two changes for the same session': async (w) => {
    const id = await w.pastRoutine();
    await w.override(A, { status: 'cancelled', routine: id, occurrence: w.today, plan: w.today });
    await w.override(A, {
      status: 'changed',
      routine: id,
      occurrence: w.today,
      plan: w.today,
      start: '18:00',
    });
  },
  'cancellation that moves the session': async (w) => {
    const id = await w.pastRoutine();
    await w.override(A, {
      status: 'cancelled',
      routine: id,
      occurrence: w.today,
      plan: await w.day(1),
    });
  },
  'move a session more than a week': async (w) => {
    const id = await w.pastRoutine();
    await w.override(A, {
      status: 'changed',
      routine: id,
      occurrence: w.today,
      plan: await w.day(9),
    });
  },
  'one-off activity without a name': (w) =>
    w.override(A, { status: 'extra', plan: w.today, type: 'running', intensity: 'low' }),
  'routine without weekdays': (w) => w.save(A, null, { weekdays: [] }),
  'weekday 8': (w) => w.save(A, null, { weekdays: [8] }),
  'unknown activity type': (w) => w.save(A, null, { type: 'chess' }),
  'saving with a date far from today': async (w) => w.save(A, null, { today: await w.day(5) }),
  'anonymous reads routines': async (w) => {
    await w.save(A, null);
    await w.db.exec(`set role anon`);
    try {
      await w.db.query(`select * from public.activity_routines`);
    } finally {
      await w.db.exec('reset role');
    }
  },
};

const only = process.env.ONLY;
for (const [label, run] of Object.entries(denied)) {
  if (only && !label.includes(only)) continue;
  const w = await world();
  try {
    await run(w);
    fail(`${label}: should have been refused`);
  } catch (error) {
    console.log(`ok: refused · ${label} (${String(error.message).slice(0, 90)})`);
  }
}

// --- Allowed behaviour -------------------------------------------------------
{
  const w = await world();
  const id = (await w.save(A, null, { weekdays: [4, 2, 2] })).rows[0].id;
  eq(
    'weekdays are sorted without duplicates',
    (await w.as(A, `select weekdays from public.activity_routines where id = $1`, [id])).rows[0]
      .weekdays,
    [2, 4],
  );
  eq(
    'a routine created today is edited in place',
    (await w.save(A, id, { name: 'Gym', weekdays: [1, 3] })).rows[0].id,
    id,
  );
  eq(
    'meal times are personal',
    (
      await (async () => {
        await w.as(
          A,
          `insert into public.user_meal_times (lunch, dinner) values ('14:30', '21:30')`,
        );
        await w.as(B, `insert into public.user_meal_times (dinner) values ('20:00')`);
        return w.as(A, `select dinner::text from public.user_meal_times`);
      })()
    ).rows,
    [{ dinner: '21:30:00' }],
  );
}

{
  // Editing a routine that already has past sessions.
  const w = await world();
  const id = await w.pastRoutine(ALL);
  const past = await w.day(-7);
  const d1 = await w.day(1);
  const d2 = await w.day(2);
  const d3 = await w.day(3);
  await w.override(A, { status: 'cancelled', routine: id, occurrence: past, plan: past });
  await w.override(A, { status: 'cancelled', routine: id, occurrence: d1, plan: d1 });
  await w.override(A, {
    status: 'changed',
    routine: id,
    occurrence: d2,
    plan: d2,
    start: '18:00',
  });
  await w.override(A, {
    status: 'changed',
    routine: id,
    occurrence: d3,
    plan: d3,
    intensity: 'low',
  });
  const dow2 = await w.isodow(d2);
  const newDays = ALL.filter((n) => n !== dow2);
  const newId = (
    await w.save(A, id, { name: 'Fútbol', type: 'team_sport', weekdays: newDays, start: '19:00' })
  ).rows[0].id;
  if (newId === id) fail('editing a routine with past sessions should create a new version');
  else console.log('ok: editing with past sessions creates a new version');
  eq(
    'the old version ends yesterday',
    (await w.as(A, `select valid_to::text as d from public.activity_routines where id = $1`, [id]))
      .rows[0].d,
    await w.day(-1),
  );
  eq(
    'the new version starts today with the new values',
    (
      await w.as(
        A,
        `select valid_from::text as d, start_time::text as t from public.activity_routines where id = $1`,
        [newId],
      )
    ).rows[0],
    { d: w.today, t: '19:00:00' },
  );
  const rows = (
    await w.as(
      A,
      `select status, (routine_id = $1) as old, (routine_id = $2) as new, plan_date::text as d,
              name, activity_type, start_time::text as t, intensity
       from public.activity_overrides order by plan_date`,
      [id, newId],
    )
  ).rows;
  eq('the past cancellation stays with the old version', rows[0], {
    status: 'cancelled',
    old: true,
    new: false,
    d: past,
    name: null,
    activity_type: null,
    t: null,
    intensity: null,
  });
  eq(
    'a future cancellation follows the routine',
    [rows[1].status, rows[1].new],
    ['cancelled', true],
  );
  eq('a change on a day without session becomes a one-off activity with its values', rows[2], {
    status: 'extra',
    old: null,
    new: null,
    d: d2,
    name: 'Fútbol',
    activity_type: 'team_sport',
    t: '18:00:00',
    intensity: 'high',
  });
  eq(
    'a future change follows the routine and keeps its own values',
    [rows[3].status, rows[3].new, rows[3].intensity, rows[3].t],
    ['changed', true, 'low', null],
  );

  await w.as(A, `select public.end_activity_routine($1, $2)`, [newId, w.today]);
  eq(
    'deleting a routine created today removes it and its changes',
    (
      await w.as(
        A,
        `select (select count(*)::int from public.activity_routines where id = $1) as r,
                (select count(*)::int from public.activity_overrides where status <> 'extra') as o`,
        [newId],
      )
    ).rows[0],
    { r: 0, o: 1 },
  );
}

{
  // Deleting and pausing a routine with past sessions.
  const w = await world();
  const id = await w.pastRoutine(ALL);
  const past = await w.day(-3);
  const d1 = await w.day(1);
  await w.override(A, { status: 'cancelled', routine: id, occurrence: past, plan: past });
  await w.override(A, { status: 'cancelled', routine: id, occurrence: d1, plan: d1 });
  eq(
    'pausing alone keeps the same version',
    (
      await w.save(A, id, {
        name: 'Fútbol',
        type: 'team_sport',
        weekdays: ALL,
        start: '20:00',
        duration: 90,
        intensity: 'high',
        paused: true,
      })
    ).rows[0].id,
    id,
  );
  eq(
    'paused from today',
    (
      await w.as(A, `select paused_from::text as d from public.activity_routines where id = $1`, [
        id,
      ])
    ).rows[0].d,
    w.today,
  );
  await w.as(A, `select public.end_activity_routine($1, $2)`, [id, w.today]);
  eq(
    'deleting keeps past sessions and their changes, drops future ones',
    (
      await w.as(
        A,
        `select valid_to::text as d, paused_from, (select array_agg(plan_date::text) from public.activity_overrides) as o
         from public.activity_routines where id = $1`,
        [id],
      )
    ).rows[0],
    { d: await w.day(-1), paused_from: null, o: [past] },
  );
  try {
    await w.save(A, id, { name: 'Otra vez' });
    fail('an ended routine cannot be edited');
  } catch {
    console.log('ok: an ended routine cannot be edited');
  }
}

if (failures) {
  console.error(`\n${failures} activity check(s) failed`);
  process.exit(1);
}
console.log('\nactivity checks passed');
