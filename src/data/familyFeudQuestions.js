/**
 * بنك أسئلة طور «تحدي الجمهور» (Family Feud / مين الأطليسي)
 * - 25 سؤالاً استطلاعياً عربياً/أردنياً ممتعاً (كل سؤال بـ 5 إجابات مرتبة مجموعها 100 نقطة) كـ fallback فوري
 * - دعم تحميل أسئلة إضافية من ورقة Google Sheets باسم FeudQuestions (NetworkFirst مع كاش محلي)
 * - سجل منع التكرار في localStorage (sj_feud_played_v1) لضمان عدم تكرار الأسئلة عبر الجلسات
 */
(function () {
  "use strict";

  const PLAYED_STORAGE_KEY = "sj_feud_played_v1";
  const SHEETS_CACHE_KEY = "sj_feud_sheets_cache_v1";

  /** @type {Array<{ id: string, question: string, answers: Array<{ text: string, points: number }> }>} */
  const BUILTIN_FEUD_QUESTIONS = Object.freeze([
    {
      id: "feud-01",
      question: "شيء لا تخلو منه سفرة الغداء يوم الجمعة في البيوت الأردنية والعربية؟",
      answers: [
        { text: "منسف", points: 42 },
        { text: "مقلوبة", points: 24 },
        { text: "مشاوي", points: 15 },
        { text: "ورق عنب / محاشي", points: 11 },
        { text: "لبن وسلطة", points: 8 }
      ]
    },
    {
      id: "feud-02",
      question: "عذر مشهور يقوله الشخص عندما يتأخر عن الموعد أو الدوام؟",
      answers: [
        { text: "أزمة السير / الشوارع مسكّرة", points: 40 },
        { text: "ما رن المنبّه / راحت عليّ نومة", points: 25 },
        { text: "السيارة تعطّلت / البنزين خلص", points: 15 },
        { text: "كان عندي ظرف طارئ بالبيت", points: 12 },
        { text: "على الطريق (وهو لسا بالبيت)", points: 8 }
      ]
    },
    {
      id: "feud-03",
      question: "شيء تبحث عنه فوراً في جيبك أو حقيبتك قبل الخروج من البيت؟",
      answers: [
        { text: "الموبايل / التلفون", points: 41 },
        { text: "المفاتيح", points: 26 },
        { text: "المحفظة / الفلوس", points: 18 },
        { text: "النظارة الشمسية", points: 9 },
        { text: "السماعات / الشاحن", points: 6 }
      ]
    },
    {
      id: "feud-04",
      question: "أشهر مشروب يطلبه الناس في الكافيهات والمقاهي؟",
      answers: [
        { text: "قهوة تركية", points: 34 },
        { text: "آيس لاتيه / قهوة باردة", points: 26 },
        { text: "شاي بالنعنع", points: 18 },
        { text: "كابتشينو", points: 13 },
        { text: "عصير ليمون ونعنع", points: 9 }
      ]
    },
    {
      id: "feud-05",
      question: "شيء تفعله فوراً عندما ينقطع الإنترنت في البيت؟",
      answers: [
        { text: "تطفي الراوتر وتشغّله", points: 44 },
        { text: "تشغّل بيانات الهاتف (4G/5G)", points: 24 },
        { text: "تسأل أهلك: النت فاصل عندكم؟", points: 15 },
        { text: "تتصل بشركة الاتصالات", points: 10 },
        { text: "تنام أو تقعد مع العيلة", points: 7 }
      ]
    },
    {
      id: "feud-06",
      question: "أشهر هدية يأخذها الشخص عند زيارة صديق أو قريب؟",
      answers: [
        { text: "حلويات / كنافة أو بقلاوة", points: 43 },
        { text: "شوكولاتة", points: 24 },
        { text: "قهوة أو شاي فاخر", points: 14 },
        { text: "باقة ورد", points: 11 },
        { text: "عطر", points: 8 }
      ]
    },
    {
      id: "feud-07",
      question: "جملة مشهورة تقولها الأم العربية لأولادها كل يوم؟",
      answers: [
        { text: "اترك التلفون من إيدك!", points: 36 },
        { text: "رتّب غرفتك / ضب أغراضك", points: 25 },
        { text: "البس جاكيت الجو برد", points: 16 },
        { text: "قوم ادرس / عليك امتحان", points: 14 },
        { text: "الأكل جاهز تعالوا كلوا", points: 9 }
      ]
    },
    {
      id: "feud-08",
      question: "أشهر أكلة سريعة يطلبها الشباب في سهرات آخر الليل؟",
      answers: [
        { text: "شاورما", points: 40 },
        { text: "برغر", points: 24 },
        { text: "بيتزا", points: 18 },
        { text: "فلافل وحمص", points: 11 },
        { text: "بروستد / دجاج مقلي", points: 7 }
      ]
    },
    {
      id: "feud-09",
      question: "مكان تذهب إليه العائلة الأردنية في عطلة نهاية الأسبوع؟",
      answers: [
        { text: "المول / السوق", points: 32 },
        { text: "الحدائق أو الغابات (الشواء)", points: 26 },
        { text: "بيت الجد / الأهل", points: 20 },
        { text: "العقبة أو البحر الميت", points: 13 },
        { text: "مطعم أو كافيه", points: 9 }
      ]
    },
    {
      id: "feud-10",
      question: "تطبيق تفتحه على هاتفك أول ما تصحى من النوم؟",
      answers: [
        { text: "واتساب", points: 39 },
        { text: "إنستغرام", points: 24 },
        { text: "تيك توك", points: 17 },
        { text: "فيسبوك", points: 12 },
        { text: "سناب شات", points: 8 }
      ]
    },
    {
      id: "feud-11",
      question: "شيء لا يمكن الاستغناء عنه في رحلة شواء (باربكيو)؟",
      answers: [
        { text: "الفحم والمنقل", points: 38 },
        { text: "اللحمة والدجاج", points: 28 },
        { text: "إبريق الشاي على الحطب", points: 15 },
        { text: "الخبز والمقبلات", points: 11 },
        { text: "الكراسي والفرشة", points: 8 }
      ]
    },
    {
      id: "feud-12",
      question: "أكثر شيء يضيع داخل البيت ولا تجده إلا عندما لا تحتاجه؟",
      answers: [
        { text: "ريموت التلفزيون", points: 37 },
        { text: "المفاتيح", points: 25 },
        { text: "الشاحن", points: 18 },
        { text: "فردة الجرابات", points: 12 },
        { text: "النظارة", points: 8 }
      ]
    },
    {
      id: "feud-13",
      question: "شيء يشتريه الشخص من السوبرماركت رغم أنه لم يكن في القائمة؟",
      answers: [
        { text: "شيبس ومكسرات", points: 35 },
        { text: "شوكولاتة وبسكويت", points: 28 },
        { text: "مشروبات غازية / عصائر", points: 16 },
        { text: "بوظة / آيس كريم", points: 12 },
        { text: "علكة عند الكاشير", points: 9 }
      ]
    },
    {
      id: "feud-14",
      question: "أشهر طبق أو مشروب لا يغيب عن سفرة رمضان؟",
      answers: [
        { text: "التمر والماء", points: 36 },
        { text: "القطايف", points: 25 },
        { text: "السمبوسك / الكبة", points: 17 },
        { text: "شوربة العدس", points: 13 },
        { text: "قمر الدين / تمر هندي", points: 9 }
      ]
    },
    {
      id: "feud-15",
      question: "أكثر سبب يجعل الناس تتشاجر أو تتحمّس أثناء متابعة مباراة كرة قدم؟",
      answers: [
        { text: "قرارات الحكم / ركلة جزاء", points: 38 },
        { text: "تضييع فرصة هدف سهل", points: 24 },
        { text: "التعصب لنادي معين", points: 18 },
        { text: "تبديلات المدرب", points: 12 },
        { text: "الوقوف أمام الشاشة", points: 8 }
      ]
    },
    {
      id: "feud-16",
      question: "أول شيء تشتريه لو ربحت مليون دينار غداً؟",
      answers: [
        { text: "بيت / فيلا", points: 39 },
        { text: "سيارة فخمة", points: 26 },
        { text: "سفر حول العالم", points: 16 },
        { text: "مشروع / استثمار", points: 12 },
        { text: "سداد الديون ومساعدة الأهل", points: 7 }
      ]
    },
    {
      id: "feud-17",
      question: "أكثر شيء يزعج السائقين في الشوارع؟",
      answers: [
        { text: "استخدام الموبايل أثناء القيادة", points: 33 },
        { text: "عدم استخدام الغماز (الإشارة)", points: 25 },
        { text: "الزمور المستمر في الأزمة", points: 18 },
        { text: "الوقوف المزدوج وإغلاق الطريق", points: 15 },
        { text: "الضوء العالي بالليل", points: 9 }
      ]
    },
    {
      id: "feud-18",
      question: "أشهر لعبة ورق أو طاولة تُلعب في السهرات والجمعات؟",
      answers: [
        { text: "طرنيب", points: 36 },
        { text: "الشدة / التركس", points: 24 },
        { text: "أونو (UNO)", points: 17 },
        { text: "بلوت", points: 13 },
        { text: "طاولة زهر / لودو", points: 10 }
      ]
    },
    {
      id: "feud-19",
      question: "شيء يأخذه المسافر دائماً في حقيبة السفر؟",
      answers: [
        { text: "جواز السفر والأوراق", points: 35 },
        { text: "الملابس والأحذية", points: 29 },
        { text: "شاحن وباور بانك", points: 17 },
        { text: "أدوية وعطر وفرشاة أسنان", points: 11 },
        { text: "سماعات ووسادة رقبة", points: 8 }
      ]
    },
    {
      id: "feud-20",
      question: "أشهر ماركة سيارات منتشرة في شوارع الأردن والوطن العربي؟",
      answers: [
        { text: "تويوتا", points: 35 },
        { text: "هيونداي", points: 24 },
        { text: "كيا", points: 18 },
        { text: "مرسيدس", points: 13 },
        { text: "بي واي دي / سيارات كهربائية", points: 10 }
      ]
    },
    {
      id: "feud-21",
      question: "أشهر فطور صباحي يوم الجمعة أو السبت؟",
      answers: [
        { text: "حمص وفول وفلافل", points: 45 },
        { text: "بيض ومقالي", points: 21 },
        { text: "لبنة وزيت وزعتر", points: 16 },
        { text: "مناقيش ومعجنات", points: 11 },
        { text: "جبنة وشاي ساخن", points: 7 }
      ]
    },
    {
      id: "feud-22",
      question: "شيء يخشى منه الناس أو يكرهونه في فصل الشتاء؟",
      answers: [
        { text: "البرد القارس والصقيع", points: 35 },
        { text: "الإنفلونزا والرشح", points: 25 },
        { text: "الاستيقاظ صباحاً من تحت الحرام", points: 19 },
        { text: "فاتورة الكهرباء والتدفئة", points: 13 },
        { text: "أزمة السير مع المطر", points: 8 }
      ]
    },
    {
      id: "feud-23",
      question: "أشهر معلم سياحي في العالم العربي يتمنى الجميع زيارته؟",
      answers: [
        { text: "البتراء", points: 34 },
        { text: "الأهرامات", points: 27 },
        { text: "برج خليفة", points: 19 },
        { text: "المسجد الأقصى / القدس", points: 12 },
        { text: "وادي رم", points: 8 }
      ]
    },
    {
      id: "feud-24",
      question: "أكثر مهنة يتمنى الأطفال أن يصبحوا عليها عندما يكبرون؟",
      answers: [
        { text: "طبيب", points: 36 },
        { text: "طيار", points: 23 },
        { text: "لاعب كرة قدم", points: 19 },
        { text: "مهندس / مبرمج", points: 13 },
        { text: "ضابط شرطة / رائد فضاء", points: 9 }
      ]
    },
    {
      id: "feud-25",
      question: "شيء يفعله الشخص عندما لا يستطيع النوم ليلاً؟",
      answers: [
        { text: "يتصفح الموبايل", points: 44 },
        { text: "يتقلّب في السرير ويفكّر", points: 23 },
        { text: "يقوم يأكل أو يشرب ماء", points: 15 },
        { text: "يشاهد فيلم أو يوتيوب", points: 11 },
        { text: "يقرأ أذكار أو كتاب", points: 7 }
      ]
    }
  ]);

  let dynamicSheetQuestions = loadCachedSheetQuestions();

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

  function loadCachedSheetQuestions() {
    const cached = safeReadJSON(SHEETS_CACHE_KEY, []);
    return Array.isArray(cached) ? cached.filter(isValidFeudQuestion) : [];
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

  function parseFeudCsv(csvText) {
    const parser =
      window.SeenJeemSheetSanitizer && typeof window.SeenJeemSheetSanitizer.parseCSV === "function"
        ? window.SeenJeemSheetSanitizer.parseCSV
        : null;
    if (!parser || typeof csvText !== "string" || !csvText.trim()) return [];
    const rows = parser(csvText);
    if (!Array.isArray(rows) || rows.length === 0) return [];

    // دعم الصيغتين:
    // 1) صف لكل سؤال: id, question, a1, p1, a2, p2, a3, p3, a4, p4, [a5, p5, a6, p6]
    // 2) صف لكل إجابة: id/questionId, question, answer, points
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
          out.push({ id, question, answers: answers.slice(0, 6) });
        }
      });
      return out;
    }

    // الصيغة الثانية: صف لكل إجابة مجمّعة برقم السؤال
    const grouped = new Map();
    rows.forEach((row, idx) => {
      const id = getVal(row, "questionId", "id") || `feud-sheet-g-${idx + 1}`;
      const question = getVal(row, "question", "prompt");
      const text = getVal(row, "answer", "text");
      const pts = Number(getVal(row, "points", "pts", "score"));
      if (!text || !Number.isFinite(pts) || pts <= 0) return;
      if (!grouped.has(id)) {
        grouped.set(id, { id, question: question || "", answers: [] });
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
        out.push({ id: entry.id, question: entry.question, answers: entry.answers.slice(0, 6) });
      }
    });
    return out;
  }

  /**
   * جلب أسئلة ورقة FeudQuestions من Google Sheets بنمط NetworkFirst مع Fallback للملف المبدئي
   */
  async function syncFromGoogleSheets() {
    const cfg = window.SEEN_JEEM_SHEETS_CONFIG || {};
    let targetUrl = typeof cfg.feudQuestionsCsvUrl === "string" ? cfg.feudQuestionsCsvUrl.trim() : "";

    // إذا تم تزويد معرف الملف spreadsheetId بدون رابط CSV مباشر نستخدم gviz لورقة FeudQuestions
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
        return { source: "sheets-live", count: parsed.length };
      }
      return { source: "builtin", count: BUILTIN_FEUD_QUESTIONS.length };
    } catch (_err) {
      return {
        source: dynamicSheetQuestions.length > 0 ? "sheets-cache" : "builtin",
        count: getAllQuestions().length
      };
    }
  }

  function getAllQuestions() {
    const source = dynamicSheetQuestions.length > 0 ? dynamicSheetQuestions : BUILTIN_FEUD_QUESTIONS;
    return source.map((q) => ({
      id: q.id,
      question: q.question,
      answers: q.answers.map((a) => ({ text: a.text, points: Number(a.points) || 0 }))
    }));
  }

  /* =========================================================
     سجل منع التكرار في localStorage (sj_feud_played_v1)
     ========================================================= */
  function loadPlayedIds() {
    const raw = safeReadJSON(PLAYED_STORAGE_KEY, []);
    return Array.isArray(raw) ? Array.from(new Set(raw.filter((x) => typeof x === "string" && x.trim()))) : [];
  }

  function savePlayedIds(ids) {
    safeWriteJSON(PLAYED_STORAGE_KEY, Array.from(new Set(ids)));
  }

  function markQuestionPlayed(questionId) {
    if (!questionId) return;
    const list = loadPlayedIds();
    if (!list.includes(questionId)) {
      list.push(questionId);
      savePlayedIds(list);
    }
  }

  function resetPlayedHistory() {
    savePlayedIds([]);
  }

  function getStats() {
    const all = getAllQuestions();
    const playedSet = new Set(loadPlayedIds());
    const played = all.filter((q) => playedSet.has(q.id)).length;
    return {
      total: all.length,
      played,
      remaining: Math.max(0, all.length - played),
      source: dynamicSheetQuestions.length > 0 ? "sheets" : "builtin"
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

  /**
   * سحب دفعة أسئلة للجولات دون تكرار الأسئلة الملعوبة سابقاً (مع تصفير تلقائي عند نفاد البنك)
   */
  function drawQuestionsForMatch(count = 5) {
    const needed = Math.max(1, Number(count) || 5);
    const all = getAllQuestions();
    if (all.length === 0) return [];

    let playedSet = new Set(loadPlayedIds());
    let unplayed = shuffle(all.filter((q) => !playedSet.has(q.id)));
    const picked = [];

    while (picked.length < needed) {
      if (unplayed.length === 0) {
        resetPlayedHistory();
        playedSet = new Set();
        const alreadyPickedIds = new Set(picked.map((x) => x.id));
        unplayed = shuffle(all.filter((q) => !alreadyPickedIds.has(q.id)));
        if (unplayed.length === 0) unplayed = shuffle(all);
      }
      const next = unplayed.shift();
      if (!next) break;
      picked.push(next);
    }

    return picked;
  }

  window.SeenJeemFamilyFeudBank = {
    PLAYED_STORAGE_KEY,
    BUILTIN_FEUD_QUESTIONS,
    parseFeudCsv,
    syncFromGoogleSheets,
    getAllQuestions,
    loadPlayedIds,
    markQuestionPlayed,
    resetPlayedHistory,
    getStats,
    drawQuestionsForMatch
  };
})();
