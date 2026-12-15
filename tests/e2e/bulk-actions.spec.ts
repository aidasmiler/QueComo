import { expect, test, type Page } from '@playwright/test';
import {
  backendEnabled,
  expectNoHorizontalOverflow,
  signUp,
  uniqueEmail,
  openManualForm,
} from './helpers';

// Runs against the shared TEST Supabase project only (never production). Enable with E2E_BACKEND=1.
test.describe('recipe list multiple selection (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  async function addRecipe(page: Page, title: string) {
    await openManualForm(page);
    await page.getByLabel('Título', { exact: true }).fill(title);
    await page.getByLabel('Pega aquí los ingredientes').fill('1 huevo');
    await page.getByLabel('Pega aquí los pasos').fill('Cocinar.');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  }

  const card = (page: Page, title: string) => page.getByRole('heading', { name: title });
  const box = (page: Page, title: string) =>
    page.getByRole('checkbox', { name: `Seleccionar «${title}»` });

  test('archives, undoes, restores one and deletes from the list', async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page, 'Selección E2E', uniqueEmail('bulk'));
    await page.getByLabel('Nombre del hogar').fill('Casa selección');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);
    for (const title of ['Uno E2E', 'Dos E2E', 'Tres E2E', 'Otra cosa']) {
      await addRecipe(page, title);
    }

    // Filter, then select three recipes and archive them together.
    await page.goto('/recipes');
    await page.getByPlaceholder('Título, ingrediente o etiqueta').fill('E2E');
    await expect(card(page, 'Otra cosa')).toHaveCount(0);
    await page.getByRole('button', { name: 'Seleccionar' }).click();
    for (const title of ['Uno E2E', 'Dos E2E', 'Tres E2E']) await box(page, title).check();
    await expect(page.getByText('3 recetas seleccionadas')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Archivar' }).click();
    await expect(page.getByText('3 recetas archivadas')).toBeVisible();
    await expect(card(page, 'Uno E2E')).toHaveCount(0);

    // Undo restores exactly those three.
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(card(page, 'Uno E2E')).toBeVisible();
    await expect(card(page, 'Tres E2E')).toBeVisible();

    // Archive again, then restore only one from the archived view.
    await page.getByRole('button', { name: 'Seleccionar' }).click();
    for (const title of ['Uno E2E', 'Dos E2E', 'Tres E2E']) await box(page, title).check();
    await page.getByRole('button', { name: 'Archivar' }).click();
    await expect(page.getByText('3 recetas archivadas')).toBeVisible();
    await page.getByRole('button', { name: 'Archivadas', exact: true }).click();
    await page.getByRole('button', { name: 'Seleccionar' }).click();
    await box(page, 'Dos E2E').check();
    await page.getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByText('Receta restaurada')).toBeVisible();
    await expect(card(page, 'Dos E2E')).toHaveCount(0);
    await expect(card(page, 'Uno E2E')).toBeVisible();

    // Still in selection mode, with nothing selected after the restore.
    await expect(page.getByText('0 recetas seleccionadas')).toBeVisible();

    // A filter change leaves hidden recipes out of the operation.
    await box(page, 'Uno E2E').check();
    await box(page, 'Tres E2E').check();
    await page.getByPlaceholder('Título, ingrediente o etiqueta').fill('Tres');
    await expect(page.getByText('1 receta seleccionada')).toBeVisible();

    // Cancelling the deletion keeps the recipe and the selection; confirming deletes it.
    await page.getByRole('button', { name: 'Eliminar' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('¿Eliminar 1 receta?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(box(page, 'Tres E2E')).toBeChecked();
    await page.getByRole('button', { name: 'Eliminar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Eliminar 1 receta' }).click();
    await expect(page.getByText('Receta eliminada')).toBeVisible();

    // The hidden one ("Uno") was not deleted.
    await page.getByPlaceholder('Título, ingrediente o etiqueta').fill('');
    await expect(card(page, 'Uno E2E')).toBeVisible();
    await expect(card(page, 'Tres E2E')).toHaveCount(0);
  });
});
