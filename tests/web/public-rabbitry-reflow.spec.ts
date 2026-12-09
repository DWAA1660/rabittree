import { expect, test, type Locator } from '@playwright/test';

const email = 'reservationandpedigreeinquiries@northwestheritagerabbitry.example';
const sizes = [[320, 250], [320, 568], [390, 250], [390, 844], [568, 320], [768, 450], [1024, 768], [1440, 900]];
const rabbitry = {
  userId: 'fixture-breeder', name: 'Northwest Heritage Rabbitry', slug: 'rabbitry-reflow',
  ownerName: 'Fixture owner', location: 'Fixture Town', email, weightUnit: 'lb',
  currency: 'USD', followersCount: 2, breeds: [], rabbitreeNumber: 'RT-2026-1234',
  website: 'https://example.test',
};

async function fits(action: Locator, width: number, label: string) {
  const bounds = await action.evaluate(element => {
    const link = element.getBoundingClientRect();
    const container = (element.closest('nav') ?? element.closest('.rounded-3xl'))!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    return {
      left: Math.max(0, container.left), right: Math.min(container.right, document.documentElement.clientWidth),
      top: element.closest('nav') ? container.top : null, bottom: element.closest('nav') ? container.bottom : null,
      fragments: [link, ...Array.from(range.getClientRects())].map(r => ({
        left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      })),
    };
  });
  expect(bounds.fragments.length).toBeGreaterThan(1);
  for (const rect of bounds.fragments) {
    expect(rect.left, label).toBeGreaterThanOrEqual(bounds.left - 1);
    expect(rect.right, label).toBeLessThanOrEqual(Math.min(bounds.right, width) + 1);
    if (bounds.top !== null && bounds.bottom !== null) {
      expect(rect.top, label).toBeGreaterThanOrEqual(bounds.top - 1);
      expect(rect.bottom, label).toBeLessThanOrEqual(bounds.bottom + 1);
    }
  }
}

test('public rabbitry contact and action rows reflow at narrow widths and enlarged text', async ({ page }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Explicit width matrix plus mobile touch smoke.');
  await page.route('**/api/v1/public/rabbitry/rabbitry-reflow', route => route.fulfill({
    json: { rabbitry, availableRabbits: [], posts: [] },
  }));
  await page.goto('/r/rabbitry-reflow');
  await expect(page.getByRole('heading', { name: rabbitry.name })).toBeVisible();
  const contact = page.getByRole('link', { name: email, exact: true });
  const signUp = page.getByRole('link', { name: 'Sign Up Free' });
  const qr = page.getByRole('button', { name: 'QR Code', exact: true });
  const message = page.getByRole('button', { name: 'Message Rabbitry', exact: true });
  await expect(contact).toHaveAttribute('href', `mailto:${email}`);
  await expect(signUp).toHaveAttribute('href', '/auth');

  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = `${value}%`; }, scale);
    for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w <= 390)) {
      await page.setViewportSize({ width, height });
      for (const [name, action] of [['email', contact], ['sign up', signUp], ['QR', qr], ['message', message]] as const) {
        await fits(action, width, `${name} at ${width}×${height} and ${scale}% text`);
      }
    }
  }

  await page.setViewportSize(info.project.name === 'desktop' ? { width: 768, height: 450 } : { width: 390, height: 844 });
  if (info.project.name === 'desktop') {
    await page.getByRole('link', { name: 'Marketplace' }).focus();
    await page.keyboard.press('Tab');
    await expect(signUp).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(qr).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(message).toBeFocused();
  } else {
    // Ensure the sticky header does not obscure contact controls when vertical space is tight.
    await page.setViewportSize({ width: 320, height: 250 });
    await contact.evaluate(element => {
      element.addEventListener('click', event => {
        event.preventDefault();
        element.setAttribute('data-audit-tapped', 'true');
      }, { once: true });
      element.scrollIntoView({ block: 'center' });
    });
    await contact.tap();
    await expect(contact).toHaveAttribute('data-audit-tapped', 'true');
    await page.setViewportSize({ width: 390, height: 844 });
    await message.evaluate(element => element.scrollIntoView({ block: 'center' }));
    await message.tap();
    const dialog = page.getByRole('dialog', { name: `Message ${rabbitry.name}` });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});
