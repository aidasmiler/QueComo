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

  test('paste a full recipe, review it on the recipe, fix a line and save; dictate', async ({
    page,
  }) => {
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

    // One box: the pasted recipe is kept in «Por revisar» and reviewed on the recipe itself.
    await page.goto('/recipes/new');
    await page
      .getByLabel('Texto de la receta')
      .fill(
        'Tortilla E2E\nPara 2 personas\nIngredientes:\n4 huevos\nmedia cebolla\nunos 200 ml de aceite\n' +
          'Preparación:\n1. Fríe la cebolla durante diez minutos.\n2. Cuaja el huevo.\n' +
          'Conservación: Se conserva 2 días en la nevera.',
      );
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/\/recipes\/drafts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Revisa la receta' })).toBeVisible();
    await expect(page.getByText('Tortilla E2E')).toBeVisible();
    await expect(page.getByRole('button', { name: '2 raciones' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar «media cebolla»' })).toBeVisible();
    await expect(page.getByText('Revisa: aproximado')).toBeVisible();
    await expect(page.getByText('Fríe la cebolla durante diez minutos.')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Tapping a line opens the form right there.
    await page.getByRole('button', { name: 'Cambiar «media cebolla»' }).click();
    await expect(page.getByLabel('Ingrediente 2')).toBeFocused();
    await page.getByLabel('Ingrediente 2').fill('1 cebolla');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByRole('heading', { name: 'Tortilla E2E' })).toBeVisible();
    await expect(page.getByText('cebolla').first()).toBeVisible();

    // Dictation (fake recognition): the words land in the same box.
    await page.goto('/recipes/new');
    await page.getByRole('button', { name: 'Dictar receta' }).click();
    await expect(page.getByLabel('Texto de la receta')).toHaveValue(/garbanzos con espinacas/);
    await page.getByRole('button', { name: 'Parar' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Revisa la receta' })).toBeVisible();
    await expect(page.getByText('Garbanzos con espinacas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar «sal al gusto»' })).toBeVisible();
    // A missing title or list is caught on saving and shown in the form.
    await page.getByRole('button', { name: 'Cambiar el título' }).click();
    await page.getByLabel('Título').fill('');
    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(page.getByLabel('Título')).toBeFocused();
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
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Sopa', { exact: true })).toBeVisible();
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
    await page.getByLabel('Texto de la receta').fill(NARRATED);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Revisa: cantidad')).toBeVisible();
    await page.getByRole('button', { name: 'Editar todo' }).click();
    await expectNarratedRecipe(page);

    await page.goto('/recipes/new');
    await page.getByRole('button', { name: 'Dictar receta' }).click();
    await expect(page.getByLabel('Texto de la receta')).toHaveValue(NARRATED);
    await page.getByRole('button', { name: 'Parar' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Editar todo' }).click();
    await expectNarratedRecipe(page);

    await page.getByRole('button', { name: 'Guardar receta' }).click();
    await expect(
      page.getByRole('heading', { name: 'Garbanzos salteados con espinacas' }),
    ).toBeVisible();
  });
});
