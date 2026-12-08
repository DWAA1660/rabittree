import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { publicUrl } from '../lib/publicUrl';
import { ArrowLeft, BookOpen, CheckCircle2, Lightbulb, Search, Sparkles } from 'lucide-react';
import { PAGE_HELP_GUIDES, RABBITTREE_CHANGELOG, RABBITTREE_FEATURES } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';

function guideAnchor(route: string): string {
  const path = route.split('/').filter(Boolean).join('-').replace(/[^a-z0-9-]/gi, '').toLowerCase();
  return `guide-${path || 'overview'}${path && route.endsWith('/') ? '-detail' : ''}`;
}

export function HelpCenterPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState('');
  const { hash } = useLocation();
  const target = hash.slice(1);

  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [target]);

  async function copyGuide(anchor: string) {
    try {
      await navigator.clipboard.writeText(publicUrl(`/help#${anchor}`));
      setCopied('Guide link copied.');
    } catch {
      setCopied('Could not copy automatically. Open the guide link and copy the address.');
    }
  }

  const filtered = PAGE_HELP_GUIDES.filter((g) => {
    if (!search.trim() || guideAnchor(g.routePattern) === target) return true;
    const term = search.toLowerCase();
    return (
      g.title.toLowerCase().includes(term) ||
      g.shortDescription.toLowerCase().includes(term) ||
      g.steps.some((s) => s.toLowerCase().includes(term)) ||
      g.tips.some((t) => t.toLowerCase().includes(term)) ||
      (g.glossary || []).some((gl) => gl.term.toLowerCase().includes(term) || gl.definition.toLowerCase().includes(term))
    );
  });

  const allGlossary = PAGE_HELP_GUIDES.flatMap((g) => g.glossary || []);

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#1C241E]">
      <header className="bg-[#1B4332] text-white py-10 px-4">
        <div className="max-w-5xl mx-auto space-y-4">
          <div className="flex items-center justify-between">
            <Link
              to={user ? '/' : '/home'}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D8F3DC] hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" /> {user ? 'Back to Dashboard' : 'Back to Home Page'}
            </Link>
            <Link
              to="/home"
              className="text-xs font-semibold text-[#D8F3DC] hover:underline"
            >
              Feature Showcase ({RABBITTREE_FEATURES.length} features) →
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#D8F3DC] text-[#1B4332] flex items-center justify-center">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-3xl font-bold">RabbitTree Help Center</h1>
              <p className="text-sm text-[#D8F3DC]">
                Step-by-step walkthroughs, rabbitry glossary, and tips for every page in RabbitTree.
              </p>
            </div>
          </div>

          <div className="relative max-w-xl">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search help topics (e.g. OCR, COI, Punnett, iCal, ARBA legs, dress-out, QR)..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white text-[#1C241E] text-sm shadow-xs focus:outline-none"
            />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        <section id="install" className="scroll-mt-4 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
          <h2 className="text-xl font-bold">Install or update RabbitTree</h2>
          <p className="text-sm text-stone-700">You can install the website without an app store. This adds a launcher icon for the web app, not an Android or iOS test build.</p>
          <dl className="text-sm space-y-2">
            <div><dt className="font-bold">Android and desktop Chrome</dt><dd>Open RabbitTree in Chrome, then look in its menu for the option to install the site as an app. <a href="https://support.google.com/chrome/answer/9658361" className="underline">Chrome install help</a>.</dd></div>
            <div><dt className="font-bold">iPhone or iPad</dt><dd>In Safari, use Share → Add to Home Screen. Enable Open as Web App if offered. <a href="https://support.apple.com/guide/iphone/iphea86e5236/ios" className="underline">Safari install help</a>.</dd></div>
            <div><dt className="font-bold">Offline and updates</dt><dd>Open and sign in while connected first, and load the barn records you need. New requests still need a connection. When RabbitTree offers an update, save your work before applying it.</dd></div>
            <div><dt className="font-bold">Native testing</dt><dd>Use the <a href="https://github.com/DWAA1660/rabittree/actions/workflows/native-builds.yml" className="underline">GitHub native build workflow</a> if you have access. Test builds are not app store releases.</dd></div>
          </dl>
        </section>
        <p className="sr-only" role="status">{copied}</p>
        {/* Module Guides */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-[#1C241E]">
            Page-by-Page Walkthroughs ({filtered.length})
          </h2>
          <div className="grid md:grid-cols-2 gap-4">
            {filtered.map((g) => (
              <article id={guideAnchor(g.routePattern)} key={g.routePattern} className="scroll-mt-4 bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-base text-[#1C241E]">{g.title}</h3>
                  {user && !g.routePattern.endsWith('/') && (
                    <Link
                      to={g.routePattern}
                      className="text-xs font-bold text-[#1B4332] hover:underline shrink-0"
                    >
                      Open →
                    </Link>
                  )}
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-[#1B4332]">
                  <Link to={{ hash: `#${guideAnchor(g.routePattern)}` }} className="underline" aria-label={`Link to ${g.title}`}>Guide link</Link>
                  <button type="button" className="underline" onClick={() => void copyGuide(guideAnchor(g.routePattern))} aria-label={`Copy link to ${g.title}`}>Copy link</button>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">{g.shortDescription}</p>
                <ol className="space-y-1.5">
                  {g.steps.map((s, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-stone-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
                {g.tips.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-amber-900">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-600" /> Tips
                    </div>
                    {g.tips.map((t, i) => (
                      <div key={i} className="text-[11px] text-amber-900/90">• {t}</div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>

        {/* Glossary */}
        <section className="bg-white rounded-2xl border border-[#E5E2D8] p-6 space-y-4">
          <h2 className="text-xl font-bold text-[#1C241E]">Rabbitry &amp; Genetics Glossary</h2>
          <dl className="grid sm:grid-cols-2 gap-3">
            {allGlossary.map((item) => (
              <div key={item.term} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
                <dt className="font-bold text-sm text-[#1C241E]">{item.term}</dt>
                <dd className="text-xs text-stone-600 mt-1 leading-relaxed">{item.definition}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Changelog */}
        <section className="bg-white rounded-2xl border border-[#E5E2D8] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#1B4332]" />
            <h2 className="text-xl font-bold text-[#1C241E]">What&apos;s New in RabbitTree</h2>
          </div>
          <div className="divide-y divide-stone-100">
            {RABBITTREE_CHANGELOG.map((rel) => (
              <div key={rel.version} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-[#EDF6F0] text-[#1B4332]">
                    v{rel.version}
                  </span>
                  <span className="font-bold text-sm">{rel.title}</span>
                  <span className="text-xs text-stone-400">({rel.date})</span>
                </div>
                <ul className="text-xs text-stone-600 space-y-0.5 pl-2">
                  {rel.items.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
