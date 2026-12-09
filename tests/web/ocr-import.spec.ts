import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

async function openImporter(page: Page, request: APIRequestContext, tag: string) {
  const email = `ocr-${tag}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'OCR Test', rabbitryName: `OCR ${tag}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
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
  const parsed: Array<{ rawText: string; imageSize: { width: number; height: number } }> = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/pedigrees/ocr-parse')) parsed.push(req.postDataJSON());
  });
  await page.locator(pickerInput).setInputFiles({
    name: 'pedigree.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="250"><rect width="300" height="250" fill="white"/></svg>'),
  });
  const fixtureState = () => page.evaluate(() => {
    const fixture = (window as unknown as { ocrFixture: { started: number; terminated: number } }).ocrFixture;
    return { started: fixture.started, terminated: fixture.terminated };
  });
  await expect(page.getByRole('img', { name: 'Source pedigree image' })).toBeVisible();
  expect(await fixtureState()).toEqual({ started: 0, terminated: 0 });
  await page.getByRole('button', { name: 'Rotate preview right' }).click();
  const top = page.getByRole('spinbutton', { name: 'Crop top (%)' });
  await top.fill('40');
  await page.getByRole('combobox', { name: 'OCR Scan Filter:' }).selectOption('bw');
  await page.getByRole('button', { name: 'Scan source image' }).click();
  await expect.poll(fixtureState).toEqual({ started: 1, terminated: 0 });
  await page.getByRole('button', { name: 'Cancel scan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Scan canceled.' })).toBeVisible();
  await expect.poll(fixtureState).toEqual({ started: 1, terminated: 1 });
  await expect(page.getByRole('img', { name: 'Source pedigree image' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { ocrFixture: { deliverLate: () => void } }).ocrFixture.deliverLate());
  await page.getByRole('combobox', { name: 'OCR Scan Filter:' }).selectOption('original');
  await page.getByRole('button', { name: 'Scan source image' }).click();
  await expect(page.getByRole('heading', { name: /Live Preview Before Importing/ })).toBeVisible();
  await expect.poll(fixtureState).toEqual({ started: 2, terminated: 2 });
  expect(parsed).toHaveLength(1);
  expect(parsed[0].rawText).toContain('Retried Rabbit');
  expect(parsed[0].rawText).not.toContain('Stale Worker');
  expect(parsed[0].imageSize.width / parsed[0].imageSize.height).toBeCloseTo(250 / 180, 1);
  const reset = page.getByRole('button', { name: 'Reset crop' });
  await reset.focus();
  await page.keyboard.press('Enter');
  await expect(top).toHaveValue('0');
  await page.getByRole('button', { name: 'Scan source image' }).click();
  await expect.poll(() => parsed.length).toBe(2);
  expect(parsed[1].imageSize.width / parsed[1].imageSize.height).toBeCloseTo(250 / 300, 1);
});

test('recovers edited PDF drafts across interruption, isolates workspaces, and explicitly discards', async ({ page, request }, info) => {
  async function account(suffix: string) {
    const registration = await request.post('/api/v1/auth/register', { data: {
      email: `ocr-recovery-${info.project.name}-${suffix}@example.test`,
      password: 'fixture-only-password',
      ownerName: 'OCR Recovery Fixture',
      rabbitryName: `OCR Recovery ${suffix}`,
      seedDemo: false,
    } });
    expect(registration.status()).toBe(201);
    return (await registration.json()).token as string;
  }

  async function switchAccount(token: string) {
    await page.goto('/auth?mode=login');
    await page.evaluate((value) => localStorage.setItem('rabbittree_token', value), token);
    await page.goto('/ocr-import');
    await expect(page.getByRole('heading', { name: /Upload Any Pedigree/ })).toBeVisible();
  }

  const workspaceA = await account('a');
  const workspaceB = await account('b');
  await switchAccount(workspaceA);
  await page.locator(pickerInput).setInputFiles({
    name: 'recovery-fixture.pdf', mimeType: 'application/pdf',
    buffer: fixturePdf([
      'Name: Ignored Cover Rabbit\nBreed: Holland Lop\nEar Tattoo: COVER-1',
      'Name: Original PDF Rabbit\nBreed: Holland Lop\nEar Tattoo: RECOVERY-2',
    ]),
  });
  await page.getByRole('combobox', { name: 'PDF page' }).selectOption('2');
  await page.getByRole('button', { name: 'Scan selected page' }).click();
  const recovery = page.getByRole('region', { name: 'Pedigree draft recovery' });
  const name = page.getByRole('textbox', { name: /Rabbit Name/ });
  await expect(name).toBeVisible();
  await name.fill('Edited before interruption');
  await expect(recovery.getByRole('status')).toContainText('Draft saved on this device');

  // The camera/library dialog can close without returning a file.
  await page.locator(pickerInput).setInputFiles([]);
  await expect(name).toHaveValue('Edited before interruption');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.reload();
  await expect(recovery.getByRole('status')).toContainText('Draft restored.');
  await expect(name).toHaveValue('Edited before interruption');
  await expect(page.getByRole('combobox', { name: 'PDF page' })).toHaveValue('2');
  await expect(page.getByRole('img', { name: 'Preview of PDF page 2' })).toBeVisible();

  await switchAccount(workspaceB);
  await expect(recovery).toHaveCount(0);
  await expect(name).toHaveCount(0);
  await switchAccount(workspaceA);
  await expect(name).toHaveValue('Edited before interruption');
  await recovery.getByRole('button', { name: 'Discard saved draft' }).click();
  await recovery.getByRole('button', { name: 'Keep editing' }).click();
  await expect(name).toHaveValue('Edited before interruption');
  await recovery.getByRole('button', { name: 'Discard saved draft' }).click();
  await recovery.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await expect(recovery).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Upload Any Pedigree/ })).toBeVisible();
  await expect(recovery).toHaveCount(0);
  await expect(name).toHaveCount(0);
});

