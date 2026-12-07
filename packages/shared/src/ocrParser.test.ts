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

  it('reads a misrecognized pound abbreviation on an unboxed cage card', () => {
    const result = parseOcrPedigree({ rawText: 'Name: Tall Pine\nTattoo: TP12\nWeight: 15 1b 3 oz' });
    expect(result.detectedMode).toBe('single_card');
    expect(result.pedigree.weightGrams).toBe(6889);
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

  it('extracts Breeder Name, ARBA dash weights (3-12), and Ahnentafel numbered slots', () => {
    const text = `
      Name: Clover Ridge Comet
      Breeder: Clover Ridge Rabbitry
      Ear #: CR18
      Breed: New Zealand
      Color: Broken Red
      Wt: 9-08
      #2 Sire: Red Thunder | Ear #: RT01 | Breeder: Red Barn Rabbitry
      #3 Dam: Clover Belle | Ear #: CB02
      #4 SS: Iron Oak | Ear #: IO99
    `;
    const res = parseOcrPedigree({ rawText: text });
    expect(res.detectedMode).toBe('labeled_pedigree');
    expect(res.pedigree.name).toBe('Clover Ridge Comet');
    expect(res.pedigree.breederName).toBe('Clover Ridge Rabbitry');
    expect(res.pedigree.breed).toBe('New Zealand');
    expect(res.pedigree.weightGrams).toBe(4309); // 9 lbs 8 oz
    expect(res.pedigree.sire?.name).toBe('Red Thunder');
    expect(res.pedigree.sire?.breederName).toBe('Red Barn Rabbitry');
    expect(res.pedigree.sire?.sire?.name).toBe('Iron Oak');
  });

  it('imports structured CSV and JSON pedigree files cleanly', () => {
    const csv = [
      'Position,Name,Breeder,Tattoo,Sex,Breed,Variety',
      'Root,Honeybun,Willow Creek,WC01,Doe,Holland Lop,Orange',
      'S,Cinnamon King,Willow Creek,WC02,Buck,Holland Lop,Fawn',
      'D,Buttercup,Pine Haven,PH05,Doe,Holland Lop,Cream',
      'SS,Golden Boy,Oak Hollow,OH11,Buck,Holland Lop,Orange',
    ].join('\n');
    const csvRes = parseOcrPedigree({ rawText: csv });
    expect(csvRes.detectedMode).toBe('structured_file');
    expect(csvRes.pedigree.name).toBe('Honeybun');
    expect(csvRes.pedigree.breederName).toBe('Willow Creek');
    expect(csvRes.pedigree.sire?.name).toBe('Cinnamon King');
    expect(csvRes.pedigree.dam?.breederName).toBe('Pine Haven');
    expect(csvRes.pedigree.sire?.sire?.name).toBe('Golden Boy');

    const json = JSON.stringify({
      pedigree: {
        name: 'Starlight',
        breederName: 'Blue Sky Rabbitry',
        breed: 'Mini Lop',
        sire: { name: 'Moonbeam', tattoo: 'MB1' },
      },
    });
    const jsonRes = parseOcrPedigree({ rawText: json });
    expect(jsonRes.detectedMode).toBe('structured_file');
    expect(jsonRes.pedigree.name).toBe('Starlight');
    expect(jsonRes.pedigree.breederName).toBe('Blue Sky Rabbitry');
    expect(jsonRes.pedigree.sire?.name).toBe('Moonbeam');
  });
});

describe('Separated pedigree boxes', () => {
  const cells = [
    { position: 'root', text: 'Meadow’s Rowan\nBuck | Tattpo: MR12\nFawn | DOB. 05/07/2026\nWeignt: —\nBreed: Flemish Giant' },
    { position: 'S', text: 'Copper\nBuck | Tattoo: C10\nFawn | DOB: 07/24/2024\nWeght 15b 30x' },
    { position: 'D', text: 'Buttercup\nDoe | Tattoo! B4\nFown | DOB: 12/06/2023\nWeight: 17 1h' },
    { position: 'SS', text: 'Satellite\nBuck | Tantoo: SS3\nFawn | DOB: 02/22/2023\nWeight: 13.4. 1b' },
    { position: 'SD', text: 'Amber\nDoe | Tattoo: A5\nSandy | BOB: 02/30/2023\nWeight 13% 1' },
    { position: 'DS', text: 'Junior\nBuck | Tattoo: J6\nFawn | DOB: 01/03/2023' },
    { position: 'DD', text: 'Starburst\nDoe | Tattoo: D7\nSandy | DOB: 02/10/2023' },
    { position: 'SSS', text: 'Elder Buck\nLegs 2 | Reg: R12' },
    { position: 'SSD', text: 'Elder Doe' },
    { position: 'SDS', text: 'Founder Buck A' },
    { position: 'SDD', text: 'Founder Doe A' },
    { position: 'DSS', text: 'Founder Buck B' },
    { position: 'DSD', text: 'Founder Doe B' },
    { position: 'DDS', text: 'Founder Buck C' },
    { position: 'DDD', text: 'Founder Doe C' },
  ];

  it('keeps all relationships and normalizes damaged field labels, dates, and weight units independently', () => {
    const result = parseOcrPedigree({
      rawText: 'Flemish Giant Rabbit Pedigree\nOriginal breeder. Meadow Rabbitry',
      cells: [...cells].reverse(),
    });
    expect(result.detectedMode).toBe('boxed_pedigree');
    expect(result.ancestorsFound).toBe(14);
    expect(result.pedigree).toMatchObject({
      name: 'Rowan', prefix: "Meadow's", breederName: 'Meadow Rabbitry', tattoo: 'MR12', sex: 'buck',
      breed: 'Flemish Giant', dob: '2026-05-07', variety: 'Fawn', weightGrams: null,
      sire: {
        name: 'Copper', weightGrams: 6889,
        sire: { name: 'Satellite', tattoo: 'SS3', weightGrams: 6078, sire: { name: 'Elder Buck', registrationNumber: 'R12' } },
        dam: { name: 'Amber', variety: 'Sandy', dob: null, weightGrams: null, dam: { name: 'Founder Doe A' } },
      },
      dam: { name: 'Buttercup', tattoo: 'B4', variety: 'Fawn', weightGrams: 7711, dam: { dam: { name: 'Founder Doe C' } } },
    });
  });

  it('preserves descendants of an unreadable ancestor for review instead of moving them into another slot', () => {
    const result = parseOcrPedigree({
      rawText: 'Flemish Giant Rabbit Pedigree',
      cells: cells.map((cell) => cell.position === 'SS' ? { ...cell, text: '' } : cell),
    });
    expect(result.ancestorsFound).toBe(13);
    expect(result.pedigree.sire?.sire).toMatchObject({ name: '', sire: { name: 'Elder Buck' }, dam: { name: 'Elder Doe' } });
    expect(result.warnings).toContain('Review empty or unreadable ancestor boxes: SS.');
  });
});
