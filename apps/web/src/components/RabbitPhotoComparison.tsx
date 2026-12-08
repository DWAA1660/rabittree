import React, { useId, useState } from 'react';
import { ArrowLeftRight, Columns2, Minus, Plus, X } from 'lucide-react';
import type { RabbitPhoto } from '@rabbittree/shared';
import {
  adjustComparisonZoom, COMPARE_ZOOM_STEP, MAX_COMPARE_ZOOM, MIN_COMPARE_ZOOM, resolvePhotoPair,
  selectComparisonPhoto, type PhotoPair,
} from '../lib/photoComparison';

interface RabbitPhotoComparisonProps {
  id: string;
  rabbitName: string;
  photos: RabbitPhoto[];
  photoSource: (photo: RabbitPhoto) => string;
  photoAge: (photo: RabbitPhoto) => string;
  photoTag: (photo: RabbitPhoto) => string;
  onClose: () => void;
}

const control = 'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-stone-300 px-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-40';

export function RabbitPhotoComparison({ id, rabbitName, photos, photoSource, photoAge, photoTag, onClose }: RabbitPhotoComparisonProps) {
  const [selected, setSelected] = useState<PhotoPair<string>>();
  const [zoom, setZoom] = useState(MIN_COMPARE_ZOOM);
  const heading = useId();
  const zoomId = useId();
  const pair = resolvePhotoPair(photos, selected);
  if (!pair) return null;

  const ids: PhotoPair<string> = [pair[0].id, pair[1].id];
  const photoScale = `scale(${zoom / 100})`;

  return (
    <section id={id} aria-labelledby={heading} className="min-w-0 space-y-3 rounded-2xl border-2 border-[#B7E4C7] bg-white p-3 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 id={heading} className="flex items-center gap-1.5 text-sm font-bold text-[#1B4332]">
          <Columns2 aria-hidden="true" className="size-4 shrink-0" /> Compare photos
        </h3>
        <button type="button" onClick={onClose} aria-label="Close photo comparison" className={control}>
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="rounded-xl bg-stone-50 p-2 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={zoomId} className="text-xs font-semibold text-stone-700">Zoom both photos: {zoom}%</label>
          <button type="button" onClick={() => setSelected([ids[1], ids[0]])} className={`${control} gap-1.5 bg-white`}>
            <ArrowLeftRight aria-hidden="true" className="size-4" /> Swap photos
          </button>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={() => setZoom((value) => adjustComparisonZoom(value, -1))} disabled={zoom <= MIN_COMPARE_ZOOM}
            aria-label="Zoom out both photos" className={`${control} bg-white`}><Minus aria-hidden="true" className="size-4" /></button>
          <input id={zoomId} type="range" min={MIN_COMPARE_ZOOM} max={MAX_COMPARE_ZOOM} step={COMPARE_ZOOM_STEP} value={zoom}
            aria-valuetext={`${zoom}%`} onChange={(event) => setZoom(event.currentTarget.valueAsNumber)}
            className="h-11 min-w-0 flex-1 accent-[#1B4332]" />
          <button type="button" onClick={() => setZoom((value) => adjustComparisonZoom(value, 1))} disabled={zoom >= MAX_COMPARE_ZOOM}
            aria-label="Zoom in both photos" className={`${control} bg-white`}><Plus aria-hidden="true" className="size-4" /></button>
          <button type="button" disabled={zoom === MIN_COMPARE_ZOOM} onClick={() => setZoom(MIN_COMPARE_ZOOM)} className={`${control} bg-white`}>Reset</button>
        </div>
      </div>

      <p className="sr-only" role="status">Photo 1: {pair[0].takenDate}. Photo 2: {pair[1].takenDate}.</p>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {([0, 1] as const).map((slot) => {
          const photo = pair[slot];
          const age = photoAge(photo);
          return (
            <figure key={slot} className="min-w-0 space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700">
                Photo {slot + 1}
                <select value={photo.id} onChange={(event) => setSelected(selectComparisonPhoto(ids, slot, event.target.value))}
                  className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-stone-300 bg-white px-2 text-sm">
                  {photos.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.takenDate} {photoAge(option) ? `(${photoAge(option)})` : ''} · {photoTag(option)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="h-[min(27svh,13rem)] overflow-hidden rounded-xl border border-stone-200 bg-stone-100 sm:aspect-[4/3] sm:h-auto">
                <img src={photoSource(photo)} alt={photo.caption || `${rabbitName} photographed on ${photo.takenDate}`}
                  className="h-full w-full origin-center object-contain" style={{ transform: photoScale }} />
              </div>
              <figcaption className="space-y-1 break-words text-xs text-stone-700">
                <p><strong><time dateTime={photo.takenDate}>{photo.takenDate}</time></strong> · {age || 'Age not recorded'} · {photoTag(photo)}</p>
                {photo.caption && <p>{photo.caption}</p>}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}
