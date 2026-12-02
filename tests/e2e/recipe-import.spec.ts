import { expect, test, type Page } from '@playwright/test';
import { backendEnabled, expectNoHorizontalOverflow, signUp, uniqueEmail } from './helpers';

/**
 * Stands in for the browser's speech recognition: "hears" `words` when started, or fails with
 * `error`. Real recognition cannot run in headless CI (no microphone, no Google service).
 */
async function fakeSpeech(page: Page, options: { words?: string; error?: string } | null) {
  await page.addInitScript((opts) => {
    const w = window as unknown as Record<string, unknown>;
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
    if (!opts) return;
    const heard = opts;
    class Fake {
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          if (heard.error) {
            this.onerror?.({ error: heard.error });
            this.onend?.();
            return;
          }
          const result = Object.assign([{ transcript: heard.words ?? '' }], { isFinal: true });
          this.onresult?.({ resultIndex: 0, results: [result] });
        }, 200);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    w.SpeechRecognition = Fake;
  }, options);
}

/** Real iPhone transcription (2026-12-02): one paragraph, no punctuation. */
const NARRATED =
  'A esta receta la llamo garbanzos salteados con espinacas y da para dos personas primero pico media cebolla y dos dientes de ajo y lo sofrían no sartén con una cucharada de aceite de oliva durante cinco minutos luego echo un bote de garbanzos cocidos que son unos 400 g escurridos y un puñado de espinacas lo salte todo tres minutos más y al final le pongo un reto de sal y un poco y un chorrito de limón';

async function expectNarratedRecipe(page: Page) {
  await expect(page.getByLabel('Título')).toHaveValue('Garbanzos salteados con espinacas');
  await expect(page.getByLabel('Raciones', { exact: true })).toHaveValue('2');
  await expect(page.getByLabel('Ingrediente 1')).toHaveValue('media cebolla');
  await expect(page.getByLabel('Ingrediente 4')).toHaveValue(
    'un bote de garbanzos cocidos (unos 400 g escurridos)',
  );
  await expect(page.getByLabel('Ingrediente 7')).toHaveValue('un chorrito de limón');
  await expect(page.getByText('Revisa: cantidad')).toBeVisible();
  await expect(page.getByLabel('Paso 2')).toHaveValue(/durante cinco minutos$/);
  await expect(page.getByLabel('Paso 4')).toHaveValue('Lo salte todo tres minutos más');
  await expect(page.getByLabel('Temporizador 2 (min)')).toHaveValue('5');
  await expect(page.getByLabel('Temporizador 4 (min)')).toHaveValue('3');
}

