import { expect, test } from '@playwright/test';
import { backendEnabled, expectNoHorizontalOverflow, signUp, uniqueEmail } from './helpers';

const recipeText = (ingredients: string) =>
  `Lentejas E2E\n\nIngredientes:\n${ingredients}\n\nPreparación:\nCocer 40 minutos.`;

test.describe('save to review later (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  test('save a link, leave, come back, fill, retry and confirm once', async ({ page }) => {
    await signUp(page, 'Borradores', uniqueEmail('drafts'));
    await page.getByLabel('Nombre del hogar').fill('Casa borradores');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    // A pasted link is recognised on its own: it is saved as a draft and read from the web.
    await page.goto('/recipes/new');
    await page
      .getByRole('textbox', { name: 'Texto de la receta', exact: true })
      .fill('Mira esta receta https://www.example.com/lentejas');
    await expect(page.getByText(/Enlace de www\.example\.com/)).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/\/recipes\/drafts\/[0-9a-f-]{36}/);
    await expect(page.getByRole('heading', { name: 'Receta por revisar' })).toBeVisible();
    await page.goto('/recipes');
    await expect(page.getByText('Por revisar (1)')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Come back later (fresh load) and paste the text into the draft.
    await page.reload();
    await page.getByRole('link', { name: /www\.example\.com/ }).click();
    await expect(page.getByRole('heading', { name: 'Receta por revisar' })).toBeVisible();
    await page.getByRole('button', { name: 'Pegar receta completa' }).click();
    await page
      .getByRole('textbox', { name: 'Texto de la receta', exact: true })
      .fill(recipeText('300 g de lentejas\n1 zanahoria'));
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    // What was read is reviewed on the recipe; tapping the title opens the form there.
    await expect(page.getByRole('heading', { name: 'Revisa la receta' })).toBeVisible();
    await page.getByRole('button', { name: 'Cambiar el título' }).click();
    await page.getByLabel('Título').fill('Lentejas de casa');
    await expect(page.getByText('Cambios guardados en el borrador')).toBeVisible();

    // The edit survives a reload; retrying keeps it and does not duplicate ingredients.
    await page.reload();
    await expect(page.getByText('Lentejas de casa')).toBeVisible();
    await page.getByRole('button', { name: 'Editar todo' }).click();
    await expect(page.getByLabel('Título')).toHaveValue('Lentejas de casa');
    // Reopened: the «Formulario rellenado…» notice belongs to the moment of importing.
    await expect(page.getByRole('button', { name: 'Cerrar aviso' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Pegar receta completa' }).click();
    await page
      .getByRole('textbox', { name: 'Texto de la receta', exact: true })
      .fill(recipeText('300 g de lentejas\n1 zanahoria\n1 hoja de laurel'));
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expect(page.getByText('Lentejas de casa')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Cambiar «/ })).toHaveCount(3);

    // Confirm: one recipe, with the original link, and the draft is gone.
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Lentejas de casa' })).toBeVisible();
    await page.goto('/recipes');
    await expect(page.getByText(/Por revisar/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Lentejas de casa/ })).toHaveCount(1);
  });

  test('save pasted text for later and discard it', async ({ page }) => {
    await signUp(page, 'Descartar', uniqueEmail('discard'));
    await page.getByLabel('Nombre del hogar').fill('Casa descartar');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/recipes/new');
    await page
      .getByRole('textbox', { name: 'Texto de la receta', exact: true })
      .fill('Bizcocho\n\nIngredientes:\n1 yogur\n3 huevos');
    await page.getByRole('button', { name: 'Continuar' }).click();
    // Pasted text waits in «Por revisar» from the start: leaving never loses it.
    await expect(page.getByText('No hemos encontrado los pasos.')).toBeVisible();
    await page.getByRole('button', { name: 'Seguir más tarde' }).click();
    await expect(page.getByText('Necesita tu ayuda')).toBeVisible();
    await page.getByRole('link', { name: /Bizcocho/ }).click();
    await page.getByRole('button', { name: 'Editar todo' }).click();
    await expect(page.getByText('Falta: pasos.')).toBeVisible();
    await page.getByRole('button', { name: 'Descartar borrador' }).click();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(page.getByText(/Por revisar/)).toHaveCount(0);
  });
});
