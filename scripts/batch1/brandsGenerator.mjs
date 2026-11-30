import fs from "node:fs";
import path from "node:path";

// Map English/Arabic keywords to canonical brand key
const BRAND_PATTERNS = [
  { key: "googlechrome", re: /google\s*chrome|جوجل\s*كروم/i },
  { key: "apple", re: /\bapple\b|آبل|أبل/i },
  { key: "mcdonalds", re: /mcdonald|ماكدونالدز/i },
  { key: "nike", re: /\bnike\b|نايكي/i },
  { key: "cocacola", re: /coca[\s-]*cola|كوكاكولا/i },
  { key: "google", re: /\bgoogle\b|جوجل/i },
  { key: "amazon", re: /\bamazon\b|أمازون/i },
  { key: "starbucks", re: /starbucks|ستاربكس/i },
  { key: "microsoft", re: /microsoft|مايكروسوفت/i },
  { key: "pepsi", re: /\bpepsi\b|بيبسي/i },
  { key: "adidas", re: /\badidas\b|أديداس/i },
  { key: "youtube", re: /youtube|يوتيوب/i },
  { key: "netflix", re: /netflix|نتفليكس/i },
  { key: "instagram", re: /instagram|إنستغرام|انستغرام/i },
  { key: "samsung", re: /samsung|سامسونغ|سامسونج/i },
  { key: "facebook", re: /facebook|فيسبوك/i },
  { key: "whatsapp", re: /whatsapp|واتساب/i },
  { key: "ikea", re: /\bikea\b|إيكيا/i },
  { key: "kfc", re: /\bkfc\b|كنتاكي/i },
  { key: "burgerking", re: /burger\s*king|برغر\s*كينغ/i },
  { key: "spotify", re: /spotify|سبوتيفاي/i },
  { key: "tiktok", re: /tiktok|تيك\s*توك/i },
  { key: "snapchat", re: /snapchat|سناب\s*شات/i },
  { key: "puma", re: /\bpuma\b|بوما/i },
  { key: "redbull", re: /red\s*bull|ريد\s*بُل|ريد\s*بول/i },
  { key: "mastercard", re: /mastercard|ماستركارد/i },
  { key: "visa", re: /\bvisa\b|فيزا/i },
  { key: "paypal", re: /paypal|باي\s*بال/i },
  { key: "sony", re: /\bsony\b|سوني/i },
  { key: "playstation", re: /playstation|بلايستيشن/i },
  { key: "nintendo", re: /nintendo|نينتندو/i },
  { key: "shell", re: /\bshell\b|شيل/i },
  { key: "lego", re: /\blego\b|ليغو/i },
  { key: "pringles", re: /pringles|برينجلز/i },
  { key: "lacoste", re: /lacoste|لاكوست/i },
  { key: "airbnb", re: /airbnb|إير\s*بي\s*إن\s*بي/i },
  { key: "linkedin", re: /linkedin|لينكدإن/i },
  { key: "adobe", re: /\badobe\b|أدوبي/i },
  { key: "nvidia", re: /nvidia|إنفيديا/i },
  { key: "fedex", re: /fedex|فيديكس/i },
  { key: "dhl", re: /\bdhl\b|دي\s*إتش\s*إل/i },
  { key: "emirates", re: /emirates|طيران\s*الإمارات/i },
  { key: "qatarairways", re: /qatar\s*airways|الخطوط\s*الجوية\s*القطرية/i },
  { key: "royaljordanian", re: /royal\s*jordanian|الملكية\s*الأردنية/i },
  { key: "aramco", re: /aramco|أرامكو/i },
  { key: "zain", re: /\bzain\b|زين/i },
  { key: "baskinrobbins", re: /baskin[\s-]*robbins|باسكن\s*روبنز/i },
  { key: "careem", re: /\bcareem\b|تطبيق\s+النقل.*كريم|شعار\s*«?كريم/i },
  { key: "talabat", re: /\btalabat\b|طلبات/i },
  { key: "rolex", re: /\brolex\b|رولكس/i },
  { key: "chanel", re: /\bchanel\b|شانيل/i },
  { key: "louisvuitton", re: /louis\s*vuitton|لويس\s*فويتون/i },
  { key: "gucci", re: /\bgucci\b|غوتشي/i },
  { key: "versace", re: /\bversace\b|فيرساتشي/i },
  { key: "toblerone", re: /\btoblerone\b|توبليرون/i },
  { key: "beats", re: /\bbeats\b|بيتس/i },
  { key: "wwf", re: /\bwwf\b|الصندوق\s*العالمي\s*للطبيعة/i },
  { key: "audi", re: /\baudi\b|أودي/i },
  { key: "olympics", re: /olympic|أولمبي/i },
  { key: "bmw", re: /\bbmw\b|بي\s*إم\s*دبليو/i },
  { key: "mercedes", re: /mercedes|مرسيدس/i },
  { key: "ferrari", re: /ferrari|فيراري/i },
  { key: "tesla", re: /\btesla\b|تسلا/i },
  { key: "telegram", re: /telegram|تيليغرام/i },
  { key: "volkswagen", re: /volkswagen|فولكس\s*فاجن/i },
  { key: "toyota", re: /toyota|تويوتا/i },
  { key: "lamborghini", re: /lamborghini|لامبورغيني/i },
  { key: "hyundai", re: /hyundai|هيونداي/i },
  { key: "mitsubishi", re: /mitsubishi|ميتسوبيشي/i },
  { key: "subaru", re: /subaru|سوبارو/i }
];

