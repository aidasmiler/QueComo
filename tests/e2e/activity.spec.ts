import { expect, test, type Page } from '@playwright/test';
import {
  backendEnabled,
  expectNoHorizontalOverflow,
  PASSWORD,
  signUp,
  uniqueEmail,
} from './helpers';

// Runs against the shared TEST Supabase project only (never production). Enable with E2E_BACKEND=1.
// Physical activity (§114): routine in the profile, one-day changes from the weekly menu, meal
// guidance, privacy inside the household and sync between two devices of the same person.

/** Local "YYYY-MM-DD" of the Monday after next week's Monday + offset (always in the future). */
function nextWeek(offset: number) {
  const d = new Date();
  const toMonday = (8 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + toMonday + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function addRoutine(
  page: Page,
  values: {
    type: string;
    name: string;
    days: string[];
    start: string;
    end: string;
    intensity: string;
  },
) {
  await page.getByRole('button', { name: 'Añadir actividad' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: values.type }).click();
  await dialog.getByLabel('Nombre').fill(values.name);
  for (const day of values.days)
    await dialog.getByRole('button', { name: day, exact: true }).click();
  await dialog.getByLabel('Empieza').fill(values.start);
  await dialog.getByLabel('Termina').fill(values.end);
  await dialog.getByRole('button', { name: values.intensity, exact: true }).click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Actividad guardada.')).toBeVisible();
  await expect(dialog).toBeHidden();
}

// The desktop week grid is in the DOM (hidden) on phones too, so only visible matches count.
const txt = (page: Page, ...args: Parameters<Page['getByText']>) =>
  page.getByText(...args).filter({ visible: true });
const role = (page: Page, ...args: Parameters<Page['getByRole']>) =>
  page.getByRole(...args).filter({ visible: true });

const chip = (page: Page, name: RegExp) =>
  page.getByTestId('activity-chip').filter({ hasText: name }).filter({ visible: true });

test.describe('physical activity and the weekly menu (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  test('routine, one-day changes, guidance, privacy and sync', async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'Day view flow; desktop checked below');
    // Three sessions (two devices and a household mate) against the real backend.
    test.setTimeout(120_000);
    const email = uniqueEmail('activity');
    const ctx = await browser.newContext({ ...testInfo.project.use });
    const me = await ctx.newPage();
    await signUp(me, 'Deporte E2E', email);
    await me.getByLabel('Nombre del hogar').fill('Casa deporte');
    await role(me, 'button', { name: 'Crear hogar' }).click();
    await expect(me).toHaveURL(/\/$/);

    // 1–2 · Routine with several activities, days and times.
    await me.goto('/profile');
    await role(me, 'link', { name: /Actividad física/ }).click();
    await expect(txt(me, 'Solo tú ves tu actividad', { exact: false })).toBeVisible();
    await addRoutine(me, {
      type: 'Fútbol y deportes de equipo',
      name: 'Fútbol',
      days: ['lunes', 'miércoles'],
      start: '20:00',
      end: '21:30',
      intensity: 'Alta',
    });
    await addRoutine(me, {
      type: 'Gimnasio / fuerza',
      name: 'Gimnasio',
      days: ['martes', 'jueves'],
      start: '18:00',
      end: '19:30',
      intensity: 'Moderada',
    });
    await expect(txt(me, /lun, mié · 20:00–21:30 · Alta/)).toBeVisible();
    await expect(txt(me, /mar, jue · 18:00–19:30 · Moderada/)).toBeVisible();
    await expectNoHorizontalOverflow(me);

    const [mon, tue, wed, thu, , sat] = [0, 1, 2, 3, 4, 5].map(nextWeek);

    // A dish already planned on Thursday must survive every activity change (12).
    await me.goto(`/planner?day=${thu}`);
    await me
      .getByRole('button', { name: /^Añadir a Cena/ })
      .first()
      .click();
    await role(me, 'searchbox').fill('Pasta con atún');
    await role(me, 'button', { name: 'Añadir «Pasta con atún» como nota' }).click();
    await expect(txt(me, '«Pasta con atún» añadido al menú')).toBeVisible();

    // 10 · The menu shows the activity and places guidance on the right meals.
    await me.goto(`/planner?day=${mon}`);
    await expect(chip(me, /Fútbol.*20:00–21:30/)).toBeVisible();
    await expect(txt(me, 'Antes de Fútbol: una comida con energía, sin pasarse')).toBeVisible();
    await expect(txt(me, 'Después de Fútbol: cena rápida y realista')).toBeVisible();
    await role(me, 'button', { name: /Antes de Fútbol/ }).click();
    await expect(txt(me, /Empiezas a las 20:00, 2 h 30 min después/)).toBeVisible();
    await me.goto(`/planner?day=${nextWeek(4)}`);
    await expect(txt(me, /Día de descanso/)).toBeVisible();

    // 4 + 11 · Cancel Thursday's gym: marked, and its advice disappears; the dish stays.
    await me.goto(`/planner?day=${thu}`);
    await expect(txt(me, 'Después de Gimnasio: comida de recuperación')).toBeVisible();
    await chip(me, /Gimnasio/).click();
    await role(me, 'button', { name: 'No voy este día' }).click();
    await expect(txt(me, /Anotado: no vas/)).toBeVisible();
    await expect(chip(me, /Gimnasio.*No vas/)).toBeVisible();
    await expect(txt(me, 'Después de Gimnasio: comida de recuperación')).toHaveCount(0);
    await expect(role(me, 'button', { name: 'Pasta con atún' })).toBeVisible();

    // 5 · Move Wednesday's football to 18:00 for that day only.
    await me.goto(`/planner?day=${wed}`);
    await chip(me, /Fútbol/).click();
    await role(me, 'button', { name: 'Cambiar solo este día' }).click();
    await me.getByLabel('Empieza').fill('18:00');
    await me.getByLabel('Termina').fill('19:30');
    await role(me, 'button', { name: 'Guardar solo este día' }).click();
    await expect(txt(me, 'Cambiado solo para este día.')).toBeVisible();
    await expect(chip(me, /Fútbol.*18:00–19:30.*Cambiada/)).toBeVisible();
    await expect(chip(me, /20:00/)).toHaveCount(0);

    // 6 · Lower Tuesday's intensity for that day only.
    await me.goto(`/planner?day=${tue}`);
    await chip(me, /Gimnasio/).click();
    await role(me, 'button', { name: 'Cambiar solo este día' }).click();
    await role(me, 'button', { name: 'Baja', exact: true }).click();
    await role(me, 'button', { name: 'Guardar solo este día' }).click();
    await expect(chip(me, /Gimnasio.*Baja/)).toBeVisible();
    await expect(txt(me, /Actividad suave/)).toBeVisible();

    // 3 · A one-off match on Saturday.
    await me.goto(`/planner?day=${sat}`);
    await role(me, 'button', { name: 'Actividad', exact: true }).click();
    const dialog = role(me, 'dialog');
    await dialog.getByRole('button', { name: 'Fútbol y deportes de equipo' }).click();
    await dialog.getByLabel('Nombre').fill('Partido');
    await dialog.getByLabel('Empieza').fill('11:00');
    await dialog.getByLabel('Termina').fill('12:30');
    await dialog.getByRole('button', { name: 'Alta', exact: true }).click();
    await role(me, 'button', { name: 'Guardar', exact: true }).click();
    await expect(chip(me, /Partido.*11:00–12:30.*Puntual/)).toBeVisible();

    // 7–9 · The following week is untouched, with no duplicates; going back keeps the changes.
    await me.goto(`/planner?day=${nextWeek(10)}`);
    await expect(chip(me, /Gimnasio.*18:00–19:30/)).toHaveCount(1);
    await expect(chip(me, /No vas/)).toHaveCount(0);
    await me.goto(`/planner?day=${nextWeek(9)}`);
    await expect(chip(me, /Fútbol.*20:00–21:30/)).toHaveCount(1);
    await me.goto(`/planner?day=${thu}`);
    await expect(chip(me, /Gimnasio.*No vas/)).toBeVisible();
    await expect(role(me, 'button', { name: 'Pasta con atún' })).toBeVisible();

    // 14 · Same person on a second device sees the same changes.
    const other = await (await browser.newContext({ ...testInfo.project.use })).newPage();
    await other.goto('/login');
    await other.getByLabel('Correo electrónico').fill(email);
    await other.getByLabel('Contraseña').fill(PASSWORD);
    await role(other, 'button', { name: 'Iniciar sesión' }).click();
    await expect(other).toHaveURL(/\/$/);
    await other.goto(`/planner?day=${wed}`);
    await expect(chip(other, /Fútbol.*18:00–19:30.*Cambiada/)).toBeVisible();
    // A change on this device reaches the first one (Realtime or refetch on focus).
    await chip(other, /Fútbol/).click();
    await role(other, 'button', { name: 'Volver a lo habitual' }).click();
    await expect(chip(other, /Fútbol.*20:00–21:30/)).toBeVisible();
    await me.goto(`/planner?day=${wed}`);
    await expect(chip(me, /Fútbol.*20:00–21:30/)).toBeVisible();

    // 13 · A household mate shares the menu but never sees the routine.
    await me.goto('/households');
    await role(me, 'link', { name: /Casa deporte/ }).click();
    await role(me, 'button', { name: 'Invitar a alguien' }).click();
    const inviteUrl = await role(me, 'textbox', { name: 'Enlace de invitación' }).inputValue();
    await role(me, 'button', { name: 'Cerrar' }).first().click();
    const mate = await (await browser.newContext({ ...testInfo.project.use })).newPage();
    await mate.goto(new URL(inviteUrl).pathname);
    await role(mate, 'link', { name: 'Crear cuenta' }).click();
    await signUp(mate, 'Pareja deporte', uniqueEmail('activity-mate'));
    await role(mate, 'button', { name: 'Unirme al hogar' }).click();
    await expect(mate).toHaveURL(/\/$/);
    await mate.goto(`/planner?day=${thu}`);
    await expect(role(mate, 'button', { name: 'Pasta con atún' })).toBeVisible();
    await expect(mate.getByTestId('activity-chip')).toHaveCount(0);
    await expect(mate.getByTestId('meal-hint')).toHaveCount(0);
    await mate.goto('/profile/activity');
    await expect(txt(mate, 'Aún no has añadido actividades')).toBeVisible();

    // 16 · English.
    await me.goto('/profile');
    await me.getByLabel('Idioma', { exact: true }).selectOption('en-GB');
    await expect(txt(me, 'Language updated')).toBeVisible();
    await me.goto(`/planner?day=${mon}`);
    await expect(txt(me, 'Before Fútbol: a meal with energy, not too much')).toBeVisible();
    await expectNoHorizontalOverflow(me);
  });

  test('desktop week grid shows the activity row', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Week grid only on wide screens');
    await page.setViewportSize({ width: 1440, height: 900 });
    await signUp(page, 'Deporte escritorio', uniqueEmail('activity-desk'));
    await page.getByLabel('Nombre del hogar').fill('Casa escritorio');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/profile/activity');
    await addRoutine(page, {
      type: 'Running',
      name: 'Carrera',
      days: ['sábado'],
      start: '11:00',
      end: '12:00',
      intensity: 'Alta',
    });
    await page.goto(`/planner?day=${nextWeek(5)}`);
    await expect(
      page.getByText('Actividad', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(chip(page, /Carrera/)).toHaveCount(1);
    await expect(page.getByTestId('meal-hint').filter({ visible: true })).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
  });
});
