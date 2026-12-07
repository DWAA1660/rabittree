import React from 'react';

interface CavyPalette {
  body: string;
  secondary?: string;
  belly?: string;
  points?: string;
  eye: string;
  nose: string;
  pattern:
    | 'solid'
    | 'agouti'
    | 'dutch'
    | 'tsw'
    | 'brindle'
    | 'himalayan'
    | 'dalmatian'
    | 'roan'
    | 'tan';
}

function getCavyPalette(phenotype: string): CavyPalette {
  const low = (phenotype || '').toLowerCase();

  const isPinkEye =
    low.includes('pink-eyed') ||
    low.includes('pew') ||
    low.includes('red-eyed') ||
    low.includes('lilac') ||
    low.includes('beige') ||
    low.includes('saffron') ||
    low.includes('himalayan') ||
    low.includes('salmon') ||
    low.includes('dilute agouti') ||
    low.includes('lethal');

  const eye = isPinkEye ? '#D6456B' : '#1E1B18';

  if (low.includes('lethal')) {
    return { body: '#FFFFFF', eye: '#E11D48', nose: '#FDA4AF', pattern: 'solid' };
  }

  // Himalayan / Californian pointed
  if (low.includes('himalayan') || low.includes('californian') || low.includes('pointed')) {
    const pt = low.includes('chocolate') ? '#5C3A24' : '#262320';
    return {
      body: '#FAF8F4',
      points: pt,
      eye: '#D6456B',
      nose: pt,
      pattern: 'himalayan',
    };
  }

  // Determine base color
  let body = '#262320'; // Black
  let nose = '#3A322E';
  if (low.includes('white') || low.includes('pew') || low.includes('dew') || low.includes('albino')) {
    body = '#FAF8F4';
    nose = '#F2B8C6';
  } else if (low.includes('beige')) {
    body = '#B89F88';
    nose = '#D4A5A5';
  } else if (low.includes('lilac') || low.includes('salmon')) {
    body = '#9D8F9E';
    nose = '#D4A5A5';
  } else if (low.includes('slate')) {
    body = '#525A66';
    nose = '#4A5058';
  } else if (low.includes('chocolate') || low.includes('cinnamon')) {
    body = '#5C3A24';
    nose = '#6B4631';
  } else if (low.includes('red-eyed orange') || low.includes('orange')) {
    body = '#D96B27';
    nose = '#E5988B';
  } else if (low.includes('red')) {
    body = '#B84A24';
    nose = '#8C4332';
  } else if (low.includes('golden')) {
    body = '#C98A2E';
    nose = '#8F5B28';
  } else if (low.includes('saffron') || low.includes('buff')) {
    body = '#DFB675';
    nose = '#D89E8E';
  } else if (low.includes('cream') || low.includes('lemon')) {
    body = '#F1DFB6';
    nose = '#E6B4A6';
  } else if (low.includes('silver')) {
    body = '#8A8D91';
    nose = '#5E6166';
  }

  // Pattern detection
  if (low.includes('dalmatian')) {
    return { body: '#FAF8F4', secondary: body === '#FAF8F4' ? '#262320' : body, eye, nose, pattern: 'dalmatian' };
  }
  if (low.includes('roan')) {
    return { body: body === '#FAF8F4' ? '#262320' : body, secondary: '#FAF8F4', eye, nose, pattern: 'roan' };
  }
  if (low.includes('tsw') || low.includes('tortoiseshell & white') || low.includes('tricolor') || low.includes('broken')) {
    const dark = low.includes('chocolate') ? '#5C3A24' : low.includes('lilac') ? '#9D8F9E' : low.includes('beige') ? '#B89F88' : '#262320';
    const warm = low.includes('cream') ? '#F1DFB6' : low.includes('buff') ? '#DFB675' : '#C95D28';
    return { body: dark, secondary: warm, belly: '#FAF8F4', eye, nose, pattern: 'tsw' };
  }
  if (low.includes('tortoiseshell') || low.includes('brindle') || low.includes('magpie') || low.includes('harlequin')) {
    const dark = low.includes('chocolate') ? '#5C3A24' : low.includes('lilac') ? '#9D8F9E' : '#262320';
    const warm = low.includes('magpie') ? '#FAF8F4' : low.includes('cream') ? '#F1DFB6' : '#C95D28';
    return { body: dark, secondary: warm, eye, nose, pattern: 'brindle' };
  }
  if (low.includes('dutch')) {
    return { body: body === '#FAF8F4' ? '#262320' : body, belly: '#FAF8F4', eye, nose, pattern: 'dutch' };
  }
  if (low.includes('tan') || low.includes('fox') || low.includes('otter')) {
    const belly = low.includes('fox') || low.includes('otter') ? '#F5F2EB' : '#D97B29';
    return { body, belly, eye, nose, pattern: 'tan' };
  }
  if (low.includes('agouti')) {
    const isSolid = low.includes('solid');
    let tick = '#D49A4A';
    let base = '#524436';
    if (low.includes('silver')) {
      base = '#5E6268';
      tick = '#E5E7EB';
    } else if (low.includes('lemon')) {
      base = '#5A5344';
      tick = '#F3DF9A';
    } else if (low.includes('cinnamon') || low.includes('chocolate')) {
      base = '#6E4730';
      tick = '#D68D45';
    } else if (low.includes('cream')) {
      base = '#7C5D48';
      tick = '#F4E4C1';
    } else if (low.includes('dilute') || low.includes('lilac') || low.includes('salmon')) {
      base = '#968799';
      tick = '#E6B76A';
    }
    return {
      body: base,
      secondary: tick,
      belly: isSolid ? undefined : tick,
      eye,
      nose,
      pattern: 'agouti',
    };
  }

  return { body, eye, nose, pattern: 'solid' };
}

