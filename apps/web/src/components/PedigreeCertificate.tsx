import { usePrintPage } from '../lib/printPage';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Copy,
  FileDown,
  Image as ImageIcon,
  LayoutGrid,
  Move,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DEFAULT_CERTIFICATE_LAYOUT,
  DEFAULT_CERTIFICATE_THEME,
  isPedigreeLayoutStyle,
  isPedigreeThemeId,
  formatSexLabel,
  formatWeight,
  getPedigreeTheme,
  PEDIGREE_EMBLEMS,
  PEDIGREE_THEMES,
  type PedigreeAnalysis,
  type PedigreeEmblemId,
  type PedigreeLayoutStyle,
  type PedigreeNode,
  type PedigreeTheme,
  type PedigreeThemeCategory,
  type PedigreeThemeId,
  type Rabbit,
  type WeightUnit,
} from '@rabbittree/shared';
import { apiUrl } from '../lib/api';
import { PedigreeTree } from './PedigreeTree';
import { PedigreeEmblem, renderPedigreeEmblemSvgString } from './PedigreeEmblems';
import { PedigreeArtOverlay, renderPedigreeArtHtml } from './PedigreeArt';

interface RabbitryHeaderInfo {
  name?: string;
  rabbitreeNumber?: string;
  ownerName?: string;
  location?: string;
  arbaNumber?: string;
  email?: string;
  phone?: string;
  website?: string;
  avatarUrl?: string | null;
  certificateLayoutStyle?: PedigreeLayoutStyle;
  certificateThemeId?: PedigreeThemeId;
}

interface SoldToInfo {
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  dateSold: string;
}

interface CustomEmblemItem {
  id: string;
  name: string;
  dataUrl: string;
}

interface PlacedEmblem {
  instanceId: string;
  emblemId: Exclude<PedigreeEmblemId, 'none'>;
  customEmblemId?: string;
  size: number;
  x: number;
  y: number;
}

const emblemFields = [
  { key: 'x', label: 'X offset (px)', min: -500, max: 500 },
  { key: 'y', label: 'Y offset (px)', min: -360, max: 360 },
  { key: 'size', label: 'Size (px)', min: 40, max: 1200 },
] as const;

type EmblemGeometry = Pick<PlacedEmblem, 'x' | 'y' | 'size'>;

function emblemPositionFields(position: EmblemGeometry) {
  return { x: String(position.x), y: String(position.y), size: String(position.size) };
}

function EmblemPositionForm({ placement, onApply }: {
  placement: EmblemGeometry;
  onApply: (position: EmblemGeometry) => void;
}) {
  const helpId = useId();
  const { x, y, size } = placement;
  const [fields, setFields] = useState(() => emblemPositionFields({ x, y, size }));

  // Pointer moves and Center update the same model as keyboard edits.
  useEffect(() => setFields(emblemPositionFields({ x, y, size })), [x, y, size]);

  return (
    <form
      aria-label="Selected emblem position and size"
      aria-describedby={helpId}
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const next = { x: Number(fields.x), y: Number(fields.y), size: Number(fields.size) };
        if (emblemFields.every(({ key, min, max }) => (
          fields[key] !== '' && Number.isInteger(next[key]) && next[key] >= min && next[key] <= max
        ))) onApply(next);
      }}
    >
      <p id={helpId} className="text-xs text-stone-600">Offsets are relative to the center. Positive X moves right; positive Y moves down.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end">
        {emblemFields.map(({ key, label, min, max }) => (
          <label key={key} className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-stone-700">
            {label}
            <input
              type="number"
              min={min}
              max={max}
              step={1}
              required
              value={fields[key]}
              onChange={(event) => setFields({ ...fields, [key]: event.target.value })}
              className="min-h-10 w-full rounded-lg border border-stone-300 bg-white px-2 text-base text-stone-900 sm:text-sm"
            />
          </label>
        ))}
        <button type="submit" className="min-h-10 rounded-lg border border-[#1B4332] bg-white px-3 text-xs font-bold text-[#1B4332] hover:bg-[#EDF6F0]">
          Apply position and size
        </button>
      </div>
    </form>
  );
}

