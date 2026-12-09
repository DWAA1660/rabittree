import { expect, test } from '@playwright/test';

const viewports = [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]] as const;
const longPlacement = 'BOSV (Best Opposite Variety)';

test('show result controls reflow and keep the full selected placement readable', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Runs the complete viewport matrix in one test.');
  test.setTimeout(60_000);
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `show-controls-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Fixture Owner', rabbitryName: `Show Result Controls ${info.retry}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: {
    name: 'Hazel', tattoo: 'HZ1', sex: 'buck', breed: 'Holland Lop', status: 'active', species: 'rabbit',
  } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Results & Legs/ }).click();

  const form = page.getByRole('form', { name: 'Show result' });
  const placement = form.getByRole('combobox').filter({ has: page.getByRole('option', { name: longPlacement, exact: true }) });
  const judge = form.getByPlaceholder('Judge Name');
  await placement.selectOption(longPlacement);

  for (const [width, height] of viewports) {
    for (const size of ['100%', '200%']) {
      const at = `${width}×${height} at ${size} text`;
      await page.setViewportSize({ width, height });
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
      const metrics = await placement.evaluate(node => {
        const select = node as HTMLSelectElement;
        const style = getComputedStyle(select);
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const fullWidth = canvas.measureText(select.selectedOptions[0].text).width;
        const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 16;
        const fallback = select.parentElement!.querySelector<HTMLElement>('[data-selected-placement]');
        let fallbackFits = false;
        if (fallback && fallback.getBoundingClientRect().height) {
          const range = document.createRange();
          range.selectNodeContents(fallback);
          const bounds = fallback.getBoundingClientRect();
          fallbackFits = fallback.textContent === select.value && [...range.getClientRects()].every(line =>
            line.left >= bounds.left - 1 && line.right <= Math.min(bounds.right, document.documentElement.clientWidth) + 1);
        }
        return { available, fullWidth, fallbackFits };
      });
      expect(metrics.available >= metrics.fullWidth || metrics.fallbackFits, `${at} placement: ${JSON.stringify(metrics)}`).toBe(true);

      for (const name of ['Judge Name', 'Rabbits in Class', 'Exhibitors']) {
        const control = name === 'Judge Name' ? judge : form.getByRole('spinbutton', { name, exact: true });
        const available = await control.evaluate(node => {
          const style = getComputedStyle(node);
          const bounds = node.getBoundingClientRect();
          const formBounds = node.closest('form')!.getBoundingClientRect();
          return {
            inside: bounds.left >= formBounds.left && bounds.right <= Math.min(formBounds.right, document.documentElement.clientWidth),
            textWidth: node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
            fontSize: parseFloat(style.fontSize),
          };
        });
        expect(available.inside, `${at} ${name}`).toBe(true);
        expect(available.textWidth / available.fontSize, `${at} ${name} text space`).toBeGreaterThan(name === 'Judge Name' ? 5 : 2);
      }
    }
  }

  await page.setViewportSize({ width: 320, height: 640 });
  await form.getByRole('combobox', { name: 'Rabbit class' }).focus();
  await page.keyboard.press('Tab');
  await expect(form.getByRole('combobox', { name: 'Placement' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(placement).toHaveValue('DQ');
  await placement.selectOption(longPlacement);
  await form.getByRole('combobox', { name: 'Rabbit or guinea pig' }).selectOption(rabbitId);
  await form.getByRole('textbox', { name: 'Show name' }).fill('Fixture show');
  await form.getByLabel('Show date').fill('2030-06-01');
  await judge.fill('Fixture Judge');
  await form.getByRole('spinbutton', { name: 'Rabbits in Class' }).fill('6');
  await form.getByRole('spinbutton', { name: 'Exhibitors' }).fill('4');
  await form.getByRole('button', { name: 'Save Show Entry' }).click();
  await expect(form.getByRole('status')).toHaveText('Show result saved.');
  const saved = await request.get('/api/v1/shows', { headers });
  expect(saved.ok()).toBeTruthy();
  expect((await saved.json()).records).toMatchObject([{ rabbitId, placement: longPlacement, judge: 'Fixture Judge', rabbitsInClass: 6, exhibitorsInClass: 4 }]);
});
