/**
 * استوديو الفئات الخاصة بالذكاء الاصطناعي (Al-Maidan AI Category Studio)
 * - مولّد برومبت احترافي جاهز للنسخ لجميع ألعاب المنصة:
 *   1) jeopardy    — سين جيم (لوحة الأسئلة)
 *   2) feud        — تحدي الجمهور (سألنا 100 شخص)
 *   3) bara_salfa  — مين برا السالفة
 *   4) blitz       — البرق السريع
 * - محلل ومدقّق JSON ذكي (parseAndValidateAICategoryJSON) يزيل الماركداون والنصوص التمهيدية
 *   ويعطي رسائل خطأ دقيقة برقم السؤال بدون تعطل.
 * - إدارة التخزين الخاص بحساب اللاعب (users/{uid}/customCategories + localStorage للزوار)
 *   والفئات المجتمعية المنشورة للجميع (publicCommunityCategories/{gameMode}/{id}).
 */
(function () {
  "use strict";

  const LOCAL_AI_CATS_KEY = "almaidan_ai_private_cats_v1";
  const PUBLIC_CACHE_KEY = "almaidan_public_community_cats_v1";

  const GAME_MODES = Object.freeze([
    {
      id: "jeopardy",
      label: "التحدي الثقافي — لوحة الأسئلة",
      shortLabel: "التحدي الثقافي",
      icon: "🎯",
      color: "#06b6d4",
      defaultCount: 18,
      unitLabel: "سؤال"
    },
    {
      id: "feud",
      label: "تحدي الجمهور — سألنا 100 شخص",
      shortLabel: "تحدي الجمهور",
      icon: "👥",
      color: "#f59e0b",
      defaultCount: 15,
      unitLabel: "سؤال"
    },
    {
      id: "bara_salfa",
      label: "برا السالفة",
      shortLabel: "برا السالفة",
      icon: "🕵️",
      color: "#a855f7",
      defaultCount: 24,
      unitLabel: "كلمة"
    },
    {
      id: "blitz",
      label: "البرق السريع (60 ثانية)",
      shortLabel: "البرق السريع",
      icon: "⚡",
      color: "#10b981",
      defaultCount: 20,
      unitLabel: "سؤال"
    }
  ]);

  const VALID_GAME_MODE_IDS = new Set(GAME_MODES.map((g) => g.id));

  function getGameModeMeta(modeId) {
    return GAME_MODES.find((g) => g.id === modeId) || GAME_MODES[0];
  }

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

  function makeSafeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  /**
   * جلب قائمة الفئات الحالية لأي لعبة لدعم خيار «توسيع فئة موجودة»
   */
  function getExistingCategoriesForGame(gameMode) {
    if (gameMode === "feud") {
      const bank = window.SeenJeemFamilyFeudBank;
      if (bank && typeof bank.getPackList === "function") {
        return bank
          .getPackList()
          .filter((p) => p && p.id && p.id !== "all" && !p.isUserCustom)
          .map((p) => ({ id: p.id, name: p.label || p.shortLabel || p.id, icon: p.icon || "👥" }));
      }
      return [];
    }

    if (gameMode === "bara_salfa") {
      const bank = window.SeenJeemBaraSalfaBank;
      if (bank && typeof bank.getAllCategories === "function") {
        return bank
          .getAllCategories()
          .filter((c) => c && c.id && c.builtin !== false)
          .map((c) => ({ id: c.id, name: c.name || c.id, icon: c.icon || "🕵️" }));
      }
      return [];
    }

    // jeopardy أو blitz
    const bridge = window.SeenJeemHostBridge;
    const allCats = bridge && typeof bridge.getAllCategories === "function" ? bridge.getAllCategories() : [];
    return allCats
      .filter((c) => {
        if (!c || !c.id || c.isUserCustom) return false;
        if (gameMode === "blitz" && (c.group === "visual" || c.group === "charades")) return false;
        return true;
      })
      .map((c) => ({ id: c.id, name: c.name || c.id, icon: c.icon || "🎯" }));
  }

  /**
   * الخطوة 1: مولّد البرومبت الاحترافي الصارم الجاهز للنسخ
   */
  function buildPrompt({
    gameMode = "jeopardy",
    actionType = "new",
    categoryName = "",
    targetCategoryId = "",
    targetCategoryName = "",
    count = 15
  } = {}) {
    const mode = VALID_GAME_MODE_IDS.has(gameMode) ? gameMode : "jeopardy";
    const action = actionType === "expand" ? "expand" : "new";
    const safeCount = Math.max(5, Math.min(50, Math.floor(Number(count) || 15)));
    const resolvedName =
      action === "expand"
        ? (targetCategoryName || categoryName || "الفئة المختارة").trim()
        : (categoryName || "اسم الفئة الجديدة").trim();
    const resolvedTargetId = action === "expand" ? String(targetCategoryId || "").trim() : "";

    const headerCommon = [
      `أنت خبير تصميم محتوى ألعاب مسابقات عربية لمنصة «تعليلة» (أسلوب عربي وأردني واضح وممتع ودقيق).`,
      action === "expand"
        ? `المهمة: توسيع فئة موجودة بعنوان «${resolvedName}» (معرّفها: ${resolvedTargetId || "target"}) بإضافة ${safeCount} عنصراً جديداً ومبتكراً دون تكرار الأسئلة التقليدية.`
        : `المهمة: إنشاء فئة جديدة كاملة بعنوان «${resolvedName}» تحتوي على ${safeCount} عنصراً فريداً وممتعاً.`,
      ``,
      `⚠️ قواعد الإخراج الصارمة (مهمة جداً):`,
      `- أخرج النتيجة بصيغة JSON صالحة 100% فقط (Strict Valid JSON).`,
      `- لا تكتب أي مقدمة أو شرح أو تعليق قبل أو بعد الـ JSON، ولا تضع علامات Markdown مثل \`\`\`json.`,
      `- استخدم علامات تنصيص مزدوجة قياسية " " فقط، بدون فواصل زائدة (trailing commas).`
    ];

    if (mode === "jeopardy") {
      const schemaExample = JSON.stringify(
        {
          meta: {
            gameMode: "jeopardy",
            actionType: action,
            categoryName: resolvedName,
            targetCategoryId: resolvedTargetId,
            icon: "🎯",
            description: "وصف مختصر للفئة"
          },
          questions: [
            {
              points: 200,
              question: "نص السؤال السهل والواضح هنا؟",
              answer: "الإجابة الدقيقة والمباشرة",
              hint: "تلميح اختياري يساعد الفريق"
            },
            {
              points: 400,
              question: "نص سؤال متوسط الصعوبة هنا؟",
              answer: "الإجابة الدقيقة",
              hint: "تلميح اختياري"
            },
            {
              points: 600,
              question: "نص سؤال صعب ومميّز هنا؟",
              answer: "الإجابة الدقيقة",
              hint: "تلميح اختياري"
            }
          ]
        },
        null,
        2
      );

      return [
        ...headerCommon,
        `- اللعبة المستهدفة: «التحدي الثقافي — لوحة الأسئلة» (Jeopardy).`,
        `- وزّع الأسئلة بالتساوي تقريباً بين مستويات الصعوبة الثلاثة: 200 (سهل)، 400 (متوسط)، 600 (صعب).`,
        `- كل سؤال يجب أن يحتوي على الحقول: "points" (رقم: 200 أو 400 أو 600)، "question" (نص واضح)، "answer" (إجابة محددة وصحيحة 100%)، و"hint" (تلميح مختصر اختياري).`,
        `- تأكّد من إنشاء ${safeCount} سؤالاً بالضبط داخل مصفوفة "questions".`,
        ``,
        `التزم بهذا القالب الحرفي للـ JSON:`,
        schemaExample
      ].join("\n");
    }

    if (mode === "feud") {
      const schemaExample = JSON.stringify(
        {
          meta: {
            gameMode: "feud",
            actionType: action,
            categoryName: resolvedName,
            targetCategoryId: resolvedTargetId,
            icon: "👥",
            description: "وصف مختصر لحزمة تحدي الجمهور"
          },
          questions: [
            {
              question: "سألنا 100 شخص: شيء تفعله فور عودتك للبيت بعد يوم طويل؟",
              answers: [
                { text: "تبديل الملابس ولبس بيجاما مريحة", points: 34, aliases: ["بيجاما", "اغير اواعيي", "ملابس البيت"] },
                { text: "تناول الطعام / الغداء", points: 23, aliases: ["اكل", "غداء", "عشاء"] },
                { text: "أخذ حمام ساخن (دش)", points: 16, aliases: ["دش", "حمام", "شاور"] },
                { text: "الاستلقاء وتصفح الموبايل", points: 13, aliases: ["انسدح", "موبايل", "كنباية"] },
                { text: "شرب قهوة أو شاي", points: 8, aliases: ["قهوة", "شاي", "نسكافيه"] },
                { text: "النوم / قيلولة سريعة", points: 6, aliases: ["نوم", "قيلولة"] }
              ]
            }
          ]
        },
        null,
        2
      );

      return [
        ...headerCommon,
        `- اللعبة المستهدفة: «تحدي الجمهور — سألنا 100 شخص» (Family Feud).`,
        `- ابدأ كل سؤال بصيغة طبيعية مثل: «سألنا 100 شخص: ...».`,
        `- يجب أن يحتوي كل سؤال على 6 إلى 8 إجابات داخل "answers" مرتّبة تنازلياً من الأعلى نقاطاً إلى الأقل.`,
        `- شرط رياضي إلزامي: مجموع "points" للإجابات داخل كل سؤال يجب أن يساوي 100 بالضبط (لا 99 ولا 101!).`,
        `- أضف لكل إجابة مصفوفة "aliases" تضم 2 إلى 5 مرادفات ذكية بالفصحى والعامية الأردنية/العربية لتسهيل المطابقة.`,
        `- تأكّد من إنشاء ${safeCount} سؤالاً بالضبط داخل مصفوفة "questions".`,
        ``,
        `التزم بهذا القالب الحرفي للـ JSON:`,
        schemaExample
      ].join("\n");
    }

    if (mode === "bara_salfa") {
      const wordCount = Math.max(8, safeCount);
      const schemaExample = JSON.stringify(
        {
          meta: {
            gameMode: "bara_salfa",
            actionType: action,
            categoryName: resolvedName,
            targetCategoryId: resolvedTargetId,
            icon: "🕵️",
            description: "فئة كلمات ملموسة ومشهورة للعبة برا السالفة"
          },
          questions: [
            { word: "منسف" },
            { word: "شاورما" },
            { word: "كنافة" },
            { word: "فلافل" },
            { word: "مقلوبة" },
            { word: "مسخن" },
            { word: "حمص" },
            { word: "قطايف" }
          ]
        },
        null,
        2
      );

      return [
        ...headerCommon,
        `- اللعبة المستهدفة: «برا السالفة» (Out of the Loop).`,
        `- المطلوب ${wordCount} كلمة عربية مألوفة وملموسة ومختلفة تماماً عن بعضها (بدون تكرار)، مناسبة لوصفها بالأسئلة غير المباشرة.`,
        `- كل عنصر داخل "questions" هو كائن يحتوي على {"word": "الكلمة"} (بحد أدنى 8 كلمات مختلفة).`,
        ``,
        `التزم بهذا القالب الحرفي للـ JSON:`,
        schemaExample
      ].join("\n");
    }

    // blitz — البرق السريع
    const schemaExample = JSON.stringify(
      {
        meta: {
          gameMode: "blitz",
          actionType: action,
          categoryName: resolvedName,
          targetCategoryId: resolvedTargetId,
          icon: "⚡",
          description: "أسئلة سريعة ومباشرة لجولة الـ 60 ثانية"
        },
        questions: [
          {
            question: "ما هي عاصمة الأردن؟",
            answer: "عمّان",
            hint: "مدينة التلال السبعة"
          },
          {
            question: "كم عدد لاعبي فريق كرة القدم داخل الملعب؟",
            answer: "11 لاعباً",
            hint: "يشمل حارس المرمى"
          }
        ]
      },
      null,
      2
    );

    return [
      ...headerCommon,
      `- اللعبة المستهدفة: «البرق السريع» (جولة 60 ثانية).`,
      `- يجب أن تكون الأسئلة قصيرة ومباشرة وسريعة القراءة (سطر واحد)، وإجاباتها مختصرة (كلمة إلى 4 كلمات) بدون صور أو ألغاز طويلة.`,
      `- كل سؤال يحتوي على "question" و"answer" و"hint" (اختياري).`,
      `- تأكّد من إنشاء ${safeCount} سؤالاً بالضبط داخل مصفوفة "questions".`,
      ``,
      `التزم بهذا القالب الحرفي للـ JSON:`,
      schemaExample
    ].join("\n");
  }

  /**
   * استخراج JSON نظيف من رد الذكاء الاصطناعي حتى لو تضمن ماركداون أو نصاً تمهيدياً/ختامياً
   */
  function extractJsonPayload(rawText) {
    let text = String(rawText || "").trim();
    if (!text) return "";

    // إزالة BOM
    text = text.replace(/^\uFEFF/, "");

    // استخراج ما داخل أول ```json ... ``` أو ``` ... ``` إن وجد
    const fenceMatch = text.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
    if (fenceMatch && fenceMatch[1]) {
      text = fenceMatch[1].trim();
    } else {
      text = text.replace(/^```(?:json|JSON)?\s*/i, "").replace(/\s*```$/i, "").trim();
    }

    // محاولة قص النص التمهيدي/الختامي حول أول { وآخر } (أو [ و ])
    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    const firstBracket = text.indexOf("[");
    const lastBracket = text.lastIndexOf("]");

    if (firstBrace !== -1 && lastBrace > firstBrace && (firstBracket === -1 || firstBrace < firstBracket)) {
      text = text.slice(firstBrace, lastBrace + 1);
    } else if (firstBracket !== -1 && lastBracket > firstBracket) {
      text = text.slice(firstBracket, lastBracket + 1);
    }

    // إصلاح الفواصل الزائدة الشائعة قبل } أو ]
    text = text.replace(/,\s*([}\]])/g, "$1");
    return text.trim();
  }

  function normalizeJeopardyPoints(raw) {
    const n = Number(raw);
    if (n === 200 || n === 400 || n === 600) return n;
    if (n > 0 && n <= 300) return 200;
    if (n > 300 && n <= 500) return 400;
    if (n > 500) return 600;
    return 200;
  }

  /**
   * الخطوة 2: محلل ومدقّق JSON ذكي يعيد إما بيانات منقّحة جاهزة أو أخطاء واضحة برقم السؤال
   */
  function parseAndValidateAICategoryJSON(rawText, fallbackMeta = {}) {
    const cleaned = extractJsonPayload(rawText);
    if (!cleaned) {
      return {
        ok: false,
        errors: ["لم يتم لصق أي نص JSON بعد. الصق رد الذكاء الاصطناعي أو ارفع ملف .json."]
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      return {
        ok: false,
        errors: [
          `تعذّر قراءة صيغة الـ JSON — تأكّد أنك نسخت رد الذكاء الاصطناعي كاملاً من أول قوس { حتى آخر قوس }. (${err.message})`
        ]
      };
    }

    // دعم لصق مصفوفة أسئلة مباشرة كاحتياط مع fallbackMeta
    let meta = {};
    let rawItems = [];
    if (Array.isArray(parsed)) {
      meta = { ...fallbackMeta };
      rawItems = parsed;
    } else if (parsed && typeof parsed === "object") {
      meta = { ...(fallbackMeta || {}), ...(parsed.meta && typeof parsed.meta === "object" ? parsed.meta : {}) };
      if (!meta.categoryName && typeof parsed.categoryName === "string") meta.categoryName = parsed.categoryName;
      if (!meta.categoryName && typeof parsed.name === "string") meta.categoryName = parsed.name;
      if (!meta.gameMode && typeof parsed.gameMode === "string") meta.gameMode = parsed.gameMode;
      if (!meta.actionType && typeof parsed.actionType === "string") meta.actionType = parsed.actionType;
      if (!meta.targetCategoryId && typeof parsed.targetCategoryId === "string") meta.targetCategoryId = parsed.targetCategoryId;

      if (Array.isArray(parsed.questions)) rawItems = parsed.questions;
      else if (Array.isArray(parsed.words)) rawItems = parsed.words;
      else if (Array.isArray(parsed.items)) rawItems = parsed.items;
    } else {
      return { ok: false, errors: ["البنية الجذرية يجب أن تكون كائن JSON يحتوي على meta و questions."] };
    }

    const rawMode = String(meta.gameMode || fallbackMeta.gameMode || "jeopardy").trim().toLowerCase();
    const gameMode = VALID_GAME_MODE_IDS.has(rawMode) ? rawMode : "jeopardy";
    const modeMeta = getGameModeMeta(gameMode);

    const actionType =
      String(meta.actionType || fallbackMeta.actionType || "new").trim().toLowerCase() === "expand"
        ? "expand"
        : "new";
    const targetCategoryId =
      actionType === "expand" ? String(meta.targetCategoryId || fallbackMeta.targetCategoryId || "").trim() : "";

    let categoryName = String(meta.categoryName || fallbackMeta.categoryName || "").trim();
    if (actionType === "expand" && !categoryName && fallbackMeta.targetCategoryName) {
      categoryName = String(fallbackMeta.targetCategoryName).trim();
    }

    const errors = [];
    if (!categoryName && actionType === "new") {
      errors.push("اسم الفئة (meta.categoryName) مفقود — يرجى كتابة اسم الفئة في الخطوة الأولى أو داخل الـ JSON.");
    }
    if (actionType === "expand" && !targetCategoryId) {
      errors.push("تم اختيار «توسيع فئة موجودة» لكن معرّف الفئة المستهدفة (targetCategoryId) غير محدد.");
    }
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      errors.push("مصفوفة الأسئلة (questions) فارغة أو غير موجودة في الـ JSON.");
      return { ok: false, errors };
    }

    const cleanQuestions = [];
    const seenKeys = new Set();

    if (gameMode === "jeopardy" || gameMode === "blitz") {
      rawItems.forEach((item, idx) => {
        const num = idx + 1;
        if (!item || typeof item !== "object") {
          errors.push(`السؤال #${num}: التنسيق غير صالح (يجب أن يكون كائناً يحتوي على question و answer).`);
          return;
        }
        const qText = String(item.question || item.q || "").trim();
        const aText = String(item.answer || item.a || "").trim();
        const hint = String(item.hint || item.explanation || "").trim().slice(0, 240);
        const pts = gameMode === "blitz" ? 200 : normalizeJeopardyPoints(item.points);

        if (qText.length < 4) {
          errors.push(`السؤال #${num}: نص السؤال قصير جداً أو مفقود.`);
          return;
        }
        if (!aText) {
          errors.push(`السؤال #${num}: حقل الإجابة (answer) مفقود.`);
          return;
        }
        if (gameMode === "jeopardy" && item.points !== undefined && ![200, 400, 600].includes(Number(item.points))) {
          errors.push(`السؤال #${num}: قيمة النقاط (${item.points}) غير صالحة — يجب أن تكون 200 أو 400 أو 600.`);
          return;
        }

        const dedupKey = qText.toLowerCase();
        if (seenKeys.has(dedupKey)) return;
        seenKeys.add(dedupKey);

        const rawVt = String(item.visualType || "normal").trim().toLowerCase() || "normal";
        const qEntry = {
          id: String(item.id || "").trim() || makeSafeId(gameMode === "blitz" ? "ai_bl" : "ai_sj"),
          points: pts,
          visualType: rawVt,
          question: qText.slice(0, 320),
          answer: aText.slice(0, 200),
          hint,
          explanation: String(item.explanation || "").trim().slice(0, 320)
        };
        if (typeof item.questionImage === "string" && item.questionImage.trim()) qEntry.questionImage = item.questionImage.trim();
        if (typeof item.answerImage === "string" && item.answerImage.trim()) qEntry.answerImage = item.answerImage.trim();
        if (Array.isArray(item.images) && item.images.length > 0) {
          qEntry.images = item.images.map((s) => String(s || "").trim()).filter(Boolean);
        }
        if (typeof item.mediaId === "string" && item.mediaId.trim()) qEntry.mediaId = item.mediaId.trim();
        if (rawVt === "video") {
          if (item.videoType) qEntry.videoType = String(item.videoType).trim().toLowerCase();
          if (item.videoUrl) qEntry.videoUrl = String(item.videoUrl).trim();
          if (item.videoId) qEntry.videoId = String(item.videoId).trim();
          if (item.videoMode) qEntry.videoMode = String(item.videoMode).trim().toLowerCase();
          if (item.startTime !== undefined && item.startTime !== null && item.startTime !== "" && Number.isFinite(Number(item.startTime))) {
            qEntry.startTime = Number(item.startTime);
          }
          if (item.endTime !== undefined && item.endTime !== null && item.endTime !== "" && Number.isFinite(Number(item.endTime))) {
            qEntry.endTime = Number(item.endTime);
          }
          if (item.revealEndTime !== undefined && item.revealEndTime !== null && item.revealEndTime !== "" && Number.isFinite(Number(item.revealEndTime))) {
            qEntry.revealEndTime = Number(item.revealEndTime);
          }
        }
        cleanQuestions.push(qEntry);
      });
    } else if (gameMode === "feud") {
      rawItems.forEach((item, idx) => {
        const num = idx + 1;
        if (!item || typeof item !== "object") {
          errors.push(`السؤال #${num}: التنسيق غير صالح.`);
          return;
        }
        const qText = String(item.question || item.prompt || "").trim();
        if (qText.length < 6) {
          errors.push(`السؤال #${num}: نص سؤال الاستطلاع مفقود أو قصير جداً.`);
          return;
        }
        if (!Array.isArray(item.answers) || item.answers.length < 4 || item.answers.length > 8) {
          errors.push(
            `السؤال #${num}: يجب أن يحتوي على 6 إلى 8 إجابات (المتوفر حالياً: ${Array.isArray(item.answers) ? item.answers.length : 0}).`
          );
          return;
        }

        const answers = [];
        let sum = 0;
        let badAns = false;
        item.answers.forEach((a, aIdx) => {
          const text = String((a && a.text) || "").trim();
          const pts = Math.round(Number(a && a.points));
          if (!text || !Number.isFinite(pts) || pts <= 0) {
            errors.push(`السؤال #${num} — الإجابة #${aIdx + 1}: نص الإجابة أو النقاط غير صالحة.`);
            badAns = true;
            return;
          }
          const rawAliases = Array.isArray(a.aliases) ? a.aliases : [];
          const aliases = Array.from(
            new Set(rawAliases.map((x) => String(x || "").trim()).filter(Boolean))
          ).slice(0, 8);
          if (aliases.length === 0) aliases.push(text);
          sum += pts;
          answers.push({ text: text.slice(0, 120), points: pts, aliases });
        });

        if (badAns) return;
        if (sum !== 100) {
          errors.push(`السؤال #${num} («${qText.slice(0, 36)}...»): مجموع نقاط الإجابات = ${sum} ويجب أن يساوي 100 بالضبط.`);
          return;
        }

        answers.sort((a, b) => b.points - a.points);
        const dedupKey = qText.toLowerCase();
        if (seenKeys.has(dedupKey)) return;
        seenKeys.add(dedupKey);

        cleanQuestions.push({
          id: makeSafeId("ai_ff"),
          question: qText.slice(0, 260),
          answers
        });
      });
    } else if (gameMode === "bara_salfa") {
      rawItems.forEach((item, idx) => {
        const num = idx + 1;
        const word =
          typeof item === "string"
            ? item.trim()
            : item && typeof item === "object"
              ? String(item.word || item.text || item.question || item.answer || "").trim()
              : "";
        if (!word || word.length > 48) {
          errors.push(`الكلمة #${num}: نص الكلمة مفقود أو طويل جداً.`);
          return;
        }
        const key = word.toLowerCase();
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        cleanQuestions.push({ id: makeSafeId("ai_bs"), word });
      });

      if (actionType === "new" && cleanQuestions.length < 8) {
        errors.push(`لعبة «برا السالفة» تتطلب 8 كلمات مختلفة على الأقل للفئة الجديدة (المتوفر: ${cleanQuestions.length}).`);
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors, partialCount: cleanQuestions.length };
    }

    if (cleanQuestions.length === 0) {
      return { ok: false, errors: ["لم يتم العثور على أي أسئلة صالحة بعد التصفية."] };
    }

    const icon =
      typeof meta.icon === "string" && meta.icon.trim() ? meta.icon.trim().slice(0, 8) : modeMeta.icon;
    const color =
      typeof meta.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(meta.color.trim())
        ? meta.color.trim()
        : modeMeta.color;
    const description = String(meta.description || "").trim().slice(0, 200);

    return {
      ok: true,
      errors: [],
      data: {
        id: makeSafeId("aicat"),
        gameMode,
        actionType,
        categoryName: categoryName || "فئة ذكية خاصة",
        targetCategoryId,
        icon,
        color,
        description,
        questions: cleanQuestions,
        createdAt: Date.now()
      }
    };
  }

  /**
   * مخزن موحّد يدمج فئات اللاعب الخاصة (Firebase users/{uid}/customCategories + localStorage)
   * والفئات المجتمعية المعتمدة (Firebase publicCommunityCategories)
   */
  class AICategoryStudioManager {
    constructor() {
      this._localPrivate = this._loadLocalPrivate();
      this._cloudPrivate = [];
      this._publicCategories = this._loadCachedPublic();
      this._listeners = new Set();
    }

    _loadLocalPrivate() {
      const list = safeReadJSON(LOCAL_AI_CATS_KEY, []);
      return Array.isArray(list) ? list.filter((x) => x && x.id && Array.isArray(x.questions)) : [];
    }

    _saveLocalPrivate() {
      safeWriteJSON(LOCAL_AI_CATS_KEY, this._localPrivate);
    }

    _loadCachedPublic() {
      const list = safeReadJSON(PUBLIC_CACHE_KEY, []);
      return Array.isArray(list) ? list.filter((x) => x && x.id && Array.isArray(x.questions)) : [];
    }

    _saveCachedPublic() {
      safeWriteJSON(PUBLIC_CACHE_KEY, this._publicCategories);
    }

    onChange(cb) {
      if (typeof cb !== "function") return () => {};
      this._listeners.add(cb);
      return () => this._listeners.delete(cb);
    }

    _emitChange() {
      this._listeners.forEach((cb) => {
        try {
          cb();
        } catch (_err) {}
      });
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        try {
          window.SeenJeemHostBridge.refreshCustomPacks();
        } catch (_err) {}
      }
    }

    setCloudPrivateCategories(list) {
      this._cloudPrivate = Array.isArray(list) ? list.filter((x) => x && x.id && Array.isArray(x.questions)) : [];
      this._emitChange();
    }

    setPublicCommunityCategories(list) {
      this._publicCategories = Array.isArray(list) ? list.filter((x) => x && x.id && Array.isArray(x.questions)) : [];
      this._saveCachedPublic();
      this._emitChange();
    }

    getPrivateCategories(gameMode = null) {
      const byId = new Map();
      this._localPrivate.forEach((c) => byId.set(c.id, { ...c, visibility: "private" }));
      this._cloudPrivate.forEach((c) => byId.set(c.id, { ...c, visibility: "private", syncedCloud: true }));
      const list = Array.from(byId.values()).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
      return gameMode ? list.filter((c) => c.gameMode === gameMode) : list;
    }

    getPublicCategories(gameMode = null) {
      const list = this._publicCategories
        .map((c) => ({ ...c, visibility: "public" }))
        .sort((a, b) => (Number(b.approvedAt || b.createdAt) || 0) - (Number(a.approvedAt || a.createdAt) || 0));
      return gameMode ? list.filter((c) => c.gameMode === gameMode) : list;
    }

    /**
     * حفظ فئة في حساب اللاعب الخاص (Firebase إن كان مسجلاً بجوجل + نسخة localStorage دائماً)
     */
    async savePrivateCategory(entry, { submitForPublic = false } = {}) {
      if (!entry || !entry.id) throw new Error("بيانات الفئة غير صالحة.");
      const cleanEntry = {
        id: entry.id,
        gameMode: entry.gameMode,
        actionType: entry.actionType || "new",
        categoryName: entry.categoryName,
        targetCategoryId: entry.targetCategoryId || "",
        icon: entry.icon || getGameModeMeta(entry.gameMode).icon,
        color: entry.color || getGameModeMeta(entry.gameMode).color,
        description: entry.description || "",
        questions: Array.isArray(entry.questions) ? entry.questions : [],
        createdAt: Number(entry.createdAt) || Date.now(),
        submissionStatus: submitForPublic ? "pending" : "private"
      };

      // 1) حفظ فوري محلياً (يعمل للزوار وأثناء انقطاع الشبكة)
      this._localPrivate = [cleanEntry, ...this._localPrivate.filter((c) => c.id !== cleanEntry.id)];
      this._saveLocalPrivate();

      let cloudSaved = false;
      let submissionResult = null;
      const platform = window.AlMaidanPlatform;
      const user = platform && typeof platform.getCurrentUser === "function" ? platform.getCurrentUser() : null;
      const isSignedIn = Boolean(user && !user.isAnonymous && user.uid);

      // 2) مزامنة إلى users/{uid}/customCategories/{id} إن كان مسجلاً بحساب جوجل
      if (isSignedIn && platform && typeof platform.saveUserCustomCategory === "function") {
        try {
          await platform.saveUserCustomCategory(cleanEntry);
          cloudSaved = true;
        } catch (_err) {}
      }

      // 3) إرسال نسخة لـ admin/pendingSubmissions/{submissionId} إن اختار اللاعب اقتراحها للنشر العام
      if (submitForPublic) {
        if (!isSignedIn) {
          submissionResult = { ok: false, requiresLogin: true };
        } else if (platform && typeof platform.submitCategoryForPublicReview === "function") {
          submissionResult = await platform.submitCategoryForPublicReview(cleanEntry);
        }
      }

      this._emitChange();
      return { ok: true, entry: cleanEntry, cloudSaved, submissionResult };
    }

    async deletePrivateCategory(id) {
      if (!id) return;
      this._localPrivate = this._localPrivate.filter((c) => c.id !== id);
      this._saveLocalPrivate();
      this._cloudPrivate = this._cloudPrivate.filter((c) => c.id !== id);

      const platform = window.AlMaidanPlatform;
      const user = platform && typeof platform.getCurrentUser === "function" ? platform.getCurrentUser() : null;
      if (user && !user.isAnonymous && platform && typeof platform.deleteUserCustomCategory === "function") {
        try {
          await platform.deleteUserCustomCategory(id);
        } catch (_err) {}
      }
      this._emitChange();
    }
  }

  const manager = new AICategoryStudioManager();

  window.AlMaidanAICategoryStudio = {
    GAME_MODES,
    getGameModeMeta,
    getExistingCategoriesForGame,
    buildPrompt,
    extractJsonPayload,
    parseAndValidateAICategoryJSON,
    manager
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = window.AlMaidanAICategoryStudio;
  }
})();
