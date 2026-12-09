import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import type { PedigreeAnalysis, PedigreeNode, Rabbit, WeightUnit } from '@rabbittree/shared';
import { apiUrl, getToken } from '../lib/api';
import { PedigreeCertificate } from '../components/PedigreeCertificate';

interface PublicPedigreePayload {
  rabbit: Rabbit;
  tree: PedigreeNode;
  analysis: PedigreeAnalysis;
  rabbitry: {
    name: string;
    prefix: string;
    arbaNumber: string;
    ownerName: string;
    location: string;
    email: string;
    phone: string;
    avatarUrl?: string | null;
    weightUnit: WeightUnit;
  } | null;
}

type PrivatePedigreeInfo = { rabbitName?: string; rabbitry?: { name: string; slug: string } | null };
type PedigreeResult =
  | { kind: 'ready'; data: PublicPedigreePayload }
  | { kind: 'private'; info: PrivatePedigreeInfo }
  | { kind: 'not-found' | 'unavailable' };

export function PublicPedigreePage() {
  const { shareToken } = useParams();
  return <PublicPedigreeContent key={shareToken} shareToken={shareToken} />;
}

function PublicPedigreeContent({ shareToken }: { shareToken?: string }) {
  const [generations, setGenerations] = useState(4);
  const [attempt, setAttempt] = useState(0);
  const [completed, setCompleted] = useState<{ generations: number; attempt: number; result: PedigreeResult } | null>(null);

  useEffect(() => {
    if (!shareToken) return;
    const request = new AbortController();
    function finish(result: PedigreeResult) {
      if (!request.signal.aborted) setCompleted({ generations, attempt, result });
    }

    const token = getToken();
    async function load() {
      try {
        const response = await fetch(apiUrl(`/api/v1/public/pedigree/${encodeURIComponent(shareToken!)}?generations=${generations}`), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: request.signal,
          cache: 'no-store',
        });
        if (response.status === 404 || response.status === 410) {
          finish({ kind: 'not-found' });
          return;
        }
        const payload = await response.json();
        if (response.status === 403 && payload?.isPrivate === true) {
          finish({ kind: 'private', info: { rabbitName: payload.rabbitName, rabbitry: payload.rabbitry } });
        } else if (response.ok && payload?.rabbit && payload?.tree && payload?.analysis) {
          finish({ kind: 'ready', data: payload });
        } else {
          finish({ kind: 'unavailable' });
        }
      } catch {
        finish({ kind: 'unavailable' });
      }
    }
    void load();
    return () => request.abort();
  }, [shareToken, generations, attempt]);

  const result: PedigreeResult | null = !shareToken ? { kind: 'not-found' }
    : completed?.generations === generations && completed.attempt === attempt ? completed.result : null;

  if (result?.kind === 'private') {
    const privateInfo = result.info;
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] max-w-md w-full p-8 text-center space-y-4 shadow-xs [overflow-wrap:anywhere]">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1C241E]">Private Pedigree</h1>
          <p className="text-sm text-stone-600">
            The pedigree for <strong>{privateInfo.rabbitName || 'this rabbit'}</strong> is marked private by the breeder.
          </p>
          {privateInfo.rabbitry?.slug && (
            <Link
              to={`/r/${privateInfo.rabbitry.slug}`}
              className="inline-flex max-w-full items-center justify-center px-4 py-2.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#2D6A4F]"
            >
              Visit {privateInfo.rabbitry.name} to Request Pedigree
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (result?.kind === 'not-found' || result?.kind === 'unavailable') {
    const unavailable = result.kind === 'unavailable';
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-[#E5E2D8] max-w-md w-full p-8 text-center space-y-4">
          <h1 role={unavailable ? 'alert' : undefined} className="text-xl font-bold text-[#1C241E]">
            {unavailable ? 'Could not load this pedigree' : 'Shared pedigree not found'}
          </h1>
          <p className="text-sm text-stone-600">{unavailable
            ? 'The connection or server may be temporarily unavailable. You can retry without leaving this link.'
            : 'This link may have been removed or is no longer valid.'}</p>
          {unavailable && (
            <button type="button" onClick={() => setAttempt((previous) => previous + 1)} className="px-4 py-2 rounded-xl bg-[#1B4332] text-white text-sm font-bold">
              Retry loading pedigree
            </button>
          )}
        </div>
      </div>
    );
  }
  const data = result?.kind === 'ready' ? result.data : null;
  if (!data && completed?.result.kind !== 'ready') {
    return <div role="status" className="min-h-screen flex items-center justify-center text-stone-500">Loading digital pedigree...</div>;
  }

  return (
    <div className="min-h-screen bg-[#F6F5F0] py-6 px-4">
      <div className="max-w-7xl mx-auto space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">🐇</span>
            <span className="font-bold text-[#1B4332]">RabbitTree Digital Pedigree</span>
          </div>
          <div className="flex items-center gap-2">
            {[4, 6, 8].map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={generations === g}
                onClick={() => setGenerations(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  generations === g ? 'bg-[#1B4332] text-white' : 'bg-white border border-stone-300 text-stone-700'
                }`}
              >
                {g}-Gen
              </button>
            ))}
          </div>
        </div>

        {data ? <PedigreeCertificate
          rabbit={data.rabbit}
          tree={data.tree}
          analysis={data.analysis}
          generations={generations}
          weightUnit={data.rabbitry?.weightUnit}
          rabbitry={data.rabbitry}
          readOnly
        /> : <p role="status" className="text-center text-stone-500">Loading digital pedigree...</p>}
      </div>
    </div>
  );
}
