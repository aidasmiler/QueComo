/**
 * Personal activity routine against the shared TEST Supabase project (never production): a
 * routine is private even inside the same household, one-off changes must point at a real
 * session, and editing keeps past weeks. Run with `npm run test:integration`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '@/domain/planner/week';
import { isoWeekday } from '@/domain/activity/occurrences';
import { enabled, newUser, TEST_PROJECT, url, type Client } from './helpers';

describe.skipIf(!enabled)('activity routines (test project)', () => {
  let a: { client: Client; id: string };
  let b: { client: Client; id: string };
  let routineId: string;
  const now = today();

  const save = (client: Client, id: string | null, weekdays: number[], start = '18:00') =>
    client.rpc('save_activity_routine', {
      p_id: id,
      p_today: now,
      p_name: 'Gimnasio',
      p_activity_type: 'strength',
      p_weekdays: weekdays,
      p_start_time: start,
      p_duration_minutes: 90,
      p_intensity: 'moderate',
      p_notes: null,
    });

  beforeAll(async () => {
    expect(url).toContain(TEST_PROJECT);
    [a, b] = await Promise.all([newUser('act-a'), newUser('act-b')]);
    // Same household: sharing the menu must not share the routine.
    const household = (await a.client.rpc('create_household', { p_name: 'Hogar deporte' })).data!;
    const invitation = await a.client.rpc('create_household_invitation', {
      p_household_id: household,
    });
    const token = invitation.data![0]!.token;
    expect(
      (await b.client.rpc('accept_household_invitation', { p_token: token })).error,
    ).toBeNull();
    const created = await save(a.client, null, [1, 2, 3, 4, 5, 6, 7]);
    expect(created.error).toBeNull();
    routineId = created.data!;
  }, 30_000);

  it('a household mate sees nothing and cannot change it', async () => {
    expect((await b.client.from('activity_routines').select('id')).data).toEqual([]);
    const edit = await save(b.client, routineId, [1]);
    expect(edit.error?.message).toContain('QC_ACTIVITY_GONE');
    const cancel = await b.client.from('activity_overrides').insert({
      status: 'cancelled',
      routine_id: routineId,
      occurrence_date: now,
      plan_date: now,
    });
    expect(cancel.error).not.toBeNull();
    expect((await a.client.from('activity_overrides').select('id')).data).toEqual([]);
  });

  it('one change per session, on a real session only', async () => {
    const tomorrow = addDays(now, 1);
    const first = await a.client
      .from('activity_overrides')
      .insert({
        status: 'cancelled',
        routine_id: routineId,
        occurrence_date: tomorrow,
        plan_date: tomorrow,
      });
    expect(first.error).toBeNull();
    const second = await a.client.from('activity_overrides').insert({
      status: 'changed',
      routine_id: routineId,
      occurrence_date: tomorrow,
      plan_date: tomorrow,
      start_time: '19:00',
    });
    expect(second.error).not.toBeNull();
    const before = await a.client.from('activity_overrides').insert({
      status: 'cancelled',
      routine_id: routineId,
      occurrence_date: addDays(now, -7),
      plan_date: addDays(now, -7),
    });
    expect(before.error?.message).toContain('QC_ACTIVITY_OCCURRENCE');
  });

  it('editing a routine created today keeps it; dropping a weekday drops its cancellation', async () => {
    const tomorrowDow = isoWeekday(addDays(now, 1));
    const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== tomorrowDow);
    const edited = await save(a.client, routineId, days, '19:00');
    expect(edited.data).toBe(routineId);
    expect((await a.client.from('activity_overrides').select('id')).data).toEqual([]);
  });

  it('deleting removes a routine created today', async () => {
    const end = await a.client.rpc('end_activity_routine', { p_id: routineId, p_today: now });
    expect(end.error).toBeNull();
    expect((await a.client.from('activity_routines').select('id')).data).toEqual([]);
  });
});
