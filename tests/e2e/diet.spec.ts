import { expect, test } from '@playwright/test';
import {
  backendEnabled,
  expectNoHorizontalOverflow,
  signUp,
  uniqueEmail,
  openManualForm,
} from './helpers';

// Runs against the shared TEST Supabase project only (never production). Enable with E2E_BACKEND=1.
test.describe('personal diet restrictions (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  async function addRecipe(page: import('@playwright/test').Page, title: string, lines: string) {
    await openManualForm(page);
    await page.getByLabel('Título', { exact: true }).fill(title);
    await page.getByLabel('Pega aquí los ingredientes').fill(lines);
    await page.getByLabel('Pega aquí los pasos').fill('Cocinar.');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  }

  test('a vegan person does not see recipes with egg unless they ask', async ({ page }) => {
    await signUp(page, 'Dieta E2E', uniqueEmail('diet'));
    await page.getByLabel('Nombre del hogar').fill('Casa dieta');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    await addRecipe(page, 'Tortilla E2E', '4 huevos\n500 g de patatas\nsal');
    await addRecipe(page, 'Lentejas E2E', '300 g de lentejas\n1 zanahoria\nsal');

    await page.goto('/profile/preferences');
    await page.getByRole('button', { name: 'Vegano', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Vegano', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.goto('/recipes');
    await expect(page.getByRole('heading', { name: 'Lentejas E2E' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tortilla E2E' })).toHaveCount(0);
    await expect(
      page.getByText('1 receta oculta por tus restricciones alimentarias.'),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Ver todas' }).click();
    await expect(page.getByRole('heading', { name: 'Tortilla E2E' })).toBeVisible();
    await expect(page.getByText('No apta para ti: Vegano')).toBeVisible();

    await page.getByRole('heading', { name: 'Tortilla E2E' }).click();
    await expect(
      page.getByText('No encaja con tu restricción «Vegano»: lleva «4 huevos».'),
    ).toBeVisible();
  });
});
