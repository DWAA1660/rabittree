export interface OcrPedigreeBox {
  position: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

type Box = Omit<OcrPedigreeBox, 'position'>;

/** Find complete columns of bordered pedigree boxes, including boxes with no readable text. */
export function detectBoxedPedigree({ data, width, height }: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}): OcrPedigreeBox[] {
  if (width < 200 || height < 100 || data.length !== width * height * 4) return [];

  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) {
    const p = i * 4;
    ink[i] = data[p + 3] > 0 && (data[p] + 2 * data[p + 1] + data[p + 2]) / 4 < 233 ? 1 : 0;
  }

  const maxGap = Math.max(2, Math.round(width * 0.004));
  const minLength = width * 0.1;
  const maxLength = width * 0.55;
  const edgeTolerance = Math.max(3, Math.round(width * 0.014));
  const columns: { x0: number; x1: number; rows: number[] }[] = [];

  function recordRule(x0: number, x1: number, y: number, darkPixels: number) {
    const length = x1 - x0 + 1;
    if (length < minLength || length > maxLength || darkPixels < length * 0.65) return;

    const column = columns.find((c) => Math.abs(x0 - c.x0) <= edgeTolerance && Math.abs(x1 - c.x1) <= edgeTolerance);
    if (column) {
      column.rows.push(y);
    } else {
      columns.push({ x0, x1, rows: [y] });
    }
  }

  for (let y = 0; y < height; y++) {
    let start = -1;
    let end = -1;
    let darkPixels = 0;
    for (let x = 0; x < width; x++) {
      if (!ink[y * width + x]) continue;
      if (start !== -1 && x - end > maxGap) {
        recordRule(start, end, y, darkPixels);
        start = -1;
        darkPixels = 0;
      }
      if (start === -1) start = x;
      end = x;
      darkPixels++;
    }
    if (start !== -1) recordRule(start, end, y, darkPixels);
  }

  function hasSide(x: number, y0: number, y1: number) {
    const search = Math.max(2, Math.round(width * 0.007));
    const inset = Math.round(height * 0.008);
    let hits = 0;
    for (let y = y0 + inset; y < y1 - inset; y++) {
      for (let xx = Math.max(0, x - search); xx <= Math.min(width - 1, x + search); xx++) {
        if (ink[y * width + xx]) {
          hits++;
          break;
        }
      }
    }
    return hits >= (y1 - y0 - 2 * inset) * 0.72;
  }

  const boxedColumns = columns.map(({ x0, x1, rows }) => {
    // Combine thick borders and the closely spaced edges of adjacent cards in a column.
    const boundaries: Array<{ first: number; last: number }> = [];
    for (const y of rows) {
      const previous = boundaries[boundaries.length - 1];
      if (previous && y - previous.last <= height * 0.008) {
        previous.last = y;
      } else {
        boundaries.push({ first: y, last: y });
      }
    }

    const boxes: Box[] = [];
    for (let i = 1; i < boundaries.length; i++) {
      const top = boundaries[i - 1];
      const bottom = boundaries[i];
      const y0 = Math.round((top.first + top.last) / 2);
      const y1 = Math.round((bottom.first + bottom.last) / 2);
      if (y1 - y0 < height * 0.031 || y1 - y0 > height * 0.45) continue;
      if (hasSide(x0, y0, y1) && hasSide(x1, y0, y1)) boxes.push({ x0, x1, y0, y1 });
    }
    return { x0, x1, boxes };
  }).filter(({ boxes }) => boxes.length > 0).sort((a, b) => a.x0 - b.x0);

  // Require at least the subject, parents, and grandparents so unrelated tables use the ordinary OCR path.
  // Accept either horizontal direction, and preserve the top-to-bottom order within each generation.
  for (const direction of [1, -1]) {
    const byDirection = direction === 1 ? boxedColumns : [...boxedColumns].reverse();
    for (let start = 0; start < byDirection.length; start++) {
      const family = byDirection.slice(start, start + 4);
      const matched = family.findIndex(({ boxes }, depth) => boxes.length !== 2 ** depth);
      const generations = family.slice(0, matched < 0 ? family.length : matched);
      if (generations.length < 3) continue;

      const adjacent = generations.every((column, depth) => {
        if (!depth) return true;
        const previous = generations[depth - 1];
        const gap = direction === 1 ? column.x0 - previous.x1 : previous.x0 - column.x1;
        return gap >= -edgeTolerance && gap < width * 0.2 && previous.boxes.every((box, i) => {
          const upper = column.boxes[i * 2];
          const lower = column.boxes[i * 2 + 1];
          const parentCenter = (box.y0 + box.y1) / 2;
          return parentCenter >= upper.y0 && parentCenter <= lower.y1;
        });
      });
      if (!adjacent) continue;

      return generations.flatMap(({ boxes }, depth) => boxes.map((box, index) => ({
        ...box,
        position: depth === 0 ? 'root' : index.toString(2).padStart(depth, '0').replace(/0/g, 'S').replace(/1/g, 'D'),
      })));
    }
  }
  return [];
}
