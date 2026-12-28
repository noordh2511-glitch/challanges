/**
 * مولّد بطاقة «تعليلة Wrapped — بطاقة الـ DNA المعرفي» العمودية 9:16 (1080×1920)
 * - يحلّل أرشيف المباريات (SeenJeemArchiveStore) وإحصائيات التحدي اليومي (TaaleelahDailyChallenge)
 *   لتوليد رادار معرفي سداسي (Hexagon Radar Chart) عبر 6 محاور ثابتة + لقب ذكي ساخر.
 * - يرسم بطاقة عالية الدقة 1080×1920 عبر HTML5 Canvas بهوية Editorial Dark Studio
 *   مع احترام مناطق الأمان للستوري (فراغ علوي ~180px وسفلي ~200px) وبدون أي توهج نيون أو إيموجي.
 * - يصدّر window.TaaleelahDnaCard.
 */
(function (global) {
  "use strict";

  const WIDTH = 1080;
  const HEIGHT = 1920;
  const FONT_FAMILY = '"Cairo", "Segoe UI", Tahoma, Arial, sans-serif';

  const PALETTE = Object.freeze({
    bgTop: "#0B0F1A",
    bgMid: "#0E1422",
    bgBot: "#131929",
    cardBg: "#131929",
    cardElevated: "#182034",
    cardBorder: "rgba(255, 255, 255, 0.09)",
    cardBorderStrong: "rgba(255, 255, 255, 0.16)",
    gold: "#F59E0B",
    goldLight: "#FCD34D",
    goldSoftFill: "rgba(245, 158, 11, 0.28)",
    goldPillBg: "rgba(245, 158, 11, 0.12)",
    goldPillBorder: "rgba(252, 211, 77, 0.38)",
    textPrimary: "#F8FAFC",
    textSecondary: "#CBD5E1",
    textMuted: "#94A3B8",
    gridLine: "rgba(255, 255, 255, 0.09)",
    gridLineOuter: "rgba(255, 255, 255, 0.17)",
    subtleBgGrid: "rgba(255, 255, 255, 0.024)"
  });

  const AXES = Object.freeze([
    {
      id: "sports",
      label: "الكرة والرياضة",
      shortLabel: "الكرة والرياضة",
      keywords: [
        "كره", "كوره", "رياضه", "رياضي", "دوري", "نادي", "انديه", "منتخب",
        "مونديال", "كاس العالم", "ملاعب", "ملعب", "هدف", "اهداف", "سله",
        "تنس", "اولمبياد", "فيفا", "برشلونه", "ريال", "ليفربول", "ميسي",
        "رونالدو", "ابطال اوروبا", "بطوله", "بطولات", "مصارعه", "سباق",
        "فورمولا", "القدم", "الملاعب", "كروي", "football", "soccer", "sport"
      ]
    },
    {
      id: "drama",
      label: "الدراما والسينما",
      shortLabel: "الدراما والسينما",
      keywords: [
        "فيلم", "افلام", "مسلسل", "مسلسلات", "دراما", "سينما", "ممثل",
        "ممثلين", "تمثيل", "كوميديا", "مسرح", "اغاني", "اغنيه", "موسيقي",
        "موسيقى", "طرب", "غناء", "فن", "فنون", "اوسكار", "هوليوود",
        "ديزني", "كرتون", "انمي", "انميشن", "مشهد", "مشاهد", "شاشه",
        "تلفزيون", "برامج", "باب الحاره", "مرايا", "من غير كلام", "صوت",
        "cinema", "drama", "movie", "music"
      ]
    },
    {
      id: "jordan",
      label: "الأردن والتراث",
      shortLabel: "الأردن والتراث",
      keywords: [
        "اردن", "الاردن", "عمان", "نشامي", "نشامى", "باديه", "تراث",
        "بتراء", "البتراء", "جرش", "اربد", "كرك", "الكرك", "عقبه",
        "العقبه", "معان", "سلط", "السلط", "مادبا", "طفيله", "عجلون",
        "مفرق", "زرقاء", "لهجه", "امثال", "شعبيه", "شعبي", "منسف",
        "شماغ", "شامي", "بلاد الشام", "مجلس", "ديوان", "حكايا", "فلكلور",
        "عادات", "تقاليد", "اردنيه", "اردني", "jordan", "heritage"
      ]
    },
    {
      id: "culture",
      label: "ثقافة وتاريخ",
      shortLabel: "ثقافة وتاريخ",
      keywords: [
        "تاريخ", "جغرافيا", "دوله", "دول", "عاصمه", "عواصم", "اعلام",
        "اسلام", "اسلاميات", "دين", "ديني", "قران", "انبياء", "سيره",
        "ثقافه", "ثقافي", "معلومات عامه", "عامه", "ادب", "شعر", "لغه",
        "عربيه", "حضاره", "حضارات", "خرائط", "معالم", "سياسه", "اقتصاد",
        "قانون", "فلسفه", "موسوعه", "العالم", "قارات", "ملوك", "خلفاء",
        "history", "geography", "culture"
      ]
    },
    {
      id: "puzzles",
      label: "ألغاز وذكاء",
      shortLabel: "ألغاز وذكاء",
      keywords: [
        "لغز", "الغاز", "حزوره", "حزازير", "ذكاء", "تحقيق", "منطق",
        "رياضيات", "حساب", "ارقام", "شطرنج", "برا السالفه", "مافيا",
        "غموض", "اكتشف", "فكر", "عصف", "تشفير", "احجيه", "احاجي",
        "خدع", "دهاء", "بديهه", "تركيز", "ذاكره", "تحدي العقل", "تفكير",
        "برق", "puzzle", "riddle", "logic", "iq"
      ]
    },
    {
      id: "science",
      label: "علوم وتقنية",
      shortLabel: "علوم وتقنية",
      keywords: [
        "علم", "علوم", "علميه", "علمي", "طب", "صحه", "جسم الانسان",
        "تقنيه", "تكنولوجيا", "فضاء", "فلك", "كواكب", "فيزياء", "كيمياء",
        "احياء", "طبيعه", "حيوانات", "نباتات", "بيئه", "اختراع", "اختراعات",
        "ذكاء اصطناعي", "برمجه", "كمبيوتر", "حاسوب", "انترنت", "هندسه",
        "طاقه", "ذره", "علماء", "مختبر", "science", "tech", "space", "med"
      ]
    }
  ]);

  const PERSONA_MATRIX = Object.freeze({
    sports: {
      drama: "محلّل كروي محترف... بس ما يعرف أبطال المسلسلات!",
      jordan: "خبير الملاعب العالمية... بس يبيله جولة بتراث الأردن!",
      culture: "مجنون كورة وأرقام... بس التاريخ مش ملعبه!",
      puzzles: "هدّاف التحدي الأول... بس الألغاز بتوقفه تسلّل!",
      science: "موسوعة ملاعب... بس لا تسأله بالعلوم!"
    },
    drama: {
      sports: "ناقد سينمائي بالفطرة... بس الكورة مش ملعبه!",
      jordan: "عاشق الشاشة والنجوم... بس يحتاج جرعة تراث أردني!",
      culture: "بطل الدراما والفنون... بس الجغرافيا والتاريخ خارج النص!",
      puzzles: "حافظ كل مشهد وفيلم... بس الألغاز بتعمله بلوت تويست!",
      science: "موسوعة مسلسلات وأفلام... بس المعادلات العلمية خط أحمر!"
    },
    jordan: {
      sports: "حافظ عمان والنشامى عن ظهر قلب... بس الكورة مش ملعبه!",
      drama: "أستاذ التراث واللهجة... بس ما يتابع المسلسلات كثير!",
      culture: "موسوعة أردنية متنقّلة... بس خريطة العالم تحتاج مراجعة!",
      puzzles: "راعي المجلس والأصالة... بس الحزازير بتحتاج وقت!",
      science: "ابن البلد وخبير التراث... بس الفيزياء والفضاء مش شغله!"
    },
    culture: {
      sports: "موسوعة ثقافة وتاريخ... بس لا تسأله عن التسلّل!",
      drama: "مرجع تاريخي وجغرافي... بس السينما والدراما مش أولويته!",
      jordan: "جغرافي عالمي من الطراز الأول... بس تراث الديرة ينتظره!",
      puzzles: "قارئ نهم ومثقف شامل... بس الألغاز الخادعة بتفاجئه!",
      science: "عالم بالتاريخ والحضارات... بس المختبرات والعلوم مش ملعبه!"
    },
    puzzles: {
      sports: "وحش الألغاز والذكاء... بس الكورة مش ملعبه!",
      drama: "عقل تحليلي خطير... بس الدراما والأفلام خارج حساباته!",
      jordan: "عبقري الحزازير والمنطق... بس التراث الأردني يحتاج مراجعة!",
      culture: "قنّاص الألغاز السريعة... بس تواريخ الحضارات مش لعبته!",
      science: "مخّ شغّال بالألغاز... بس لا تختبره بالعلوم والتقنية!"
    },
    science: {
      sports: "عبقري علوم وتقنية... بس ما يفرّق بين التسلّل والركنية!",
      drama: "عالم مختبرات وفضاء... بس الدراما والسينما مش عالمه!",
      jordan: "مهندس المعرفة والتقنية... بس يبيله سهرة تراث أردني!",
      culture: "خبير علوم واكتشافات... بس التاريخ والجغرافيا مش اختصاصه!",
      puzzles: "موسوعة علمية متنقّلة... بس الحزازير الشعبية بتلخبطه!"
    }
  });

  const ALL_ROUNDER_TITLE = "موسوعة تعليلة الشاملة... ما في محور يوقف بوجهه!";
  const STARTER_PERSONA_TITLE = "مستكشف تعليلة — بصمتك المعرفية بانتظار أول جولة!";

  function normalizeArabic(text) {
    return String(text || "")
      .trim()
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0600-\u06FFa-z0-9\s]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function classifyCategoryToAxis(categoryName) {
    const clean = normalizeArabic(categoryName);
    if (!clean) return null;

    let bestAxisId = null;
    let bestScore = 0;

    for (let i = 0; i < AXES.length; i++) {
      const axis = AXES[i];
      let hits = 0;
      for (let k = 0; k < axis.keywords.length; k++) {
        const kw = normalizeArabic(axis.keywords[k]);
        if (!kw) continue;
        if (clean === kw) {
          hits += 4;
        } else if (clean.includes(kw)) {
          hits += kw.length >= 4 ? 2.5 : 1.5;
        }
      }
      if (hits > bestScore) {
        bestScore = hits;
        bestAxisId = axis.id;
      }
    }

    return bestScore > 0 ? bestAxisId : null;
  }

  function extractCategoryTexts(rec) {
    const texts = [];
    if (!rec || typeof rec !== "object") return texts;
    if (typeof rec.topCategory === "string" && rec.topCategory.trim()) {
      texts.push(rec.topCategory.trim());
    }
    if (typeof rec.categoryName === "string" && rec.categoryName.trim()) {
      texts.push(rec.categoryName.trim());
    }
    if (typeof rec.category === "string" && rec.category.trim()) {
      texts.push(rec.category.trim());
    }
    if (Array.isArray(rec.categories)) {
      rec.categories.forEach((c) => {
        if (typeof c === "string" && c.trim()) {
          texts.push(c.trim());
        } else if (c && typeof c === "object") {
          const name = c.categoryName || c.name || c.label || "";
          if (typeof name === "string" && name.trim()) texts.push(name.trim());
        }
      });
    }
    return texts;
  }

  function getPersonaTitle(topAxisId, weakAxisId, hasEnoughData, topScore, weakScore) {
    if (!hasEnoughData) return STARTER_PERSONA_TITLE;
    if (topScore >= 72 && weakScore >= 68 && topScore - weakScore <= 8) {
      return ALL_ROUNDER_TITLE;
    }
    const row = PERSONA_MATRIX[topAxisId];
    if (row && row[weakAxisId]) {
      return row[weakAxisId];
    }
    return "نجم سهرات تعليلة — أسلوب معرفي فريد!";
  }

  /**
   * دالة حساب البيانات النقية لبطاقة الـ DNA المعرفي
   * @param {{ archiveRecords?: Array<Object>, dailyStats?: Object, profile?: Object, playerStats?: Object }} input
   */
  function computeDnaProfile(input = {}) {
    const archiveRecords = Array.isArray(input.archiveRecords) ? input.archiveRecords : [];
    const dailyStats = input.dailyStats && typeof input.dailyStats === "object" ? input.dailyStats : {};
    const profile = input.profile && typeof input.profile === "object" ? input.profile : {};
    const playerStats = input.playerStats && typeof input.playerStats === "object" ? input.playerStats : {};

    const playerName =
      typeof profile.displayName === "string" && profile.displayName.trim()
        ? profile.displayName.trim().slice(0, 28)
        : "لاعب تعليلة";
    const playerTitle =
      typeof profile.title === "string" && profile.title.trim()
        ? profile.title.trim().slice(0, 26)
        : "";

    // جمع سجلات التحدي اليومي إن وُجدت
    const dailyHistoryEntries = [];
    if (dailyStats.history && typeof dailyStats.history === "object") {
      if (Array.isArray(dailyStats.history)) {
        dailyStats.history.forEach((entry) => {
          if (entry && typeof entry === "object") dailyHistoryEntries.push(entry);
        });
      } else {
        Object.keys(dailyStats.history).forEach((k) => {
          const entry = dailyStats.history[k];
          if (entry && typeof entry === "object") dailyHistoryEntries.push(entry);
        });
      }
    } else if (dailyStats.todayRecord && typeof dailyStats.todayRecord === "object") {
      dailyHistoryEntries.push(dailyStats.todayRecord);
    }

    const dailyPlayed = Math.max(
      0,
      Math.floor(Number(dailyStats.totalPlayed) || 0),
      dailyHistoryEntries.length
    );
    const bestStreak = Math.max(
      0,
      Math.floor(Number(dailyStats.bestStreak) || 0),
      Math.floor(Number(dailyStats.currentStreak) || 0)
    );
    const currentStreak = Math.max(0, Math.floor(Number(dailyStats.currentStreak) || 0));

    const totalMatches = archiveRecords.length;
    const hasEnoughData = totalMatches >= 1 || dailyPlayed >= 1;

    // تجميع النقاط الخام لكل محور من المحاور الستة
    const rawByAxis = {};
    const countByAxis = {};
    AXES.forEach((a) => {
      rawByAxis[a.id] = 0;
      countByAxis[a.id] = 0;
    });

    let topScore = 0;
    let totalWins = 0;
    let decidedMatches = 0;
    let accuracySum = 0;
    let accuracyCount = 0;

    const normalizedPlayerKey = normalizeArabic(playerName);

    archiveRecords.forEach((rec) => {
      if (!rec || typeof rec !== "object") return;

      const teams = Array.isArray(rec.teams) ? rec.teams : [];
      let matchMaxScore = Math.max(0, Math.round(Number(rec.score) || 0));
      let matchAccuracy = Number.isFinite(Number(rec.accuracy))
        ? Math.min(100, Math.max(0, Math.round(Number(rec.accuracy))))
        : null;

      teams.forEach((t) => {
        if (!t || typeof t !== "object") return;
        const sc = Math.max(0, Math.round(Number(t.score) || 0));
        if (sc > matchMaxScore) matchMaxScore = sc;
        if (Number.isFinite(Number(t.accuracy)) && Number(t.accuracy) > 0) {
          if (matchAccuracy === null) matchAccuracy = Number(t.accuracy);
          else matchAccuracy = Math.max(matchAccuracy, Number(t.accuracy));
        }
      });

      if (matchMaxScore > topScore) topScore = matchMaxScore;
      if (matchAccuracy !== null) {
        accuracySum += matchAccuracy;
        accuracyCount += 1;
      }

      // احتساب الفوز
      if (typeof rec.won === "boolean") {
        decidedMatches += 1;
        if (rec.won) totalWins += 1;
      } else if (!rec.isDraw && Array.isArray(rec.winnerNames) && rec.winnerNames.length > 0) {
        decidedMatches += 1;
        const matchedPlayerWinner =
          normalizedPlayerKey &&
          rec.winnerNames.some((w) => normalizeArabic(w) === normalizedPlayerKey);
        if (matchedPlayerWinner || teams.length <= 2) {
          // في الجولات المحلية الفردية/الثنائية يحتسب الأرشيف انتصاراً ما لم يكن هناك عدم تطابق صريح
          if (matchedPlayerWinner || !normalizedPlayerKey || normalizedPlayerKey === normalizeArabic("لاعب تعليلة")) {
            totalWins += 1;
          } else {
            // تحقق إن كان اسم اللاعب ضمن الفرق أم مجرد أسماء فرق عامة (مثل الفريق الأول/الثاني)
            const playerInTeams = teams.some((t) => normalizeArabic(t && t.name) === normalizedPlayerKey);
            if (!playerInTeams) totalWins += 1;
          }
        }
      } else if (rec.isDraw) {
        decidedMatches += 1;
      }

      // وزن الجولة بناءً على الأسئلة والدقة والفوز
      const questionsBonus = Math.min(0.45, (Math.max(0, Number(rec.totalQuestions) || 0) / 36) * 0.45);
      const accBonus = matchAccuracy !== null ? (matchAccuracy / 100) * 0.45 : 0.25;
      const roundWeight = 1 + questionsBonus + accBonus;

      const catTexts = extractCategoryTexts(rec);
      let matchedAnyCat = false;

      catTexts.forEach((catText, idx) => {
        const axisId = classifyCategoryToAxis(catText);
        if (axisId) {
          const factor = idx === 0 ? 1 : 0.65;
          rawByAxis[axisId] += roundWeight * factor;
          countByAxis[axisId] += 1;
          matchedAnyCat = true;
        }
      });

      if (!matchedAnyCat) {
        // إسقاط مرن حسب طور اللعبة عند عدم تحديد فئة صريحة
        const mode = String(rec.mode || "classic").toLowerCase();
        if (mode === "charades") {
          rawByAxis.drama += roundWeight * 0.75;
          countByAxis.drama += 1;
        } else if (mode === "blitz") {
          rawByAxis.puzzles += roundWeight * 0.55;
          rawByAxis.culture += roundWeight * 0.45;
          countByAxis.puzzles += 1;
        } else if (mode === "feud") {
          rawByAxis.culture += roundWeight * 0.55;
          rawByAxis.jordan += roundWeight * 0.45;
          countByAxis.culture += 1;
        } else {
          rawByAxis.culture += roundWeight * 0.65;
          countByAxis.culture += 1;
        }
      }
    });

    // دمج مساهمة التحدي اليومي
    let dailyScorePctSum = 0;
    let dailyScorePctCount = 0;
    dailyHistoryEntries.forEach((entry) => {
      const sc = Math.max(0, Number(entry.score) || 0);
      const tot = Math.max(1, Number(entry.total) || 5);
      const pct = Math.min(100, Math.round((sc / tot) * 100));
      dailyScorePctSum += pct;
      dailyScorePctCount += 1;
      accuracySum += pct;
      accuracyCount += 1;

      if (Array.isArray(entry.categories)) {
        entry.categories.forEach((cat) => {
          const axisId = classifyCategoryToAxis(cat);
          if (axisId) {
            rawByAxis[axisId] += 0.45;
            countByAxis[axisId] += 1;
          }
        });
      }
    });

    if (dailyPlayed > 0) {
      const dailyAvgRatio = dailyScorePctCount > 0 ? dailyScorePctSum / (dailyScorePctCount * 100) : 0.68;
      // مساهمة متوازنة لا تطغى على تصنيفات الأرشيف الصريحة
      const dailyContribution = Math.min(2.2, dailyPlayed * 0.32) * (0.65 + dailyAvgRatio * 0.55);
      const hasArchiveCategories = totalMatches > 0;
      const damp = hasArchiveCategories ? 0.35 : 1.0;
      rawByAxis.culture += dailyContribution * 0.58 * damp;
      rawByAxis.puzzles += dailyContribution * 0.42 * damp;
      if (bestStreak >= 3) {
        rawByAxis.puzzles += 0.25 * damp;
      }
    }

    // استكمال الإحصاءات العليا من playerStats عند توفرها
    const externalSessions = Math.max(0, Math.floor(Number(playerStats.totalSessions) || 0));
    const externalWins = Math.max(0, Math.floor(Number(playerStats.totalWins) || 0));
    const gamesObj = playerStats.games && typeof playerStats.games === "object" ? playerStats.games : {};
    const externalTopScore = Math.max(
      0,
      Number(gamesObj.seenJeem && gamesObj.seenJeem.topScore) || 0,
      Number(gamesObj.feud && gamesObj.feud.topScore) || 0,
      Number(gamesObj.blitz && gamesObj.blitz.topScore) || 0
    );
    if (externalTopScore > topScore) topScore = externalTopScore;

    const totalGames = Math.max(totalMatches + dailyPlayed, externalSessions);
    const effectiveWins = totalMatches > 0 ? totalWins : externalWins;
    const effectiveWinDenom = totalMatches > 0 ? Math.max(1, decidedMatches) : Math.max(0, externalSessions);
    const winRate =
      effectiveWinDenom > 0
        ? Math.min(100, Math.round((effectiveWins / effectiveWinDenom) * 100))
        : dailyScorePctCount > 0
          ? Math.round(dailyScorePctSum / dailyScorePctCount)
          : 0;
    const performanceRate =
      accuracyCount > 0
        ? Math.min(100, Math.round(accuracySum / accuracyCount))
        : winRate;

    // بناء درجات المحاور (0..100) مع حد أدنى بصري >= 20 عند وجود بيانات
    const starterScores = {
      sports: 46,
      drama: 42,
      jordan: 52,
      culture: 48,
      puzzles: 50,
      science: 44
    };

    const maxRaw = Math.max(0, ...AXES.map((a) => rawByAxis[a.id]));
    const axisResults = AXES.map((axis) => {
      const raw = rawByAxis[axis.id];
      let score;
      if (!hasEnoughData) {
        score = starterScores[axis.id];
      } else if (maxRaw <= 0) {
        score = 24;
      } else if (raw <= 0) {
        score = 20;
      } else {
        const ratio = raw / maxRaw;
        // مدى واضح من 34 إلى 96 مع رفع طفيف لكثافة النشاط
        const volumeBoost = Math.min(6, Math.log2(1 + raw) * 2.2);
        score = Math.round(30 + ratio * 60 + volumeBoost);
        score = Math.min(98, Math.max(20, score));
      }
      return {
        id: axis.id,
        label: axis.label,
        shortLabel: axis.shortLabel,
        score,
        raw: Number(raw.toFixed(3)),
        matchesCount: countByAxis[axis.id]
      };
    });

    // تحديد أقوى وأضعف محور
    const sortedHigh = axisResults
      .slice()
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : b.raw - a.raw));
    const topAxis = sortedHigh[0];

    const sortedLow = axisResults
      .filter((a) => a.id !== topAxis.id)
      .sort((a, b) => (a.score !== b.score ? a.score - b.score : a.raw - b.raw));
    const weakAxis = sortedLow[0] || axisResults[axisResults.length - 1];

    const personaTitle = getPersonaTitle(
      topAxis.id,
      weakAxis.id,
      hasEnoughData,
      topAxis.score,
      weakAxis.score
    );

    const scoresMap = {};
    axisResults.forEach((a) => {
      scoresMap[a.id] = a.score;
    });

    return {
      playerName,
      playerTitle,
      hasEnoughData,
      axes: axisResults,
      scores: scoresMap,
      topAxis,
      weakAxis,
      personaTitle,
      summaryStats: {
        totalGames,
        bestStreak,
        currentStreak,
        topScore,
        dailyPlayed,
        winRate,
        performanceRate
      },
      generatedAt: Date.now()
    };
  }

  /* =========================================================
     أدوات الرسم على HTML5 Canvas
     ========================================================= */

  let _brandLogoPromise = null;
  function loadBrandLogoImage() {
    if (_brandLogoPromise) return _brandLogoPromise;
    _brandLogoPromise = new Promise((resolve) => {
      const candidates = [
        "src/assets/brand/logo-comprehensive.webp",
        "src/assets/brand/logo-comprehensive.png"
      ];
      let idx = 0;
      function tryNext() {
        if (idx >= candidates.length) {
          resolve(null);
          return;
        }
        const img = new Image();
        img.crossOrigin = "anonymous";
        let settled = false;
        const done = (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(res);
        };
        const timer = setTimeout(() => {
          idx += 1;
          tryNext();
        }, 2000);
        img.onload = () => done(img);
        img.onerror = () => {
          clearTimeout(timer);
          if (settled) return;
          idx += 1;
          tryNext();
        };
        img.src = candidates[idx];
      }
      tryNext();
    });
    return _brandLogoPromise;
  }

  async function ensureArabicFontReady() {
    try {
      const tasks = [];
      if (document.fonts && document.fonts.ready) {
        tasks.push(document.fonts.ready);
      }
      if (document.fonts && typeof document.fonts.load === "function") {
        tasks.push(
          Promise.allSettled([
            document.fonts.load(`700 32px ${FONT_FAMILY}`, "تعليلة المعرفي"),
            document.fonts.load(`800 38px ${FONT_FAMILY}`, "الكرة والرياضة"),
            document.fonts.load(`900 46px ${FONT_FAMILY}`, "Wrapped 1234567890%")
          ])
        );
      }
      if (tasks.length > 0) {
        await Promise.race([
          Promise.allSettled(tasks),
          new Promise((resolve) => setTimeout(resolve, 1500))
        ]);
      }
    } catch (_err) {
      // متابعة آمنة
    }
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function truncateToWidth(ctx, text, maxWidth) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let out = raw;
    while (out.length > 2 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  function wrapArabicLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [""];
    const lines = [];
    let current = words[0];

    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines - 1) {
          const rest = [current].concat(words.slice(i + 1)).join(" ");
          lines.push(truncateToWidth(ctx, rest, maxWidth));
          return lines;
        }
      }
    }
    lines.push(truncateToWidth(ctx, current, maxWidth));
    return lines;
  }

  function drawBrandLogoCircle(ctx, img, cx, cy, radius) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = PALETTE.bgTop;
    ctx.fill();

    if (img && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();
    } else {
      // هلال متجهي ذهبي نظيف كبديل بدون إيموجي
      ctx.save();
      ctx.translate(cx, cy);
      const r = radius * 0.46;
      ctx.fillStyle = PALETTE.goldLight;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0.35 * Math.PI, 1.65 * Math.PI, false);
      ctx.arc(r * 0.36, -r * 0.1, r * 0.78, 1.52 * Math.PI, 0.48 * Math.PI, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = "rgba(252, 211, 77, 0.65)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawHexagonRadar(ctx, dnaData, cx, cy, radius) {
    const axes = Array.isArray(dnaData.axes) && dnaData.axes.length === 6 ? dnaData.axes : AXES.map((a) => ({ ...a, score: 45 }));
    const count = 6;
    const startAngle = -Math.PI / 2;
    const step = (Math.PI * 2) / count;

    const getPoint = (idx, r) => {
      const angle = startAngle + idx * step;
      return {
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
        angle
      };
    };

    // 1) الشبكة الخلفية السداسية (4 حلقات هادئة: 25%, 50%, 75%, 100%)
    const levels = [0.25, 0.5, 0.75, 1.0];
    levels.forEach((lvl, lvlIdx) => {
      const r = radius * lvl;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const pt = getPoint(i, r);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      if (lvlIdx === 3) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.015)";
        ctx.fill();
      }
      ctx.strokeStyle = lvlIdx === 3 ? PALETTE.gridLineOuter : PALETTE.gridLine;
      ctx.lineWidth = lvlIdx === 3 ? 2 : 1.4;
      ctx.stroke();
    });

    // 2) المحاور الشعاعية من المركز
    for (let i = 0; i < count; i++) {
      const pt = getPoint(i, radius);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(pt.x, pt.y);
      ctx.strokeStyle = PALETTE.gridLine;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 3) نقطة المركز الهادئة
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.fill();

    // 4) مضلّع اللاعب المعبّأ بالذهبي الشفاف وحدّ #FCD34D سميك (0 توهج نيون)
    const dataPoints = axes.map((axis, i) => {
      const pct = Math.min(100, Math.max(0, Number(axis.score) || 0)) / 100;
      return getPoint(i, radius * pct);
    });

    ctx.save();
    ctx.beginPath();
    dataPoints.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.fillStyle = PALETTE.goldSoftFill;
    ctx.fill();
    ctx.strokeStyle = PALETTE.goldLight;
    ctx.lineWidth = 4.5;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();

    // 5) نقاط بارزة على رؤوس المضلّع
    const topAxisId = dnaData.topAxis ? dnaData.topAxis.id : "";
    dataPoints.forEach((pt, idx) => {
      const isTop = dnaData.hasEnoughData && axes[idx].id === topAxisId;
      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isTop ? 12 : 9.5, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.cardBg;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isTop ? 8 : 6.2, 0, Math.PI * 2);
      ctx.fillStyle = isTop ? PALETTE.goldLight : PALETTE.gold;
      ctx.fill();

      if (isTop) {
        ctx.strokeStyle = PALETTE.goldLight;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 13.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    // 6) عناوين المحاور العربية + القيم النسبية بتموضع هندسي يمنع أي تداخل
    // التوزيع: 0 (أعلى)، 1 (أعلى يمين)، 2 (أسفل يمين)، 3 (أسفل)، 4 (أسفل يسار)، 5 (أعلى يسار)
    const labelConfigs = [
      { x: cx, y: cy - radius - 58, align: "center", scoreDy: 32 },
      { x: cx + radius * 0.866 + 24, y: cy - radius * 0.5 - 16, align: "left", scoreDy: 32 },
      { x: cx + radius * 0.866 + 24, y: cy + radius * 0.5 - 12, align: "left", scoreDy: 32 },
      { x: cx, y: cy + radius + 34, align: "center", scoreDy: 32 },
      { x: cx - radius * 0.866 - 24, y: cy + radius * 0.5 - 12, align: "right", scoreDy: 32 },
      { x: cx - radius * 0.866 - 24, y: cy - radius * 0.5 - 16, align: "right", scoreDy: 32 }
    ];

    axes.forEach((axis, idx) => {
      const cfg = labelConfigs[idx];
      const isTop = dnaData.hasEnoughData && axis.id === topAxisId;
      const maxLabelW = cfg.align === "center" ? 320 : 210;

      ctx.save();
      ctx.textAlign = cfg.align;
      ctx.textBaseline = "middle";

      ctx.font = `${isTop ? "900" : "800"} 23px ${FONT_FAMILY}`;
      ctx.fillStyle = isTop ? PALETTE.goldLight : PALETTE.textPrimary;
      ctx.fillText(truncateToWidth(ctx, axis.label, maxLabelW), cfg.x, cfg.y);

      ctx.font = `800 21px ${FONT_FAMILY}`;
      ctx.fillStyle = isTop ? PALETTE.gold : PALETTE.textMuted;
      ctx.fillText(`${Math.round(Number(axis.score) || 0)}%`, cfg.x, cfg.y + cfg.scoreDy);
      ctx.restore();
    });
  }

  /**
   * توليد لوحة Canvas بدقة 1080×1920 (9:16) لبطاقة «تعليلة Wrapped — DNA المعرفي»
   */
  async function generateDnaStoryCanvas(dnaInput) {
    const dnaData =
      dnaInput && Array.isArray(dnaInput.axes)
        ? dnaInput
        : computeDnaProfile(dnaInput || {});

    await ensureArabicFontReady();
    const logoImg = await loadBrandLogoImage();

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // 1) خلفية Editorial Dark Studio الهادئة (#0B0F1A -> #131929، صفر توهج نيون)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bgGrad.addColorStop(0, PALETTE.bgTop);
    bgGrad.addColorStop(0.5, PALETTE.bgMid);
    bgGrad.addColorStop(1, PALETTE.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // شبكة هندسية استوديوية خافتة جداً
    ctx.save();
    ctx.strokeStyle = PALETTE.subtleBgGrid;
    ctx.lineWidth = 1;
    for (let x = 90; x < WIDTH; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 180);
      ctx.lineTo(x, HEIGHT - 200);
      ctx.stroke();
    }
    for (let y = 180; y <= HEIGHT - 200; y += 90) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.lineTo(WIDTH - 48, y);
      ctx.stroke();
    }
    ctx.restore();

    // إطار المحتوى داخل مناطق الأمان للستوري (فراغ علوي 180px وسفلي 200px)
    const frameX = 48;
    const frameY = 180;
    const frameW = WIDTH - 96;
    const frameH = HEIGHT - 180 - 200; // 1540px
    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 34);
    ctx.fillStyle = "rgba(11, 15, 26, 0.56)";
    ctx.fill();
    ctx.strokeStyle = PALETTE.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 2) الترويسة: شعار تعليلة + شارة Wrapped + اسم اللاعب
    const headerY = 248;
    drawBrandLogoCircle(ctx, logoImg, WIDTH - 118, headerY, 34);

    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = `900 34px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة", WIDTH - 170, headerY - 11);

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillText("منصة ألعاب الجمعات والتحدي", WIDTH - 170, headerY + 19);

    // شارة تعليلة Wrapped • DNA المعرفي في اليسار
    const pillW = 394;
    const pillH = 50;
    const pillX = 84;
    const pillY = headerY - pillH / 2;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 25);
    ctx.fillStyle = PALETTE.goldPillBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.goldPillBorder;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = `800 20px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة Wrapped \u200F•\u200F DNA المعرفي", pillX + pillW / 2, headerY + 1);

    // فاصل شعري
    ctx.strokeStyle = PALETTE.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, 304);
    ctx.lineTo(WIDTH - 84, 304);
    ctx.stroke();

    // اسم اللاعب
    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = `900 42px ${FONT_FAMILY}`;
    ctx.fillText(truncateToWidth(ctx, dnaData.playerName || "لاعب تعليلة", 860), WIDTH / 2, 354);

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = `700 20px ${FONT_FAMILY}`;
    const subIdentity = dnaData.playerTitle
      ? `${dnaData.playerTitle}  •  بصمة الـ DNA المعرفي`
      : "خريطة الـ DNA المعرفي عبر 6 محاور رئيسية";
    ctx.fillText(truncateToWidth(ctx, subIdentity, 860), WIDTH / 2, 394);

    // 3) بطاقة مخطط الرادار السداسي (y = 428..1084)
    const radarCardX = 84;
    const radarCardY = 428;
    const radarCardW = WIDTH - 168;
    const radarCardH = 656;

    drawRoundedRect(ctx, radarCardX, radarCardY, radarCardW, radarCardH, 28);
    ctx.fillStyle = PALETTE.cardBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.cardBorder;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const radarCx = WIDTH / 2;
    const radarCy = dnaData.hasEnoughData ? radarCardY + 328 : radarCardY + 306;
    const radarR = 212;
    drawHexagonRadar(ctx, dnaData, radarCx, radarCy, radarR);

    if (!dnaData.hasEnoughData) {
      const hintW = 736;
      const hintH = 44;
      const hintX = (WIDTH - hintW) / 2;
      const hintY = radarCardY + radarCardH - 58;
      drawRoundedRect(ctx, hintX, hintY, hintW, hintH, 22);
      ctx.fillStyle = PALETTE.goldPillBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.goldPillBorder;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = PALETTE.goldLight;
      ctx.font = `700 19px ${FONT_FAMILY}`;
      ctx.fillText("حالة ترحيبية — العب أول جولة أو تحدٍ يومي لاكتشاف بصمتك الحقيقية", WIDTH / 2, hintY + hintH / 2 + 1);
    }

    // 4) بطاقة اللقب الذكي (y = 1108..1294)
    const personaX = 84;
    const personaY = 1108;
    const personaW = WIDTH - 168;
    const personaH = 186;

    drawRoundedRect(ctx, personaX, personaY, personaW, personaH, 24);
    ctx.fillStyle = PALETTE.cardElevated;
    ctx.fill();
    ctx.strokeStyle = PALETTE.goldPillBorder;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // شريط ذهبي شعري على الحافة اليمنى للبطاقة
    drawRoundedRect(ctx, personaX + personaW - 14, personaY + 24, 6, personaH - 48, 3);
    ctx.fillStyle = PALETTE.gold;
    ctx.fill();

    // سطر علوي: اللقب المعرفي + الأقوى والأضعف
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = `800 20px ${FONT_FAMILY}`;
    ctx.fillText("لقبك المعرفي", personaX + personaW - 36, personaY + 40);

    if (dnaData.hasEnoughData && dnaData.topAxis && dnaData.weakAxis) {
      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = `700 18px ${FONT_FAMILY}`;
      const axisMeta = `الأقوى: ${dnaData.topAxis.label}  •  الأقل: ${dnaData.weakAxis.label}`;
      ctx.fillText(truncateToWidth(ctx, axisMeta, 620), personaX + 32, personaY + 40);
    }

    // نص اللقب الذكي بخط عريض واضح
    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = `900 32px ${FONT_FAMILY}`;
    const personaLines = wrapArabicLines(ctx, dnaData.personaTitle || STARTER_PERSONA_TITLE, personaW - 84, 2);
    if (personaLines.length === 1) {
      ctx.fillText(personaLines[0], WIDTH / 2, personaY + 116);
    } else {
      ctx.fillText(personaLines[0], WIDTH / 2, personaY + 96);
      ctx.fillText(personaLines[1], WIDTH / 2, personaY + 142);
    }

    // 5) 4 بطاقات إحصاء مدمجة (2×2، y = 1318..1582)
    const st = dnaData.summaryStats || {};
    const statCards = [
      {
        label: "إجمالي الجولات",
        value: String(Math.max(0, Math.floor(Number(st.totalGames) || 0))),
        accent: false
      },
      {
        label: "أعلى سكور",
        value: Math.max(0, Math.round(Number(st.topScore) || 0)).toLocaleString("en-US"),
        accent: true
      },
      {
        label: "سلسلة اليومي",
        value: `${Math.max(0, Math.floor(Number(st.bestStreak) || 0))} يوم`,
        accent: false
      },
      {
        label: "نسبة الأداء",
        value: `${Math.min(100, Math.max(0, Math.round(Number(st.performanceRate) || 0)))}%`,
        accent: true
      }
    ];

    const gridGap = 20;
    const cellW = Math.floor((WIDTH - 168 - gridGap) / 2);
    const cellH = 122;
    const gridStartY = 1318;

    statCards.forEach((item, idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2;
      // من اليمين إلى اليسار (RTL)
      const x = col === 0 ? WIDTH - 84 - cellW : 84;
      const y = gridStartY + row * (cellH + gridGap);

      drawRoundedRect(ctx, x, y, cellW, cellH, 20);
      ctx.fillStyle = PALETTE.cardBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.cardBorder;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = `700 21px ${FONT_FAMILY}`;
      ctx.fillText(item.label, x + cellW / 2, y + 38);

      ctx.fillStyle = item.accent ? PALETTE.goldLight : PALETTE.textPrimary;
      ctx.font = `900 38px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, item.value, cellW - 36), x + cellW / 2, y + 84);
    });

    // 6) التذييل النظيف داخل منطقة الأمان (y = 1612..1700)
    ctx.strokeStyle = PALETTE.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(104, 1612);
    ctx.lineTo(WIDTH - 104, 1612);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.textSecondary;
    ctx.font = `800 22px ${FONT_FAMILY}`;
    ctx.fillText("اصنع بطاقتك على \u200Emeedanplay.app\u200E \u200F•\u200F \u200E@taaleelahplay\u200E", WIDTH / 2, 1662);

    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) => {
      if (!canvas || typeof canvas.toBlob !== "function") {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  }

  function getDefaultFilename() {
    const dateStr = new Date().toISOString().slice(0, 10);
    return `taaleelah-wrapped-dna-${dateStr}.png`;
  }

  async function resolveBlob(canvasOrBlob) {
    if (!canvasOrBlob) return null;
    if (typeof Blob !== "undefined" && canvasOrBlob instanceof Blob) {
      return canvasOrBlob;
    }
    return canvasToBlob(canvasOrBlob);
  }

  async function downloadDnaCard(canvasOrBlob, filename) {
    const blob = await resolveBlob(canvasOrBlob);
    if (!blob) return { ok: false, method: "none" };
    const safeName = typeof filename === "string" && filename.trim() ? filename.trim() : getDefaultFilename();
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = safeName;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return { ok: true, method: "download", filename: safeName };
    } finally {
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch (_e) {}
      }, 1500);
    }
  }

  async function shareOrDownloadDnaCard(canvasOrBlob, options = {}) {
    const blob = await resolveBlob(canvasOrBlob);
    if (!blob) return { ok: false, method: "none" };

    const filename =
      typeof options.filename === "string" && options.filename.trim()
        ? options.filename.trim()
        : getDefaultFilename();
    const title =
      typeof options.title === "string" && options.title.trim()
        ? options.title.trim()
        : "تعليلة Wrapped — بطاقة الـ DNA المعرفي";
    const text =
      typeof options.text === "string" && options.text.trim()
        ? options.text.trim()
        : "شاهد بصمتي المعرفية على تعليلة • meedanplay.app @taaleelahplay";

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof File !== "undefined"
    ) {
      try {
        const file = new File([blob], filename, { type: "image/png" });
        const canShareFiles =
          typeof navigator.canShare === "function" ? navigator.canShare({ files: [file] }) : false;
        if (canShareFiles) {
          await navigator.share({ files: [file], title, text });
          return { ok: true, method: "share" };
        }
      } catch (err) {
        if (err && err.name === "AbortError") {
          return { ok: false, cancelled: true, method: "share" };
        }
        // المتابعة نحو التنزيل المباشر كـ fallback
      }
    }

    return downloadDnaCard(blob, filename);
  }

  global.TaaleelahDnaCard = Object.freeze({
    WIDTH,
    HEIGHT,
    AXES,
    computeDnaProfile,
    generateDnaStoryCanvas,
    canvasToBlob,
    downloadDnaCard,
    shareOrDownloadDnaCard
  });
})(typeof window !== "undefined" ? window : globalThis);
