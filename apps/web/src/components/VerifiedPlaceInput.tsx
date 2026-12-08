import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface GeoSuggestion {
  label: string;
  secondary: string;
  lat: number;
  lon: number;
}

const VENUE_QUICK_CHIPS = ['Fairgrounds', 'Expo Center', 'Tractor Supply', 'Travel Stop', 'Walmart'];

interface VerifiedPlaceInputProps {
  id?: string;
  allowManual?: boolean;
  kind: 'city' | 'address';
  value: string;
  verified: boolean;
  near?: string;
  nearLat?: number | null;
  nearLon?: number | null;
  publicSearch?: boolean;
  placeholder: string;
  required?: boolean;
  onChange: (next: { value: string; verified: boolean; lat?: number | null; lon?: number | null }) => void;
}

export function VerifiedPlaceInput({
  id,
  allowManual = false,
  kind,
  value,
  verified,
  near,
  nearLat,
  nearLon,
  publicSearch = false,
  placeholder,
  required,
  onChange,
}: VerifiedPlaceInputProps) {
  const [suggestions, setSuggestions] = useState<GeoSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    abortRef.current?.abort();
    requestSeqRef.current += 1;
    setSuggestions([]);
    setSearchFailed(false);
    setLoading(false);
  }, [near, nearLat, nearLon]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function runSearch(queryText: string, immediate = false) {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    abortRef.current?.abort();
    const seq = ++requestSeqRef.current;
    setSearchFailed(false);

    if (queryText.trim().length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    setOpen(true);
    setLoading(true);
    const delay = immediate ? 0 : 320;
    timerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const qs = new URLSearchParams({ q: queryText.trim(), kind });
        if (near) qs.set('near', near);
        if (nearLat !== undefined && nearLat !== null) qs.set('nearLat', String(nearLat));
        if (nearLon !== undefined && nearLon !== null) qs.set('nearLon', String(nearLon));
        const endpoint = publicSearch && kind === 'city' ? '/public/geo/search' : '/geo/search';
        const results = await apiFetch<GeoSuggestion[]>(`${endpoint}?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (seq !== requestSeqRef.current) return;
        setSuggestions(results);
      } catch {
        if (seq !== requestSeqRef.current || controller.signal.aborted) return;
        setSuggestions([]);
        setSearchFailed(true);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }, delay);
  }

  function handleInputChange(text: string) {
    setSearchFailed(false);
    onChange({ value: text, verified: false, lat: null, lon: null });
    if (text.trim().length < 2) {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
      requestSeqRef.current += 1;
      setSuggestions([]);
      setLoading(false);
      setOpen(kind === 'address' && Boolean(near));
      return;
    }
    runSearch(text);
  }

  function handleQuickChip(chip: string) {
    onChange({ value: chip, verified: false, lat: null, lon: null });
    runSearch(chip, true);
  }

  function selectSuggestion(s: GeoSuggestion) {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    abortRef.current?.abort();
    requestSeqRef.current += 1;
    setLoading(false);
    onChange({ value: s.label, verified: true, lat: s.lat, lon: s.lon });
    setSuggestions([]);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative" onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    }}>
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={id}
          aria-label={id ? undefined : placeholder}
          autoComplete="off"
          required={required}
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0 && !verified) {
              setOpen(true);
            } else if (kind === 'address' && !verified && near) {
              setOpen(true);
            }
          }}
          placeholder={placeholder}
          className={`w-full pl-8 pr-24 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 ${
            verified
              ? 'border-emerald-400 bg-emerald-50/40 focus:ring-emerald-600'
              : value.trim()
                ? 'border-amber-400 bg-amber-50/30 focus:ring-amber-500'
                : 'border-stone-300 bg-white focus:ring-[#1B4332]'
          }`}
        />

        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 pointer-events-none">
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 text-stone-400 animate-spin" />
          ) : verified ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" /> Verified
            </span>
          ) : value.trim().length > 0 && !allowManual ? (
            <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full">
              Select match
            </span>
          ) : null}
        </div>
      </div>

      {open && (
        <div className="absolute z-40 mt-1 w-full bg-white rounded-xl border border-stone-200 shadow-lg max-h-64 overflow-y-auto divide-y divide-stone-100">
          {/* Quick venue search chips for fairgrounds, expo centers, & meetup spots near the chosen town */}
          {kind === 'address' && near && (
            <div className="p-2 bg-stone-50 flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-stone-500 mr-1">
                In {near.split(',')[0]}:
              </span>
              {VENUE_QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleQuickChip(chip)}
                  className="px-2 py-0.5 rounded-full bg-white border border-stone-200 hover:border-[#1B4332] hover:text-[#1B4332] text-[10px] font-semibold text-stone-700 cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {loading && suggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-stone-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching verified {kind === 'city' ? 'towns' : 'venues & addresses'}...
            </div>
          ) : searchFailed ? (
            <div role="alert" className="px-3 py-2.5 text-xs text-stone-700">
              <p>Place search is unavailable. {allowManual ? 'You can keep the typed location or try again.' : 'Check your connection and try again.'}</p>
              <button type="button" className="mt-1 font-semibold underline" onClick={() => runSearch(value, true)}>Retry place search</button>
            </div>
          ) : value.trim().length < 2 ? (
            <div className="px-3 py-2 text-[11px] text-stone-500">
              Type a street address, fairgrounds, expo center, park, or business name — or tap a quick search above.
            </div>
          ) : suggestions.length === 0 && allowManual ? (
            <p className="px-3 py-2.5 text-xs text-stone-600">Your typed meeting location will be saved.</p>
          ) : suggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-stone-500">
              {kind === 'address' && near
                ? `No venue or street matches found in ${near.split(',')[0]} — try typing the street number or venue name.`
                : `No ${kind === 'city' ? 'town' : 'venue or street'} matches found — try typing the county name, venue name (e.g. “County Fairgrounds”), or street number.`}
            </div>
          ) : (
            suggestions.map((s, idx) => (
              <button
                key={`${s.label}-${idx}`}
                type="button"
                onClick={() => selectSuggestion(s)}
                className="w-full text-left px-3 py-2 hover:bg-[#EDF6F0] transition flex items-start gap-2 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#1B4332] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1C241E] truncate">{s.label}</div>
                  {s.secondary && <div className="text-[10px] text-stone-500 capitalize truncate">{s.secondary}</div>}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
