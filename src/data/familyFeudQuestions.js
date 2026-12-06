/**
 * بنك أسئلة طور «تحدي الجمهور» (Family Feud — منصة تعليلة)
 * - 14 حزمة موضوعية موحّدة (كل حزمة في ملف مستقل داخل src/data/crowd-packs/) + خيار «شامل / عشوائي»:
 *   • الحزم الأربع الأساسية الموسّعة (4 × 30 = 120 سؤالاً):
 *     daily_life, food_kitchen, habits_awkward, family_challenge
 *   • الحزم العشر الجديدة (10 × 30 = 300 سؤال):
 *     crowd-work-uni, crowd-tech-social, crowd-cars-driving, crowd-travel-airport, crowd-shopping-money,
 *     crowd-weddings-events, crowd-nostalgia-childhood, crowd-hangouts-cafes, crowd-sports, crowd-entertainment
 * - إجمالي 420 سؤالاً فريداً جاهزاً (14 حزمة × 30 سؤالاً، 6–8 إجابات، مجموع كل سؤال = 100 نقطة، مرادفات ذكية)
 * - 10 أسئلة جاهزة للجولة السريعة النهائية (Fast Money)
 * - دعم جلب الأسئلة الإضافية من Google Sheets (FeudQuestions) ومن Firebase (/feudBank/questions)
 */
