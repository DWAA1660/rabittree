import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, MessageSquare, Search, Settings, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { readMarketplaceFilters } from '../lib/marketplaceFilters';
import { removeMarketplaceSearch, savedMarketplaceSearches } from '../lib/savedMarketplaceSearches';

const buyerActions = [
  { label: 'Browse Marketplace', detail: 'Find rabbits and cavies for sale.', to: '/marketplace', icon: Search },
  { label: 'Listing inquiries', detail: 'Open your messages with sellers.', to: '/messages', icon: MessageSquare },
  { label: 'Find transportation', detail: 'Browse existing routes and available spaces.', to: '/deliveries?tab=trains', icon: Truck },
  { label: 'Track my transport requests', detail: 'See confirmations and changes that need you.', to: '/deliveries?tab=dash#buyer-transport-requests', icon: Truck },
] as const;

function searchLabel(query: string): string {
  const f = readMarketplaceFilters(new URLSearchParams(query));
  const sortText = { newest: '', routes_desc: 'Most route options first', price_asc: 'Lowest price first', price_desc: 'Highest price first' };
  return [
    f.q ? `“${f.q}”` : '', f.breed !== 'all' ? f.breed : '',
    f.species === 'rabbit' ? 'Rabbits' : f.species === 'cavy' ? 'Cavies' : '',
    f.sex === 'buck' ? 'Bucks / boars' : f.sex === 'doe' ? 'Does / sows' : '',
    f.maxPrice ? `Up to ${f.maxPrice} (listing currency)` : '',
    f.hasRoutes ? 'Has route options' : '', sortText[f.sort],
  ].filter(Boolean).join(' · ');
}

function SavedSearches({ userId }: { userId: string }) {
  const [searches, setSearches] = useState(() => savedMarketplaceSearches(userId));
  const [error, setError] = useState('');
  function remove(query: string) {
    try {
      removeMarketplaceSearch(userId, query);
      setSearches(savedMarketplaceSearches(userId));
      setError('');
    } catch {
      setError('Could not remove this saved search from this device.');
    }
  }
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3" aria-labelledby="shopping-saved-searches">
      <h2 id="shopping-saved-searches" className="text-lg font-bold text-[#1C241E]">Saved searches</h2>
      <p className="text-sm text-stone-600">Save filtered searches from Marketplace to revisit them on this device.</p>
      {error && <p className="text-sm text-red-800" role="alert">{error}</p>}
      {searches.length ? (
        <ul className="divide-y divide-stone-100">
          {searches.map((query) => (
            <li key={query} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link className="min-w-0 max-w-full font-semibold underline text-[#1B4332] [overflow-wrap:anywhere]" to={`/marketplace?${query}`}>
                {searchLabel(query)}
              </Link>
              <button className="workspace-button" type="button" aria-label={`Remove saved search: ${searchLabel(query)}`}
                onClick={() => remove(query)}>Remove</button>
            </li>
          ))}
        </ul>
      ) : (
        <Link to="/marketplace" className="workspace-button">Browse and save a search</Link>
      )}
    </section>
  );
}

export function ShoppingStartPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-5">
      <header className="transport-heading">
        <div>
          <h1>Shopping Workspace</h1>
          <p>Browse animals, follow up with sellers, and plan a pickup or route.</p>
        </div>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {buyerActions.map(({ label, detail, to, icon: Icon }) => (
          <Link key={to} className="rounded-2xl border border-stone-200 bg-white p-4 hover:border-[#2D6A4F]" to={to}>
            <Icon size={21} aria-hidden="true" className="mb-2 text-[#1B4332]" />
            <h2 className="font-bold text-[#1C241E]">{label}</h2>
            <p className="text-sm text-stone-600">{detail}</p>
          </Link>
        ))}
      </div>
      {user && <SavedSearches key={user.id} userId={user.id} />}
      <div className="flex flex-wrap gap-2">
        <Link to="/" className="workspace-button"><Home size={17} /> Rabbitry overview</Link>
        <Link to="/settings#workspace-start-view" className="workspace-button"><Settings size={17} /> Choose your start page</Link>
      </div>
    </div>
  );
}
