import { expect, test } from '@playwright/test';
import {
  backendEnabled,
  expectNoHorizontalOverflow,
  openDetails,
  signUp,
  uniqueEmail,
} from './helpers';

// Runs against the shared TEST Supabase project only (never production). Enable with E2E_BACKEND=1.
test.describe('one person in two households (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  test('a recipe always uses its own household, whichever one is chosen', async ({ page }) => {
    await signUp(page, 'Dos hogares E2E', uniqueEmail('two-homes'));
    await page.getByLabel('Nombre del hogar').fill('Pareja');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    // «Pareja» has a microwave; the recipe needs one.
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Microondas' }).click();
    await page.getByRole('button', { name: 'Guardar 1 utensilio' }).click();
    await expect(page.getByText('Equipamiento guardado')).toBeVisible();

    await page.goto('/recipes/new');
    await page.getByLabel('Título').fill('Patata al micro E2E');
    await page.getByLabel('Pega aquí los ingredientes').fill('2 patatas');
    await page.getByLabel('Pega aquí los pasos').fill('Cocinar 8 minutos.');
    await openDetails(page, 'equipment');
    await page.getByLabel('Indicar utensilios').check();
    await page.getByRole('button', { name: 'Elegir utensilios', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Buscar utensilios').fill('microondas');
    await dialog.getByLabel('Microondas').check();
    await dialog.getByRole('button', { name: 'Listo' }).click();
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: 'Patata al micro E2E' })).toBeVisible();
    const recipeUrl = new URL(page.url()).pathname;

    // A second household, which becomes the chosen one and has an oven but no microwave.
    await page.goto('/households');
    await page.getByRole('link', { name: 'Nuevo hogar' }).click();
    await page.getByLabel('Nombre del hogar').fill('Familia');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: /Hogar activo: Familia/ })).toBeVisible();
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Horno', exact: true }).click();
    await page.getByRole('button', { name: 'Guardar 1 utensilio' }).click();
    await expect(page.getByText('Equipamiento guardado')).toBeVisible();

    // Opening the recipe from a link: it says whose it is and uses Pareja's kitchen.
    await page.goto(recipeUrl);
    await expect(page.getByRole('heading', { name: 'Patata al micro E2E' })).toBeVisible();
    await expect(page.getByText('Puedo prepararla')).toBeVisible();
    await expect(page.getByText('Me falta equipamiento')).toHaveCount(0);
    await expect(page.getByText('Esta receta es de «Pareja», no de «Familia».')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // «Añadir al menú» goes to Pareja's menu (the database refuses any other).
    await page.getByRole('button', { name: 'Añadir al menú' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Añadir', exact: true }).click();
    await expect(page.getByText(/^Añadido al /)).toBeVisible();

    // Editing also works with Pareja's catalog: saving does not fail.
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(page.getByText('Esta receta es de «Pareja», no de «Familia».')).toBeVisible();
    await page.getByLabel('Título').fill('Patata al micro E2E editada');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: 'Patata al micro E2E editada' })).toBeVisible();

    // «Cambiar a Pareja» switches and the notice goes away.
    await page.getByRole('button', { name: 'Cambiar a Pareja' }).click();
    await expect(page.getByText(/Esta receta es de/)).toHaveCount(0);
    await page.goto('/planner');
    await expect(
      page
        .getByText(/Patata al micro E2E/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();

    // Switching household with the recipe open leaves the screen.
    await page.goto(recipeUrl);
    await expect(page.getByRole('heading', { name: 'Patata al micro E2E editada' })).toBeVisible();
    await page.getByRole('button', { name: /Hogar activo: Pareja/ }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Familia/ })
      .click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(page.getByText('Patata al micro E2E editada')).toHaveCount(0);
  });
});
