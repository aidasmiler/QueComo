import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers';

test.describe('public screens', () => {
  test('protected routes redirect to sign in', async ({ page }) => {
    await page.goto('/profile');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Hola de nuevo' })).toBeVisible();
  });

  test('sign-in form validates input before calling the server', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill('no-es-un-correo');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByText('Introduce un correo válido.')).toBeVisible();
  });

  test('sign-up form requires a name and an 8-character password', async ({ page }) => {
    await page.goto('/signup');
    await page.getByLabel('Contraseña').fill('corta');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('Escribe tu nombre.')).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Usa al menos 8 caracteres.' }),
    ).toBeVisible();
  });

  test('language can be switched before signing in and is remembered', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Idioma').selectOption('en-GB');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.getByLabel('Language').selectOption('es-ES');
    await expect(page.getByRole('heading', { name: 'Hola de nuevo' })).toBeVisible();
  });

  test('invitation links ask guests to create an account or sign in', async ({ page }) => {
    await page.goto('/invite/abcdefghijklmnopqrstuvwxyz0123456789');
    await expect(page.getByRole('heading', { name: 'Invitación a un hogar' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Crear cuenta' })).toBeVisible();
    await page.getByRole('link', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('podrás unirte al hogar al que te han invitado')).toBeVisible();
  });

  test('private beta: sign-up says an invitation is needed and shows the hook rejection', async ({
    page,
  }) => {
    await page.route('**/auth/v1/signup**', (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: 403, message: 'QC_SIGNUP_INVITATION_REQUIRED' }),
      }),
    );
    await page.goto('/signup');
    await expect(page.getByText('QuéComo está en beta privada')).toBeVisible();
    await page.getByLabel('¿Cómo te llamamos?').fill('Sin invitación');
    await page.getByLabel('Correo electrónico').fill('sin-invitacion@example.org');
    await page.getByLabel('Contraseña').fill('quecomo-e2e-Passw0rd');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('solo pueden crear cuenta las personas invitadas')).toBeVisible();
  });

  test('private beta: sign-up from an invitation sends its token', async ({ page }) => {
    const token = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let metadata: Record<string, unknown> = {};
    await page.route('**/auth/v1/signup**', async (route) => {
      metadata = (route.request().postDataJSON() as { data: Record<string, unknown> }).data;
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: 403, message: 'QC_SIGNUP_INVITATION_REQUIRED' }),
      });
    });
    await page.goto(`/invite/${token}`);
    await page.getByRole('link', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('QuéComo está en beta privada')).toBeHidden();
    await page.getByLabel('¿Cómo te llamamos?').fill('Invitada');
    await page.getByLabel('Correo electrónico').fill('invitada@example.org');
    await page.getByLabel('Contraseña').fill('quecomo-e2e-Passw0rd');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('solo pueden crear cuenta las personas invitadas')).toBeVisible();
    expect(metadata).toMatchObject({ display_name: 'Invitada', invitation_token: token });
  });

  test('an invalid email link explains what to do', async ({ page }) => {
    await page.goto('/auth/callback?token_hash=abc&type=desconocido');
    await expect(page.getByText('No hemos podido confirmar el enlace')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
  });

  test('auth screens fit small screens without horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of ['/login', '/signup', '/forgot-password']) {
      await page.goto(path);
      await expectNoHorizontalOverflow(page);
    }
  });

  test('web app manifest and icons are served', async ({ request }) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBeTruthy();
    const json = (await manifest.json()) as { display: string; icons: { src: string }[] };
    expect(json.display).toBe('standalone');
    for (const icon of json.icons) expect((await request.get(icon.src)).ok()).toBeTruthy();
  });
});
