import { expect, test } from '@playwright/test';

test('Tasks view choices stay visible and keyboard-operable at enlarged text sizes', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test sets six explicit viewport sizes.');
  const registration = await request.post('/api/v1/auth/register', {
    data: {
      email: 'task-view-switcher@example.test', password: 'fixture-only-password',
      ownerName: 'Fixture Owner', rabbitryName: 'Fixture Barn', seedDemo: false,
    },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/tasks');

  const pending = page.getByRole('button', { name: /^Pending(?: \(\d+\))?$/ });
  const completed = page.getByRole('button', { name: /^Completed(?: \(\d+\))?$/ });
  const chains = page.getByRole('button', { name: /^Breed Chain Templates(?: \(\d+\))?$/ });
  await expect(chains).toBeVisible();
  const sizes = [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const textSize of ['100%', '200%']) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, textSize);
      const within = await chains.evaluate(button => {
        const row = button.parentElement!;
        const rowRect = row.getBoundingClientRect();
        return Array.from(row.querySelectorAll('button')).every(choice => {
          const choiceRect = choice.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(choice);
          const label = range.getBoundingClientRect();
          return choiceRect.left >= rowRect.left - 1 && choiceRect.right <= rowRect.right + 1 &&
            label.left >= choiceRect.left - 1 && label.right <= choiceRect.right + 1 &&
            choiceRect.left >= -1 && choiceRect.right <= innerWidth + 1;
        });
      });
      expect(within, `${width}px at ${textSize} text`).toBeTruthy();
      for (const view of [pending, completed, chains]) {
        await expect(view).toBeVisible();
      }
    }
  }

  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const textSize of ['100%', '200%']) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, textSize);
      await pending.focus();
      await expect(pending).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(pending).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Tab');
      await expect(completed).toBeFocused();
      await page.keyboard.press('Space');
      await expect(completed).toHaveAttribute('aria-pressed', 'true');
      await expect(pending).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Tab');
      await expect(chains).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(chains).toHaveAttribute('aria-pressed', 'true');
      await expect(completed).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByRole('button', { name: 'New Breed Chain', exact: true })).toBeVisible();
    }
  }
});