test('routes OCR flags to the exact fields, and imports after only flagged fields are reviewed', async ({ page, request }, info) => {
  await page.addInitScript(() => {
    type Job = { action: string; workerId: string; jobId: string };
    class ReviewWorker {
      onmessage: ((event: { data: Job & { status: string; data: unknown } }) => void) | null = null;
      postMessage(job: Job) {
        const bbox = { x0: 5, y0: 5, x1: 45, y1: 22 };
        const recognized = {
          text: 'Name: Review Fixture\nSire: Dusty Buck\nTattoo: S?44\nDOB: 2025-02-30',
          blocks: [{ paragraphs: [{ lines: [{ text: 'Dusty Buck', bbox, words: [
            { text: 'Dusty', bbox, confidence: 34 }, { text: 'Buck', bbox, confidence: 98 },
          ] }] }] }],
        };
        queueMicrotask(() => this.onmessage?.({ data: {
          ...job, status: 'resolve', data: job.action === 'recognize' ? recognized : {},
        } }));
      }
      terminate() {}
    }
    Object.defineProperty(window, 'Worker', { value: ReviewWorker });
  });
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `ocr-review-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Review Tester', rabbitryName: 'OCR Review', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  await page.addInitScript((token) => localStorage.setItem('rabbittree_token', token), (await registration.json()).token);
  const empty = {
    prefix: '', breederName: '', registrationNumber: '', gcNumber: '', variety: '', genotype: '', weightGrams: null,
    cage: '', notes: '', sire: null, dam: null, breed: 'Holland Lop',
  };
  await page.route('**/api/v1/pedigrees/ocr-parse', (route) => route.fulfill({ json: {
    pedigree: { ...empty, name: 'Review Fixture', sex: 'unknown', tattoo: 'GOOD1', dob: '2023-07-05',
      sire: { ...empty, name: 'Dusty Buck', sex: 'buck', tattoo: 'S', dob: '2025-02-30' } },
    detectedMode: 'labeled_pedigree', ancestorsFound: 1, warnings: [], engine: 'local-ocr',
  } }));
  await page.goto('/ocr-import');
  await expect(page.getByRole('heading', { name: /Upload Any Pedigree/ })).toBeVisible();
  await page.locator(pickerInput).setInputFiles({
    name: 'review-fixture.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="250"><rect width="300" height="250" fill="white"/></svg>'),
  });
  await page.getByRole('button', { name: 'Scan source image' }).click();
  const review = page.getByRole('region', { name: 'Pedigree fields to review' });
  await expect(review.getByRole('button')).toHaveCount(3);
  await expect(review.getByRole('button', { name: /Subject/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'All Slots' }).click();
  await expect(page.getByRole('button', { name: /Sire.*Needs review/ })).toBeVisible();
  await page.getByRole('button', { name: 'Import 2 Rabbits Into Barn' }).click();
  await expect(page.getByText('Review the highlighted fields before importing.')).toBeVisible();

  await review.getByRole('button', { name: /Sire.*Rabbit name/ }).click();
  await expect(page.getByRole('textbox', { name: 'Rabbit Name' })).toBeFocused();
  await expect(page.getByText(/read with low confidence/)).toBeVisible();
  await page.getByRole('button', { name: 'Mark rabbit name reviewed' }).click();
  await expect(review.getByRole('button')).toHaveCount(2);
  await review.getByRole('button', { name: /Sire.*Ear tattoo/ }).click();
  await expect(page.getByRole('textbox', { name: 'Ear Tattoo / ID' })).toBeFocused();
  await page.getByRole('textbox', { name: 'Ear Tattoo / ID' }).fill('S-44');
  await expect(review.getByRole('button')).toHaveCount(1);
  await review.getByRole('button', { name: /Sire.*Date of birth/ }).click();
  await expect(page.getByLabel('DOB', { exact: true })).toBeFocused();
  await expect(page.getByLabel('DOB', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('DOB', { exact: true }).fill('2025-02-28');
  await expect(review).toHaveCount(0);
  await page.getByRole('button', { name: 'Import 2 Rabbits Into Barn' }).click();
  await expect(page).toHaveURL(/\/rabbits\/[a-zA-Z0-9_-]+$/);
});
