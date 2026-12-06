import React from 'react';
import { Link } from 'react-router-dom';
import { Award, Plus } from 'lucide-react';
import { formatWeight, type PedigreeNode, type WeightUnit } from '@rabbittree/shared';

interface PedigreeTreeProps {
  tree: PedigreeNode;
  generations: number;
  weightUnit?: WeightUnit;
  readOnly?: boolean;
  onAddParent?: (childId: string, role: 'sire' | 'dam') => void;
}

interface SlotItem {
  node: PedigreeNode | null;
  parentChildId: string | null;
  role: 'sire' | 'dam' | 'root';
  key: string;
}

export function PedigreeTree({
  tree,
  generations,
  weightUnit = 'lbs_oz',
  readOnly = false,
  onAddParent,
}: PedigreeTreeProps) {
  const maxCols = Math.min(8, Math.max(2, generations));
  const columns: SlotItem[][] = [];

  columns.push([{ node: tree, parentChildId: null, role: 'root', key: 'root' }]);

  for (let gen = 1; gen < maxCols; gen++) {
    const prev = columns[gen - 1];
    const next: SlotItem[] = [];
    for (const slot of prev) {
      next.push({
        node: slot.node?.sire ?? null,
        parentChildId: slot.node?.id ?? null,
        role: 'sire',
        key: `${slot.key}-S`,
      });
      next.push({
        node: slot.node?.dam ?? null,
        parentChildId: slot.node?.id ?? null,
        role: 'dam',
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
    <div className="overflow-x-auto pb-2">
      <div className="inline-flex gap-3 min-w-full">
        {columns.map((slots, colIdx) => (
          <div key={colIdx} className="flex-1 min-w-[205px] flex flex-col">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mb-2 px-1">
              {genLabels[colIdx] || `Gen ${colIdx + 1}`}
            </div>
            <div className="flex-1 flex flex-col justify-around gap-2">
              {slots.map((slot) => {
                const isSire = slot.role === 'sire';
                const isDam = slot.role === 'dam';
                const borderAccent = isSire
                  ? 'border-l-4 border-l-blue-500'
                  : isDam
                    ? 'border-l-4 border-l-rose-500'
                    : 'border-l-4 border-l-[#1B4332]';

                if (!slot.node) {
                  return (
                    <div
                      key={slot.key}
                      className={`rounded-xl border border-dashed border-stone-300 bg-stone-50/60 p-2.5 flex items-center justify-between text-xs text-stone-400 min-h-[54px] ${borderAccent}`}
                    >
                      <span>Unknown {isSire ? 'Sire' : 'Dam'}</span>
                      {!readOnly && slot.parentChildId && onAddParent && (
                        <button
                          onClick={() => onAddParent(slot.parentChildId!, isSire ? 'sire' : 'dam')}
                          className="no-print inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-stone-200 text-stone-700 hover:border-[#1B4332] hover:text-[#1B4332] text-[11px] font-medium cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Add
                        </button>
                      )}
                    </div>
                  );
                }

                const n = slot.node;
                const fullName = `${n.prefix ? `${n.prefix} ` : ''}${n.name}`;
                const compact = colIdx >= 3;

                return (
                  <div
                    key={slot.key}
                    className={`rounded-xl border border-[#E5E2D8] bg-white shadow-xs ${borderAccent} ${
                      compact ? 'p-2' : 'p-2.5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        {!readOnly && n.id ? (
                          <Link
                            to={`/rabbits/${n.id}`}
                            className="font-semibold text-xs text-[#1C241E] hover:text-[#1B4332] hover:underline block truncate"
                          >
                            {fullName}
                          </Link>
                        ) : (
                          <div className="font-semibold text-xs text-[#1C241E] truncate">{fullName}</div>
                        )}
                        <div className="text-[11px] text-stone-500 truncate">
                          {n.variety || n.breed || '—'}
                        </div>
                      </div>
                      {n.tattoo && (
                        <span className="shrink-0 text-[10px] font-mono bg-stone-100 text-stone-700 px-1.5 py-0.5 rounded">
                          {n.tattoo}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-500">
                      {n.weightGrams ? <span>{formatWeight(n.weightGrams, weightUnit)}</span> : null}
                      {n.registrationNumber && <span>Reg: {n.registrationNumber}</span>}
                      {n.gcNumber && (
                        <span className="text-amber-700 font-semibold inline-flex items-center gap-0.5">
                          <Award className="w-2.5 h-2.5" /> {n.gcNumber}
                        </span>
                      )}
                      {n.legsCount ? (
                        <span className="text-[#1B4332] font-semibold">{n.legsCount} Leg{n.legsCount > 1 ? 's' : ''}</span>
                      ) : null}
                    </div>
                    {!compact && n.genotype && (
                      <div className="mt-1 text-[10px] font-mono text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded inline-block truncate max-w-full">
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
