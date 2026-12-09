import { expect, test } from '@playwright/test';

test('a rejected update activation is retryable without closing the page', async ({ page }) => {
  await page.addInitScript(() => {
    const registration = Object.assign(new EventTarget(), {
      installing: null,
      waiting: {
        postMessage: () => {
          const attempts = Number(document.body.dataset.updateAttempts || 0);
          document.body.dataset.updateAttempts = String(attempts + 1);
          throw new Error('Synthetic missing worker acknowledgement.');
        },
      },
    });
    const workerContainer = Object.assign(new EventTarget(), {
      controller: {},
      register: async () => registration,
    });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: workerContainer });
  });
  await page.goto('/auth?mode=login');
  const notice = page.getByRole('complementary', { name: 'RabbitTree update' });
  const apply = notice.getByRole('button', { name: 'Apply update', exact: true });
  await expect(apply).toBeVisible();
  await page.getByLabel('Email Address').fill('fixture@example.test');
  await apply.click();
  await expect(notice.getByRole('alert')).toContainText('The update did not finish.');
  await expect(page.getByLabel('Email Address')).toHaveValue('fixture@example.test');
  await notice.getByRole('button', { name: 'Try update again' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-update-attempts', '2');
  await expect(page.getByLabel('Email Address')).toHaveValue('fixture@example.test');
});
