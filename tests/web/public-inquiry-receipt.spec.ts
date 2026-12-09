import { expect, test } from '@playwright/test';

test('guest inquiry receipt is local and an uncertain delivery is not silently retried', async ({ page }) => {
  const payload = {
    rabbitry: { userId: 'fixture-owner', name: 'Test Hollow', slug: 'test-hollow', prefix: '', arbaNumber: '', ownerName: 'Fixture',
      email: '', phone: '', location: '', bio: '', currency: 'USD', weightUnit: 'lb_oz' },
    availableRabbits: [{ id: 'fixture-rabbit', name: 'Alder', prefix: '', breed: 'Holland Lop', variety: '', sex: 'buck', species: 'rabbit' }],
    posts: [],
  };
  await page.route('**/api/v1/public/rabbitry/test-hollow', (route) => route.fulfill({ json: payload }));
  let submissions = 0;
  await page.route('**/api/v1/public/rabbitry/test-hollow/inquire', (route) => {
    submissions++;
    expect(route.request().postDataJSON().rabbitId).toBe('fixture-rabbit');
    return submissions === 1
      ? route.fulfill({ status: 201, json: { ok: true, id: 'fixture-receipt' } })
      : route.fulfill({ status: 503, json: { error: 'Fixture interrupted acknowledgement' } });
  });
  await page.goto('/r/test-hollow');
  const open = page.getByRole('button', { name: 'Inquire About Rabbit' });
  await open.click();
  await page.getByLabel('Your name').fill('Fixture visitor');
  await page.getByLabel('Email', { exact: true }).fill('guest@example.test');
  await page.getByLabel('Message', { exact: true }).fill('Is Alder available next Saturday?');
  await page.getByRole('button', { name: 'Send Message' }).click();
  await expect(page.getByText('Inquiry sent', { exact: true })).toBeVisible();
  await expect(page.getByText('Email: guest@example.test', { exact: true })).toBeVisible();
  await expect(page.getByText('Is Alder available next Saturday?', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Email: guest@example.test', { exact: true })).toHaveCount(0);
  await open.click();
  await page.getByLabel('Your name').fill('Fixture visitor');
  await page.getByLabel('Message', { exact: true }).fill('Is Alder available Sunday?');
  await page.getByRole('button', { name: 'Send Message' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Delivery could not be confirmed.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send Message' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await open.click();
  await expect(page.getByRole('button', { name: 'Send Message' })).toBeDisabled();
  expect(submissions).toBe(2);
});
