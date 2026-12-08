import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function openImporter(page: Page, request: APIRequestContext, tag: string) {
  const email = `ocr-${tag}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'OCR Test', rabbitryName: `OCR ${tag}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/ocr-import');
  await expect(page.getByRole('heading', { name: /Upload Any Pedigree/ })).toBeVisible();
}

function fixturePdf(pedigrees: string[]) {
  const pages = pedigrees.map((_, i) => 4 + i * 2);
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    `<</Type /Pages /Count ${pages.length} /Kids [${pages.map((n) => `${n} 0 R`).join(' ')}]>>`,
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
  ];
  for (const [i, raw] of pedigrees.entries()) {
    const stream = raw.split('\n').map((line, row) => `BT /F1 18 Tf 50 ${650 - row * 30} Td (${line}) Tj ET\n`).join('');
    objects.push(
      `<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <</Font <</F1 3 0 R>>>> /Contents ${pages[i] + 1} 0 R>>`,
      `<</Length ${Buffer.byteLength(stream)}>>\nstream\n${stream}endstream`,
    );
  }
  let document = '%PDF-1.4\n';
  const offsets = objects.map((obj, i) => {
    const offset = Buffer.byteLength(document);
    document += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  document += `trailer\n<</Size ${objects.length + 1} /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(document);
}

const pickerInput = 'input[type=file][accept*="application/pdf"]';

test('previews and parses only the selected page of a real two-page PDF', async ({ page, request }, info) => {
  await openImporter(page, request, `pdf-${info.project.name}`);
  const stream: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/pedigrees/ocr-parse')) stream.push(req.postDataJSON().rawText);
  });
  const pdf = fixturePdf([
    'Name: Cover Animal\nBreed: Holland Lop\nEar Tattoo: COVER-1',
    'Name: Target Animal\nBreed: Holland Lop\nEar Tattoo: TARGET-2',
  ]);
  await page.locator(pickerInput).setInputFiles({ name: 'multi-animal.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(page.getByRole('img', { name: 'Preview of PDF page 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await page.getByRole('combobox', { name: 'PDF page' }).selectOption('2');
  await expect(page.getByRole('img', { name: 'Preview of PDF page 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
  expect(stream).toEqual([]);
  await page.getByRole('button', { name: 'Scan selected page' }).click();
  await expect(page.getByRole('heading', { name: /Live Preview Before Importing/ })).toBeVisible();
  expect(stream).toHaveLength(1);
  expect(stream[0]).toContain('Target Animal');
  expect(stream[0]).not.toContain('Cover Animal');
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByRole('heading', { name: /Live Preview Before Importing/ })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Preview of PDF page 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Scan selected page' }).click();
  await expect(page.getByRole('heading', { name: /Live Preview Before Importing/ })).toBeVisible();
  expect(stream[1]).toContain('Cover Animal');
});

test('cancel terminates the OCR worker, drops a late result and retries the retained source', async ({ page, request }, info) => {
  await page.addInitScript(() => {
    const fixture = Object.assign(window, {
      ocrFixture: { started: 0, terminated: 0, deliverLate: () => {} },
    }).ocrFixture;
    type Job = { action: string; workerId: string; jobId: string };
    class FixtureWorker {
      onmessage: ((event: { data: Job & { status: string; data: unknown } }) => void) | null = null;
      postMessage(job: Job) {
        const send = (data: unknown) => this.onmessage?.({ data: { ...job, status: 'resolve', data } });
        if (job.action === 'recognize') {
          const attempt = ++fixture.started;
          const result = { text: `Name: ${attempt === 1 ? 'Stale Worker' : 'Retried Rabbit'}\nBreed: Holland Lop\nEar Tattoo: OCR-2`, blocks: [] };
          if (attempt === 1) fixture.deliverLate = () => send(result);
          else queueMicrotask(() => send(result));
        } else queueMicrotask(() => send({}));
      }
      terminate() { fixture.terminated++; }
    }
    Object.defineProperty(window, 'Worker', { value: FixtureWorker });
  });
  await openImporter(page, request, `worker-${info.project.name}`);
  const parsed: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/pedigrees/ocr-parse')) parsed.push(req.postDataJSON().rawText);
  });
  await page.locator(pickerInput).setInputFiles({
    name: 'pedigree.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="250"><rect width="300" height="250" fill="white"/></svg>'),
  });
  const fixtureState = () => page.evaluate(() => {
    const fixture = (window as unknown as { ocrFixture: { started: number; terminated: number } }).ocrFixture;
    return { started: fixture.started, terminated: fixture.terminated };
  });
  await expect.poll(fixtureState).toEqual({ started: 1, terminated: 0 });
  await page.getByRole('button', { name: 'Cancel scan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Scan canceled.' })).toBeVisible();
  await expect.poll(fixtureState).toEqual({ started: 1, terminated: 1 });
  await expect(page.getByRole('img', { name: 'Source pedigree image' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { ocrFixture: { deliverLate: () => void } }).ocrFixture.deliverLate());
  await page.getByRole('combobox', { name: 'OCR Scan Filter:' }).selectOption('original');
  await expect(page.getByRole('heading', { name: /Live Preview Before Importing/ })).toBeVisible();
  await expect.poll(fixtureState).toEqual({ started: 2, terminated: 2 });
  expect(parsed).toHaveLength(1);
  expect(parsed[0]).toContain('Retried Rabbit');
  expect(parsed[0]).not.toContain('Stale Worker');
});
