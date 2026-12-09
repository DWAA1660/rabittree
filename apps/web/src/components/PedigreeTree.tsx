import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Plus } from 'lucide-react';
import {
  formatWeight,
  getPedigreeTheme,
  type PedigreeNode,
  type PedigreeTheme,
  type PedigreeThemeId,
  type WeightUnit,
} from '@rabbittree/shared';

interface PedigreeTreeProps {
  tree: PedigreeNode;
  generations: number;
  weightUnit?: WeightUnit;
  readOnly?: boolean;
  themeId?: PedigreeThemeId;
  theme?: PedigreeTheme;
  showBreeder?: boolean;
  showGenotype?: boolean;
  selectedPosition?: string | null;
  onSelectNode?: (position: string, node: PedigreeNode | null, parentChildId: string | null, role: 'root' | 'sire' | 'dam') => void;
  onAddParent?: (childId: string, role: 'sire' | 'dam', trigger: HTMLButtonElement) => void;
}

interface SlotItem {
  node: PedigreeNode | null;
  parentChildId: string | null;
  role: 'sire' | 'dam' | 'root';
  position: string;
  key: string;
}

function slotName(slot: SlotItem) {
  return slot.node ? [slot.node.prefix, slot.node.name].filter(Boolean).join(' ') || 'Unnamed animal' :
    slot.role === 'sire' ? 'Unknown sire' : 'Unknown dam';
}