test.describe('full text and dictation (real backend)', () => {
  test.skip(!backendEnabled, 'Set E2E_BACKEND=1 to run against the test Supabase project');

  test('paste a full recipe, review, undo and save; dictate; fallbacks', async ({ page }) => {
    await fakeSpeech(page, {
      words:
        'garbanzos con espinacas para dos personas ingredientes un bote de garbanzos ' +
        'doscientos gramos de espinacas sal al gusto preparación dora el ajo luego añade ' +
        'las espinacas durante cinco minutos',
    });
    await signUp(page, 'Importar', uniqueEmail('import'));
    await page.getByLabel('Nombre del hogar').fill('Casa importar');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    // Paste the whole recipe: the simplified form gets filled, nothing is saved yet.
    await page.goto('/recipes/new');
    await page.getByLabel('Título').fill('Mi título');
    await page.getByRole('button', { name: 'Pegar receta completa' }).click();
    await page
      .getByLabel('Texto de la receta')
      .fill(
        'Tortilla E2E\nPara 2 personas\nIngredientes:\n4 huevos\nmedia cebolla\nunos 200 ml de aceite\n' +
          'Preparación:\n1. Fríe la cebolla durante diez minutos.\n2. Cuaja el huevo.\n' +
          'Conservación: Se conserva 2 días en la nevera.',
      );
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expect(page.getByText('Formulario rellenado con tu texto')).toBeVisible();
    // What the person had typed is kept.
    await expect(page.getByLabel('Título')).toHaveValue('Mi título');
    await expect(
      page.getByText(/No hemos cambiado lo que ya habías escrito en: título/),
    ).toBeVisible();
    await expect(page.getByLabel('Raciones', { exact: true })).toHaveValue('2');
    await expect(page.getByLabel('Ingrediente 2')).toHaveValue('media cebolla');
    await expect(page.getByText('Revisa: aproximado')).toBeVisible();
    await expect(page.getByLabel('Paso 1')).toHaveValue('Fríe la cebolla durante diez minutos.');
    await expectNoHorizontalOverflow(page);

    // Undo restores the form as it was.
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByLabel('Ingrediente 1')).toBeHidden();
    await expect(page.getByLabel('Título')).toHaveValue('Mi título');

    // Again on a clean title, then save.
    await page.getByLabel('Título').fill('');
    await page.getByRole('button', { name: 'Pegar receta completa' }).click();
    await page
      .getByLabel('Texto de la receta')
      .fill(
        'Tortilla E2E\nIngredientes: 4 huevos, media cebolla y sal\nPreparación: Fríe la cebolla. Cuaja el huevo.',
      );
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expect(page.getByLabel('Título')).toHaveValue('Tortilla E2E');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: 'Tortilla E2E' })).toBeVisible();
    // "media cebolla" is stored as written and read as ½ cebolla, so it scales.
    await expect(page.getByText('½', { exact: false }).first()).toBeVisible();

    // Dictation (fake recognition): the words land in the text box, then fill the form.
    await page.goto('/recipes/new');
    await page.getByRole('button', { name: 'Dictar receta' }).click();
    await expect(page.getByLabel('Texto de la receta')).toHaveValue(/garbanzos con espinacas/);
    await page.getByRole('button', { name: 'Parar' }).click();
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expect(page.getByText('Formulario rellenado con tu dictado')).toBeVisible();
    await expect(page.getByLabel('Título')).toHaveValue('Garbanzos con espinacas');
    await expect(page.getByLabel('Ingrediente 3')).toHaveValue('sal al gusto');
  });

  test('microphone denied and browsers without recognition', async ({ page }) => {
    await fakeSpeech(page, { error: 'not-allowed' });
    await signUp(page, 'Microfono', uniqueEmail('mic'));
    await page.getByLabel('Nombre del hogar').fill('Casa micro');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/recipes/new');
    await page.getByRole('button', { name: 'Dictar receta' }).click();
    await expect(page.getByText('No tenemos permiso para usar el micrófono')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar a dictar' })).toBeVisible();
    // The text box still works (keyboard dictation or typing).
    await page.getByLabel('Texto de la receta').fill('Sopa\nIngredientes:\nagua\nPasos:\nHierve.');
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expect(page.getByLabel('Título')).toHaveValue('Sopa');
  });

  test('without speech recognition, offers keyboard dictation', async ({ page }) => {
    await fakeSpeech(page, null);
    await signUp(page, 'Sin voz', uniqueEmail('novoice'));
    await page.getByLabel('Nombre del hogar').fill('Casa sin voz');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/recipes/new');
    await page.getByRole('button', { name: 'Dictar receta' }).click();
    await expect(
      page.getByText('Este navegador no permite dictar dentro de QuéComo'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar a dictar' })).toBeHidden();
    await page.getByRole('button', { name: 'Ir al cuadro de texto' }).click();
    await expect(page.getByLabel('Texto de la receta')).toBeFocused();
  });

  test('a narrated recipe without punctuation, pasted and dictated', async ({ page }) => {
    await fakeSpeech(page, { words: NARRATED });
    await signUp(page, 'Narrada', uniqueEmail('narrated'));
    await page.getByLabel('Nombre del hogar').fill('Casa narrada');
    await page.getByRole('button', { name: 'Crear hogar' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/recipes/new');
    await page.getByRole('button', { name: 'Pegar receta completa' }).click();
    await page.getByLabel('Texto de la receta').fill(NARRATED);
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expectNarratedRecipe(page);

    await page.getByRole('button', { name: 'Deshacer' }).click();
    await page.getByRole('button', { name: 'Dictar receta' }).click();
    await expect(page.getByLabel('Texto de la receta')).toHaveValue(NARRATED);
    await page.getByRole('button', { name: 'Parar' }).click();
    await page.getByRole('button', { name: 'Rellenar el formulario' }).click();
    await expectNarratedRecipe(page);

    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(
      page.getByRole('heading', { name: 'Garbanzos salteados con espinacas' }),
    ).toBeVisible();
  });
});
