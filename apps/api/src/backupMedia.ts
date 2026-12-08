import fs from 'node:fs';
import path from 'node:path';
import { newId } from './auth.js';

export class InvalidBackup extends Error {}

const FILE_LIMIT = 8 * 1024 * 1024;
const MEDIA_LIMIT = 32 * 1024 * 1024;
export const BACKUP_UPLOAD_LIMIT = 50 * 1024 * 1024;
const MEDIA_COUNT_LIMIT = 1000;
const localUpload = /^\/uploads\/([A-Za-z0-9_-]+\.[A-Za-z0-9]{1,8})$/;

function imageExtension(bytes: Buffer): string | null {
  if (bytes.length < 12) return null;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'gif';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.toString('ascii', 4, 8) === 'ftyp') {
    const brand = bytes.toString('ascii', 8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1'].includes(brand)) return 'heic';
  }
  return null;
}

export function exportBackupMedia(uploadsDir: string, references: unknown[]) {
  const files: { source: string; data: string }[] = [];
  let missing = 0;
  let total = 0;
  for (const source of new Set(references)) {
    if (typeof source !== 'string' || !source.startsWith('/uploads/')) continue;
    const match = localUpload.exec(source);
    if (!match) { missing++; continue; }
    let bytes: Buffer;
    try {
      const fd = fs.openSync(path.join(uploadsDir, match[1]), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      try {
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size > FILE_LIMIT) { missing++; continue; }
        bytes = Buffer.alloc(stat.size);
        if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) { missing++; continue; }
      } finally {
        fs.closeSync(fd);
      }
    } catch (error) {
      if (['ENOENT', 'ELOOP'].includes((error as NodeJS.ErrnoException).code ?? '')) { missing++; continue; }
      throw error;
    }
    if (!imageExtension(bytes)) { missing++; continue; }
    total += bytes.length;
    if (total > MEDIA_LIMIT || files.length >= MEDIA_COUNT_LIMIT) {
      throw new InvalidBackup('Photos exceed the portable backup limit (32 MB or 1,000 photos). Download a records-only backup instead.');
    }
    files.push({ source, data: bytes.toString('base64') });
  }
  return { files, missing };
}

export function prepareBackupMedia(uploadsDir: string, manifest: unknown, references: unknown[]) {
  const used = new Set(references);
  const aliases = new Map<string, { filename: string; bytes: Buffer }>();
  let total = 0;
  let missing = 0;
  if (manifest !== undefined) {
    if (!manifest || typeof manifest !== 'object' || !('files' in manifest) || !Array.isArray(manifest.files) || manifest.files.length > MEDIA_COUNT_LIMIT) {
      throw new InvalidBackup('Invalid backup media manifest');
    }
    for (const entry of manifest.files) {
      if (!entry || typeof entry.source !== 'string' || !localUpload.test(entry.source) || !used.has(entry.source)
        || aliases.has(entry.source) || typeof entry.data !== 'string' || entry.data.length > Math.ceil(FILE_LIMIT / 3) * 4) {
        throw new InvalidBackup('Invalid or unused photo in backup media manifest');
      }
      const bytes = Buffer.from(entry.data, 'base64');
      const extension = imageExtension(bytes);
      total += bytes.length;
      if (!extension || bytes.length > FILE_LIMIT || total > MEDIA_LIMIT || bytes.toString('base64') !== entry.data) {
        throw new InvalidBackup('Invalid image or portable backup media size exceeded');
      }
      aliases.set(entry.source, { filename: `${newId('img')}.${extension}`, bytes });
    }
  }

  function resolve(source: unknown): string | null {
    if (typeof source !== 'string' || !source) return null;
    if (/^https?:\/\//i.test(source)) return source;
    const file = aliases.get(source);
    return file ? `/uploads/${file.filename}` : null;
  }
  for (const source of used) {
    if (typeof source === 'string' && source && !resolve(source)) missing++;
  }

  const written: string[] = [];
  return {
    resolve,
    count: aliases.size,
    missing,
    save(referencesToRestore: unknown[]) {
      const requested = new Set(referencesToRestore);
      for (const [source, { filename, bytes }] of aliases) {
        if (!requested.has(source)) continue;
        const file = path.join(uploadsDir, filename);
        const fd = fs.openSync(file, 'wx');
        written.push(file);
        try { fs.writeFileSync(fd, bytes); } finally { fs.closeSync(fd); }
      }
      return written.length;
    },
    cleanup() {
      for (const file of written) fs.rmSync(file, { force: true });
    },
  };
}
