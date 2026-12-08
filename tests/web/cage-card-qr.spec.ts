import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import QRCode from 'qrcode';

async function openScanner(page: Page, request: APIRequestContext, tag: string) {
  const email = `cage-qr-${tag}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Fixture Breeder', rabbitryName: 'Scanner Test', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const animal = await request.post('/api/v1/rabbits', {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: 'Fixture Rabbit', tattoo: 'QR-FIXTURE-1' },
  });
  expect(animal.status()).toBe(201);
  const { id } = await animal.json();

  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/cage-cards');
  await expect(page.getByRole('heading', { name: 'Cage Cards & QR' })).toBeVisible();
  return id;
}

test('a camera denial explains regranting, distinguishes no hardware and starts a fresh stream after retry', async ({ page, request }, info) => {
  await page.addInitScript(() => {
    const fixture = { failure: 'NotAllowedError', stream: null as MediaStream | null, attempts: 0 };
    Object.assign(window, { cageFixture: fixture });
    Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: class {
      async detect() { return []; }
    } });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      fixture.attempts++;
      if (fixture.failure) throw new DOMException('Synthetic camera outcome', fixture.failure);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      canvas.getContext('2d')?.fillRect(0, 0, 32, 32);
      fixture.stream = canvas.captureStream();
      return fixture.stream;
    } });
  });
  await openScanner(page, request, `retry-${info.project.name}`);
  const start = page.getByRole('button', { name: 'Scan QR with Camera' });
  await expect(start).toHaveAccessibleDescription(/asks for camera access/);
  await start.click();
  await expect(page.getByRole('alert')).toContainText('Camera access was blocked');
  await expect(page.getByRole('alert')).toContainText('browser or app settings');
  await expect(page.getByRole('button', { name: 'Choose QR photo' })).toBeEnabled();

  async function cameraFailure(failure: string) {
    await page.evaluate((value) => {
      (window as unknown as { cageFixture: { failure: string } }).cageFixture.failure = value;
    }, failure);
  }
  await cameraFailure('NotFoundError');
  await start.click();
  await expect(page.getByRole('alert')).toContainText('No available camera');
  await cameraFailure('');
  await start.click();
  const stop = page.getByRole('button', { name: 'Stop Camera' });
  await expect(stop).toBeVisible();
  await expect(page.locator('video')).toBeVisible();
  await stop.click();
  await expect(start).toBeVisible();
  expect(await page.evaluate(() => {
    const { stream, attempts } = (window as unknown as { cageFixture: { stream: MediaStream; attempts: number } }).cageFixture;
    return { attempts, ended: stream.getTracks().every((track) => track.readyState === 'ended') };
  })).toEqual({ attempts: 3, ended: true });
});

test('an unsupported scanner still decodes a selected QR PNG and supports manual tattoo lookup', async ({ page, request }, info) => {
  await page.addInitScript(() => Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: undefined }));
  const id = await openScanner(page, request, `photo-${info.project.name}`);
  await page.getByRole('button', { name: 'Scan QR with Camera' }).click();
  await expect(page.getByRole('alert')).toContainText('Live QR scanning is not supported');

  const code = `${new URL(page.url()).origin}/rabbits/${id}`;
  const qr = await QRCode.toBuffer(code, { width: 280, margin: 4 });
  const requested = page.waitForRequest((req) => new URL(req.url()).pathname === '/api/v1/rabbits/lookup');
  const chooserEvent = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose QR photo' }).click();
  const chooser = await chooserEvent;
  await chooser.setFiles({ name: 'fixture-cage.png', mimeType: 'image/png', buffer: qr });
  const lookup = await requested;
  expect(new URL(lookup.url()).searchParams.get('code')).toBe(code);
  expect(lookup.method()).toBe('GET');
  await expect(page).toHaveURL(new RegExp(`/rabbits/${id}$`));

  await page.goto('/cage-cards');
  await page.getByRole('textbox', { name: 'Ear tattoo or QR link' }).fill('QR-FIXTURE-1');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/rabbits/${id}$`));
});
