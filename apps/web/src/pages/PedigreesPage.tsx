import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dna, GitFork, HelpCircle, ScanLine, Sparkles, Upload } from 'lucide-react';
import {
  predictHiddenRecessivePossibilities,
  type PedigreeAnalysis,
  type PedigreeNode,
  type PredictedOutcome,
  type Rabbit,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PedigreeTree } from '../components/PedigreeTree';
import { BunnyCoatIllustration } from '../components/BunnyCoatIllustration';

interface TestMateResult {
  sire: Rabbit;
  dam: Rabbit;
  pedigree: PedigreeNode;
  analysis: PedigreeAnalysis;
  predictedColors: PredictedOutcome[];
}

export function PedigreesPage() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [sireId, setSireId] = useState('');
  const [damId, setDamId] = useState('');
  const [result, setResult] = useState<TestMateResult | null>(null);
  const [importJson, setImportJson] = useState('');
  const [importStatus, setImportStatus] = useState('');

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then((list) => {
      setRabbits(list);
      const firstBuck = list.find((r) => r.sex === 'buck');
      const firstDoe = list.find((r) => r.sex === 'doe');
      if (firstBuck) setSireId(firstBuck.id);
      if (firstDoe) setDamId(firstDoe.id);
    });
  }, []);

  useEffect(() => {
    if (!sireId || !damId) return;
    apiFetch<TestMateResult>(`/pedigrees/test-mate?sireId=${sireId}&damId=${damId}`)
      .then(setResult)
      .catch(() => setResult(null));
  }, [sireId, damId]);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setImportStatus('');
    try {
      const parsed = JSON.parse(importJson);
      const payload = parsed.pedigree ? parsed : { pedigree: parsed };
      const created = await apiFetch<Rabbit>('/pedigrees/import', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setImportStatus(`Imported ${created.name} and ancestor tree!`);
      setImportJson('');
      setTimeout(() => navigate(`/rabbits/${created.id}`), 700);
    } catch (err: any) {
      setImportStatus(`Import error: ${err.message}`);
    }
  }

  const bucks = rabbits.filter((r) => r.sex === 'buck');
  const does = rabbits.filter((r) => r.sex === 'doe');

  const hiddenRecessives = useMemo(() => {
    if (!result) return [];
    return predictHiddenRecessivePossibilities(result.sire.genotype, result.dam.genotype);
  }, [result]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Pedigrees & Genetics</h1>
          <p className="text-sm text-stone-600">
            Preview projected 4-generation pedigrees, calculate Wright&apos;s Coefficient of Inbreeding (COI %), and predict kit coat colors using Punnett squares.
          </p>
        </div>
        <Link
          to="/ocr-import"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold shadow-xs shrink-0"
        >
          <ScanLine className="w-4 h-4" /> Scan Paper Pedigree (OCR)
        </Link>
      </div>

      {/* Pair Selector */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold uppercase text-blue-700 mb-1.5">Select Sire (Buck)</label>
          <select
            value={sireId}
            onChange={(e) => setSireId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
          >
            <option value="">Choose a buck...</option>
            {bucks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.prefix ? `${b.prefix} ` : ''}{b.name} — {b.variety || b.breed} {b.genotype ? `[${b.genotype}]` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-rose-700 mb-1.5">Select Dam (Doe)</label>
          <select
            value={damId}
            onChange={(e) => setDamId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
          >
            <option value="">Choose a doe...</option>
            {does.map((d) => (
              <option key={d.id} value={d.id}>
                {d.prefix ? `${d.prefix} ` : ''}{d.name} — {d.variety || d.breed} {d.genotype ? `[${d.genotype}]` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {result && (
        <>
          {/* COI & Linebreeding Analysis */}
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                <GitFork className="w-4 h-4 text-[#1B4332]" /> Inbreeding (Wright COI)
              </div>
              <div className="flex items-baseline gap-2.5">
                <span
                  className={`text-4xl font-extrabold ${
                    result.analysis.coiPercent === 0
                      ? 'text-emerald-700'
                      : result.analysis.coiPercent < 12.5
                        ? 'text-amber-600'
                        : 'text-red-600'
                  }`}
                >
                  {result.analysis.coiPercent}%
                </span>
                <span className="text-sm font-medium text-stone-600">
                  {result.analysis.coiPercent === 0
                    ? 'Outcross (0%)'
                    : result.analysis.coiPercent < 12.5
                      ? 'Mild Linebreeding'
                      : 'Tight Inbreeding'}
                </span>
              </div>
              <div className="text-xs text-stone-600">
                4-Gen Pedigree Completeness: <strong>{result.analysis.completenessPercent}%</strong>
              </div>
            </div>

            {result.analysis.commonAncestors.length > 0 && (
              <div className="sm:border-l sm:border-stone-200 sm:pl-5 space-y-1 min-w-[200px]">
                <div className="text-xs font-semibold text-stone-600">Shared Ancestors</div>
                {result.analysis.commonAncestors.map((ca) => (
                  <div key={ca.id} className="flex justify-between gap-4 text-xs">
                    <span className="font-medium text-stone-800">{ca.name}</span>
                    <span className="font-mono text-stone-500">+{ca.contributionPercent}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Full-Width Visual Punnett Coat Color Predictor */}
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-bold text-lg text-[#1C241E]">
                  <Dna className="w-5 h-5 text-[#1B4332]" /> Predicted Offspring Colors &amp; Genotypes
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Visual coat previews based on each parent&apos;s genotype (A B C D E En V).
                </p>
              </div>
            </div>

            {/* Parent Visual Cross Bar */}
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#F9F8F4] border border-[#E5E2D8]">
              <div className="flex items-center gap-3">
                <BunnyCoatIllustration phenotype={result.sire.variety || 'Chestnut Agouti'} size={58} />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Sire (Buck)</div>
                  <div className="text-sm font-bold text-[#1C241E] truncate">
                    {result.sire.prefix ? `${result.sire.prefix} ` : ''}{result.sire.name}
                  </div>
                  <div className="text-xs text-stone-600">{result.sire.variety || result.sire.breed}</div>
                  <div className="text-[11px] font-mono text-stone-500 mt-0.5">
                    {result.sire.genotype || 'A_ B_ C_ D_ E_'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 sm:border-l sm:border-stone-200 sm:pl-4">
                <BunnyCoatIllustration phenotype={result.dam.variety || 'Black'} size={58} />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Dam (Doe)</div>
                  <div className="text-sm font-bold text-[#1C241E] truncate">
                    {result.dam.prefix ? `${result.dam.prefix} ` : ''}{result.dam.name}
                  </div>
                  <div className="text-xs text-stone-600">{result.dam.variety || result.dam.breed}</div>
                  <div className="text-[11px] font-mono text-stone-500 mt-0.5">
                    {result.dam.genotype || 'A_ B_ C_ D_ E_'}
                  </div>
                </div>
              </div>
            </div>

            {/* Guaranteed / Expected Outcomes */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B4332]">
                  Expected Offspring (from Known Alleles)
                </h3>
                <span className="text-[11px] text-stone-500">
                  {result.predictedColors.length} expected {result.predictedColors.length === 1 ? 'variety' : 'varieties'}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {result.predictedColors.map((o) => (
                  <div
                    key={o.phenotype}
                    className="rounded-2xl border border-[#DCE8E0] bg-[#FAFDFB] p-4 flex flex-col justify-between gap-3 shadow-2xs"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="p-1.5 rounded-xl bg-white border border-stone-200/80 shadow-2xs shrink-0">
                        <BunnyCoatIllustration phenotype={o.phenotype} size={68} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-sm text-[#1C241E] leading-snug">{o.phenotype}</div>
                          <span className="px-2 py-0.5 rounded-full bg-[#1B4332] text-white text-xs font-extrabold shrink-0">
                            {o.probability}%
                          </span>
                        </div>
                        <div className="mt-1.5 inline-block font-mono text-xs px-2 py-0.5 rounded-lg bg-white border border-stone-200 text-stone-700">
                          {o.genotypeSummary}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="h-2.5 rounded-full bg-stone-200/70 overflow-hidden">
                        <div
                          className="h-full bg-[#2D6A4F] rounded-full transition-all"
                          style={{ width: `${Math.min(100, o.probability)}%` }}
                        />
                      </div>
                      {o.carrierNotes && o.carrierNotes.length > 0 && (
                        <div className="text-[11px] text-stone-600">
                          <span className="font-semibold text-stone-700">Carries:</span> {o.carrierNotes.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Hidden Recessive Possibilities when parents have '_' unknown alleles */}
            {hiddenRecessives.length > 0 && (
              <div className="pt-4 border-t border-stone-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 text-amber-700" />
                    Also Possible if Parents Carry Hidden Recessives (&ldquo;_&rdquo;)
                  </h3>
                  <span className="text-[11px] text-stone-500">
                    Fill in known recessive alleles on each parent&apos;s Edit page for exact %
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {hiddenRecessives.map((hr) => (
                    <div
                      key={hr.phenotype}
                      className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5 flex items-center gap-3"
                    >
                      <div className="p-1 rounded-xl bg-white border border-amber-200/70 shrink-0">
                        <BunnyCoatIllustration phenotype={hr.phenotype} size={56} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-sm text-[#1C241E] leading-tight">{hr.phenotype}</div>
                        <div className="font-mono text-[11px] text-stone-600">{hr.genotypeSummary}</div>
                        <div className="text-[10.5px] font-semibold text-amber-900 bg-amber-100/80 px-2 py-0.5 rounded-md inline-block">
                          If {hr.requires}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Projected 4-Gen Pedigree */}
          <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
            <div className="flex items-center gap-2 font-bold text-base text-[#1C241E] mb-3">
              <Sparkles className="w-4 h-4 text-[#1B4332]" /> Projected 4-Generation Offspring Pedigree
            </div>
            <PedigreeTree tree={result.pedigree} generations={4} weightUnit={settings?.weightUnit} readOnly />
          </div>
        </>
      )}

      {/* Pedigree JSON Transfer Import */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
        <div className="flex items-center gap-2 font-bold text-base text-[#1C241E] mb-1">
          <Upload className="w-4 h-4 text-[#1B4332]" /> Import Digital Pedigree Transfer (JSON)
        </div>
        <p className="text-xs text-stone-500 mb-3">
          Paste a RabbitTree Transfer JSON exported from another breeder to import the rabbit and its entire ancestor tree automatically.
        </p>
        <form onSubmit={handleImport} className="space-y-3">
          <textarea
            rows={4}
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder='{"pedigree": { "name": "...", "sire": {...}, "dam": {...} }}'
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-mono"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-700">{importStatus}</span>
            <button
              type="submit"
              disabled={!importJson.trim()}
              className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Import Pedigree Tree
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
