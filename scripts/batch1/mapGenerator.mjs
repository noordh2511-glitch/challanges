import fs from "node:fs";
import path from "node:path";

// Exact Arabic country answer -> ISO 3166-1 numeric code (matching world-atlas/countries-50m.json)
const ARABIC_COUNTRY_TO_ISO = {
  "إيطاليا": "380",
  "تشيلي": "152",
  "فرنسا": "250",
  "مصر": "818",
  "الهند": "356",
  "اليابان": "392",
  "أستراليا": "036",
  "مدغشقر": "450",
  "سريلانكا": "144",
  "كوبا": "192",
  "قطر": "634",
  "البرازيل": "076",
  "تركيا": "792",
  "الصين": "156",
  "روسيا": "643",
  "السعودية": "682",
  "المملكة العربية السعودية": "682",
  "كندا": "124",
  "المكسيك": "484",
  "الأرجنتين": "032",
  "النرويج": "578",
  "اليونان": "300",
  "أيسلندا": "352",
  "آيسلندا": "352",
  "المملكة المتحدة": "826",
  "المملكة المتحدة (بريطانيا)": "826",
  "إسبانيا": "724",
  "الصومال": "706",
  "جنوب أفريقيا": "710",
  "جنوب إفريقيا": "710",
  "الجزائر": "012",
  "تايلاند": "764",
  "فيتنام": "704",
  "كوريا الجنوبية": "410",
  "نيوزيلندا": "554",
  "بنما": "591",
  "الأردن": "400",
  "كرواتيا": "191",
  "زامبيا": "894",
  "ناميبيا": "516",
  "غامبيا": "270",
  "أذربيجان": "031",
  "بابوا غينيا الجديدة": "598",
  "ملاوي": "454",
  "أفغانستان": "004",
  "طاجيكستان": "762",
  "أوزبكستان": "860",
  "بنغلاديش": "050",
  "جمهورية الكونغو الديمقراطية": "180",
  "سلطنة عُمان": "512",
  "سلطنة عمان": "512",
  "عمان": "512",
  "عُمان": "512",
  "فنلندا": "246",
  "النمسا": "040",
  "بروناي": "096",
  "موزمبيق": "508",
  "المغرب": "504",
  "العراق": "368",
  "ألمانيا": "276",
  "قبرص": "196",
  "سوريا": "760",
  "نيبال": "524",
  "كازاخستان": "398",
  "إندونيسيا": "360",
  "منغوليا": "496",
  "باراغواي": "600",
  "توغو": "768",
  "مولدوفا": "498"
};

// Filter distant overseas territories so iconic mainland silhouettes fill the 800x800 frame cleanly
const MAINLAND_FILTERS = {
  "250": (lon, lat) => lon > -6 && lon < 11 && lat > 41 && lat < 52, // France (Hexagon + Corsica)
  "578": (lon, lat) => lat < 72 && lon > 3, // Mainland Norway (exclude Svalbard)
  "724": (lon, lat) => lon > -10 && lat > 35.5, // Iberian Spain + Balearics (exclude Canaries)
  "152": (lon, lat) => lon > -77, // Continental Chile (exclude Easter Island)
  "036": (lon, lat) => lon > 110 && lon < 156 && lat < -9 && lat > -45, // Australia + Tasmania
  "554": (lon, lat) => lon > 165 && lon < 179.5 && lat > -48 && lat < -33, // New Zealand main islands
  "392": (lon, lat) => lon > 127 && lat > 29, // Japan main archipelago
  "710": (lon, lat) => lat > -36 && lon > 15 && lon < 34 // Mainland South Africa (exclude Prince Edward Islands)
};

function filterFeaturePolygons(feature, isoCode) {
  const fn = MAINLAND_FILTERS[isoCode];
  if (!fn || !feature?.geometry) return feature;
  const geom = feature.geometry;
  if (geom.type !== "MultiPolygon") return feature;

  const kept = geom.coordinates.filter((poly) => {
    const ring = poly[0];
    if (!Array.isArray(ring) || ring.length === 0) return false;
    let sumLon = 0;
    let sumLat = 0;
    for (const pt of ring) {
      sumLon += pt[0];
      sumLat += pt[1];
    }
    const avgLon = sumLon / ring.length;
    const avgLat = sumLat / ring.length;
    return fn(avgLon, avgLat);
  });

  if (kept.length === 0) return feature;
  return {
    ...feature,
    geometry: {
      type: "MultiPolygon",
      coordinates: kept
    }
  };
}

