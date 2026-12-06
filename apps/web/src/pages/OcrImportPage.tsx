import React from 'react';
import { OcrPhotoImport } from '../components/OcrPhotoImport';

export function OcrImportPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">OCR Photo Auto-Import</h1>
        <p className="text-sm text-stone-600">
          Photograph or upload paper pedigrees and cage cards to automatically extract rabbit details, tattoos, weights, genotypes, and multi-generation ancestors directly into your herd.
        </p>
      </div>
      <OcrPhotoImport />
    </div>
  );
}
