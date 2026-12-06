import React, { useState } from 'react';
import { FileDown, Palette, Printer } from 'lucide-react';
import {
  formatWeight,
  getPedigreeTheme,
  PEDIGREE_THEMES,
  type PedigreeAnalysis,
  type PedigreeNode,
  type PedigreeTheme,
  type PedigreeThemeId,
  type Rabbit,
  type WeightUnit,
} from '@rabbittree/shared';
import { apiUrl } from '../lib/api';
import { PedigreeTree } from './PedigreeTree';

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
}

interface PedigreeCertificateProps {
  rabbit: Rabbit;
  tree: PedigreeNode;
  analysis?: PedigreeAnalysis | null;
  generations: number;
  weightUnit?: WeightUnit;
  rabbitry?: RabbitryHeaderInfo | null;
  readOnly?: boolean;
  onAddParent?: (childId: string, role: 'sire' | 'dam') => void;
  onBeforePrint?: () => void;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStandaloneHtml(params: {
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
<div class="sheet">
  <div class="header">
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
  const [themeId, setThemeId] = useState<PedigreeThemeId>(() => {
    const saved = localStorage.getItem('rabbittree_pedigree_theme') as PedigreeThemeId | null;
    return saved && PEDIGREE_THEMES.some((t) => t.id === saved) ? saved : 'classic_forest';
  });
  const [showPhoto, setShowPhoto] = useState(true);
  const [showBreederOnCards, setShowBreederOnCards] = useState(true);
  const [showGenotype, setShowGenotype] = useState(true);
  const [showSignature, setShowSignature] = useState(true);

  const theme = getPedigreeTheme(themeId);
  const fullName = `${rabbit.prefix ? `${rabbit.prefix} ` : ''}${rabbit.name}`;
  const breederDisplay = rabbit.breederName || rabbitry?.name || rabbitry?.ownerName || '';

  function selectTheme(id: PedigreeThemeId) {
    setThemeId(id);
    localStorage.setItem('rabbittree_pedigree_theme', id);
  }

  function handlePrint() {
    onBeforePrint?.();
    setTimeout(() => window.print(), 150);
  }

  function handleExportHtml() {
    const html = buildStandaloneHtml({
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

  return (
    <div className="space-y-4">
      {/* Theme Selector & Export Controls (Hidden in Print) */}
      <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C241E]">
            <Palette className="w-4 h-4 text-[#1B4332]" /> Pedigree Theme &amp; Export Style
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
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print / Save Themed PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {PEDIGREE_THEMES.map((t) => {
            const active = t.id === theme.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTheme(t.id)}
                className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20 bg-[#EDF6F0]/40'
                    : 'border-stone-200 hover:border-stone-400 bg-white'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: t.swatchBg }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: t.swatchAccent }}
                  />
                </div>
                <div className="text-[11px] font-bold text-[#1C241E] leading-tight">{t.name}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-stone-100 text-xs text-stone-600">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showBreederOnCards} onChange={(e) => setShowBreederOnCards(e.target.checked)} className="accent-[#1B4332]" />
            Show Breeder Name on Cards
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showGenotype} onChange={(e) => setShowGenotype(e.target.checked)} className="accent-[#1B4332]" />
            Show Genotypes
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showPhoto} onChange={(e) => setShowPhoto(e.target.checked)} className="accent-[#1B4332]" />
            Show Rabbit Photo
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showSignature} onChange={(e) => setShowSignature(e.target.checked)} className="accent-[#1B4332]" />
            Show Breeder Signature Line
          </label>
        </div>
      </div>

      {/* Themed Printable Certificate */}
      <div
        className="rounded-2xl overflow-hidden shadow-xs"
        style={{
          backgroundColor: theme.pageBg,
          borderColor: theme.borderOuter,
          borderWidth: theme.borderStyle === 'double' ? '6px' : '2px',
          borderStyle: theme.borderStyle,
          fontFamily: theme.fontFamily,
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        {/* Certificate Header */}
        <div
          className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4"
          style={{ backgroundColor: theme.headerBg, color: theme.headerText }}
        >
          <div className="flex items-center gap-3.5">
            {showPhoto && rabbit.photoUrl && (
              <img
                src={apiUrl(rabbit.photoUrl)}
                alt={fullName}
                className="w-14 h-14 rounded-xl object-cover border-2 border-white/40 shrink-0"
              />
            )}
            <div>
              <div
                className="text-[10px] font-bold uppercase tracking-widest"
                style={{ color: theme.headerSubtext }}
              >
                {rabbit.species === 'cavy'
                  ? 'Official Cavy Pedigree Certificate'
                  : 'Official Rabbit Pedigree Certificate'}
              </div>
              <div className="text-xl font-extrabold leading-tight">
                {rabbitry?.name || (rabbit.species === 'cavy' ? 'RabbitTree Caviary' : 'RabbitTree Rabbitry')}
              </div>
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
    </div>
  );
}