interface PedigreeCertificateProps {
  rabbit: Rabbit;
  tree: PedigreeNode;
  analysis?: PedigreeAnalysis | null;
  generations: number;
  weightUnit?: WeightUnit;
  rabbitry?: RabbitryHeaderInfo | null;
  readOnly?: boolean;
  onAddParent?: (childId: string, role: 'sire' | 'dam', trigger: HTMLButtonElement) => void;
  onBeforePrint?: () => void;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nodeFullName(n: PedigreeNode | null | undefined): string {
  if (!n) return '';
  return `${n.prefix ? `${n.prefix} ` : ''}${n.name}`.trim();
}

function buildClassicSheetHtml(params: {
  rabbit: Rabbit;
  tree: PedigreeNode;
  weightUnit: WeightUnit;
  theme: PedigreeTheme;
  rabbitry?: RabbitryHeaderInfo | null;
  placedEmblems: PlacedEmblem[];
  customEmblems: CustomEmblemItem[];
  defaultLogoUrl: string | null;
  showSoldTo: boolean;
  soldTo: SoldToInfo;
  showWatermark: boolean;
  showGenotype: boolean;
  showSignature: boolean;
}): string {
  const {
    rabbit,
    tree,
    weightUnit,
    theme,
    rabbitry,
    placedEmblems,
    customEmblems,
    defaultLogoUrl,
    showSoldTo,
    soldTo,
    showWatermark,
    showGenotype,
    showSignature,
  } = params;

  const rabbitryName = rabbitry?.name || (rabbit.species === 'cavy' ? 'RabbitTree Caviary' : 'RabbitTree Rabbitry');
  const fullName = `${rabbit.prefix ? `${rabbit.prefix} ` : ''}${rabbit.name}`;
  const sire = tree.sire ?? null;
  const dam = tree.dam ?? null;

  const gNodes: Array<{ label: string; role: 'sire' | 'dam'; node: PedigreeNode | null }> = [
    { label: 'G. Sire', role: 'sire', node: sire?.sire ?? null },
    { label: 'G. Dam', role: 'dam', node: sire?.dam ?? null },
    { label: 'G. Sire', role: 'sire', node: dam?.sire ?? null },
    { label: 'G. Dam', role: 'dam', node: dam?.dam ?? null },
  ];

  const ggNodes: Array<{ label: string; role: 'sire' | 'dam'; node: PedigreeNode | null }> = [
    { label: 'G. G. Sire', role: 'sire', node: gNodes[0].node?.sire ?? null },
    { label: 'G. G. Dam', role: 'dam', node: gNodes[0].node?.dam ?? null },
    { label: 'G. G. Sire', role: 'sire', node: gNodes[1].node?.sire ?? null },
    { label: 'G. G. Dam', role: 'dam', node: gNodes[1].node?.dam ?? null },
    { label: 'G. G. Sire', role: 'sire', node: gNodes[2].node?.sire ?? null },
    { label: 'G. G. Dam', role: 'dam', node: gNodes[2].node?.dam ?? null },
    { label: 'G. G. Sire', role: 'sire', node: gNodes[3].node?.sire ?? null },
    { label: 'G. G. Dam', role: 'dam', node: gNodes[3].node?.dam ?? null },
  ];

  const renderClassicBox = (
    titleLabel: string,
    node: PedigreeNode | null,
    role: 'sire' | 'dam',
    compact = false
  ) => {
    const bg = role === 'sire' ? theme.sireCardBg : theme.damCardBg;
    const border = role === 'sire' ? theme.sireCardBorder : theme.damCardBorder;
    const wStr = node?.weightGrams ? formatWeight(node.weightGrams, weightUnit) : '';
    const legsStr = node?.legsCount ? String(node.legsCount) : '';
    const nameStr = nodeFullName(node);
    return `<div class="abox${compact ? ' compact' : ''}" style="background:${bg};border-color:${border};">
      <div class="line"><strong>${escapeHtml(titleLabel)}:</strong> <span class="val">${escapeHtml(nameStr)}</span></div>
      <div class="two">
        <div><strong>Breed:</strong> <span class="val">${escapeHtml(node?.breed || '')}</span></div>
        <div><strong>Weight:</strong> <span class="val">${escapeHtml(wStr)}</span></div>
      </div>
      <div class="line"><strong>Color:</strong> <span class="val">${escapeHtml(node?.variety || '')}</span></div>
      <div class="two">
        <div><strong>Ear #:</strong> <span class="val">${escapeHtml(node?.tattoo || '')}</span></div>
        <div><strong>Reg #:</strong> <span class="val">${escapeHtml(node?.registrationNumber || '')}</span></div>
      </div>
      <div class="two">
        <div><strong>Legs:</strong> <span class="val">${escapeHtml(legsStr)}</span></div>
        <div><strong>GC #:</strong> <span class="val">${escapeHtml(node?.gcNumber || '')}</span></div>
      </div>
      <div class="line"><strong>DOB:</strong> <span class="val">${escapeHtml(node?.dob || '')}</span></div>
      ${showGenotype && !compact && node?.genotype ? `<div class="line"><strong>Genotype:</strong> <span class="mono">${escapeHtml(node.genotype)}</span></div>` : ''}
    </div>`;
  };

  const centerEmblemHtml = placedEmblems
    .map((inst) => {
      const posCss = `position:absolute;left:50%;top:50%;transform:translate(calc(-50% + ${Math.round(inst.x)}px), calc(-50% + ${Math.round(inst.y)}px));z-index:10;display:inline-flex;align-items:center;justify-content:center;`;
      if (inst.emblemId === 'custom_logo') {
        const imgUrl =
          (inst.customEmblemId ? customEmblems.find((c) => c.id === inst.customEmblemId)?.dataUrl : null) ||
          customEmblems[0]?.dataUrl ||
          defaultLogoUrl;
        if (!imgUrl) return '';
        return `<div style="${posCss}"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(rabbitryName)}" style="width:${Math.round(inst.size)}px;max-width:none;max-height:${Math.round(inst.size)}px;object-fit:contain;" /></div>`;
      }
      return `<div style="${posCss}">${renderPedigreeEmblemSvgString(inst.emblemId, rabbitryName, theme.accentColor, Math.round(inst.size))}</div>`;
    })
    .filter(Boolean)
    .join('');

  const contactLines = [
    rabbitry?.website,
    rabbitry?.email,
    [rabbitry?.location, rabbitry?.phone].filter(Boolean).join(' • '),
  ].filter(Boolean) as string[];

  const soldLine = (label: string, val: string) =>
    `<div class="sold-row"><strong>${label}:</strong> <span class="uval">${escapeHtml(val || '____________________')}</span></div>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(fullName)} — Official Pedigree</title>
<style>
  @page { size: landscape; margin: 0.3in; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; padding: 16px; background: #f3f2ee; font-family: ${theme.fontFamily}; color: ${theme.cardText}; }
  .sheet { position: relative; max-width: 1180px; margin: 0 auto; background: ${theme.pageBgCss || theme.pageBg}; border: ${theme.borderStyle === 'double' ? '6px double' : '2px solid'} ${theme.borderOuter}; padding: 18px 20px; overflow: hidden; }
  .watermark { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
  .watermark span { font-family: ${theme.titleFontFamily}; font-size: 62px; font-weight: 700; color: rgba(0,0,0,0.08); transform: rotate(-30deg); white-space: nowrap; }
  .grid { position: relative; z-index: 2; display: grid; grid-template-columns: 1.18fr 1fr 1fr 1fr; gap: 0; align-items: stretch; }
  .col1 { padding-right: 14px; display: flex; flex-direction: column; justify-content: space-between; }
  .rtitle { font-family: ${theme.titleFontFamily}; font-size: 30px; font-weight: 700; text-align: center; line-height: 1.1; margin: 2px 0 4px; color: ${theme.cardText}; }
  .rcontact { text-align: center; font-size: 11px; line-height: 1.35; color: ${theme.cardMuted}; }
  .sold { margin: 12px 0; font-size: 11.5px; line-height: 1.5; }
  .sold-row strong { font-weight: 700; }
  .uval { text-decoration: underline; }
  .subject { background: #FFFFFF; border: 1.5px solid ${theme.cardBorder}; padding: 8px 10px; font-size: 11px; line-height: 1.4; margin: 10px 0; }
  .cert { margin-top: 14px; font-size: 11px; line-height: 1.45; }
  .sig-line { margin-top: 12px; display: flex; align-items: flex-end; gap: 6px; font-weight: 700; }
  .sig-rule { flex: 1; border-bottom: 1.5px solid ${theme.cardText}; height: 14px; }
  .col2 { display: flex; flex-direction: column; justify-content: space-between; padding: 60px 0 40px; }
  .center-logo { position: relative; display: flex; align-items: center; justify-content: center; padding: 14px 6px; min-height: 145px; overflow: visible; }
  .col3 { display: flex; flex-direction: column; justify-content: space-around; gap: 10px; }
  .col4 { display: grid; grid-template-rows: repeat(8, 1fr); }
  .abox { border: 1px solid #9ca3af; padding: 6px 8px; font-size: 10.5px; line-height: 1.3; }
  .abox.compact { padding: 4px 7px; font-size: 9.5px; line-height: 1.22; }
  .line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .two > div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .val { text-decoration: underline; }
  .mono { font-family: monospace; font-size: 9.5px; }
  @media print { body { padding: 0; background: #fff; } .sheet { max-width: none; border-width: 1px; } }
</style>
</head>
<body>
<div class="sheet">
  ${renderPedigreeArtHtml(theme)}
  ${showWatermark ? `<div class="watermark"><span>&copy; ${escapeHtml(rabbitryName)}</span></div>` : ''}
  <div class="grid">
    <div class="col1">
      <div>
        <div class="rtitle">${escapeHtml(rabbitryName)}</div>
        <div class="rcontact">${contactLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>
        ${
          showSoldTo
            ? `<div class="sold">
                ${soldLine('Sold to', soldTo.name)}
                ${soldLine('Address', soldTo.address)}
                ${soldLine('City', soldTo.city)}
                ${soldLine('State', soldTo.state)}
                ${soldLine('Zip', soldTo.zip)}
                ${soldLine('Date Sold', soldTo.dateSold)}
              </div>`
            : ''
        }
      </div>
      <div class="subject">
        <div class="line"><strong>Name:</strong> <span class="val">${escapeHtml(fullName)}</span></div>
        <div class="two">
          <div><strong>Sex:</strong> <span class="val">${escapeHtml(formatSexLabel(rabbit.sex, rabbit.species))}</span></div>
          <div><strong>DOB:</strong> <span class="val">${escapeHtml(rabbit.dob || '')}</span></div>
        </div>
        <div class="two">
          <div><strong>Breed:</strong> <span class="val">${escapeHtml(rabbit.breed || '')}</span></div>
          <div><strong>Weight:</strong> <span class="val">${escapeHtml(rabbit.weightGrams ? formatWeight(rabbit.weightGrams, weightUnit) : '')}</span></div>
        </div>
        <div class="line"><strong>Color:</strong> <span class="val">${escapeHtml(rabbit.variety || '')}</span></div>
        <div class="two">
          <div><strong>Ear #:</strong> <span class="val">${escapeHtml(rabbit.tattoo || '')}</span></div>
          <div><strong>Reg #:</strong> <span class="val">${escapeHtml(rabbit.registrationNumber || '')}</span></div>
        </div>
        <div class="two">
          <div><strong>Legs:</strong> <span class="val">${escapeHtml(rabbit.legsCount ? String(rabbit.legsCount) : '')}</span></div>
          <div><strong>GC #:</strong> <span class="val">${escapeHtml(rabbit.gcNumber || '')}</span></div>
        </div>
        ${showGenotype && rabbit.genotype ? `<div class="line"><strong>Genotype:</strong> <span class="mono">${escapeHtml(rabbit.genotype)}</span></div>` : ''}
      </div>
      <div class="cert">
        <div><strong>I hereby certify that this pedigree is correct to the best of my knowledge and belief.</strong></div>
        ${showSignature ? `<div class="sig-line"><span>Signed:</span><span class="sig-rule"></span></div>` : ''}
      </div>
    </div>

    <div class="col2">
      ${renderClassicBox('Sire', sire, 'sire', false)}
      <div class="center-logo">${centerEmblemHtml}</div>
      ${renderClassicBox('Dam', dam, 'dam', false)}
    </div>

    <div class="col3">
      ${gNodes.map((g) => renderClassicBox(g.label, g.node, g.role, false)).join('')}
    </div>

    <div class="col4">
      ${ggNodes.map((gg) => renderClassicBox(gg.label, gg.node, gg.role, true)).join('')}
    </div>
  </div>
</div>
</body>
</html>`;
}

function buildModernBannerHtml(params: {
  rabbit: Rabbit;
  tree: PedigreeNode;
  analysis?: PedigreeAnalysis | null;
  generations: number;
  weightUnit: WeightUnit;
  theme: PedigreeTheme;
  rabbitry?: RabbitryHeaderInfo | null;
  breederDisplay: string;
  showBreederOnCards: boolean;
  showGenotype: boolean;
  showSignature: boolean;
}): string {
  const { rabbit, tree, analysis, generations, weightUnit, theme, rabbitry, breederDisplay, showBreederOnCards, showGenotype, showSignature } = params;
  const maxCols = Math.min(8, Math.max(2, generations));
  type Slot = { node: PedigreeNode | null; role: 'root' | 'sire' | 'dam' };
  const columns: Slot[][] = [[{ node: tree, role: 'root' }]];
  for (let g = 1; g < maxCols; g++) {
    const next: Slot[] = [];
    for (const s of columns[g - 1]) {
      next.push({ node: s.node?.sire ?? null, role: 'sire' });
      next.push({ node: s.node?.dam ?? null, role: 'dam' });
    }
    columns.push(next);
  }
  const genLabels = ['Subject', 'Parents (Gen 2)', 'Grandparents (Gen 3)', 'Great-Grandparents (Gen 4)', 'Gen 5', 'Gen 6', 'Gen 7', 'Gen 8'];
  const fullName = `${rabbit.prefix ? `${rabbit.prefix} ` : ''}${rabbit.name}`;
  const colsHtml = columns
    .map((slots, colIdx) => {
      const compact = colIdx >= 3;
      const cards = slots
        .map((slot) => {
          const accent = slot.role === 'sire' ? theme.sireAccent : slot.role === 'dam' ? theme.damAccent : theme.rootAccent;
          if (!slot.node) {
            return `<div class="card empty" style="border-left:4px solid ${accent};">Unknown ${slot.role === 'sire' ? 'Sire' : 'Dam'}</div>`;
          }
          const n = slot.node;
          const nName = `${n.prefix ? `${n.prefix} ` : ''}${n.name}`;
          const metaParts: string[] = [];
          if (n.dob && !compact) metaParts.push(`DOB: ${escapeHtml(n.dob)}`);
          if (n.weightGrams) metaParts.push(escapeHtml(formatWeight(n.weightGrams, weightUnit)));
          if (n.registrationNumber) metaParts.push(`Reg: ${escapeHtml(n.registrationNumber)}`);
          if (n.gcNumber) metaParts.push(`GC: ${escapeHtml(n.gcNumber)}`);
          if (n.legsCount) metaParts.push(`${n.legsCount} Leg${n.legsCount > 1 ? 's' : ''}`);
          return `<div class="card${compact ? ' compact' : ''}" style="border-left:4px solid ${accent};">
            <div class="row">
              <div>
                <div class="name">${escapeHtml(nName)}</div>
                <div class="sub">${escapeHtml(n.variety || n.breed || '—')}</div>
              </div>
              ${n.tattoo ? `<span class="badge">${escapeHtml(n.tattoo)}</span>` : ''}
            </div>
            ${showBreederOnCards && n.breederName ? `<div class="breeder">Breeder: <strong>${escapeHtml(n.breederName)}</strong></div>` : ''}
            ${metaParts.length ? `<div class="meta">${metaParts.join(' &bull; ')}</div>` : ''}
            ${showGenotype && !compact && n.genotype ? `<div class="geno">${escapeHtml(n.genotype)}</div>` : ''}
          </div>`;
        })
        .join('');
      return `<div class="col"><div class="col-label">${genLabels[colIdx] || `Gen ${colIdx + 1}`}</div><div class="slots">${cards}</div></div>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(fullName)} — Official Rabbit Pedigree</title>
<style>
  @page { size: landscape; margin: 0.4in; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; padding: 20px; background: #f3f2ee; font-family: ${theme.fontFamily}; color: ${theme.cardText}; }
  .sheet { max-width: 1200px; margin: 0 auto; background: ${theme.pageBg}; border: ${theme.borderStyle === 'double' ? '6px double' : '2px solid'} ${theme.borderOuter}; border-radius: 16px; overflow: hidden; }
  .header { background: ${theme.headerBg}; color: ${theme.headerText}; padding: 18px 24px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  .kicker { font-size: 10px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: ${theme.headerSubtext}; }
  .rname { font-size: 22px; font-weight: 800; margin: 2px 0; }
  .rsub { font-size: 12px; color: ${theme.headerSubtext}; }
  .subject-bar { padding: 14px 24px; border-bottom: 1px solid ${theme.footerBorder}; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; font-size: 12px; }
  .tree { display: flex; gap: 10px; padding: 16px 20px; }
  .col { flex: 1; min-width: 170px; display: flex; flex-direction: column; }
  .col-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: ${theme.genLabelColor}; margin-bottom: 8px; }
  .slots { flex: 1; display: flex; flex-direction: column; justify-content: space-around; gap: 7px; }
  .card { background: ${theme.cardBg}; border: 1px solid ${theme.cardBorder}; border-radius: 10px; padding: 8px 10px; }
  .card.compact { padding: 6px 8px; }
  .card.empty { border-style: dashed; color: #9ca3af; font-size: 11px; }
  .row { display: flex; justify-content: space-between; gap: 6px; align-items: flex-start; }
  .name { font-size: 12px; font-weight: 700; color: ${theme.cardText}; }
  .sub { font-size: 10px; color: ${theme.cardMuted}; }
  .badge { font-family: monospace; font-size: 10px; padding: 1px 6px; border-radius: 4px; background: ${theme.badgeBg}; color: ${theme.badgeText}; white-space: nowrap; }
  .breeder { font-size: 10px; color: ${theme.cardMuted}; margin-top: 2px; }
  .meta { font-size: 10px; color: ${theme.cardMuted}; margin-top: 3px; }
  .geno { font-family: monospace; font-size: 10px; background: ${theme.badgeBg}; color: ${theme.badgeText}; display: inline-block; padding: 1px 6px; border-radius: 4px; margin-top: 3px; }
  .footer { padding: 14px 24px; border-top: 1px solid ${theme.footerBorder}; display: flex; justify-content: space-between; align-items: flex-end; font-size: 11px; color: ${theme.cardMuted}; }
  .sig { border-top: 1px solid ${theme.cardMuted}; padding-top: 4px; min-width: 240px; text-align: center; }
  @media print { body { padding: 0; background: #fff; } .sheet { max-width: none; border-radius: 0; } }
</style>
</head>
<body>
<div class="sheet" style="position:relative;background:${theme.pageBgCss || theme.pageBg};">
  ${renderPedigreeArtHtml(theme)}
  <div class="header" style="position:relative;z-index:2;">
    <div>
      <div class="kicker">Official Rabbit Pedigree Certificate &bull; ${escapeHtml(theme.name)}</div>
      <div class="rname">${escapeHtml(rabbitry?.name || 'RabbitTree Rabbitry')}</div>
      <div class="rsub">${escapeHtml([rabbitry?.ownerName, rabbitry?.location, rabbitry?.arbaNumber ? `ARBA #${rabbitry.arbaNumber}` : '', rabbitry?.email].filter(Boolean).join(' • '))}</div>
    </div>
    <div style="text-align:right;font-size:12px;">
      <div><strong>${escapeHtml(fullName)}</strong></div>
      <div class="rsub">${escapeHtml([rabbit.breed, rabbit.variety, rabbit.sex].filter(Boolean).join(' • '))}</div>
      ${breederDisplay ? `<div class="rsub">Breeder: <strong>${escapeHtml(breederDisplay)}</strong></div>` : ''}
    </div>
  </div>
  <div class="subject-bar">
    <div>
      ${rabbit.tattoo ? `<strong>Ear #:</strong> ${escapeHtml(rabbit.tattoo)} &nbsp;&bull;&nbsp; ` : ''}
      ${rabbit.dob ? `<strong>DOB:</strong> ${escapeHtml(rabbit.dob)} &nbsp;&bull;&nbsp; ` : ''}
      ${rabbit.weightGrams ? `<strong>Weight:</strong> ${escapeHtml(formatWeight(rabbit.weightGrams, weightUnit))} &nbsp;&bull;&nbsp; ` : ''}
      ${rabbit.registrationNumber ? `<strong>Reg #:</strong> ${escapeHtml(rabbit.registrationNumber)} &nbsp;&bull;&nbsp; ` : ''}
      ${rabbit.gcNumber ? `<strong>GC #:</strong> ${escapeHtml(rabbit.gcNumber)}` : ''}
    </div>
    <div>
      ${analysis ? `<strong>Wright COI:</strong> ${analysis.coiPercent}% &nbsp;&bull;&nbsp; <strong>4-Gen Complete:</strong> ${analysis.completenessPercent}%` : ''}
    </div>
  </div>
  <div class="tree">${colsHtml}</div>
  <div class="footer">
    <div>
      <div>I hereby certify that this pedigree is true and accurate to the best of my knowledge.</div>
      <div>Issued via RabbitTree on ${new Date().toISOString().slice(0, 10)}${breederDisplay ? ` &bull; Breeder: ${escapeHtml(breederDisplay)}` : ''}</div>
    </div>
    ${showSignature ? `<div class="sig">Breeder / Rabbitry Signature</div>` : ''}
  </div>
</div>
</body>
</html>`;
}

export function PedigreeCertificate({
  rabbit,
  tree,
  analysis,
  generations,
  weightUnit = 'lbs_oz',
  rabbitry,
  readOnly = false,
  onAddParent,
  onBeforePrint,
}: PedigreeCertificateProps) {
  const { openPrint, printing, printError, printStatus } = usePrintPage('RabbitTree pedigree certificate');
  const [exportOverrides, setExportOverrides] = useState<{
    rabbitId: string; layout?: PedigreeLayoutStyle; theme?: PedigreeThemeId;
  } | null>(null);
  const overrides = exportOverrides?.rabbitId === rabbit.id ? exportOverrides : null;
  const defaultLayout = isPedigreeLayoutStyle(rabbitry?.certificateLayoutStyle)
    ? rabbitry.certificateLayoutStyle : DEFAULT_CERTIFICATE_LAYOUT;
  const defaultTheme = isPedigreeThemeId(rabbitry?.certificateThemeId)
    ? rabbitry.certificateThemeId : DEFAULT_CERTIFICATE_THEME;
  const layoutStyle = overrides?.layout ?? defaultLayout;
  const themeId = overrides?.theme ?? defaultTheme;
  const hasOverride = layoutStyle !== defaultLayout || themeId !== defaultTheme;
  const [themeCategory, setThemeCategory] = useState<'all' | PedigreeThemeCategory>('all');
  const [customEmblems, setCustomEmblems] = useState<CustomEmblemItem[]>(() => {
    try {
      const raw = localStorage.getItem('rabbittree_pedigree_custom_emblems');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore malformed storage
    }
    const legacy = localStorage.getItem('rabbittree_pedigree_custom_logo');
    if (legacy) {
      return [{ id: 'custom-legacy', name: 'My Design', dataUrl: legacy }];
    }
    return [];
  });
  const [placedEmblems, setPlacedEmblems] = useState<PlacedEmblem[]>(() => {
    try {
      const raw = localStorage.getItem('rabbittree_pedigree_placed_emblems');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    // Migrate legacy single-emblem settings seamlessly
    const legacyEmblem = localStorage.getItem('rabbittree_pedigree_emblem') as PedigreeEmblemId | null;
    if (legacyEmblem === 'none') return [];
    const initialEmblemId: Exclude<PedigreeEmblemId, 'none'> =
      legacyEmblem && PEDIGREE_EMBLEMS.some((e) => e.id === legacyEmblem)
        ? legacyEmblem
        : rabbitry?.avatarUrl
          ? 'custom_logo'
          : 'mountain';
    const legacySize = Number(localStorage.getItem('rabbittree_pedigree_emblem_size'));
    const size = Number.isFinite(legacySize) && legacySize >= 40 && legacySize <= 1200 ? legacySize : 170;
    let x = 0;
    let y = 0;
    try {
      const rawPos = localStorage.getItem('rabbittree_pedigree_emblem_pos');
      if (rawPos) {
        const p = JSON.parse(rawPos);
        if (typeof p?.x === 'number') x = p.x;
        if (typeof p?.y === 'number') y = p.y;
      }
    } catch {
      // ignore
    }
    const legacyCustomId = localStorage.getItem('rabbittree_pedigree_active_custom_emblem') || undefined;
    return [
      {
        instanceId: 'emb-initial',
        emblemId: initialEmblemId,
        customEmblemId: initialEmblemId === 'custom_logo' ? legacyCustomId : undefined,
        size,
        x,
        y,
      },
    ];
  });
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [draggingInstanceId, setDraggingInstanceId] = useState<string | null>(null);
  const dragOriginRef = useRef<{
    instanceId: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origSize: number;
  } | null>(null);
  const [showPhoto, setShowPhoto] = useState(true);
  const [showBreederOnCards, setShowBreederOnCards] = useState(true);
  const [showGenotype, setShowGenotype] = useState(false);
  const [showSignature, setShowSignature] = useState(true);
  const [showWatermark, setShowWatermark] = useState(true);
  const [showSoldTo, setShowSoldTo] = useState(true);
  const [showSoldToEditor, setShowSoldToEditor] = useState(false);
  const [soldTo, setSoldTo] = useState<SoldToInfo>({
    name: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    dateSold: '',
  });
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  const theme = getPedigreeTheme(themeId);
  const fullName = `${rabbit.prefix ? `${rabbit.prefix} ` : ''}${rabbit.name}`;
  const rabbitryName = rabbitry?.name || (rabbit.species === 'cavy' ? 'RabbitTree Caviary' : 'RabbitTree Rabbitry');
  const breederDisplay = rabbit.breederName || rabbitry?.name || rabbitry?.ownerName || '';
  const defaultLogoUrl = rabbitry?.avatarUrl ? apiUrl(rabbitry.avatarUrl) : null;
  const selectedEmblem =
    placedEmblems.find((e) => e.instanceId === selectedInstanceId) || placedEmblems[placedEmblems.length - 1] || null;
  const resolvedHeaderLogoUrl =
    (placedEmblems.find((e) => e.emblemId === 'custom_logo')?.customEmblemId
      ? customEmblems.find((c) => c.id === placedEmblems.find((e) => e.emblemId === 'custom_logo')?.customEmblemId)?.dataUrl
      : customEmblems[0]?.dataUrl) || defaultLogoUrl;

  function selectLayout(next: PedigreeLayoutStyle) {
    setExportOverrides({ ...overrides, rabbitId: rabbit.id, layout: next === defaultLayout ? undefined : next });
  }

  function selectTheme(id: PedigreeThemeId) {
    setExportOverrides({ ...overrides, rabbitId: rabbit.id, theme: id === defaultTheme ? undefined : id });
  }

  function persistPlacedEmblems(next: PlacedEmblem[]) {
    setPlacedEmblems(next);
    try {
      localStorage.setItem('rabbittree_pedigree_placed_emblems', JSON.stringify(next));
    } catch {
      // Ignore storage quota overflow
    }
  }

  function persistCustomEmblems(next: CustomEmblemItem[]) {
    setCustomEmblems(next);
    try {
      localStorage.setItem('rabbittree_pedigree_custom_emblems', JSON.stringify(next));
    } catch {
      // Ignore storage quota overflow; still kept in memory for current session
    }
  }

  function addPlacedEmblem(emblemId: Exclude<PedigreeEmblemId, 'none'>, customEmblemId?: string) {
    const count = placedEmblems.length;
    const offsetX = count === 0 ? 0 : ((count % 5) - 2) * 28;
    const offsetY = count === 0 ? 0 : ((count % 4) - 1) * 22;
    const nextInst: PlacedEmblem = {
      instanceId: `emb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emblemId,
      customEmblemId,
      size: count === 0 ? 170 : 120,
      x: offsetX,
      y: offsetY,
    };
    persistPlacedEmblems([...placedEmblems, nextInst]);
    setSelectedInstanceId(nextInst.instanceId);
  }

  function duplicatePlacedEmblem(instanceId: string) {
    const source = placedEmblems.find((e) => e.instanceId === instanceId);
    if (!source) return;
    const copy: PlacedEmblem = {
      ...source,
      instanceId: `emb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: Math.min(420, source.x + 26),
      y: Math.min(280, source.y + 20),
    };
    persistPlacedEmblems([...placedEmblems, copy]);
    setSelectedInstanceId(copy.instanceId);
  }

  function updatePlacedEmblem(instanceId: string, patch: Partial<Pick<PlacedEmblem, 'size' | 'x' | 'y'>>) {
    const next = placedEmblems.map((item) => {
      if (item.instanceId !== instanceId) return item;
      return {
        ...item,
        size: patch.size !== undefined ? Math.max(40, Math.min(1200, Math.round(patch.size))) : item.size,
        x: patch.x !== undefined ? Math.max(-500, Math.min(500, Math.round(patch.x))) : item.x,
        y: patch.y !== undefined ? Math.max(-360, Math.min(360, Math.round(patch.y))) : item.y,
      };
    });
    persistPlacedEmblems(next);
  }

  function removePlacedEmblem(instanceId: string) {
    const next = placedEmblems.filter((e) => e.instanceId !== instanceId);
    persistPlacedEmblems(next);
    if (selectedInstanceId === instanceId) {
      setSelectedInstanceId(next[next.length - 1]?.instanceId || null);
    }
  }

  function clearAllPlacedEmblems() {
    persistPlacedEmblems([]);
    setSelectedInstanceId(null);
  }

  function handleUploadLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 22) || 'Custom Design';
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const item: CustomEmblemItem = {
        id: `custom-${Date.now()}`,
        name: cleanName,
        dataUrl,
      };
      const next = [...customEmblems, item];
      persistCustomEmblems(next);
      addPlacedEmblem('custom_logo', item.id);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function removeCustomEmblem(id: string) {
    const next = customEmblems.filter((c) => c.id !== id);
    persistCustomEmblems(next);
    persistPlacedEmblems(placedEmblems.filter((p) => p.customEmblemId !== id));
    if (next.length === 0) {
      localStorage.removeItem('rabbittree_pedigree_custom_logo');
    }
  }

  function startEmblemDrag(e: React.PointerEvent, inst: PlacedEmblem, mode: 'move' | 'resize') {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedInstanceId(inst.instanceId);
    setDraggingInstanceId(inst.instanceId);
    dragOriginRef.current = {
      instanceId: inst.instanceId,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: inst.x,
      origY: inst.y,
      origSize: inst.size,
    };
  }

  function moveEmblemDrag(e: React.PointerEvent) {
    const origin = dragOriginRef.current;
    if (!origin) return;
    e.preventDefault();
    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;
    if (origin.mode === 'move') {
      updatePlacedEmblem(origin.instanceId, { x: origin.origX + dx, y: origin.origY + dy });
    } else {
      updatePlacedEmblem(origin.instanceId, { size: origin.origSize + Math.max(dx, dy) });
    }
  }

  function endEmblemDrag(e: React.PointerEvent) {
    if (!dragOriginRef.current) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragOriginRef.current = null;
    setDraggingInstanceId(null);
  }

  function handleExportHtml() {
    const html =
      layoutStyle === 'classic_sheet'
        ? buildClassicSheetHtml({
            rabbit,
            tree,
            weightUnit,
            theme,
            rabbitry,
            placedEmblems,
            customEmblems,
            defaultLogoUrl,
            showSoldTo,
            soldTo,
            showWatermark,
            showGenotype,
            showSignature,
          })
        : buildModernBannerHtml({
            rabbit,
            tree,
            analysis,
            generations,
            weightUnit,
            theme,
            rabbitry,
            breederDisplay,
            showBreederOnCards,
            showGenotype,
            showSignature,
          });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rabbit.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pedigree-${theme.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Extract 4-gen ancestors for Classic ARBA Sheet
  const sire = tree.sire ?? null;
  const dam = tree.dam ?? null;
  const grandparents: Array<{
    label: string;
    role: 'sire' | 'dam';
    node: PedigreeNode | null;
    childId: string | null;
  }> = [
    { label: 'G. Sire', role: 'sire', node: sire?.sire ?? null, childId: sire?.id ?? null },
    { label: 'G. Dam', role: 'dam', node: sire?.dam ?? null, childId: sire?.id ?? null },
    { label: 'G. Sire', role: 'sire', node: dam?.sire ?? null, childId: dam?.id ?? null },
    { label: 'G. Dam', role: 'dam', node: dam?.dam ?? null, childId: dam?.id ?? null },
  ];
  const greatGrandparents: Array<{
    label: string;
    role: 'sire' | 'dam';
    node: PedigreeNode | null;
    childId: string | null;
  }> = [
    { label: 'G. G. Sire', role: 'sire', node: grandparents[0].node?.sire ?? null, childId: grandparents[0].node?.id ?? null },
    { label: 'G. G. Dam', role: 'dam', node: grandparents[0].node?.dam ?? null, childId: grandparents[0].node?.id ?? null },
    { label: 'G. G. Sire', role: 'sire', node: grandparents[1].node?.sire ?? null, childId: grandparents[1].node?.id ?? null },
    { label: 'G. G. Dam', role: 'dam', node: grandparents[1].node?.dam ?? null, childId: grandparents[1].node?.id ?? null },
    { label: 'G. G. Sire', role: 'sire', node: grandparents[2].node?.sire ?? null, childId: grandparents[2].node?.id ?? null },
    { label: 'G. G. Dam', role: 'dam', node: grandparents[2].node?.dam ?? null, childId: grandparents[2].node?.id ?? null },
    { label: 'G. G. Sire', role: 'sire', node: grandparents[3].node?.sire ?? null, childId: grandparents[3].node?.id ?? null },
    { label: 'G. G. Dam', role: 'dam', node: grandparents[3].node?.dam ?? null, childId: grandparents[3].node?.id ?? null },
  ];

  const contactLines = [
    rabbitry?.website,
    rabbitry?.email,
    [rabbitry?.location, rabbitry?.phone].filter(Boolean).join(' • '),
  ].filter(Boolean) as string[];

  function renderClassicAncestorBox(params: {
    label: string;
    node: PedigreeNode | null;
    role: 'sire' | 'dam';
    childId: string | null;
    compact?: boolean;
  }) {
    const { label, node, role, childId, compact = false } = params;
    const bg = role === 'sire' ? theme.sireCardBg : theme.damCardBg;
    const border = role === 'sire' ? theme.sireCardBorder : theme.damCardBorder;
    const canAdd = !readOnly && !node && Boolean(childId && onAddParent);

    return (
      <div
        className={`relative border text-left ${compact ? 'px-2 py-1 text-[9.5px] leading-[1.22]' : 'px-2.5 py-1.5 text-[10.5px] leading-[1.32]'}`}
        style={{ backgroundColor: bg, borderColor: border, color: theme.cardText }}
      >
        <div className="flex items-center justify-between gap-1 truncate">
          <div className="truncate">
            <strong>{label}:</strong>{' '}
            <span className={node ? 'underline' : 'opacity-60'}>
              {node ? nodeFullName(node) : ''}
            </span>
          </div>
          {canAdd && (
            <button
              type="button"
              onClick={(event) => onAddParent!(childId!, role, event.currentTarget)}
              className="no-print inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/80 hover:bg-white text-[9px] font-bold text-[#1B4332] border border-black/15 cursor-pointer shrink-0"
            >
              <Plus className="w-2.5 h-2.5" /> Add
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div className="truncate">
            <strong>Breed:</strong> <span className="underline">{node?.breed || ''}</span>
          </div>
          <div className="truncate">
            <strong>Weight:</strong>{' '}
            <span className="underline">
              {node?.weightGrams ? formatWeight(node.weightGrams, weightUnit) : ''}
            </span>
          </div>
        </div>
        <div className="truncate">
          <strong>Color:</strong> <span className="underline">{node?.variety || ''}</span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div className="truncate">
            <strong>Ear #:</strong> <span className="underline">{node?.tattoo || ''}</span>
          </div>
          <div className="truncate">
            <strong>Reg #:</strong> <span className="underline">{node?.registrationNumber || ''}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div className="truncate">
            <strong>Legs:</strong>{' '}
            <span className="underline">{node?.legsCount ? String(node.legsCount) : ''}</span>
          </div>
          <div className="truncate">
            <strong>GC #:</strong> <span className="underline">{node?.gcNumber || ''}</span>
          </div>
        </div>
        <div className="truncate">
          <strong>DOB:</strong> <span className="underline">{node?.dob || ''}</span>
        </div>
        {showGenotype && !compact && node?.genotype && (
          <div className="truncate">
            <strong>Genotype:</strong> <span className="font-mono text-[9.5px]">{node.genotype}</span>
          </div>
        )}
        {showBreederOnCards && !compact && node?.breederName && (
          <div className="truncate">
            <strong>Breeder:</strong> <span>{node.breederName}</span>
          </div>
        )}
      </div>
    );
  }

  function renderPlacedEmblems() {
    if (placedEmblems.length === 0) return null;

    return placedEmblems.map((inst) => {
      const isSelected = selectedEmblem?.instanceId === inst.instanceId;
      const isDragging = draggingInstanceId === inst.instanceId;

      let visual: React.ReactNode = null;
      if (inst.emblemId === 'custom_logo') {
        const customItem = inst.customEmblemId
          ? customEmblems.find((c) => c.id === inst.customEmblemId)
          : customEmblems[0];
        const imgUrl = customItem?.dataUrl || defaultLogoUrl;
        if (imgUrl) {
          visual = (
            <img
              src={imgUrl}
              alt={customItem?.name || rabbitryName}
              draggable={false}
              style={{ width: `${inst.size}px`, maxWidth: 'none', maxHeight: `${inst.size}px` }}
              className="object-contain mx-auto pointer-events-none select-none shrink-0"
            />
          );
        } else {
          if (readOnly) return null;
          visual = (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                logoFileInputRef.current?.click();
              }}
              className="no-print flex flex-col items-center justify-center gap-1 px-3 py-4 rounded-xl border-2 border-dashed border-stone-300 hover:border-[#1B4332] text-stone-500 hover:text-[#1B4332] bg-white/80 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span className="text-[10px] font-bold">Upload Design</span>
            </button>
          );
        }
      } else {
        visual = (
          <div className="pointer-events-none select-none">
            <PedigreeEmblem
              emblemId={inst.emblemId}
              rabbitryName={rabbitryName}
              accentColor={theme.accentColor}
              width={inst.size}
            />
          </div>
        );
      }

      return (
        <div
          key={inst.instanceId}
          onPointerDown={(e) => startEmblemDrag(e, inst, 'move')}
          onPointerMove={moveEmblemDrag}
          onPointerUp={endEmblemDrag}
          onPointerCancel={endEmblemDrag}
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 'max-content',
            maxWidth: 'none',
            transform: `translate(calc(-50% + ${inst.x}px), calc(-50% + ${inst.y}px))`,
            touchAction: readOnly ? undefined : 'none',
            zIndex: isSelected ? 30 : 20,
          }}
          className={`inline-flex items-center justify-center group ${
            readOnly
              ? ''
              : isDragging
                ? 'cursor-grabbing ring-2 ring-[#1B4332] rounded-xl bg-white/30'
                : isSelected
                  ? 'cursor-grab ring-2 ring-dashed ring-[#1B4332]/75 rounded-xl'
                  : 'cursor-grab hover:ring-2 hover:ring-dashed hover:ring-[#1B4332]/50 rounded-xl transition-shadow'
          }`}
          title={readOnly ? undefined : 'Click to select · Drag to move · Corner handle to resize'}
        >
          {visual}
          {!readOnly && (
            <>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  duplicatePlacedEmblem(inst.instanceId);
                }}
                title="Duplicate this emblem"
                className={`no-print ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100'} transition-opacity absolute -top-2.5 -left-2.5 w-5 h-5 rounded-full bg-white text-[#1B4332] border border-[#1B4332] shadow flex items-center justify-center cursor-pointer hover:bg-[#EDF6F0]`}
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  removePlacedEmblem(inst.instanceId);
                }}
                title="Remove this emblem"
                className={`no-print ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100'} transition-opacity absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-white text-red-600 border border-red-300 shadow flex items-center justify-center cursor-pointer hover:bg-red-50`}
              >
                <X className="w-3 h-3" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => startEmblemDrag(e, inst, 'resize')}
                onPointerMove={moveEmblemDrag}
                onPointerUp={endEmblemDrag}
                onPointerCancel={endEmblemDrag}
                title="Drag corner to resize emblem"
                tabIndex={-1}
                className={`no-print ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-[#1B4332] text-white border-2 border-white shadow flex items-center justify-center cursor-nwse-resize text-[10px] font-bold`}
              >
                ↘
              </button>
            </>
          )}
        </div>
      );
    });
  }

  return (
    <div className="space-y-4">
      {/* Hidden file input for custom logo upload */}
      <input
        ref={logoFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadLogo}
        className="hidden"
      />

      {/* Pedigree Template, Logo/Emblem & Export Controls (Hidden in Print) */}
      <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C241E]">
              <Palette className="w-4 h-4 text-[#1B4332]" /> Pedigree Template &amp; Logo Studio
            </div>
            {/* Layout Style Switcher */}
            <div className="inline-flex rounded-xl bg-stone-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => selectLayout('classic_sheet')}
                aria-pressed={layoutStyle === 'classic_sheet'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  layoutStyle === 'classic_sheet' ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                }`}
              >
                <LayoutGrid className="w-3 h-3" /> Classic ARBA Sheet
              </button>
              <button
                type="button"
                onClick={() => selectLayout('modern_banner')}
                aria-pressed={layoutStyle === 'modern_banner'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  layoutStyle === 'modern_banner' ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                }`}
              >
                Modern Tree ({generations}-Gen)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" /> Export Styled HTML
            </button>
            <button
              type="button"
              onClick={() => void openPrint(onBeforePrint)}
              disabled={printing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print / Save PDF
            </button>
          </div>
        </div>

        {printError && <p role="alert" className="no-print text-sm text-red-700">{printError}</p>}
        {printStatus && <p role="status" className="no-print text-sm text-stone-600">{printStatus}</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
          <p>{readOnly
            ? 'Style changes apply only to this preview and exports from it.'
            : 'Style changes apply only to this preview and exports from it. Set defaults for all devices in Workspace Settings.'}</p>
          <button
            type="button"
            onClick={() => setExportOverrides(null)}
            disabled={!hasOverride}
            className="rounded-lg border border-stone-300 px-2.5 py-1 font-semibold text-[#1B4332] disabled:opacity-50"
          >
            {readOnly ? 'Reset preview style' : 'Use workspace defaults'}
          </button>
        </div>

        {/* Compact Numbered Pedigree Designs Picker (1..29) */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Design ({PEDIGREE_THEMES.length})
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332] text-[11px] font-bold">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/15"
                  style={{ background: theme.pageBgCss || theme.swatchBg }}
                />
                #{theme.number} · {theme.name}
              </span>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 text-[10.5px] font-semibold">
              {(
                [
                  { id: 'all', label: `All (${PEDIGREE_THEMES.length})` },
                  { id: 'classic', label: 'Classic' },
                  { id: 'watercolor', label: 'Watercolor' },
                  { id: 'drawing', label: 'Drawings' },
                  { id: 'ornate', label: 'Ornate' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setThemeCategory(cat.id)}
                  className={`px-2 py-0.5 rounded-full cursor-pointer transition ${
                    themeCategory === cat.id
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PEDIGREE_THEMES.filter((t) => themeCategory === 'all' || t.category === themeCategory).map((t) => {
              const active = t.id === theme.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTheme(t.id)}
                  aria-label={t.name}
                  aria-pressed={active}
                  title={`#${t.number} ${t.name} — ${t.tagline}`}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'border-[#1B4332] ring-2 ring-[#1B4332]/25 bg-[#EDF6F0] text-[#1B4332]'
                      : 'border-stone-200 hover:border-stone-400 bg-white text-stone-700'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${t.swatchBg} 50%, ${t.swatchAccent} 50%)`,
                    }}
                  />
                  <span>{t.number}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Emblems & Custom Designs Picker (Add Unlimited + Duplicates) */}
        <div className="pt-2 border-t border-stone-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-[#1B4332]" /> Emblems &amp; Custom Designs
              <span className="px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-600 font-bold normal-case">
                {placedEmblems.length} on pedigree
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedEmblem && (
                <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-50 border border-stone-200 text-[11px] text-stone-700">
                  {(readOnly || layoutStyle !== 'classic_sheet') && (
                    <label className="inline-flex items-center gap-1.5">
                      <span className="font-semibold text-stone-500">Selected size</span>
                      <input
                        type="range"
                        min={40}
                        max={1200}
                        step={5}
                        value={selectedEmblem.size}
                        onChange={(event) => updatePlacedEmblem(selectedEmblem.instanceId, { size: Number(event.target.value) })}
                        className="w-24 accent-[#1B4332] cursor-pointer"
                      />
                      <span className="font-mono text-[10.5px] font-bold">{selectedEmblem.size}px</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => duplicatePlacedEmblem(selectedEmblem.instanceId)}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-stone-200 hover:bg-[#EDF6F0] hover:text-[#1B4332] text-[10px] font-bold text-stone-700 cursor-pointer"
                    title="Duplicate selected emblem"
                  >
                    <Copy className="w-2.5 h-2.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePlacedEmblem(selectedEmblem.instanceId, { x: 0, y: 0, size: 170 })}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-stone-200 hover:bg-stone-100 text-[10px] font-bold text-stone-600 cursor-pointer"
                    title="Center and reset size of selected emblem"
                  >
                    <RotateCcw className="w-2.5 h-2.5" /> Center
                  </button>
                  <button
                    type="button"
                    onClick={() => removePlacedEmblem(selectedEmblem.instanceId)}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-red-200 hover:bg-red-50 text-[10px] font-bold text-red-600 cursor-pointer"
                    title="Remove selected emblem"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              {placedEmblems.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllPlacedEmblems}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-100 hover:bg-red-50 hover:text-red-600 text-stone-600 text-[11px] font-semibold cursor-pointer"
                >
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={() => logoFileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF6F0] hover:bg-[#D8F3DC] text-[#1B4332] text-[11px] font-bold cursor-pointer"
              >
                <Upload className="w-3 h-3" /> Upload Custom Design
              </button>
            </div>
          </div>

          {!readOnly && layoutStyle === 'classic_sheet' && selectedEmblem && (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-stone-700">
                Select placed emblem
                <select
                  value={selectedEmblem.instanceId}
                  onChange={(event) => setSelectedInstanceId(event.target.value)}
                  className="min-h-10 w-full rounded-lg border border-stone-300 bg-white px-2 text-base text-stone-900 sm:w-64 sm:text-sm"
                >
                  {placedEmblems.map((emblem, index) => {
                    const customName = emblem.customEmblemId && customEmblems.find((item) => item.id === emblem.customEmblemId)?.name;
                    const name = customName || PEDIGREE_EMBLEMS.find((preset) => preset.id === emblem.emblemId)?.name || 'Emblem';
                    return <option key={emblem.instanceId} value={emblem.instanceId}>{index + 1}. {name}</option>;
                  })}
                </select>
              </label>
              <EmblemPositionForm
                key={selectedEmblem.instanceId}
                placement={selectedEmblem}
                onApply={(position) => updatePlacedEmblem(selectedEmblem.instanceId, position)}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {PEDIGREE_EMBLEMS.filter((em) => em.id !== 'none').map((em) => {
              const countOnCanvas = placedEmblems.filter((p) => p.emblemId === em.id && !p.customEmblemId).length;
              return (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => addPlacedEmblem(em.id as Exclude<PedigreeEmblemId, 'none'>)}
                  title={`Click to add "${em.name}" to the pedigree (click again to add duplicates)`}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                    countOnCanvas > 0
                      ? 'border-[#1B4332] bg-[#EDF6F0]/70 text-[#1B4332]'
                      : 'border-stone-200 hover:border-stone-400 bg-white text-stone-700'
                  }`}
                >
                  <Plus className="w-3 h-3 shrink-0" />
                  {em.id === 'custom_logo' && <ImageIcon className="w-3 h-3 shrink-0" />}
                  <span>{em.name}</span>
                  {countOnCanvas > 0 && (
                    <span className="ml-0.5 px-1.5 py-0 rounded-full bg-[#1B4332] text-white text-[9.5px] font-bold">
                      {countOnCanvas}
                    </span>
                  )}
                </button>
              );
            })}

            {customEmblems.map((item) => {
              const countOnCanvas = placedEmblems.filter((p) => p.customEmblemId === item.id).length;
              return (
                <div
                  key={item.id}
                  className={`inline-flex items-center gap-1.5 pl-1.5 pr-1 py-0.5 rounded-lg border text-[11px] font-semibold transition ${
                    countOnCanvas > 0
                      ? 'border-[#1B4332] bg-[#EDF6F0] text-[#1B4332]'
                      : 'border-stone-200 hover:border-stone-400 bg-white text-stone-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => addPlacedEmblem('custom_logo', item.id)}
                    title={`Click to add "${item.name}" to the pedigree (click again for duplicates)`}
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <img
                      src={item.dataUrl}
                      alt={item.name}
                      className="w-4 h-4 rounded object-contain bg-white border border-stone-200"
                    />
                    <span className="max-w-[110px] truncate">{item.name}</span>
                    {countOnCanvas > 0 && (
                      <span className="px-1.5 py-0 rounded-full bg-[#1B4332] text-white text-[9.5px] font-bold">
                        {countOnCanvas}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeCustomEmblem(item.id)}
                    className="p-0.5 rounded hover:bg-red-100 text-stone-400 hover:text-red-600 cursor-pointer"
                    title="Delete uploaded design from library"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
          <p className="text-[10.5px] text-stone-500 flex items-center gap-1">
            <Move className="w-3 h-3 text-[#1B4332]" /> Click any emblem or custom design to add it (click multiple times for duplicates). Drag to move, use ↘ to resize, + to duplicate, or × to remove.
            {!readOnly && layoutStyle === 'classic_sheet' && selectedEmblem && ' Select a placed emblem above to set its position and size without dragging.'}
          </p>
        </div>

        {/* Display Toggles & Optional Sold-To Fill */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 text-xs text-stone-600">
          <div className="flex flex-wrap items-center gap-4">
            {layoutStyle === 'classic_sheet' && (
              <>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showSoldTo} onChange={(e) => setShowSoldTo(e.target.checked)} className="accent-[#1B4332]" />
                  Show Sold-To Block
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showWatermark} onChange={(e) => setShowWatermark(e.target.checked)} className="accent-[#1B4332]" />
                  Diagonal Watermark
                </label>
              </>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={showBreederOnCards} onChange={(e) => setShowBreederOnCards(e.target.checked)} className="accent-[#1B4332]" />
              Show Breeder on Cards
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={showGenotype} onChange={(e) => setShowGenotype(e.target.checked)} className="accent-[#1B4332]" />
              Show Genotypes
            </label>
            {layoutStyle === 'modern_banner' && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={showPhoto} onChange={(e) => setShowPhoto(e.target.checked)} className="accent-[#1B4332]" />
                Show Rabbit Photo
              </label>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={showSignature} onChange={(e) => setShowSignature(e.target.checked)} className="accent-[#1B4332]" />
              Signature Line
            </label>
          </div>

          {layoutStyle === 'classic_sheet' && showSoldTo && (
            <button
              type="button"
              onClick={() => setShowSoldToEditor((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" /> {showSoldToEditor ? 'Hide Buyer Info' : 'Fill Sold-To Buyer Info'}
            </button>
          )}
        </div>

        {/* Optional Sold-To Buyer Info Form */}
        {layoutStyle === 'classic_sheet' && showSoldTo && showSoldToEditor && (
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-stone-100">
            <input
              placeholder="Sold to (Buyer Name)"
              value={soldTo.name}
              onChange={(e) => setSoldTo({ ...soldTo, name: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs col-span-2"
            />
            <input
              placeholder="Street Address"
              value={soldTo.address}
              onChange={(e) => setSoldTo({ ...soldTo, address: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs col-span-2"
            />
            <input
              placeholder="City"
              value={soldTo.city}
              onChange={(e) => setSoldTo({ ...soldTo, city: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <input
                placeholder="State"
                value={soldTo.state}
                onChange={(e) => setSoldTo({ ...soldTo, state: e.target.value })}
                className="px-2 py-1.5 rounded-lg border border-stone-300 text-xs"
              />
              <input
                placeholder="Zip"
                value={soldTo.zip}
                onChange={(e) => setSoldTo({ ...soldTo, zip: e.target.value })}
                className="px-2 py-1.5 rounded-lg border border-stone-300 text-xs"
              />
            </div>
            <input
              type="date"
              value={soldTo.dateSold}
              onChange={(e) => setSoldTo({ ...soldTo, dateSold: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs col-span-2 sm:col-span-2"
            />
          </div>
        )}
      </div>

      {/* CERTIFICATE PREVIEW & PRINTABLE SHEET */}
      {layoutStyle === 'classic_sheet' ? (
        <div className="overflow-x-auto pb-1">
          <div
            className="relative min-w-[920px] rounded-xl overflow-hidden shadow-xs p-5 sm:p-6"
            style={{
              background: theme.pageBgCss || theme.pageBg,
              borderColor: theme.borderOuter,
              borderWidth: theme.borderStyle === 'double' ? '6px' : '2px',
              borderStyle: theme.borderStyle,
              fontFamily: theme.fontFamily,
              color: theme.cardText,
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }}
          >
            {/* Corner Filigree / Floral Vines & Line-Art Drawing Overlay */}
            <PedigreeArtOverlay theme={theme} />
            {/* Optional Diagonal Watermark */}
            {showWatermark && (
              <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0 overflow-hidden">
                <span
                  style={{
                    fontFamily: theme.titleFontFamily,
                    color: 'rgba(0, 0, 0, 0.085)',
                    transform: 'rotate(-30deg)',
                  }}
                  className="text-5xl sm:text-6xl font-bold whitespace-nowrap"
                >
                  © {rabbitryName}
                </span>
              </div>
            )}

            {/* Classic 4-Column ARBA Pedigree Grid */}
            <div className="relative z-10 grid grid-cols-[1.18fr_1fr_1fr_1fr] items-stretch">
              {/* Column 1: Rabbitry Header, Sold-To, Root Rabbit Box, Certification */}
              <div className="pr-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="text-center">
                    <div
                      className="text-2xl sm:text-[28px] font-bold leading-tight"
                      style={{ fontFamily: theme.titleFontFamily, color: theme.cardText }}
                    >
                      {rabbitryName}
                    </div>
                    {contactLines.length > 0 && (
                      <div className="text-[11px] leading-snug mt-1" style={{ color: theme.cardMuted }}>
                        {contactLines.map((line, i) => (
                          <div key={i} className="truncate">
                            {line}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {showSoldTo && (
                    <div className="text-[11.5px] leading-relaxed space-y-0.5 pt-1">
                      <div>
                        <strong>Sold to:</strong>{' '}
                        <span className="underline">{soldTo.name || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}</span>
                      </div>
                      <div>
                        <strong>Address:</strong>{' '}
                        <span className="underline">{soldTo.address || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}</span>
                      </div>
                      <div>
                        <strong>City:</strong>{' '}
                        <span className="underline">{soldTo.city || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}</span>
                      </div>
                      <div>
                        <strong>State:</strong>{' '}
                        <span className="underline">{soldTo.state || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}</span>
                      </div>
                      <div>
                        <strong>Zip:</strong>{' '}
                        <span className="underline">{soldTo.zip || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}</span>
                      </div>
                      <div>
                        <strong>Date Sold:</strong>{' '}
                        <span className="underline">{soldTo.dateSold || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Subject Rabbit Card */}
                <div
                  className="bg-white border px-2.5 py-2 text-[11px] leading-snug space-y-0.5"
                  style={{ borderColor: theme.cardBorder }}
                >
                  <div className="truncate">
                    <strong>Name:</strong> <span className="underline">{fullName}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <div className="truncate">
                      <strong>Sex:</strong> <span className="underline">{formatSexLabel(rabbit.sex, rabbit.species)}</span>
                    </div>
                    <div className="truncate">
                      <strong>DOB:</strong> <span className="underline">{rabbit.dob || ''}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <div className="truncate">
                      <strong>Breed:</strong> <span className="underline">{rabbit.breed || ''}</span>
                    </div>
                    <div className="truncate">
                      <strong>Weight:</strong>{' '}
                      <span className="underline">
                        {rabbit.weightGrams ? formatWeight(rabbit.weightGrams, weightUnit) : ''}
                      </span>
                    </div>
                  </div>
                  <div className="truncate">
                    <strong>Color:</strong> <span className="underline">{rabbit.variety || ''}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <div className="truncate">
                      <strong>Ear #:</strong> <span className="underline">{rabbit.tattoo || ''}</span>
                    </div>
                    <div className="truncate">
                      <strong>Reg #:</strong> <span className="underline">{rabbit.registrationNumber || ''}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <div className="truncate">
                      <strong>Legs:</strong>{' '}
                      <span className="underline">{rabbit.legsCount ? String(rabbit.legsCount) : ''}</span>
                    </div>
                    <div className="truncate">
                      <strong>GC #:</strong> <span className="underline">{rabbit.gcNumber || ''}</span>
                    </div>
                  </div>
                  {showGenotype && rabbit.genotype && (
                    <div className="truncate">
                      <strong>Genotype:</strong> <span className="font-mono text-[10px]">{rabbit.genotype}</span>
                    </div>
                  )}
                </div>

                {/* Certification & Signature Line */}
                <div className="text-[11px] leading-snug space-y-3 pt-2">
                  <div className="font-bold">
                    I hereby certify that this pedigree is correct to the best of my knowledge and belief.
                  </div>
                  {showSignature && (
                    <div className="flex items-end gap-1.5 font-bold">
                      <span>Signed:</span>
                      <span
                        className="flex-1 border-b-2 h-3.5"
                        style={{ borderColor: theme.cardText }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Column 2: Sire + Center Spotlight Logo / Premade Emblem + Dam */}
              <div className="flex flex-col justify-between py-12">
                {renderClassicAncestorBox({
                  label: 'Sire',
                  node: sire,
                  role: 'sire',
                  childId: tree.id,
                })}

                <div className="relative my-auto py-4 px-2 flex items-center justify-center min-h-[145px] overflow-visible">
                  {renderPlacedEmblems()}
                </div>

                {renderClassicAncestorBox({
                  label: 'Dam',
                  node: dam,
                  role: 'dam',
                  childId: tree.id,
                })}
              </div>

              {/* Column 3: 4 Grandparents */}
              <div className="flex flex-col justify-around gap-2.5">
                {grandparents.map((gp, idx) => (
                  <div key={idx}>
                    {renderClassicAncestorBox({
                      label: gp.label,
                      node: gp.node,
                      role: gp.role,
                      childId: gp.childId,
                    })}
                  </div>
                ))}
              </div>

              {/* Column 4: 8 Great-Grandparents */}
              <div className="grid grid-rows-8">
                {greatGrandparents.map((ggp, idx) => (
                  <div key={idx} className="flex flex-col justify-center">
                    {renderClassicAncestorBox({
                      label: ggp.label,
                      node: ggp.node,
                      role: ggp.role,
                      childId: ggp.childId,
                      compact: true,
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Modern Banner Certificate (2–8 Generations Interactive Tree) */
        <div
          className="relative rounded-2xl overflow-hidden shadow-xs"
          style={{
            background: theme.pageBgCss || theme.pageBg,
            borderColor: theme.borderOuter,
            borderWidth: theme.borderStyle === 'double' ? '6px' : '2px',
            borderStyle: theme.borderStyle,
            fontFamily: theme.fontFamily,
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          <PedigreeArtOverlay theme={theme} />
          {/* Certificate Header */}
          <div
            className="relative z-10 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4"
            style={{ backgroundColor: theme.headerBg, color: theme.headerText }}
          >
            <div className="flex items-center gap-3.5">
              {resolvedHeaderLogoUrl ? (
                <img
                  src={resolvedHeaderLogoUrl}
                  alt={rabbitryName}
                  style={{
                    width: `${Math.max(72, Math.min(220, selectedEmblem?.size || 96))}px`,
                    height: `${Math.max(72, Math.min(220, selectedEmblem?.size || 96))}px`,
                  }}
                  className="rounded-xl object-contain bg-white/95 p-1.5 shrink-0"
                />
              ) : showPhoto && rabbit.photoUrl ? (
                <img
                  src={apiUrl(rabbit.photoUrl)}
                  alt={fullName}
                  className="w-14 h-14 rounded-xl object-cover border-2 border-white/40 shrink-0"
                />
              ) : null}
              <div>
                <div
                  className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: theme.headerSubtext }}
                >
                  {rabbit.species === 'cavy'
                    ? 'Official Cavy Pedigree Certificate'
                    : 'Official Rabbit Pedigree Certificate'}
                </div>
                <div className="text-xl font-extrabold leading-tight">{rabbitryName}</div>
                <div className="text-xs mt-0.5" style={{ color: theme.headerSubtext }}>
                  {[
                    rabbitry?.ownerName,
                    rabbitry?.location,
                    rabbitry?.rabbitreeNumber ? `RabbitTree ${rabbitry.rabbitreeNumber}` : '',
                    rabbitry?.arbaNumber ? `ARBA #${rabbitry.arbaNumber}` : '',
                    rabbitry?.email,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right text-xs space-y-0.5">
              <div className="font-extrabold text-sm">{fullName}</div>
              <div style={{ color: theme.headerSubtext }}>
                {[rabbit.breed, rabbit.variety, rabbit.sex].filter(Boolean).join(' • ')}
              </div>
              {breederDisplay && (
                <div style={{ color: theme.headerSubtext }}>
                  Breeder: <strong style={{ color: theme.headerText }}>{breederDisplay}</strong>
                </div>
              )}
            </div>
          </div>

          {/* Subject Quick Facts Strip */}
          <div
            className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b"
            style={{ borderColor: theme.footerBorder, color: theme.cardMuted }}
          >
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {rabbit.tattoo && (
                <span>
                  Ear #: <strong className="font-mono" style={{ color: theme.cardText }}>{rabbit.tattoo}</strong>
                </span>
              )}
              {rabbit.dob && (
                <span>
                  DOB: <strong style={{ color: theme.cardText }}>{rabbit.dob}</strong>
                </span>
              )}
              {rabbit.weightGrams ? (
                <span>
                  Weight: <strong style={{ color: theme.cardText }}>{formatWeight(rabbit.weightGrams, weightUnit)}</strong>
                </span>
              ) : null}
              {rabbit.registrationNumber && (
                <span>
                  Reg #: <strong style={{ color: theme.cardText }}>{rabbit.registrationNumber}</strong>
                </span>
              )}
              {rabbit.gcNumber && (
                <span>
                  GC #: <strong style={{ color: theme.accentColor }}>{rabbit.gcNumber}</strong>
                </span>
              )}
            </div>
            {analysis && (
              <div className="flex items-center gap-3">
                <span>
                  COI: <strong style={{ color: theme.cardText }}>{analysis.coiPercent}%</strong>
                </span>
                <span>
                  4-Gen Complete: <strong style={{ color: theme.cardText }}>{analysis.completenessPercent}%</strong>
                </span>
              </div>
            )}
          </div>

          {/* Interactive / Printable Pedigree Tree */}
          <div className="p-5">
            <PedigreeTree
              tree={tree}
              generations={generations}
              weightUnit={weightUnit}
              theme={theme}
              showBreeder={showBreederOnCards}
              showGenotype={showGenotype}
              readOnly={readOnly}
              onAddParent={onAddParent}
            />
          </div>

          {/* Certificate Certification Footer */}
          <div
            className="px-4 sm:px-6 py-3.5 border-t flex flex-wrap items-end justify-between gap-4 text-[11px]"
            style={{ borderColor: theme.footerBorder, color: theme.cardMuted }}
          >
            <div>
              <div>I hereby certify that this pedigree is true and accurate to the best of my knowledge.</div>
              <div className="mt-0.5">
                Generated via RabbitTree • {new Date().toISOString().slice(0, 10)}
                {breederDisplay ? ` • Breeder: ${breederDisplay}` : ''}
              </div>
            </div>
            {showSignature && (
              <div
                className="border-t pt-1 w-full sm:w-auto sm:min-w-[220px] text-center"
                style={{ borderColor: theme.cardMuted }}
              >
                Breeder / Rabbitry Signature
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
