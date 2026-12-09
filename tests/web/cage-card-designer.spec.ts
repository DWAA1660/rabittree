import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function cageFixture(page: Page, request: APIRequestContext, key: string, count: number) {
  const runId = randomUUID();
  const email = `cage-designer-${key}-${runId}@example.test`;
  const password = 'fixture-only-password';
  const register = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Card Fixture', rabbitryName: `Card Fixture ${runId}`, seedDemo: false,
  } });
  expect(register.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await register.json()).token };
  const ids = [];
  for (let j = 0; j < count; j++) {
    const added = await request.post('/api/v1/rabbits', { headers, data: {
      name: `Card Fixture ${j + 1}`, sex: 'buck', tattoo: `CAGE-${j + 1}`, cage: `ROW-${j + 1}`,
      breed: 'Long textured heritage rabbit breed', variety: 'Silver tipped blue variety', genotype: 'AaBbCcDdEe',
    } });
    expect(added.status()).toBe(201);
    const data = await added.json();
    ids.push(data.rabbit?.id ?? data.id);
  }
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  return ids;
}

test('named preset restores style and fields without changing a new animal selection', async ({ page, request }, info) => {
  const [first, second] = await cageFixture(page, request, `preset-${info.project.name}`, 2);
  await page.goto(`/cage-cards?animal=${first}`);
  const selectedOne = page.getByRole('button', { name: 'Card Fixture 1 (ROW-1)', exact: true });
  const selectedTwo = page.getByRole('button', { name: 'Card Fixture 2 (ROW-2)', exact: true });
  await expect(selectedOne).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Label style').selectOption('ink-saver');
  await page.getByLabel('Include Sire & Dam').uncheck();
  await page.getByLabel('Include Genotype').uncheck();
  await page.getByLabel('Preset name').fill('Show pen');
  await page.getByRole('button', { name: 'Save preset' }).click();
  await expect(page.getByText('Cage-card preset saved.')).toBeVisible();

  await page.goto(`/cage-cards?animal=${second}`);
  await expect(selectedTwo).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Saved presets').selectOption('Show pen');
  await page.getByRole('button', { name: 'Apply preset' }).click();
  await expect(page.getByLabel('Include Sire & Dam')).not.toBeChecked();
  await expect(page.getByLabel('Include Genotype')).not.toBeChecked();
  await expect(page.locator('.cage-card-paper')).toHaveAttribute('data-card-style', 'ink-saver');
  await expect(selectedTwo).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedOne).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-print-sheet]')).toHaveCount(1);
});

test('Letter and A4 preview two sheets and print with matching media without horizontal clipping', async ({ page, request }, info) => {
  await cageFixture(page, request, `paper-${info.project.name}`, 5);
  await page.addInitScript(() => {
    const output = Object.assign(window, { printedCageCards: [] as { paper: string | undefined; count: number }[] });
    window.print = () => output.printedCageCards.push({
      paper: document.querySelector<HTMLElement>('.cage-card-paper')?.dataset.paper,
      count: document.querySelectorAll('[data-print-sheet] img[src^="data:image/png"]').length,
    });
  });
  await page.goto('/cage-cards');
  const sheets = page.locator('[data-print-sheet]');
  await expect(sheets).toHaveCount(2);
  const preview = page.getByRole('region', { name: 'Print preview' });
  const paper = preview.getByLabel('Paper size');
  for (const [value, dimensions, width, height] of [
    ['letter', '8.5 × 11 in', 612, 792],
    ['a4', '210 × 297 mm', 595.28, 841.89],
  ] as const) {
    await paper.selectOption(value);
    await expect(preview.getByText(dimensions, { exact: false })).toBeVisible();
    await expect(preview.getByText('Sheet 1 of 2')).toBeVisible();
    await expect(sheets.nth(0).locator('.cage-card-banner')).toHaveCount(4);
    await preview.getByRole('button', { name: 'Next sheet' }).click();
    await expect(preview.getByText('Sheet 2 of 2')).toBeVisible();
    await expect(sheets.nth(1).locator('.cage-card-banner')).toHaveCount(1);
    await expect(sheets.nth(0)).toBeHidden();
    await expect(sheets.nth(1)).toBeVisible();
    await page.getByRole('button', { name: 'Print 5 Cage Cards', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as {
      printedCageCards: { paper: string; count: number }[];
    }).printedCageCards.at(-1))).toEqual({ paper: value, count: 5 });
    await page.emulateMedia({ media: 'print' });
    await expect(sheets.nth(0)).toBeVisible();
    const allFit = await sheets.evaluateAll(nodes => nodes.every(sheet =>
      [...sheet.querySelectorAll('.cage-card-banner, .cage-card-content')].every(element =>
        element.scrollWidth <= element.clientWidth + 1)));
    expect(allFit).toBe(true);
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(boxes.length).toBeGreaterThanOrEqual(1);
    for (const [, printedWidth, printedHeight] of boxes) {
      expect(Math.abs(Number(printedWidth) - width)).toBeLessThan(1);
      expect(Math.abs(Number(printedHeight) - height)).toBeLessThan(1);
    }
    await page.emulateMedia({ media: 'screen' });
  }
});
