import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import type { PedigreeAnalysis, PedigreeNode, Rabbit, WeightUnit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { PedigreeTree } from '../components/PedigreeTree';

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
    weightUnit: WeightUnit;
  } | null;
}

export function PublicPedigreePage() {
  const { shareToken } = useParams();
  const [data, setData] = useState<PublicPedigreePayload | null>(null);
  const [generations, setGenerations] = useState(4);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shareToken) return;
    apiFetch<PublicPedigreePayload>(`/public/pedigree/${shareToken}?generations=${generations}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [shareToken, generations]);

  if (error) {
    return <div className="min-h-screen flex items-center justify-center text-stone-600">{error}</div>;
  }
  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-stone-500">Loading digital pedigree...</div>;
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
                onClick={() => setGenerations(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  generations === g ? 'bg-[#1B4332] text-white' : 'bg-white border border-stone-300 text-stone-700'
                }`}
              >
                {g}-Gen
              </button>
            ))}
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print / PDF
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E2D8] p-6 shadow-xs">
          <div className="border-b-2 border-[#1B4332] pb-3 mb-4 flex flex-wrap justify-between items-end gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-[#1B4332]">
                Verified Digital Pedigree • COI {data.analysis.coiPercent}%
              </div>
              <h1 className="text-2xl font-bold text-[#1C241E]">
                {data.rabbitry?.name || 'RabbitTree Breeder'}
              </h1>
              <div className="text-xs text-stone-600">
                {[data.rabbitry?.ownerName, data.rabbitry?.location, data.rabbitry?.arbaNumber ? `ARBA #${data.rabbitry.arbaNumber}` : '']
                  .filter(Boolean)
                  .join(' • ')}
              </div>
            </div>
            <div className="text-right text-xs text-stone-600">
              <div>{data.rabbitry?.email}</div>
              <div>{data.rabbitry?.phone}</div>
            </div>
          </div>

          <PedigreeTree tree={data.tree} generations={generations} weightUnit={data.rabbitry?.weightUnit} readOnly />
        </div>
      </div>
    </div>
  );
}
