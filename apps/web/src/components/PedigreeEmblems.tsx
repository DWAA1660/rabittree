import React from 'react';
import type { PedigreeEmblemId } from '@rabbittree/shared';

function escapeXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getInitials(name: string): string {
  const words = (name || 'RT').trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export function renderPedigreeEmblemSvgString(
  emblemId: Exclude<PedigreeEmblemId, 'custom_logo' | 'none'>,
  rabbitryName: string,
  accentColor = '#1B4332',
  width = 165
): string {
  const safeName = escapeXml((rabbitryName || 'RabbitTree Rabbitry').slice(0, 34));
  const initials = escapeXml(getInitials(rabbitryName || 'RabbitTree'));
  const ink = '#111827';
  const height = Math.round(width * 0.85);

  switch (emblemId) {
    case 'mountain':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 185" width="${width}" height="${height}" role="img" aria-label="${safeName}">
        <defs>
          <path id="mtArc" d="M 24 106 A 86 86 0 0 1 196 106" />
        </defs>
        <text fill="${ink}" font-family="Georgia, 'Times New Roman', serif" font-size="13.5" font-weight="700" letter-spacing="0.6">
          <textPath href="#mtArc" startOffset="50%" text-anchor="middle">${safeName}</textPath>
        </text>
        <path d="M 22 142 C 20 105, 58 64, 110 64 C 162 64, 198 102, 198 142 C 186 156, 36 156, 22 142 Z" fill="${ink}"/>
        <polygon points="48,136 86,82 114,122 132,96 174,136" fill="#FFFFFF"/>
        <polygon points="86,82 76,104 90,99 98,108 106,96" fill="${ink}" opacity="0.22"/>
        <polygon points="132,96 122,115 134,111 144,119" fill="${ink}" opacity="0.22"/>
        <!-- Pine tree silhouettes -->
        <g fill="${ink}">
          <polygon points="46,144 54,118 62,144"/>
          <polygon points="62,146 72,112 82,146"/>
          <polygon points="84,148 92,122 100,148"/>
          <polygon points="122,148 131,118 140,148"/>
          <polygon points="142,146 152,112 162,146"/>
          <polygon points="160,144 168,120 176,144"/>
        </g>
        <!-- Small white rabbit silhouette at center base -->
        <g fill="#FFFFFF" transform="translate(100, 126) scale(0.72)">
          <ellipse cx="14" cy="18" rx="10" ry="7"/>
          <circle cx="23" cy="11" r="5"/>
          <ellipse cx="21" cy="3" rx="2" ry="6" transform="rotate(-15 21 3)"/>
          <ellipse cx="25" cy="3" rx="2" ry="6" transform="rotate(8 25 3)"/>
          <circle cx="4" cy="18" r="3"/>
        </g>
      </svg>`;

    case 'lop_crest':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 185" width="${width}" height="${height}" role="img" aria-label="${safeName}">
        <circle cx="110" cy="82" r="58" fill="none" stroke="${accentColor}" stroke-width="2.2"/>
        <circle cx="110" cy="82" r="51" fill="none" stroke="${accentColor}" stroke-width="1" stroke-dasharray="3 3"/>
        <!-- Laurel leaves left & right -->
        <g fill="${accentColor}" opacity="0.85">
          <ellipse cx="52" cy="88" rx="9" ry="4" transform="rotate(-35 52 88)"/>
          <ellipse cx="55" cy="70" rx="9" ry="4" transform="rotate(-15 55 70)"/>
          <ellipse cx="64" cy="54" rx="8" ry="3.8" transform="rotate(10 64 54)"/>
          <ellipse cx="58" cy="105" rx="9" ry="4" transform="rotate(-55 58 105)"/>
          <ellipse cx="168" cy="88" rx="9" ry="4" transform="rotate(35 168 88)"/>
          <ellipse cx="165" cy="70" rx="9" ry="4" transform="rotate(15 165 70)"/>
          <ellipse cx="156" cy="54" rx="8" ry="3.8" transform="rotate(-10 156 54)"/>
          <ellipse cx="162" cy="105" rx="9" ry="4" transform="rotate(55 162 105)"/>
        </g>
        <!-- Classic Rabbit Silhouette -->
        <g fill="${ink}" transform="translate(76, 48) scale(1.25)">
          <ellipse cx="22" cy="36" rx="16" ry="12"/>
          <circle cx="37" cy="24" r="9"/>
          <ellipse cx="33" cy="10" rx="3.4" ry="11" transform="rotate(-18 33 10)"/>
          <ellipse cx="40" cy="10" rx="3.4" ry="11" transform="rotate(10 40 10)"/>
          <circle cx="7" cy="35" r="5"/>
          <ellipse cx="29" cy="46" rx="7" ry="3"/>
          <circle cx="40" cy="22" r="1.4" fill="#FFFFFF"/>
        </g>
        <text x="110" y="164" text-anchor="middle" fill="${ink}" font-family="Georgia, serif" font-size="13" font-weight="700">${safeName}</text>
        <line x1="44" y1="172" x2="176" y2="172" stroke="${accentColor}" stroke-width="1.2"/>
      </svg>`;

    case 'ribbon_seal':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 185" width="${width}" height="${height}" role="img" aria-label="${safeName}">
        <!-- Hanging ribbons -->
        <polygon points="84,116 68,174 88,162 100,176 106,120" fill="${accentColor}" opacity="0.85"/>
        <polygon points="136,116 152,174 132,162 120,176 114,120" fill="${accentColor}"/>
        <!-- Rosette seal -->
        <circle cx="110" cy="76" r="52" fill="${accentColor}"/>
        <circle cx="110" cy="76" r="45" fill="#FFFFFF" stroke="${accentColor}" stroke-width="2"/>
        <circle cx="110" cy="76" r="39" fill="none" stroke="${accentColor}" stroke-width="1.2" stroke-dasharray="3 2"/>
        <text x="110" y="64" text-anchor="middle" fill="${accentColor}" font-family="Georgia, serif" font-size="9" font-weight="700" letter-spacing="1.6">OFFICIAL</text>
        <text x="110" y="84" text-anchor="middle" fill="${ink}" font-family="Georgia, serif" font-size="22" font-weight="800">${initials}</text>
        <text x="110" y="99" text-anchor="middle" fill="${accentColor}" font-family="Georgia, serif" font-size="8.5" font-weight="700" letter-spacing="1.2">PEDIGREE</text>
      </svg>`;

    case 'heritage_barn':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 185" width="${width}" height="${height}" role="img" aria-label="${safeName}">
        <!-- Sun halo -->
        <circle cx="110" cy="76" r="52" fill="${accentColor}" opacity="0.12"/>
        <!-- Barn silhouette -->
        <polygon points="110,36 68,66 76,66 76,118 144,118 144,66 152,66" fill="${ink}"/>
        <polygon points="110,36 78,59 142,59" fill="${accentColor}"/>
        <!-- Barn door X -->
        <rect x="96" y="84" width="28" height="34" fill="#FFFFFF"/>
        <line x1="96" y1="84" x2="124" y2="118" stroke="${ink}" stroke-width="2.2"/>
        <line x1="124" y1="84" x2="96" y2="118" stroke="${ink}" stroke-width="2.2"/>
        <!-- Hayloft window -->
        <rect x="103" y="64" width="14" height="12" fill="#FFFFFF"/>
        <!-- Rolling pasture -->
        <path d="M 24 128 Q 72 108, 114 122 T 196 124 L 196 138 L 24 138 Z" fill="${accentColor}"/>
        <text x="110" y="162" text-anchor="middle" fill="${ink}" font-family="Georgia, serif" font-size="13" font-weight="700">${safeName}</text>
      </svg>`;

    case 'monogram':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 185" width="${width}" height="${height}" role="img" aria-label="${safeName}">
        <circle cx="110" cy="80" r="54" fill="none" stroke="${ink}" stroke-width="2.5"/>
        <circle cx="110" cy="80" r="47" fill="none" stroke="${accentColor}" stroke-width="1.2"/>
        <text x="110" y="92" text-anchor="middle" fill="${ink}" font-family="Georgia, 'Times New Roman', serif" font-size="34" font-weight="700" letter-spacing="2">${initials}</text>
        <line x1="72" y1="104" x2="148" y2="104" stroke="${accentColor}" stroke-width="1.5"/>
        <text x="110" y="158" text-anchor="middle" fill="${ink}" font-family="Georgia, serif" font-size="12.5" font-weight="700">${safeName}</text>
      </svg>`;

    case 'botanical':
    default:
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 185" width="${width}" height="${height}" role="img" aria-label="${safeName}">
        <ellipse cx="110" cy="88" rx="76" ry="50" fill="none" stroke="${accentColor}" stroke-width="1.8"/>
        <ellipse cx="110" cy="88" rx="70" ry="44" fill="none" stroke="${accentColor}" stroke-width="0.9" stroke-dasharray="4 3"/>
        <!-- Top & bottom botanical sprigs -->
        <g fill="${accentColor}">
          <ellipse cx="96" cy="36" rx="10" ry="4" transform="rotate(-18 96 36)"/>
          <ellipse cx="124" cy="36" rx="10" ry="4" transform="rotate(18 124 36)"/>
          <circle cx="110" cy="38" r="3.5"/>
          <ellipse cx="96" cy="140" rx="10" ry="4" transform="rotate(18 96 140)"/>
          <ellipse cx="124" cy="140" rx="10" ry="4" transform="rotate(-18 124 140)"/>
          <circle cx="110" cy="138" r="3.5"/>
        </g>
        <text x="110" y="83" text-anchor="middle" fill="${ink}" font-family="Georgia, serif" font-size="15" font-weight="700">${initials}</text>
        <text x="110" y="103" text-anchor="middle" fill="${accentColor}" font-family="Georgia, serif" font-size="10.5" font-weight="700">${safeName}</text>
      </svg>`;
  }
}

export function PedigreeEmblem({
  emblemId,
  rabbitryName,
  accentColor = '#1B4332',
  width = 165,
}: {
  emblemId: Exclude<PedigreeEmblemId, 'custom_logo' | 'none'>;
  rabbitryName: string;
  accentColor?: string;
  width?: number;
}) {
  const svg = renderPedigreeEmblemSvgString(emblemId, rabbitryName, accentColor, width);
  return <div className="inline-flex items-center justify-center" dangerouslySetInnerHTML={{ __html: svg }} />;
}