(function () {
  "use strict";

  const PLAYED_STORAGE_KEY = "sj_feud_played_v1";
  const FAST_MONEY_PLAYED_KEY = "sj_feud_fm_played_v1";
  const FAST_MONEY_PACK_ID = "ff_fast_money";
  const SHEETS_CACHE_KEY = "sj_feud_sheets_cache_v1";
  const FIREBASE_BANK_CACHE_KEY = "sj_feud_fb_bank_cache_v1";

  const CROWD_PACK_SCRIPTS = [
    "src/data/crowd-packs/daily_life.js",
    "src/data/crowd-packs/food_kitchen.js",
    "src/data/crowd-packs/habits_awkward.js",
    "src/data/crowd-packs/family_challenge.js",
    "src/data/crowd-packs/crowd-work-uni.js",
    "src/data/crowd-packs/crowd-tech-social.js",
    "src/data/crowd-packs/crowd-cars-driving.js",
    "src/data/crowd-packs/crowd-travel-airport.js",
    "src/data/crowd-packs/crowd-shopping-money.js",
    "src/data/crowd-packs/crowd-weddings-events.js",
    "src/data/crowd-packs/crowd-nostalgia-childhood.js",
    "src/data/crowd-packs/crowd-hangouts-cafes.js",
    "src/data/crowd-packs/crowd-sports.js",
    "src/data/crowd-packs/crowd-entertainment.js"
  ];

  const EXTERNAL_CROWD_PACKS = [];

  const BASE_FEUD_PACKS = [
    Object.freeze({
      id: "all",
      label: "شامل / عشوائي",
      shortLabel: "شامل",
      icon: "🎲",
      color: "#F59E0B",
      coverPhoto: "src/assets/brand/default-card-cover.webp",
      description: "مزيج متنوع من جميع الحزم الموضوعية (420 سؤالاً)"
    })
  ];

  const _seenPackIds = new Set(BASE_FEUD_PACKS.map((p) => p.id));
  const FEUD_PACKS = [...BASE_FEUD_PACKS];
  const VALID_PACK_IDS = new Set();

  function syncExternalCrowdPacks() {
    const incoming = Array.isArray(window.SEEN_JEEM_CROWD_PACKS)
      ? window.SEEN_JEEM_CROWD_PACKS.filter((entry) => entry && entry.pack && entry.pack.id && Array.isArray(entry.questions))
      : [];
    incoming.forEach((entry) => {
      const pid = entry.pack.id;
      if (_seenPackIds.has(pid)) return;
      _seenPackIds.add(pid);
      EXTERNAL_CROWD_PACKS.push(entry);
      FEUD_PACKS.push(Object.freeze({ ...entry.pack }));
      if (pid !== "all") VALID_PACK_IDS.add(pid);
    });
  }
  syncExternalCrowdPacks();

  let _crowdPacksLoadPromise = null;
  let _crowdPacksLoaded = EXTERNAL_CROWD_PACKS.length >= CROWD_PACK_SCRIPTS.length;

  function loadScriptOnce(src) {
    return new Promise((resolve) => {
      if (typeof document === "undefined") {
        resolve(false);
        return;
      }
      if (document.querySelector(`script[data-lazy-crowd="${src}"]`)) {
        resolve(true);
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.dataset.lazyCrowd = src;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }

  function ensureCrowdPacksLoaded() {
    syncExternalCrowdPacks();
    if (_crowdPacksLoaded || EXTERNAL_CROWD_PACKS.length >= CROWD_PACK_SCRIPTS.length) {
      _crowdPacksLoaded = true;
      return Promise.resolve(true);
    }
    if (_crowdPacksLoadPromise) return _crowdPacksLoadPromise;
    _crowdPacksLoadPromise = Promise.allSettled(
      CROWD_PACK_SCRIPTS.map((src) => loadScriptOnce(src))
    ).then(() => {
      syncExternalCrowdPacks();
      _crowdPacksLoaded = true;
      return true;
    });
    return _crowdPacksLoadPromise;
  }

  function areCrowdPacksLoaded() {
    syncExternalCrowdPacks();
    return _crowdPacksLoaded || EXTERNAL_CROWD_PACKS.length >= CROWD_PACK_SCRIPTS.length;
  }

  /**
   * جميع الحزم الموضوعية الـ 14 (420 سؤالاً) محمّلة من ملفات مستقلة في src/data/crowd-packs/
   * عبر window.SEEN_JEEM_CROWD_PACKS، ويُترك BUILTIN_FEUD_QUESTIONS فارغاً للتوافق مع الواجهة البرمجية.
   * @type {Array<{ id: string, pack: string, question: string, answers: Array<{ text: string, points: number, aliases?: string[] }> }>}
   */
  const BUILTIN_FEUD_QUESTIONS = Object.freeze([]);

  /**
   * 10 أسئلة جاهزة للجولة السريعة النهائية (Fast Money — هدف 200 نقطة)
   * كل سؤال سريع ومباشر بإجابات نسبها مجموعها 100
   */
  const FAST_MONEY_QUESTIONS = Object.freeze([
    {
      id: "fm-01",
      question: "اذكر فاكهة صيفية مشهورة؟",
      answers: [
        { text: "بطيخ", points: 44 },
        { text: "عنب", points: 20 },
        { text: "مانجا", points: 15 },
        { text: "خوخ / دراق", points: 12 },
        { text: "تين / شمام", points: 9 }
      ]
    },
    {
      id: "fm-02",
      question: "اذكر مدينة أردنية غير عمّان؟",
      answers: [
        { text: "إربد", points: 36 },
        { text: "العقبة", points: 28 },
        { text: "الزرقاء", points: 16 },
        { text: "الكرك / السلط", points: 12 },
        { text: "جرش / مأدبا", points: 8 }
      ]
    },
    {
      id: "fm-03",
      question: "اذكر شيئاً تضعه على البيتزا؟",
      answers: [
        { text: "جبنة", points: 42 },
        { text: "زيتون", points: 22 },
        { text: "فطر (مشروم)", points: 15 },
        { text: "ببروني / دجاج", points: 13 },
        { text: "فلفل حلو / ذرة", points: 8 }
      ]
    },
    {
      id: "fm-04",
      question: "اذكر حيواناً أليفاً يربّيه الناس في البيت؟",
      answers: [
        { text: "قطة (بسة)", points: 48 },
        { text: "عصفور / ببغاء", points: 21 },
        { text: "كلب", points: 16 },
        { text: "سمك زينة", points: 10 },
        { text: "أرنب / سلحفاة", points: 5 }
      ]
    },
    {
      id: "fm-05",
      question: "اذكر لوناً مفضلاً للسيارات؟",
      answers: [
        { text: "أبيض", points: 40 },
        { text: "أسود", points: 30 },
        { text: "فضي / رمادي", points: 16 },
        { text: "أحمر", points: 8 },
        { text: "أزرق", points: 6 }
      ]
    },
    {
      id: "fm-06",
      question: "اذكر مادة دراسية كان الطلاب يخافون من امتحانها؟",
      answers: [
        { text: "الرياضيات", points: 46 },
        { text: "الفيزياء", points: 24 },
        { text: "الكيمياء", points: 14 },
        { text: "اللغة الإنجليزية", points: 9 },
        { text: "التاريخ / الأحياء", points: 7 }
      ]
    },
    {
      id: "fm-07",
      question: "اذكر شيئاً تستخدمه كل صباح في الحمام؟",
      answers: [
        { text: "فرشاة ومعجون الأسنان", points: 45 },
        { text: "الصابون / الغسول", points: 24 },
        { text: "المنشفة (البشكير)", points: 14 },
        { text: "الشامبو", points: 10 },
        { text: "المشط / المرآة", points: 7 }
      ]
    },
    {
      id: "fm-08",
      question: "اذكر دولة عربية تشتهر بالسياحة؟",
      answers: [
        { text: "مصر", points: 34 },
        { text: "الأردن", points: 26 },
        { text: "الإمارات (دبي)", points: 20 },
        { text: "المغرب", points: 12 },
        { text: "لبنان / السعودية", points: 8 }
      ]
    },
    {
      id: "fm-09",
      question: "اذكر شيئاً يرنّ أو يصدر صوتاً في البيت؟",
      answers: [
        { text: "الموبايل / الهاتف", points: 41 },
        { text: "جرس الباب", points: 25 },
        { text: "المنبّه", points: 17 },
        { text: "المايكرويف / الغسالة", points: 11 },
        { text: "التلفزيون", points: 6 }
      ]
    },
    {
      id: "fm-10",
      question: "اذكر مهنة يرتدي صاحبها زياً رسمياً خاصاً؟",
      answers: [
        { text: "شرطي / ضابط", points: 38 },
        { text: "طبيب / ممرض", points: 28 },
        { text: "طيار", points: 16 },
        { text: "إطفائي", points: 11 },
        { text: "طباخ (شيف)", points: 7 }
      ]
    }
  ]);

  let dynamicSheetQuestions = loadCachedList(SHEETS_CACHE_KEY);
  let dynamicFirebaseQuestions = loadCachedList(FIREBASE_BANK_CACHE_KEY);

  function safeReadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function safeWriteJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function normalizePackId(rawPack) {
    const trimmedLower = String(rawPack || "").trim().toLowerCase();
    if (VALID_PACK_IDS.has(trimmedLower)) return trimmedLower;
    const hyphenated = trimmedLower.replace(/[\s_]+/g, "-");
    if (VALID_PACK_IDS.has(hyphenated)) return hyphenated;
    const underscored = trimmedLower.replace(/[\s-]+/g, "_");
    if (VALID_PACK_IDS.has(underscored)) return underscored;
    const str = String(rawPack || "");
    if (/شغل|عمل|جامع|موظف|work|uni/i.test(str)) return "crowd-work-uni";
    if (/تكنولوج|سوشيال|واتساب|موبايل|tech|social/i.test(str)) return "crowd-tech-social";
    if (/سيار|سواق|شارع|قياد|car|driv/i.test(str)) return "crowd-cars-driving";
    if (/سفر|مطار|طيار|فندق|سياح|travel|airport/i.test(str)) return "crowd-travel-airport";
    if (/سوق|مصار|راتب|فلوس|مول|shop|money/i.test(str)) return "crowd-shopping-money";
    if (/عرس|أعراس|اعراس|عيد|مناسب|عزوم|wedding|event|eid/i.test(str)) return "crowd-weddings-events";
    if (/زمان|طفول|حار|ذكري|تسعين|nostalgia|childhood/i.test(str)) return "crowd-nostalgia-childhood";
    if (/طلع|كافي|قهو|سهر|شل[ةه]|رحل|hangout|cafe/i.test(str)) return "crowd-hangouts-cafes";
    if (/مسلسل|فيلم|سينما|طرب|أغان|اغان|دراما|فن|entertainment|drama|cinema|music|art/i.test(str) && !/sports_arts/i.test(str)) {
      return "crowd-entertainment";
    }
    if (/رياض|كرة|ملعب|جيم|sport|football|soccer/i.test(str)) return "crowd-sports";
    if (/أكل|مطبخ|طعام|food|kitchen/i.test(str)) return "food_kitchen";
    if (/محرج|عادات|habit|awkward/i.test(str)) return "habits_awkward";
    if (/عائل|عيل|أسرة|family/i.test(str)) return "family_challenge";
    return "daily_life";
  }

  function normalizeArabicForMatch(text) {
    return String(text || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, " ")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function stripAlTokens(normText) {
    return String(normText || "")
      .split(" ")
      .filter(Boolean)
      .map((w) => (w.length >= 4 && w.startsWith("ال") ? w.slice(2) : w))
      .join(" ");
  }

  function extractAnswerCandidates(ans) {
    const rawList = [];
    if (ans && typeof ans.text === "string" && ans.text.trim()) {
      rawList.push(ans.text);
      ans.text.split(/[\/،,|()]/).forEach((part) => {
        if (part && part.trim()) rawList.push(part.trim());
      });
    }
    if (ans && Array.isArray(ans.aliases)) {
      ans.aliases.forEach((al) => {
        if (typeof al === "string" && al.trim()) {
          rawList.push(al.trim());
          al.split(/[\/،,|()]/).forEach((part) => {
            if (part && part.trim()) rawList.push(part.trim());
          });
        }
      });
    }
    const seen = new Set();
    const out = [];
    rawList.forEach((item) => {
      const n = normalizeArabicForMatch(item);
      if (n && !seen.has(n)) {
        seen.add(n);
        out.push(n);
      }
    });
    return out;
  }

  function matchAnswer(questionOrAnswers, rawInput) {
    const answers = Array.isArray(questionOrAnswers)
      ? questionOrAnswers
      : questionOrAnswers && Array.isArray(questionOrAnswers.answers)
        ? questionOrAnswers.answers
        : null;
    if (!answers || answers.length === 0) return -1;

    const qNorm = normalizeArabicForMatch(rawInput);
    if (!qNorm) return -1;
    const qStripped = stripAlTokens(qNorm);

    let bestIdx = -1;
    let bestScore = 0;

    for (let i = 0; i < answers.length; i++) {
      const ans = answers[i];
      const candidates = extractAnswerCandidates(ans);
      let ansScore = 0;

      for (let j = 0; j < candidates.length; j++) {
        const cNorm = candidates[j];
        const cStripped = stripAlTokens(cNorm);
        let score = 0;

        if (cNorm === qNorm) {
          score = 100;
        } else if (cStripped && qStripped && cStripped === qStripped) {
          score = 94;
        } else {
          const cWords = cStripped.split(" ").filter(Boolean);
          const qWords = qStripped.split(" ").filter(Boolean);
          if (qWords.length === 1 && qStripped.length >= 2 && cWords.includes(qStripped)) {
            score = 86;
          } else if (cWords.length === 1 && cStripped.length >= 2 && qWords.includes(cStripped)) {
            score = 84;
          } else if (qStripped.length >= 3 && (cStripped.includes(qStripped) || qStripped.includes(cStripped))) {
            score = 74;
          } else if (qNorm.length >= 3 && (cNorm.includes(qNorm) || qNorm.includes(cNorm))) {
            score = 70;
          }
        }

        if (score > ansScore) ansScore = score;
      }

      if (ansScore > 0) {
        // أولوية طفيفة للبطاقات غير المكشوفة عند التساوي
        const effectiveScore = ansScore + (ans && ans.revealed ? 0 : 2);
        if (effectiveScore > bestScore) {
          bestScore = effectiveScore;
          bestIdx = i;
        }
      }
    }

    return bestIdx;
  }

  function isValidFeudQuestion(q) {
    return Boolean(
      q &&
        typeof q === "object" &&
        typeof q.id === "string" &&
        q.id.trim() &&
        typeof q.question === "string" &&
        q.question.trim() &&
        Array.isArray(q.answers) &&
        q.answers.length >= 4 &&
        q.answers.every((a) => a && typeof a.text === "string" && a.text.trim() && Number(a.points) > 0)
    );
  }

  function loadCachedList(key) {
    const cached = safeReadJSON(key, []);
    return Array.isArray(cached)
      ? cached
          .filter(isValidFeudQuestion)
          .map((q) => ({ ...q, pack: normalizePackId(q.pack) }))
      : [];
  }

  function parseFeudCsv(csvText) {
    const parser =
      window.SeenJeemSheetSanitizer && typeof window.SeenJeemSheetSanitizer.parseCSV === "function"
        ? window.SeenJeemSheetSanitizer.parseCSV
        : null;
    if (!parser || typeof csvText !== "string" || !csvText.trim()) return [];
    const rows = parser(csvText);
    if (!Array.isArray(rows) || rows.length === 0) return [];

    const first = rows[0];
    const keysLower = Object.keys(first).map((k) => k.trim().toLowerCase());
    const hasWideAnswers = keysLower.includes("a1") || keysLower.includes("answer1");

    const getVal = (row, ...names) => {
      const rowKeys = Object.keys(row);
      for (const n of names) {
        const match = rowKeys.find((k) => k.trim().toLowerCase() === n.toLowerCase());
        if (match && typeof row[match] === "string" && row[match].trim()) return row[match].trim();
      }
      return "";
    };

    if (hasWideAnswers) {
      const out = [];
      rows.forEach((row, idx) => {
        const id = getVal(row, "id", "questionId") || `feud-sheet-${idx + 1}`;
        const question = getVal(row, "question", "prompt", "title");
        const pack = normalizePackId(getVal(row, "pack", "category", "theme", "group"));
        if (!question) return;
        const answers = [];
        for (let n = 1; n <= 6; n++) {
          const text = getVal(row, `a${n}`, `answer${n}`, `ans${n}`);
          const pts = Number(getVal(row, `p${n}`, `points${n}`, `pts${n}`));
          if (text && Number.isFinite(pts) && pts > 0) {
            answers.push({ text, points: Math.round(pts) });
          }
        }
        answers.sort((a, b) => b.points - a.points);
        if (answers.length >= 4) {
          out.push({ id, pack, question, answers: answers.slice(0, 6) });
        }
      });
      return out;
    }

    const grouped = new Map();
    rows.forEach((row, idx) => {
      const id = getVal(row, "questionId", "id") || `feud-sheet-g-${idx + 1}`;
      const question = getVal(row, "question", "prompt");
      const pack = normalizePackId(getVal(row, "pack", "category", "theme", "group"));
      const text = getVal(row, "answer", "text");
      const pts = Number(getVal(row, "points", "pts", "score"));
      if (!text || !Number.isFinite(pts) || pts <= 0) return;
      if (!grouped.has(id)) {
        grouped.set(id, { id, pack, question: question || "", answers: [] });
      }
      const entry = grouped.get(id);
      if (!entry.question && question) entry.question = question;
      entry.answers.push({ text, points: Math.round(pts) });
    });

    const out = [];
    grouped.forEach((entry) => {
      if (!entry.question) return;
      entry.answers.sort((a, b) => b.points - a.points);
      if (entry.answers.length >= 4) {
        out.push({ id: entry.id, pack: entry.pack, question: entry.question, answers: entry.answers.slice(0, 6) });
      }
    });
    return out;
  }

  async function syncFromGoogleSheets() {
    const cfg = window.SEEN_JEEM_SHEETS_CONFIG || {};
    let targetUrl = typeof cfg.feudQuestionsCsvUrl === "string" ? cfg.feudQuestionsCsvUrl.trim() : "";

    if (!targetUrl && typeof cfg.spreadsheetId === "string" && cfg.spreadsheetId.trim()) {
      targetUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.spreadsheetId.trim())}/gviz/tq?tqx=out:csv&sheet=FeudQuestions`;
    }
    if (!targetUrl) {
      return { source: dynamicSheetQuestions.length > 0 ? "cache" : "builtin", count: getAllQuestions().length };
    }

    try {
      const sep = targetUrl.includes("?") ? "&" : "?";
      const res = await fetch(`${targetUrl}${sep}_cb=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const csv = await res.text();
      const parsed = parseFeudCsv(csv);
      if (parsed.length > 0) {
        dynamicSheetQuestions = parsed;
        safeWriteJSON(SHEETS_CACHE_KEY, parsed);
        return { source: "sheets-live", count: getAllQuestions().length };
      }
      return { source: "builtin", count: getAllQuestions().length };
    } catch (_err) {
      return {
        source: dynamicSheetQuestions.length > 0 ? "sheets-cache" : "builtin",
        count: getAllQuestions().length
      };
    }
  }

  async function syncFromFirebaseBank() {
    const sync = window.SeenJeemFamilyFeudSync;
    if (!sync || typeof sync.fetchPublishedBankQuestions !== "function") {
      return { count: dynamicFirebaseQuestions.length };
    }
    try {
      const list = await sync.fetchPublishedBankQuestions();
      const valid = (Array.isArray(list) ? list : [])
        .filter(isValidFeudQuestion)
        .map((q) => ({ ...q, pack: normalizePackId(q.pack), source: "community" }));
      dynamicFirebaseQuestions = valid;
      safeWriteJSON(FIREBASE_BANK_CACHE_KEY, valid);
      return { count: valid.length };
    } catch (_err) {
      return { count: dynamicFirebaseQuestions.length };
    }
  }

  function addCustomBankQuestion(q) {
    if (!isValidFeudQuestion(q)) return false;
    const clean = {
      id: q.id.trim(),
      pack: normalizePackId(q.pack),
      question: q.question.trim(),
      source: "community",
      answers: q.answers
        .map((a) => ({ text: String(a.text || "").trim(), points: Math.max(1, Math.round(Number(a.points) || 1)) }))
        .sort((a, b) => b.points - a.points)
        .slice(0, 6)
    };
    dynamicFirebaseQuestions = [clean, ...dynamicFirebaseQuestions.filter((x) => x.id !== clean.id)];
    safeWriteJSON(FIREBASE_BANK_CACHE_KEY, dynamicFirebaseQuestions);
    return true;
  }

  function getDynamicAiFeudData() {
    const studio = window.AlMaidanAICategoryStudio;
    if (!studio || !studio.manager) return { extraPacks: [], extraQuestions: [] };
    const entries = [
      ...studio.manager.getPrivateCategories("feud"),
      ...studio.manager.getPublicCategories("feud")
    ];
    const extraPacks = [];
    const extraQuestions = [];
    const seenPackIds = new Set(FEUD_PACKS.map((p) => p.id));

    entries.forEach((entry) => {
      if (!entry || !Array.isArray(entry.questions) || entry.questions.length === 0) return;
      const isPrivate = entry.visibility === "private";
      if (!isPrivate && entry.isActive === false) return;
      let targetPackId = entry.id;
      if (entry.actionType === "expand" && entry.targetCategoryId) {
        targetPackId = normalizePackId(entry.targetCategoryId);
      } else if (!seenPackIds.has(entry.id)) {
        seenPackIds.add(entry.id);
        extraPacks.push({
          id: entry.id,
          label: entry.categoryName || "حزمة خاصة",
          shortLabel: entry.categoryName || "حزمة خاصة",
          icon: entry.icon || "✨",
          color: entry.color || "#f59e0b",
          coverPhoto: entry.coverPhoto || "src/assets/brand/default-card-cover.webp",
          description: entry.description || (isPrivate ? "فئتي الخاصة" : "فئة مجتمعية معتمدة"),
          isUserCustom: isPrivate,
          isCommunityPublic: !isPrivate
        });
      }

      entry.questions.forEach((q, idx) => {
        if (!isValidFeudQuestion({ ...q, id: q.id || `${entry.id}_q${idx + 1}` })) return;
        extraQuestions.push({
          id: q.id || `${entry.id}_q_${idx + 1}`,
          pack: targetPackId,
          _preservePackId: entry.actionType !== "expand",
          source: isPrivate ? "user-private" : "community-public",
          question: q.question,
          answers: q.answers
        });
      });
    });

    return { extraPacks, extraQuestions };
  }

  function sanitizeOvKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]/]/g, "_")
      .slice(0, 120);
  }

  function getRawOfficialPacks() {
    syncExternalCrowdPacks();
    return FEUD_PACKS.filter((p) => p && p.id !== "all").map((p) => ({ ...p }));
  }

  function getRawOfficialQuestionsByPack(packId) {
    syncExternalCrowdPacks();
    const out = [];
    EXTERNAL_CROWD_PACKS.forEach((entry) => {
      (Array.isArray(entry.questions) ? entry.questions : []).forEach((q) => {
        if (q && normalizePackId(q.pack) === packId) out.push(q);
      });
    });
    BUILTIN_FEUD_QUESTIONS.forEach((q) => {
      if (q && normalizePackId(q.pack) === packId) out.push(q);
    });
    return out;
  }

  function getAllQuestions() {
    syncExternalCrowdPacks();
    const platform = window.AlMaidanPlatform;
    const hasCatOv = platform && typeof platform.getAdminCategoryOverride === "function";
    const hasQOv = platform && typeof platform.getAdminQuestionOverride === "function";
    const hiddenPackIds = new Set();
    if (hasCatOv) {
      FEUD_PACKS.forEach((p) => {
        if (p.id === "all") return;
        const cOv = platform.getAdminCategoryOverride(p.id);
        if (cOv && cOv.isActive === false) hiddenPackIds.add(p.id);
      });
    }

    const byId = new Map();
    const pushList = (list) => {
      (Array.isArray(list) ? list : []).forEach((q) => {
        if (!isValidFeudQuestion(q)) return;
        const packId = q._preservePackId ? q.pack : normalizePackId(q.pack);
        if (packId === FAST_MONEY_PACK_ID || hiddenPackIds.has(packId)) return;
        const qOv = hasQOv ? platform.getAdminQuestionOverride(packId) : null;
        const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
        const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
        const sk = sanitizeOvKey(q.id);
        if (delMap[q.id] || delMap[sk]) return;
        const ed = edMap[q.id] || edMap[sk];
        const finalQ = ed && typeof ed === "object" ? { ...q, ...ed, id: q.id } : q;
        if (!isValidFeudQuestion(finalQ)) return;
        if (byId.has(finalQ.id)) return;
        byId.set(finalQ.id, {
          id: finalQ.id,
          pack: packId,
          source: finalQ.source || "builtin",
          question: finalQ.question,
          answers: finalQ.answers.map((a) => ({
            text: a.text,
            points: Number(a.points) || 0,
            aliases: Array.isArray(a.aliases) ? a.aliases.slice() : []
          }))
        });
      });
    };

    // إضافة أسئلة admin/questionOverrides.added لأي حزمة رسمية نشطة أو حزمة جديدة أُنشئت من الاستوديو الشامل
    if (hasQOv) {
      const seenFeudPackIds = new Set();
      FEUD_PACKS.forEach((p) => {
        if (p.id === "all" || hiddenPackIds.has(p.id)) return;
        seenFeudPackIds.add(p.id);
        const qOv = platform.getAdminQuestionOverride(p.id);
        if (qOv && Array.isArray(qOv.added) && qOv.added.length > 0) {
          pushList(qOv.added.map((q, idx) => ({ ...q, id: q.id || `ov_ff_${p.id}_${idx + 1}`, pack: p.id, _preservePackId: true, source: "admin-override" })));
        }
      });
      if (platform && typeof platform.getAdminCategoryOverridesMap === "function") {
        const catOvMap = platform.getAdminCategoryOverridesMap() || {};
        Object.keys(catOvMap).forEach((k) => {
          const ov = catOvMap[k];
          if (!ov || typeof ov !== "object") return;
          const gm = String(ov.gameMode || "").trim().toLowerCase();
          if (gm !== "family_feud" && gm !== "audience-challenge") return;
          if (ov.isActive === false || ov.archived === true) return;
          const pid = String(ov.categoryId || k).trim();
          if (!pid || pid === "all" || pid === FAST_MONEY_PACK_ID || seenFeudPackIds.has(pid)) return;
          seenFeudPackIds.add(pid);
          const qOv = platform.getAdminQuestionOverride(pid);
          if (qOv && Array.isArray(qOv.added) && qOv.added.length > 0) {
            pushList(qOv.added.map((q, idx) => ({ ...q, id: q.id || `ov_ff_${pid}_${idx + 1}`, pack: pid, _preservePackId: true, source: "admin-override" })));
          }
        });
      }
    }

    const aiFeud = getDynamicAiFeudData();
    // الأولوية: فئات اللاعب الخاصة والمجتمعية + تصويت الجمهور + Sheets + الحزم الـ 14
    pushList(aiFeud.extraQuestions);
    pushList(dynamicFirebaseQuestions);
    pushList(dynamicSheetQuestions);
    EXTERNAL_CROWD_PACKS.forEach((entry) => pushList(entry.questions));
    pushList(BUILTIN_FEUD_QUESTIONS);
    return Array.from(byId.values());
  }

  function getQuestionsByPack(packId = "all") {
    const all = getAllQuestions();
    if (!packId || packId === "all") return all;
    const direct = all.filter((q) => q.pack === packId);
    if (direct.length > 0) return direct;
    const norm = normalizePackId(packId);
    const filtered = all.filter((q) => q.pack === norm);
    return filtered.length > 0 ? filtered : all;
  }

  function resolvePackCoverPhoto(packId, primaryCover, fallbackCover) {
    const browser = typeof window !== "undefined" ? window.SeenJeemCategoryBrowser : null;
    if (browser && typeof browser.resolveEffectiveCategoryCover === "function") {
      const resolved = browser.resolveEffectiveCategoryCover({
        id: packId,
        coverPhoto: primaryCover || fallbackCover || ""
      });
      if (resolved) return resolved;
    }
    return String(primaryCover || fallbackCover || "src/assets/brand/default-card-cover.webp").trim();
  }

  function getPackList() {
    const all = getAllQuestions();
    const aiFeud = getDynamicAiFeudData();
    const platform = window.AlMaidanPlatform;
    const hasCatOv = platform && typeof platform.getAdminCategoryOverride === "function";
    const resolvedBase = [];
    FEUD_PACKS.forEach((p) => {
      if (p.id === FAST_MONEY_PACK_ID) return;
      if (p.id === "all") {
        resolvedBase.push(p);
        return;
      }
      const ov = hasCatOv ? platform.getAdminCategoryOverride(p.id) : null;
      if (ov && ov.isActive === false) return;
      resolvedBase.push({
        ...p,
        label: (ov && ov.name) || p.label,
        shortLabel: (ov && ov.name) || p.shortLabel,
        description: (ov && ov.description) || p.description,
        icon: (ov && ov.icon) || p.icon,
        color: (ov && ov.color) || p.color,
        coverPhoto: resolvePackCoverPhoto(p.id, ov && ov.coverPhoto, p.coverPhoto)
      });
    });
    // إضافة الحزم الجديدة المنشأة من الاستوديو الشامل (admin/categoryOverrides بـ gameMode: family_feud) مع استثناء ff_fast_money
    if (platform && typeof platform.getAdminCategoryOverridesMap === "function") {
      const catOvMap = platform.getAdminCategoryOverridesMap() || {};
      const existingPackIds = new Set(resolvedBase.map((p) => p.id));
      Object.keys(catOvMap).forEach((k) => {
        const ov = catOvMap[k];
        if (!ov || typeof ov !== "object") return;
        const gm = String(ov.gameMode || "").trim().toLowerCase();
        if (gm !== "family_feud" && gm !== "audience-challenge") return;
        if (ov.isActive === false || ov.archived === true) return;
        const pid = String(ov.categoryId || k).trim();
        if (!pid || pid === "all" || pid === FAST_MONEY_PACK_ID || existingPackIds.has(pid)) return;
        existingPackIds.add(pid);
        resolvedBase.push({
          id: pid,
          label: String(ov.name || pid).trim(),
          shortLabel: String(ov.name || pid).trim(),
          description: String(ov.description || "").trim(),
          icon: String(ov.icon || "👨‍👩‍👧‍👦").trim(),
          color: String(ov.color || "#F59E0B").trim(),
          coverPhoto: resolvePackCoverPhoto(pid, ov.coverPhoto, "src/assets/brand/default-card-cover.webp")
        });
      });
    }
    const combinedPacks = [...resolvedBase, ...aiFeud.extraPacks].filter((p) => p && p.id !== FAST_MONEY_PACK_ID);
    return combinedPacks.map((p) => ({
      ...p,
      count: p.id === "all" ? all.length : all.filter((q) => q.pack === p.id).length
    }));
  }

  /* =========================================================
     سجل منع التكرار في localStorage
     ========================================================= */
  function loadPlayedIds(storageKey = PLAYED_STORAGE_KEY) {
    const raw = safeReadJSON(storageKey, []);
    return Array.isArray(raw) ? Array.from(new Set(raw.filter((x) => typeof x === "string" && x.trim()))) : [];
  }

  function savePlayedIds(ids, storageKey = PLAYED_STORAGE_KEY) {
    safeWriteJSON(storageKey, Array.from(new Set(ids)));
  }

  function markQuestionPlayed(questionId) {
    if (!questionId) return;
    const list = loadPlayedIds(PLAYED_STORAGE_KEY);
    if (!list.includes(questionId)) {
      list.push(questionId);
      savePlayedIds(list, PLAYED_STORAGE_KEY);
    }
  }

  function markFastMoneyPlayed(questionId) {
    if (!questionId) return;
    const list = loadPlayedIds(FAST_MONEY_PLAYED_KEY);
    if (!list.includes(questionId)) {
      list.push(questionId);
      savePlayedIds(list, FAST_MONEY_PLAYED_KEY);
    }
  }

  function resetPlayedHistory() {
    savePlayedIds([], PLAYED_STORAGE_KEY);
    savePlayedIds([], FAST_MONEY_PLAYED_KEY);
  }

  function getAllFastMoneyQuestions() {
    const byId = new Map();
    const pushFastMoneyList = (list) => {
      (Array.isArray(list) ? list : []).forEach((q, idx) => {
        if (!q || typeof q !== "object") return;
        const qText = String(q.question || "").trim();
        if (!qText || !Array.isArray(q.answers) || q.answers.length < 3) return;
        const validAnswers = q.answers
          .filter((a) => a && typeof a.text === "string" && a.text.trim() && Number(a.points) > 0)
          .map((a) => ({
            text: a.text.trim(),
            points: Number(a.points) || 0,
            aliases: Array.isArray(a.aliases) ? a.aliases.slice() : []
          }));
        if (validAnswers.length < 3) return;
        const qId = String(q.id || `fm_ov_${idx + 1}`).trim();
        if (byId.has(qId)) return;
        byId.set(qId, { id: qId, question: qText, answers: validAnswers });
      });
    };

    const platform = typeof window !== "undefined" ? window.AlMaidanPlatform : null;
    if (platform && typeof platform.getAdminQuestionOverride === "function") {
      const fmOv = platform.getAdminQuestionOverride(FAST_MONEY_PACK_ID);
      if (fmOv && Array.isArray(fmOv.added) && fmOv.added.length > 0) {
        const delMap = fmOv.deleted && typeof fmOv.deleted === "object" ? fmOv.deleted : {};
        const edMap = fmOv.edited && typeof fmOv.edited === "object" ? fmOv.edited : {};
        const activeAdded = fmOv.added
          .map((q, idx) => {
            const qId = String((q && q.id) || `ov_fm_${idx + 1}`).trim();
            const sk = sanitizeOvKey(qId);
            if (delMap[qId] || delMap[sk]) return null;
            const ed = edMap[qId] || edMap[sk];
            return ed && typeof ed === "object" ? { ...q, ...ed, id: qId } : { ...q, id: qId };
          })
          .filter(Boolean);
        pushFastMoneyList(activeAdded);
      }
    }

    pushFastMoneyList(FAST_MONEY_QUESTIONS);
    return Array.from(byId.values());
  }

  function getStats(packId = "all") {
    const scoped = getQuestionsByPack(packId);
    const playedSet = new Set(loadPlayedIds(PLAYED_STORAGE_KEY));
    const played = scoped.filter((q) => playedSet.has(q.id)).length;
    const sources = [];
    if (dynamicFirebaseQuestions.length > 0) sources.push("تصويت الجمهور");
    if (dynamicSheetQuestions.length > 0) sources.push("Google Sheets");
    if (sources.length === 0) sources.push("المدمج");
    return {
      total: scoped.length,
      played,
      remaining: Math.max(0, scoped.length - played),
      fastMoneyTotal: getAllFastMoneyQuestions().length,
      communityCount: dynamicFirebaseQuestions.length,
      source: dynamicSheetQuestions.length > 0 || dynamicFirebaseQuestions.length > 0 ? "sheets" : "builtin",
      sourceLabel: sources.join(" + ")
    };
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = copy[i];
      copy[i] = copy[j];
      copy[j] = t;
    }
    return copy;
  }

  function drawQuestionsForMatch(count = 4, packId = "all") {
    const needed = Math.max(1, Number(count) || 4);
    const pool = getQuestionsByPack(packId);
    if (pool.length === 0) return [];

    let playedSet = new Set(loadPlayedIds(PLAYED_STORAGE_KEY));
    let unplayed = shuffle(pool.filter((q) => !playedSet.has(q.id)));
    const picked = [];

    while (picked.length < needed) {
      if (unplayed.length === 0) {
        const alreadyPickedIds = new Set(picked.map((x) => x.id));
        const remainingPool = shuffle(pool.filter((q) => !alreadyPickedIds.has(q.id)));
        if (remainingPool.length > 0) {
          unplayed = remainingPool;
        } else {
          // في حال عدد أسئلة الحزمة أقل من المطلوب نكمل من باقي البنك دون تكرار
          const fallbackPool = shuffle(getAllQuestions().filter((q) => !alreadyPickedIds.has(q.id)));
          if (fallbackPool.length === 0) break;
          unplayed = fallbackPool;
        }
      }
      const next = unplayed.shift();
      if (!next) break;
      picked.push(next);
    }

    return picked;
  }

  function drawFastMoneyQuestions(count = 5) {
    const needed = Math.max(1, Math.min(10, Number(count) || 5));
    const all = getAllFastMoneyQuestions();
    const playedSet = new Set(loadPlayedIds(FAST_MONEY_PLAYED_KEY));
    let unplayed = shuffle(all.filter((q) => !playedSet.has(q.id)));
    if (unplayed.length < needed) {
      savePlayedIds([], FAST_MONEY_PLAYED_KEY);
      const pickedIds = new Set(unplayed.map((x) => x.id));
      unplayed = [...unplayed, ...shuffle(all.filter((q) => !pickedIds.has(q.id)))];
    }
    return unplayed.slice(0, needed);
  }

  window.SeenJeemFamilyFeudBank = {
    PLAYED_STORAGE_KEY,
    FAST_MONEY_PACK_ID,
    FEUD_PACKS,
    BUILTIN_FEUD_QUESTIONS,
    FAST_MONEY_QUESTIONS,
    normalizePackId,
    normalizeArabicForMatch,
    matchAnswer,
    parseFeudCsv,
    syncFromGoogleSheets,
    syncFromFirebaseBank,
    ensureCrowdPacksLoaded,
    areCrowdPacksLoaded,
    addCustomBankQuestion,
    getAllQuestions,
    getAllFastMoneyQuestions,
    getQuestionsByPack,
    getPackList,
    getRawOfficialPacks,
    getRawOfficialQuestionsByPack,
    loadPlayedIds,
    markQuestionPlayed,
    markFastMoneyPlayed,
    resetPlayedHistory,
    getStats,
    drawQuestionsForMatch,
    drawFastMoneyQuestions
  };
})();
