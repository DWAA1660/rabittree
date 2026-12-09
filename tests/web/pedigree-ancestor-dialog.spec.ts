import { expect, test } from '@playwright/test';

test('adding a pedigree ancestor keeps keyboard focus and narrow-screen actions inside the dialog', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Exercise the six widths in desktop and touch profiles.');
  const account = await request.post('/api/v1/auth/register', {
    data: {
      email: `ancestor-dialog-${info.project.name}-${info.retry}@example.test`,
      password: 'fixture-only-password', ownerName: 'Fixture Breeder', rabbitryName: 'Fixture Ancestor Dialog', seedDemo: false,
    },
  });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const rabbit = await request.post('/api/v1/rabbits', {
    headers: { Authorization: 'Bearer ' + token },
    data: { name: 'Fixture Rabbit', tattoo: 'FIX1' },
  });
  expect(rabbit.status()).toBe(201);
  const { id } = await rabbit.json();
  await page.addInitScript((fixture) => localStorage.setItem('rabbittree_token', fixture), token);
  await page.goto('/rabbits/' + id);
  await page.getByRole('button', { name: 'Pedigree (4–8 Gen)' }).click();

  const opener = page.getByRole('button', { name: 'Add', exact: true }).first();
  const title = page.getByRole('heading', { name: 'Add Pedigree Sire (Buck)' });
  const dialog = page.getByRole('dialog', { name: 'Add Pedigree Sire (Buck)' });
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  const save = dialog.getByRole('button', { name: 'Save Ancestor' });
  let saves = 0;
  page.on('request', (event) => {
    if (event.method() === 'POST' && new URL(event.url()).pathname.endsWith('/parent')) saves++;
  });

  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    for (const percent of [100, 200]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((scale) => { document.documentElement.style.fontSize = scale + '%'; }, percent);
      await opener.focus();
      await page.keyboard.press('Enter');
      await expect(title).toBeFocused();
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(save).toBeFocused();
      const geometry = await dialog.evaluate((element) => {
        const panel = element.getBoundingClientRect();
        const buttons = [...element.querySelectorAll('button')].map((button) => {
          const box = button.getBoundingClientRect();
          return { label: button.textContent?.trim(), left: box.left, right: box.right };
        });
        return { panel: [panel.left, panel.right, panel.top, panel.bottom], buttons };
      });
      const [left, right, top, bottom] = geometry.panel;
      expect(left >= 0 && right <= width && top >= 0 && bottom <= height, JSON.stringify(geometry)).toBeTruthy();
      expect(geometry.buttons.every((button) => button.left >= left && button.right <= right), JSON.stringify(geometry)).toBeTruthy();
      await save.click({ trial: true });
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    }
  }

  await opener.click();
  const name = dialog.getByPlaceholder('Name *');
  await save.click();
  expect(await name.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true);
  expect(saves).toBe(0);
  await cancel.click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
