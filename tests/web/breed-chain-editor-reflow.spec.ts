import { expect, test } from '@playwright/test';

test('Breed Chain editor controls fit and keyboard focus stays in the dialog', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test covers its own viewport and text-size matrix.');
  const signup = await request.post('/api/v1/auth/register', { data: {
    email: 'breed-chain-editor-reflow@example.test', password: 'fixture-only-password',
    ownerName: 'Chain editor fixture', rabbitryName: 'Chain editor fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const template = await request.post('/api/v1/breed-chains', {
    headers: { Authorization: 'Bearer ' + token },
    data: { name: 'Keyboard fixture', description: 'Keep this draft local', steps: [{ title: 'Fixture step', dayOffset: 13, category: 'breeding' }] },
  });
  expect(template.status()).toBe(201);
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  const writes: string[] = [];
  page.on('request', req => {
    if (req.url().includes('/api/v1/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method());
  });
  await page.goto('/tasks');
  await page.getByRole('button', { name: /Breed Chain Templates/ }).click();
  const trigger = page.getByRole('heading', { name: 'Keyboard fixture' }).locator('../../..')
    .getByRole('button', { name: 'Edit chain' });
  const dialog = page.getByRole('dialog', { name: 'Edit Breed Chain' });
  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const textSize of [100, 200]) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size + '%'; }, textSize);
      await trigger.focus();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('textbox', { name: 'Template name' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByPlaceholder('Description')).toBeFocused();
      await expect(dialog.getByRole('heading', { name: 'Edit Breed Chain' })).toBeInViewport();
      const add = dialog.getByRole('button', { name: '+ Add Step' });
      const save = dialog.getByRole('button', { name: 'Save Chain' });
      for (const control of [add, save]) {
        await control.focus();
        await expect(control).toBeInViewport();
        const geometry = await control.evaluate(element => {
          const rect = element.getBoundingClientRect();
          const parent = element.closest('dialog')!;
          const panel = parent.getBoundingClientRect();
          return {fits: parent.scrollWidth <= parent.clientWidth + 1 && rect.left >= panel.left - 1 &&
            rect.right <= panel.right + 1 && rect.top >= panel.top - 1 && rect.bottom <= panel.bottom + 1,
            outer: panel.toJSON(), inner: rect.toJSON(), scroll: [parent.scrollWidth, parent.clientWidth], label: element.textContent};
        });
        expect(geometry.fits, JSON.stringify({width, height, textSize, ...geometry})).toBe(true);
      }
      await add.focus();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('textbox', { name: 'Step 2 title' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  }
  const newButton = page.getByRole('button', { name: 'New Breed Chain' });
  await newButton.focus();
  await page.keyboard.press('Enter');
  const newDialog = page.getByRole('dialog', { name: 'New Breed Chain' });
  await expect(newDialog.getByRole('textbox', { name: 'Template name' })).toBeFocused();
  await newDialog.getByRole('button', { name: 'Close breed chain' }).click();
  await expect(newButton).toBeFocused();
  expect(writes).toEqual([]);
});
