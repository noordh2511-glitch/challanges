import fs from "node:fs";
import path from "node:path";

const RED = "#dc2626";
const BLUE = "#1d4ed8";
const YELLOW = "#facc15";
const ORANGE = "#f97316";
const DARK = "#111827";
const WHITE = "#ffffff";

function wrapCanvas(innerSvg) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <radialGradient id="bg" cx="50%" cy="46%" r="68%">
      <stop offset="0%" stop-color="#172544"/>
      <stop offset="65%" stop-color="#0b1327"/>
      <stop offset="100%" stop-color="#060b16"/>
    </radialGradient>
    <filter id="shadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000000" flood-opacity="0.55"/>
    </filter>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <g filter="url(#shadow)">
    ${innerSvg}
  </g>
</svg>`;
}

// --- Base Shapes ---
function warningTriangle(content) {
  return `
    <path d="M 400 104 L 696 626 Q 716 662 674 662 L 126 662 Q 84 662 104 626 Z" fill="${WHITE}" stroke="${RED}" stroke-width="46" stroke-linejoin="round"/>
    <g>${content}</g>
  `;
}

function prohibitionCircle(content, { slash = false, blueBg = false, cross = false } = {}) {
  const fill = blueBg ? BLUE : WHITE;
  const slashSvg = slash
    ? `<line x1="216" y1="216" x2="584" y2="584" stroke="${RED}" stroke-width="40" stroke-linecap="round"/>`
    : "";
  const crossSvg = cross
    ? `<line x1="216" y1="216" x2="584" y2="584" stroke="${RED}" stroke-width="40" stroke-linecap="round"/>
       <line x1="584" y1="216" x2="216" y2="584" stroke="${RED}" stroke-width="40" stroke-linecap="round"/>`
    : "";
  return `
    <circle cx="400" cy="400" r="275" fill="${fill}" stroke="${RED}" stroke-width="48"/>
    <g>${content}</g>
    ${slashSvg}
    ${crossSvg}
  `;
}

function mandatoryCircle(content) {
  return `
    <circle cx="400" cy="400" r="286" fill="${WHITE}"/>
    <circle cx="400" cy="400" r="270" fill="${BLUE}"/>
    <g>${content}</g>
  `;
}

function infoSquare(content, { rectTall = false } = {}) {
  if (rectTall) {
    return `
      <rect x="165" y="100" width="470" height="600" rx="44" fill="${WHITE}"/>
      <rect x="181" y="116" width="438" height="568" rx="34" fill="${BLUE}"/>
      <g>${content}</g>
    `;
  }
  return `
    <rect x="120" y="120" width="560" height="560" rx="48" fill="${WHITE}"/>
    <rect x="136" y="136" width="528" height="528" rx="36" fill="${BLUE}"/>
    <g>${content}</g>
  `;
}

function priorityDiamond(ended = false) {
  const lines = ended
    ? `<g stroke="${DARK}" stroke-width="14">
        <line x1="255" y1="505" x2="505" y2="255"/>
        <line x1="275" y1="525" x2="525" y2="275"/>
        <line x1="295" y1="545" x2="545" y2="295"/>
        <line x1="235" y1="485" x2="485" y2="235"/>
      </g>`
    : "";
  return `
    <g transform="rotate(45 400 400)">
      <rect x="195" y="195" width="410" height="410" rx="28" fill="${WHITE}" stroke="${DARK}" stroke-width="12"/>
      <rect x="255" y="255" width="290" height="290" rx="14" fill="${YELLOW}" stroke="${DARK}" stroke-width="8"/>
    </g>
    ${lines}
  `;
}

// --- Reusable Clean Icon Primitives ---
function carFrontSvg(cx, cy, scale = 1, color = DARK) {
  return `<g transform="translate(${cx},${cy}) scale(${scale})">
    <path d="M -56 12 L -46 -26 Q -42 -36 -30 -36 L 30 -36 Q 42 -36 46 -26 L 56 12 Z" fill="${color}"/>
    <rect x="-66" y="8" width="132" height="40" rx="12" fill="${color}"/>
    <rect x="-40" y="-26" width="80" height="26" rx="6" fill="${WHITE}"/>
    <circle cx="-42" cy="28" r="10" fill="${WHITE}"/>
    <circle cx="42" cy="28" r="10" fill="${WHITE}"/>
    <rect x="-54" y="44" width="24" height="22" rx="6" fill="${color}"/>
    <rect x="30" y="44" width="24" height="22" rx="6" fill="${color}"/>
  </g>`;
}

function truckRearSvg(cx, cy, scale = 1, color = DARK, boxColor = null) {
  const c = boxColor || color;
  return `<g transform="translate(${cx},${cy}) scale(${scale})">
    <rect x="-58" y="-66" width="116" height="92" rx="10" fill="${c}" stroke="${DARK}" stroke-width="6"/>
    <rect x="-64" y="24" width="128" height="26" rx="6" fill="${color}"/>
    <rect x="-52" y="48" width="24" height="26" rx="5" fill="${DARK}"/>
    <rect x="28" y="48" width="24" height="26" rx="5" fill="${DARK}"/>
  </g>`;
}

function truckSideSvg(cx, cy, scale = 1, color = DARK) {
  return `<g transform="translate(${cx},${cy}) scale(${scale})">
    <rect x="-105" y="-58" width="132" height="84" rx="8" fill="${color}"/>
    <path d="M 32 -36 L 76 -36 L 96 -6 L 96 26 L 32 26 Z" fill="${color}"/>
    <path d="M 42 -26 L 70 -26 L 84 -6 L 42 -6 Z" fill="${WHITE}"/>
    <circle cx="-64" cy="36" r="22" fill="${color}"/>
    <circle cx="-64" cy="36" r="9" fill="${WHITE}"/>
    <circle cx="66" cy="36" r="22" fill="${color}"/>
    <circle cx="66" cy="36" r="9" fill="${WHITE}"/>
  </g>`;
}

function motorwaySvg(ended = false) {
  const slash = ended
    ? `<line x1="210" y1="640" x2="590" y2="160" stroke="${RED}" stroke-width="38" stroke-linecap="round"/>`
    : "";
  return infoSquare(
    `
      <polygon points="240,610 345,210 382,210 340,610" fill="${WHITE}"/>
      <polygon points="560,610 455,210 418,210 460,610" fill="${WHITE}"/>
      <rect x="215" y="340" width="370" height="44" fill="${WHITE}"/>
      <rect x="225" y="384" width="28" height="60" fill="${WHITE}"/>
      <rect x="547" y="384" width="28" height="60" fill="${WHITE}"/>
      <rect x="389" y="210" width="22" height="58" fill="${BLUE}"/>
      <rect x="389" y="295" width="22" height="45" fill="${BLUE}"/>
      <rect x="389" y="410" width="22" height="68" fill="${BLUE}"/>
      <rect x="389" y="510" width="22" height="72" fill="${BLUE}"/>
      ${slash}
    `,
    { rectTall: true }
  );
}

// --- Sign Library by Type Key ---
const SIGN_BUILDERS = {
  stop: () => `
    <polygon points="282,115 518,115 685,282 685,518 518,685 282,685 115,518 115,282" fill="${WHITE}"/>
    <polygon points="292,135 508,135 665,292 665,508 508,665 292,665 135,508 135,292" fill="${RED}"/>
    <text x="400" y="458" text-anchor="middle" fill="${WHITE}" font-family="Arial Black, Impact, sans-serif" font-size="168" font-weight="900" letter-spacing="4">STOP</text>
  `,

  give_way: () => `
    <path d="M 400 680 L 106 164 Q 86 128 128 128 L 672 128 Q 714 128 694 164 Z" fill="${WHITE}" stroke="${RED}" stroke-width="52" stroke-linejoin="round"/>
  `,

  no_entry: () => `
    <circle cx="400" cy="400" r="286" fill="${WHITE}"/>
    <circle cx="400" cy="400" r="270" fill="${RED}"/>
    <rect x="195" y="352" width="410" height="96" rx="12" fill="${WHITE}"/>
  `,

  no_parking: () => prohibitionCircle("", { blueBg: true, slash: true }),

  no_stopping: () => prohibitionCircle("", { blueBg: true, cross: true }),

  no_uturn: () =>
    prohibitionCircle(
      `
      <path d="M 475 540 L 475 335 C 475 245 325 245 325 335 L 325 465" fill="none" stroke="${DARK}" stroke-width="42" stroke-linecap="round"/>
      <polygon points="325,535 268,448 382,448" fill="${DARK}"/>
      `,
      { slash: true }
    ),

  no_right_turn: () =>
    prohibitionCircle(
      `
      <path d="M 320 545 L 320 355 Q 320 295 385 295 L 470 295" fill="none" stroke="${DARK}" stroke-width="44" stroke-linecap="round"/>
      <polygon points="545,295 452,238 452,352" fill="${DARK}"/>
      `,
      { slash: true }
    ),

  speed_limit_80: () =>
    prohibitionCircle(
      `<text x="400" y="472" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="228" font-weight="900">80</text>`
    ),

  min_speed_60: () =>
    mandatoryCircle(
      `<text x="400" y="472" text-anchor="middle" fill="${WHITE}" font-family="Arial Black, sans-serif" font-size="232" font-weight="900">60</text>`
    ),

  no_overtaking: () =>
    prohibitionCircle(
      carFrontSvg(305, 405, 1.05, RED) + carFrontSvg(495, 405, 1.05, DARK)
    ),

  no_overtaking_trucks: () =>
    prohibitionCircle(
      truckRearSvg(305, 405, 1.05, RED, RED) + carFrontSvg(498, 420, 0.95, DARK)
    ),

  roundabout_warn: () =>
    warningTriangle(`
      <g transform="translate(400,485)" fill="none" stroke="${DARK}" stroke-width="24" stroke-linecap="round">
        <path d="M -25 -90 A 92 92 0 0 1 82 -42"/>
        <path d="M 88 22 A 92 92 0 0 1 -18 90"/>
        <path d="M -78 48 A 92 92 0 0 1 -68 -64"/>
      </g>
      <polygon points="495,455 462,408 505,404" fill="${DARK}"/>
      <polygon points="365,575 415,552 396,596" fill="${DARK}"/>
      <polygon points="315,432 340,478 298,465" fill="${DARK}"/>
    `),

  roundabout_mandatory: () =>
    mandatoryCircle(`
      <g transform="translate(400,400)" fill="none" stroke="${WHITE}" stroke-width="34" stroke-linecap="round">
        <path d="M -38 -142 A 145 145 0 0 1 130 -64"/>
        <path d="M 138 35 A 145 145 0 0 1 -28 142"/>
        <path d="M -124 76 A 145 145 0 0 1 -106 -102"/>
      </g>
      <polygon points="552,356 504,284 568,282" fill="${WHITE}"/>
      <polygon points="348,546 426,512 398,576" fill="${WHITE}"/>
      <polygon points="266,315 304,386 242,366" fill="${WHITE}"/>
    `),

  pedestrian_warn: () =>
    warningTriangle(`
      <circle cx="408" cy="340" r="24" fill="${DARK}"/>
      <path d="M 404 374 L 386 458 L 352 530 M 398 448 L 434 530 M 396 392 L 350 434 M 404 392 L 452 430" stroke="${DARK}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <rect x="235" y="555" width="52" height="22" rx="4" fill="${DARK}"/>
      <rect x="315" y="555" width="52" height="22" rx="4" fill="${DARK}"/>
      <rect x="395" y="555" width="52" height="22" rx="4" fill="${DARK}"/>
      <rect x="475" y="555" width="52" height="22" rx="4" fill="${DARK}"/>
    `),

  children_warn: () =>
    warningTriangle(`
      <circle cx="348" cy="368" r="22" fill="${DARK}"/>
      <path d="M 346 398 L 336 474 L 306 555 M 342 468 L 372 555 M 342 414 L 302 448 M 346 414 L 392 438" stroke="${DARK}" stroke-width="22" stroke-linecap="round" fill="none"/>
      <circle cx="456" cy="396" r="19" fill="${DARK}"/>
      <path d="M 454 422 L 448 486 L 424 555 M 452 480 L 480 555 M 452 436 L 414 452 M 454 436 L 494 460" stroke="${DARK}" stroke-width="20" stroke-linecap="round" fill="none"/>
    `),

  road_works: () =>
    warningTriangle(`
      <circle cx="436" cy="366" r="22" fill="${DARK}"/>
      <path d="M 426 396 L 398 468 L 386 548 M 408 468 L 444 548" stroke="${DARK}" stroke-width="24" stroke-linecap="round" fill="none"/>
      <path d="M 420 408 L 368 446 L 315 510" stroke="${DARK}" stroke-width="18" stroke-linecap="round" fill="none"/>
      <path d="M 248 566 Q 304 474 368 566 Z" fill="${DARK}"/>
    `),

  speed_bump: () =>
    warningTriangle(`
      <path d="M 220 552 L 320 552 Q 400 436 480 552 L 580 552 L 580 582 L 220 582 Z" fill="${DARK}"/>
    `),

  slippery_road: () =>
    warningTriangle(`
      ${carFrontSvg(400, 412, 1.05, DARK)}
      <path d="M 348 492 C 304 516 390 546 332 586" fill="none" stroke="${DARK}" stroke-width="16" stroke-linecap="round"/>
      <path d="M 452 492 C 496 516 410 546 468 586" fill="none" stroke="${DARK}" stroke-width="16" stroke-linecap="round"/>
    `),

  traffic_lights: () =>
    warningTriangle(`
      <rect x="348" y="314" width="104" height="270" rx="28" fill="${DARK}"/>
      <circle cx="400" cy="372" r="32" fill="${RED}"/>
      <circle cx="400" cy="449" r="32" fill="${YELLOW}"/>
      <circle cx="400" cy="526" r="32" fill="#22c55e"/>
    `),

  no_horn: () =>
    prohibitionCircle(
      `
      <path d="M 260 398 L 455 342 L 515 305 L 515 470 L 455 433 L 260 412 Z" fill="${DARK}"/>
      <circle cx="255" cy="405" r="24" fill="${DARK}"/>
      <path d="M 330 418 C 330 482 425 482 425 418" fill="none" stroke="${DARK}" stroke-width="22"/>
      `,
      { slash: true }
    ),

  parking: () =>
    infoSquare(
      `<text x="400" y="518" text-anchor="middle" fill="${WHITE}" font-family="Arial Black, sans-serif" font-size="360" font-weight="900">P</text>`
    ),

  hospital: () =>
    infoSquare(
      `<text x="400" y="518" text-anchor="middle" fill="${WHITE}" font-family="Arial Black, sans-serif" font-size="350" font-weight="900">H</text>`
    ),

  mandatory_straight: () =>
    mandatoryCircle(`
      <line x1="400" y1="575" x2="400" y2="270" stroke="${WHITE}" stroke-width="58" stroke-linecap="round"/>
      <polygon points="400,190 296,326 504,326" fill="${WHITE}"/>
    `),

  priority_road: () => priorityDiamond(false),
  end_priority_road: () => priorityDiamond(true),

  dead_end: () =>
    infoSquare(`
      <rect x="358" y="310" width="84" height="310" fill="${WHITE}"/>
      <rect x="260" y="210" width="280" height="84" rx="10" fill="${RED}" stroke="${WHITE}" stroke-width="14"/>
    `),

  priority_oncoming: () =>
    prohibitionCircle(`
      <line x1="322" y1="255" x2="322" y2="480" stroke="${DARK}" stroke-width="40" stroke-linecap="round"/>
      <polygon points="322,555 256,455 388,455" fill="${DARK}"/>
      <line x1="478" y1="545" x2="478" y2="320" stroke="${RED}" stroke-width="40" stroke-linecap="round"/>
      <polygon points="478,245 412,345 544,345" fill="${RED}"/>
    `),

  priority_over_oncoming: () =>
    infoSquare(`
      <line x1="305" y1="245" x2="305" y2="475" stroke="${RED}" stroke-width="44" stroke-linecap="round"/>
      <polygon points="305,565 232,455 378,455" fill="${RED}"/>
      <line x1="488" y1="565" x2="488" y2="315" stroke="${WHITE}" stroke-width="56" stroke-linecap="round"/>
      <polygon points="488,215 404,342 572,342" fill="${WHITE}"/>
    `),

  end_all_restrictions: () => `
    <circle cx="400" cy="400" r="286" fill="${WHITE}" stroke="${DARK}" stroke-width="16"/>
    <g stroke="${DARK}" stroke-width="18">
      <line x1="215" y1="540" x2="540" y2="215"/>
      <line x1="240" y1="565" x2="565" y2="240"/>
      <line x1="265" y1="590" x2="590" y2="265"/>
      <line x1="190" y1="515" x2="515" y2="190"/>
      <line x1="290" y1="610" x2="610" y2="290"/>
    </g>
    <circle cx="400" cy="400" r="286" fill="none" stroke="${DARK}" stroke-width="18"/>
  `,

  railroad_train: () =>
    warningTriangle(`
      <rect x="295" y="472" width="215" height="62" rx="10" fill="${DARK}"/>
      <rect x="430" y="424" width="70" height="58" rx="6" fill="${DARK}"/>
      <rect x="318" y="420" width="26" height="58" fill="${DARK}"/>
      <circle cx="335" cy="548" r="20" fill="${DARK}"/>
      <circle cx="395" cy="548" r="20" fill="${DARK}"/>
      <circle cx="458" cy="548" r="22" fill="${DARK}"/>
      <circle cx="342" cy="396" r="18" fill="${DARK}" opacity="0.85"/>
      <circle cx="378" cy="378" r="22" fill="${DARK}" opacity="0.75"/>
      <circle cx="422" cy="368" r="24" fill="${DARK}" opacity="0.65"/>
    `),

  railroad_gate: () =>
    warningTriangle(`
      <g fill="${DARK}">
        <rect x="260" y="465" width="280" height="22" rx="4"/>
        <rect x="260" y="520" width="280" height="22" rx="4"/>
        <rect x="278" y="438" width="22" height="135" rx="4"/>
        <rect x="334" y="438" width="22" height="135" rx="4"/>
        <rect x="389" y="438" width="22" height="135" rx="4"/>
        <rect x="444" y="438" width="22" height="135" rx="4"/>
        <rect x="500" y="438" width="22" height="135" rx="4"/>
      </g>
    `),

  railroad_crossbuck: () => `
    <g stroke-linejoin="round">
      <path d="M 160 220 L 235 145 L 400 310 L 565 145 L 640 220 L 475 385 L 640 550 L 565 625 L 400 460 L 235 625 L 160 550 L 325 385 Z" fill="${WHITE}" stroke="${RED}" stroke-width="26"/>
      <polygon points="175,220 235,160 305,230 245,290" fill="${RED}"/>
      <polygon points="565,160 625,220 555,290 495,230" fill="${RED}"/>
      <polygon points="175,550 245,480 305,540 235,610" fill="${RED}"/>
      <polygon points="495,540 555,480 625,550 565,610" fill="${RED}"/>
    </g>
  `,

  crosswinds: () =>
    warningTriangle(`
      <rect x="302" y="346" width="16" height="236" rx="6" fill="${DARK}"/>
      <polygon points="318,364 535,414 528,454 318,434" fill="${RED}"/>
      <polygon points="368,376 414,386 410,443 368,439" fill="${WHITE}"/>
      <polygon points="456,396 496,405 492,450 456,447" fill="${WHITE}"/>
      <line x1="318" y1="364" x2="535" y2="414" stroke="${DARK}" stroke-width="5"/>
      <line x1="318" y1="434" x2="528" y2="454" stroke="${DARK}" stroke-width="5"/>
    `),

  falling_rocks: () =>
    warningTriangle(`
      <polygon points="455,342 548,582 408,582" fill="${DARK}"/>
      <polygon points="395,436 420,426 428,450 402,462" fill="${DARK}"/>
      <polygon points="354,486 382,476 390,504 360,512" fill="${DARK}"/>
      <polygon points="320,540 352,532 358,566 318,572" fill="${DARK}"/>
      <circle cx="385" cy="558" r="16" fill="${DARK}"/>
    `),

  road_narrows: () =>
    warningTriangle(`
      <path d="M 318 580 L 318 475 L 358 415 L 358 340" fill="none" stroke="${DARK}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 482 580 L 482 475 L 442 415 L 442 340" fill="none" stroke="${DARK}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
    `),

  steep_descent: () =>
    warningTriangle(`
      <polygon points="245,455 562,578 245,578" fill="${DARK}"/>
      <text x="435" y="485" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="88" font-weight="900">10%</text>
    `),

  two_way_traffic: () =>
    warningTriangle(`
      <line x1="344" y1="565" x2="344" y2="420" stroke="${DARK}" stroke-width="28" stroke-linecap="round"/>
      <polygon points="344,358 296,434 392,434" fill="${DARK}"/>
      <line x1="456" y1="365" x2="456" y2="510" stroke="${DARK}" stroke-width="28" stroke-linecap="round"/>
      <polygon points="456,574 408,498 504,498" fill="${DARK}"/>
    `),

  max_height: () =>
    prohibitionCircle(`
      <polygon points="400,248 345,175 455,175" fill="${DARK}"/>
      <polygon points="400,552 345,625 455,625" fill="${DARK}"/>
      <text x="400" y="446" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="136" font-weight="900">3.5m</text>
    `),

  max_width: () =>
    prohibitionCircle(`
      <polygon points="248,400 175,345 175,455" fill="${DARK}"/>
      <polygon points="552,400 625,345 625,455" fill="${DARK}"/>
      <text x="400" y="444" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="132" font-weight="900">2.2m</text>
    `),

  cycle_path: () =>
    mandatoryCircle(`
      <g fill="none" stroke="${WHITE}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="290" cy="465" r="76"/>
        <circle cx="510" cy="465" r="76"/>
        <path d="M 290 465 L 386 465 L 468 355 L 352 355 Z"/>
        <path d="M 510 465 L 456 318 L 495 318"/>
        <path d="M 340 322 L 385 322"/>
      </g>
    `),

  drawbridge: () =>
    warningTriangle(`
      <path d="M 235 520 L 335 520 L 420 420" fill="none" stroke="${DARK}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 465 520 L 565 520" stroke="${DARK}" stroke-width="24" stroke-linecap="round"/>
      <path d="M 245 572 Q 285 552 325 572 T 405 572 T 485 572 T 555 572" fill="none" stroke="#0284c7" stroke-width="14" stroke-linecap="round"/>
    `),

  quayside: () =>
    warningTriangle(`
      <rect x="235" y="510" width="165" height="65" fill="${DARK}"/>
      <g transform="translate(432,456) rotate(36)">
        <rect x="-56" y="-22" width="112" height="36" rx="10" fill="${DARK}"/>
        <path d="M -36 -22 L -20 -46 L 26 -46 L 42 -22 Z" fill="${DARK}"/>
        <circle cx="-32" cy="18" r="14" fill="${DARK}"/>
        <circle cx="32" cy="18" r="14" fill="${DARK}"/>
      </g>
      <path d="M 412 566 Q 446 548 480 566 T 550 566" fill="none" stroke="#0284c7" stroke-width="16" stroke-linecap="round"/>
    `),

  crossroads_x: () =>
    warningTriangle(`
      <line x1="312" y1="382" x2="488" y2="558" stroke="${DARK}" stroke-width="38" stroke-linecap="round"/>
      <line x1="488" y1="382" x2="312" y2="558" stroke="${DARK}" stroke-width="38" stroke-linecap="round"/>
    `),

  dangerous_goods: () =>
    prohibitionCircle(`
      <path d="M 400 220 C 446 270 462 314 432 348 C 400 330 398 358 370 348 C 338 314 354 270 400 220 Z" fill="${ORANGE}" stroke="${RED}" stroke-width="10"/>
      ${truckRearSvg(400, 442, 1.25, DARK, ORANGE)}
    `),

  water_pollutants: () =>
    prohibitionCircle(`
      ${truckRearSvg(400, 368, 1.2, DARK, ORANGE)}
      <path d="M 225 498 Q 268 474 312 498 T 400 498 T 488 498 T 575 498" fill="none" stroke="#0284c7" stroke-width="18" stroke-linecap="round"/>
      <path d="M 245 544 Q 288 520 332 544 T 420 544 T 508 544 T 555 544" fill="none" stroke="#0284c7" stroke-width="18" stroke-linecap="round"/>
    `),

  axle_weight: () =>
    prohibitionCircle(`
      <text x="400" y="364" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="136" font-weight="900">5.5t</text>
      <polygon points="400,478 362,422 438,422" fill="${DARK}"/>
      <rect x="275" y="492" width="250" height="24" rx="8" fill="${DARK}"/>
      <rect x="255" y="458" width="46" height="92" rx="14" fill="${DARK}"/>
      <rect x="499" y="458" width="46" height="92" rx="14" fill="${DARK}"/>
    `),

  max_length: () =>
    prohibitionCircle(`
      ${truckSideSvg(400, 355, 1.35, DARK)}
      <line x1="250" y1="505" x2="550" y2="505" stroke="${DARK}" stroke-width="14"/>
      <polygon points="225,505 268,480 268,530" fill="${DARK}"/>
      <polygon points="575,505 532,480 532,530" fill="${DARK}"/>
      <text x="400" y="572" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="92" font-weight="900">10m</text>
    `),

  safe_distance: () =>
    prohibitionCircle(`
      ${carFrontSvg(295, 365, 0.9, DARK)}
      ${carFrontSvg(505, 365, 0.9, DARK)}
      <line x1="295" y1="478" x2="505" y2="478" stroke="${DARK}" stroke-width="14"/>
      <polygon points="270,478 312,455 312,501" fill="${DARK}"/>
      <polygon points="530,478 488,455 488,501" fill="${DARK}"/>
      <text x="400" y="562" text-anchor="middle" fill="${DARK}" font-family="Arial Black, sans-serif" font-size="96" font-weight="900">70m</text>
    `),

  snow_chains: () =>
    mandatoryCircle(`
      <circle cx="400" cy="400" r="158" fill="none" stroke="${WHITE}" stroke-width="58"/>
      <circle cx="400" cy="400" r="64" fill="none" stroke="${WHITE}" stroke-width="18"/>
      <g stroke="${BLUE}" stroke-width="14" stroke-dasharray="18 14">
        <circle cx="400" cy="400" r="158" fill="none"/>
      </g>
      <g stroke="${WHITE}" stroke-width="14" stroke-linecap="round">
        <line x1="400" y1="215" x2="400" y2="275"/>
        <line x1="400" y1="525" x2="400" y2="585"/>
        <line x1="215" y1="400" x2="275" y2="400"/>
        <line x1="525" y1="400" x2="585" y2="400"/>
        <line x1="270" y1="270" x2="312" y2="312"/>
        <line x1="488" y1="488" x2="530" y2="530"/>
        <line x1="530" y1="270" x2="488" y2="312"/>
        <line x1="312" y1="488" x2="270" y2="530"/>
      </g>
    `),

  motorway_start: () => motorwaySvg(false),
  motorway_end: () => motorwaySvg(true),

  motor_vehicles_road: () => infoSquare(carFrontSvg(400, 415, 2.35, WHITE)),

  priority_side_right: () =>
    warningTriangle(`
      <line x1="400" y1="585" x2="400" y2="360" stroke="${DARK}" stroke-width="46" stroke-linecap="round"/>
      <polygon points="400,290 342,382 458,382" fill="${DARK}"/>
      <line x1="400" y1="480" x2="508" y2="480" stroke="${DARK}" stroke-width="26" stroke-linecap="round"/>
    `),

  traffic_jam: () =>
    warningTriangle(`
      ${carFrontSvg(328, 530, 0.72, DARK)}
      ${carFrontSvg(400, 468, 0.72, DARK)}
      ${carFrontSvg(472, 408, 0.72, DARK)}
    `),

  loose_gravel: () =>
    warningTriangle(`
      ${carFrontSvg(342, 466, 0.92, DARK)}
      <circle cx="448" cy="492" r="12" fill="${DARK}"/>
      <circle cx="486" cy="462" r="11" fill="${DARK}"/>
      <circle cx="478" cy="526" r="10" fill="${DARK}"/>
      <circle cx="522" cy="496" r="11" fill="${DARK}"/>
      <circle cx="445" cy="442" r="9" fill="${DARK}"/>
    `),

  no_motor_vehicles: () =>
    prohibitionCircle(`
      ${carFrontSvg(400, 315, 1.1, DARK)}
      <g transform="translate(400,485)">
        <circle cx="-62" cy="24" r="32" fill="none" stroke="${DARK}" stroke-width="14"/>
        <circle cx="62" cy="24" r="32" fill="none" stroke="${DARK}" stroke-width="14"/>
        <path d="M -62 24 L -12 -18 L 44 -18 L 62 24 M -12 -18 L 8 -46 L 44 -46" fill="none" stroke="${DARK}" stroke-width="14" stroke-linecap="round"/>
      </g>
    `),

  living_street: () =>
    infoSquare(
      `
      <polygon points="220,255 305,180 390,255" fill="${WHITE}"/>
      <rect x="242" y="255" width="126" height="92" fill="${WHITE}"/>
      <rect x="285" y="295" width="38" height="52" fill="${BLUE}"/>
      ${carFrontSvg(505, 290, 0.92, WHITE)}
      <circle cx="290" cy="430" r="24" fill="${WHITE}"/>
      <path d="M 290 462 L 290 548 L 265 620 M 290 548 L 316 620 M 290 482 L 248 518 M 290 482 L 336 510" stroke="${WHITE}" stroke-width="22" stroke-linecap="round" fill="none"/>
      <circle cx="448" cy="472" r="20" fill="${WHITE}"/>
      <path d="M 448 498 L 448 562 L 428 620 M 448 562 L 474 620 M 448 512 L 414 542 M 448 512 L 488 538" stroke="${WHITE}" stroke-width="18" stroke-linecap="round" fill="none"/>
      <circle cx="534" cy="596" r="18" fill="${WHITE}"/>
      `,
      { rectTall: true }
    ),

  animals_crossing: () =>
    warningTriangle(`
      <path d="M 305 568 L 332 486 L 316 458 L 368 430 L 428 424 L 462 372 L 495 376 L 478 398 L 456 446 L 478 516 L 512 562 L 486 568 L 442 504 L 384 504 L 352 568 Z" fill="${DARK}"/>
      <path d="M 468 372 L 455 335 M 478 372 L 486 334" stroke="${DARK}" stroke-width="10" stroke-linecap="round"/>
    `),

  no_trucks: () => prohibitionCircle(truckSideSvg(400, 405, 1.55, DARK)),

  double_bend: () =>
    warningTriangle(`
      <path d="M 345 580 L 345 505 L 455 445 L 455 378" fill="none" stroke="${DARK}" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="455,326 410,398 500,398" fill="${DARK}"/>
    `),

  no_vehicles_both: () => prohibitionCircle(""),

  general_danger: () =>
    warningTriangle(`
      <rect x="374" y="316" width="52" height="175" rx="26" fill="${DARK}"/>
      <circle cx="400" cy="548" r="30" fill="${DARK}"/>
    `)
};

// Exact 1-to-1 mapping for all 100 sh16-signs filenames (01.png .. 100.png)
const SIGN_FILE_TO_TYPE = {
  "01.png": "stop",
  "02.png": "give_way",
  "03.png": "no_entry",
  "04.png": "no_parking",
  "05.png": "no_uturn",
  "06.png": "speed_limit_80",
  "07.png": "no_overtaking",
  "08.png": "roundabout_warn",
  "09.png": "pedestrian_warn",
  "10.png": "road_works",
  "11.png": "speed_bump",
  "12.png": "slippery_road",
  "13.png": "traffic_lights",
  "14.png": "no_horn",
  "15.png": "parking",
  "16.png": "hospital",
  "17.png": "mandatory_straight",
  "18.png": "priority_road",
  "19.png": "end_priority_road",
  "20.png": "dead_end",
  "21.png": "priority_oncoming",
  "22.png": "priority_over_oncoming",
  "23.png": "end_all_restrictions",
  "24.png": "railroad_train",
  "25.png": "crosswinds",
  "26.png": "falling_rocks",
  "27.png": "road_narrows",
  "28.png": "steep_descent",
  "29.png": "two_way_traffic",
  "30.png": "max_height",
  "31.png": "cycle_path",
  "32.png": "drawbridge",
  "33.png": "quayside",
  "34.png": "crossroads_x",
  "35.png": "no_stopping",
  "36.png": "min_speed_60",
  "37.png": "dangerous_goods",
  "38.png": "water_pollutants",
  "39.png": "axle_weight",
  "40.png": "max_length",
  "41.png": "safe_distance",
  "42.png": "snow_chains",
  "43.png": "motorway_end",
  "44.png": "motor_vehicles_road",
  "45.png": "no_overtaking_trucks",
  "46.png": "priority_side_right",
  "47.png": "traffic_jam",
  "48.png": "loose_gravel",
  "49.png": "no_motor_vehicles",
  "50.png": "living_street",
  "51.png": "stop",
  "52.png": "give_way",
  "53.png": "no_entry",
  "54.png": "speed_limit_80",
  "55.png": "no_parking",
  "56.png": "no_stopping",
  "57.png": "parking",
  "58.png": "pedestrian_warn",
  "59.png": "no_uturn",
  "60.png": "no_right_turn",
  "61.png": "no_horn",
  "62.png": "children_warn",
  "63.png": "traffic_lights",
  "64.png": "road_works",
  "65.png": "roundabout_mandatory",
  "66.png": "speed_bump",
  "67.png": "hospital",
  "68.png": "no_overtaking",
  "69.png": "slippery_road",
  "70.png": "two_way_traffic",
  "71.png": "road_narrows",
  "72.png": "falling_rocks",
  "73.png": "animals_crossing",
  "74.png": "no_trucks",
  "75.png": "priority_oncoming",
  "76.png": "priority_over_oncoming",
  "77.png": "steep_descent",
  "78.png": "dead_end",
  "79.png": "min_speed_60",
  "80.png": "max_height",
  "81.png": "max_width",
  "82.png": "double_bend",
  "83.png": "no_vehicles_both",
  "84.png": "crosswinds",
  "85.png": "priority_road",
  "86.png": "end_priority_road",
  "87.png": "end_all_restrictions",
  "88.png": "railroad_crossbuck",
  "89.png": "railroad_gate",
  "90.png": "quayside",
  "91.png": "loose_gravel",
  "92.png": "snow_chains",
  "93.png": "water_pollutants",
  "94.png": "dangerous_goods",
  "95.png": "general_danger",
  "96.png": "drawbridge",
  "97.png": "motorway_start",
  "98.png": "living_street",
  "99.png": "axle_weight",
  "100.png": "traffic_jam"
};

export async function generateTrafficSigns({ rows, rootDir, sharp }) {
  const outDir = path.join(rootDir, "assets", "sh16-signs");
  fs.mkdirSync(outDir, { recursive: true });

  let generated = 0;
  const missing = [];
  const cache = new Map();

  for (const item of rows) {
    const fileName = path.basename(item.img);
    const signType = SIGN_FILE_TO_TYPE[fileName];
    const builder = signType ? SIGN_BUILDERS[signType] : null;

    if (!builder) {
      missing.push({ id: item.id, img: item.img, answer: item.a, reason: `No SVG builder for ${fileName}` });
      continue;
    }

    const outPath = path.join(outDir, fileName);
    if (cache.has(signType)) {
      fs.writeFileSync(outPath, cache.get(signType));
      generated++;
      continue;
    }

    const svg = wrapCanvas(builder());
    const pngBuf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
    cache.set(signType, pngBuf);
    fs.writeFileSync(outPath, pngBuf);
    generated++;
  }

  return { category: "sh16-signs", total: rows.length, generated, missing };
}