function buildProjection(isoCode, feature, d3Geo) {
  const pad = 84;
  const size = 800;

  if (isoCode === "643") {
    // Russia crosses 180 deg antimeridian -> rotate longitude to 100E
    return d3Geo
      .geoEquirectangular()
      .rotate([-100, 0])
      .fitExtent(
        [
          [pad, pad],
          [size - pad, size - pad]
        ],
        feature
      );
  }

  if (isoCode === "554") {
    // New Zealand near 180 deg
    return d3Geo
      .geoMercator()
      .rotate([-173, 0])
      .fitExtent(
        [
          [pad, pad],
          [size - pad, size - pad]
        ],
        feature
      );
  }

  // Use Equal-Area projection centered on the country centroid for zero high-latitude distortion
  const centroid = d3Geo.geoCentroid(feature);
  return d3Geo
    .geoAzimuthalEqualArea()
    .rotate([-centroid[0], -centroid[1]])
    .fitExtent(
      [
        [pad, pad],
        [size - pad, size - pad]
      ],
      feature
    );
}

function buildMapSvg(pathD) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <radialGradient id="bgGrad" cx="50%" cy="46%" r="68%">
      <stop offset="0%" stop-color="#132347"/>
      <stop offset="58%" stop-color="#0b142c"/>
      <stop offset="100%" stop-color="#060b18"/>
    </radialGradient>
    <linearGradient id="landGrad" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#38e8ff"/>
      <stop offset="50%" stop-color="#06b6d4"/>
      <stop offset="100%" stop-color="#0369a1"/>
    </linearGradient>
    <filter id="landGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="0" stdDeviation="14" flood-color="#22d3ee" flood-opacity="0.45"/>
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#020617" flood-opacity="0.65"/>
    </filter>
    <pattern id="subtleGrid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#38bdf8" stroke-opacity="0.06" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="800" height="800" fill="url(#bgGrad)"/>
  <rect width="800" height="800" fill="url(#subtleGrid)"/>
  <circle cx="400" cy="400" r="355" fill="none" stroke="#38bdf8" stroke-opacity="0.10" stroke-width="1.5" stroke-dasharray="6 10"/>
  <circle cx="400" cy="400" r="265" fill="none" stroke="#38bdf8" stroke-opacity="0.07" stroke-width="1"/>

  <g filter="url(#landGlow)">
    <path d="${pathD}" fill="url(#landGrad)" stroke="#a5f3fc" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
  </g>
</svg>`;
}

export async function generateMapShapes({ rows, rootDir, sharp, d3Geo, topojson, world50m }) {
  const countries = topojson.feature(world50m, world50m.objects.countries).features;
  const featureByIso = new Map();
  for (const f of countries) {
    const idStr = String(f.id).padStart(3, "0");
    featureByIso.set(idStr, f);
  }

  const outDir = path.join(rootDir, "assets", "sh16-map-shape");
  fs.mkdirSync(outDir, { recursive: true });

  let generated = 0;
  const missing = [];
  const renderedCache = new Map();

  for (const item of rows) {
    const cleanAns = item.a.trim();
    const isoCode =
      ARABIC_COUNTRY_TO_ISO[cleanAns] ||
      ARABIC_COUNTRY_TO_ISO[cleanAns.split("(")[0].trim()];

    if (!isoCode || !featureByIso.has(isoCode)) {
      missing.push({ id: item.id, img: item.img, answer: cleanAns, reason: `Missing ISO/GeoJSON (${isoCode || "unmapped"})` });
      continue;
    }

    const fileName = path.basename(item.img);
    const outPath = path.join(outDir, fileName);

    if (renderedCache.has(isoCode)) {
      fs.writeFileSync(outPath, renderedCache.get(isoCode));
      generated++;
      continue;
    }

    const rawFeature = featureByIso.get(isoCode);
    const cleanFeature = filterFeaturePolygons(rawFeature, isoCode);
    const projection = buildProjection(isoCode, cleanFeature, d3Geo);
    const geoPath = d3Geo.geoPath(projection);
    const d = geoPath(cleanFeature);

    if (!d || d.length < 10) {
      missing.push({ id: item.id, img: item.img, answer: cleanAns, reason: "Empty SVG path" });
      continue;
    }

    const svg = buildMapSvg(d);
    const pngBuf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
    renderedCache.set(isoCode, pngBuf);
    fs.writeFileSync(outPath, pngBuf);
    generated++;
  }

  return { category: "sh16-map-shape", total: rows.length, generated, missing };
}
