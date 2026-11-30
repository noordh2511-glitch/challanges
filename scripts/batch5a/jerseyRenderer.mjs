/**
 * scripts/batch5a/jerseyRenderer.mjs
 *
 * Studio-grade SVG -> 600x600 compressed PNG football jersey generator.
 * - Zero club crests, zero club names, zero text (never spoils the quiz answer).
 * - Supports all authentic world football kit patterns:
 *     solid, vstripes, vstripes3, hstripes, centerBand, chestBand,
 *     doubleBand, sampdoriaBand, sash, diagSplit, halves, chevron, cross, starsCross.
 * - Renders subtle fabric lighting, athletic collar & cuff trims, side panels, and
 *   soft stadium-spotlight dark card backdrop matching Al-Maidan UI.
 */

// Athletic jersey body + sleeves silhouette centered nicely in 600x600
const BODY_PATH =
  "M 218 112 L 244 102 Q 300 132 356 102 L 382 112 L 422 132 L 414 252 L 412 504 Q 300 520 188 504 L 186 252 L 178 132 Z";
const LEFT_SLEEVE_PATH =
  "M 178 132 L 96 190 Q 88 197 92 206 L 138 286 Q 143 294 152 290 L 186 266 L 186 252 Z";
const RIGHT_SLEEVE_PATH =
  "M 422 132 L 504 190 Q 512 197 508 206 L 462 286 Q 457 294 448 290 L 414 266 L 414 252 Z";
const FULL_SHIRT_PATH =
  "M 218 112 L 244 102 Q 300 132 356 102 L 382 112 L 422 132 L 504 190 Q 512 197 508 206 L 462 286 Q 457 294 448 290 L 414 266 L 412 504 Q 300 520 188 504 L 186 266 L 152 290 Q 143 294 138 286 L 92 206 Q 88 197 96 190 L 178 132 Z";

