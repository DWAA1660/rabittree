import React from 'react';
import type { PedigreeCornerArt, PedigreeDrawingStyle, PedigreeTheme } from '@rabbittree/shared';

function cornerSvgInner(style: PedigreeCornerArt, color: string): string {
  switch (style) {
    case 'filigree':
      return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4,4 L54,4 M4,4 L4,54" stroke-width="2" opacity="0.75"/>
        <path d="M9,9 C24,9 34,14 42,6 C34,18 22,22 14,18 C22,26 18,38 6,46 C14,34 9,24 9,9 Z" fill="${color}" fill-opacity="0.14" stroke-width="1.4"/>
        <path d="M12,12 C22,12 28,20 22,26 C18,30 12,26 15,21 C17,18 22,19 21,22" stroke-width="1.2" opacity="0.8"/>
        <path d="M26,8 C36,10 46,6 54,12 M8,26 C10,36 6,46 12,54" stroke-width="1.1" opacity="0.65"/>
        <circle cx="14" cy="14" r="2.2" fill="${color}" opacity="0.8"/>
        <circle cx="38" cy="11" r="1.4" fill="${color}" opacity="0.6"/>
        <circle cx="11" cy="38" r="1.4" fill="${color}" opacity="0.6"/>
      </g>`;
    case 'floral_vine':
      return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6,56 C8,34 16,18 56,6" stroke-width="1.4" opacity="0.75"/>
        <path d="M14,34 C10,24 16,18 24,22 C20,28 16,32 14,34 Z" fill="${color}" fill-opacity="0.22" stroke-width="1.1"/>
        <path d="M28,19 C26,11 33,8 39,14 C34,17 31,19 28,19 Z" fill="${color}" fill-opacity="0.22" stroke-width="1.1"/>
        <path d="M11,46 C4,40 7,32 14,36" stroke-width="1.1" opacity="0.65"/>
        <circle cx="19" cy="17" r="3.2" fill="${color}" fill-opacity="0.22" stroke-width="1.1"/>
        <circle cx="19" cy="17" r="1.1" fill="${color}" opacity="0.8"/>
        <circle cx="44" cy="10" r="2" fill="${color}" fill-opacity="0.28" stroke-width="0.9"/>
        <circle cx="10" cy="48" r="2" fill="${color}" fill-opacity="0.28" stroke-width="0.9"/>
      </g>`;
    case 'botanical_sprig':
      return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6,54 Q14,16 54,6" stroke-width="1.3" opacity="0.7"/>
        <ellipse cx="18" cy="28" rx="7" ry="3.2" transform="rotate(-48 18 28)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
        <ellipse cx="29" cy="17" rx="7" ry="3.2" transform="rotate(-30 29 17)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
        <ellipse cx="42" cy="11" rx="6" ry="2.6" transform="rotate(-15 42 11)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
        <ellipse cx="12" cy="41" rx="6" ry="2.6" transform="rotate(-70 12 41)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
      </g>`;
    case 'wheat_clover':
      return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6,56 Q16,20 56,6" stroke-width="1.3" opacity="0.7"/>
        <ellipse cx="18" cy="30" rx="5.5" ry="2.3" transform="rotate(-62 18 30)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
        <ellipse cx="26" cy="22" rx="5.5" ry="2.3" transform="rotate(-40 26 22)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
        <ellipse cx="36" cy="15" rx="5.5" ry="2.3" transform="rotate(-24 36 15)" fill="${color}" fill-opacity="0.22" stroke-width="1"/>
        <circle cx="14" cy="14" r="3" fill="${color}" fill-opacity="0.18" stroke-width="1"/>
        <circle cx="19" cy="12" r="3" fill="${color}" fill-opacity="0.18" stroke-width="1"/>
        <circle cx="16.5" cy="17" r="3" fill="${color}" fill-opacity="0.18" stroke-width="1"/>
      </g>`;
    case 'stars_moon':
      return `<g fill="${color}" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22,12 A10,10 0 1,0 32,24 A7.5,7.5 0 1,1 22,12 Z" fill-opacity="0.3" stroke-width="1.1"/>
        <path d="M42,10 L43.5,14 L47.5,15.5 L43.5,17 L42,21 L40.5,17 L36.5,15.5 L40.5,14 Z" fill-opacity="0.5" stroke="none"/>
        <path d="M13,38 L14.2,41 L17.2,42.2 L14.2,43.4 L13,46.4 L11.8,43.4 L8.8,42.2 L11.8,41 Z" fill-opacity="0.45" stroke="none"/>
        <circle cx="32" cy="32" r="1.4" fill-opacity="0.45" stroke="none"/>
        <circle cx="50" cy="8" r="1.2" fill-opacity="0.35" stroke="none"/>
      </g>`;
    case 'art_deco':
      return `<g fill="none" stroke="${color}" stroke-linecap="square">
        <path d="M4,54 L4,4 L54,4" stroke-width="2" opacity="0.8"/>
        <path d="M10,44 L10,10 L44,10" stroke-width="1.2" opacity="0.65"/>
        <path d="M16,32 L16,16 L32,16" stroke-width="1.1" opacity="0.5"/>
        <line x1="4" y1="4" x2="22" y2="22" stroke-width="1.1" opacity="0.55"/>
        <polygon points="10,10 18,10 10,18" fill="${color}" fill-opacity="0.22" stroke="none"/>
      </g>`;
    case 'minimal_bracket':
      return `<g fill="none" stroke="${color}" stroke-linecap="round">
        <path d="M6,32 L6,6 L32,6" stroke-width="1.8" opacity="0.65"/>
        <path d="M11,22 L11,11 L22,11" stroke-width="1" opacity="0.4"/>
      </g>`;
    default:
      return '';
  }
}

