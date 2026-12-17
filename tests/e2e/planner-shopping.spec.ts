import { expect, test, type Page } from '@playwright/test';
import { backendEnabled, expectNoHorizontalOverflow, signUp, uniqueEmail } from './helpers';

// Runs against the shared TEST Supabase project only (never production). Enable with E2E_BACKEND=1.
test.describe('weekly menu and shared shopping list (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  // Today's "Añadir" button for a meal: the day view on phones, today's cell in the week grid.
  // Same time zone as the browser (playwright.config): between 23:00 and 00:00 UTC the dates differ.
  const todayLabel = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  const addTo = (page: Page, meal: string) =>
    page
      .getByRole('button', { name: new RegExp(`^Añadir a ${meal}( · ${todayLabel})?$`) })
      .filter({ visible: true })
      .first();

  async function createRecipe(page: Page, title: string, ingredients: string) {
    await page.goto('/recipes/new');
    await page.getByLabel('Título').fill(title);
    await page.getByLabel('Raciones', { exact: true }).fill('2');
    // Leaving a paste box splits it into rows.
    await page.getByLabel('Pega aquí los ingredientes').fill(ingredients);
    await page.getByLabel('Pega aquí los ingredientes').blur();
    const lines = ingredients.split('\n').length;
    await expect(page.getByLabel(`Ingrediente ${lines}`)).toBeVisible();
    await page.getByLabel('Pega aquí los pasos').fill('1. Cocinar.\n2. Servir.');
    await page.getByLabel('Pega aquí los pasos').blur();
    await expect(page.getByLabel('Paso 2')).toHaveValue('Servir.');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  }

  test('plan two recipes and a note, generate the list, share it and regenerate safely', async ({
    browser,
  }) => {
    // Three people, two recipes and a shared list against the real backend: longer than the default.
    test.setTimeout(120_000);
    const owner = await (await browser.newContext()).newPage();
    await signUp(owner, 'Menú E2E', uniqueEmail('menu-owner'));
    await owner.getByLabel('Nombre del hogar').fill('Casa menú');
    await owner.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(owner).toHaveURL(/\/$/);

    await createRecipe(owner, 'Arroz con verduras', '200 g de arroz\n1 cebolla\nSal al gusto');
    // From the recipe: add to today's dinner with 4 servings (double).
    await owner.getByRole('button', { name: 'Más raciones' }).click();
    await owner.getByRole('button', { name: 'Más raciones' }).click();
    await owner.getByRole('button', { name: 'Añadir al menú' }).click();
    await owner.getByRole('button', { name: 'Cena', exact: true }).click();
    await owner.getByRole('button', { name: 'Añadir', exact: true }).click();
    await expect(owner.getByText(/Añadido al .*cena/)).toBeVisible();

    await createRecipe(owner, 'Tortilla', '300 g de arroz\n2 cebollas\n4 huevos');

    // Planner: today's lunch gets the second recipe in two taps, plus a free-text note.
    await owner.goto('/planner');
    await expect(owner.getByText('Arroz con verduras').filter({ visible: true })).toBeVisible();
    await addTo(owner, 'Comida').click();
    await owner.getByRole('button', { name: /Tortilla/ }).click();
    await expect(owner.getByText('«Tortilla» añadido al menú')).toBeVisible();
    await addTo(owner, 'Merienda').click();
    await owner.getByRole('searchbox').fill('Fruta');
    await owner.getByRole('button', { name: 'Añadir «Fruta» como nota' }).click();
    await expect(owner.getByText('«Fruta» añadido al menú')).toBeVisible();
    await expect(
      owner.getByRole('button', { name: 'Fruta' }).filter({ visible: true }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(owner);

    // Shopping: generated from the menu, amounts added within the same unit family.
    await owner.goto('/shopping');
    await owner.getByRole('link', { name: 'Crear desde el menú' }).click();
    await expect(owner.getByText('nota, no añade nada')).toBeVisible();
    await owner.getByRole('button', { name: /Crear la lista con 4 productos/ }).click();
    await expect(owner).toHaveURL(/\/shopping\?list=/);
    await expect(owner.getByText('Arroz · 700 g')).toBeVisible();
    await expect(owner.getByText('Cebollas · 4')).toBeVisible();
    await expect(owner.getByText('Huevos · 4')).toBeVisible();
    await expect(owner.getByText('Sal', { exact: true })).toBeVisible();
    await owner.getByLabel('Añadir, p. ej. «2 litros de leche»').fill('2 l de leche');
    await owner.getByRole('button', { name: 'Añadir a la lista' }).click();
    await expect(owner.getByText('Leche · 2 l')).toBeVisible();
    await expectNoHorizontalOverflow(owner);

    // A second member joins and sees the same list; ticking it off reaches the owner.
    await owner.goto('/households');
    await owner.getByRole('link', { name: /Casa menú/ }).click();
    await owner.getByRole('button', { name: 'Invitar a alguien' }).click();
    const inviteUrl = await owner
      .getByRole('textbox', { name: 'Enlace de invitación' })
      .inputValue();
    await owner.getByRole('button', { name: 'Cerrar' }).first().click();
    const member = await (await browser.newContext()).newPage();
    await member.goto(new URL(inviteUrl).pathname);
    await member.getByRole('link', { name: 'Crear cuenta' }).click();
    await signUp(member, 'Pareja menú', uniqueEmail('menu-member'));
    await member.getByRole('button', { name: 'Unirme al hogar' }).click();
    await expect(member).toHaveURL(/\/$/);
    await member.goto('/shopping');
    await member.getByRole('checkbox', { name: 'Marcar «Arroz» como comprado' }).click();
    await expect(member.getByRole('button', { name: /1 comprado o en casa/ })).toBeVisible();

    await owner.goto('/shopping');
    await expect(owner.getByRole('button', { name: /1 comprado o en casa/ })).toBeVisible();

    // The menu grows: regenerating keeps the purchase and says what is missing; no duplicates.
    await owner.goto('/planner');
    await addTo(owner, 'Desayuno').click();
    await owner.getByRole('button', { name: /Arroz con verduras/ }).click();
    await expect(owner.getByText('«Arroz con verduras» añadido al menú')).toBeVisible();
    await owner.goto('/shopping');
    await owner.getByRole('button', { name: 'Actualizar desde el menú' }).click();
    await owner.getByRole('button', { name: /Actualizar la lista/ }).click();
    await expect(owner.getByText(/El menú ahora pide más: faltan 200 g/)).toBeVisible();
    await expect(owner.getByText('Leche · 2 l')).toBeVisible();
    await expect(owner.getByText(/^Cebollas · /)).toHaveCount(1);
    await expect(owner.getByText('Cebollas · 5')).toBeVisible();
  });
});
