import React from 'react';

interface CoatPalette {
  body: string;
  ear: string;
  belly?: string;
  points?: string;
  spots?: string;
  secondaryBand?: string;
  eye: string;
  pattern: 'solid' | 'agouti' | 'shaded' | 'otter' | 'broken' | 'charlie' | 'harlequin' | 'tricolor' | 'steel';
  stroke: string;
}

function resolveBunnyPalette(rawPhenotype: string): CoatPalette {
  const p = (rawPhenotype || '').toLowerCase();
  const isBroken = /\bbroken\b/.test(p);
  const isCharlie = /\bcharlie\b/.test(p);
  const isTri = /\btricolor\b|\btri\b|\brhinelander\b/.test(p);
  const isHarlequin = /\bharlequin\b|\bjapanese\b|\bmagpie\b/.test(p);

  // White varieties
  if (/\bbew\b|blue[- ]eyed white/.test(p)) {
    return { body: '#FFFFFF', ear: '#F8FAFC', eye: '#3B82F6', pattern: 'solid', stroke: '#94A3B8' };
  }
  if (/\brew\b|ruby[- ]eyed white|albino|\bwhite\b/.test(p) && !/pointed|himalayan|californian/.test(p)) {
    return { body: '#FFFFFF', ear: '#FFF5F5', eye: '#DC2626', pattern: 'solid', stroke: '#94A3B8' };
  }

  // Pointed White / Himalayan / Californian
  if (/pointed white|himalayan|californian/.test(p)) {
    const pt = /blue/.test(p) ? '#64748B' : /chocolate/.test(p) ? '#5C3A21' : /lilac/.test(p) ? '#A199B5' : '#262626';
    return {
      body: '#FFFFFF',
      ear: pt,
      points: pt,
      eye: '#DC2626',
      pattern: 'shaded',
      stroke: '#94A3B8',
    };
  }

  // Determine base pigment colors
  const isBlue = /\bblue\b|\bopal\b|\bsquirrel\b|\bsmoke pearl\b|\bfawn\b|\bcream\b/.test(p);
  const isChoc = /\bchocolate\b|\bamber\b|\bcinnamon\b|\bbrun\b/.test(p);
  const isLilac = /\blilac\b|\blynx\b/.test(p);

  let body = '#292524'; // default Black
  let ear = '#1C1917';
  let belly: string | undefined;
  let points: string | undefined;
  let secondaryBand: string | undefined;
  let pattern: CoatPalette['pattern'] = 'solid';

  if (/\btort/.test(p)) {
    body = isLilac ? '#E2C9B8' : isBlue ? '#D9C3A8' : isChoc ? '#C88D55' : '#D98E45';
    points = isLilac ? '#9A8FA8' : isBlue ? '#64748B' : isChoc ? '#5C3A21' : '#3B2F2F';
    ear = points;
    pattern = 'shaded';
  } else if (/sable point|smoke pearl point/.test(p)) {
    body = '#F5EFE6';
    points = isBlue ? '#788496' : isChoc ? '#6F4E37' : '#57463C';
    ear = points;
    pattern = 'shaded';
  } else if (/frosty|ermine/.test(p)) {
    body = '#F8F6F0';
    points = '#C8BEB2';
    ear = '#DDD5C9';
    pattern = 'shaded';
  } else if (/siamese|sable|seal|smoke pearl|sallander/.test(p)) {
    body = /seal/.test(p) ? '#42332B' : isBlue ? '#94A0B0' : isChoc ? '#7D5C46' : '#8C7262';
    points = /seal/.test(p) ? '#261C17' : isBlue ? '#586578' : '#4A372B';
    ear = points;
    pattern = 'shaded';
  } else if (/otter|silver marten|marten|\btan\b|\bfox\b/.test(p)) {
    body = isLilac ? '#9F97AB' : isBlue ? '#64748B' : isChoc ? '#633F26' : '#262626';
    ear = body;
    belly = /silver marten|marten/.test(p) ? '#F1F5F9' : '#E2A86B';
    pattern = 'otter';
  } else if (/orange|red|golden|fawn|cream|creme/.test(p)) {
    body = /cream|fawn/.test(p) ? '#F3D2A2' : /red/.test(p) ? '#C85A28' : '#E2873B';
    ear = body;
    belly = '#FFF7EB';
    pattern = 'agouti';
  } else if (/chinchilla|squirrel/.test(p)) {
    body = isLilac ? '#B4AABF' : isBlue || /squirrel/.test(p) ? '#8B98A8' : isChoc ? '#8C7466' : '#8A8D91';
    ear = body;
    belly = '#F1F5F9';
    pattern = 'agouti';
  } else if (/chestnut|castor|copper|sandy|agouti|opal|lynx|amber|cinnamon|light gray|rufus/.test(p)) {
    body = isLilac || /lynx/.test(p)
      ? '#B79EA4'
      : isBlue || /opal/.test(p)
        ? '#7A8EA3'
        : isChoc || /amber|cinnamon/.test(p)
          ? '#8B5A3C'
          : /copper|rufus/.test(p)
            ? '#9A4D2A'
            : /sandy/.test(p)
              ? '#B68A5E'
              : '#7E5E42';
    ear = body;
    belly = '#EFE5D6';
    pattern = 'agouti';
  } else if (/steel/.test(p)) {
    body = isLilac ? '#8F879B' : isBlue ? '#526275' : isChoc ? '#523421' : '#292726';
    ear = body;
    points = /silver/.test(p) ? '#E2E8F0' : '#D9A758';
    pattern = 'steel';
  } else if (isTri || isHarlequin) {
    const dark = isLilac ? '#9F97AB' : isBlue ? '#64748B' : isChoc ? '#633F26' : '#292524';
    const light = /magpie/.test(p) ? '#F8FAFC' : '#E2873B';
    body = light;
    ear = dark;
    secondaryBand = dark;
    pattern = isTri ? 'tricolor' : 'harlequin';
  } else {
    body = isLilac ? '#A59CB3' : isBlue ? '#64748B' : isChoc ? '#633F26' : '#262626';
    ear = body;
  }

  if (isBroken || isCharlie) {
    return {
      body: '#FFFFFF',
      ear: points || ear,
      spots: body,
      points,
      eye: '#1C1917',
      pattern: isCharlie ? 'charlie' : 'broken',
      stroke: '#64748B',
    };
  }

  return {
    body,
    ear,
    belly,
    points,
    secondaryBand,
    eye: '#1C1917',
    pattern,
    stroke: '#475569',
  };
}

