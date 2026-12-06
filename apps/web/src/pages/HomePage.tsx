import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Dna,
  GitFork,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_BREED_CHAINS,
  RABBITTREE_CHANGELOG,
  RABBITTREE_FEATURES,
  addDays,
  describePhenotype,
  parseGenotype,
  parseOcrPedigree,
  predictOffspringColors,
  type PedigreeNode,
} from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';
import { PedigreeTree } from '../components/PedigreeTree';

const DEMO_TREE: PedigreeNode = {
  id: 'demo-root',
  generation: 1,
  position: 'root',
  prefix: 'Meadowbrook',
  name: 'Juniper',
  breederName: 'Meadowbrook Rabbitry',
  tattoo: 'MB14',
  registrationNumber: 'R-9812',
  gcNumber: '',
  sex: 'doe',
  breed: 'Holland Lop',
  variety: 'Broken Blue Tort',
  genotype: 'aa BB CC dd ee Enen',
  dob: '2026-08-18',
  weightGrams: 1304,
  legsCount: 1,
  sire: {
    id: 'demo-s',
    generation: 2,
    position: 'S',
    prefix: 'Meadowbrook',
    name: 'Bramble',
    breederName: 'Meadowbrook Rabbitry',
    tattoo: 'MB01',
    registrationNumber: 'R-9541',
    gcNumber: 'GC-622',
    sex: 'buck',
    breed: 'Holland Lop',
    variety: 'Broken Black Tort',
    genotype: 'aa BB CC Dd ee Enen',
    dob: '2024-04-12',
    weightGrams: 1673,
    legsCount: 3,
    sire: {
      id: 'demo-ss',
      generation: 3,
      position: 'SS',
      prefix: 'Pinecrest',
      name: 'Thunderbolt',
      breederName: 'Pinecrest Lops',
      tattoo: 'PC44',
      registrationNumber: 'R-8821',
      gcNumber: 'GC-412',
      sex: 'buck',
      breed: 'Holland Lop',
      variety: 'Black Tort',
      genotype: 'aa BB CC Dd ee',
      dob: '2023-03-14',
      weightGrams: 1701,
      sire: null,
      dam: null,
    },
    dam: {
      id: 'demo-sd',
      generation: 3,
      position: 'SD',
      prefix: 'Pinecrest',
      name: 'Maple Sugar',
      breederName: 'Pinecrest Lops',
      tattoo: 'PC51',
      registrationNumber: 'R-8904',
      gcNumber: '',
      sex: 'doe',
      breed: 'Holland Lop',
      variety: 'Broken Black Tort',
      genotype: 'aa BB CC Dd ee Enen',
      dob: '2023-05-02',
      weightGrams: 1758,
      sire: null,
      dam: null,
    },
  },
  dam: {
    id: 'demo-d',
    generation: 2,
    position: 'D',
    prefix: 'Meadowbrook',
    name: 'Clover',
    breederName: 'Meadowbrook Rabbitry',
    tattoo: 'MB02',
    registrationNumber: 'R-9602',
    gcNumber: '',
    sex: 'doe',
    breed: 'Holland Lop',
    variety: 'Blue Tortoiseshell',
    genotype: 'aa BB CC dd ee',
    dob: '2024-05-18',
    weightGrams: 1758,
    legsCount: 1,
    sire: {
      id: 'demo-ds',
      generation: 3,
      position: 'DS',
      prefix: 'Oakridge',
      name: 'Blue Ridge',
      breederName: 'Oakridge Rabbitry',
      tattoo: 'OR12',
      registrationNumber: 'R-9012',
      gcNumber: 'GC-508',
      sex: 'buck',
      breed: 'Holland Lop',
      variety: 'Blue Tort',
      genotype: 'aa BB CC dd ee',
      dob: '2023-04-20',
      weightGrams: 1644,
      sire: null,
      dam: null,
    },
    dam: {
      id: 'demo-dd',
      generation: 3,
      position: 'DD',
      prefix: 'Oakridge',
      name: 'Cinnamon Roll',
      breederName: 'Oakridge Rabbitry',
      tattoo: 'OR19',
      registrationNumber: '',
      gcNumber: '',
      sex: 'doe',
      breed: 'Holland Lop',
      variety: 'Orange',
      genotype: 'Aa BB CC DD ee',
      dob: '2023-06-11',
      weightGrams: 1786,
      sire: null,
      dam: null,
    },
  },
};

