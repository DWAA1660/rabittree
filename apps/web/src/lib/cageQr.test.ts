import { expect, it } from 'vitest';
import QRCode from 'qrcode';
import { cameraMessage, cameraProblem, decodeQrPixels } from './cageQr';

it('distinguishes permission denial, missing hardware, camera contention and unsupported scanning', () => {
  expect(cameraProblem(new DOMException('', 'NotAllowedError'))).toBe('permission');
  expect(cameraProblem(new DOMException('', 'NotFoundError'))).toBe('no-camera');
  expect(cameraProblem(new DOMException('', 'NotReadableError'))).toBe('busy');
  expect(cameraMessage['unsupported-scanner']).toContain('not supported');
});

it('decodes a generated QR bitmap and rejects a blank picture', async () => {
  const text = 'QR-FIXTURE-132';
  const data = QRCode.create(text).modules;
  const scale = 6;
  const quiet = 4;
  const width = (data.size + 2 * quiet) * scale;
  const rgba = new Uint8ClampedArray(width * width * 4).fill(255);
  await expect(decodeQrPixels(rgba, width, width)).resolves.toBeNull();
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const row = Math.floor(y / scale) - quiet;
      const column = Math.floor(x / scale) - quiet;
      if (row < 0 || row >= data.size || column < 0 || column >= data.size || !data.get(row, column)) continue;
      const offset = (y * width + x) * 4;
      rgba.fill(0, offset, offset + 3);
    }
  }
  await expect(decodeQrPixels(rgba, width, width)).resolves.toBe(text);
});