// Complex/regional brands NOT in simple-icons -> strictly left empty for manual upload (ZERO guessing!)
const MANUAL_REQUIRED_BRANDS = new Set([
  "pringles",
  "lacoste",
  "royaljordanian",
  "aramco",
  "zain",
  "careem",
  "talabat",
  "rolex",
  "louisvuitton",
  "gucci",
  "versace",
  "toblerone",
  "wwf"
]);

function detectBrandKey(catId, item) {
  const haystack = catId === "sh16-mem-logo" ? `${item.q} ${item.exp}` : `${item.a} ${item.q}`;
  for (const { key, re } of BRAND_PATTERNS) {
    if (re.test(haystack)) return key;
  }
  return "";
}

function wrapLogoSvg(bgFill, innerSvg) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="${bgFill}"/>
  ${innerSvg}
</svg>`;
}

function simpleIconCard(icon, { bg = "#ffffff", fg = null, scale = 19, dx = 0, dy = 0, stroke = null, strokeWidth = 0 } = {}) {
  const fillColor = fg || `#${icon.hex}`;
  const size = 24 * scale;
  const tx = (800 - size) / 2 + dx;
  const ty = (800 - size) / 2 + dy;
  const strokeAttr = stroke ? ` stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"` : "";
  return wrapLogoSvg(
    bg,
    `<g transform="translate(${tx.toFixed(1)},${ty.toFixed(1)}) scale(${scale})">
      <path d="${icon.path}" fill="${fillColor}"${strokeAttr}/>
    </g>`
  );
}

