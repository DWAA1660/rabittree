import { expect, it } from 'vitest';
import { afterSignInPath, workspaceStartPath } from './workspaceStart';

it('defaults existing accounts to the barn and respects the chosen start page', () => {
  expect(workspaceStartPath()).toBe('/');
  expect(afterSignInPath(null, 'shopping')).toBe('/shopping');
  expect(afterSignInPath(null, 'transport')).toBe('/deliveries?tab=dash');
});

it('retains a direct link without accepting an external address or auth redirect loop', () => {
  const path = '/deliveries?tab=trains&routeId=test#reserved';
  expect(afterSignInPath(path, 'shopping')).toBe(path);
  expect(afterSignInPath('/', 'transport')).toBe('/');
  for (const invalid of ['//example.test', '/\\example.test', '/\t/example.test', 'https://example.test', '/other/../auth', '/Auth/next']) {
    expect(afterSignInPath(invalid, 'shopping')).toBe('/shopping');
  }
});
