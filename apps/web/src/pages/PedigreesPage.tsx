import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dna, GitFork, HelpCircle, Palette, ScanLine, Search, Sparkles, Upload, X } from 'lucide-react';
import {
  CAVY_VARIETY_CATALOG,
  getBreedingRecipesForVariety,
  getCavyBreedingRecipes,
  predictCavyHiddenRecessives,
  predictHiddenRecessivePossibilities,
  RABBIT_VARIETY_CATALOG,
  type CavyVarietyEntry,
  type PedigreeAnalysis,
  type PedigreeNode,
  type PredictedOutcome,
  type Rabbit,
  type RabbitVarietyEntry,
  type Species,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useTattooConfirmation } from '../components/TattooConfirmation';
import { useAuth } from '../context/AuthContext';
import { PedigreeTree } from '../components/PedigreeTree';
import { BunnyCoatIllustration } from '../components/BunnyCoatIllustration';
import { CavyCoatIllustration } from '../components/CavyCoatIllustration';

interface TestMateResult {
  sire: Rabbit;
  dam: Rabbit;
  pedigree: PedigreeNode;
  analysis: PedigreeAnalysis;
  predictedColors: PredictedOutcome[];
}

type JsonPedigreeNode = Record<string, unknown>;
type ImportPreview = {
  payload: { pedigree: JsonPedigreeNode; species: Species; targetRabbitId?: string };
  animal: string;
  ancestorCount: number;
  matches: Rabbit[];
  isUpdate: boolean;
};

function asObject(value: unknown): JsonPedigreeNode | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonPedigreeNode : null;
}

function decodePedigreeImport(text: string, fallbackSpecies: Species) {
  if (text.length > 1_000_000) throw new Error('This JSON is too large. Paste a single pedigree tree under one million characters.');
  let json: unknown;
  try { json = JSON.parse(text); }
  catch { throw new Error('Invalid JSON. Check the quotation marks, commas, and braces, then preview again.'); }
  const wrapper = asObject(json);
  if (!wrapper) throw new Error('Paste one pedigree JSON object, not a list or a text value.');
  const wrapped = Object.hasOwn(wrapper, 'pedigree');
  const root = wrapped ? asObject(wrapper.pedigree) : wrapper;
  if (!root) throw new Error('The pedigree field must contain a rabbit object.');
  const target = wrapped ? wrapper.targetRabbitId : undefined;
  if (target != null && (typeof target !== 'string' || !target.trim())) {
    throw new Error('Target rabbit ID must be a nonempty text value.');
  }
  const declaredSpecies = (wrapped ? wrapper.species : undefined) ?? root.species;
  if (declaredSpecies != null && declaredSpecies !== 'rabbit' && declaredSpecies !== 'cavy') {
    throw new Error('Use rabbit or cavy for the pedigree species.');
  }
  const species: Species = declaredSpecies === 'rabbit' || declaredSpecies === 'cavy' ? declaredSpecies : fallbackSpecies;
  const nodes: JsonPedigreeNode[] = [];
  function visit(node: JsonPedigreeNode, position: string, depth: number) {
    if (depth > 12 || nodes.length >= 1023) throw new Error('This tree is too large. Remove distant generations and preview again.');
    if (!(depth === 0 && target && node.name == null) && (typeof node.name !== 'string' || !node.name.trim())) {
      throw new Error(`${position}: enter a nonempty animal name.`);
    }
    for (const key of ['prefix', 'tattoo', 'breederName', 'registrationNumber', 'gcNumber', 'breed', 'variety', 'genotype', 'cage', 'notes'] as const) {
      if (node[key] != null && typeof node[key] !== 'string') throw new Error(`${position}: ${key} must be text.`);
    }
    if (node.sex != null && node.sex !== '' && (typeof node.sex !== 'string' || !['buck', 'doe', 'unknown'].includes(node.sex))) {
      throw new Error(`${position}: sex must be buck, doe, or unknown.`);
    }
    if (node.status != null && node.status !== '' &&
        (typeof node.status !== 'string' || !['active', 'junior', 'for_sale', 'sold', 'butchered', 'deceased', 'culled', 'fostered', 'archived'].includes(node.status))) {
      throw new Error(`${position}: status is not recognized.`);
    }
    if (node.weightGrams != null && node.weightGrams !== '' &&
        ((typeof node.weightGrams !== 'number' && typeof node.weightGrams !== 'string') ||
          !Number.isFinite(Number(node.weightGrams)) || Number(node.weightGrams) < 0)) {
      throw new Error(`${position}: weightGrams must be a nonnegative number.`);
    }
    if (node.dob != null && node.dob !== '') {
      const dob = typeof node.dob === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(node.dob) ? new Date(`${node.dob}T00:00:00Z`) : null;
      if (!dob || !Number.isFinite(dob.getTime()) || dob.toISOString().slice(0, 10) !== node.dob) {
        throw new Error(`${position}: dob must be a valid YYYY-MM-DD date.`);
      }
    }
    nodes.push(node);
    for (const role of ['sire', 'dam'] as const) {
      if (node[role] == null) continue;
      const parent = asObject(node[role]);
      if (!parent) throw new Error(`${position} → ${role}: enter an animal object or null.`);
      visit(parent, `${position} → ${role}`, depth + 1);
    }
  }
  visit(root, 'Root animal', 0);
  const targetRabbitId = typeof target === 'string' ? target.trim() : undefined;
  return { payload: { pedigree: root, species, ...(targetRabbitId ? { targetRabbitId } : {}) }, nodes };
}