export function BunnyCoatIllustration({
  phenotype,
  size = 64,
}: {
  phenotype: string;
  size?: number;
}) {
  const pal = resolveBunnyPalette(phenotype);
  const height = Math.round(size * 0.82);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 98"
      width={size}
      height={height}
      role="img"
      aria-label={`${phenotype} rabbit illustration`}
      className="shrink-0"
    >
      {/* Soft ground shadow */}
      <ellipse cx="60" cy="88" rx="42" ry="6" fill="#000000" opacity="0.07" />

      {/* Fluffy tail */}
      <circle
        cx="22"
        cy="68"
        r="9"
        fill={pal.pattern === 'agouti' || pal.pattern === 'otter' ? pal.belly || '#FFF' : pal.points || pal.body}
        stroke={pal.stroke}
        strokeWidth="1.6"
      />

      {/* Back ear */}
      <ellipse
        cx="79"
        cy="21"
        rx="6.5"
        ry="18"
        transform="rotate(14 79 21)"
        fill={pal.pattern === 'harlequin' || pal.pattern === 'tricolor' ? pal.body : pal.ear}
        stroke={pal.stroke}
        strokeWidth="1.6"
      />

      {/* Main body */}
      <ellipse
        cx="55"
        cy="64"
        rx="28"
        ry="21"
        fill={pal.body}
        stroke={pal.stroke}
        strokeWidth="1.8"
      />

      {/* Agouti / Otter belly highlight */}
      {(pal.pattern === 'agouti' || pal.pattern === 'otter') && pal.belly && (
        <path
          d="M36,75 Q56,84 74,74 Q64,86 44,83 Z"
          fill={pal.belly}
          opacity="0.92"
        />
      )}

      {/* Broken / Charlie spots on body */}
      {pal.pattern === 'broken' && pal.spots && (
        <g fill={pal.spots}>
          <ellipse cx="48" cy="54" rx="14" ry="9" transform="rotate(-10 48 54)" />
          <circle cx="64" cy="61" r="6" />
          <circle cx="38" cy="67" r="5" />
        </g>
      )}
      {pal.pattern === 'charlie' && pal.spots && (
        <g fill={pal.spots}>
          <circle cx="48" cy="53" r="4.5" />
          <circle cx="62" cy="59" r="3" />
        </g>
      )}

      {/* Harlequin / Tricolor bands */}
      {(pal.pattern === 'harlequin' || pal.pattern === 'tricolor') && pal.secondaryBand && (
        <g>
          {pal.pattern === 'tricolor' && (
            <ellipse cx="55" cy="64" rx="27" ry="20" fill="#FFFFFF" />
          )}
          <path d="M40,46 Q48,64 42,83 L54,84 Q60,64 52,44 Z" fill={pal.secondaryBand} opacity="0.92" />
          <path d="M58,45 Q66,64 60,82 L70,80 Q74,64 67,48 Z" fill={pal.body} opacity="0.92" />
        </g>
      )}

      {/* Steel ticking shimmer */}
      {pal.pattern === 'steel' && pal.points && (
        <g stroke={pal.points} strokeWidth="1.4" strokeLinecap="round" opacity="0.85">
          <line x1="40" y1="54" x2="44" y2="52" />
          <line x1="50" y1="50" x2="55" y2="49" />
          <line x1="60" y1="54" x2="64" y2="52" />
          <line x1="45" y1="62" x2="49" y2="61" />
          <line x1="56" y1="63" x2="61" y2="62" />
        </g>
      )}

      {/* Front & hind paws */}
      <ellipse
        cx="72"
        cy="82"
        rx="9"
        ry="4.5"
        fill={pal.points || pal.body}
        stroke={pal.stroke}
        strokeWidth="1.6"
      />
      <ellipse
        cx="40"
        cy="82"
        rx="11"
        ry="5"
        fill={pal.points || pal.body}
        stroke={pal.stroke}
        strokeWidth="1.6"
      />

      {/* Head */}
      <circle
        cx="84"
        cy="47"
        r="16"
        fill={pal.body}
        stroke={pal.stroke}
        strokeWidth="1.8"
      />

      {/* Front ear */}
      <ellipse
        cx="73"
        cy="22"
        rx="6.8"
        ry="18.5"
        transform="rotate(-14 73 22)"
        fill={pal.ear}
        stroke={pal.stroke}
        strokeWidth="1.6"
      />
      <ellipse
        cx="73"
        cy="23"
        rx="3"
        ry="11"
        transform="rotate(-14 73 23)"
        fill={pal.pattern === 'otter' && pal.belly ? pal.belly : '#F8C8DC'}
        opacity="0.55"
      />

      {/* Shaded / Tort / Pointed muzzle */}
      {pal.pattern === 'shaded' && pal.points && (
        <ellipse cx="96" cy="51" rx="6" ry="5" fill={pal.points} opacity="0.9" />
      )}

      {/* Broken butterfly nose & eye patch */}
      {(pal.pattern === 'broken' || pal.pattern === 'tricolor') && (pal.spots || pal.secondaryBand) && (
        <g fill={pal.spots || pal.secondaryBand}>
          <circle cx="88" cy="44" r="4.5" opacity="0.85" />
          <ellipse cx="98" cy="50" rx="4" ry="3" />
        </g>
      )}

      {/* Otter / Agouti eye ring */}
      {(pal.pattern === 'otter' || pal.pattern === 'agouti') && pal.belly && (
        <circle cx="88" cy="44" r="4.6" fill="none" stroke={pal.belly} strokeWidth="1.8" />
      )}

      {/* Eye */}
      <circle cx="88" cy="44" r="2.7" fill={pal.eye} />
      <circle cx="89" cy="43" r="0.9" fill="#FFFFFF" />

      {/* Cute nose */}
      <ellipse cx="99" cy="50" rx="2.1" ry="1.5" fill={pal.points || '#EC4899'} />
    </svg>
  );
}