function drawingSvgMarkup(style: PedigreeDrawingStyle, color: string): string {
  switch (style) {
    case 'bunny_sketch':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160" width="140" height="112" style="opacity:0.16;">
        <g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M74,132 C54,132 42,116 44,96 C46,76 62,64 82,66 C94,67 104,74 110,84 C116,74 128,68 140,74 C150,79 154,90 148,100 C142,110 132,114 124,116 C128,124 134,130 142,132 Z"/>
          <path d="M122,72 C116,46 118,22 128,20 C136,18 140,40 134,68"/>
          <path d="M134,70 C142,46 154,26 162,30 C168,34 158,56 144,74"/>
          <circle cx="40" cy="112" r="10"/>
          <circle cx="136" cy="86" r="2.2" fill="${color}"/>
          <path d="M148,94 L152,92 M147,98 L153,99"/>
          <path d="M66,132 C84,126 100,126 116,132"/>
          <path d="M24,134 Q100,138 176,134" stroke-width="1.3" opacity="0.6"/>
        </g>
      </svg>`;
    case 'lop_sketch':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160" width="145" height="116" style="opacity:0.16;">
        <g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M66,132 C46,130 38,112 42,92 C46,74 64,62 86,64 C102,65 114,72 122,82 C132,74 148,78 152,92 C156,106 144,120 128,122 C130,128 134,132 140,132 Z"/>
          <!-- Long lop ear draping down -->
          <path d="M124,78 C114,88 108,112 114,126 C120,134 130,126 132,110 C134,98 132,86 128,80"/>
          <circle cx="38" cy="110" r="9"/>
          <circle cx="140" cy="92" r="2.2" fill="${color}"/>
          <path d="M150,98 Q154,102 148,104"/>
          <path d="M22,134 Q100,138 178,134" stroke-width="1.3" opacity="0.6"/>
        </g>
      </svg>`;
    case 'bunny_trio':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 130" width="185" height="92" style="opacity:0.18;">
        <g fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <!-- Left small bunny -->
          <ellipse cx="58" cy="92" rx="22" ry="16"/>
          <circle cx="72" cy="72" r="12"/>
          <path d="M66,62 C60,44 64,34 70,36 C74,38 74,50 72,60"/>
          <path d="M74,60 C80,44 88,38 92,42 C94,46 86,58 80,64"/>
          <circle cx="36" cy="94" r="6"/>
          <!-- Center sitting bunny -->
          <ellipse cx="130" cy="86" rx="24" ry="20"/>
          <circle cx="130" cy="56" r="15"/>
          <path d="M122,44 C112,20 118,12 124,16 C128,20 128,34 126,42"/>
          <path d="M138,44 C148,20 142,12 136,16 C132,20 132,34 134,42"/>
          <circle cx="125" cy="54" r="1.8" fill="${color}"/>
          <circle cx="135" cy="54" r="1.8" fill="${color}"/>
          <path d="M128,60 L130,62 L132,60"/>
          <!-- Right lop bunny -->
          <ellipse cx="202" cy="92" rx="22" ry="16"/>
          <circle cx="188" cy="72" r="12"/>
          <path d="M194,66 C202,74 206,92 200,100 C194,104 190,94 190,82"/>
          <circle cx="224" cy="94" r="6"/>
          <path d="M18,112 Q130,118 242,112" stroke-width="1.2" opacity="0.6"/>
        </g>
      </svg>`;
    case 'wildflowers':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160" width="180" height="120" style="opacity:0.15;">
        <g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M70,150 Q66,95 82,42"/>
          <path d="M72,112 C56,104 52,92 64,90 C70,96 72,104 72,112 Z"/>
          <path d="M74,84 C88,76 96,66 86,62 C78,66 74,76 74,84 Z"/>
          <circle cx="84" cy="36" r="8"/>
          <circle cx="84" cy="36" r="3" fill="${color}"/>
          <path d="M124,150 Q126,88 118,28"/>
          <circle cx="118" cy="22" r="7"/>
          <circle cx="109" cy="27" r="4"/>
          <circle cx="127" cy="27" r="4"/>
          <path d="M170,150 Q176,102 160,52"/>
          <ellipse cx="160" cy="44" rx="6" ry="10"/>
          <path d="M168,108 C184,100 188,88 176,86"/>
        </g>
      </svg>`;
    case 'botanical_wreath':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="165" height="165" style="opacity:0.13;">
        <g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round">
          <circle cx="110" cy="110" r="76" stroke-dasharray="4 5"/>
          <circle cx="110" cy="110" r="68"/>
          <path d="M40,126 C26,114 26,96 42,92 C48,104 46,116 40,126 Z" fill="${color}" fill-opacity="0.18"/>
          <path d="M52,72 C42,58 48,42 64,44 C64,56 58,66 52,72 Z" fill="${color}" fill-opacity="0.18"/>
          <path d="M180,126 C194,114 194,96 178,92 C172,104 174,116 180,126 Z" fill="${color}" fill-opacity="0.18"/>
          <path d="M168,72 C178,58 172,42 156,44 C156,56 162,66 168,72 Z" fill="${color}" fill-opacity="0.18"/>
          <path d="M84,182 C96,192 124,192 136,182" stroke-width="2"/>
        </g>
      </svg>`;
    case 'damask_swirl':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 200" width="220" height="170" style="opacity:0.09;">
        <g fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round">
          <path d="M130,20 C160,50 180,75 130,100 C80,75 100,50 130,20 Z"/>
          <path d="M130,180 C160,150 180,125 130,100 C80,125 100,150 130,180 Z"/>
          <path d="M130,100 C95,80 55,60 40,100 C55,140 95,120 130,100 Z"/>
          <path d="M130,100 C165,80 205,60 220,100 C205,140 165,120 130,100 Z"/>
          <circle cx="130" cy="100" r="12" fill="${color}" fill-opacity="0.25"/>
        </g>
      </svg>`;
    case 'laurel_crown':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120" width="180" height="90" style="opacity:0.13;">
        <g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round">
          <path d="M40,95 C52,48 86,28 120,24 C154,28 188,48 200,95"/>
          <ellipse cx="62" cy="66" rx="10" ry="4.5" transform="rotate(-40 62 66)" fill="${color}" fill-opacity="0.22"/>
          <ellipse cx="82" cy="44" rx="10" ry="4.5" transform="rotate(-22 82 44)" fill="${color}" fill-opacity="0.22"/>
          <ellipse cx="178" cy="66" rx="10" ry="4.5" transform="rotate(40 178 66)" fill="${color}" fill-opacity="0.22"/>
          <ellipse cx="158" cy="44" rx="10" ry="4.5" transform="rotate(22 158 44)" fill="${color}" fill-opacity="0.22"/>
          <polygon points="120,10 123,19 132,19 125,24 127,33 120,28 113,33 115,24 108,19 117,19" fill="${color}" fill-opacity="0.35"/>
        </g>
      </svg>`;
    case 'meadow_grass':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 90" width="220" height="70" style="opacity:0.16;">
        <g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round">
          <path d="M20,82 Q30,42 18,18 M34,82 Q38,48 48,26 M52,82 Q58,54 50,34"/>
          <path d="M120,82 Q128,40 116,14 M136,82 Q144,44 156,22 M148,82 Q152,58 164,40"/>
          <path d="M220,82 Q226,44 214,20 M238,82 Q244,48 258,28"/>
          <circle cx="116" cy="12" r="3" fill="${color}"/>
          <circle cx="258" cy="26" r="3" fill="${color}"/>
          <path d="M8,84 Q140,80 272,84" stroke-width="1.2"/>
        </g>
      </svg>`;
    default:
      return '';
  }
}