function buildPatternMarkup(spec) {
  const { pattern = "solid", primary, secondary = primary, tertiary = "#FFFFFF" } = spec;

  switch (pattern) {
    case "solid":
      return `<rect x="170" y="95" width="260" height="430" fill="${primary}"/>`;

    case "vstripes": {
      const count = spec.stripeCount || 7;
      const startX = 182;
      const totalW = 236;
      const w = totalW / count;
      let rects = `<rect x="170" y="95" width="260" height="430" fill="${primary}"/>`;
      for (let i = 0; i < count; i++) {
        if (i % 2 === 1) {
          rects += `<rect x="${(startX + i * w).toFixed(1)}" y="95" width="${w.toFixed(1)}" height="430" fill="${secondary}"/>`;
        }
      }
      return rects;
    }

    case "vstripes3": {
      // Grêmio: sky blue + black + thin white dividers
      const cols = [
        { w: 34, c: primary },
        { w: 7, c: tertiary },
        { w: 34, c: secondary },
        { w: 7, c: tertiary },
        { w: 36, c: primary },
        { w: 7, c: tertiary },
        { w: 34, c: secondary },
        { w: 7, c: tertiary },
        { w: 34, c: primary },
        { w: 7, c: tertiary },
        { w: 34, c: secondary }
      ];
      let x = 180;
      let out = `<rect x="170" y="95" width="260" height="430" fill="${primary}"/>`;
      for (const col of cols) {
        out += `<rect x="${x}" y="95" width="${col.w}" height="430" fill="${col.c}"/>`;
        x += col.w;
      }
      return out;
    }

    case "hstripes": {
      const h = spec.hoopHeight || 46;
      let out = `<rect x="170" y="95" width="260" height="430" fill="${primary}"/>`;
      for (let y = 105, idx = 0; y < 525; y += h, idx++) {
        if (idx % 2 === 1) {
          out += `<rect x="170" y="${y}" width="260" height="${h}" fill="${secondary}"/>`;
        }
      }
      return out;
    }

    case "centerBand": {
      const bw = spec.bandWidth || 78;
      const borderW = spec.bandBorder ? 8 : 0;
      const x = 300 - bw / 2;
      let out = `<rect x="170" y="95" width="260" height="430" fill="${primary}"/>`;
      if (borderW > 0) {
        out += `<rect x="${x - borderW}" y="95" width="${bw + borderW * 2}" height="430" fill="${spec.bandBorder}"/>`;
      }
      out += `<rect x="${x}" y="95" width="${bw}" height="430" fill="${secondary}"/>`;
      return out;
    }

    case "chestBand": {
      const y = spec.bandY || 242;
      const h = spec.bandH || 84;
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <rect x="170" y="${y}" width="260" height="${h}" fill="${secondary}"/>`;
    }

    case "doubleBand": {
      // Zamalek (red + red on white) or São Paulo (red + black on white)
      const c1 = secondary;
      const c2 = spec.secondBand || secondary;
      const gap = spec.bandGap || 18;
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <rect x="170" y="236" width="260" height="28" fill="${c1}"/>
        <rect x="170" y="${264 + gap}" width="260" height="28" fill="${c2}"/>`;
    }

    case "sampdoriaBand":
      // Blue torso with 4 contiguous stripes: white - red - black - white
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <rect x="170" y="240" width="260" height="18" fill="#FFFFFF"/>
        <rect x="170" y="258" width="260" height="20" fill="#DC2626"/>
        <rect x="170" y="278" width="260" height="20" fill="#111827"/>
        <rect x="170" y="298" width="260" height="18" fill="#FFFFFF"/>`;

    case "sash":
      // Diagonal sash from top-left shoulder to bottom-right hip
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <polygon points="178,100 245,100 426,485 426,525 362,525 178,145" fill="${secondary}"/>`;

    case "diagSplit":
      // Monaco Princess Grace diagonal split (upper red, lower white)
      return `
        <rect x="170" y="95" width="260" height="430" fill="${secondary}"/>
        <polygon points="170,95 430,95 430,248 170,388" fill="${primary}"/>`;

    case "halves":
      // 50/50 vertical split
      return `
        <rect x="170" y="95" width="130" height="430" fill="${primary}"/>
        <rect x="300" y="95" width="130" height="430" fill="${secondary}"/>`;

    case "chevron":
      // Girondins de Bordeaux iconic chest V
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <polygon points="172,215 300,322 428,215 428,274 300,380 172,274" fill="${secondary}"/>`;

    case "cross":
      // Parma iconic white jersey with black cross
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <rect x="276" y="95" width="48" height="430" fill="${secondary}"/>
        <rect x="170" y="232" width="260" height="48" fill="${secondary}"/>`;

    case "starsCross": {
      // Cruzeiro royal blue with 5 white stars in Southern Cross constellation (no text)
      const star = (cx, cy, r) => {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r : r * 0.42;
          const ang = (Math.PI / 5) * i - Math.PI / 2;
          pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
        }
        return `<polygon points="${pts.join(" ")}" fill="#FFFFFF"/>`;
      };
      return `
        <rect x="170" y="95" width="260" height="430" fill="${primary}"/>
        <g opacity="0.96">
          ${star(300, 212, 14)}
          ${star(300, 316, 15)}
          ${star(258, 258, 13)}
          ${star(342, 252, 13)}
          ${star(320, 282, 9)}
        </g>`;
    }

    default:
      return `<rect x="170" y="95" width="260" height="430" fill="${primary}"/>`;
  }
}

function buildSleeveMarkup(spec, side) {
  const { pattern = "solid", primary, secondary = primary } = spec;
  const sleeveColor =
    side === "left"
      ? spec.leftSleeve || spec.sleeves || primary
      : spec.rightSleeve || spec.sleeves || (pattern === "halves" ? secondary : primary);

  if (pattern === "hstripes" && !spec.sleeves) {
    const h = spec.hoopHeight || 46;
    let out = `<rect x="75" y="120" width="450" height="200" fill="${primary}"/>`;
    for (let y = 105, idx = 0; y < 325; y += h, idx++) {
      if (idx % 2 === 1) {
        out += `<rect x="75" y="${y}" width="450" height="${h}" fill="${secondary}"/>`;
      }
    }
    return out;
  }

  return `<rect x="75" y="120" width="450" height="200" fill="${sleeveColor}"/>`;
}

