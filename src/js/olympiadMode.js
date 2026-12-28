/**
 * وضع «أولمبياد تعليلة» — سهرة 3 أشواط متتالية بسكور واحد متواصل + تتويج نهائي 9:16 (Phase H7)
 * - إعداد فرق واحد فقط (2 إلى 4 فرق)
 * - الشوط 1: التحدي الثقافي السريع (4 أسئلة: 200، 200، 400، 400)
 * - الشوط 2: جولة الجمهور (سؤالان من بنك تحدي الجمهور مع كشف الإجابات بالنقر)
 * - الشوط 3 (الحاسم): جولة البرق المضاعفة ×2 (60 ثانية، +200 لكل إجابة صحيحة)
 * - شاشة التتويج النهائية مع تفصيل نقاط كل شوط وزر بطاقة النتيجة 9:16 (1080×1920)
 * - 0 إيموجي (أيقونات SVG من window.TaaleelahIcons حصراً)
 */
(function (global) {
  "use strict";

  const TEAM_COLORS = Object.freeze(["#F59E0B", "#38BDF8", "#34D399", "#A78BFA"]);
  const DEFAULT_TEAM_NAMES = Object.freeze([
    "الفريق الأول",
    "الفريق الثاني",
    "الفريق الثالث",
    "الفريق الرابع"
  ]);

  const LEG1_POINTS = Object.freeze([200, 200, 400, 400]);
  const LEG2_COUNT = 2;
  const LEG3_DURATION_SEC = 60;
  const LEG3_POINTS_PER_CORRECT = 200;
  const LEG3_TARGET_QUESTIONS = 18;
  const MAX_ANSWER_LENGTH = 90;

  const EXCLUDED_GROUPS = new Set([
    "charades",
    "audio_challenge",
    "audio-challenge",
    "visual",
    "custom-packs",
    "custom",
    "video"
  ]);

  const EXCLUDED_MEDIA_TYPES = new Set([
    "image",
    "blur",
    "zoom",
    "invert",
    "silhouette",
    "memory",
    "spot-diff",
    "diff",
    "multi-image",
    "audio",
    "video",
    "youtube",
    "charades",
    "who_am_i"
  ]);

  // قائمة احتياطية عربية نظيفة للشوط الأول والثالث عند عدم توفر حزم محمّلة
  const FALLBACK_TEXT_QUESTIONS = Object.freeze([
    { id: "oly-fb-1", categoryName: "معلومات عامة", points: 200, question: "ما هي أكبر قارة في العالم من حيث المساحة وعدد السكان؟", answer: "قارة آسيا" },
    { id: "oly-fb-2", categoryName: "جغرافيا عربية", points: 200, question: "ما هي العاصمة الأردنية التي تُلقّب بمدينة التلال السبعة؟", answer: "عمّان" },
    { id: "oly-fb-3", categoryName: "علوم وفضاء", points: 400, question: "ما هو الكوكب الذي يُعرف بالكوكب الأحمر في المجموعة الشمسية؟", answer: "المريخ" },
    { id: "oly-fb-4", categoryName: "تاريخ وحضارة", points: 400, question: "في أي دولة عربية تقع مدينة البتراء الوردية الأثرية؟", answer: "الأردن" },
    { id: "oly-fb-5", categoryName: "علوم وطبيعة", points: 200, question: "ما هو العنصر الكيميائي الذي رمزه O في الجدول الدوري؟", answer: "الأكسجين" },
    { id: "oly-fb-6", categoryName: "ثقافة عربية", points: 200, question: "كم عدد حروف اللغة العربية؟", answer: "28 حرفاً" },
    { id: "oly-fb-7", categoryName: "رياضة", points: 200, question: "كم عدد لاعبي فريق كرة القدم الأساسيين داخل الملعب؟", answer: "11 لاعباً" },
    { id: "oly-fb-8", categoryName: "جغرافيا", points: 200, question: "ما هو أطول نهر في قارة أفريقيا؟", answer: "نهر النيل" },
    { id: "oly-fb-9", categoryName: "علوم", points: 200, question: "كم عدد قلوب الأخطبوط؟", answer: "ثلاثة قلوب" },
    { id: "oly-fb-10", categoryName: "معلومات عامة", points: 200, question: "ما هو أسرع حيوان بري على وجه الأرض؟", answer: "الفهد الصياد" },
    { id: "oly-fb-11", categoryName: "جغرافيا", points: 200, question: "ما هي أصغر دولة في العالم من حيث المساحة؟", answer: "الفاتيكان" },
    { id: "oly-fb-12", categoryName: "علوم وفضاء", points: 200, question: "ما هو أقرب كوكب إلى الشمس؟", answer: "عطارد" },
    { id: "oly-fb-13", categoryName: "تاريخ", points: 200, question: "من هو العالم المسلم الذي يُلقّب بأبي الجبر؟", answer: "الخوارزمي" },
    { id: "oly-fb-14", categoryName: "ثقافة", points: 200, question: "ما هي عاصمة المملكة العربية السعودية؟", answer: "الرياض" },
    { id: "oly-fb-15", categoryName: "علوم", points: 200, question: "ما هو الغاز الأكثر وفرة في الغلاف الجوي للأرض؟", answer: "النيتروجين" },
    { id: "oly-fb-16", categoryName: "معلومات عامة", points: 200, question: "كم عدد ألوان قوس قزح؟", answer: "سبعة ألوان" },
    { id: "oly-fb-17", categoryName: "جغرافيا عربية", points: 200, question: "ما هو البحر الذي يفصل بين قارتي آسيا وأفريقيا؟", answer: "البحر الأحمر" },
    { id: "oly-fb-18", categoryName: "رياضة", points: 200, question: "كم عدد الحلقات في شعار الألعاب الأولمبية؟", answer: "خمس حلقات" },
    { id: "oly-fb-19", categoryName: "علوم", points: 200, question: "ما هو المعدن السائل الوحيد في درجة حرارة الغرفة؟", answer: "الزئبق" },
    { id: "oly-fb-20", categoryName: "ثقافة عربية", points: 200, question: "ما هي الدولة العربية التي تُعرف ببلاد الأرز؟", answer: "لبنان" }
  ]);

  // قائمة احتياطية عربية نظيفة من 4 أسئلة جمهور شهيرة للشوط الثاني (مجموع كل سؤال = 100 نقطة)
  const FALLBACK_CROWD_QUESTIONS = Object.freeze([
    {
      id: "oly-crowd-1",
      question: "سألنا 100 شخص: شيء تبحث عنه فوراً قبل الخروج من البيت؟",
      answers: [
        { text: "الهاتف المحمول", points: 36 },
        { text: "المفاتيح", points: 24 },
        { text: "المحفظة والنقود", points: 18 },
        { text: "النظارة الشمسية أو الطبية", points: 10 },
        { text: "السماعات أو الشاحن", points: 7 },
        { text: "الهوية أو رخصة القيادة", points: 5 }
      ]
    },
    {
      id: "oly-crowd-2",
      question: "سألنا 100 شخص: أول شيء تفعله عندما ينقطع الإنترنت في البيت فجأة؟",
      answers: [
        { text: "إطفاء الراوتر وإعادة تشغيله", points: 39 },
        { text: "تشغيل بيانات الهاتف", points: 22 },
        { text: "سؤال الأهل إن كان مقطوعاً عندهم", points: 15 },
        { text: "الاتصال بشركة الاتصالات", points: 11 },
        { text: "تفقد الأسلاك ومصابيح الراوتر", points: 7 },
        { text: "الجلوس مع العائلة أو النوم", points: 6 }
      ]
    },
    {
      id: "oly-crowd-3",
      question: "سألنا 100 شخص: أكثر مشروب يُقدّم في السهرات والجمعات العائلية؟",
      answers: [
        { text: "الشاي بالنعناع أو الميرمية", points: 35 },
        { text: "القهوة العربية أو التركية", points: 28 },
        { text: "العصائر الطبيعية الطازجة", points: 15 },
        { text: "المشروبات الغازية", points: 11 },
        { text: "الكركديه أو الليمون بالنعناع", points: 6 },
        { text: "السحلب أو الكاكاو الساخن", points: 5 }
      ]
    },
    {
      id: "oly-crowd-4",
      question: "سألنا 100 شخص: أول شيء تشتريه لو ربحت مليون دينار غداً؟",
      answers: [
        { text: "بيت أو فيلا واسعة", points: 35 },
        { text: "سيارة الأحلام", points: 23 },
        { text: "سفر ورحلات حول العالم", points: 15 },
        { text: "مشروع خاص أو استثمار", points: 12 },
        { text: "مساعدة الأهل وسداد الديون", points: 9 },
        { text: "ادخار المبلغ أو شراء الذهب", points: 6 }
      ]
    }
  ]);

  const deps = {
    ensureCategoryMetaLoaded: null,
    ensureCategoriesQuestionsLoaded: null,
    getAllCategories: null,
    showToast: null,
    getTheme: null,
    openResultCard: null,
    onAudio: null,
    onHaptics: null
  };

  let initialized = false;
  let boundEvents = false;

  const state = {
    isOpen: false,
    isLoading: false,
    stage: "setup", // "setup" | "leg1" | "leg-break" | "leg2" | "leg3" | "winner"
    teamCount: 2,
    draftTeamNames: DEFAULT_TEAM_NAMES.slice(),
    teams: [],
    leg1Questions: [],
    leg1Index: 0,
    leg1Revealed: false,
    leg2Questions: [],
    leg2Index: 0,
    leg2RevealedMask: [],
    leg2PoolPoints: 0,
    leg3Questions: [],
    leg3Index: 0,
    leg3TimeLeft: LEG3_DURATION_SEC,
    leg3TimerId: null,
    leg3TeamIdx: 0,
    nextLeg: 2,
    correctCounts: [],
    leg3CorrectTotal: 0,
    totalAttempted: 0
  };

  /* =========================================================
     1) أدوات مساعدة عامة (Icons, HTML Escaping, Shuffle, Audio)
     ========================================================= */
  function icon(name, className) {
    try {
      if (global.TaaleelahIcons && typeof global.TaaleelahIcons.getIcon === "function") {
        return global.TaaleelahIcons.getIcon(name, className || "oly-icon");
      }
    } catch (_err) {}
    return "";
  }

  function escapeHtml(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function cleanDisplayText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function shuffleArray(list) {
    const arr = Array.isArray(list) ? list.slice() : [];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function notifyToast(msg, variant) {
    if (typeof deps.showToast === "function") {
      try {
        deps.showToast(msg, variant || "info");
      } catch (_err) {}
    }
  }

  function triggerAudio(kind, payload) {
    if (typeof deps.onAudio === "function") {
      try {
        deps.onAudio(kind, payload);
      } catch (_err) {}
    }
  }

  function triggerHaptics(kind) {
    if (typeof deps.onHaptics === "function") {
      try {
        if (
          typeof navigator !== "undefined" &&
          navigator.userActivation &&
          !navigator.userActivation.hasBeenActive
        ) {
          return;
        }
        deps.onHaptics(kind);
      } catch (_err) {}
    }
  }

  function getModalEl() {
    return typeof document !== "undefined" ? document.getElementById("olympiad-modal") : null;
  }

  function getTopBarEl() {
    return typeof document !== "undefined" ? document.getElementById("oly-top-bar") : null;
  }

  function getBodyEl() {
    return typeof document !== "undefined" ? document.getElementById("oly-modal-body") : null;
  }

  function syncTeamTotals() {
    for (let i = 0; i < state.teams.length; i++) {
      const t = state.teams[i];
      const l0 = Number(t.legScores[0]) || 0;
      const l1 = Number(t.legScores[1]) || 0;
      const l2 = Number(t.legScores[2]) || 0;
      t.legScores = [l0, l1, l2];
      t.total = l0 + l1 + l2;
    }
  }

  function addTeamPoints(teamIndex, legIndex, points) {
    if (teamIndex < 0 || teamIndex >= state.teams.length) return;
    if (legIndex < 0 || legIndex > 2) return;
    const pts = Math.max(0, Math.round(Number(points) || 0));
    state.teams[teamIndex].legScores[legIndex] =
      (Number(state.teams[teamIndex].legScores[legIndex]) || 0) + pts;
    syncTeamTotals();
  }

  function clearLeg3Timer() {
    if (state.leg3TimerId !== null) {
      clearInterval(state.leg3TimerId);
      state.leg3TimerId = null;
    }
    const modalEl = getModalEl();
    if (modalEl && global.TaaleelahGameFeel && typeof global.TaaleelahGameFeel.setTimerUrgency === "function") {
      global.TaaleelahGameFeel.setTimerUrgency(modalEl, 0, false);
    } else if (modalEl) {
      modalEl.classList.remove("is-timer-urgent");
    }
  }

  /* =========================================================
     2) جلب وتجهيز أسئلة الأشواط الثلاثة
     ========================================================= */
  function hasMediaField(q) {
    if (!q || typeof q !== "object") return true;
    const mediaProps = [
      "image",
      "questionImage",
      "answerImage",
      "imageUrl",
      "audio",
      "audioUrl",
      "video",
      "videoUrl",
      "youtube",
      "youtubeUrl",
      "youtubeId",
      "mediaUrl",
      "clipUrl"
    ];
    for (let i = 0; i < mediaProps.length; i++) {
      const val = q[mediaProps[i]];
      if (typeof val === "string" && val.trim().length > 0) return true;
    }
    if (Array.isArray(q.images) && q.images.length > 0) return true;
    if (q.media && typeof q.media === "object" && Object.keys(q.media).length > 0) return true;
    const rawType = String(q.type || q.mediaType || "").trim().toLowerCase();
    if (rawType && EXCLUDED_MEDIA_TYPES.has(rawType)) return true;
    return false;
  }

  function isCleanTextQuestion(q) {
    if (!q || typeof q !== "object") return false;
    if (hasMediaField(q)) return false;
    const qText = cleanDisplayText(q.question || q.q || "");
    const aText = cleanDisplayText(q.answer || q.a || "");
    if (qText.length < 6 || qText.length > 260) return false;
    if (!aText || aText.length > MAX_ANSWER_LENGTH) return false;
    if (/https?:\/\//i.test(qText) || /https?:\/\//i.test(aText)) return false;
    return true;
  }

  function isEligibleTextCategory(cat) {
    if (!cat || !cat.id) return false;
    const id = String(cat.id).trim();
    if (!id) return false;
    if (id === "classic-visual-mix" || id.startsWith("mgk-") || id.startsWith("custom-")) return false;
    if (cat._hiddenInPlayerUI === true || cat.hidden === true || cat.archived === true) return false;
    if (cat.isActive === false || cat.comingSoon === true || cat.isCustom === true) return false;
    if (cat._isVirtualMix === true || cat.hasVisual === true || cat.hasAudio === true || cat.hasVideo === true || cat.isCharades === true) {
      return false;
    }
    const status = String(cat.status || "").trim().toLowerCase();
    if (status === "draft" || status === "hidden" || status === "archived") return false;

    const browser = global.SeenJeemCategoryBrowser;
    if (browser) {
      if (typeof browser.isCategoryHiddenFromPlayers === "function" && browser.isCategoryHiddenFromPlayers(cat)) {
        return false;
      }
      if (typeof browser.isComingSoonCategory === "function" && browser.isComingSoonCategory(cat)) {
        return false;
      }
      if (typeof browser.isVisualCategory === "function" && browser.isVisualCategory(cat)) {
        return false;
      }
    }

    const group = String(cat.group || cat.groupId || "").trim().toLowerCase();
    if (group && EXCLUDED_GROUPS.has(group)) return false;

    if (Array.isArray(cat.contentTypes) && cat.contentTypes.length > 0) {
      const pureText = cat.contentTypes.every((t) => String(t || "").trim().toLowerCase() === "text");
      if (!pureText) return false;
    }

    return true;
  }

  function readAllCategories() {
    if (typeof deps.getAllCategories === "function") {
      const list = deps.getAllCategories();
      if (Array.isArray(list)) return list;
    }
    if (global.SeenJeemHostBridge && typeof global.SeenJeemHostBridge.getAllCategories === "function") {
      const list = global.SeenJeemHostBridge.getAllCategories();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function pickCrowdQuestions() {
    const rawPool = [];

    // 1) البحث في window.SeenJeemCrowdPacks أو window.SEEN_JEEM_CROWD_PACKS
    const globalPacksSources = [
      global.SeenJeemCrowdPacks,
      global.SEEN_JEEM_CROWD_PACKS
    ];
    for (let s = 0; s < globalPacksSources.length; s++) {
      const src = globalPacksSources[s];
      if (!src) continue;
      if (Array.isArray(src)) {
        src.forEach((entry) => {
          if (entry && Array.isArray(entry.questions)) {
            entry.questions.forEach((q) => rawPool.push(q));
          } else if (entry && entry.question && Array.isArray(entry.answers)) {
            rawPool.push(entry);
          }
        });
      } else if (typeof src === "object") {
        Object.keys(src).forEach((key) => {
          const val = src[key];
          if (Array.isArray(val)) {
            val.forEach((q) => rawPool.push(q));
          } else if (val && Array.isArray(val.questions)) {
            val.questions.forEach((q) => rawPool.push(q));
          }
        });
      }
    }

    // 2) البحث في SeenJeemFamilyFeudQuestions إن كانت محمّلة
    if (
      global.SeenJeemFamilyFeudQuestions &&
      typeof global.SeenJeemFamilyFeudQuestions.getQuestionsForPack === "function"
    ) {
      try {
        const feudList = global.SeenJeemFamilyFeudQuestions.getQuestionsForPack("all");
        if (Array.isArray(feudList)) {
          feudList.forEach((q) => rawPool.push(q));
        }
      } catch (_err) {}
    }

    // تصفية الأسئلة الصالحة (4-6 إجابات بنقاط رقمية)
    const normalized = [];
    const seenIds = new Set();
    rawPool.forEach((item, idx) => {
      if (!item || !item.question || !Array.isArray(item.answers)) return;
      const qText = cleanDisplayText(item.question);
      if (!qText) return;
      const cleanAnswers = item.answers
        .filter((a) => a && cleanDisplayText(a.text) && Number(a.points) > 0)
        .slice(0, 6)
        .map((a) => ({
          text: cleanDisplayText(a.text),
          points: Math.max(1, Math.round(Number(a.points) || 10))
        }));
      if (cleanAnswers.length < 4) return;
      const qId = String(item.id || `crowd-${idx}-${qText.slice(0, 16)}`);
      if (seenIds.has(qId)) return;
      seenIds.add(qId);
      normalized.push({
        id: qId,
        question: qText,
        answers: cleanAnswers
      });
    });

    const sourceList = normalized.length >= LEG2_COUNT ? normalized : FALLBACK_CROWD_QUESTIONS.slice();
    return shuffleArray(sourceList)
      .slice(0, LEG2_COUNT)
      .map((item) => ({
        id: item.id,
        question: item.question,
        answers: item.answers.map((a) => ({ text: a.text, points: a.points }))
      }));
  }

  async function loadSessionQuestions() {
    if (typeof deps.ensureCategoryMetaLoaded === "function") {
      try {
        await deps.ensureCategoryMetaLoaded();
      } catch (_err) {}
    }

    const allCategories = readAllCategories();
    const eligible = allCategories.filter(isEligibleTextCategory);

    // تنويع الفئات بين مجموعات مختلفة
    const byGroup = new Map();
    eligible.forEach((cat) => {
      const grp = String(cat.group || cat.groupId || "general").trim().toLowerCase() || "general";
      if (!byGroup.has(grp)) byGroup.set(grp, []);
      byGroup.get(grp).push(cat);
    });

    const orderedCandidates = [];
    const groupBuckets = shuffleArray(Array.from(byGroup.values()).map((arr) => shuffleArray(arr)));
    let depth = 0;
    let added = true;
    while (added) {
      added = false;
      for (let g = 0; g < groupBuckets.length; g++) {
        if (depth < groupBuckets[g].length) {
          orderedCandidates.push(groupBuckets[g][depth]);
          added = true;
        }
      }
      depth++;
    }

    const batchIds = orderedCandidates.slice(0, 6).map((c) => c.id).filter(Boolean);
    if (batchIds.length > 0 && typeof deps.ensureCategoriesQuestionsLoaded === "function") {
      try {
        await deps.ensureCategoriesQuestionsLoaded(batchIds);
      } catch (_err) {}
    }

    const refreshed = readAllCategories();
    const catById = new Map();
    refreshed.forEach((cat) => {
      if (cat && cat.id) catById.set(cat.id, cat);
    });

    const leg1Picked = [];
    const usedQuestionKeys = new Set();
    const extraCleanPool = [];

    for (let i = 0; i < batchIds.length; i++) {
      const cat = catById.get(batchIds[i]);
      if (!cat || !Array.isArray(cat.questions)) continue;
      const cleanQs = shuffleArray(cat.questions.filter(isCleanTextQuestion));
      if (cleanQs.length === 0) continue;

      if (leg1Picked.length < LEG1_POINTS.length) {
        const targetPts = LEG1_POINTS[leg1Picked.length];
        const chosen =
          cleanQs.find((q) => Number(q.points) === targetPts) || cleanQs[0];
        if (chosen) {
          const qText = cleanDisplayText(chosen.question || chosen.q);
          const aText = cleanDisplayText(chosen.answer || chosen.a);
          const key = `${qText}::${aText}`;
          if (!usedQuestionKeys.has(key)) {
            usedQuestionKeys.add(key);
            leg1Picked.push({
              id: String(chosen.id || `oly-l1-${leg1Picked.length}`),
              categoryName: cleanDisplayText(cat.name || cat.id),
              points: targetPts,
              question: qText,
              answer: aText
            });
          }
        }
      }

      cleanQs.forEach((q) => {
        const qText = cleanDisplayText(q.question || q.q);
        const aText = cleanDisplayText(q.answer || q.a);
        const key = `${qText}::${aText}`;
        if (!usedQuestionKeys.has(key)) {
          extraCleanPool.push({
            id: String(q.id || `oly-pool-${extraCleanPool.length}`),
            categoryName: cleanDisplayText(cat.name || cat.id),
            points: Number(q.points) || 200,
            question: qText,
            answer: aText,
            key
          });
        }
      });
    }

    // إكمال الشوط الأول من الفائض أو القائمة الاحتياطية إن لزم
    const shuffledFallback = shuffleArray(FALLBACK_TEXT_QUESTIONS);
    let poolCursor = 0;
    while (leg1Picked.length < LEG1_POINTS.length && poolCursor < extraCleanPool.length) {
      const cand = extraCleanPool[poolCursor++];
      if (usedQuestionKeys.has(cand.key)) continue;
      usedQuestionKeys.add(cand.key);
      leg1Picked.push({
        id: cand.id,
        categoryName: cand.categoryName,
        points: LEG1_POINTS[leg1Picked.length],
        question: cand.question,
        answer: cand.answer
      });
    }
    let fbCursor = 0;
    while (leg1Picked.length < LEG1_POINTS.length && fbCursor < shuffledFallback.length) {
      const cand = shuffledFallback[fbCursor++];
      const key = `${cand.question}::${cand.answer}`;
      if (usedQuestionKeys.has(key)) continue;
      usedQuestionKeys.add(key);
      leg1Picked.push({
        id: cand.id,
        categoryName: cand.categoryName,
        points: LEG1_POINTS[leg1Picked.length],
        question: cand.question,
        answer: cand.answer
      });
    }

    // بناء أسئلة الشوط الثالث (جولة البرق ×2)
    const leg3Picked = [];
    const shuffledExtras = shuffleArray(extraCleanPool);
    for (let i = 0; i < shuffledExtras.length && leg3Picked.length < LEG3_TARGET_QUESTIONS; i++) {
      const item = shuffledExtras[i];
      if (usedQuestionKeys.has(item.key)) continue;
      usedQuestionKeys.add(item.key);
      leg3Picked.push({
        id: item.id,
        categoryName: item.categoryName,
        points: LEG3_POINTS_PER_CORRECT,
        question: item.question,
        answer: item.answer
      });
    }
    for (let i = 0; i < shuffledFallback.length && leg3Picked.length < LEG3_TARGET_QUESTIONS; i++) {
      const item = shuffledFallback[i];
      const key = `${item.question}::${item.answer}`;
      if (usedQuestionKeys.has(key)) continue;
      usedQuestionKeys.add(key);
      leg3Picked.push({
        id: item.id,
        categoryName: item.categoryName,
        points: LEG3_POINTS_PER_CORRECT,
        question: item.question,
        answer: item.answer
      });
    }

    state.leg1Questions = leg1Picked;
    state.leg2Questions = pickCrowdQuestions();
    state.leg3Questions = leg3Picked;
  }

  /* =========================================================
     3) رسم الشريط العلوي الموحّد (الأشواط الثلاثة + السكور الحي)
     ========================================================= */
  function getActiveStepNumber() {
    if (state.stage === "leg1") return 1;
    if (state.stage === "leg-break") return state.nextLeg === 3 ? 2 : 1;
    if (state.stage === "leg2") return 2;
    if (state.stage === "leg3") return 3;
    if (state.stage === "winner") return 4;
    return 0;
  }

  function renderTopBar() {
    const topBar = getTopBarEl();
    if (!topBar) return;

    if (state.stage === "setup" || state.teams.length === 0) {
      topBar.hidden = true;
      topBar.innerHTML = "";
      return;
    }

    syncTeamTotals();
    const activeNum = getActiveStepNumber();
    const steps = [
      { num: 1, label: "1 الثقافي", iconName: "target" },
      { num: 2, label: "2 الجمهور", iconName: "users" },
      { num: 3, label: "3 البرق ×2", iconName: "zap" }
    ];

    const stepperHtml = steps
      .map((step) => {
        const isDone =
          state.stage === "winner" ||
          (state.stage === "leg-break" && step.num < state.nextLeg) ||
          (state.stage !== "leg-break" && step.num < activeNum);
        const isCurrent =
          state.stage !== "winner" &&
          state.stage !== "leg-break" &&
          step.num === activeNum;
        const cls = [
          "oly-step-pill",
          isDone ? "is-done" : "",
          isCurrent ? "is-active" : ""
        ]
          .filter(Boolean)
          .join(" ");
        return (
          `<div class="${cls}">` +
          `<span class="oly-step-ico">${isDone ? icon("check", "oly-step-svg") : icon(step.iconName, "oly-step-svg")}</span>` +
          `<span class="oly-step-label">${escapeHtml(step.label)}</span>` +
          `</div>`
        );
      })
      .join("");

    const maxScore = state.teams.reduce((m, t) => Math.max(m, t.total), 0);
    const scoresHtml = state.teams
      .map((team, idx) => {
        const isLeader = maxScore > 0 && team.total === maxScore;
        const isTurn =
          (state.stage === "leg1" && state.leg1Index % state.teams.length === idx) ||
          (state.stage === "leg3" && state.leg3TeamIdx === idx);
        const cls = [
          "oly-score-chip",
          isLeader ? "is-leading" : "",
          isTurn ? "is-turn" : ""
        ]
          .filter(Boolean)
          .join(" ");
        return (
          `<div class="${cls}" style="--oly-team-color:${escapeHtml(team.color)}">` +
          `<span class="oly-score-dot" aria-hidden="true"></span>` +
          `<span class="oly-score-name">${escapeHtml(team.name)}</span>` +
          `<strong class="oly-score-val" dir="ltr">${team.total}</strong>` +
          `</div>`
        );
      })
      .join("");

    topBar.hidden = false;
    topBar.innerHTML =
      `<div class="oly-stepper" role="list" aria-label="أشواط أولمبياد تعليلة">${stepperHtml}</div>` +
      `<div class="oly-scoreboard-strip" aria-label="النقاط التراكمية الحية">${scoresHtml}</div>`;
  }

  /* =========================================================
     4) رسم المراحل (Setup, Leg1, Break, Leg2, Leg3, Winner)
     ========================================================= */
  function renderSetupStage(bodyEl) {
    const countPills = [2, 3, 4]
      .map((count) => {
        const active = state.teamCount === count;
        return (
          `<button type="button" class="oly-count-pill${active ? " is-active" : ""}" ` +
          `data-oly-action="set-team-count" data-count="${count}" aria-pressed="${active ? "true" : "false"}">` +
          `${count} فرق` +
          `</button>`
        );
      })
      .join("");

    const inputsHtml = Array.from({ length: state.teamCount }, (_, idx) => {
      const val = state.draftTeamNames[idx] || DEFAULT_TEAM_NAMES[idx];
      return (
        `<label class="oly-team-field" style="--oly-team-color:${TEAM_COLORS[idx]}">` +
        `<span class="oly-team-field-label">` +
        `<span class="oly-team-color-dot" aria-hidden="true"></span>` +
        `<span>الفريق ${idx + 1}</span>` +
        `</span>` +
        `<input type="text" class="oly-team-input" data-oly-team-input="${idx}" ` +
        `maxlength="24" autocomplete="off" value="${escapeHtml(val)}" ` +
        `placeholder="${escapeHtml(DEFAULT_TEAM_NAMES[idx])}" aria-label="اسم الفريق ${idx + 1}" />` +
        `</label>`
      );
    }).join("");

    bodyEl.innerHTML =
      `<div class="oly-setup-wrap">` +
      `<div class="oly-setup-intro">` +
      `<div class="oly-setup-kicker">${icon("trophy", "oly-inline-svg")}<span>سهرة 3 ألعاب متتالية بسكور واحد</span></div>` +
      `<p class="oly-setup-desc">أدخل أسماء الفرق مرة واحدة فقط واستمتع بسهرة مترابطة عبر 3 أشواط متصاعدة الحماس حتى التتويج وبطاقة الستوري.</p>` +
      `</div>` +
      `<div class="oly-roadmap-grid" aria-label="مراحل الأولمبياد">` +
      `<div class="oly-roadmap-item">` +
      `<span class="oly-roadmap-ico">${icon("target", "oly-roadmap-svg")}</span>` +
      `<div class="oly-roadmap-copy"><strong>1. التحدي الثقافي</strong><span>4 أسئلة (200–400)</span></div>` +
      `</div>` +
      `<div class="oly-roadmap-item">` +
      `<span class="oly-roadmap-ico">${icon("users", "oly-roadmap-svg")}</span>` +
      `<div class="oly-roadmap-copy"><strong>2. جولة الجمهور</strong><span>سؤالان بأشهر الإجابات</span></div>` +
      `</div>` +
      `<div class="oly-roadmap-item is-gold">` +
      `<span class="oly-roadmap-ico">${icon("zap", "oly-roadmap-svg")}</span>` +
      `<div class="oly-roadmap-copy"><strong>3. جولة البرق ×2</strong><span>60ث • +200 للإجابة</span></div>` +
      `</div>` +
      `</div>` +
      `<div class="oly-setup-section">` +
      `<div class="oly-section-label">${icon("users", "oly-inline-svg")}<span>عدد الفرق</span></div>` +
      `<div class="oly-count-pills" role="group" aria-label="اختر عدد الفرق">${countPills}</div>` +
      `</div>` +
      `<div class="oly-setup-section">` +
      `<div class="oly-section-label"><span>أسماء الفرق</span></div>` +
      `<div class="oly-team-inputs-grid">${inputsHtml}</div>` +
      `</div>` +
      `<button type="button" id="btn-oly-start" class="oly-primary-btn" data-oly-action="start-olympiad">` +
      `${icon("play", "oly-btn-svg")}` +
      `<span>ابدأ أولمبياد تعليلة</span>` +
      `</button>` +
      `</div>`;
  }

  function renderLoadingStage(bodyEl) {
    bodyEl.innerHTML =
      `<div class="oly-loading-box" role="status" aria-live="polite">` +
      `<div class="oly-spinner" aria-hidden="true"></div>` +
      `<strong class="oly-loading-title">جارٍ تجهيز أسئلة أولمبياد تعليلة…</strong>` +
      `<span class="oly-loading-sub">يتم سحب أسئلة الشوط الثقافي والجمهور والبرق</span>` +
      `</div>`;
  }

  function renderLeg1Stage(bodyEl) {
    const q = state.leg1Questions[state.leg1Index];
    if (!q) {
      enterLegBreak(2);
      return;
    }

    const turnTeamIdx = state.leg1Index % state.teams.length;
    const turnTeam = state.teams[turnTeamIdx];

    const answerBlock = state.leg1Revealed
      ? `<div class="oly-answer-box is-revealed">` +
        `<span class="oly-answer-label">${icon("check", "oly-inline-svg")}<span>الإجابة الصحيحة</span></span>` +
        `<strong class="oly-answer-text">${escapeHtml(q.answer)}</strong>` +
        `</div>`
      : `<button type="button" class="oly-reveal-btn" data-oly-action="leg1-reveal">` +
        `${icon("eye", "oly-btn-svg")}<span>إظهار الإجابة</span>` +
        `</button>`;

    const awardButtons = state.teams
      .map((team, idx) => {
        const isTurn = idx === turnTeamIdx;
        return (
          `<button type="button" class="oly-award-team-btn${isTurn ? " is-suggested" : ""}" ` +
          `style="--oly-team-color:${escapeHtml(team.color)}" ` +
          `data-oly-action="leg1-award" data-team-idx="${idx}">` +
          `<span class="oly-award-dot" aria-hidden="true"></span>` +
          `<span class="oly-award-name">${escapeHtml(team.name)}</span>` +
          `<span class="oly-award-pts" dir="ltr">+${q.points}</span>` +
          `</button>`
        );
      })
      .join("");

    bodyEl.innerHTML =
      `<div class="oly-stage-card">` +
      `<div class="oly-stage-meta-row">` +
      `<span class="oly-meta-pill">${icon("target", "oly-inline-svg")}<span>الشوط 1 • التحدي الثقافي</span></span>` +
      `<span class="oly-meta-pill is-gold" dir="ltr">${q.points} نقطة</span>` +
      `<span class="oly-meta-counter" dir="ltr">${state.leg1Index + 1} / ${state.leg1Questions.length}</span>` +
      `</div>` +
      `<div class="oly-turn-banner" style="--oly-team-color:${escapeHtml(turnTeam.color)}">` +
      `<span class="oly-turn-dot" aria-hidden="true"></span>` +
      `<span>دور: <strong>${escapeHtml(turnTeam.name)}</strong></span>` +
      `<span class="oly-cat-tag">${escapeHtml(q.categoryName)}</span>` +
      `</div>` +
      `<div class="oly-question-box">${escapeHtml(q.question)}</div>` +
      `${answerBlock}` +
      `<div class="oly-award-section">` +
      `<div class="oly-award-heading">من أجاب بشكل صحيح؟ امنح النقاط:</div>` +
      `<div class="oly-award-grid">${awardButtons}</div>` +
      `<button type="button" class="oly-ghost-btn" data-oly-action="leg1-skip">` +
      `${icon("skip-forward", "oly-btn-svg")}<span>لا أحد / تخطي السؤال</span>` +
      `</button>` +
      `</div>` +
      `</div>`;
  }

  function renderLegBreakStage(bodyEl) {
    syncTeamTotals();
    const sorted = state.teams
      .slice()
      .sort((a, b) => b.total - a.total);

    const isBeforeLeg3 = state.nextLeg === 3;
    const title = isBeforeLeg3
      ? "استراحة قبل الشوط الحاسم!"
      : "انتهى الشوط الأول — الترتيب الحالي";
    const nextTitle = isBeforeLeg3
      ? "الشوط 3 (الحاسم): جولة البرق المضاعفة ×2"
      : "الشوط 2: جولة الجمهور";
    const nextDesc = isBeforeLeg3
      ? "60 ثانية مضاعفة النقاط (+200 لكل إجابة صحيحة) — فرصة ذهبية لقلب النتيجة!"
      : "سؤالان من أشهر إجابات الجمهور — اكشف الإجابات بالنقر واجمع النقاط لفريقك.";
    const ctaLabel = isBeforeLeg3 ? "ابدأ جولة البرق ×2" : "ابدأ الشوط الثاني (الجمهور)";
    const nextIcon = isBeforeLeg3 ? "zap" : "users";

    const standingsRows = sorted
      .map((team, rank) => {
        return (
          `<div class="oly-break-row${rank === 0 ? " is-first" : ""}" style="--oly-team-color:${escapeHtml(team.color)}">` +
          `<span class="oly-break-rank" dir="ltr">#${rank + 1}</span>` +
          `<span class="oly-score-dot" aria-hidden="true"></span>` +
          `<span class="oly-break-name">${escapeHtml(team.name)}</span>` +
          `<strong class="oly-break-total" dir="ltr">${team.total} نقطة</strong>` +
          `</div>`
        );
      })
      .join("");

    bodyEl.innerHTML =
      `<div class="oly-break-card">` +
      `<div class="oly-break-header">` +
      `<span class="oly-break-ico">${icon(isBeforeLeg3 ? "flame" : "trophy", "oly-break-svg")}</span>` +
      `<h3 class="oly-break-title">${escapeHtml(title)}</h3>` +
      `</div>` +
      `<div class="oly-break-standings">${standingsRows}</div>` +
      `<div class="oly-next-preview${isBeforeLeg3 ? " is-decider" : ""}">` +
      `<div class="oly-next-preview-head">${icon(nextIcon, "oly-inline-svg")}<strong>${escapeHtml(nextTitle)}</strong></div>` +
      `<p class="oly-next-preview-desc">${escapeHtml(nextDesc)}</p>` +
      `</div>` +
      `<button type="button" class="oly-primary-btn" data-oly-action="start-next-leg">` +
      `${icon("play", "oly-btn-svg")}<span>${escapeHtml(ctaLabel)}</span>` +
      `</button>` +
      `</div>`;
  }

  function renderLeg2Stage(bodyEl) {
    const q = state.leg2Questions[state.leg2Index];
    if (!q) {
      enterLegBreak(3);
      return;
    }

    const revealedCount = state.leg2RevealedMask.filter(Boolean).length;
    const allRevealed = revealedCount >= q.answers.length;

    const cardsHtml = q.answers
      .map((ans, idx) => {
        const isRev = Boolean(state.leg2RevealedMask[idx]);
        if (isRev) {
          return (
            `<button type="button" class="oly-crowd-card is-revealed" disabled>` +
            `<span class="oly-crowd-rank" dir="ltr">${idx + 1}</span>` +
            `<span class="oly-crowd-text">${escapeHtml(ans.text)}</span>` +
            `<strong class="oly-crowd-pts" dir="ltr">+${ans.points}</strong>` +
            `</button>`
          );
        }
        return (
          `<button type="button" class="oly-crowd-card is-hidden" ` +
          `data-oly-action="leg2-reveal-card" data-card-idx="${idx}">` +
          `<span class="oly-crowd-rank" dir="ltr">${idx + 1}</span>` +
          `<span class="oly-crowd-placeholder">اضغط لكشف الإجابة</span>` +
          `<span class="oly-crowd-pts-hidden" dir="ltr">?</span>` +
          `</button>`
        );
      })
      .join("");

    const awardButtons = state.teams
      .map((team, idx) => {
        const disabledAttr = state.leg2PoolPoints <= 0 ? " disabled" : "";
        return (
          `<button type="button" class="oly-award-team-btn" ` +
          `style="--oly-team-color:${escapeHtml(team.color)}" ` +
          `data-oly-action="leg2-award" data-team-idx="${idx}"${disabledAttr}>` +
          `<span class="oly-award-dot" aria-hidden="true"></span>` +
          `<span class="oly-award-name">${escapeHtml(team.name)}</span>` +
          `<span class="oly-award-pts" dir="ltr">+${state.leg2PoolPoints}</span>` +
          `</button>`
        );
      })
      .join("");

    bodyEl.innerHTML =
      `<div class="oly-stage-card">` +
      `<div class="oly-stage-meta-row">` +
      `<span class="oly-meta-pill">${icon("users", "oly-inline-svg")}<span>الشوط 2 • جولة الجمهور</span></span>` +
      `<span class="oly-meta-pill is-gold">رصيد المكشوف: <strong dir="ltr">${state.leg2PoolPoints}</strong></span>` +
      `<span class="oly-meta-counter" dir="ltr">${state.leg2Index + 1} / ${state.leg2Questions.length}</span>` +
      `</div>` +
      `<div class="oly-question-box">${escapeHtml(q.question)}</div>` +
      `<div class="oly-crowd-grid" aria-label="إجابات الجمهور">${cardsHtml}</div>` +
      `<div class="oly-crowd-tools">` +
      (!allRevealed
        ? `<button type="button" class="oly-secondary-btn" data-oly-action="leg2-reveal-all">` +
          `${icon("eye", "oly-btn-svg")}<span>كشف جميع الإجابات</span>` +
          `</button>`
        : "") +
      `</div>` +
      `<div class="oly-award-section">` +
      `<div class="oly-award-heading">` +
      (state.leg2PoolPoints > 0
        ? `امنح نقاط الإجابات المكشوفة (+${state.leg2PoolPoints}) للفريق المجيب:`
        : "اكشف إجابة واحدة على الأقل لتجميع النقاط ومنحها للفريق المجيب:") +
      `</div>` +
      `<div class="oly-award-grid">${awardButtons}</div>` +
      `<button type="button" class="oly-ghost-btn" data-oly-action="leg2-skip">` +
      `${icon("skip-forward", "oly-btn-svg")}<span>تخطي دون منح نقاط</span>` +
      `</button>` +
      `</div>` +
      `</div>`;
  }

  function formatTimerMMSS(sec) {
    const s = Math.max(0, Math.ceil(Number(sec) || 0));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function renderLeg3Stage(bodyEl) {
    const q = state.leg3Questions[state.leg3Index];
    if (!q || state.leg3TimeLeft <= 0) {
      finishOlympiad();
      return;
    }

    const activeTeam = state.teams[state.leg3TeamIdx] || state.teams[0];
    const pct = Math.max(0, Math.min(100, (state.leg3TimeLeft / LEG3_DURATION_SEC) * 100));

    const teamSelectorHtml = state.teams
      .map((team, idx) => {
        const isActive = idx === state.leg3TeamIdx;
        return (
          `<button type="button" class="oly-blitz-team-pill${isActive ? " is-active" : ""}" ` +
          `style="--oly-team-color:${escapeHtml(team.color)}" ` +
          `data-oly-action="leg3-select-team" data-team-idx="${idx}" aria-pressed="${isActive ? "true" : "false"}">` +
          `<span class="oly-score-dot" aria-hidden="true"></span>` +
          `<span>${escapeHtml(team.name)}</span>` +
          `</button>`
        );
      })
      .join("");

    bodyEl.innerHTML =
      `<div class="oly-stage-card is-blitz">` +
      `<div class="oly-stage-meta-row">` +
      `<span class="oly-meta-pill is-gold">${icon("zap", "oly-inline-svg")}<span>الشوط 3 • جولة البرق ×2</span></span>` +
      `<span class="oly-meta-pill is-flame">${icon("flame", "oly-inline-svg")}<span>+200 لكل إجابة صحيحة</span></span>` +
      `<span class="oly-meta-counter" dir="ltr">${state.leg3Index + 1} / ${state.leg3Questions.length}</span>` +
      `</div>` +
      `<div class="oly-blitz-timer-box">` +
      `<div class="oly-blitz-timer-top">` +
      `<span class="oly-blitz-timer-label">${icon("clock", "oly-inline-svg")}<span>الوقت المتبقي</span></span>` +
      `<strong id="oly-leg3-timer-readout" class="oly-blitz-timer-readout" dir="ltr">${formatTimerMMSS(state.leg3TimeLeft)}</strong>` +
      `</div>` +
      `<div class="oly-blitz-timer-track" aria-hidden="true">` +
      `<div id="oly-leg3-timer-fill" class="oly-blitz-timer-fill" style="width:${pct}%"></div>` +
      `</div>` +
      `</div>` +
      `<div class="oly-blitz-team-picker">` +
      `<span class="oly-blitz-picker-label">الفريق المجيب الآن:</span>` +
      `<div class="oly-blitz-team-pills" role="group" aria-label="اختر الفريق المجيب">${teamSelectorHtml}</div>` +
      `</div>` +
      `<div class="oly-question-box">${escapeHtml(q.question)}</div>` +
      `<div class="oly-host-answer-bar">` +
      `<span class="oly-host-answer-tag">الإجابة للمقدم:</span>` +
      `<strong class="oly-host-answer-val">${escapeHtml(q.answer)}</strong>` +
      `</div>` +
      `<div class="oly-blitz-actions">` +
      `<button type="button" class="oly-blitz-correct-btn" data-oly-action="leg3-correct">` +
      `${icon("check", "oly-btn-svg")}` +
      `<span>صحيح +200 (${escapeHtml(activeTeam ? activeTeam.name : "")})</span>` +
      `</button>` +
      `<button type="button" class="oly-blitz-skip-btn" data-oly-action="leg3-skip">` +
      `${icon("skip-forward", "oly-btn-svg")}<span>تخطي</span>` +
      `</button>` +
      `</div>` +
      `<button type="button" class="oly-ghost-btn oly-end-blitz-btn" data-oly-action="leg3-finish-now">` +
      `${icon("trophy", "oly-btn-svg")}<span>إنهاء الجولة وعرض التتويج</span>` +
      `</button>` +
      `</div>`;
  }

  function renderWinnerStage(bodyEl) {
    syncTeamTotals();
    const ranked = state.teams
      .map((team, idx) => ({ team, idx }))
      .sort((a, b) => b.team.total - a.team.total);

    const topScore = ranked.length > 0 ? ranked[0].team.total : 0;
    const leaders = ranked.filter((item) => item.team.total === topScore);
    const isDraw = ranked.length > 1 && leaders.length > 1;

    const heroTitle = isDraw
      ? "تعادل مثير في قمة الأولمبياد!"
      : `بطل أولمبياد تعليلة: ${ranked[0] ? ranked[0].team.name : ""}`;
    const heroSub = isDraw
      ? `تساوى ${leaders.map((l) => l.team.name).join(" و ")} برصيد ${topScore} نقطة`
      : `حسم السهرة بمجموع ${topScore} نقطة عبر الأشواط الثلاثة`;

    const tableRows = ranked
      .map(({ team }, rankIdx) => {
        const isTop = team.total === topScore && topScore > 0;
        return (
          `<tr class="${isTop ? "is-winner-row" : ""}">` +
          `<td class="oly-td-team">` +
          `<span class="oly-rank-badge" dir="ltr">#${rankIdx + 1}</span>` +
          `<span class="oly-score-dot" style="background:${escapeHtml(team.color)}" aria-hidden="true"></span>` +
          `<span class="oly-td-team-name">${escapeHtml(team.name)}</span>` +
          `</td>` +
          `<td dir="ltr">${team.legScores[0]}</td>` +
          `<td dir="ltr">${team.legScores[1]}</td>` +
          `<td dir="ltr">${team.legScores[2]}</td>` +
          `<td class="oly-td-total" dir="ltr"><strong>${team.total}</strong></td>` +
          `</tr>`
        );
      })
      .join("");

    bodyEl.innerHTML =
      `<div class="oly-winner-wrap">` +
      `<div class="oly-winner-hero">` +
      `<span class="oly-winner-crown">${icon(isDraw ? "trophy" : "crown", "oly-winner-crown-svg")}</span>` +
      `<span class="oly-winner-eyebrow">تتويج أولمبياد تعليلة</span>` +
      `<h3 class="oly-winner-title">${escapeHtml(heroTitle)}</h3>` +
      `<p class="oly-winner-sub">${escapeHtml(heroSub)}</p>` +
      `</div>` +
      `<div class="oly-table-wrap">` +
      `<table class="oly-breakdown-table" aria-label="تفصيل نقاط الأشواط الثلاثة">` +
      `<thead>` +
      `<tr>` +
      `<th>الفريق</th>` +
      `<th>شوط 1</th>` +
      `<th>شوط 2</th>` +
      `<th>شوط 3</th>` +
      `<th>المجموع</th>` +
      `</tr>` +
      `</thead>` +
      `<tbody>${tableRows}</tbody>` +
      `</table>` +
      `</div>` +
      `<div class="oly-winner-actions">` +
      `<button type="button" id="btn-oly-share-card" class="oly-primary-btn" data-oly-action="share-result-card">` +
      `${icon("camera", "oly-btn-svg")}<span>مشاركة بطاقة النتيجة (9:16)</span>` +
      `</button>` +
      `<div class="oly-winner-secondary-row">` +
      `<button type="button" class="oly-secondary-btn" data-oly-action="rematch-same-teams">` +
      `${icon("rotate-ccw", "oly-btn-svg")}<span>سهرة جديدة بنفس الفرق</span>` +
      `</button>` +
      `<button type="button" class="oly-ghost-btn" data-oly-action="close-modal">` +
      `${icon("x", "oly-btn-svg")}<span>إغلاق</span>` +
      `</button>` +
      `</div>` +
      `</div>` +
      `</div>`;
  }

  function render() {
    const bodyEl = getBodyEl();
    if (!bodyEl) return;

    renderTopBar();

    if (state.isLoading) {
      renderLoadingStage(bodyEl);
      return;
    }

    switch (state.stage) {
      case "setup":
        renderSetupStage(bodyEl);
        break;
      case "leg1":
        renderLeg1Stage(bodyEl);
        break;
      case "leg-break":
        renderLegBreakStage(bodyEl);
        break;
      case "leg2":
        renderLeg2Stage(bodyEl);
        break;
      case "leg3":
        renderLeg3Stage(bodyEl);
        break;
      case "winner":
        renderWinnerStage(bodyEl);
        break;
      default:
        renderSetupStage(bodyEl);
        break;
    }
  }

  /* =========================================================
     5) منطق الانتقال بين الأشواط والمؤقت
     ========================================================= */
  function readSetupTeamsFromDom() {
    const bodyEl = getBodyEl();
    const inputs = bodyEl ? Array.from(bodyEl.querySelectorAll("[data-oly-team-input]")) : [];
    const teams = [];
    for (let i = 0; i < state.teamCount; i++) {
      const raw = inputs[i] && typeof inputs[i].value === "string"
        ? inputs[i].value.trim()
        : (state.draftTeamNames[i] || "").trim();
      const name = raw || DEFAULT_TEAM_NAMES[i];
      state.draftTeamNames[i] = name;
      teams.push({
        id: `oly-team-${i + 1}`,
        name,
        color: TEAM_COLORS[i % TEAM_COLORS.length],
        legScores: [0, 0, 0],
        total: 0
      });
    }
    return teams;
  }

  async function startOlympiadWithTeams(teamsList) {
    clearLeg3Timer();
    state.teams = teamsList.map((t, idx) => ({
      id: t.id || `oly-team-${idx + 1}`,
      name: t.name || DEFAULT_TEAM_NAMES[idx],
      color: t.color || TEAM_COLORS[idx % TEAM_COLORS.length],
      legScores: [0, 0, 0],
      total: 0
    }));
    state.correctCounts = state.teams.map(() => 0);
    state.leg3CorrectTotal = 0;
    state.totalAttempted = 0;
    state.leg1Index = 0;
    state.leg1Revealed = false;
    state.leg2Index = 0;
    state.leg2RevealedMask = [];
    state.leg2PoolPoints = 0;
    state.leg3Index = 0;
    state.leg3TimeLeft = LEG3_DURATION_SEC;
    state.leg3TeamIdx = 0;
    state.nextLeg = 2;
    state.stage = "leg1";
    state.isLoading = true;
    render();

    await loadSessionQuestions();
    if (!state.isOpen) return;

    state.isLoading = false;
    state.stage = "leg1";
    triggerAudio("open");
    render();
  }

  function enterLegBreak(nextLegNumber) {
    clearLeg3Timer();
    syncTeamTotals();
    state.stage = "leg-break";
    state.nextLeg = nextLegNumber;
    triggerAudio("open");
    render();
  }

  function startLeg2() {
    clearLeg3Timer();
    state.stage = "leg2";
    state.leg2Index = 0;
    prepareLeg2Question(0);
    triggerAudio("open");
    render();
  }

  function prepareLeg2Question(index) {
    state.leg2Index = index;
    const q = state.leg2Questions[index];
    state.leg2RevealedMask = q && Array.isArray(q.answers) ? q.answers.map(() => false) : [];
    state.leg2PoolPoints = 0;
  }

  function startLeg3() {
    clearLeg3Timer();
    state.stage = "leg3";
    state.leg3Index = 0;
    state.leg3TimeLeft = LEG3_DURATION_SEC;
    state.leg3TeamIdx = 0;

    const modalEl = getModalEl();
    if (modalEl && global.TaaleelahGameFeel && typeof global.TaaleelahGameFeel.setTimerUrgency === "function") {
      global.TaaleelahGameFeel.setTimerUrgency(modalEl, state.leg3TimeLeft, true);
    }

    render();

    state.leg3TimerId = setInterval(() => {
      if (!state.isOpen || state.stage !== "leg3") {
        clearLeg3Timer();
        return;
      }
      state.leg3TimeLeft = Math.max(0, state.leg3TimeLeft - 1);

      const readoutEl = document.getElementById("oly-leg3-timer-readout");
      const fillEl = document.getElementById("oly-leg3-timer-fill");
      if (readoutEl) readoutEl.textContent = formatTimerMMSS(state.leg3TimeLeft);
      if (fillEl) {
        const pct = Math.max(0, Math.min(100, (state.leg3TimeLeft / LEG3_DURATION_SEC) * 100));
        fillEl.style.width = `${pct}%`;
      }

      const mEl = getModalEl();
      if (mEl && global.TaaleelahGameFeel && typeof global.TaaleelahGameFeel.setTimerUrgency === "function") {
        global.TaaleelahGameFeel.setTimerUrgency(mEl, state.leg3TimeLeft, state.leg3TimeLeft > 0);
      }

      if (state.leg3TimeLeft > 0 && state.leg3TimeLeft <= 5) {
        triggerAudio("tick", { urgent: true });
      }

      if (state.leg3TimeLeft <= 0) {
        triggerAudio("timeout");
        finishOlympiad();
      }
    }, 1000);
  }

  function finishOlympiad() {
    clearLeg3Timer();
    syncTeamTotals();
    state.stage = "winner";
    triggerAudio("complete");
    triggerHaptics("success");
    if (global.SeenJeemConfetti && typeof global.SeenJeemConfetti.launch === "function") {
      try {
        global.SeenJeemConfetti.launch();
      } catch (_err) {}
    }
    render();
  }

  function openOlympiadResultCard() {
    syncTeamTotals();
    const totalCorrect = state.correctCounts.reduce((acc, c) => acc + (Number(c) || 0), 0);
    const totalQ = Math.max(totalCorrect, state.totalAttempted, LEG1_POINTS.length + LEG2_COUNT);
    const overallAccuracy = totalQ > 0 ? Math.min(100, Math.round((totalCorrect / totalQ) * 100)) : 0;

    const payload = {
      teams: state.teams.map((t) => ({
        id: t.id,
        name: t.name,
        score: t.total
      })),
      analytics: {
        totalQuestions: totalQ,
        overallAccuracy,
        totalSteals: 0,
        totalDoubleWins: state.leg3CorrectTotal,
        teamStats: state.teams.map((t, idx) => {
          const correct = Number(state.correctCounts[idx]) || 0;
          return {
            name: t.name,
            correct,
            accuracy: totalQ > 0 ? Math.min(100, Math.round((correct / totalQ) * 100)) : 0
          };
        })
      },
      profileName: "أولمبياد تعليلة",
      theme: typeof deps.getTheme === "function" ? deps.getTheme() : "original",
      timestamp: Date.now()
    };

    if (typeof deps.openResultCard === "function") {
      deps.openResultCard(payload);
      return;
    }
    if (
      global.SeenJeemHostBridge &&
      typeof global.SeenJeemHostBridge.openResultCard === "function"
    ) {
      global.SeenJeemHostBridge.openResultCard(payload);
      return;
    }
    notifyToast("مولّد بطاقة النتيجة غير متاح حالياً", "warning");
  }

  /* =========================================================
     6) معالجة التفاعلات (Event Delegation)
     ========================================================= */
  function handleBodyClick(event) {
    const target = event.target && typeof event.target.closest === "function"
      ? event.target.closest("[data-oly-action]")
      : null;
    if (!target || target.disabled) return;

    const action = target.getAttribute("data-oly-action");
    if (!action) return;

    if (action === "set-team-count") {
      const count = Number(target.getAttribute("data-count"));
      if (count >= 2 && count <= 4 && count !== state.teamCount) {
        // حفظ القيم المكتوبة حالياً قبل إعادة الرسم
        const bodyEl = getBodyEl();
        if (bodyEl) {
          bodyEl.querySelectorAll("[data-oly-team-input]").forEach((inp) => {
            const idx = Number(inp.getAttribute("data-oly-team-input"));
            if (Number.isInteger(idx) && idx >= 0 && idx < 4) {
              state.draftTeamNames[idx] = inp.value;
            }
          });
        }
        state.teamCount = count;
        triggerHaptics("tap");
        render();
      }
      return;
    }

    if (action === "start-olympiad") {
      const teams = readSetupTeamsFromDom();
      triggerHaptics("tap");
      startOlympiadWithTeams(teams);
      return;
    }

    if (action === "leg1-reveal") {
      state.leg1Revealed = true;
      triggerHaptics("tap");
      render();
      return;
    }

    if (action === "leg1-award") {
      const teamIdx = Number(target.getAttribute("data-team-idx"));
      const q = state.leg1Questions[state.leg1Index];
      if (!q || !Number.isInteger(teamIdx) || teamIdx < 0 || teamIdx >= state.teams.length) return;
      addTeamPoints(teamIdx, 0, q.points);
      state.correctCounts[teamIdx] = (state.correctCounts[teamIdx] || 0) + 1;
      state.totalAttempted += 1;
      triggerAudio("correct");
      triggerHaptics("success");

      state.leg1Index += 1;
      state.leg1Revealed = false;
      if (state.leg1Index >= state.leg1Questions.length) {
        enterLegBreak(2);
      } else {
        render();
      }
      return;
    }

    if (action === "leg1-skip") {
      state.totalAttempted += 1;
      triggerHaptics("tap");
      state.leg1Index += 1;
      state.leg1Revealed = false;
      if (state.leg1Index >= state.leg1Questions.length) {
        enterLegBreak(2);
      } else {
        render();
      }
      return;
    }

    if (action === "start-next-leg") {
      triggerHaptics("tap");
      if (state.nextLeg === 2) {
        startLeg2();
      } else {
        startLeg3();
      }
      return;
    }

    if (action === "leg2-reveal-card") {
      const cardIdx = Number(target.getAttribute("data-card-idx"));
      const q = state.leg2Questions[state.leg2Index];
      if (!q || !q.answers[cardIdx] || state.leg2RevealedMask[cardIdx]) return;
      state.leg2RevealedMask[cardIdx] = true;
      state.leg2PoolPoints += Number(q.answers[cardIdx].points) || 0;
      triggerAudio("correct");
      triggerHaptics("tap");
      render();
      return;
    }

    if (action === "leg2-reveal-all") {
      const q = state.leg2Questions[state.leg2Index];
      if (!q) return;
      let added = 0;
      q.answers.forEach((ans, idx) => {
        if (!state.leg2RevealedMask[idx]) {
          state.leg2RevealedMask[idx] = true;
          added += Number(ans.points) || 0;
        }
      });
      state.leg2PoolPoints += added;
      triggerHaptics("tap");
      render();
      return;
    }

    if (action === "leg2-award") {
      const teamIdx = Number(target.getAttribute("data-team-idx"));
      if (state.leg2PoolPoints <= 0 || !Number.isInteger(teamIdx) || teamIdx < 0 || teamIdx >= state.teams.length) {
        return;
      }
      addTeamPoints(teamIdx, 1, state.leg2PoolPoints);
      state.correctCounts[teamIdx] = (state.correctCounts[teamIdx] || 0) + 1;
      state.totalAttempted += 1;
      triggerAudio("correct");
      triggerHaptics("success");

      const nextIdx = state.leg2Index + 1;
      if (nextIdx >= state.leg2Questions.length) {
        enterLegBreak(3);
      } else {
        prepareLeg2Question(nextIdx);
        render();
      }
      return;
    }

    if (action === "leg2-skip") {
      state.totalAttempted += 1;
      triggerHaptics("tap");
      const nextIdx = state.leg2Index + 1;
      if (nextIdx >= state.leg2Questions.length) {
        enterLegBreak(3);
      } else {
        prepareLeg2Question(nextIdx);
        render();
      }
      return;
    }

    if (action === "leg3-select-team") {
      const teamIdx = Number(target.getAttribute("data-team-idx"));
      if (Number.isInteger(teamIdx) && teamIdx >= 0 && teamIdx < state.teams.length) {
        state.leg3TeamIdx = teamIdx;
        triggerHaptics("tap");
        render();
      }
      return;
    }

    if (action === "leg3-correct") {
      if (state.stage !== "leg3") return;
      addTeamPoints(state.leg3TeamIdx, 2, LEG3_POINTS_PER_CORRECT);
      state.correctCounts[state.leg3TeamIdx] = (state.correctCounts[state.leg3TeamIdx] || 0) + 1;
      state.leg3CorrectTotal += 1;
      state.totalAttempted += 1;
      triggerAudio("correct");
      triggerHaptics("success");

      state.leg3Index += 1;
      if (state.leg3Index >= state.leg3Questions.length) {
        finishOlympiad();
      } else {
        render();
      }
      return;
    }

    if (action === "leg3-skip") {
      if (state.stage !== "leg3") return;
      state.totalAttempted += 1;
      triggerHaptics("tap");
      state.leg3Index += 1;
      if (state.leg3Index >= state.leg3Questions.length) {
        finishOlympiad();
      } else {
        render();
      }
      return;
    }

    if (action === "leg3-finish-now") {
      finishOlympiad();
      return;
    }

    if (action === "share-result-card") {
      triggerHaptics("tap");
      openOlympiadResultCard();
      return;
    }

    if (action === "rematch-same-teams") {
      triggerHaptics("tap");
      startOlympiadWithTeams(state.teams);
      return;
    }

    if (action === "close-modal") {
      close();
    }
  }

  function handleBodyInput(event) {
    const inp = event.target;
    if (!inp || !inp.hasAttribute || !inp.hasAttribute("data-oly-team-input")) return;
    const idx = Number(inp.getAttribute("data-oly-team-input"));
    if (Number.isInteger(idx) && idx >= 0 && idx < 4) {
      state.draftTeamNames[idx] = inp.value;
    }
  }

  function bindModalEvents() {
    if (boundEvents) return;
    const modalEl = getModalEl();
    const bodyEl = getBodyEl();
    const closeBtn = document.getElementById("btn-close-olympiad");
    if (!modalEl || !bodyEl) return;

    boundEvents = true;

    if (closeBtn) {
      closeBtn.addEventListener("click", () => close());
    }

    bodyEl.addEventListener("click", handleBodyClick);
    bodyEl.addEventListener("input", handleBodyInput);

    modalEl.addEventListener("click", (event) => {
      if (event.target === modalEl) {
        close();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !state.isOpen) return;
      const rcModal = document.getElementById("result-card-modal");
      if (rcModal && rcModal.classList.contains("open")) return;
      close();
    });
  }

  /* =========================================================
     7) الواجهة العامة: init / open / close / getState
     ========================================================= */
  function open() {
    const modalEl = getModalEl();
    if (!modalEl) return;

    bindModalEvents();
    clearLeg3Timer();

    state.isOpen = true;
    state.isLoading = false;
    state.stage = "setup";
    state.teams = [];
    state.leg1Questions = [];
    state.leg1Index = 0;
    state.leg1Revealed = false;
    state.leg2Questions = [];
    state.leg2Index = 0;
    state.leg2RevealedMask = [];
    state.leg2PoolPoints = 0;
    state.leg3Questions = [];
    state.leg3Index = 0;
    state.leg3TimeLeft = LEG3_DURATION_SEC;
    state.leg3TeamIdx = 0;
    state.nextLeg = 2;

    modalEl.hidden = false;
    modalEl.classList.add("open");
    modalEl.setAttribute("aria-hidden", "false");
    try {
      document.body.style.overflow = "hidden";
    } catch (_err) {}

    triggerAudio("open");
    triggerHaptics("tap");
    render();
  }

  function close() {
    clearLeg3Timer();
    state.isOpen = false;
    state.isLoading = false;

    const modalEl = getModalEl();
    if (modalEl) {
      modalEl.classList.remove("open", "is-timer-urgent");
      modalEl.hidden = true;
      modalEl.setAttribute("aria-hidden", "true");
    }

    try {
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) {
        document.body.style.overflow = "";
      }
    } catch (_err) {}
  }

  function getState() {
    syncTeamTotals();
    return {
      isOpen: state.isOpen,
      stage: state.stage,
      teams: state.teams.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        legScores: t.legScores.slice(),
        total: t.total
      })),
      leg1Questions: state.leg1Questions.slice(),
      leg1Index: state.leg1Index,
      leg2Questions: state.leg2Questions.slice(),
      leg2Index: state.leg2Index,
      leg3Questions: state.leg3Questions.slice(),
      leg3Index: state.leg3Index,
      leg3TimeLeft: state.leg3TimeLeft,
      leg3TimerId: state.leg3TimerId,
      leg3TeamIdx: state.leg3TeamIdx
    };
  }

  function init(options) {
    if (options && typeof options === "object") {
      if (typeof options.ensureCategoryMetaLoaded === "function") {
        deps.ensureCategoryMetaLoaded = options.ensureCategoryMetaLoaded;
      }
      if (typeof options.ensureCategoriesQuestionsLoaded === "function") {
        deps.ensureCategoriesQuestionsLoaded = options.ensureCategoriesQuestionsLoaded;
      }
      if (typeof options.getAllCategories === "function") {
        deps.getAllCategories = options.getAllCategories;
      }
      if (typeof options.showToast === "function") {
        deps.showToast = options.showToast;
      }
      if (typeof options.getTheme === "function") {
        deps.getTheme = options.getTheme;
      }
      if (typeof options.openResultCard === "function") {
        deps.openResultCard = options.openResultCard;
      }
      if (typeof options.onAudio === "function") {
        deps.onAudio = options.onAudio;
      }
      if (typeof options.onHaptics === "function") {
        deps.onHaptics = options.onHaptics;
      }
    }

    bindModalEvents();
    initialized = true;
    return api;
  }

  const api = Object.freeze({
    init,
    open,
    close,
    getState,
    isInitialized: () => initialized
  });

  global.TaaleelahOlympiad = api;
})(typeof window !== "undefined" ? window : globalThis);
