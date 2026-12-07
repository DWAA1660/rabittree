import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, Dna, Sparkles } from 'lucide-react';
import {
  describePhenotype,
  lookupRabbitVariety,
  parseGenotype,
  searchRabbitVarieties,
  type RabbitVarietyEntry,
  type Species,
} from '@rabbittree/shared';

interface VarietyGenotypeFieldsProps {
  species: Species;
  variety: string;
  genotype: string;
  onChange: (next: { variety: string; genotype: string }) => void;
  genotypeError?: string;
}

export function VarietyGenotypeFields({
  species,
  variety,
  genotype,
  onChange,
  genotypeError,
}: VarietyGenotypeFieldsProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const genotypeInputRef = useRef<HTMLInputElement | null>(null);
  const lastAutoGenotypeRef = useRef<string>('');

  const isRabbit = species === 'rabbit';
  const matchedVariety = useMemo(
    () => (isRabbit ? lookupRabbitVariety(variety) : null),
    [isRabbit, variety]
  );
  const isCustomOrDeveloping = Boolean(isRabbit && variety.trim().length > 0 && !matchedVariety);
  const suggestions = useMemo(
    () => (isRabbit ? searchRabbitVarieties(variety, 150) : []),
    [isRabbit, variety]
  );

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function handleVarietyTextChange(nextText: string) {
    if (!isRabbit) {
      onChange({ variety: nextText, genotype });
      return;
    }

    setOpen(true);
    const match = lookupRabbitVariety(nextText);
    if (match) {
      // Real recognized color established -> auto-fill genotype unless user customized it away from previous auto-fill
      const shouldAutoFill = !genotype.trim() || genotype.trim() === lastAutoGenotypeRef.current;
      if (shouldAutoFill) {
        lastAutoGenotypeRef.current = match.genotype;
        onChange({ variety: nextText, genotype: match.genotype });
      } else {
        onChange({ variety: nextText, genotype });
      }
      return;
    }

    // Switched to an unknown or developing color: clear stale auto-filled genotype so user fills it out explicitly
    if (lastAutoGenotypeRef.current && genotype.trim() === lastAutoGenotypeRef.current) {
      lastAutoGenotypeRef.current = '';
      onChange({ variety: nextText, genotype: '' });
    } else {
      onChange({ variety: nextText, genotype });
    }
  }

  function handleSelectVariety(entry: RabbitVarietyEntry) {
    lastAutoGenotypeRef.current = entry.genotype;
    onChange({ variety: entry.name, genotype: entry.genotype });
    setOpen(false);
  }

  function handleSelectCustomColor() {
    const customLabel = variety.trim() || 'Developing / Unknown Color';
    const nextGenotype =
      lastAutoGenotypeRef.current && genotype.trim() === lastAutoGenotypeRef.current ? '' : genotype;
    if (nextGenotype === '') lastAutoGenotypeRef.current = '';
    onChange({ variety: customLabel, genotype: nextGenotype });
    setOpen(false);
    window.setTimeout(() => genotypeInputRef.current?.focus(), 0);
  }

  function handleGenotypeChange(nextGenotype: string) {
    if (nextGenotype.trim() !== lastAutoGenotypeRef.current) {
      lastAutoGenotypeRef.current = '';
    }
    onChange({ variety, genotype: nextGenotype });
  }

  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {/* Variety / Color Combobox */}
      <div ref={containerRef} className="relative">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="block text-xs font-semibold text-stone-700">Variety / Color</label>
          {isRabbit && matchedVariety && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">
              <CheckCircle2 className="w-2.5 h-2.5" /> Recognized Color
            </span>
          )}
          {isCustomOrDeveloping && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-full">
              <Sparkles className="w-2.5 h-2.5" /> Custom / Developing
            </span>
          )}
        </div>

        <div className="relative">
          <input
            value={variety}
            onFocus={() => isRabbit && setOpen(true)}
            onChange={(e) => handleVarietyTextChange(e.target.value)}
            placeholder={isRabbit ? 'Select or type color (e.g. Broken Black Tort)...' : 'e.g. Tortoiseshell & White'}
            className={`w-full pl-3 pr-8 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
              matchedVariety
                ? 'border-emerald-400 bg-emerald-50/30 focus:ring-emerald-600'
                : isCustomOrDeveloping
                  ? 'border-amber-400 bg-amber-50/30 focus:ring-amber-500'
                  : 'border-stone-300 bg-white focus:ring-[#1B4332]'
            }`}
          />
          {isRabbit && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setOpen((prev) => !prev)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
              aria-label="Toggle variety dropdown"
            >
              <ChevronDown className={`w-4 h-4 transition ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>

        {isRabbit && open && (
          <div className="absolute z-40 mt-1 w-full bg-white rounded-xl border border-stone-200 shadow-lg max-h-64 overflow-y-auto divide-y divide-stone-100">
            <div className="px-3 py-1.5 bg-stone-50 text-[10px] text-stone-500 flex items-center justify-between gap-2">
              <span>Pick a recognized variety to auto-fill genotype</span>
              <span className="font-semibold text-[#1B4332]">Tip: type &ldquo;Broken …&rdquo;</span>
            </div>

            {suggestions.map((entry) => (
              <button
                key={entry.name}
                type="button"
                onClick={() => handleSelectVariety(entry)}
                className="w-full text-left px-3 py-2 hover:bg-[#EDF6F0] transition flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1C241E] truncate">{entry.name}</div>
                  <div className="text-[10px] text-stone-500">{entry.group}</div>
                </div>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 shrink-0">
                  {entry.genotype}
                </span>
              </button>
            ))}

            {/* Explicit custom / developing color option */}
            <button
              type="button"
              onClick={handleSelectCustomColor}
              className="w-full text-left px-3 py-2 bg-amber-50/70 hover:bg-amber-100/70 transition flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-amber-900 truncate flex items-center gap-1">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  {variety.trim() && !matchedVariety
                    ? `Keep "${variety.trim()}" as custom / developing color`
                    : 'Unknown or Developing Color (type anything)'}
                </div>
                <div className="text-[10px] text-amber-800">
                  Editable freely — requires filling out the genotype
                </div>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* Genotype Field */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="block text-xs font-semibold text-stone-700">
            Genotype (A B C D E En V){isCustomOrDeveloping ? ' *' : ''}
          </label>
          {isRabbit && matchedVariety && genotype.trim() !== matchedVariety.genotype && (
            <button
              type="button"
              onClick={() => {
                lastAutoGenotypeRef.current = matchedVariety.genotype;
                onChange({ variety, genotype: matchedVariety.genotype });
              }}
              className="text-[10px] font-bold text-[#1B4332] bg-[#EDF6F0] hover:bg-[#D8F3DC] px-2 py-0.5 rounded-full cursor-pointer"
            >
              Sync to {matchedVariety.name}
            </button>
          )}
          {matchedVariety && genotype.trim() && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1B4332]">
              <Dna className="w-3 h-3" /> Auto-filled (editable)
            </span>
          )}
        </div>
        <input
          ref={genotypeInputRef}
          required={isCustomOrDeveloping}
          value={genotype}
          onChange={(e) => handleGenotypeChange(e.target.value)}
          placeholder={
            isCustomOrDeveloping
              ? 'Required — e.g. aa B_ cchl_ dd ee'
              : 'aa BB CC Dd ee Enen'
          }
          className={`w-full px-3 py-2 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 ${
            genotypeError || (isCustomOrDeveloping && !genotype.trim())
              ? 'border-amber-500 bg-amber-50/40 focus:ring-amber-500'
              : 'border-stone-300 bg-white focus:ring-[#1B4332]'
          }`}
        />
        {genotypeError ? (
          <div className="text-[11px] text-red-700 font-semibold mt-1 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 shrink-0" /> {genotypeError}
          </div>
        ) : isCustomOrDeveloping && !genotype.trim() ? (
          <div className="text-[11px] text-amber-800 font-medium mt-1">
            Required for unknown or developing colors — enter the genotype loci (e.g. <span className="font-mono">aa B_ C_ dd ee</span>).
          </div>
        ) : genotype.trim() ? (
          <div className="text-[11px] text-emerald-700 mt-1">
            Decoded phenotype: <strong>{describePhenotype(parseGenotype(genotype))}</strong>
          </div>
        ) : null}
      </div>
    </div>
  );
}
