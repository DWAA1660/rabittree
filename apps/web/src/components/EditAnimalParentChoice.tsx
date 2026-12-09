import React, { useId, useState } from 'react';
import type { Rabbit } from '@rabbittree/shared';

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function parentLabel(parent: Rabbit) {
  const fullName = [parent.prefix, parent.name].filter(Boolean).join(' ');
  const status = parent.status.replaceAll('_', ' ').replace(/^./, (character) => character.toUpperCase());
  return `${fullName} · ${parent.tattoo ? '#' + parent.tattoo : 'No tattoo'} · ${status}`;
}

export function EditAnimalParentChoice({ label, value, originalId, originalName, choices, onChange }: {
  label: string;
  value: string;
  originalId?: string | null;
  originalName?: string | null;
  choices: Rabbit[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const needle = query.trim().normalize('NFKC').toLocaleLowerCase();
  const ordered = [...choices].sort((a, b) => natural.compare(parentLabel(a), parentLabel(b)) || natural.compare(a.id, b.id));
  const matches = (choice: Rabbit) => parentLabel(choice).normalize('NFKC').toLocaleLowerCase().includes(needle);
  const selectedMissing = value && !choices.some((choice) => choice.id === value);
  return <div className="min-w-0 space-y-1">
    <label htmlFor={`${id}-query`} className="block text-xs font-semibold text-stone-700">Search {label.toLowerCase()}</label>
    <input id={`${id}-query`} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
      placeholder="Name, tattoo, or status" className="block w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
    <label htmlFor={id} className="block text-xs font-semibold text-stone-700">{label}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)}
      className="block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm">
      <option value="">— Unknown / Add later on pedigree —</option>
      {selectedMissing && <option value={value}>{originalName || 'Current parent'} · Record unavailable</option>}
      {ordered.filter((choice) => choice.id === value || matches(choice)).map((choice) => (
        <option key={choice.id} value={choice.id}>{parentLabel(choice)}{choice.id === originalId ? ' · Current parent' : ''}</option>
      ))}
    </select>
    {needle && !ordered.some(matches) && <p role="status" className="text-xs text-stone-600">No matching animals.</p>}
  </div>;
}