function AncestorView({ columns, readOnly, showBreeder, onSelectNode, onAddParent }: Pick<PedigreeTreeProps, 'readOnly' | 'showBreeder' | 'onSelectNode' | 'onAddParent'> & { columns: SlotItem[][] }) {
  const [position, setPosition] = useState('root');
  const [generation, setGeneration] = useState<number | null>(null);
  const depth = position === 'root' ? 0 : position.length;
  const level = Math.min(generation ?? depth, columns.length - 1);
  const active = columns[depth]?.find((slot) => slot.position === position) ?? columns[0][0];
  const branch = active.position === 'root' ? '' : active.position;
  const breadcrumbs = ['root', ...Array.from(branch, (_, i) => branch.slice(0, i + 1))];
  const parents = columns[branch.length + 1]?.filter((slot) => slot.position === branch + 'S' || slot.position === branch + 'D') ?? [];
  const visibleGeneration = columns[level].filter((slot) => slot.node);
  function drill(slot: SlotItem) {
    setGeneration(null);
    setPosition(slot.position);
  }
  return (
    <section aria-label="Browse pedigree ancestors" className="min-w-0 space-y-3 rounded-xl border border-stone-200 bg-white p-3">
      <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        Ancestor generation
        <select value={level} className="rounded-md border border-stone-300 bg-white px-2 py-2"
          onChange={(event) => setGeneration(Number(event.target.value))}>
          {columns.map((_, index) => (
            <option key={index} value={index}>{index === 0 ? '1 · Subject' : `${index + 1} · Generation ${index + 1}`}</option>
          ))}
        </select>
      </label>
      {generation !== null ? (
        <div className="space-y-2">
          <h3 className="font-semibold">Generation {level + 1}</h3>
          {visibleGeneration.length === 0 ? <p className="text-sm">No recorded ancestors in this generation.</p> :
            <ul className="grid gap-1 sm:grid-cols-2">
              {visibleGeneration.map((slot) => (
                <li key={slot.position}>
                  <button type="button" className="min-h-10 w-full break-words rounded-md border border-stone-300 px-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-emerald-800" onClick={() => drill(slot)}>
                    {slotName(slot)}{slot.position !== 'root' && <span className="ml-2 text-xs text-stone-600">({slot.position})</span>}
                  </button>
                </li>
              ))}
            </ul>}
          <button type="button" className="btn-secondary" onClick={() => setGeneration(null)}>Back to selected ancestor</button>
        </div>
      ) : (
        <>
          <nav aria-label="Pedigree breadcrumb">
            <ol className="flex flex-wrap items-center gap-1 text-sm">
              {breadcrumbs.map((segment, i) => {
                const slot = columns[i].find((item) => item.position === segment)!;
                const name = i === 0 ? 'Subject' : slot.role === 'sire' ? 'Sire' : 'Dam';
                return <li key={segment}>{i > 0 && <span aria-hidden="true"> / </span>}
                  {i === breadcrumbs.length - 1 ? <span aria-current="location" className="font-semibold">{name}</span> :
                    <button type="button" onClick={() => drill(slot)} className="min-h-9 rounded px-1 text-emerald-800 underline focus-visible:outline-2 focus-visible:outline-emerald-800">{name}</button>}
                </li>;
              })}
            </ol>
          </nav>
          <div className="min-w-0 rounded-md bg-stone-50 p-3">
            <p className="text-xs font-medium text-stone-700">Generation {branch.length + 1}</p>
            <h3 className="break-words text-base font-semibold text-stone-900" aria-live="polite">{slotName(active)}</h3>
            {active.node?.tattoo && <p className="break-words text-sm">Tattoo: {active.node.tattoo}</p>}
            {active.node?.breed && <p className="break-words text-sm">{active.node.breed}{active.node.variety && ` · ${active.node.variety}`}</p>}
            {showBreeder && active.node?.breederName && <p className="break-words text-sm">Breeder: {active.node.breederName}</p>}
            {active.node?.dob && <p className="text-sm">Born {active.node.dob}</p>}
            {onSelectNode && <button type="button" className="btn-secondary mt-2" onClick={() => onSelectNode(active.position, active.node, active.parentChildId, active.role)}>
              {active.node ? 'Select this animal' : 'Fill this ancestor'}
            </button>}
            {!readOnly && !onSelectNode && active.node?.id && <Link className="mt-2 inline-flex text-sm text-emerald-800 underline" to={`/rabbits/${active.node.id}`}>Open animal record</Link>}
            {!readOnly && !active.node && active.parentChildId && active.role !== 'root' && onAddParent &&
              <button type="button" className="btn-secondary mt-2" onClick={(event) => onAddParent(active.parentChildId!, active.role as 'sire' | 'dam', event.currentTarget)}>Add {active.role}</button>}
          </div>
          {parents.length > 0 && active.node && (
            <div className="grid grid-cols-2 gap-2">
              {parents.map((parent) => <button type="button" key={parent.position} onClick={() => drill(parent)}
                className="min-h-12 min-w-0 break-words rounded-md border border-stone-300 p-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-emerald-800">
                <span className="block font-semibold">{parent.role === 'sire' ? 'Sire' : 'Dam'}</span>{slotName(parent)}
              </button>)}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function PedigreeTree({
  tree,
  generations,
  weightUnit = 'lbs_oz',
  readOnly = false,
  themeId,
  theme: themeOverride,
  showBreeder = true,
  showGenotype = true,
  selectedPosition = null,
  onSelectNode,
  onAddParent,
}: PedigreeTreeProps) {
  const [view, setView] = useState<'auto' | 'tree' | 'ancestors'>('auto');
  const theme = themeOverride || getPedigreeTheme(themeId);
  const maxCols = Math.min(8, Math.max(2, generations));
  const columns: SlotItem[][] = [];

  columns.push([{ node: tree, parentChildId: null, role: 'root', position: 'root', key: 'root' }]);

  for (let gen = 1; gen < maxCols; gen++) {
    const prev = columns[gen - 1];
    const next: SlotItem[] = [];
    for (const slot of prev) {
      const basePos = slot.position === 'root' ? '' : slot.position;
      next.push({
        node: slot.node?.sire ?? null,
        parentChildId: slot.node?.id ?? null,
        role: 'sire',
        position: `${basePos}S`,
        key: `${slot.key}-S`,
      });
      next.push({
        node: slot.node?.dam ?? null,
        parentChildId: slot.node?.id ?? null,
        role: 'dam',
        position: `${basePos}D`,
        key: `${slot.key}-D`,
      });
    }
    columns.push(next);
  }

  const genLabels = [
    'Subject',
    'Parents (Gen 2)',
    'Grandparents (Gen 3)',
    'Great-Grandparents (Gen 4)',
    'Gen 5',
    'Gen 6',
    'Gen 7',
    'Gen 8',
  ];

  const hasCompactView = maxCols >= 5;
  return (
    <div className="min-w-0 max-w-full">
      {hasCompactView && <div className="no-print mb-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => setView('ancestors')} aria-pressed={view === 'auto' ? undefined : view === 'ancestors'} className="btn-secondary">Browse ancestors</button>
        <button type="button" onClick={() => setView('tree')} aria-pressed={view === 'auto' ? undefined : view === 'tree'} className="btn-secondary">Full tree</button>
      </div>}
      {hasCompactView && view !== 'tree' && <div className={view === 'auto' ? 'md:hidden print:hidden' : 'print:hidden'}>
        <AncestorView columns={columns} readOnly={readOnly} showBreeder={showBreeder} onSelectNode={onSelectNode} onAddParent={onAddParent} />
      </div>}
      <div data-testid="pedigree-full-tree"
        className={`max-w-full overflow-x-auto pb-2 print:block ${hasCompactView && view === 'auto' ? 'hidden md:block' : hasCompactView && view === 'ancestors' ? 'hidden' : ''}`}
        style={{ fontFamily: theme.fontFamily }}>
      <div className="inline-flex gap-3 min-w-full">
        {columns.map((slots, colIdx) => (
          <div key={colIdx} className="flex-1 min-w-[205px] flex flex-col">
            <div
              className="text-[11px] font-semibold uppercase tracking-wider mb-2 px-1"
              style={{ color: theme.genLabelColor }}
            >
              {genLabels[colIdx] || `Gen ${colIdx + 1}`}
            </div>
            <div className="flex-1 flex flex-col justify-around gap-2">
              {slots.map((slot) => {
                const isSire = slot.role === 'sire';
                const isDam = slot.role === 'dam';
                const accent = isSire ? theme.sireAccent : isDam ? theme.damAccent : theme.rootAccent;
                const isSelected = selectedPosition === slot.position;
                const clickable = Boolean(onSelectNode);

                if (!slot.node) {
                  return (
                    <div
                      key={slot.key}
                      onClick={
                        clickable
                          ? () => onSelectNode?.(slot.position, null, slot.parentChildId, slot.role)
                          : undefined
                      }
                      style={{
                        borderLeftColor: accent,
                        borderColor: isSelected ? accent : theme.cardBorder,
                      }}
                      className={`rounded-xl border border-dashed border-l-4 bg-stone-50/50 p-2.5 flex items-center justify-between text-xs text-stone-400 min-h-[54px] transition ${
                        clickable ? 'cursor-pointer hover:bg-white' : ''
                      } ${isSelected ? 'ring-2 ring-offset-1 ring-[#1B4332]' : ''}`}
                    >
                      <span>Unknown {isSire ? 'Sire' : 'Dam'}</span>
                      {!readOnly && slot.parentChildId && onAddParent && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddParent(slot.parentChildId!, isSire ? 'sire' : 'dam', e.currentTarget);
                          }}
                          className="no-print inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-stone-200 text-stone-700 hover:border-[#1B4332] hover:text-[#1B4332] text-[11px] font-medium cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Add
                        </button>
                      )}
                      {clickable && !onAddParent && (
                        <span className="text-[10px] font-semibold text-[#1B4332]">+ Fill</span>
                      )}
                    </div>
                  );
                }

                const n = slot.node;
                const fullName = `${n.prefix ? `${n.prefix} ` : ''}${n.name || '(Unnamed)'}`;
                const compact = colIdx >= 3;

                return (
                  <div
                    key={slot.key}
                    onClick={
                      clickable
                        ? () => onSelectNode?.(slot.position, n, slot.parentChildId, slot.role)
                        : undefined
                    }
                    style={{
                      backgroundColor: theme.cardBg,
                      borderColor: isSelected ? accent : theme.cardBorder,
                      borderLeftColor: accent,
                      color: theme.cardText,
                    }}
                    className={`rounded-xl border border-l-4 shadow-2xs transition ${
                      compact ? 'p-2' : 'p-2.5'
                    } ${clickable ? 'cursor-pointer hover:shadow-md' : ''} ${
                      isSelected ? 'ring-2 ring-offset-1 ring-[#1B4332]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        {!readOnly && !clickable && n.id ? (
                          <Link
                            to={`/rabbits/${n.id}`}
                            className="font-semibold text-xs hover:underline block truncate"
                            style={{ color: theme.cardText }}
                          >
                            {fullName}
                          </Link>
                        ) : (
                          <div className="font-semibold text-xs truncate" style={{ color: theme.cardText }}>
                            {fullName}
                          </div>
                        )}
                        <div className="text-[11px] truncate" style={{ color: theme.cardMuted }}>
                          {n.variety || n.breed || '—'}
                        </div>
                      </div>
                      {n.tattoo && (
                        <span
                          className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                        >
                          {n.tattoo}
                        </span>
                      )}
                    </div>

                    {showBreeder && n.breederName && (
                      <div className="mt-0.5 text-[10px] truncate" style={{ color: theme.cardMuted }}>
                        Breeder: <strong style={{ color: theme.cardText }}>{n.breederName}</strong>
                      </div>
                    )}

                    <div
                      className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]"
                      style={{ color: theme.cardMuted }}
                    >
                      {n.dob && !compact ? <span>DOB: {n.dob}</span> : null}
                      {n.weightGrams ? <span>{formatWeight(n.weightGrams, weightUnit)}</span> : null}
                      {n.registrationNumber && <span>Reg: {n.registrationNumber}</span>}
                      {n.gcNumber && (
                        <span className="font-semibold inline-flex items-center gap-0.5" style={{ color: theme.accentColor }}>
                          <Award className="w-2.5 h-2.5" /> {n.gcNumber}
                        </span>
                      )}
                      {n.legsCount ? (
                        <span className="font-semibold" style={{ color: theme.accentColor }}>
                          {n.legsCount} Leg{n.legsCount > 1 ? 's' : ''}
                        </span>
                      ) : null}
                    </div>
                    {showGenotype && !compact && n.genotype && (
                      <div
                        className="mt-1 text-[10px] font-mono px-1.5 py-0.5 rounded inline-block truncate max-w-full"
                        style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                      >
                        {n.genotype}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
