import { expect, test } from '@playwright/test';
import {
  backendEnabled,
  expectNoHorizontalOverflow,
  signUp,
  uniqueEmail,
  openManualForm,
} from './helpers';

/** A real 8×6 PNG, enough for the browser to decode, resize and re-encode. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEUlEQVR4nGM4UWGDFTEMpAQA+8JHQVZ08twAAAAASUVORK5CYII=',
  'base64',
);

test.describe('simplified recipe form (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  test('quick creation with a photo, drafts and errors in closed sections', async ({ page }) => {
    await signUp(page, 'Formulario', uniqueEmail('form'));
    await page.getByLabel('Nombre del hogar').fill('Casa formulario');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    // Only the basics are on screen; the advanced fields wait behind "Añadir más detalles".
    await openManualForm(page);
    const more = page.getByRole('button', { name: /^Añadir más detalles/ });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByLabel('Activo (min)')).toBeHidden();
    await expect(page.getByLabel('Raciones', { exact: true })).toHaveValue('4');
    await expectNoHorizontalOverflow(page);

    // Draft: typed, reloaded, recovered.
    await page.getByLabel('Título').fill('Tortilla E2E');
    await page.getByLabel('Pega aquí los ingredientes').fill('4 huevos\n2 patatas\nsal');
    // Wait for the autosave instead of a fixed delay: classification may still be editing values.
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.keys(localStorage).some((k) => k.startsWith('quecomo:recipe-draft:v1:')),
        ),
      )
      .toBe(true);
    await page.reload();
    // Offered on the entry screen; recovering it goes straight to the form.
    await expect(page.getByText('Tienes una receta sin terminar')).toBeVisible();
    await expect(page.getByLabel('Texto de la receta')).toBeVisible();
    await page.getByRole('button', { name: 'Recuperar' }).click();
    await expect(page.getByLabel('Título')).toHaveValue('Tortilla E2E');
    await expect(page.getByLabel('Pega aquí los ingredientes')).toHaveValue(
      '4 huevos\n2 patatas\nsal',
    );

    // An error inside a closed section opens it and takes the focus there.
    await page
      .getByLabel('Pega aquí los pasos')
      .fill('1. Freír las patatas.\n2. Cuajar con el huevo.');
    await page.getByLabel('Pega aquí los pasos').blur();
    await more.click();
    await page.getByRole('button', { name: /^Notas, fuente y autoría/ }).click();
    await page.getByLabel('Enlace').fill('no es un enlace');
    await page.getByRole('button', { name: /^Notas, fuente y autoría/ }).click();
    await more.click();
    await expect(page.getByLabel('Enlace')).toBeHidden();
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByLabel('Enlace')).toBeFocused();
    await expect(
      page.getByText('Escribe un enlace válido, por ejemplo www.ejemplo.com/receta.'),
    ).toBeVisible();
    await page.getByLabel('Enlace').fill('https://example.com/tortilla');

    // Step timers live in their own section; values survive closing and reopening.
    await page.getByRole('button', { name: /^Temporizadores por paso/ }).click();
    await page.getByLabel('Temporizador 1 (min)').fill('15');
    await page.getByRole('button', { name: /^Temporizadores por paso/ }).click();
    await expect(
      page.getByRole('button', { name: /^Temporizadores por paso.*1 temporizador/ }),
    ).toBeVisible();
    await expect(more).toHaveAccessibleName(/Notas, fuente y autoría/);

    // Photo picked before saving, uploaded after.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'tortilla.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await expect(page.getByAltText('Vista previa de la foto')).toBeVisible();
    await expect(page.getByText('Se subirá al guardar la receta.')).toBeVisible();

    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: 'Tortilla E2E' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Tortilla E2E' })).toBeVisible();
    await expect(page.getByText('15 min').first()).toBeVisible();

    // Saving cleared the draft.
    await page.goto('/recipes/new');
    await expect(page.getByLabel('Texto de la receta')).toBeVisible();
    await expect(page.getByText('Tienes una receta sin terminar')).toBeHidden();

    // "Salir sin guardar" discards the draft too.
    await page.getByRole('button', { name: 'Prefiero escribirla a mano' }).click();
    await page.getByLabel('Título').fill('Borrador descartado E2E');
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Salir sin guardar' }).click();
    await page.goto('/recipes/new');
    await expect(page.getByLabel('Texto de la receta')).toBeVisible();
    await expect(page.getByText('Tienes una receta sin terminar')).toBeHidden();

    // Editing an old recipe keeps its advanced data and shows it while closed.
    await page.goto('/recipes');
    await page.getByRole('link', { name: /Tortilla E2E/ }).click();
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(page.getByRole('button', { name: /^Añadir más detalles/ })).toHaveAccessibleName(
      /Notas, fuente y autoría/,
    );
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: 'Tortilla E2E' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver receta original' })).toBeVisible();
  });
});
