/**
 * بنك أسئلة طور «تحدي الجمهور» (Family Feud — منصة الميدان)
 * - 14 حزمة موضوعية + خيار «شامل / عشوائي» (4 حزم أساسية + 10 حزم موسّعة في src/data/crowd-packs/):
 *   • الحزم الأساسية: daily_life, food_kitchen, habits_awkward, family_challenge (20 سؤالاً)
 *   • الحزم الموسّعة (300 سؤال = 10 حزم × 30 سؤالاً):
 *     crowd-work-uni, crowd-tech-social, crowd-cars-driving, crowd-travel-airport, crowd-shopping-money,
 *     crowd-weddings-events, crowd-nostalgia-childhood, crowd-hangouts-cafes, crowd-sports, crowd-entertainment
 * - إجمالي 320 سؤالاً جاهزاً (مع فصل «رياضة وفن» السابقة إلى «كرة قدم ورياضة» و«دراما وسينما وطرب»)
 * - 10 أسئلة جاهزة للجولة السريعة النهائية (Fast Money)
 * - دعم جلب الأسئلة الإضافية من Google Sheets (FeudQuestions) ومن Firebase (/feudBank/questions)
 */
(function () {
  "use strict";

  const PLAYED_STORAGE_KEY = "sj_feud_played_v1";
  const FAST_MONEY_PLAYED_KEY = "sj_feud_fm_played_v1";
  const SHEETS_CACHE_KEY = "sj_feud_sheets_cache_v1";
  const FIREBASE_BANK_CACHE_KEY = "sj_feud_fb_bank_cache_v1";

  const EXTERNAL_CROWD_PACKS = Array.isArray(window.SEEN_JEEM_CROWD_PACKS)
    ? window.SEEN_JEEM_CROWD_PACKS.filter((entry) => entry && entry.pack && entry.pack.id && Array.isArray(entry.questions))
    : [];

  const BASE_FEUD_PACKS = [
    Object.freeze({
      id: "all",
      label: "شامل / عشوائي",
      shortLabel: "شامل",
      icon: "🎲",
      color: "#06b6d4",
      coverPhoto: "src/assets/brand/default-card-cover.webp",
      description: "مزيج متنوع من جميع الحزم الموضوعية"
    }),
    Object.freeze({
      id: "daily_life",
      label: "حياة يومية ومواقف أردنية وعربية",
      shortLabel: "حياة يومية",
      icon: "🏠",
      color: "#38bdf8",
      coverPhoto: "images/groups/lifestyle.webp",
      description: "تفاصيل يومنا، الشوارع، السفر، والمواقف الأردنية والعربية"
    }),
    Object.freeze({
      id: "food_kitchen",
      label: "أكل ومطبخ",
      shortLabel: "أكل ومطبخ",
      icon: "🍽️",
      color: "#f59e0b",
      coverPhoto: "images/categories/sh2-food.webp",
      description: "أشهى الأكلات الشعبية، السهرات، الفطور، والمطبخ العربي"
    }),
    Object.freeze({
      id: "habits_awkward",
      label: "مواقف محرجة وعادات",
      shortLabel: "عادات ومواقف",
      icon: "😅",
      color: "#ec4899",
      coverPhoto: "images/groups/entertainment.webp",
      description: "أشهر الأعذار، العادات اليومية، والمواقف المحرجة للجميع"
    }),
    Object.freeze({
      id: "family_challenge",
      label: "تحدي العائلة",
      shortLabel: "تحدي العائلة",
      icon: "👨‍👩‍👧‍👦",
      color: "#a855f7",
      coverPhoto: "images/groups/culture-geo.webp",
      description: "جمعات العيلة، جمل الأمهات، الطلعات، والمناسبات العائلية"
    })
  ];

  const FEUD_PACKS = Object.freeze([
    ...BASE_FEUD_PACKS,
    ...EXTERNAL_CROWD_PACKS.map((entry) => Object.freeze({ ...entry.pack }))
  ]);

  const VALID_PACK_IDS = new Set(FEUD_PACKS.filter((p) => p.id !== "all").map((p) => p.id));

  /** @type {Array<{ id: string, pack: string, question: string, answers: Array<{ text: string, points: number }> }>} */
  const BUILTIN_FEUD_QUESTIONS = Object.freeze([
    /* ===== 1) daily_life — حياة يومية ومواقف أردنية وعربية (5 أسئلة) ===== */
    {
      id: "feud-dl-01",
      pack: "daily_life",
      question: "شيء تبحث عنه فوراً في جيبك أو حقيبتك قبل الخروج من البيت؟",
      answers: [
        { text: "الموبايل / التلفون", points: 36 },
        { text: "المفاتيح", points: 24 },
        { text: "المحفظة / الفلوس", points: 18 },
        { text: "النظارة الشمسية", points: 10 },
        { text: "السماعات / الشاحن", points: 7 },
        { text: "الهوية / رخصة القيادة", points: 5 }
      ]
    },
    {
      id: "feud-dl-02",
      pack: "daily_life",
      question: "أكثر شيء يزعج السائقين في شوارع الأردن والوطن العربي؟",
      answers: [
        { text: "استخدام الموبايل أثناء القيادة", points: 30 },
        { text: "عدم استخدام الغماز (الإشارة)", points: 24 },
        { text: "الزمور المستمر في الأزمة", points: 18 },
        { text: "الوقوف المزدوج وإغلاق الطريق", points: 14 },
        { text: "الضوء العالي بالليل", points: 9 },
        { text: "القيادة البطيئة على المسرب السريع", points: 5 }
      ]
    },
    {
      id: "feud-dl-03",
      pack: "daily_life",
      question: "أول شيء تفعله عندما ينقطع الإنترنت في البيت فجأة؟",
      answers: [
        { text: "تطفي الراوتر وتشغّله", points: 42 },
        { text: "تشغّل بيانات الهاتف (4G/5G)", points: 24 },
        { text: "تسأل أهلك: النت فاصل عندكم؟", points: 16 },
        { text: "تتصل بشركة الاتصالات", points: 11 },
        { text: "تقعد مع العيلة أو تنام", points: 7 }
      ]
    },
    {
      id: "feud-dl-04",
      pack: "daily_life",
      question: "شيء لا ينساه المسافر أبداً في حقيبة السفر؟",
      answers: [
        { text: "جواز السفر والأوراق", points: 34 },
        { text: "الملابس والأحذية", points: 26 },
        { text: "شاحن وباور بانك", points: 18 },
        { text: "أدوية وعطر وفرشاة أسنان", points: 12 },
        { text: "سماعات ووسادة رقبة", points: 10 }
      ]
    },
    {
      id: "feud-dl-05",
      pack: "daily_life",
      question: "أول شيء تشتريه لو ربحت مليون دينار غداً؟",
      answers: [
        { text: "بيت / فيلا", points: 38 },
        { text: "سيارة فخمة", points: 25 },
        { text: "سفر حول العالم", points: 16 },
        { text: "مشروع / استثمار", points: 12 },
        { text: "سداد الديون ومساعدة الأهل", points: 9 }
      ]
    },

    /* ===== 2) food_kitchen — أكل ومطبخ (5 أسئلة) ===== */
    {
      id: "feud-fk-01",
      pack: "food_kitchen",
      question: "شيء لا تخلو منه سفرة الغداء يوم الجمعة في البيوت الأردنية والعربية؟",
      answers: [
        { text: "منسف", points: 40 },
        { text: "مقلوبة", points: 22 },
        { text: "مشاوي", points: 14 },
        { text: "ورق عنب / محاشي", points: 11 },
        { text: "لبن وسلطة", points: 8 },
        { text: "كبسة / مندي", points: 5 }
      ]
    },
    {
      id: "feud-fk-02",
      pack: "food_kitchen",
      question: "أشهر أكلة سريعة يطلبها الشباب في سهرات آخر الليل؟",
      answers: [
        { text: "شاورما", points: 38 },
        { text: "برغر", points: 23 },
        { text: "بيتزا", points: 17 },
        { text: "فلافل وحمص", points: 10 },
        { text: "بروستد / دجاج مقلي", points: 7 },
        { text: "سناكات / بطاطا مقلية", points: 5 }
      ]
    },
    {
      id: "feud-fk-03",
      pack: "food_kitchen",
      question: "أشهر فطور صباحي يوم الجمعة أو السبت؟",
      answers: [
        { text: "حمص وفول وفلافل", points: 44 },
        { text: "بيض ومقالي", points: 20 },
        { text: "لبنة وزيت وزعتر", points: 16 },
        { text: "مناقيش ومعجنات", points: 12 },
        { text: "جبنة وشاي ساخن", points: 8 }
      ]
    },
    {
      id: "feud-fk-04",
      pack: "food_kitchen",
      question: "أشهر مشروب يطلبه الناس في الكافيهات والمقاهي؟",
      answers: [
        { text: "قهوة تركية", points: 32 },
        { text: "آيس لاتيه / قهوة باردة", points: 26 },
        { text: "شاي بالنعنع", points: 18 },
        { text: "كابتشينو / أمريكانو", points: 14 },
        { text: "عصير ليمون ونعنع", points: 10 }
      ]
    },
    {
      id: "feud-fk-05",
      pack: "food_kitchen",
      question: "طبق أو مشروب لا يغيب عن سفرة رمضان؟",
      answers: [
        { text: "التمر والماء", points: 34 },
        { text: "القطايف", points: 24 },
        { text: "السمبوسك / الكبة", points: 17 },
        { text: "شوربة العدس", points: 14 },
        { text: "قمر الدين / تمر هندي", points: 11 }
      ]
    },

    /* ===== 3) habits_awkward — مواقف محرجة وعادات (5 أسئلة) ===== */
    {
      id: "feud-ha-01",
      pack: "habits_awkward",
      question: "عذر مشهور يقوله الشخص عندما يتأخر عن الموعد أو الدوام؟",
      answers: [
        { text: "أزمة السير / الشوارع مسكّرة", points: 36 },
        { text: "ما رن المنبّه / راحت عليّ نومة", points: 24 },
        { text: "السيارة تعطّلت / البنزين خلص", points: 15 },
        { text: "كان عندي ظرف طارئ بالبيت", points: 12 },
        { text: "أنا على الطريق (وهو لسا بالبيت)", points: 8 },
        { text: "المواصلات تأخرت", points: 5 }
      ]
    },
    {
      id: "feud-ha-02",
      pack: "habits_awkward",
      question: "موقف محرج يحصل معك في الأماكن العامة أو المول؟",
      answers: [
        { text: "تتعرقل أو تقع قدام الناس", points: 34 },
        { text: "تسلّم على شخص وتكتشف أنه ما بعرفك", points: 24 },
        { text: "تنسى المحفظة أو البطاقة ترفض عند الكاشير", points: 18 },
        { text: "تخبط بباب زجاج شفاف", points: 13 },
        { text: "تنسى اسم شخص قديم قابلك بحماس", points: 11 }
      ]
    },
    {
      id: "feud-ha-03",
      pack: "habits_awkward",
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
      id: "feud-ha-04",
      pack: "habits_awkward",
      question: "شيء يفعله الشخص عندما لا يستطيع النوم ليلاً؟",
      answers: [
        { text: "يتصفح الموبايل", points: 42 },
        { text: "يتقلّب في السرير ويفكّر", points: 23 },
        { text: "يقوم يأكل أو يشرب ماء", points: 16 },
        { text: "يشاهد فيلم أو يوتيوب", points: 12 },
        { text: "يقرأ أذكار أو كتاب", points: 7 }
      ]
    },
    {
      id: "feud-ha-05",
      pack: "habits_awkward",
      question: "شيء يشتريه الشخص من السوبرماركت رغم أنه لم يكن في القائمة؟",
      answers: [
        { text: "شيبس ومكسرات", points: 34 },
        { text: "شوكولاتة وبسكويت", points: 27 },
        { text: "مشروبات غازية / عصائر", points: 17 },
        { text: "بوظة / آيس كريم", points: 13 },
        { text: "علكة عند الكاشير", points: 9 }
      ]
    },

    /* ===== 4) family_challenge — تحدي العائلة (5 أسئلة) ===== */
    {
      id: "feud-fc-01",
      pack: "family_challenge",
      question: "جملة مشهورة تقولها الأم العربية لأولادها كل يوم؟",
      answers: [
        { text: "اترك التلفون من إيدك!", points: 34 },
        { text: "رتّب غرفتك / ضب أغراضك", points: 23 },
        { text: "البس جاكيت الجو برد", points: 16 },
        { text: "قوم ادرس / عليك امتحان", points: 14 },
        { text: "الأكل جاهز تعالوا كلوا", points: 8 },
        { text: "طفي الضو وراك!", points: 5 }
      ]
    },
    {
      id: "feud-fc-02",
      pack: "family_challenge",
      question: "أشهر هدية يأخذها الشخص عند زيارة صديق أو قريب؟",
      answers: [
        { text: "حلويات / كنافة أو بقلاوة", points: 42 },
        { text: "شوكولاتة", points: 24 },
        { text: "قهوة أو شاي فاخر", points: 14 },
        { text: "باقة ورد", points: 12 },
        { text: "عطر أو فواكه", points: 8 }
      ]
    },
    {
      id: "feud-fc-03",
      pack: "family_challenge",
      question: "مكان تذهب إليه العائلة الأردنية في عطلة نهاية الأسبوع؟",
      answers: [
        { text: "المول / السوق", points: 31 },
        { text: "الحدائق أو الغابات (الشواء)", points: 26 },
        { text: "بيت الجد / الأهل", points: 21 },
        { text: "العقبة أو البحر الميت", points: 13 },
        { text: "مطعم أو كافيه", points: 9 }
      ]
    },
    {
      id: "feud-fc-04",
      pack: "family_challenge",
      question: "أكثر شيء يضيع داخل البيت ولا تجده إلا عندما لا تحتاجه؟",
      answers: [
        { text: "ريموت التلفزيون", points: 36 },
        { text: "المفاتيح", points: 25 },
        { text: "الشاحن", points: 18 },
        { text: "فردة الجرابات", points: 12 },
        { text: "النظارة", points: 9 }
      ]
    },
    {
      id: "feud-fc-05",
      pack: "family_challenge",
      question: "شيء لا يمكن الاستغناء عنه في رحلة شواء عائلية (باربكيو)؟",
      answers: [
        { text: "الفحم والمنقل", points: 36 },
        { text: "اللحمة والدجاج", points: 28 },
        { text: "إبريق الشاي على الحطب", points: 16 },
        { text: "الخبز والمقبلات", points: 12 },
        { text: "الكراسي والفرشة", points: 8 }
      ]
    }
  ]);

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
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, " ")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function matchAnswer(question, rawInput) {
    if (!question || !Array.isArray(question.answers)) return -1;
    const qNorm = normalizeArabicForMatch(rawInput);
    if (!qNorm) return -1;
    for (let i = 0; i < question.answers.length; i++) {
      const ans = question.answers[i];
      const candidates = [ans.text, ...(Array.isArray(ans.aliases) ? ans.aliases : [])];
      for (let j = 0; j < candidates.length; j++) {
        const cNorm = normalizeArabicForMatch(candidates[j]);
        if (!cNorm) continue;
        if (cNorm === qNorm || (qNorm.length >= 3 && (cNorm.includes(qNorm) || qNorm.includes(cNorm)))) {
          return i;
        }
      }
    }
    return -1;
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

  function getAllQuestions() {
    const byId = new Map();
    const pushList = (list) => {
      (Array.isArray(list) ? list : []).forEach((q) => {
        if (!isValidFeudQuestion(q)) return;
        if (byId.has(q.id)) return;
        byId.set(q.id, {
          id: q.id,
          pack: normalizePackId(q.pack),
          source: q.source || "builtin",
          question: q.question,
          answers: q.answers.map((a) => ({
            text: a.text,
            points: Number(a.points) || 0,
            aliases: Array.isArray(a.aliases) ? a.aliases.slice() : []
          }))
        });
      });
    };
    // الأولوية: أسئلة تصويت الجمهور المنشورة + أسئلة Google Sheets + الحزم الموسّعة + البنك المدمج
    pushList(dynamicFirebaseQuestions);
    pushList(dynamicSheetQuestions);
    EXTERNAL_CROWD_PACKS.forEach((entry) => pushList(entry.questions));
    pushList(BUILTIN_FEUD_QUESTIONS);
    return Array.from(byId.values());
  }

  function getQuestionsByPack(packId = "all") {
    const all = getAllQuestions();
    if (!packId || packId === "all") return all;
    const norm = normalizePackId(packId);
    const filtered = all.filter((q) => q.pack === norm);
    return filtered.length > 0 ? filtered : all;
  }

  function getPackList() {
    const all = getAllQuestions();
    return FEUD_PACKS.map((p) => ({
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
      fastMoneyTotal: FAST_MONEY_QUESTIONS.length,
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
    const all = FAST_MONEY_QUESTIONS.map((q) => ({
      id: q.id,
      question: q.question,
      answers: q.answers.map((a) => ({ text: a.text, points: Number(a.points) || 0 }))
    }));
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
    FEUD_PACKS,
    BUILTIN_FEUD_QUESTIONS,
    FAST_MONEY_QUESTIONS,
    normalizePackId,
    matchAnswer,
    parseFeudCsv,
    syncFromGoogleSheets,
    syncFromFirebaseBank,
    addCustomBankQuestion,
    getAllQuestions,
    getQuestionsByPack,
    getPackList,
    loadPlayedIds,
    markQuestionPlayed,
    markFastMoneyPlayed,
    resetPlayedHistory,
    getStats,
    drawQuestionsForMatch,
    drawFastMoneyQuestions
  };
})();