export function renderPedigreeArtHtml(theme: PedigreeTheme): string {
  const color = theme.artColor || theme.accentColor;
  const parts: string[] = [];

  if (theme.cornerArt && theme.cornerArt !== 'none') {
    const inner = cornerSvgInner(theme.cornerArt, color);
    const makeCorner = (posCss: string, transform: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="54" height="54" style="position:absolute;${posCss}pointer-events:none;z-index:1;${transform ? `transform:${transform};` : ''}">${inner}</svg>`;
    parts.push(makeCorner('top:6px;left:6px;', ''));
    parts.push(makeCorner('top:6px;right:6px;', 'scaleX(-1)'));
    parts.push(makeCorner('bottom:6px;left:6px;', 'scaleY(-1)'));
    parts.push(makeCorner('bottom:6px;right:6px;', 'scale(-1,-1)'));
  }

  if (theme.drawingStyle && theme.drawingStyle !== 'none') {
    const drawing = drawingSvgMarkup(theme.drawingStyle, color);
    parts.push(
      `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:0;overflow:hidden;">${drawing}</div>`
    );
  }

  return parts.join('');
}

export function PedigreeArtOverlay({ theme }: { theme: PedigreeTheme }) {
  const html = renderPedigreeArtHtml(theme);
  if (!html) return null;
  return (
    <div
      className="pointer-events-none select-none absolute inset-0 overflow-hidden"
      style={{ zIndex: 1 }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
