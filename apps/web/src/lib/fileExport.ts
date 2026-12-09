import { Capacitor } from '@capacitor/core';

export type FileExportResult = 'download-started' | 'shared' | 'canceled';
export const nativeExport = () => Capacitor.isNativePlatform();

const EXPORT_CACHE = 'rabbittree-exports';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Encode in small, independent chunks so a portable backup doesn't cross the bridge in one giant base64 string.
const WRITE_PART_BYTES = 768 * 1024;

export async function exportFile(blob: Blob, filename: string): Promise<FileExportResult> {
  if (!blob.size) throw new Error('The export is empty. Refresh the page and try again.');
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}\.(json|csv|pdf|ics)$/i.test(filename)) {
    throw new Error('The export filename is invalid. Refresh the app and try again.');
  }

  if (!nativeExport()) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      // Mobile browsers can resolve the anchor navigation asynchronously.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
    return 'download-started';
  }

  if (!Capacitor.isPluginAvailable('Filesystem') || !Capacitor.isPluginAvailable('Share')) {
    throw new Error('This app version cannot export files. Update RabbitTree or sign in on the website to download the file.');
  }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'), import('@capacitor/share'),
  ]);
  if (!(await Share.canShare()).value) {
    throw new Error('No file-sharing option is available on this device. Use the RabbitTree website to download the file.');
  }

  // The Android Share plugin grants temporary read access to files under Cache, not arbitrary paths.
  const folder = `${EXPORT_CACHE}/${Date.now()}-${crypto.randomUUID()}`;
  const path = `${folder}/${filename}`;
  const discard = (stagedFolder: string) => Filesystem.rmdir({ path: stagedFolder, directory: Directory.Cache, recursive: true }).catch(() => {});
  const stagingEntries = await Filesystem.readdir({ path: EXPORT_CACHE, directory: Directory.Cache }).catch(() => null);
  if (stagingEntries) {
    const cutoff = Date.now() - MAX_AGE_MS;
    await Promise.all(stagingEntries.files.filter(({ name, type }) => (
      type === 'directory' && /^\d{13}-[0-9a-f-]{36}$/.test(name) && Number(name.slice(0, 13)) < cutoff
    )).map(({ name }) => discard(`${EXPORT_CACHE}/${name}`)));
  }

  let uri: string;
  try {
    for (let offset = 0; offset < blob.size; offset += WRITE_PART_BYTES) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + WRITE_PART_BYTES).arrayBuffer());
      let binary = '';
      for (let index = 0; index < bytes.length; index += 8192) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
      }
      const data = btoa(binary);
      if (offset === 0) await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true });
      else await Filesystem.appendFile({ path, data, directory: Directory.Cache });
    }
    uri = (await Filesystem.getUri({ path, directory: Directory.Cache })).uri;
  } catch {
    await discard(folder);
    throw new Error('RabbitTree could not prepare the file. Free device storage and try again, or download it on the website.');
  }

  try {
    await Share.share({ files: [uri], title: filename, dialogTitle: 'Save or share RabbitTree export' });
    // Receiving apps can read after the chooser returns; never delete a successful share immediately.
    return 'shared';
  } catch (error) {
    await discard(folder);
    if (error instanceof Error && (error.name === 'AbortError' || /^(share canceled|share cancelled)$/i.test(error.message))) {
      return 'canceled';
    }
    throw new Error('The share sheet could not open. Try again, or download the file on the RabbitTree website.');
  }
}
