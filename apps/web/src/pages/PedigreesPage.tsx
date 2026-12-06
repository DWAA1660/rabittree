import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dna, GitFork, ScanLine, Sparkles, Upload } from 'lucide-react';
import type { PedigreeAnalysis, PedigreeNode, PredictedOutcome, Rabbit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { PedigreeTree } from '../components/PedigreeTree';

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Pedigree Studio & Test-Mating Lab</h1>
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
          <div className="grid lg:grid-cols-3 gap-5">
            {/* COI & Linebreeding Analysis */}
            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
              <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                <GitFork className="w-4 h-4 text-[#1B4332]" /> Inbreeding (Wright COI)
              </div>
              <div className="flex items-baseline gap-2">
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
                <span className="text-xs text-stone-500">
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
              {result.analysis.commonAncestors.length > 0 && (
                <div className="pt-2 border-t border-stone-100">
                  <div className="text-xs font-semibold text-stone-600 mb-1.5">Shared Ancestors</div>
                  <div className="space-y-1">
                    {result.analysis.commonAncestors.map((ca) => (
                      <div key={ca.id} className="flex justify-between text-xs">
                        <span className="font-medium text-stone-800">{ca.name}</span>
                        <span className="font-mono text-stone-500">+{ca.contributionPercent}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Punnett Coat Color Predictor */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5E2D8] p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                  <Dna className="w-4 h-4 text-[#1B4332]" /> Predicted Offspring Varieties (Punnett Square)
                </div>
                <span className="text-[11px] font-mono text-stone-500">
                  {result.sire.genotype || 'A_ B_ C_ D_ E_'} × {result.dam.genotype || 'A_ B_ C_ D_ E_'}
                </span>
              </div>
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {result.predictedColors.map((o) => (
                  <div key={o.phenotype} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1C241E]">{o.phenotype}</span>
                      <span className="font-mono text-stone-500">
                        {o.genotypeSummary} • <strong className="text-[#1B4332]">{o.probability}%</strong>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className="h-full bg-[#2D6A4F] rounded-full"
                        style={{ width: `${Math.min(100, o.probability)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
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
