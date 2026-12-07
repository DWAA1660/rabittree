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

describe('Evans Software Rabbit Register V15 pedigrees', () => {
  const evansRawText = `
DRAW High Country Rabbits
Polish Pedigree
Printed by the Rabbit Register V15, a product of Evans Software, https://evsoft.us
I hereby certify that this
pedigree is correct to the best
of my knowledge and belief.
Signed:
Dr. Amanda Oedekoven, DVM
Kalispell MT
Phone: 406-293-1120
Fisher's Draw
Blue
Ear #: DRAW Reg #:
Weight: 3 #
GC #: Legs:
DOB: May 14, 2022
Sex: Doe
Fisher's HotShot
Blue
Ear #: HOTSHOT Reg #: F904R
Weight: 2 # 8 oz
GC #: PENDING Legs: 19
DOB: May 1, 2020
Fisher's Nora
Blue
Ear #: NORA Reg #: B175R
Weight: 2 # 12 oz
GC #: PENDING Legs: 7
DOB: April 19, 2021
Fisher's Cyrus
Black
Ear #: CYRUS Reg #: B209R
Weight: 2 # 5 oz
GC #: B209R Legs: 6
DOB:
Fisher's Ronda
Black
Ear #: RONDA Reg #: W236R
Weight: 2 # 6 oz
GC #: Legs: 2
DOB:
Wilt's Lead
Blue
Ear #: 9PB Reg #: B202R
Weight: 2 # 4 oz
GC #: Legs: 2
DOB:
Fisher's Leann
Blue
Ear #: LEANN Reg #: B201R
Weight: 2 # 7 oz
GC #: Legs:
DOB:
Fisher'sSven
Black
Ear #: SVEN Reg #: M444M
Weight: 2 #
GC #: M659 Legs: 8
DOB:
Fisher's Chantilly Lace
Broken Black
Ear #: LACE Reg #: B414R
Weight: 2 # 5 oz
GC #: P775 Legs: 7
DOB:
BBF Rowan
Black
Ear #: ROWAN Reg #:
Weight: 2 # 10 oz
GC #: Legs:
DOB:
Fisher's Juno
Black
Ear #: JUNO Reg #: M490M
Weight: 2 # 9 oz
GC #: P257 Legs: 6
DOB:
CAV's Azule
Blue
Ear #: AXUL Reg #:
Weight: 2 # 2 oz
GC #: Legs: 2
DOB:
Wilt's Calcium
Black
Ear #: 8CA Reg #:
Weight: 2 # 8 oz
GC #: Legs: 2
DOB:
Fisher's Earny
Black
Ear #: EARNY Reg #: M431M
Weight: 2 # 7 oz
GC #: L2248 Legs: 3
DOB:
Fisher's Late Date
Blue
Ear #: LATE Reg #: M449M
Weight: 2 # 7 oz
GC #: Legs: 2
DOB:
`;

  it('parses all 15 rabbits cleanly from raw breadth-first Evans V15 text', () => {
    const res = parseOcrPedigree({ rawText: evansRawText });
    expect(res.ancestorsFound).toBe(14);
    expect(res.pedigree).toMatchObject({
      prefix: "Fisher's",
      name: 'Draw',
      breederName: 'High Country Rabbits',
      breed: 'Polish',
      variety: 'Blue',
      tattoo: 'DRAW',
      registrationNumber: '',
      gcNumber: '',
      cage: '',
      sex: 'doe',
      dob: '2022-05-14',
      weightGrams: 1361,
      sire: {
        prefix: "Fisher's",
        name: 'HotShot',
        tattoo: 'HOTSHOT',
        registrationNumber: 'F904R',
        gcNumber: 'PENDING',
        cage: '',
        dob: '2020-05-01',
        weightGrams: 1134,
        notes: 'Show legs listed on pedigree: 19',
        sire: {
          name: 'Cyrus',
          tattoo: 'CYRUS',
          sire: { name: "Fisher'sSven", tattoo: 'SVEN', weightGrams: 907, gcNumber: 'M659' },
          dam: { name: 'Chantilly Lace', variety: 'Broken Black', tattoo: 'LACE', gcNumber: 'P775' },
        },
        dam: {
          name: 'Ronda',
          gcNumber: '',
          sire: { name: 'BBF Rowan', registrationNumber: '', gcNumber: '' },
          dam: { name: 'Juno', gcNumber: 'P257' },
        },
      },
      dam: {
        prefix: "Fisher's",
        name: 'Nora',
        tattoo: 'NORA',
        registrationNumber: 'B175R',
        gcNumber: 'PENDING',
        cage: '',
        dob: '2021-04-19',
        weightGrams: 1247,
        sire: {
          prefix: "Wilt's",
          name: 'Lead',
          tattoo: '9PB',
          sire: { prefix: "CAV's", name: 'Azule', tattoo: 'AXUL' },
          dam: { prefix: "Wilt's", name: 'Calcium', tattoo: '8CA' },
        },
        dam: {
          name: 'Leann',
          tattoo: 'LEANN',
          sire: { name: 'Earny', gcNumber: 'L2248' },
          dam: { name: 'Late Date', tattoo: 'LATE', registrationNumber: 'M449M' },
        },
      },
    });
  });

  it('parses Evans V15 spatial 4-column layout with header, footer, and bottom-left certification block', () => {
    const lines: OcrLineInput[] = [
      { text: 'DRAW', bbox: { x0: 114, y0: 68, x1: 246, y1: 112 } },
      { text: 'High Country Rabbits', bbox: { x0: 738, y0: 68, x1: 1147, y1: 112 } },
      { text: 'Polish Pedigree', bbox: { x0: 795, y0: 112, x1: 1097, y1: 155 } },
      // Subject (Col 1)
      { text: "Fisher's Draw", bbox: { x0: 120, y0: 664, x1: 262, y1: 688 } },
      { text: 'Blue', bbox: { x0: 120, y0: 688, x1: 166, y1: 712 } },
      { text: 'Ear #: DRAW Reg #:', bbox: { x0: 120, y0: 712, x1: 340, y1: 736 } },
      { text: 'Weight: 3 #', bbox: { x0: 120, y0: 736, x1: 238, y1: 760 } },
      { text: 'GC #:', bbox: { x0: 120, y0: 761, x1: 174, y1: 784 } },
      { text: 'Legs:', bbox: { x0: 337, y0: 761, x1: 390, y1: 784 } },
      { text: 'DOB: May 14, 2022', bbox: { x0: 120, y0: 785, x1: 316, y1: 809 } },
      { text: 'Sex: Doe', bbox: { x0: 120, y0: 809, x1: 206, y1: 833 } },
      // Bottom-left certification block
      { text: 'I hereby certify that this', bbox: { x0: 110, y0: 1169, x1: 355, y1: 1193 } },
      { text: 'Dr. Amanda Oedekoven, DVM', bbox: { x0: 110, y0: 1328, x1: 410, y1: 1352 } },
      { text: 'Phone: 406-293-1120', bbox: { x0: 110, y0: 1378, x1: 335, y1: 1402 } },
      // Parents (Col 2)
      { text: "Fisher's HotShot", bbox: { x0: 548, y0: 355, x1: 717, y1: 379 } },
      { text: 'Blue', bbox: { x0: 548, y0: 379, x1: 594, y1: 403 } },
      { text: 'Ear #: HOTSHOT Reg #: F904R', bbox: { x0: 548, y0: 403, x1: 877, y1: 427 } },
      { text: 'Weight: 2 # 8 oz', bbox: { x0: 548, y0: 427, x1: 713, y1: 451 } },
      { text: 'GC #: PENDING Legs: 19', bbox: { x0: 548, y0: 451, x1: 851, y1: 475 } },
      { text: 'DOB: May 1, 2020', bbox: { x0: 548, y0: 476, x1: 731, y1: 499 } },
      { text: "Fisher's Nora", bbox: { x0: 548, y0: 997, x1: 685, y1: 1021 } },
      { text: 'Blue', bbox: { x0: 548, y0: 1021, x1: 594, y1: 1045 } },
      { text: 'Ear #: NORA Reg #: B175R', bbox: { x0: 548, y0: 1046, x1: 837, y1: 1069 } },
      { text: 'Weight: 2 # 12 oz', bbox: { x0: 548, y0: 1070, x1: 726, y1: 1094 } },
      { text: 'GC #: PENDING Legs: 7', bbox: { x0: 548, y0: 1094, x1: 837, y1: 1118 } },
      { text: 'DOB: April 19, 2021', bbox: { x0: 548, y0: 1118, x1: 752, y1: 1142 } },
      // Grandparents (Col 3)
      { text: "Fisher's Cyrus", bbox: { x0: 976, y0: 194, x1: 1121, y1: 218 } },
      { text: 'Ear #: CYRUS Reg #: B209R', bbox: { x0: 976, y0: 242, x1: 1273, y1: 266 } },
      { text: "Fisher's Ronda", bbox: { x0: 976, y0: 515, x1: 1128, y1: 539 } },
      { text: 'Ear #: RONDA Reg #: W236R', bbox: { x0: 976, y0: 564, x1: 1288, y1: 588 } },
      { text: "Wilt's Lead", bbox: { x0: 976, y0: 837, x1: 1090, y1: 860 } },
      { text: 'Ear #: 9PB Reg #: B202R', bbox: { x0: 976, y0: 885, x1: 1245, y1: 909 } },
      { text: "Fisher's Leann", bbox: { x0: 976, y0: 1158, x1: 1125, y1: 1182 } },
      { text: 'Ear #: LEANN Reg #: B201R', bbox: { x0: 976, y0: 1206, x1: 1278, y1: 1230 } },
      // Great-Grandparents (Col 4 — starts at y=125 above Polish Pedigree bottom y=155!)
      { text: "Fisher'sSven", bbox: { x0: 1406, y0: 125, x1: 1517, y1: 145 } },
      { text: 'Ear #: SVEN Reg #: M444M', bbox: { x0: 1406, y0: 166, x1: 1658, y1: 187 } },
      { text: 'Weight: 2 #', bbox: { x0: 1406, y0: 187, x1: 1507, y1: 208 } },
      { text: "Fisher's Chantilly Lace", bbox: { x0: 1406, y0: 286, x1: 1603, y1: 306 } },
      { text: 'Broken Black', bbox: { x0: 1406, y0: 306, x1: 1522, y1: 327 } },
      { text: 'BBF Rowan', bbox: { x0: 1406, y0: 446, x1: 1507, y1: 467 } },
      { text: "Fisher's Juno", bbox: { x0: 1406, y0: 607, x1: 1520, y1: 627 } },
      { text: "CAV's Azule", bbox: { x0: 1406, y0: 766, x1: 1510, y1: 786 } },
      { text: "Wilt's Calcium", bbox: { x0: 1406, y0: 926, x1: 1531, y1: 947 } },
      { text: "Fisher's Earny", bbox: { x0: 1406, y0: 1087, x1: 1532, y1: 1107 } },
      { text: "Fisher's Late Date", bbox: { x0: 1406, y0: 1248, x1: 1563, y1: 1268 } },
      { text: 'DOB:', bbox: { x0: 1406, y0: 1351, x1: 1451, y1: 1372 } },
      // Software footer
      { text: 'Printed by the Rabbit Register V15, a product of Evans Software, https://evsoft.us', bbox: { x0: 778, y0: 1447, x1: 1113, y1: 1456 } },
    ];

    const res = parseOcrPedigree({
      rawText: lines.map((l) => l.text).join('\n'),
      lines,
      imageSize: { width: 1900, height: 1468 },
    });

    expect(res.detectedMode).toBe('spatial_pedigree');
    expect(res.ancestorsFound).toBe(14);
    expect(res.pedigree.name).toBe('Draw');
    expect(res.pedigree.breederName).toBe('High Country Rabbits');
    expect(res.pedigree.breed).toBe('Polish');
    expect(res.pedigree.weightGrams).toBe(1361);
    expect(res.pedigree.dob).toBe('2022-05-14');
    expect(res.pedigree.sire?.sire?.sire?.name).toBe("Fisher'sSven");
    expect(res.pedigree.sire?.sire?.sire?.weightGrams).toBe(907);
    expect(res.pedigree.sire?.sire?.dam?.variety).toBe('Broken Black');
    expect(res.pedigree.dam?.dam?.dam?.name).toBe('Late Date');
  });

  it('preserves month-name DOBs and standalone varieties in boxed Evans V15 cells', () => {
    const res = parseOcrPedigree({
      rawText: 'High Country Rabbits\nPolish Pedigree',
      cells: [
        { position: 'root', text: "Fisher's Draw\nBlue\nEar #: DRAW Reg #:\nWeight: 3 #\nGC #: Legs:\nDOB: May 14, 2022\nSex: Doe" },
        { position: 'S', text: "Fisher's HotShot\nBlue\nEar #: HOTSHOT Reg #: F904R\nWeight: 2 # 8 oz\nGC #: PENDING Legs: 19\nDOB: May 1, 2020" },
        { position: 'D', text: "Fisher's Nora\nBlue\nEar #: NORA Reg #: B175R\nWeight: 2 # 12 oz\nGC #: PENDING Legs: 7\nDOB: April 19, 2021" },
        { position: 'SS', text: "Fisher's Cyrus\nBlack\nEar #: CYRUS Reg #: B209R\nWeight: 2 # 5 oz" },
        { position: 'SD', text: "Fisher's Ronda\nBlack\nEar #: RONDA Reg #: W236R\nWeight: 2 # 6 oz" },
        { position: 'DS', text: "Wilt's Lead\nBlue\nEar #: 9PB Reg #: B202R\nWeight: 2 # 4 oz" },
        { position: 'DD', text: "Fisher's Leann\nBlue\nEar #: LEANN Reg #: B201R\nWeight: 2 # 7 oz" },
      ],
    });

    expect(res.detectedMode).toBe('boxed_pedigree');
    expect(res.pedigree.breederName).toBe('High Country Rabbits');
    expect(res.pedigree.variety).toBe('Blue');
    expect(res.pedigree.dob).toBe('2022-05-14');
    expect(res.pedigree.weightGrams).toBe(1361);
    expect(res.pedigree.dam?.dob).toBe('2021-04-19');
    expect(res.pedigree.dam?.variety).toBe('Blue');
    expect(res.pedigree.sire?.cage).toBe('');
  });
});
