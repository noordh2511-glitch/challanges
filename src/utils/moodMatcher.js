/**
 * مرشد السهرة السريع بضغطتين — «محتار شو تلعب؟» (Phase I5 — 2-Tap Mood Matcher)
 * - محرك ترشيح نقي (Pure Module) يغطي 4 فئات للعدد × 4 أجواء للسهرة = 16 توليفة مدروسة
 * - يعيد لكل توليفة { primary, secondary } بدون تكرار، وبأهداف إطلاق حقيقية وموثقة في المنصة فقط:
 *   * daily         -> window.TaaleelahDailyChallenge.open()
 *   * olympiad      -> window.TaaleelahOlympiad.open()
 *   * seen-jeem-pack -> إطلاق سين جيم بحزمة موثقة (family-night | friends-night | sports-cinema | brain-masters)
 *   * mode-btn      -> إطلاق الطور عبر معرف زر الهب الحقيقي (#btn-launch-*)
 */
(function (global) {
  "use strict";

  const GROUP_SIZES = Object.freeze([
    Object.freeze({
      id: "solo",
      label: "لحالي",
      sublabel: "لاعب واحد",
      icon: "user"
    }),
    Object.freeze({
      id: "duo",
      label: "ثنائي أو ثلاثي",
      sublabel: "2–3 لاعبين",
      icon: "users"
    }),
    Object.freeze({
      id: "squad",
      label: "شلّة أو عائلة",
      sublabel: "4–6 لاعبين",
      icon: "flame"
    }),
    Object.freeze({
      id: "crowd",
      label: "لمّة كبيرة",
      sublabel: "7+ لاعبين",
      icon: "crown"
    })
  ]);

  const MOODS = Object.freeze([
    Object.freeze({
      id: "brain",
      label: "ثقافة وتحدي عقول",
      sublabel: "معلومات وألغاز وتركيز",
      icon: "brain"
    }),
    Object.freeze({
      id: "laugh",
      label: "ضحك وحركة وتمثيل",
      sublabel: "عفوية وتفاعل ومرح",
      icon: "drama"
    }),
    Object.freeze({
      id: "mystery",
      label: "غموض وكشف كذب",
      sublabel: "تحقيق وخداع وتصويت",
      icon: "mask"
    }),
    Object.freeze({
      id: "fast",
      label: "حماس وسرعة وتنافس",
      sublabel: "وقت ضيّق وسباق نقاط",
      icon: "zap"
    })
  ]);

  const VALID_ACTION_TYPES = Object.freeze([
    "daily",
    "olympiad",
    "seen-jeem-pack",
    "mode-btn"
  ]);

  const VALID_PACK_IDS = Object.freeze([
    "family-night",
    "friends-night",
    "sports-cinema",
    "brain-masters"
  ]);

  const VALID_MODE_BUTTON_IDS = Object.freeze([
    "btn-launch-mafia",
    "btn-launch-bara-salfa",
    "btn-launch-charades-mode",
    "btn-launch-family-feud",
    "btn-launch-blitz-mode",
    "btn-launch-quiz-race",
    "btn-launch-audio-challenge",
    "btn-launch-tournament"
  ]);

  function rec(id, title, subtitle, reason, badge, icon, actionType, actionPayload) {
    return Object.freeze({
      id,
      title,
      subtitle,
      reason,
      badge,
      icon,
      actionType,
      actionPayload
    });
  }

  /**
   * مصفوفة التوليفات الكاملة: 4 فئات للعدد × 4 أجواء = 16 توليفة متوازنة
   */
  const MATRIX = Object.freeze({
    solo: Object.freeze({
      brain: Object.freeze({
        primary: rec(
          "solo-brain-daily",
          "التحدي اليومي",
          "5 أسئلة موحّدة في دقيقة واحدة",
          "تحدّي فردي سريع وموحّد يومياً مع تتبّع سلسلتك اليومية بدون الحاجة لفرق.",
          "مثالي للفردي",
          "calendar",
          "daily",
          "daily"
        ),
        secondary: rec(
          "solo-brain-blitz",
          "جولة البرق 60 ثانية",
          "أكبر عدد إجابات متتالية قبل انتهاء الوقت",
          "اختبر سرعة بديهتك ومعلوماتك العامة بضغط وقت ممتع في جولة سريعة.",
          "سرعة وتركيز",
          "zap",
          "mode-btn",
          "btn-launch-blitz-mode"
        )
      }),
      laugh: Object.freeze({
        primary: rec(
          "solo-laugh-audio",
          "تحدي الصوت",
          "خمّن المقاطع الصوتية والنغمات المألوفة",
          "جو خفيف وممتع تختبر فيه ذاكرتك السمعية مع مقاطع متنوعة بدون تعقيد.",
          "تسلية خفيفة",
          "music",
          "mode-btn",
          "btn-launch-audio-challenge"
        ),
        secondary: rec(
          "solo-laugh-sports-cinema",
          "سين جيم — حزمة «كورة وفن»",
          "6 فئات جاهزة في السينما والمسلسلات والرياضة",
          "أسئلة ترفيهية خفيفة وممتعة في الفن والأفلام والرياضة تنطلق بضغطة واحدة.",
          "حزمة جاهزة",
          "trophy",
          "seen-jeem-pack",
          "sports-cinema"
        )
      }),
      mystery: Object.freeze({
        primary: rec(
          "solo-mystery-brain-masters",
          "سين جيم — حزمة «تحدي الأذكياء»",
          "ألغاز وعلوم وتحديات بصرية مختارة",
          "تركّز على الألغاز والتحليل وكشف التفاصيل المخفية في لوحة متكاملة.",
          "ألغاز وتحليل",
          "brain",
          "seen-jeem-pack",
          "brain-masters"
        ),
        secondary: rec(
          "solo-mystery-daily",
          "التحدي اليومي",
          "5 أسئلة متدرجة الصعوبة في دقيقة",
          "جولة مركّزة تختبر حدسك وذكاءك قبل أن ينفد العدّاد.",
          "تحدي اليوم",
          "calendar",
          "daily",
          "daily"
        )
      }),
      fast: Object.freeze({
        primary: rec(
          "solo-fast-blitz",
          "جولة البرق",
          "سباق مع الساعة وإجابات متتالية",
          "أسرع طور على المنصة — 60 ثانية من الحماس المتواصل وكسر الأرقام.",
          "إيقاع سريع",
          "zap",
          "mode-btn",
          "btn-launch-blitz-mode"
        ),
        secondary: rec(
          "solo-fast-daily",
          "التحدي اليومي",
          "5 أسئلة خاطفة بوقت محدد لكل سؤال",
          "تحدّي يومي سريع الإيقاع يمنحك جرعة حماس فورية في دقيقة واحدة.",
          "دقيقة واحدة",
          "calendar",
          "daily",
          "daily"
        )
      })
    }),

    duo: Object.freeze({
      brain: Object.freeze({
        primary: rec(
          "duo-brain-masters",
          "سين جيم — حزمة «تحدي الأذكياء»",
          "علوم • ألغاز • تاريخ وبصريات",
          "مواجهة ثقافية مباشرة بـ 6 فئات مختارة تنطلق فوراً بين لاعبين أو ثلاثة.",
          "ترشيح مثالي",
          "brain",
          "seen-jeem-pack",
          "brain-masters"
        ),
        secondary: rec(
          "duo-brain-audio",
          "تحدي الصوت",
          "خمّن المقطع الصوتي وتحدّى خصمك",
          "تجربة سمعية ممتعة تختبر سرعة التعرّف على الأصوات والمقاطع.",
          "تحدي سمعي",
          "music",
          "mode-btn",
          "btn-launch-audio-challenge"
        )
      }),
      laugh: Object.freeze({
        primary: rec(
          "duo-laugh-friends-night",
          "سين جيم — حزمة «سهرة شباب»",
          "كورة • أفلام • ألغاز وتحديات",
          "خليط خفيف ومرح من الأفلام والألغاز والترفيه يناسب ثنائي أو ثلاثي.",
          "جو ممتع",
          "flame",
          "seen-jeem-pack",
          "friends-night"
        ),
        secondary: rec(
          "duo-laugh-charades",
          "من غير كلام",
          "التمثيل الصامت وتخمين الكلمات",
          "لحظات ضحك مضمونة بحركة وتمثيل سريع حتى مع عدد قليل من اللاعبين.",
          "تمثيل وضحك",
          "drama",
          "mode-btn",
          "btn-launch-charades-mode"
        )
      }),
      mystery: Object.freeze({
        primary: rec(
          "duo-mystery-bara-salfa",
          "برا السالفة",
          "اكشف المتسلّل بينكم بجهاز واحد أو بالهواتف",
          "مثالية من 3 لاعبين وتعتمد على الأسئلة الذكية والتمويه وكشف الكذب.",
          "مكر وتضليل",
          "detective",
          "mode-btn",
          "btn-launch-bara-salfa"
        ),
        secondary: rec(
          "duo-mystery-brain-masters",
          "سين جيم — حزمة «تحدي الأذكياء»",
          "ألغاز وتحديات بصرية وذكاء",
          "خيار رائع إذا كنتم شخصين وتفضّلون الألغاز والاستنتاج المباشر.",
          "استنتاج وذكاء",
          "brain",
          "seen-jeem-pack",
          "brain-masters"
        )
      }),
      fast: Object.freeze({
        primary: rec(
          "duo-fast-blitz",
          "جولة البرق",
          "تحدي السرعة والإجابات المتتالية",
          "مواجهة رأس برأس سريعة الإيقاع تشعل الحماس من أول ثانية.",
          "مواجهة سريعة",
          "zap",
          "mode-btn",
          "btn-launch-blitz-mode"
        ),
        secondary: rec(
          "duo-fast-sports-cinema",
          "سين جيم — حزمة «كورة وفن»",
          "كرة قدم • رياضة • سينما ومسلسلات",
          "لوحة سريعة الإعداد جاهزة لمباراة حماسية ومباشرة بين شخصين أو ثلاثة.",
          "تنافس فوري",
          "trophy",
          "seen-jeem-pack",
          "sports-cinema"
        )
      })
    }),

    squad: Object.freeze({
      brain: Object.freeze({
        primary: rec(
          "squad-brain-family-night",
          "سين جيم — حزمة «جمعة عائلية»",
          "أردن • إسلاميات • ثقافة ودراما",
          "تجمع العائلة والشلّة على 6 فئات متنوعة ومتوازنة تناسب جميع الأعمار.",
          "الأكثر شعبية",
          "users",
          "seen-jeem-pack",
          "family-night"
        ),
        secondary: rec(
          "squad-brain-olympiad",
          "أولمبياد تعليلة",
          "سهرة 3 ألعاب متتالية بسكور واحد",
          "تجمع التحدي الثقافي وتحدي الجمهور وجولة البرق بإعداد فرق واحد.",
          "سهرة 3 أشواط",
          "trophy",
          "olympiad",
          "olympiad"
        )
      }),
      laugh: Object.freeze({
        primary: rec(
          "squad-laugh-charades",
          "من غير كلام",
          "التمثيل الصامت وتخمين الكلمات",
          "حركة وتمثيل وتخمين صامت يملأ المجلس ضحكاً من أول جولة.",
          "ضحك مضمون",
          "drama",
          "mode-btn",
          "btn-launch-charades-mode"
        ),
        secondary: rec(
          "squad-laugh-family-feud",
          "تحدي الجمهور",
          "أشهر إجابات الناس مع جرس ومواجهة وسرقة",
          "توقعات طريفة ومفاجآت ممتعة بين فريقين مع نظام الأخطاء والسرقة.",
          "تفاعل عالٍ",
          "mic",
          "mode-btn",
          "btn-launch-family-feud"
        )
      }),
      mystery: Object.freeze({
        primary: rec(
          "squad-mystery-mafia",
          "المافيا بالراوي الذكي",
          "أدوار سرية بالهواتف مع ليل ونهار وتصويت",
          "العدد المثالي لتصاعد الشكوك والتحقيق والاتهامات المشوّقة بالهواتف.",
          "غموض وإثارة",
          "mask",
          "mode-btn",
          "btn-launch-mafia"
        ),
        secondary: rec(
          "squad-mystery-bara-salfa",
          "برا السالفة",
          "اكشف المتسلّل بينكم بجهاز واحد أو بالهواتف",
          "جولات أخف وأسرع بأسئلة ذكية ومراوغة مضحكة تناسب أي شلّة.",
          "خفيفة وسريعة",
          "detective",
          "mode-btn",
          "btn-launch-bara-salfa"
        )
      }),
      fast: Object.freeze({
        primary: rec(
          "squad-fast-family-feud",
          "تحدي الجمهور",
          "أشهر إجابات الجمهور مع مضاعفات ×2 و×3",
          "مواجهة فرق مشتعلة بالجرس وسرقة النقاط حتى اللحظة الأخيرة.",
          "جرس ومواجهة",
          "mic",
          "mode-btn",
          "btn-launch-family-feud"
        ),
        secondary: rec(
          "squad-fast-quiz-race",
          "تحدي الكل",
          "سباق اختيار من متعدد للجميع بهواتفهم عبر QR",
          "يمسح الكل رمز QR ويتسابقون في وقت واحد على نقاط السرعة ومنصة التتويج.",
          "سباق بالهواتف",
          "flag",
          "mode-btn",
          "btn-launch-quiz-race"
        )
      })
    }),

    crowd: Object.freeze({
      brain: Object.freeze({
        primary: rec(
          "crowd-brain-quiz-race",
          "تحدي الكل",
          "سباق معلومات للجميع بهواتفهم عبر QR (حتى 30 لاعب)",
          "يشارك الجميع في نفس اللحظة بدون انتظار أدوار — مثالي للمّات الكبيرة.",
          "حتى 30 لاعب",
          "flag",
          "mode-btn",
          "btn-launch-quiz-race"
        ),
        secondary: rec(
          "crowd-brain-friends-night",
          "سين جيم — حزمة «سهرة شباب»",
          "قسّموا اللمّة إلى فرق وانطلقوا على اللوحة",
          "حزمة منوّعة من الكورة والأفلام والألغاز تشعل التشجيع بين فرق اللمّة.",
          "فرق متنافسة",
          "flame",
          "seen-jeem-pack",
          "friends-night"
        )
      }),
      laugh: Object.freeze({
        primary: rec(
          "crowd-laugh-family-feud",
          "تحدي الجمهور",
          "تخمين أشهر إجابات الناس بأجواء برامج المسابقات",
          "تُشرك كامل المجلس في التخمين والضحك مع الجرس والمواجهة والسرقة.",
          "أجواء استوديو",
          "mic",
          "mode-btn",
          "btn-launch-family-feud"
        ),
        secondary: rec(
          "crowd-laugh-charades",
          "من غير كلام",
          "تمثيل صامت جماعي وتخمين بأقصى سرعة",
          "كلما كبر العدد زادت الحماسة والضحك والمواقف الطريفة في التمثيل.",
          "تفاعل جماعي",
          "drama",
          "mode-btn",
          "btn-launch-charades-mode"
        )
      }),
      mystery: Object.freeze({
        primary: rec(
          "crowd-mystery-mafia",
          "المافيا بالراوي الذكي",
          "حتى 16 لاعب بأدوار سرية بالهواتف",
          "مع اللمّة الكبيرة تتصاعد التحالفات والشكوك ويبرز دور المحقق والطبيب.",
          "الأقوى للكبار",
          "mask",
          "mode-btn",
          "btn-launch-mafia"
        ),
        secondary: rec(
          "crowd-mystery-bara-salfa",
          "برا السالفة",
          "تمويه وذكاء في كشف من خارج السالفة (حتى 12 لاعب)",
          "بديل أخف وأسرع للغموض والاتهامات الجماعية المضحكة بدون تجهيز طويل.",
          "حتى 12 لاعب",
          "detective",
          "mode-btn",
          "btn-launch-bara-salfa"
        )
      }),
      fast: Object.freeze({
        primary: rec(
          "crowd-fast-olympiad",
          "أولمبياد تعليلة",
          "سهرة 3 ألعاب متتالية بسكور واحد",
          "أضخم تجربة تنافسية للمّة الكبيرة: التحدي الثقافي + تحدي الجمهور + برق ×2.",
          "بطولة السهرة",
          "trophy",
          "olympiad",
          "olympiad"
        ),
        secondary: rec(
          "crowd-fast-tournament",
          "نظام البطولة",
          "خروج المغلوب أو دوري نقاط حتى التتويج",
          "ينظّم 4 إلى 16 فريقاً في جدول تصفيات احترافي مع عرض التلفزيون.",
          "دوري وتصفيات",
          "crown",
          "mode-btn",
          "btn-launch-tournament"
        )
      })
    })
  });

  function normalizeId(raw) {
    return typeof raw === "string" ? raw.trim().toLowerCase() : "";
  }

  function getGroupSizeMeta(id) {
    const clean = normalizeId(id);
    return GROUP_SIZES.find((item) => item.id === clean) || null;
  }

  function getMoodMeta(id) {
    const clean = normalizeId(id);
    return MOODS.find((item) => item.id === clean) || null;
  }

  function getRecommendation(groupSize, mood) {
    const g = normalizeId(groupSize);
    const m = normalizeId(mood);
    const row = MATRIX[g];
    if (!row || !row[m]) return null;
    const entry = row[m];
    return {
      groupSize: g,
      mood: m,
      primary: entry.primary,
      secondary: entry.secondary
    };
  }

  function getAllCombinations() {
    const list = [];
    for (let i = 0; i < GROUP_SIZES.length; i++) {
      const g = GROUP_SIZES[i].id;
      for (let j = 0; j < MOODS.length; j++) {
        const m = MOODS[j].id;
        const resolved = getRecommendation(g, m);
        if (resolved) list.push(resolved);
      }
    }
    return list;
  }

  const api = Object.freeze({
    GROUP_SIZES,
    MOODS,
    VALID_ACTION_TYPES,
    VALID_PACK_IDS,
    VALID_MODE_BUTTON_IDS,
    getGroupSizeMeta,
    getMoodMeta,
    getRecommendation,
    getAllCombinations
  });

  global.TaaleelahMoodMatcher = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