export function CavyCoatIllustration({
  phenotype,
  size = 64,
  className = '',
}: {
  phenotype: string;
  size?: number;
  className?: string;
}) {
  const p = getCavyPalette(phenotype);
  const clipId = React.useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`${phenotype} cavy coat illustration`}
    >
      <defs>
        <clipPath id={clipId}>
          {/* Plump guinea pig silhouette (rounded body + head, no tail) */}
          <path d="M16 58 C14 40 28 28 48 28 C60 28 69 32 76 38 C82 43 85 49 84 56 C83 62 77 67 68 69 L28 69 C20 69 17 65 16 58 Z" />
        </clipPath>
      </defs>

      {/* Soft ground shadow */}
      <ellipse cx="50" cy="73" rx="34" ry="6" fill="#E6E1D5" />

      {/* Back & Front Paws */}
      <ellipse cx="30" cy="69" rx="7" ry="4" fill={p.points || (p.pattern === 'dutch' || p.pattern === 'tsw' ? '#FAF8F4' : p.body)} stroke="#2B2622" strokeWidth="1.4" />
      <ellipse cx="64" cy="69" rx="7" ry="4" fill={p.points || (p.pattern === 'dutch' || p.pattern === 'tsw' ? '#FAF8F4' : p.body)} stroke="#2B2622" strokeWidth="1.4" />

      {/* Main Body + Pattern Layers */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="10" y="22" width="80" height="54" fill={p.body} />

        {/* Agouti ticking + optional belly */}
        {p.pattern === 'agouti' && (
          <>
            <g stroke={p.secondary} strokeWidth="2.1" strokeLinecap="round" opacity="0.85">
              <line x1="24" y1="42" x2="28" y2="40" />
              <line x1="33" y1="36" x2="38" y2="34" />
              <line x1="44" y1="35" x2="49" y2="33" />
              <line x1="55" y1="37" x2="60" y2="35" />
              <line x1="28" y1="51" x2="33" y2="49" />
              <line x1="40" y1="46" x2="45" y2="44" />
              <line x1="52" y1="48" x2="57" y2="46" />
              <line x1="63" y1="45" x2="68" y2="43" />
              <line x1="36" y1="56" x2="41" y2="54" />
              <line x1="48" y1="57" x2="53" y2="55" />
            </g>
            {p.belly && <ellipse cx="48" cy="68" rx="26" ry="7" fill={p.belly} opacity="0.9" />}
          </>
        )}

        {/* Dutch white saddle & blaze */}
        {p.pattern === 'dutch' && (
          <>
            <rect x="44" y="25" width="21" height="48" fill={p.belly} />
            <path d="M72 44 L85 49 L84 62 L69 62 Z" fill={p.belly} />
          </>
        )}

        {/* Tortoiseshell & White (TSW) / Broken */}
        {p.pattern === 'tsw' && (
          <>
            <path d="M40 24 L62 24 L57 72 L36 72 Z" fill={p.belly} />
            <ellipse cx="30" cy="48" rx="14" ry="15" fill={p.secondary} />
            <ellipse cx="72" cy="52" rx="12" ry="13" fill={p.secondary} />
          </>
        )}

        {/* Brindle / Tortoiseshell / Magpie */}
        {p.pattern === 'brindle' && (
          <>
            <path d="M26 26 L38 26 L32 70 L20 70 Z" fill={p.secondary} opacity="0.92" />
            <path d="M48 26 L61 26 L56 70 L44 70 Z" fill={p.secondary} opacity="0.92" />
            <path d="M70 34 L82 38 L76 68 L66 68 Z" fill={p.secondary} opacity="0.88" />
          </>
        )}

        {/* Dalmatian spots */}
        {p.pattern === 'dalmatian' && (
          <g fill={p.secondary}>
            <circle cx="28" cy="46" r="4.5" />
            <circle cx="42" cy="39" r="5" />
            <circle cx="38" cy="57" r="4" />
            <circle cx="55" cy="48" r="5.5" />
            <circle cx="66" cy="42" r="4" />
            <circle cx="51" cy="61" r="3.5" />
            <circle cx="76" cy="50" r="5" />
          </g>
        )}

        {/* Roan (frosted white hairs on body, solid head) */}
        {p.pattern === 'roan' && (
          <g fill={p.secondary} opacity="0.82">
            <circle cx="25" cy="46" r="2.2" />
            <circle cx="31" cy="40" r="2.5" />
            <circle cx="36" cy="52" r="2.2" />
            <circle cx="42" cy="44" r="2.6" />
            <circle cx="47" cy="56" r="2.2" />
            <circle cx="52" cy="41" r="2.4" />
            <circle cx="57" cy="51" r="2.2" />
            <circle cx="29" cy="58" r="2" />
            <circle cx="45" cy="35" r="2" />
          </g>
        )}

        {/* Himalayan dark nose point */}
        {p.pattern === 'himalayan' && (
          <ellipse cx="81" cy="54" rx="9" ry="8" fill={p.points} />
        )}

        {/* Tan / Fox / Otter belly & chin */}
        {p.pattern === 'tan' && p.belly && (
          <>
            <ellipse cx="48" cy="67" rx="28" ry="8" fill={p.belly} />
            <ellipse cx="75" cy="61" rx="9" ry="5" fill={p.belly} />
          </>
        )}
      </g>

      {/* Body outline */}
      <path
        d="M16 58 C14 40 28 28 48 28 C60 28 69 32 76 38 C82 43 85 49 84 56 C83 62 77 67 68 69 L28 69 C20 69 17 65 16 58 Z"
        stroke="#2B2622"
        strokeWidth="1.75"
        fill="none"
      />

      {/* Signature floppy guinea pig ear */}
      <path
        d="M60 32 C54 31 50 37 52 44 C54 48 61 48 64 43 C66 39 65 33 60 32 Z"
        fill={p.points || (p.pattern === 'dalmatian' ? p.secondary : p.body)}
        stroke="#2B2622"
        strokeWidth="1.5"
      />

      {/* Bright round eye */}
      <circle cx="71" cy="46" r="3.4" fill={p.eye} />
      <circle cx="72.1" cy="44.9" r="1.15" fill="#FFFFFF" />

      {/* Cute nose & mouth */}
      <ellipse cx="82.5" cy="54.5" rx="2.3" ry="1.8" fill={p.nose} />
      <path d="M81 58 Q78.5 60 76.5 58.5" stroke="#2B2622" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
