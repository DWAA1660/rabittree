import React from 'react';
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
  onAddParent?: (childId: string, role: 'sire' | 'dam') => void;
}

interface SlotItem {
  node: PedigreeNode | null;
  parentChildId: string | null;
  role: 'sire' | 'dam' | 'root';
  position: string;
  key: string;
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

  return (
    <div className="overflow-x-auto pb-2" style={{ fontFamily: theme.fontFamily }}>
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
                            onAddParent(slot.parentChildId!, isSire ? 'sire' : 'dam');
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
  );
}
