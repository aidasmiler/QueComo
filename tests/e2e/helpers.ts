import { expect, type Page } from '@playwright/test';

/** True when E2E runs against a real (test) Supabase project with email confirmation disabled. */
export const backendEnabled = process.env.E2E_BACKEND === '1';

export function uniqueEmail(label: string) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return `qc-e2e-${label}-${id}@example.com`;
}

export const PASSWORD = 'quecomo-e2e-Passw0rd';

export async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('¿Cómo te llamamos?').fill(name);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const DETAIL_SECTION_TITLES = {
  description: 'Descripción y dificultad',
  times: 'Tiempos detallados',
  organisation: 'Categorías y etiquetas',
  equipment: 'Utensilios y métodos',
  storage: 'Conservación y congelación',
  notes: 'Notas, fuente y autoría',
  timers: 'Temporizadores por paso',
} as const;

/** Opens "Añadir más detalles" and one of its subsections in the recipe form (if closed). */
export async function openDetails(page: Page, section: keyof typeof DETAIL_SECTION_TITLES) {
  const more = page.getByRole('button', { name: /^Añadir más detalles/ });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  const button = page.getByRole('button', {
    name: new RegExp(`^${DETAIL_SECTION_TITLES[section]}`),
  });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

/** "Nueva receta" opens the single entry box; this goes on to the form, to type it by hand. */
export async function openManualForm(page: Page) {
  await page.goto('/recipes/new');
  await page.getByRole('button', { name: 'Prefiero escribirla a mano' }).click();
}
