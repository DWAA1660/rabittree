import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportFile } from './fileExport';

const stubs = vi.hoisted(() => ({
  native: vi.fn(),
  available: vi.fn(),
  canShare: vi.fn(),
  share: vi.fn(),
  writeFile: vi.fn(),
  appendFile: vi.fn(),
  getUri: vi.fn(),
  rmdir: vi.fn(),
  readdir: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: stubs.native, isPluginAvailable: stubs.available },
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: stubs.writeFile, appendFile: stubs.appendFile,
    getUri: stubs.getUri, rmdir: stubs.rmdir, readdir: stubs.readdir },
}));
vi.mock('@capacitor/share', () => ({ Share: { canShare: stubs.canShare, share: stubs.share } }));

describe('native file export', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    stubs.native.mockReturnValue(true);
    stubs.available.mockReturnValue(true);
    stubs.canShare.mockResolvedValue({ value: true });
    stubs.share.mockResolvedValue({ activityType: 'fixture' });
    stubs.writeFile.mockResolvedValue({});
    stubs.appendFile.mockResolvedValue(undefined);
    stubs.getUri.mockResolvedValue({ uri: 'file:///private-cache/export.json' });
    stubs.rmdir.mockResolvedValue(undefined);
    stubs.readdir.mockRejectedValue(new Error('No cache directory yet'));
  });

  it('stages the full attachment in bounded private chunks and hands it off only as a file', async () => {
    const bytes = Buffer.alloc(850_000, 0x75);
    expect(await exportFile(new Blob([bytes]), 'backup.json')).toBe('shared');
    const [first] = stubs.writeFile.mock.calls[0];
    const [second] = stubs.appendFile.mock.calls[0];
    expect(first.directory).toBe('CACHE');
    expect(first.path).toMatch(/^rabbittree-exports\/[0-9a-f-]+\/backup\.json$/);
    expect(second.path).toBe(first.path);
    expect(Buffer.concat([Buffer.from(first.data, 'base64'), Buffer.from(second.data, 'base64')])).toEqual(bytes);
    expect(stubs.share).toHaveBeenCalledWith({
      files: ['file:///private-cache/export.json'], title: 'backup.json', dialogTitle: 'Save or share RabbitTree export',
    });
    expect(stubs.rmdir).not.toHaveBeenCalled();
  });

  it('reports dismissal and removes the private staging file', async () => {
    stubs.share.mockRejectedValue(new Error('Share canceled'));
    expect(await exportFile(new Blob(['a,b']), 'records.csv')).toBe('canceled');
    expect(stubs.rmdir).toHaveBeenCalledWith(expect.objectContaining({ directory: 'CACHE', recursive: true }));
  });

  it('explains what to do when native file support or storage is unavailable', async () => {
    stubs.available.mockReturnValueOnce(false);
    await expect(exportFile(new Blob(['a,b']), 'records.csv')).rejects.toThrow('Update RabbitTree');
    stubs.writeFile.mockRejectedValueOnce(new Error('storage fixture'));
    await expect(exportFile(new Blob(['a,b']), 'records.csv')).rejects.toThrow('Free device storage');
    expect(stubs.share).not.toHaveBeenCalled();
  });
});
