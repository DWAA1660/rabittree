import { beforeEach, describe, expect, it, vi } from 'vitest';
import { printCurrentPage } from './printPage';

const mocks = vi.hoisted(() => ({ native: vi.fn(), available: vi.fn(), print: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: mocks.native, isPluginAvailable: mocks.available },
  registerPlugin: () => ({ printWebView: mocks.print }),
}));

describe('document printing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.native.mockReturnValue(true);
    mocks.available.mockReturnValue(true);
    mocks.print.mockResolvedValue({});
  });

  it('opens the OS print preview without declaring the document printed', async () => {
    await expect(printCurrentPage('Fixture Trip Sheet')).resolves.toBe('native');
    expect(mocks.print).toHaveBeenCalledWith({ name: 'Fixture Trip Sheet' });
  });

  it('reports a canceled iOS preview without retrying or printing', async () => {
    mocks.print.mockResolvedValueOnce({ canceled: true });
    await expect(printCurrentPage('Fixture Cage Cards')).resolves.toBe('canceled');
    expect(mocks.print).toHaveBeenCalledTimes(1);
  });

  it('explains unavailable or failed native printing', async () => {
    mocks.available.mockReturnValueOnce(false);
    await expect(printCurrentPage('Fixture Certificate')).rejects.toThrow('Update RabbitTree');
    mocks.print.mockRejectedValueOnce(new Error('platform fixture'));
    await expect(printCurrentPage('Fixture Certificate')).rejects.toThrow('print from the RabbitTree website');
  });
});