// High-precision multi-color & official geometric SVGs (matching exact official colors & memory/zoom details)
function buildCustomOfficialSvg(brandKey, iconsBySlug, item) {
  switch (brandKey) {
    case "microsoft":
      return wrapLogoSvg(
        "#f8fafc",
        `
        <rect x="170" y="170" width="215" height="215" fill="#F25022"/>
        <rect x="415" y="170" width="215" height="215" fill="#7FBA00"/>
        <rect x="170" y="415" width="215" height="215" fill="#00A4EF"/>
        <rect x="415" y="415" width="215" height="215" fill="#FFB900"/>
        `
      );

    case "olympics":
      return wrapLogoSvg(
        "#ffffff",
        `
        <g fill="none" stroke-width="24">
          <circle cx="215" cy="355" r="90" stroke="#0081C8"/>
          <circle cx="400" cy="355" r="90" stroke="#000000"/>
          <circle cx="585" cy="355" r="90" stroke="#EE334E"/>
          <circle cx="308" cy="445" r="90" stroke="#FCB131"/>
          <circle cx="492" cy="445" r="90" stroke="#00A651"/>
        </g>
        `
      );

    case "mastercard":
      return wrapLogoSvg(
        "#0f172a",
        `
        <circle cx="305" cy="400" r="195" fill="#EB001B"/>
        <circle cx="495" cy="400" r="195" fill="#F79E1B"/>
        <path d="M 400 229 A 195 195 0 0 1 400 571 A 195 195 0 0 1 400 229 Z" fill="#FF5F00"/>
        `
      );

    case "google": {
      // If question asks about the green letter L in wordmark (sh16-mem-logo #25), render official wordmark!
      const asksWordmark = /حرف\s*L|كلمة\s*«?Google/i.test(`${item.q} ${item.a}`);
      if (asksWordmark) {
        return wrapLogoSvg(
          "#ffffff",
          `
          <text x="400" y="458" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="182" font-weight="700" letter-spacing="-4">
            <tspan fill="#4285F4">G</tspan><tspan fill="#EA4335">o</tspan><tspan fill="#FBBC05">o</tspan><tspan fill="#4285F4">g</tspan><tspan fill="#34A853">l</tspan><tspan fill="#EA4335">e</tspan>
          </text>
          `
        );
      }
      // Classic 4-color Google G emblem
      return wrapLogoSvg(
        "#ffffff",
        `
        <g transform="translate(160,160) scale(10)">
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
        </g>
        `
      );
    }

    case "googlechrome":
      return wrapLogoSvg(
        "#ffffff",
        `
        <defs>
          <clipPath id="chClip"><circle cx="400" cy="400" r="250"/></clipPath>
        </defs>
        <g clip-path="url(#chClip)">
          <path d="M 150 150 L 650 150 L 650 285 L 400 285 L 298 460 L 150 280 Z" fill="#EA4335"/>
          <path d="M 400 285 L 650 285 L 650 650 L 340 650 L 498 458 Z" fill="#FBBC05"/>
          <path d="M 150 255 L 302 458 L 352 650 L 150 650 Z" fill="#34A853"/>
        </g>
        <circle cx="400" cy="400" r="115" fill="#ffffff"/>
        <circle cx="400" cy="400" r="92" fill="#4285F4"/>
        `
      );

    case "pepsi":
      return wrapLogoSvg(
        "#ffffff",
        `
        <defs>
          <clipPath id="pepsiClip"><circle cx="400" cy="400" r="245"/></clipPath>
        </defs>
        <circle cx="400" cy="400" r="255" fill="#ffffff" stroke="#cbd5e1" stroke-width="6"/>
        <g clip-path="url(#pepsiClip)">
          <rect x="140" y="140" width="520" height="520" fill="#ffffff"/>
          <path d="M 140 140 L 660 140 L 660 355 C 540 430 330 270 140 415 Z" fill="#E32934"/>
          <path d="M 140 485 C 330 565 550 470 660 390 L 660 660 L 140 660 Z" fill="#004B93"/>
        </g>
        `
      );

    case "bmw":
      return wrapLogoSvg(
        "#0f172a",
        `
        <circle cx="400" cy="400" r="275" fill="#e2e8f0"/>
        <circle cx="400" cy="400" r="262" fill="#111827"/>
        <circle cx="400" cy="400" r="168" fill="#ffffff" stroke="#e2e8f0" stroke-width="10"/>
        <path d="M 400 400 L 400 234 A 166 166 0 0 0 234 400 Z" fill="#0066B1"/>
        <path d="M 400 400 L 566 400 A 166 166 0 0 1 400 566 Z" fill="#0066B1"/>
        <line x1="234" y1="400" x2="566" y2="400" stroke="#111827" stroke-width="6"/>
        <line x1="400" y1="234" x2="400" y2="566" stroke="#111827" stroke-width="6"/>
        <text x="400" y="206" text-anchor="middle" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="62" font-weight="900">M</text>
        <text x="235" y="290" text-anchor="middle" transform="rotate(-48 235 290)" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="60" font-weight="900">B</text>
        <text x="565" y="290" text-anchor="middle" transform="rotate(48 565 290)" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="60" font-weight="900">W</text>
        `
      );

    case "mercedes":
      return wrapLogoSvg(
        "#0b1224",
        `
        <circle cx="400" cy="400" r="255" fill="none" stroke="#e2e8f0" stroke-width="24"/>
        <polygon points="400,152 436,374 615,522 400,432 185,522 364,374" fill="#f1f5f9"/>
        <polygon points="400,152 436,374 400,400" fill="#cbd5e1"/>
        <polygon points="615,522 400,432 400,400" fill="#94a3b8"/>
        <polygon points="185,522 364,374 400,400" fill="#cbd5e1"/>
        `
      );

    case "amazon":
      return wrapLogoSvg(
        "#ffffff",
        `
        <text x="400" y="420" text-anchor="middle" fill="#111827" font-family="Arial Black, Helvetica, sans-serif" font-size="162" font-weight="900" letter-spacing="-4">amazon</text>
        <path d="M 150 456 Q 365 568 575 462" fill="none" stroke="#FF9900" stroke-width="26" stroke-linecap="round"/>
        <path d="M 526 446 L 592 452 L 566 516" fill="none" stroke="#FF9900" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
        `
      );

    case "fedex":
      return wrapLogoSvg(
        "#ffffff",
        `
        <text x="400" y="468" text-anchor="middle" font-family="Arial Black, Helvetica, sans-serif" font-size="210" font-weight="900" letter-spacing="-10">
          <tspan fill="#4D148C">Fed</tspan><tspan fill="#FF6600">Ex</tspan>
        </text>
        `
      );

    case "baskinrobbins":
      return wrapLogoSvg(
        "#ffffff",
        `
        <text x="400" y="485" text-anchor="middle" font-family="Arial Rounded MT Bold, Arial Black, sans-serif" font-size="340" font-weight="900" letter-spacing="-14">
          <tspan fill="#0066B3">B</tspan><tspan fill="#0066B3">R</tspan>
        </text>
        <text x="405" y="485" text-anchor="middle" fill="#EC008C" font-family="Arial Black, sans-serif" font-size="235" font-weight="900">31</text>
        `
      );

    case "nintendo":
      return wrapLogoSvg(
        "#ffffff",
        `
        <rect x="85" y="295" width="630" height="210" rx="105" fill="#E60012"/>
        <rect x="103" y="313" width="594" height="174" rx="87" fill="#E60012" stroke="#ffffff" stroke-width="14"/>
        <text x="400" y="435" text-anchor="middle" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="108" font-weight="900" letter-spacing="2">Nintendo</text>
        `
      );

    case "lego":
      return wrapLogoSvg(
        "#E3000B",
        `
        <text x="400" y="462" text-anchor="middle" fill="#ffffff" stroke="#FFED00" stroke-width="26" paint-order="stroke" font-family="Arial Black, Impact, sans-serif" font-size="210" font-weight="900" font-style="italic">LEGO</text>
        <text x="400" y="462" text-anchor="middle" fill="#ffffff" stroke="#000000" stroke-width="10" paint-order="stroke" font-family="Arial Black, Impact, sans-serif" font-size="210" font-weight="900" font-style="italic">LEGO</text>
        `
      );

    case "linkedin":
      return wrapLogoSvg(
        "#ffffff",
        `
        <rect x="145" y="145" width="510" height="510" rx="76" fill="#0A66C2"/>
        <text x="400" y="535" text-anchor="middle" fill="#ffffff" font-family="Arial Black, Helvetica, sans-serif" font-size="350" font-weight="900">in</text>
        `
      );

    case "adobe":
      return wrapLogoSvg(
        "#FF0000",
        `
        <polygon points="462,175 630,175 630,625" fill="#ffffff"/>
        <polygon points="338,175 170,175 170,625" fill="#ffffff"/>
        <polygon points="400,342 512,625 436,625 404,536 322,536" fill="#ffffff"/>
        `
      );

    case "chanel":
      return wrapLogoSvg(
        "#ffffff",
        `
        <g fill="none" stroke="#111827" stroke-width="52" stroke-linecap="butt">
          <path d="M 442 266 A 162 162 0 1 0 442 534"/>
          <path d="M 358 266 A 162 162 0 1 1 358 534"/>
        </g>
        `
      );

    case "instagram": {
      const icon = iconsBySlug.get("instagram");
      if (!icon) return null;
      return wrapLogoSvg(
        "#ffffff",
        `
        <defs>
          <radialGradient id="igGrad" cx="30%" cy="107%" r="150%">
            <stop offset="0%" stop-color="#fdf497"/>
            <stop offset="5%" stop-color="#fdf497"/>
            <stop offset="45%" stop-color="#fd5949"/>
            <stop offset="60%" stop-color="#d6249f"/>
            <stop offset="90%" stop-color="#285AEB"/>
          </radialGradient>
        </defs>
        <rect x="130" y="130" width="540" height="540" rx="135" fill="url(#igGrad)"/>
        <g transform="translate(208,208) scale(16)">
          <path d="${icon.path}" fill="#ffffff"/>
        </g>
        `
      );
    }

    case "tiktok": {
      const icon = iconsBySlug.get("tiktok");
      if (!icon) return null;
      return wrapLogoSvg(
        "#010101",
        `
        <g transform="translate(184,184) scale(18)">
          <path d="${icon.path}" fill="#25F4EE" transform="translate(-1.1,-0.9)"/>
          <path d="${icon.path}" fill="#FE2C55" transform="translate(1.1,0.9)"/>
          <path d="${icon.path}" fill="#FFFFFF"/>
        </g>
        `
      );
    }

    case "mcdonalds": {
      const icon = iconsBySlug.get("mcdonalds");
      return icon ? simpleIconCard(icon, { bg: "#DA291C", fg: "#FFC72C", scale: 19 }) : null;
    }

    case "snapchat": {
      const icon = iconsBySlug.get("snapchat");
      return icon ? simpleIconCard(icon, { bg: "#FFFC00", fg: "#FFFFFF", stroke: "#000000", strokeWidth: 0.9, scale: 19 }) : null;
    }

    case "whatsapp": {
      const icon = iconsBySlug.get("whatsapp");
      return icon ? simpleIconCard(icon, { bg: "#25D366", fg: "#FFFFFF", scale: 19 }) : null;
    }

    case "spotify": {
      const icon = iconsBySlug.get("spotify");
      return icon ? simpleIconCard(icon, { bg: "#121212", fg: "#1ED760", scale: 19 }) : null;
    }

    case "youtube": {
      const icon = iconsBySlug.get("youtube");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#FF0000", scale: 20 }) : null;
    }

    case "netflix": {
      const icon = iconsBySlug.get("netflix");
      return icon ? simpleIconCard(icon, { bg: "#0b0b0b", fg: "#E50914", scale: 19 }) : null;
    }

    case "facebook": {
      const icon = iconsBySlug.get("facebook");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#0866FF", scale: 19 }) : null;
    }

    case "dhl": {
      const icon = iconsBySlug.get("dhl");
      return icon ? simpleIconCard(icon, { bg: "#FFCC00", fg: "#D40511", scale: 22 }) : null;
    }

    case "ikea": {
      const icon = iconsBySlug.get("ikea");
      return icon ? simpleIconCard(icon, { bg: "#0058A3", fg: "#FFDA1A", scale: 22 }) : null;
    }

    case "shell": {
      const icon = iconsBySlug.get("shell");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#FBCE07", stroke: "#DD1D21", strokeWidth: 1.1, scale: 19 }) : null;
    }

    case "beats": {
      const icon = iconsBySlug.get("beats");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#E01F3D", scale: 19 }) : null;
    }

    case "starbucks": {
      const icon = iconsBySlug.get("starbucks");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#00704A", scale: 20 }) : null;
    }

    case "ferrari": {
      const icon = iconsBySlug.get("ferrari");
      return icon ? simpleIconCard(icon, { bg: "#FFF200", fg: "#111827", scale: 19 }) : null;
    }

    case "lamborghini": {
      const icon = iconsBySlug.get("lamborghini");
      return icon ? simpleIconCard(icon, { bg: "#111827", fg: "#D4AF37", scale: 19 }) : null;
    }

    case "telegram": {
      const icon = iconsBySlug.get("telegram");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#26A5E4", scale: 19 }) : null;
    }

    case "playstation": {
      const icon = iconsBySlug.get("playstation");
      if (!icon) return null;
      // For sh16-mem-logo #46 which asks about classic red P, render in #DF0024 red; otherwise classic PlayStation blue
      const asksRedP = /أحمر|لون\s*حرف\s*P/i.test(`${item.q} ${item.a}`);
      return simpleIconCard(icon, { bg: "#ffffff", fg: asksRedP ? "#DF0024" : "#003791", scale: 20 });
    }

    case "tesla": {
      // sh16-mem-logo #29 asks about the 3 horizontal bars in the letter E of TESLA wordmark!
      const asksLetterE = /حرف\s*E|3\s*خطوط/i.test(`${item.q} ${item.a}`);
      if (asksLetterE) {
        return wrapLogoSvg(
          "#0b0f19",
          `
          <g fill="#E31937">
            <!-- T -->
            <rect x="115" y="345" width="108" height="20" rx="4"/>
            <rect x="159" y="365" width="20" height="88" rx="4"/>
            <!-- E (3 separated horizontal bars) -->
            <rect x="255" y="345" width="96" height="20" rx="4"/>
            <rect x="255" y="390" width="84" height="20" rx="4"/>
            <rect x="255" y="435" width="96" height="20" rx="4"/>
            <!-- S -->
            <path d="M 385 355 Q 385 345 405 345 L 470 345 L 470 365 L 405 365 L 405 390 L 455 390 Q 475 390 475 410 L 475 435 Q 475 455 455 455 L 385 455 L 385 435 L 455 435 L 455 410 L 405 410 Q 385 410 385 390 Z"/>
            <!-- L -->
            <rect x="505" y="345" width="20" height="110" rx="4"/>
            <rect x="505" y="435" width="85" height="20" rx="4"/>
            <!-- A -->
            <path d="M 615 455 L 652 345 L 674 345 L 710 455 L 688 455 L 663 375 L 638 455 Z"/>
          </g>
          `
        );
      }
      const icon = iconsBySlug.get("tesla");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#CC0000", scale: 19 }) : null;
    }

    case "sony": {
      const icon = iconsBySlug.get("sony");
      return icon ? simpleIconCard(icon, { bg: "#111827", fg: "#FFFFFF", scale: 22 }) : null;
    }

    case "redbull": {
      const icon = iconsBySlug.get("redbull");
      return icon ? simpleIconCard(icon, { bg: "#ffffff", fg: "#DB0A40", scale: 21 }) : null;
    }

    case "subaru": {
      const icon = iconsBySlug.get("subaru");
      return icon ? simpleIconCard(icon, { bg: "#013C74", fg: "#FFFFFF", scale: 20 }) : null;
    }

    case "volkswagen": {
      const icon = iconsBySlug.get("volkswagen");
      return icon ? simpleIconCard(icon, { bg: "#001E50", fg: "#FFFFFF", scale: 19 }) : null;
    }

    default:
      return null;
  }
}

