import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, CheckCircle2, HelpCircle, Lightbulb, Search, Sparkles, X } from 'lucide-react';
import {
  PAGE_HELP_GUIDES,
  RABBITTREE_CHANGELOG,
  getHelpGuideForPath,
} from '@rabbittree/shared';

interface HelpDrawerProps {
  open: boolean;
  onClose: () => void;
  footer?: React.ReactNode;
}

export function HelpDrawer({ open, onClose, footer }: HelpDrawerProps) {
  const { pathname } = useLocation();
  const [tab, setTab] = useState<'page' | 'all' | 'changelog'>('page');
  const [search, setSearch] = useState('');

  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  if (!open) return null;

  const currentGuide = getHelpGuideForPath(pathname);

  const filteredGuides = PAGE_HELP_GUIDES.filter((g) => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      g.title.toLowerCase().includes(term) ||
      g.shortDescription.toLowerCase().includes(term) ||
      g.steps.some((s) => s.toLowerCase().includes(term)) ||
      g.tips.some((t) => t.toLowerCase().includes(term))
    );
  });

  return (
    <dialog ref={dialog} className="workspace-help no-print" aria-labelledby="workspace-help-title" onCancel={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="bg-white h-full flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-[#1B4332] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#D8F3DC]" />
            <div>
              <h2 id="workspace-help-title" className="font-bold text-base leading-tight">RabbitTree Help &amp; Guides</h2>
              <p className="text-[11px] text-[#B7E4C7]">Step-by-step help for every tool</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            aria-label="Close help"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="p-2 bg-stone-50 border-b border-stone-200 grid grid-cols-3 gap-1">
          <button
            onClick={() => setTab('page')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'page' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-200/70'
            }`}
          >
            This Screen
          </button>
          <button
            onClick={() => setTab('all')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'all' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-200/70'
            }`}
          >
            All Guides
          </button>
          <button
            onClick={() => setTab('changelog')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'changelog' ? 'bg-[#1B4332] text-white' : 'text-stone-600 hover:bg-stone-200/70'
            }`}
          >
            What&apos;s New
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'page' && (
            <>
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EDF6F0] text-[#1B4332]">
                  Current Page Guide
                </span>
                <h3 className="font-bold text-lg text-[#1C241E]">{currentGuide.title}</h3>
                <p className="text-sm text-stone-600 leading-relaxed">{currentGuide.shortDescription}</p>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  How to Use This Page
                </div>
                <ol className="space-y-2.5">
                  {currentGuide.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-stone-700">
                      <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-snug">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {currentGuide.tips.length > 0 && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Lightbulb className="w-4 h-4 text-amber-600" /> Pro Tips
                  </div>
                  <ul className="space-y-1.5 text-xs text-amber-900/90 leading-relaxed">
                    {currentGuide.tips.map((tip, i) => (
                      <li key={i}>• {tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {currentGuide.glossary && currentGuide.glossary.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Helpful Rabbitry Terms
                  </div>
                  <dl className="space-y-2">
                    {currentGuide.glossary.map((item) => (
                      <div key={item.term} className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                        <dt className="text-xs font-bold text-[#1C241E]">{item.term}</dt>
                        <dd className="text-xs text-stone-600 mt-0.5 leading-relaxed">{item.definition}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </>
          )}

          {tab === 'all' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search guides (COI, OCR, breed chain, legs...)"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 text-xs"
                />
              </div>

              <div className="space-y-3">
                {filteredGuides.map((g) => (
                  <div key={g.routePattern} className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-1.5">
                    <div className="font-bold text-sm text-[#1C241E]">{g.title}</div>
                    <p className="text-xs text-stone-600 leading-relaxed">{g.shortDescription}</p>
                    <ul className="space-y-1 pt-1 text-xs text-stone-700">
                      {g.steps.slice(0, 2).map((s, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'changelog' && (
            <div className="space-y-4">
              {RABBITTREE_CHANGELOG.map((rel) => (
                <div key={rel.version} className="p-4 rounded-2xl border border-stone-200 bg-stone-50/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-xs px-2 py-0.5 rounded bg-[#EDF6F0] text-[#1B4332]">
                      <Sparkles className="w-3 h-3" /> v{rel.version}
                    </span>
                    <span className="text-[11px] text-stone-500">{rel.date}</span>
                  </div>
                  <div className="font-bold text-sm text-[#1C241E]">{rel.title}</div>
                  <ul className="space-y-1 text-xs text-stone-600">
                    {rel.items.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {footer && <div className="px-4 py-3 border-t border-stone-200">{footer}</div>}
        {/* Footer */}
        <div className="p-4 border-t border-stone-200 bg-stone-50 flex items-center justify-between gap-2">
          <Link
            to="/help"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B4332] hover:underline"
          >
            <BookOpen className="w-3.5 h-3.5" /> Open Full Help Center
          </Link>
          <Link
            to="/home"
            onClick={onClose}
            className="text-xs font-semibold text-stone-600 hover:text-[#1B4332]"
          >
            Feature Showcase →
          </Link>
        </div>
      </div>
    </dialog>
  );
}
