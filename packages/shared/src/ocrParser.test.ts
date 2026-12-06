import { describe, it, expect } from 'vitest';
import { parseOcrPedigree, type OcrLineInput } from './ocrParser.js';

describe('OCR Pedigree & Cage Card Parser', () => {
  it('parses a labeled multi-generation pedigree scan with weights, dates, tattoos, and genotypes', () => {
    const sampleOcr = `
      Official Rabbit Pedigree Certificate
      Name: Meadowbrook's Velvet Thunder
      Ear #: VT42
      Sex: Buck
      Breed: Holland Lop
      Variety: Broken Black Tort
      DOB: 04/12/2025
      Weight: 3 lb 12 oz
      ARBA Reg #: R-9920
      Genotype: aa BB CC Dd ee Enen
      Cage: A-04

      Sire: Pinecrest Thunderbolt
      Ear #: PC44
      Variety: Black Tortoiseshell
      Weight: 3 lb 10 oz
      GC #: GC-412

      Dam: Oakridge Maple Sugar
      Ear #: OR51
      Variety: Broken Blue Tort
      Weight: 3 lb 14 oz

      SS: Highland Storm
      Ear #: HS09
      Variety: Black Tort

      SD: Highland Clover
      Ear #: HS14
      Variety: Blue Tort
    `;

    const res = parseOcrPedigree({ rawText: sampleOcr });
    expect(res.detectedMode).toBe('labeled_pedigree');
    expect(res.pedigree.prefix).toBe("Meadowbrook's");
    expect(res.pedigree.name).toBe('Velvet Thunder');
    expect(res.pedigree.tattoo).toBe('VT42');
    expect(res.pedigree.sex).toBe('buck');
    expect(res.pedigree.breed).toBe('Holland Lop');
    expect(res.pedigree.variety).toBe('Broken Black Tort');
    expect(res.pedigree.dob).toBe('2025-04-12');
    expect(res.pedigree.weightGrams).toBe(1701);
    expect(res.pedigree.registrationNumber).toBe('R-9920');
    expect(res.pedigree.genotype).toBe('aa BB CC Dd ee Enen');
    expect(res.pedigree.cage).toBe('A-04');

    expect(res.pedigree.sire?.name).toBe('Pinecrest Thunderbolt');
    expect(res.pedigree.sire?.tattoo).toBe('PC44');
    expect(res.pedigree.sire?.gcNumber).toBe('GC-412');
    expect(res.pedigree.dam?.name).toBe('Oakridge Maple Sugar');
    expect(res.pedigree.sire?.sire?.name).toBe('Highland Storm');
    expect(res.pedigree.sire?.dam?.name).toBe('Highland Clover');
    expect(res.ancestorsFound).toBe(4);
  });

  it('parses a spatial 3-column horizontal pedigree photo using bounding boxes', () => {
    const lines: OcrLineInput[] = [
      // Top header with Subject
      { text: 'Name: Sunnybrook Ember', bbox: { x0: 40, y0: 20, x1: 350, y1: 45 } },
      { text: 'Ear #: SB88 Breed: Mini Rex Color: Castor DOB: 2025-05-01', bbox: { x0: 40, y0: 50, x1: 600, y1: 75 } },
      // Column 1 (Parents)
      { text: 'Copper King', bbox: { x0: 40, y0: 260, x1: 220, y1: 285 } },
      { text: 'Ear #: CK10 Castor', bbox: { x0: 40, y0: 290, x1: 220, y1: 315 } },
      { text: 'Autumn Rose', bbox: { x0: 40, y0: 680, x1: 220, y1: 705 } },
      { text: 'Ear #: AR22 Opal', bbox: { x0: 40, y0: 710, x1: 220, y1: 735 } },
      // Column 2 (Grandparents)
      { text: 'Red Baron', bbox: { x0: 380, y0: 180, x1: 560, y1: 205 } },
      { text: 'Amber Glow', bbox: { x0: 380, y0: 380, x1: 560, y1: 405 } },
      { text: 'Silver Frost', bbox: { x0: 380, y0: 580, x1: 560, y1: 605 } },
      { text: 'Velvet Mist', bbox: { x0: 380, y0: 780, x1: 560, y1: 805 } },
      // Column 3 (Great-Grandparents)
      { text: 'Founder Buck A', bbox: { x0: 720, y0: 150, x1: 920, y1: 175 } },
      { text: 'Founder Doe B', bbox: { x0: 720, y0: 250, x1: 920, y1: 275 } },
    ];

    const res = parseOcrPedigree({
      rawText: lines.map((l) => l.text).join('\n'),
      lines,
      imageSize: { width: 1000, height: 1000 },
    });

    expect(res.detectedMode).toBe('spatial_pedigree');
    expect(res.pedigree.name).toBe('Sunnybrook Ember');
    expect(res.pedigree.breed).toBe('Mini Rex');
    expect(res.pedigree.sire?.name).toBe('Copper King');
    expect(res.pedigree.dam?.name).toBe('Autumn Rose');
    expect(res.pedigree.sire?.sire?.name).toBe('Red Baron');
    expect(res.pedigree.sire?.dam?.name).toBe('Amber Glow');
    expect(res.pedigree.dam?.sire?.name).toBe('Silver Frost');
    expect(res.pedigree.dam?.dam?.name).toBe('Velvet Mist');
    expect(res.pedigree.sire?.sire?.sire?.name).toBe('Founder Buck A');
    expect(res.ancestorsFound).toBeGreaterThanOrEqual(7);
  });
});