function matchingHerdRecords(nodes: JsonPedigreeNode[], rabbits: Rabbit[], species: Species): Rabbit[] {
  const normal = (value: unknown) => typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
  const keys = new Set<string>();
  for (const node of nodes) {
    for (const field of ['name', 'tattoo', 'registrationNumber'] as const) {
      const key = normal(node[field]);
      if (key) keys.add(`${field}:${key}`);
    }
  }
  return rabbits.filter((rabbit) => (rabbit.species || 'rabbit') === species &&
    (['name', 'tattoo', 'registrationNumber'] as const).some((field) => keys.has(`${field}:${normal(rabbit[field])}`)));
}

export function PedigreesPage() {
  const { settings } = useAuth();
  const { saveWithTattooConfirmation, tattooConfirmationDialog } = useTattooConfirmation();
  const navigate = useNavigate();
  const [speciesTab, setSpeciesTab] = useState<Species>(
    settings?.speciesMode === 'cavies' ? 'cavy' : 'rabbit'
  );
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [sireId, setSireId] = useState('');
  const [damId, setDamId] = useState('');
  const [result, setResult] = useState<TestMateResult | null>(null);
  const [importJson, setImportJson] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [importError, setImportError] = useState('');
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const importInFlight = useRef(false);

  // ARBA Color Gallery state
  const [colorSearch, setColorSearch] = useState('');
  const [colorGroup, setColorGroup] = useState<string>('all');
  const [selectedColor, setSelectedColor] = useState<RabbitVarietyEntry | CavyVarietyEntry | null>(null);

  const isCavy = speciesTab === 'cavy';

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then((list) => {
      setRabbits(list);
    });
  }, []);

  const speciesAnimals = useMemo(
    () => rabbits.filter((r) => (r.species || 'rabbit') === speciesTab),
    [rabbits, speciesTab]
  );
  const bucks = useMemo(() => speciesAnimals.filter((r) => r.sex === 'buck'), [speciesAnimals]);
  const does = useMemo(() => speciesAnimals.filter((r) => r.sex === 'doe'), [speciesAnimals]);

  useEffect(() => {
    setColorGroup('all');
    setColorSearch('');
    setSelectedColor(null);
    const firstMale = bucks[0]?.id || '';
    const firstFemale = does[0]?.id || '';
    setSireId(firstMale);
    setDamId(firstFemale);
    if (!firstMale || !firstFemale) setResult(null);
  }, [speciesTab, bucks.length, does.length]);

  useEffect(() => {
    if (!sireId || !damId) {
      setResult(null);
      return;
    }
    apiFetch<TestMateResult>(`/pedigrees/test-mate?sireId=${sireId}&damId=${damId}`)
      .then(setResult)
      .catch(() => setResult(null));
  }, [sireId, damId]);

  async function previewImport(e: React.FormEvent) {
    e.preventDefault();
    if (importInFlight.current) return;
    importInFlight.current = true;
    setImportBusy(true);
    setImportPreview(null);
    setImportError('');
    setImportStatus('');
    try {
      const { payload, nodes } = decodePedigreeImport(importJson, speciesTab);
      const records = await apiFetch<Rabbit[]>('/rabbits?includeExternal=true', { cache: 'no-store', offlineCache: false });
      const existing = payload.targetRabbitId ? records.find((record) => record.id === payload.targetRabbitId) : undefined;
      if (payload.targetRabbitId && !existing) throw new Error('The target rabbit is not in this workspace. Correct its ID or remove targetRabbitId for a new record.');
      if (existing) payload.species = existing.species || 'rabbit';
      setImportPreview({
        payload, animal: existing?.name ?? String(payload.pedigree.name).trim(),
        ancestorCount: nodes.length - 1,
        matches: matchingHerdRecords(nodes, records, payload.species), isUpdate: Boolean(existing),
      });
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Import preview could not load. Check your connection and try again.');
    } finally {
      importInFlight.current = false;
      setImportBusy(false);
    }
  }

  async function confirmImport() {
    if (!importPreview || importInFlight.current) return;
    importInFlight.current = true;
    setImportBusy(true);
    setImportError('');
    setImportStatus('');
    try {
      const created = await saveWithTattooConfirmation((allowDuplicateTattoo) => apiFetch<Rabbit | { offlineQueued: true }>('/pedigrees/import', {
        method: 'POST',
        body: JSON.stringify({ ...importPreview.payload, allowDuplicateTattoo }),
      }));
      if (!created) return;
      if ('offlineQueued' in created) {
        setImportStatus('Import queued. It has not been checked or saved by the server yet.');
        return;
      }
      setImportPreview(null);
      setImportStatus(`Imported ${created.name} and ancestor tree!`);
      setImportJson('');
      setTimeout(() => navigate(`/rabbits/${created.id}`), 700);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not import this pedigree. Try again.');
    } finally {
      importInFlight.current = false;
      setImportBusy(false);
    }
  }

  const hiddenRecessives = useMemo(() => {
    if (!result) return [];
    return isCavy
      ? predictCavyHiddenRecessives(result.sire.genotype, result.dam.genotype)
      : predictHiddenRecessivePossibilities(result.sire.genotype, result.dam.genotype);
  }, [result, isCavy]);

  const activeCatalog: Array<RabbitVarietyEntry | CavyVarietyEntry> = isCavy
    ? CAVY_VARIETY_CATALOG
    : RABBIT_VARIETY_CATALOG;

  const activeColorGroups = isCavy
    ? ['all', 'Self', 'Agouti', 'Solid Agouti', 'Marked', 'Roan / Brindle / Tan']
    : [
        'all',
        'Self',
        'Agouti',
        'Shaded',
        'Wide Band',
        'Tan Pattern',
        'Ticked / Steel',
        'Harlequin / Tricolor',
        'Marked / Patterned',
      ];

  const filteredColors = useMemo(() => {
    const q = colorSearch.trim().toLowerCase();
    return activeCatalog.filter((entry) => {
      if (colorGroup !== 'all' && entry.group !== colorGroup) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.genotype.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q) ||
        (entry.aliases || []).some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [activeCatalog, colorSearch, colorGroup]);

  const selectedRecipes = useMemo(() => {
    if (!selectedColor) return [];
    return isCavy
      ? getCavyBreedingRecipes(selectedColor as CavyVarietyEntry)
      : getBreedingRecipesForVariety(selectedColor as RabbitVarietyEntry);
  }, [selectedColor, isCavy]);

  const renderCoat = (phenotype: string, size: number) =>
    isCavy ? (
      <CavyCoatIllustration phenotype={phenotype} size={size} />
    ) : (
      <BunnyCoatIllustration phenotype={phenotype} size={size} />
    );

  return (
    <div className="space-y-6">
      {tattooConfirmationDialog}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Pedigrees & Genetics</h1>
          <p className="text-sm text-stone-600">
            Preview projected 4-generation pedigrees, calculate Wright&apos;s Coefficient of Inbreeding (COI %), and predict{' '}
            {isCavy ? 'cavy pup' : 'rabbit kit'} coat colors using Punnett squares.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white rounded-xl border border-[#E5E2D8] p-1">
            <button
              type="button"
              onClick={() => setSpeciesTab('rabbit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                !isCavy ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              🐇 Rabbits
            </button>
            <button
              type="button"
              onClick={() => setSpeciesTab('cavy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                isCavy ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              🐹 Cavies (Guinea Pigs)
            </button>
          </div>
          <Link
            to="/ocr-import"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold shadow-xs shrink-0"
          >
            <ScanLine className="w-4 h-4" /> Scan Paper Pedigree (OCR)
          </Link>
        </div>
      </div>

      {/* Pair Selector */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold uppercase text-blue-700 mb-1.5">
            {isCavy ? 'Select Sire (Boar)' : 'Select Sire (Buck)'}
          </label>
          <select
            value={sireId}
            onChange={(e) => setSireId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
          >
            <option value="">{isCavy ? 'Choose a boar...' : 'Choose a buck...'}</option>
            {bucks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.prefix ? `${b.prefix} ` : ''}{b.name} — {b.variety || b.breed} {b.genotype ? `[${b.genotype}]` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-rose-700 mb-1.5">
            {isCavy ? 'Select Dam (Sow)' : 'Select Dam (Doe)'}
          </label>
          <select
            value={damId}
            onChange={(e) => setDamId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
          >
            <option value="">{isCavy ? 'Choose a sow...' : 'Choose a doe...'}</option>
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
                  Visual coat previews based on each parent&apos;s genotype (
                  {isCavy ? 'A B C E P S Rn' : 'A B C D E En V'}).
                </p>
              </div>
            </div>

            {/* Parent Visual Cross Bar */}
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#F9F8F4] border border-[#E5E2D8]">
              <div className="flex items-center gap-3">
                {renderCoat(result.sire.variety || (isCavy ? 'Golden Agouti' : 'Chestnut Agouti'), 58)}
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                    {isCavy ? 'Sire (Boar)' : 'Sire (Buck)'}
                  </div>
                  <div className="text-sm font-bold text-[#1C241E] truncate">
                    {result.sire.prefix ? `${result.sire.prefix} ` : ''}{result.sire.name}
                  </div>
                  <div className="text-xs text-stone-600">{result.sire.variety || result.sire.breed}</div>
                  <div className="text-[11px] font-mono text-stone-500 mt-0.5">
                    {result.sire.genotype || (isCavy ? 'aa B_ C_ E_ P_ S_' : 'A_ B_ C_ D_ E_')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 sm:border-l sm:border-stone-200 sm:pl-4">
                {renderCoat(result.dam.variety || 'Black', 58)}
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                    {isCavy ? 'Dam (Sow)' : 'Dam (Doe)'}
                  </div>
                  <div className="text-sm font-bold text-[#1C241E] truncate">
                    {result.dam.prefix ? `${result.dam.prefix} ` : ''}{result.dam.name}
                  </div>
                  <div className="text-xs text-stone-600">{result.dam.variety || result.dam.breed}</div>
                  <div className="text-[11px] font-mono text-stone-500 mt-0.5">
                    {result.dam.genotype || (isCavy ? 'aa B_ C_ E_ P_ S_' : 'A_ B_ C_ D_ E_')}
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
                        {renderCoat(o.phenotype, 68)}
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
                        {renderCoat(hr.phenotype, 56)}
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

      {/* ARBA Recognized Colors & Breeding Guide */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-lg text-[#1C241E]">
              <Palette className="w-5 h-5 text-[#1B4332]" /> ARBA Recognized {isCavy ? 'Cavy' : 'Rabbit'} Colors &amp; Breeding Guide ({activeCatalog.length})
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Click any {isCavy ? 'guinea pig' : 'bunny'} color below to see what parent combinations produce it (including carrier &amp; multi-scenario crosses).
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={colorSearch}
              onChange={(e) => setColorSearch(e.target.value)}
              placeholder="Search color or genotype..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {activeColorGroups.map((grp) => (
            <button
              key={grp}
              type="button"
              onClick={() => setColorGroup(grp)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition ${
                colorGroup === grp
                  ? 'bg-[#1B4332] text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {grp === 'all' ? `All (${activeCatalog.length})` : grp}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 max-h-[460px] overflow-y-auto pr-1">
          {filteredColors.map((entry) => (
            <button
              key={entry.name}
              type="button"
              onClick={() => setSelectedColor(entry)}
              className="text-left rounded-2xl border border-[#E5E2D8] hover:border-[#1B4332] hover:bg-[#FAFDFB] hover:shadow-xs transition p-3 flex flex-col items-center text-center gap-1.5 cursor-pointer"
            >
              {renderCoat(entry.name, 64)}
              <div className="font-bold text-xs text-[#1C241E] leading-tight">{entry.name}</div>
              <div className="text-[10px] text-stone-500">{entry.group}</div>
              <div className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                {entry.genotype}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Selected Color Breeding Recipes Modal */}
      {selectedColor && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelectedColor(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl border border-[#E5E2D8]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-3 z-10">
              <div className="flex items-center gap-3">
                <div className="p-1.5 rounded-xl bg-[#F9F8F4] border border-stone-200">
                  {renderCoat(selectedColor.name, 64)}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-lg text-[#1C241E]">{selectedColor.name}</h3>
                    <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                      {selectedColor.group}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-stone-600 mt-0.5">{selectedColor.genotype}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedColor(null)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-[#1B4332]">
                Parent Pairings That Produce {selectedColor.name} ({selectedRecipes.length}{' '}
                {selectedRecipes.length === 1 ? 'Scenario' : 'Scenarios'})
              </div>

              <div className="space-y-3">
                {selectedRecipes.map((sc, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-[#DCE8E0] bg-[#FAFDFB] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-sm text-[#1C241E]">
                        Scenario {idx + 1}: {sc.title}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1B4332] text-white text-[11px] font-bold">
                        {sc.chanceLabel}
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-stone-200">
                        {renderCoat(sc.parent1Variety, 52)}
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-blue-700">Parent 1</div>
                          <div className="font-bold text-xs text-[#1C241E] truncate">{sc.parent1Variety}</div>
                          <div className="font-mono text-[10.5px] text-stone-500">{sc.parent1Genotype}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-stone-200">
                        {renderCoat(sc.parent2Variety, 52)}
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-rose-700">Parent 2</div>
                          <div className="font-bold text-xs text-[#1C241E] truncate">{sc.parent2Variety}</div>
                          <div className="font-mono text-[10.5px] text-stone-500">{sc.parent2Genotype}</div>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-stone-600 leading-relaxed">{sc.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pedigree JSON Transfer Import */}
      <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5">
        <div className="flex items-center gap-2 font-bold text-base text-[#1C241E] mb-1">
          <Upload className="w-4 h-4 text-[#1B4332]" /> Import Digital Pedigree Transfer (JSON)
        </div>
        <p className="text-xs text-stone-500 mb-3">
          Paste a RabbitTree Transfer JSON exported from another breeder to preview the animal and ancestor tree before importing.
        </p>
        <form onSubmit={previewImport} className="space-y-3">
          <label htmlFor="pedigree-transfer-json" className="block text-sm font-semibold">Pedigree JSON</label>
          <textarea
            id="pedigree-transfer-json"
            rows={4}
            value={importJson}
            disabled={importBusy}
            onChange={(e) => {
              setImportJson(e.target.value);
              setImportPreview(null);
              setImportStatus('');
              setImportError('');
            }}
            placeholder='{"pedigree": { "name": "...", "sire": {...}, "dam": {...} }}'
            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-mono"
          />
          {importError && <p role="alert" className="text-sm text-red-800">{importError}</p>}
          {importStatus && <p role="status" className="text-sm font-medium text-emerald-700">{importStatus}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={importBusy || !importJson.trim()}
              className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold disabled:opacity-50">
              Preview pedigree import
            </button>
            {importBusy && <p role="status" className="text-sm">Working…</p>}
          </div>
          {importPreview && (
            <section aria-label="Pedigree import preview" className="space-y-2 rounded-xl border border-stone-300 p-3 text-sm">
              <p className="font-semibold">Import preview. Nothing has been saved.</p>
              <p>{importPreview.isUpdate ? 'Update existing animal:' : 'Create a new animal:'} <strong>{importPreview.animal}</strong> ({importPreview.payload.species}).</p>
              <p>{importPreview.ancestorCount} ancestor records to import.</p>
              <p>Possible matching records: {importPreview.matches.length}. A name, tattoo, or registration number match does not merge records automatically.</p>
              {!!importPreview.matches.length && (
                <ul className="list-disc pl-5 break-words">
                  {importPreview.matches.slice(0, 20).map((record) => (
                    <li key={record.id}>{record.prefix ? `${record.prefix} ` : ''}{record.name}{record.tattoo ? ` · ${record.tattoo}` : ''}</li>
                  ))}
                  {importPreview.matches.length > 20 && <li>And {importPreview.matches.length - 20} more matches.</li>}
                </ul>
              )}
              <button type="button" disabled={importBusy} onClick={() => void confirmImport()}
                className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold disabled:opacity-50">
                Confirm pedigree import
              </button>
            </section>
          )}
        </form>
      </div>
    </div>
  );
}