export function buildJerseySvg(spec) {
  const collar = spec.collar || spec.trim || spec.secondary || "#FFFFFF";
  const cuff = spec.cuff || spec.trim || collar;
  const sideTrim = spec.sideTrim || null;
  const outlineStroke = spec.primary === "#111827" || spec.primary === "#0F172A" ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.45)";

  const bodyPattern = buildPatternMarkup(spec);
  const leftSleeveFill = buildSleeveMarkup(spec, "left");
  const rightSleeveFill = buildSleeveMarkup(spec, "right");

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs>
    <radialGradient id="stageBg" cx="50%" cy="42%" r="68%">
      <stop offset="0%" stop-color="#1E293B"/>
      <stop offset="58%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#070B14"/>
    </radialGradient>
    <radialGradient id="spotGlow" cx="50%" cy="35%" r="48%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.11)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
    </radialGradient>
    <linearGradient id="fabricShade" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="rgba(0,0,0,0.22)"/>
      <stop offset="18%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="82%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.24)"/>
    </linearGradient>
    <linearGradient id="verticalDepth" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="76%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.18)"/>
    </linearGradient>
    <linearGradient id="sleeveShadeL" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.10)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.26)"/>
    </linearGradient>
    <linearGradient id="sleeveShadeR" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.10)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.26)"/>
    </linearGradient>
    <filter id="dropShadow" x="-15%" y="-15%" width="130%" height="135%">
      <feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#000000" flood-opacity="0.55"/>
    </filter>
    <clipPath id="clipBody">
      <path d="${BODY_PATH}"/>
    </clipPath>
    <clipPath id="clipLeftSleeve">
      <path d="${LEFT_SLEEVE_PATH}"/>
    </clipPath>
    <clipPath id="clipRightSleeve">
      <path d="${RIGHT_SLEEVE_PATH}"/>
    </clipPath>
  </defs>

  <!-- Stadium dark card background -->
  <rect width="600" height="600" fill="url(#stageBg)"/>
  <rect width="600" height="600" fill="url(#spotGlow)"/>
  <ellipse cx="300" cy="542" rx="165" ry="18" fill="rgba(0,0,0,0.42)"/>

  <!-- Jersey main group -->
  <g filter="url(#dropShadow)">
    <!-- Inner back collar shadow -->
    <path d="M 244 102 Q 300 90 356 102 Q 300 138 244 102 Z" fill="#0B1120"/>

    <!-- Left sleeve -->
    <g clip-path="url(#clipLeftSleeve)">
      ${leftSleeveFill}
      <line x1="90" y1="200" x2="146" y2="294" stroke="${cuff}" stroke-width="26"/>
      <rect x="75" y="120" width="130" height="200" fill="url(#sleeveShadeL)"/>
    </g>

    <!-- Right sleeve -->
    <g clip-path="url(#clipRightSleeve)">
      ${rightSleeveFill}
      <line x1="510" y1="200" x2="454" y2="294" stroke="${cuff}" stroke-width="26"/>
      <rect x="400" y="120" width="130" height="200" fill="url(#sleeveShadeR)"/>
    </g>

    <!-- Body / Torso -->
    <g clip-path="url(#clipBody)">
      ${bodyPattern}
      ${
        sideTrim
          ? `<rect x="184" y="255" width="12" height="260" fill="${sideTrim}" opacity="0.92"/>
             <rect x="404" y="255" width="12" height="260" fill="${sideTrim}" opacity="0.92"/>`
          : ""
      }
      <!-- Subtle fabric folds & lighting -->
      <rect x="170" y="95" width="260" height="430" fill="url(#fabricShade)"/>
      <rect x="170" y="95" width="260" height="430" fill="url(#verticalDepth)"/>
      <!-- Subtle athletic chest seam -->
      <path d="M 192 252 Q 300 264 408 252" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2"/>
    </g>

    <!-- Shoulder / sleeve seams -->
    <path d="M 178 132 L 186 266" fill="none" stroke="rgba(0,0,0,0.20)" stroke-width="3"/>
    <path d="M 422 132 L 414 266" fill="none" stroke="rgba(0,0,0,0.20)" stroke-width="3"/>

    <!-- Tailored collar trim clipped flush to shirt body -->
    <g clip-path="url(#clipBody)">
      <path d="M 234 99 Q 300 144 366 99" fill="none" stroke="${collar}" stroke-width="18" stroke-linecap="butt"/>
      <path d="M 244 102 Q 300 132 356 102" fill="none" stroke="rgba(0,0,0,0.28)" stroke-width="3"/>
    </g>

    <!-- Clean outer contour -->
    <path d="${FULL_SHIRT_PATH}" fill="none" stroke="${outlineStroke}" stroke-width="3" stroke-linejoin="round"/>
  </g>
</svg>`;
}