const SAMPLE_OCR_TEXT = `Official ARBA Pedigree
Name: Meadowbrook's Velvet Thunder
Ear #: VT42
Sex: Buck
Breed: Holland Lop
Variety: Broken Black Tort
DOB: 04/12/2025
Weight: 3 lb 12 oz
Genotype: aa BB CC Dd ee Enen

Sire: Pinecrest Thunderbolt
Ear #: PC44 | GC #: GC-412 | Black Tort

Dam: Oakridge Maple Sugar
Ear #: OR51 | Broken Blue Tort`;

export function HomePage() {
  const { user } = useAuth();
  const [demoTab, setDemoTab] = useState<'genetics' | 'pedigree' | 'chain' | 'ocr'>('genetics');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Interactive Genetics Demo state
  const [sireGeno, setSireGeno] = useState('aa BB CC Dd ee Enen');
  const [damGeno, setDamGeno] = useState('aa BB CC dd ee');
  const geneticsOutcomes = useMemo(() => predictOffspringColors(sireGeno, damGeno), [sireGeno, damGeno]);

  // Interactive Breed Chain Demo state
  const [bredDate, setBredDate] = useState(new Date().toISOString().slice(0, 10));
  const [chainIdx, setChainIdx] = useState(0);

  // Interactive OCR Demo state
  const [ocrSample, setOcrSample] = useState(SAMPLE_OCR_TEXT);
  const ocrPreview = useMemo(() => parseOcrPedigree({ rawText: ocrSample }), [ocrSample]);

  const categories = ['All', 'Core Herd', 'Genetics & Pedigrees', 'Breeding & Barn', 'Business & Mobile'];
  const filteredFeatures =
    categoryFilter === 'All'
      ? RABBITTREE_FEATURES
      : RABBITTREE_FEATURES.filter((f) => f.category === categoryFilter);

  const latestRelease = RABBITTREE_CHANGELOG[0];

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#1C241E]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-[#F6F5F0]/90 backdrop-blur border-b border-[#E5E2D8]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <Link to="/home" className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#1B4332] text-[#D8F3DC] flex items-center justify-center text-base sm:text-lg shadow-xs shrink-0">
              🐇
            </span>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base leading-tight text-[#1C241E] truncate">RabbitTree</div>
              <div className="hidden sm:block text-[10px] font-semibold text-stone-500">v{latestRelease.version} • Rabbitry Management</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <a href="#interactive-demo" className="hover:text-[#1B4332]">Live Demos</a>
            <a href="#features" className="hover:text-[#1B4332]">Features ({RABBITTREE_FEATURES.length})</a>
            <Link to="/marketplace" className="hover:text-[#1B4332] font-semibold text-[#1B4332]">For Sale</Link>
            <a href="#whats-new" className="hover:text-[#1B4332]">What&apos;s New</a>
            <Link to="/help" className="hover:text-[#1B4332]">Help</Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {user ? (
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap"
              >
                Open My Barn <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/auth?mode=login"
                  className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold text-stone-700 hover:bg-stone-200/70 whitespace-nowrap"
                >
                  Sign In
                </Link>
                <Link
                  to="/auth?mode=register"
                  className="inline-flex items-center gap-1 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap"
                >
                  <span className="sm:hidden">Sign Up</span>
                  <span className="hidden sm:inline">Sign Up Free</span>
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#1B4332] to-[#143326] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="max-w-3xl space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] sm:text-xs font-semibold text-[#D8F3DC] max-w-full">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">v{latestRelease.version} — {latestRelease.title}</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1]">
              Modern rabbitry management — built for breeders, free to join.
            </h1>

            <p className="text-base sm:text-lg text-[#D8F3DC]/90 leading-relaxed">
              RabbitTree brings every barn record together on <strong>Web, iOS, and Android</strong>.
              Track breeders, scan paper pedigrees from photos, calculate Wright&apos;s COI &amp; coat color genetics, automate breed chains, print QR cage cards, log ARBA legs, and measure breeder ROI — all in one account.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to={user ? '/' : '/auth?mode=register'}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#D8F3DC] hover:bg-white text-[#1B4332] font-bold text-sm shadow-md transition"
              >
                {user ? 'Open My Barn' : 'Create Your Free Rabbitry Account'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#interactive-demo"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold text-sm transition"
              >
                Try Live Feature Demos
              </a>
              <Link
                to="/help"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-[#D8F3DC] font-semibold text-sm transition"
              >
                <BookOpen className="w-4 h-4" /> Read Guides
              </Link>
            </div>

            <div className="pt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#B7E4C7]">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" /> Works on Web, iOS &amp; Android + Offline Barn Mode
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> Your Data Stays Yours • Full JSON &amp; CSV Exports
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ScanLine className="w-4 h-4" /> Instant Photo Pedigree Scanner (OCR)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Simple 3-Step Onboarding Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-10">
        <div className="grid md:grid-cols-3 gap-4">
          {[
            {
              step: '1',
              title: 'Create Your Free Account',
              desc: 'Sign up in 30 seconds with your rabbitry name and pedigree prefix — optionally load a sample herd to explore first.',
            },
            {
              step: '2',
              title: 'Add or Photo-Scan Your Herd',
              desc: 'Enter breeders manually or snap a photo of paper ARBA pedigrees to auto-import up to 4 generations.',
            },
            {
              step: '3',
              title: 'Run Your Barn From Anywhere',
              desc: 'Automate breeding schedules, sync tasks to your phone calendar, print QR cage cards, and share public for-sale pages.',
            },
          ].map((item) => (
            <div key={item.step} className="bg-white rounded-2xl border border-[#E5E2D8] p-5 shadow-xs flex gap-3.5">
              <span className="w-8 h-8 rounded-xl bg-[#EDF6F0] text-[#1B4332] font-extrabold text-sm flex items-center justify-center shrink-0">
                {item.step}
              </span>
              <div>
                <div className="font-bold text-sm text-[#1C241E]">{item.title}</div>
                <p className="text-xs text-stone-600 mt-1 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Live Feature Playground */}
      <section id="interactive-demo" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[#2D6A4F]">Interactive Feature Playground</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1C241E] mt-1">
              Test RabbitTree&apos;s live engines right here
            </h2>
          </div>
          <p className="text-sm text-stone-600 max-w-md">
            Every tool below runs the exact same live engine powering your rabbitry — no account needed to try them out.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'genetics', label: 'Coat Color Punnett Lab', icon: Dna },
            { id: 'pedigree', label: '4–8 Gen Pedigree & COI', icon: GitFork },
            { id: 'chain', label: 'Automated Breed Chain', icon: CalendarCheck },
            { id: 'ocr', label: 'OCR Pedigree Auto-Parser', icon: ScanLine },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setDemoTab(id as any)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition ${
                demoTab === id
                  ? 'bg-[#1B4332] text-white shadow-xs'
                  : 'bg-white border border-[#E5E2D8] text-stone-700 hover:border-[#1B4332]'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-3xl border border-[#E5E2D8] p-6 shadow-xs">
          {/* Demo 1: Live Genetics Calculator */}
          {demoTab === 'genetics' && (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <h3 className="font-bold text-lg text-[#1C241E]">Live Coat Color Predictor</h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Edit either genotype or click a preset pairing to calculate exact Punnett square probabilities across A, B, C, D, E, En, and V loci.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Broken Black Tort × Blue Tort', s: 'aa BB CC Dd ee Enen', d: 'aa BB CC dd ee' },
                    { label: 'Chestnut × REW Carrier', s: 'Aa BB Cc Dd EE', d: 'aa bb cc dd ee' },
                    { label: 'Sable Point × Black Otter', s: 'aa BB cchl c Dd ee', d: 'at a BB Cc DD Ee' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      onClick={() => { setSireGeno(preset.s); setDamGeno(preset.d); }}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#EDF6F0] text-[#1B4332] hover:bg-[#D8F3DC] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-blue-700 mb-1">Sire Genotype</label>
                    <input
                      value={sireGeno}
                      onChange={(e) => setSireGeno(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 font-mono text-sm"
                    />
                    <div className="text-xs text-stone-500 mt-1">
                      Phenotype: <strong className="text-stone-800">{describePhenotype(parseGenotype(sireGeno))}</strong>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-rose-700 mb-1">Dam Genotype</label>
                    <input
                      value={damGeno}
                      onChange={(e) => setDamGeno(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 font-mono text-sm"
                    />
                    <div className="text-xs text-stone-500 mt-1">
                      Phenotype: <strong className="text-stone-800">{describePhenotype(parseGenotype(damGeno))}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-[#F6F5F0] rounded-2xl p-5 space-y-3">
                <div className="font-bold text-sm text-[#1C241E]">
                  Predicted Offspring Coat Outcomes ({geneticsOutcomes.length} varieties)
                </div>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {geneticsOutcomes.map((o) => (
                    <div key={o.phenotype} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[#1C241E]">{o.phenotype}</span>
                        <span className="font-mono text-stone-600">
                          {o.genotypeSummary} • <strong className="text-[#1B4332]">{o.probability}%</strong>
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-white overflow-hidden border border-stone-200">
                        <div
                          className="h-full bg-[#2D6A4F] rounded-full transition-all"
                          style={{ width: `${Math.min(100, o.probability)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Demo 2: Interactive Pedigree Tree */}
          {demoTab === 'pedigree' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-lg text-[#1C241E]">Branded Multi-Generation Pedigree Tree</h3>
                  <p className="text-xs text-stone-500">
                    Expand up to 8 generations digitally, print clean 4-generation ARBA certificates, or share live web links with buyers.
                  </p>
                </div>
                <div className="flex gap-2">
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    Wright COI: 0% (Outcross)
                  </span>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-100 text-amber-800">
                    GC Ancestors Tracked
                  </span>
                </div>
              </div>
              <PedigreeTree tree={DEMO_TREE} generations={3} weightUnit="lbs_oz" readOnly />
            </div>
          )}

          {/* Demo 3: Automated Breed Chain Calculator */}
          {demoTab === 'chain' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h3 className="font-bold text-lg text-[#1C241E]">Automated Breed Chain Timeline</h3>
                  <p className="text-xs text-stone-500">
                    Pick a breeding date to preview every milestone RabbitTree automatically adds to your schedule and iCal feed.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={chainIdx}
                    onChange={(e) => setChainIdx(Number(e.target.value))}
                    className="px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold bg-white"
                  >
                    {DEFAULT_BREED_CHAINS.map((c, idx) => (
                      <option key={c.name} value={idx}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={bredDate}
                    onChange={(e) => setBredDate(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {DEFAULT_BREED_CHAINS[chainIdx].steps.map((step) => (
                  <div key={step.dayOffset} className="p-3.5 rounded-2xl bg-[#F6F5F0] border border-[#E5E2D8] space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-[#1B4332]">Day +{step.dayOffset}</span>
                      <span className="font-semibold text-stone-700">{addDays(bredDate, step.dayOffset)}</span>
                    </div>
                    <div className="font-bold text-sm text-[#1C241E]">{step.title}</div>
                    <p className="text-[11px] text-stone-600 leading-snug">{step.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Demo 4: Live OCR Parser Preview */}
          {demoTab === 'ocr' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="space-y-2">
                <h3 className="font-bold text-lg text-[#1C241E]">OCR Photo Pedigree Auto-Parser</h3>
                <p className="text-xs text-stone-500">
                  Snap or paste a pedigree photo and RabbitTree reads the text &amp; columns to map every rabbit and ancestor automatically. Try editing the sample below:
                </p>
                <textarea
                  rows={11}
                  value={ocrSample}
                  onChange={(e) => setOcrSample(e.target.value)}
                  className="w-full p-3 rounded-2xl border border-stone-300 font-mono text-xs bg-[#F6F5F0]"
                />
              </div>
              <div className="bg-[#EDF6F0] border border-[#B7E4C7] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[#1B4332]">Instant Structured Extraction</span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white text-[#1B4332]">
                    {ocrPreview.ancestorsFound} ancestors detected
                  </span>
                </div>
                <div className="bg-white rounded-xl p-3.5 border border-[#B7E4C7] space-y-1 text-xs">
                  <div className="font-bold text-sm text-[#1C241E]">
                    {ocrPreview.pedigree.prefix} {ocrPreview.pedigree.name || '—'}
                  </div>
                  <div className="text-stone-600">
                    Tattoo: <strong className="font-mono">{ocrPreview.pedigree.tattoo || '—'}</strong> •{' '}
                    Breed: <strong>{ocrPreview.pedigree.breed || '—'}</strong> •{' '}
                    Variety: <strong>{ocrPreview.pedigree.variety || '—'}</strong>
                  </div>
                  <div className="text-stone-600">
                    DOB: <strong>{ocrPreview.pedigree.dob || '—'}</strong> •{' '}
                    Weight: <strong>{ocrPreview.pedigree.weightGrams ? `${ocrPreview.pedigree.weightGrams} g` : '—'}</strong> •{' '}
                    Genotype: <strong className="font-mono text-emerald-800">{ocrPreview.pedigree.genotype || '—'}</strong>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="bg-white rounded-xl p-3 border-l-4 border-l-blue-500">
                    <div className="text-[10px] font-bold uppercase text-blue-700">Sire</div>
                    <div className="font-bold text-[#1C241E]">{ocrPreview.pedigree.sire?.name || '—'}</div>
                    <div className="text-stone-500">
                      {ocrPreview.pedigree.sire?.tattoo} • {ocrPreview.pedigree.sire?.variety}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl p-3 border-l-4 border-l-rose-500">
                    <div className="text-[10px] font-bold uppercase text-rose-700">Dam</div>
                    <div className="font-bold text-[#1C241E]">{ocrPreview.pedigree.dam?.name || '—'}</div>
                    <div className="text-stone-500">
                      {ocrPreview.pedigree.dam?.tattoo} • {ocrPreview.pedigree.dam?.variety}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Dynamic All-Features Showcase Grid (Auto-updated from RABBITTREE_FEATURES) */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[#2D6A4F]">Full Feature Catalog</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1C241E] mt-1">
              Everything built into RabbitTree today
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#1B4332] text-white'
                    : 'bg-white border border-[#E5E2D8] text-stone-700 hover:border-[#1B4332]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredFeatures.map((feat) => (
            <div
              key={feat.id}
              className="bg-white rounded-2xl border border-[#E5E2D8] p-5 flex flex-col justify-between space-y-4 hover:border-[#1B4332] hover:shadow-sm transition"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-500">{feat.category}</span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      feat.isNew
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-[#EDF6F0] text-[#1B4332]'
                    }`}
                  >
                    {feat.badge}
                  </span>
                </div>
                <h3 className="font-bold text-base text-[#1C241E]">{feat.title}</h3>
                <p className="text-xs text-stone-600 leading-relaxed">{feat.summary}</p>
                <ul className="space-y-1.5 pt-1">
                  {feat.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2 text-xs text-stone-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                to={user ? feat.route : '/auth?mode=register'}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#1B4332] hover:underline pt-1"
              >
                {user ? 'Open tool' : 'Try this feature'} <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Auto-Updated What's New Changelog */}
      <section id="whats-new" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white rounded-3xl border border-[#E5E2D8] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-[#2D6A4F]">Living Release Log</div>
              <h2 className="text-2xl font-bold text-[#1C241E] mt-1">What&apos;s New in RabbitTree</h2>
            </div>
            <Link to="/help" className="text-xs font-bold text-[#1B4332] hover:underline">
              Open Full Help Center →
            </Link>
          </div>

          <div className="divide-y divide-stone-100">
            {RABBITTREE_CHANGELOG.map((rel) => (
              <div key={rel.version} className="py-4 first:pt-0 last:pb-0 grid md:grid-cols-12 gap-3">
                <div className="md:col-span-3">
                  <span className="inline-block font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-[#EDF6F0] text-[#1B4332]">
                    v{rel.version}
                  </span>
                  <div className="text-xs text-stone-500 mt-1">{rel.date}</div>
                </div>
                <div className="md:col-span-9 space-y-1.5">
                  <div className="font-bold text-sm text-[#1C241E]">{rel.title}</div>
                  <ul className="space-y-1 text-xs text-stone-600">
                    {rel.items.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Sign-Up Call to Action Banner */}
      {!user && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
          <div className="rounded-3xl bg-[#1B4332] text-white p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-2 text-center md:text-left">
              <h2 className="text-2xl sm:text-3xl font-bold">Ready to organize your rabbitry?</h2>
              <p className="text-sm text-[#D8F3DC] max-w-xl">
                Create your free RabbitTree account in seconds — start with an empty barn or load a sample herd to test every feature right away.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                to="/auth?mode=register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D8F3DC] hover:bg-white text-[#1B4332] font-bold text-sm shadow-sm"
              >
                Sign Up Free <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/auth?mode=login"
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold text-sm"
              >
                Sign In
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="border-t border-[#E5E2D8] bg-white py-10 px-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-left">
            <div className="font-bold text-base text-[#1C241E]">🐇 RabbitTree</div>
            <p className="text-xs text-stone-500">
              Modern rabbitry management for Web, iOS &amp; Android — built for breeders and growing with every update.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/help"
              className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Help Center &amp; Guides
            </Link>
            <Link
              to={user ? '/' : '/auth?mode=register'}
              className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#2D6A4F]"
            >
              {user ? 'Back to Dashboard' : 'Sign Up Free'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
