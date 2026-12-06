import React from 'react';
import { OcrPhotoImport } from '../components/OcrPhotoImport';

export function OcrImportPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#1C241E]">OCR &amp; Multi-Format Pedigree Import</h1>
        <p className="text-sm text-stone-600">
          Import pedigrees from PDFs (digital or scanned), phone photos, screenshots, CSV/TSV spreadsheets, HTML certificates, or JSON — preview every rabbit visually and edit any field before importing into your herd.
        </p>
      </div>
      <OcrPhotoImport />
    </div>
  );
}
