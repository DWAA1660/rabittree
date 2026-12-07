import { describe, expect, it } from 'vitest';
import { detectBoxedPedigree } from './ocrLayout.js';

describe('Bordered pedigree layout detection', () => {
  const width = 1000;
  const height = 720;

  function drawLayout(mirror = false, depth = 4) {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    function mark(x: number, y: number) {
      const offset = (y * width + (mirror ? width - x - 1 : x)) * 4;
      data.fill(207, offset, offset + 3);
    }

    const columns = [
      [{ top: 270, bottom: 415 }],
      [{ top: 178, bottom: 270 }, { top: 450, bottom: 538 }],
      [{ top: 113, bottom: 207 }, { top: 254, bottom: 348 }, { top: 400, bottom: 475 }, { top: 528, bottom: 630 }],
      Array.from({ length: 8 }, (_, index) => ({ top: 93 + index * 75, bottom: 164 + index * 75 })),
    ];
    for (let x = 28; x < 971; x++) mark(x, 80);
    for (let x = 28; x < 220; x++) mark(x, 684);
    columns.slice(0, depth).forEach((boxes, generation) => {
      const left = 28 + generation * 244;
      const right = left + 223;
      for (const { top, bottom } of boxes) {
        for (let x = left; x <= right; x++) {
          mark(x, top);
          mark(x, bottom);
        }
        for (let y = top; y <= bottom; y++) {
          mark(left, y);
          mark(right, y);
        }
      }
    });
    return { data, width, height };
  }

  it('maps irregularly spaced boxes and ignores the header and signature rules', () => {
    const boxes = detectBoxedPedigree(drawLayout());
    expect(boxes.map(({ position }) => position)).toEqual([
      'root', 'S', 'D', 'SS', 'SD', 'DS', 'DD', 'SSS', 'SSD', 'SDS', 'SDD', 'DSS', 'DSD', 'DDS', 'DDD',
    ]);
    expect(boxes.find(({ position }) => position === 'SD')?.y0).toBe(254);
    expect(boxes.find(({ position }) => position === 'D')?.y0).toBe(450);
  });

  it('also reads charts with the subject at the right', () => {
    const boxes = detectBoxedPedigree(drawLayout(true));
    expect(boxes).toHaveLength(15);
    expect(boxes[0]).toMatchObject({ position: 'root', x1: 971 });
    expect(boxes[14]).toMatchObject({ position: 'DDD' });
  });

  it('does not treat unrelated boxed notes as a full pedigree', () => {
    expect(detectBoxedPedigree(drawLayout(false, 2))).toEqual([]);
  });
});