export async function generateBrandCategory({ catId, rows, rootDir, sharp, simpleIcons }) {
  const iconsBySlug = new Map();
  for (const val of Object.values(simpleIcons)) {
    if (val && val.slug) {
      iconsBySlug.set(val.slug.toLowerCase(), val);
    }
  }

  const outDir = path.join(rootDir, "assets", catId);
  fs.mkdirSync(outDir, { recursive: true });

  let generated = 0;
  const missing = [];

  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    const fileName = path.basename(item.img);
    const outPath = path.join(outDir, fileName);
    const brandKey = detectBrandKey(catId, item);

    if (!brandKey || MANUAL_REQUIRED_BRANDS.has(brandKey)) {
      // Strictly leave empty if no 100% authentic SVG exists — never place a random fallback!
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      missing.push({
        num: i + 1,
        id: item.id,
        file: fileName,
        brand: brandKey || item.a,
        answer: item.a,
        question: item.q.slice(0, 70)
      });
      continue;
    }

    let svg = buildCustomOfficialSvg(brandKey, iconsBySlug, item);
    if (!svg) {
      const icon = iconsBySlug.get(brandKey);
      if (icon) {
        const hexUpper = String(icon.hex || "111827").toUpperCase();
        const isVeryLight = hexUpper === "FFFFFF" || hexUpper === "FFFC00" || hexUpper === "FFD500";
        svg = simpleIconCard(icon, {
          bg: isVeryLight ? "#111827" : "#ffffff",
          fg: `#${hexUpper}`,
          scale: 19
        });
      }
    }

    if (!svg) {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      missing.push({
        num: i + 1,
        id: item.id,
        file: fileName,
        brand: brandKey,
        answer: item.a,
        question: item.q.slice(0, 70)
      });
      continue;
    }

    const pngBuf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(outPath, pngBuf);
    generated++;
  }

  return { category: catId, total: rows.length, generated, missing };
}
