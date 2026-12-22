/**
 * محرك وواجهة طور «🏁 تحدي الكل» — سباق إجابات اختيار من متعدد جماعي بالهواتف (Pack 19)
 * - يبني أسئلة اختيار من متعدد من 4 خيارات فريدة تلقائياً من بنك «سين جيم» وفئات المستخدم الخاصة
 * - آلة حالات من 5 مراحل: setup -> question (عدّاد 3..2..1 + مؤقت حي + ▲◆●■) -> reveal (إحصائية الأعمدة + النقاط) -> leaderboard (أفضل 5 + 🔥 + أسهم الترتيب) -> game_over (منصة 1/2/3 + Confetti + بطاقة نتيجة PNG)
 * - منع تسريب صارم: لا يُرسل correctIndex إلى publicState أو DOM قبل لحظة الكشف
 * - حفظ إحصائيات السباقات المكتملة في قاعة المشاهير (quiz-race-stats-v1) وبروفايل اللاعب
 */
(function () {
  "use strict";

  const OPTION_STYLES = Object.freeze([
    { key: "red", shape: "▲", letter: "أ" },
    { key: "blue", shape: "◆", letter: "ب" },
    { key: "amber", shape: "●", letter: "ج" },
    { key: "green", shape: "■", letter: "د" }
  ]);

  const MAX_ANSWER_LEN = 90;
  const UNSUITABLE_VISUAL_TYPES = new Set([
    "differences",
    "spot-diff",
    "audio",
    "mgk-movies",
    "mgk-series",
    "mgk-proverbs",
    "mgk-songs",
    "mgk-jobs",
    "mgk-animals",
    "mgk-objects",
    "mgk-actions"
  ]);

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toWesternDigits(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  }

  function toArabicIndicDigits(str) {
    return String(str).replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
  }

  function normalizeArabicAnswer(text) {
    if (typeof text !== "string") return "";
    return toWesternDigits(text)
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[.,،!؟?؛:«»"'()\[\]{}–—\-•|/\\]/g, " ")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function stripAlPrefix(norm) {
    if (!norm) return "";
    return norm
      .split(" ")
      .map((w) => (w.startsWith("ال") && w.length >= 5 ? w.slice(2) : w))
      .join(" ");
  }

  function countWords(text) {
    const clean = String(text || "").trim();
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
  }

  function extractParentheticalInfo(text) {
    const raw = String(text || "").trim();
    const matches = [];
    const re = /\(([^()]+)\)/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
      const inner = m[1].trim();
      if (inner) matches.push(inner);
    }
    const hasParens = matches.length > 0;
    const note = matches.join(" — ");
    let clean = raw
      .replace(/\s*\([^()]*\)\s*/g, " ")
      .replace(/\s+([،,؛:.؟?!])/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
    // إذا كان النص كله داخل قوسين، نُبقي المحتوى الداخلي بدلاً من نص فارغ
    if (!clean && note) clean = note;
    const hasLatinParens = hasParens && matches.some((s) => /[A-Za-z]/.test(s));
    const isShortLatinTag =
      hasParens &&
      matches.length === 1 &&
      /[A-Za-z]/.test(matches[0]) &&
      !/[\u0600-\u06FF]/.test(matches[0]) &&
      matches[0].length <= 28;
    return { raw, clean, note, hasParens, hasLatinParens, isShortLatinTag };
  }

  function stripParenthetical(text) {
    return extractParentheticalInfo(text).clean;
  }

  function shuffleArray(list, rng = Math.random) {
    const arr = Array.isArray(list) ? list.slice() : [];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function resolveMainGroupId(cat) {
    if (!cat || typeof cat !== "object") return "general-misc";
    if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.resolveMainCategoryId === "function") {
      return window.SeenJeemCategoryBrowser.resolveMainCategoryId(cat);
    }
    if (typeof cat.group === "string" && cat.group.trim()) return cat.group.trim();
    if (typeof cat.groupId === "string" && cat.groupId.trim()) return cat.groupId.trim();
    if (typeof cat.mainCategoryId === "string" && cat.mainCategoryId.trim()) return cat.mainCategoryId.trim();
    if (cat.isCustom) return "custom-packs";
    return "general-misc";
  }

  function resolveSemanticGroupKey(cat) {
    if (!cat || typeof cat !== "object") return "general-misc";
    const explicit =
      (typeof cat._adminGroupOverride === "string" && cat._adminGroupOverride.trim()) ||
      (typeof cat.group === "string" && cat.group.trim()) ||
      (typeof cat.groupId === "string" && cat.groupId.trim()) ||
      "";
    if (explicit) return explicit.toLowerCase();
    return String(resolveMainGroupId(cat) || "general-misc").trim().toLowerCase();
  }

  function isQuestionEligible(q, cat) {
    if (!q || typeof q !== "object") return false;
    if (q.disabled === true) return false;
    const vt = typeof q.visualType === "string" ? q.visualType.trim().toLowerCase() : "normal";
    if (UNSUITABLE_VISUAL_TYPES.has(vt) || vt.startsWith("mgk-")) return false;
    if (cat) {
      const cid = String(cat.id || "").toLowerCase();
      if (cat.isCharades || cid.startsWith("mgk-") || cat.group === "charades" || cid.includes("charades") || cid.includes("diff")) {
        return false;
      }
    }
    const prompt = typeof q.question === "string" ? q.question.trim() : "";
    const ans = typeof q.answer === "string" ? q.answer.trim() : "";
    if (!prompt || !ans || ans.length > MAX_ANSWER_LEN) return false;
    if (!normalizeArabicAnswer(ans)) return false;
    if (
      typeof window !== "undefined" &&
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.isQuestionVisualAssetReady === "function" &&
      !window.AlMaidanSmartImage.isQuestionVisualAssetReady(q)
    ) {
      return false;
    }
    return true;
  }

  /* =========================================================
     محرك تصنيف نوع الإجابة وتوليد البدائل المتقاربة الذكي (Smart Distractors)
     ========================================================= */

  const ARABIC_MONTH_MAX_DAYS = Object.freeze({
    يناير: 31,
    "كانون الثاني": 31,
    فبراير: 28,
    شباط: 28,
    مارس: 31,
    اذار: 31,
    ابريل: 30,
    نيسان: 30,
    مايو: 31,
    ايار: 31,
    يونيو: 30,
    حزيران: 30,
    يوليو: 31,
    تموز: 31,
    اغسطس: 31,
    اب: 31,
    سبتمبر: 30,
    ايلول: 30,
    اكتوبر: 31,
    "تشرين الاول": 31,
    نوفمبر: 30,
    "تشرين الثاني": 30,
    ديسمبر: 31,
    "كانون الاول": 31,
    محرم: 30,
    صفر: 29,
    رمضان: 30,
    شوال: 29,
    رجب: 30,
    شعبان: 29
  });

  const ODD_ONE_OUT_CUE_RE =
    /(الدخيل|المختلف|المختلفة|الشاذ|الشاذة|الغريب|الغريبة|لا ينتمي|لا تنتمي|ليس من|ليست من|لا يعتبر|لا تعتبر|لا يُعد|لا تُعد|لا يعد|لا تعد|الاستثناء|أي مما يلي ليس|أي من التالي ليس|أخرج الدخيل|حدد المختلف|ما الكلمة المختلفة|أيهما المختلف|أيها المختلف|أيهم المختلف|أيهن المختلفة|أيها لا|أيهن لا|أيهم لا|(?:أي|اي)\s+(?:من\s+)?(?:هذه|هؤلاء|التالي|التالية|الآتية|مما\s+يلي).{0,25}(?:ليس|ليست|لا\s+))/;

  const DUAL_BOUNDARY_WORDS = new Set([
    "بين",
    "في",
    "من",
    "على",
    "الي",
    "إلى",
    "عن",
    "هو",
    "هي",
    "كان",
    "كانت",
    "ايهما",
    "أيهما",
    "ايهن",
    "أيهن",
    "اكبر",
    "أكبر",
    "اصغر",
    "أصغر",
    "اطول",
    "أطول",
    "اقصر",
    "أقصر",
    "اقدم",
    "أقدم",
    "احدث",
    "أحدث",
    "اسرع",
    "أسرع",
    "ابطا",
    "أبطأ",
    "اعلى",
    "أعلى",
    "اعمق",
    "أعمق",
    "اكثر",
    "أكثر",
    "اقل",
    "أقل",
    "اقرب",
    "أقرب",
    "ابعد",
    "أبعد",
    "اثقل",
    "أثقل",
    "اخف",
    "أخف",
    "اغلى",
    "أغلى",
    "ارخص",
    "أرخص",
    "اسبق",
    "أسبق",
    "اقوى",
    "أقوى",
    "اضعف",
    "أضعف",
    "اوسع",
    "أوسع",
    "اضيق",
    "أضيق",
    "احر",
    "أحر",
    "ابرد",
    "أبرد",
    "يعيش",
    "تعيش",
    "يقع",
    "تقع",
    "ينتمي",
    "تنتمي",
    "تسمى",
    "يسمى",
    "يُسمى",
    "تُسمى",
    "تعتبر",
    "يعتبر",
    "تعد",
    "يعد",
    "يمتلك",
    "تمتلك",
    "لها",
    "له"
  ]);

  function cleanExtractedOption(str) {
    return String(str || "")
      .replace(/^[\s"'«»()\[\]:؛،,.\-–—•|]+/, "")
      .replace(/[\s"'«»()\[\]:؛،,.؟?!\-–—•|]+$/, "")
      .replace(/^[١-٩1-9]\s*[\)\.\-]\s*/, "")
      .trim();
  }

  function answersMatchLoosely(candidateText, answerText) {
    const cNorm = normalizeArabicAnswer(candidateText);
    const aNorm = normalizeArabicAnswer(answerText);
    if (!cNorm || !aNorm) return false;
    if (cNorm === aNorm) return true;
    const aCleanNorm = normalizeArabicAnswer(stripParenthetical(answerText));
    const cCleanNorm = normalizeArabicAnswer(stripParenthetical(candidateText));
    if (cCleanNorm && aCleanNorm && cCleanNorm === aCleanNorm) return true;
    const cNoAl = stripAlPrefix(cCleanNorm || cNorm);
    const aNoAl = stripAlPrefix(aCleanNorm || aNorm);
    if (cNoAl.length >= 3 && cNoAl === aNoAl) return true;
    // حالة وجود شرح إضافي بعد الإجابة بدون أقواس مثل «روسيا — مساحتها أكبر»
    const aHead = normalizeArabicAnswer(String(answerText || "").split(/[-–—:،(]/)[0]);
    if (aHead && (cNorm === aHead || (cNoAl.length >= 3 && cNoAl === stripAlPrefix(aHead)))) return true;
    return false;
  }

  function detectBooleanClassification(questionText, answerText) {
    const raw = String(answerText || "").trim();
    const qNorm = normalizeArabicAnswer(questionText);
    const strippedRaw = raw.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
    const m = strippedRaw.match(
      /^(صحيح|صح|خطأ|خطا|غلط|حقيقة|حقيقه|كذبة|كذبه|خرافة|خرافه|إشاعة|اشاعة|اشاعه|نعم|لا)(?:\s*(?:[-–—:،,.]|\(|$))/
    );
    if (!m) return null;
    const tok = normalizeArabicAnswer(m[1]);
    const rest = raw.slice(m[1].length).replace(/^[\s\-–—:،,.()]+/, "").replace(/\)\s*$/, "").trim();

    // حماية ضد الإجابات التي تبدأ بـ «لا» وليست نعم/لا (مثل «لا أحد»)
    if (tok === "لا") {
      const hasPunctAfter = /^لا\s*(?:$|[(\-–—:،,.])/.test(strippedRaw);
      const isYesNoQuestion = /^(هل|اصحيح|هل صحيح|صح ام|صح او)/.test(qNorm);
      if (!hasPunctAfter && !isYesNoQuestion) return null;
    }

    if (tok === "صح" || tok === "صحيح" || tok === "خطا" || tok === "غلط") {
      const qUsesSah = /(?:^|\s)صح(?:\s|$)/.test(qNorm);
      const isTrue = tok === "صح" || tok === "صحيح";
      if (tok === "غلط") {
        return { type: "boolean", canonicalCorrect: "غلط", pair: ["صح", "غلط"], extraNote: rest };
      }
      if (tok === "صح" || (tok === "خطا" && qUsesSah)) {
        return { type: "boolean", canonicalCorrect: isTrue ? "صح" : "خطأ", pair: ["صح", "خطأ"], extraNote: rest };
      }
      return { type: "boolean", canonicalCorrect: isTrue ? "صحيح" : "خطأ", pair: ["صحيح", "خطأ"], extraNote: rest };
    }

    if (tok === "حقيقه" || tok === "كذبه" || tok === "خرافه" || tok === "اشاعه") {
      const isFact = tok === "حقيقه";
      if (tok === "خرافه" || qNorm.includes("خرافه")) {
        return { type: "boolean", canonicalCorrect: isFact ? "حقيقة" : "خرافة", pair: ["حقيقة", "خرافة"], extraNote: rest };
      }
      if (tok === "اشاعه" || qNorm.includes("اشاعه")) {
        return { type: "boolean", canonicalCorrect: isFact ? "حقيقة" : "إشاعة", pair: ["حقيقة", "إشاعة"], extraNote: rest };
      }
      return { type: "boolean", canonicalCorrect: isFact ? "حقيقة" : "كذبة", pair: ["حقيقة", "كذبة"], extraNote: rest };
    }

    if (tok === "نعم" || tok === "لا") {
      return { type: "boolean", canonicalCorrect: tok === "نعم" ? "نعم" : "لا", pair: ["نعم", "لا"], extraNote: rest };
    }

    return null;
  }

  function extractOddOneOutClassification(questionText, answerText) {
    const q = String(questionText || "").trim();
    if (!ODD_ONE_OUT_CUE_RE.test(q)) return null;

    const segments = [];
    // 1) قائمة داخل أقواس
    const parenMatch = q.match(/\(([^()]{6,})\)/);
    if (parenMatch && parenMatch[1]) segments.push(parenMatch[1]);
    // 2) ما بعد آخر نقطتين رأسيتين
    const colonIdx = q.lastIndexOf(":");
    if (colonIdx >= 0 && colonIdx < q.length - 4) segments.push(q.slice(colonIdx + 1));
    // 3) ما بعد «بين» أو «التالي» أو «من بين»
    const betweenMatch = q.match(/(?:من بين|بين|التالي|التالية|الآتية|هذه\s+\S+)\s*[:؟?\-–—]?\s*(.+)$/);
    if (betweenMatch && betweenMatch[1]) segments.push(betweenMatch[1]);

    for (let s = 0; s < segments.length; s++) {
      let seg = segments[s].replace(/[؟?!.]+\s*$/, "").trim();
      let parts = [];

      // تقسيم مرقّم (1- ... 2- ... 3- ... 4- ...)
      if (/(?:^|\s)[١-٩1-9]\s*[\)\.\-]\s*/.test(seg)) {
        parts = seg
          .split(/(?:^|\s)[١-٩1-9]\s*[\)\.\-]\s*/)
          .map(cleanExtractedOption)
          .filter(Boolean);
      } else {
        parts = seg
          .split(/(?:[،,؛;•|]|\s+\/\s+|\s+[-–—]\s+)/)
          .map(cleanExtractedOption)
          .filter(Boolean);
      }

      // معالجة «و» قبل العنصر الرابع (مثل: التفاح، الموز، الجزر والبرتقال)
      if (parts.length === 3) {
        const last = parts[2];
        const splitWaw = last.match(/^(.+?)\s+و(?:\s+|(?=ال))(.+)$/);
        if (splitWaw && splitWaw[1] && splitWaw[2]) {
          parts = [parts[0], parts[1], cleanExtractedOption(splitWaw[1]), cleanExtractedOption(splitWaw[2])];
        }
      }

      if (parts.length !== 4) continue;

      // تنظيف واو العطف في بداية العنصر الأخير فقط إذا كان الباقي متسقاً
      const earlierHaveAl = parts.slice(0, 3).filter((p) => p.startsWith("ال")).length >= 2;
      parts = parts.map((item, idx) => {
        if (idx === 3) {
          if (/^و\s+/.test(item)) return item.replace(/^و\s+/, "").trim();
          if (earlierHaveAl && /^وال/.test(item) && !answersMatchLoosely(item, answerText)) {
            return item.slice(1).trim();
          }
          if (/^وال/.test(item) && answersMatchLoosely(item.slice(1), answerText)) {
            return item.slice(1).trim();
          }
        }
        return item;
      });

      const uniq = [];
      const seen = new Set();
      let valid = true;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const n = normalizeArabicAnswer(p);
        if (!p || p.length > MAX_ANSWER_LEN || !n || seen.has(n)) {
          valid = false;
          break;
        }
        seen.add(n);
        uniq.push(p);
      }
      if (!valid || uniq.length !== 4) continue;

      const matchIdx = uniq.findIndex((opt) => answersMatchLoosely(opt, answerText));
      if (matchIdx >= 0) {
        const pInfo = extractParentheticalInfo(answerText);
        return {
          type: "odd_one_out",
          options: uniq,
          canonicalCorrect: uniq[matchIdx],
          extraNote: pInfo.note || ""
        };
      }
    }

    return null;
  }

  function extractDualChoiceClassification(questionText, answerText) {
    const q = String(questionText || "").trim();
    const hasAm = /\s+أم\s+/.test(q);
    const hasAyyuhuma = /(?:^|\s)(?:أيهما|ايهما|أيهن|ايهن)(?:\s|$)/.test(q);
    if (!hasAm && !hasAyyuhuma) return null;

    // معالجة الصيغة المرمّزة صراحةً: (أ) ... أم (ب) ...
    const labeledMatch = q.match(/\(\s*أ\s*\)\s*(.+?)\s*[،,]?\s*أم\s*\(\s*ب\s*\)\s*(.+?)[؟?!.]*$/);
    if (labeledMatch && labeledMatch[1] && labeledMatch[2]) {
      const optA = cleanExtractedOption(labeledMatch[1]);
      const optB = cleanExtractedOption(labeledMatch[2]);
      if (optA && optB && optA.length <= MAX_ANSWER_LEN && optB.length <= MAX_ANSWER_LEN) {
        const stripAbPrefix = (s) => String(s || "").replace(/^\(?\s*[أب]\s*\)?\s*[-–—:.]?\s*/, "").trim();
        const ansCore = stripAbPrefix(answerText);
        const aHit = answersMatchLoosely(optA, ansCore);
        const bHit = answersMatchLoosely(optB, ansCore);
        if (aHit !== bHit) {
          const pInfo = extractParentheticalInfo(answerText);
          return {
            type: "dual_choice",
            options: [optA, optB],
            canonicalCorrect: aHit ? optA : optB,
            extraNote: pInfo.note || ""
          };
        }
      }
    }

    // البحث عن الفاصل الثنائي (الأولوية لـ «أم»، ثم «أو» عند وجود «أيهما» مع نقطتين)
    let splitRe = /\s+أم\s+/;
    if (!hasAm) {
      if (q.includes(":") && /\s+أو\s+/.test(q.slice(q.lastIndexOf(":")))) {
        splitRe = /\s+أو\s+/;
      } else {
        return null;
      }
    }

    const amParts = q.split(splitRe);
    if (amParts.length !== 2) return null;

    const rawLeftFull = amParts[0].replace(/[\s،,:;؛\-–—]+$/, "").trim();
    const rightOpt = cleanExtractedOption(amParts[1].replace(/[؟?!.]+\s*$/, ""));
    if (!rightOpt || rightOpt.length > MAX_ANSWER_LEN) return null;

    const rightWords = rightOpt.split(/\s+/).filter(Boolean);
    const leftCandidates = [];

    // 1) إذا وجد فاصل واضح قبل «أم» (: أو ، أو — أو ()
    const delimMatch = rawLeftFull.match(/[:،,(\-–—]\s*([^:،,(\-–—]+)$/);
    if (delimMatch && delimMatch[1]) {
      const seg = cleanExtractedOption(delimMatch[1]).replace(/^(?:هل|هو|هي|بين|من)\s+/, "").trim();
      if (seg) leftCandidates.push(seg);
    }

    // 2) مطابقة ذيل الجزء الأيسر مع الإجابة الصحيحة مباشرة (عندما تكون الإجابة هي الخيار الأول)
    const leftCleanFull = cleanExtractedOption(rawLeftFull);
    const leftTokens = leftCleanFull.split(/\s+/).filter(Boolean);
    const maxSuffix = Math.min(6, leftTokens.length);
    for (let k = 1; k <= maxSuffix; k++) {
      const tail = leftTokens.slice(leftTokens.length - k).join(" ");
      if (answersMatchLoosely(tail, answerText)) {
        leftCandidates.unshift(tail);
        break;
      }
    }

    // 3) قصّ ما بعد آخر كلمة فاصلة/حرف جر/اسم تفضيل في الجزء الأيسر
    for (let i = leftTokens.length - 1; i >= 0; i--) {
      const wNorm = normalizeArabicAnswer(leftTokens[i]);
      if (DUAL_BOUNDARY_WORDS.has(wNorm) && i < leftTokens.length - 1) {
        const afterBoundary = cleanExtractedOption(leftTokens.slice(i + 1).join(" "));
        if (afterBoundary) leftCandidates.push(afterBoundary);
        break;
      }
    }

    // 4) أخذ نفس عدد كلمات الخيار الأيمن من نهاية الجزء الأيسر
    if (rightWords.length >= 1 && leftTokens.length >= rightWords.length) {
      const sameLenTail = cleanExtractedOption(leftTokens.slice(leftTokens.length - rightWords.length).join(" "));
      if (sameLenTail) leftCandidates.push(sameLenTail);
    }

    // اختيار أفضل خيار أيسر صالح ومتوازن
    const rightNorm = normalizeArabicAnswer(rightOpt);
    for (let i = 0; i < leftCandidates.length; i++) {
      const leftOpt = cleanExtractedOption(leftCandidates[i]);
      const leftNorm = normalizeArabicAnswer(leftOpt);
      if (!leftOpt || !leftNorm || leftNorm === rightNorm) continue;
      if (leftOpt.length > MAX_ANSWER_LEN) continue;
      const leftWordCount = countWords(leftOpt);
      // تجنّب استخراج نص السؤال بالكامل كخيار أيسر
      if (leftWordCount > Math.max(6, rightWords.length + 3)) continue;
      if (/^(?:هل|أيهما|ايهما|أيهن|ايهن|ما|من)\s+/.test(leftOpt) && leftWordCount > rightWords.length + 1) continue;

      const leftMatches = answersMatchLoosely(leftOpt, answerText);
      const rightMatches = answersMatchLoosely(rightOpt, answerText);
      if (leftMatches !== rightMatches) {
        const pInfo = extractParentheticalInfo(answerText);
        return {
          type: "dual_choice",
          options: [leftOpt, rightOpt],
          canonicalCorrect: leftMatches ? leftOpt : rightOpt,
          extraNote: pInfo.note || ""
        };
      }
    }

    return null;
  }

  function detectYearClassification(answerText) {
    const pInfo = extractParentheticalInfo(answerText);
    const core = pInfo.clean;
    if (!core) return null;
    const useArabicDigits = /[٠-٩]/.test(core);
    const coreWestern = toWesternDigits(core);
    const m = coreWestern.match(/^((?:في\s+)?(?:عام|سنة)\s+)?(\d{4})(\s*(?:ق\.م\.?|هـ|م\.?|ميلادي|هجري))?$/);
    if (!m) return null;
    const year = parseInt(m[2], 10);
    if (!Number.isFinite(year) || year < 1000 || year > 2030) return null;
    const prefix = m[1] || "";
    const suffix = m[3] || "";
    const isHijri = /هـ|هجري/.test(suffix);
    return {
      type: "year",
      year,
      prefix,
      suffix,
      useArabicDigits,
      isHijri,
      displayCorrect: core,
      extraNote: pInfo.note || ""
    };
  }

  function detectNumberUnitClassification(answerText) {
    const pInfo = extractParentheticalInfo(answerText);
    const core = pInfo.clean;
    if (!core) return null;
    // استبعاد الإجابات المركّبة أو متعددة الفقرات (مثل إجابات الذاكرة)
    if (/[،,•]/.test(core.replace(/\d,\d{3}/g, "")) || core.includes(":")) return null;
    if (/^[0-9٠-٩]+\)/.test(core)) return null;

    const useArabicDigits = /[٠-٩]/.test(core);
    const coreWestern = toWesternDigits(core).replace(/٫/g, ".");
    const m = coreWestern.match(
      /^((?:حوالي|نحو|قرابة|تقريباً|تقريبا|أكثر من|اكثر من|أقل من|اقل من|ما يقارب)\s+)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s*)(.*)$/
    );
    if (!m) return null;

    const prefix = m[1] || "";
    const numStr = m[2];
    const sep = m[3] || "";
    const unit = (m[4] || "").trim();

    // يجب وجود وحدة/معدود (أو رقم غير سنة 4 أرقام)
    const cleanNumStr = numStr.replace(/,/g, "");
    const value = Number(cleanNumStr);
    if (!Number.isFinite(value) || value < 0) return null;

    // إذا كان فيه أرقام أخرى داخل الوحدة، نرفضه كـ number_unit بسيط
    if (/\d/.test(unit)) return null;

    // حد منطقي لعدد كلمات الوحدة (مثلاً: «كيلومتراً»، «لاعباً»، «أيار من كل عام»)
    const unitWords = countWords(unit);
    if (unitWords > 4) return null;

    // إذا لم توجد وحدة وكان الرقم 4 أرقام بين 1000 و2030، فهو سنة وليس number_unit
    if (!unit && Number.isInteger(value) && value >= 1000 && value <= 2030) return null;

    // إذا كانت الوحدة تبدأ بعلامة غير وحدة (أو نص غريب)
    if (!unit && !/^\d+(?:\.\d+)?$/.test(cleanNumStr)) return null;

    const dotIdx = cleanNumStr.indexOf(".");
    const decimals = dotIdx >= 0 ? cleanNumStr.length - dotIdx - 1 : 0;
    const hasThousandsSep = /,\d{3}/.test(numStr);

    return {
      type: "number_unit",
      value,
      decimals,
      hasThousandsSep,
      useArabicDigits,
      prefix,
      sep: unit ? (sep || (unit.startsWith("%") || unit.startsWith("°") ? "" : " ")) : "",
      unit,
      displayCorrect: core,
      extraNote: pInfo.note || ""
    };
  }

  function classifyAnswerType(questionText, answerText) {
    const qStr = String(questionText || "").trim();
    const aStr = String(answerText || "").trim();

    const boolHit = detectBooleanClassification(qStr, aStr);
    if (boolHit) return boolHit;

    const oddHit = extractOddOneOutClassification(qStr, aStr);
    if (oddHit) return oddHit;

    const dualHit = extractDualChoiceClassification(qStr, aStr);
    if (dualHit) return dualHit;

    const yearHit = detectYearClassification(aStr);
    if (yearHit) return yearHit;

    const numUnitHit = detectNumberUnitClassification(aStr);
    if (numUnitHit) return numUnitHit;

    return {
      type: "person_or_entity",
      parensInfo: extractParentheticalInfo(aStr)
    };
  }

  function formatYearValue(yearInt, meta) {
    const numTxt = meta.useArabicDigits ? toArabicIndicDigits(String(yearInt)) : String(yearInt);
    return `${meta.prefix}${numTxt}${meta.suffix}`;
  }

  function generateYearDistractors(meta, rng = Math.random) {
    const y = meta.year;
    const currentGregorian = new Date().getFullYear();
    const currentHijri = Math.round((currentGregorian - 622) * (33 / 32));
    const minYear = 1000;
    let maxYear = 2035;
    if (meta.isHijri) {
      maxYear = y <= currentHijri ? currentHijri : Math.min(1500, y + 8);
    } else if (y <= currentGregorian) {
      maxYear = currentGregorian;
    } else {
      maxYear = Math.min(2035, y + 8);
    }

    const negOffsets = [];
    const posOffsets = [];
    for (let d = 1; d <= 8; d++) {
      if (y - d >= minYear) negOffsets.push(-d);
      if (y + d <= maxYear) posOffsets.push(d);
    }

    const shuffledNeg = shuffleArray(negOffsets, rng);
    const shuffledPos = shuffleArray(posOffsets, rng);
    const pickedOffsets = [];

    // توزيع متوازن وعشوائي بين السنوات الأقدم والأحدث كي لا تكون الإجابة الصحيحة طرفية دائماً
    if (shuffledNeg.length > 0 && shuffledPos.length > 0) {
      const preferMoreNeg = rng() < 0.5;
      const firstPool = preferMoreNeg ? shuffledNeg : shuffledPos;
      const secondPool = preferMoreNeg ? shuffledPos : shuffledNeg;
      const takeFirst = Math.min(2, firstPool.length);
      for (let i = 0; i < takeFirst && pickedOffsets.length < 3; i++) pickedOffsets.push(firstPool[i]);
      for (let i = 0; i < secondPool.length && pickedOffsets.length < 3; i++) pickedOffsets.push(secondPool[i]);
      for (let i = takeFirst; i < firstPool.length && pickedOffsets.length < 3; i++) pickedOffsets.push(firstPool[i]);
    } else {
      const combined = shuffleArray([...shuffledNeg, ...shuffledPos], rng);
      for (let i = 0; i < combined.length && pickedOffsets.length < 3; i++) {
        pickedOffsets.push(combined[i]);
      }
    }

    // في حال ضاق النطاق جداً نوسّع تدريجياً مع الحفاظ على الحدود
    let expand = 9;
    while (pickedOffsets.length < 3 && expand <= 25) {
      if (y - expand >= minYear && !pickedOffsets.includes(-expand)) pickedOffsets.push(-expand);
      if (pickedOffsets.length < 3 && y + expand <= maxYear && !pickedOffsets.includes(expand)) pickedOffsets.push(expand);
      expand++;
    }

    return pickedOffsets.slice(0, 3).map((off) => formatYearValue(y + off, meta));
  }

  function formatNumberUnitValue(val, meta) {
    let numStr = meta.decimals > 0 ? val.toFixed(meta.decimals) : String(Math.round(val));
    if (meta.hasThousandsSep) {
      const parts = numStr.split(".");
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      numStr = parts.join(".");
    }
    if (meta.useArabicDigits) {
      numStr = toArabicIndicDigits(numStr).replace(/\./g, "٫");
    }
    return `${meta.prefix}${numStr}${meta.sep}${meta.unit}`.trim();
  }

  function detectMonthMaxDay(unit) {
    const uNorm = normalizeArabicAnswer(unit);
    if (!uNorm) return Infinity;
    const keys = Object.keys(ARABIC_MONTH_MAX_DAYS);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (uNorm === k || uNorm.startsWith(`${k} `)) {
        return ARABIC_MONTH_MAX_DAYS[k];
      }
    }
    return Infinity;
  }

  function detectRoundingSteps(val) {
    if (!Number.isInteger(val) || val < 20) return [1];
    const steps = [];
    if (val >= 100000 && val % 50000 === 0) steps.push(50000, 25000, 10000);
    else if (val >= 100000 && val % 10000 === 0) steps.push(10000, 5000);
    else if (val >= 10000 && val % 5000 === 0) steps.push(5000, 1000);
    else if (val >= 10000 && val % 1000 === 0) steps.push(1000, 500);
    else if (val >= 1000 && val % 500 === 0) steps.push(500, 100);
    else if (val >= 1000 && val % 100 === 0) steps.push(100, 50);
    else if (val >= 100 && val % 50 === 0) steps.push(25, 10, 5);
    else if (val >= 100 && val % 10 === 0) steps.push(10, 5);
    else if (val >= 20 && val % 5 === 0) steps.push(5);
    steps.push(1);
    return steps;
  }

  function generateNumberUnitDistractors(meta, rng = Math.random) {
    const val = meta.value;
    const isDecimal = meta.decimals > 0;
    const isPercent = meta.unit === "%" || meta.unit.startsWith("%") || normalizeArabicAnswer(meta.unit).startsWith("بالمئه");
    const monthMax = detectMonthMaxDay(meta.unit);

    const minVal = val === 0 ? 0 : isDecimal ? Math.pow(10, -meta.decimals) : 1;
    let maxVal = Infinity;
    if (isPercent && val <= 100) maxVal = 100;
    else if (Number.isFinite(monthMax) && val <= monthMax) maxVal = monthMax;

    const correctFormatted = formatNumberUnitValue(val, meta);
    const usedFormatted = new Set([correctFormatted]);
    const belowCands = [];
    const aboveCands = [];

    if (isDecimal) {
      // توليد أرقام عشرية قريبة ضمن ±10% إلى ±40% بنفس دقة الخانات العشرية
      const pctSteps = [0.1, 0.14, 0.18, 0.22, 0.26, 0.3, 0.35, 0.4];
      const base = val > 0 ? val : 1;
      for (let i = 0; i < pctSteps.length; i++) {
        const jitter = (rng() - 0.5) * 0.04;
        const factor = Math.max(0.1, Math.min(0.4, pctSteps[i] + jitter));
        const delta = base * factor;
        const low = Number((val - delta).toFixed(meta.decimals));
        const high = Number((val + delta).toFixed(meta.decimals));
        if (low >= minVal && low !== val) {
          const fmt = formatNumberUnitValue(low, meta);
          if (!usedFormatted.has(fmt)) {
            usedFormatted.add(fmt);
            belowCands.push(fmt);
          }
        }
        if (high <= maxVal && high !== val) {
          const fmt = formatNumberUnitValue(high, meta);
          if (!usedFormatted.has(fmt)) {
            usedFormatted.add(fmt);
            aboveCands.push(fmt);
          }
        }
      }
    } else {
      // أرقام صحيحة: نطاق ±10% إلى ±40% مع الحفاظ على درجة التدوير (مثل مضاعفات 10,000 أو 100 أو 5) لمنع كشف الرقم الصحيح بصرياً
      const minDelta = Math.max(1, Math.round(val * 0.1));
      const maxDelta = Math.max(3, Math.round(val * 0.4));
      const roundingSteps = detectRoundingSteps(val);

      for (let rs = 0; rs < roundingSteps.length && belowCands.length + aboveCands.length < 4; rs++) {
        const step = roundingSteps[rs];
        const deltas = new Set();
        if (step > 1) {
          const firstK = Math.max(1, Math.ceil(minDelta / step));
          const lastK = Math.floor(maxDelta / step);
          for (let k = firstK; k <= lastK && deltas.size < 24; k++) {
            deltas.add(k * step);
          }
        } else {
          const stepSpan = maxDelta - minDelta + 1;
          const sampleCount = Math.min(stepSpan, 24);
          if (stepSpan <= 24) {
            for (let d = minDelta; d <= maxDelta; d++) deltas.add(d);
          } else {
            for (let s = 0; s < sampleCount; s++) {
              const d = minDelta + Math.floor(((s + rng()) / sampleCount) * stepSpan);
              if (d >= minDelta && d <= maxDelta) deltas.add(d);
            }
          }
        }

        Array.from(deltas).forEach((d) => {
          const low = val - d;
          const high = val + d;
          if (low >= minVal && low !== val) {
            if (!(val >= 3 && low === 1 && meta.unit)) {
              const fmt = formatNumberUnitValue(low, meta);
              if (!usedFormatted.has(fmt)) {
                usedFormatted.add(fmt);
                belowCands.push(fmt);
              }
            }
          }
          if (high <= maxVal && high !== val) {
            const fmt = formatNumberUnitValue(high, meta);
            if (!usedFormatted.has(fmt)) {
              usedFormatted.add(fmt);
              aboveCands.push(fmt);
            }
          }
        });
      }

      // إذا كانت الأرقام صغيرة جداً نضيف بدائل موجبة قريبة إضافية
      if (belowCands.length + aboveCands.length < 3) {
        for (let d = 1; d <= 10 && belowCands.length + aboveCands.length < 6; d++) {
          const high = val + d;
          if (high <= maxVal) {
            const fmtH = formatNumberUnitValue(high, meta);
            if (!usedFormatted.has(fmtH)) {
              usedFormatted.add(fmtH);
              aboveCands.push(fmtH);
            }
          }
          const low = val - d;
          if (low >= minVal) {
            const fmtL = formatNumberUnitValue(low, meta);
            if (!usedFormatted.has(fmtL)) {
              usedFormatted.add(fmtL);
              belowCands.push(fmtL);
            }
          }
        }
      }
    }

    const shBelow = shuffleArray(belowCands, rng);
    const shAbove = shuffleArray(aboveCands, rng);
    const chosen = [];

    if (shBelow.length > 0 && shAbove.length > 0) {
      const preferBelowFirst = rng() < 0.5;
      const first = preferBelowFirst ? shBelow : shAbove;
      const second = preferBelowFirst ? shAbove : shBelow;
      const takeFirst = Math.min(2, first.length);
      for (let i = 0; i < takeFirst && chosen.length < 3; i++) chosen.push(first[i]);
      for (let i = 0; i < second.length && chosen.length < 3; i++) chosen.push(second[i]);
      for (let i = takeFirst; i < first.length && chosen.length < 3; i++) chosen.push(first[i]);
    } else {
      const merged = shuffleArray([...shBelow, ...shAbove], rng);
      for (let i = 0; i < merged.length && chosen.length < 3; i++) chosen.push(merged[i]);
    }

    return chosen.slice(0, 3);
  }

  function isLiteralInQuestion(candNorm, questionNorm) {
    if (!candNorm || !questionNorm) return false;
    if (` ${questionNorm} `.includes(` ${candNorm} `)) return true;
    if (candNorm.length >= 4 && questionNorm.includes(candNorm)) return true;
    const candNoAl = stripAlPrefix(candNorm);
    if (candNoAl.length >= 4 && ` ${questionNorm} `.includes(` ${candNoAl} `)) return true;
    return false;
  }

  function hasSubstringOverlap(candNorm, correctNorm) {
    if (!candNorm || !correctNorm) return true;
    if (candNorm === correctNorm) return true;
    if (candNorm.length >= 2 && correctNorm.length >= 2) {
      if (correctNorm.includes(candNorm) || candNorm.includes(correctNorm)) return true;
    }
    const cNoAl = stripAlPrefix(candNorm);
    const aNoAl = stripAlPrefix(correctNorm);
    if (cNoAl.length >= 3 && aNoAl.length >= 3) {
      if (cNoAl === aNoAl || aNoAl.includes(cNoAl) || cNoAl.includes(aNoAl)) return true;
    }
    return false;
  }

  function getFirstNormWord(norm) {
    if (!norm) return "";
    const idx = norm.indexOf(" ");
    return idx > 0 ? norm.slice(0, idx) : norm;
  }

  function isMultiPartVisualAnswer(text) {
    const raw = String(text || "");
    if (raw.includes("•") || /^[0-9٠-٩]+\)/.test(raw.trim())) return true;
    if (/،\s*ولون\s+/.test(raw) || /،\s*والرقم\s+/.test(raw)) return true;
    return false;
  }

  function buildCandidateRecord(q, cat, subId, groupId) {
    const raw = q.answer.trim();
    const pInfo = extractParentheticalInfo(raw);
    const classified = classifyAnswerType(q.question, raw);
    const normRaw = normalizeArabicAnswer(raw);
    const normClean = normalizeArabicAnswer(pInfo.clean);
    return {
      raw,
      clean: pInfo.clean,
      hasParens: pInfo.hasParens,
      hasLatinParens: pInfo.hasLatinParens,
      isShortLatinTag: pInfo.isShortLatinTag,
      answerType: classified.type,
      isMultiPart: isMultiPartVisualAnswer(raw),
      points: Number(q.points) || 200,
      categoryId: subId,
      groupId,
      normRaw,
      normClean,
      wordCountRaw: countWords(raw),
      wordCountClean: countWords(pInfo.clean),
      charLenRaw: raw.length,
      charLenClean: pInfo.clean.length,
      firstWordClean: getFirstNormWord(normClean),
      startsWithAl: /^ال/.test(pInfo.clean),
      hasLatin: /[A-Za-z]/.test(pInfo.clean)
    };
  }

  function scoreEntityCandidate(target, cand, keepParens, rng) {
    const targetLen = keepParens ? target.charLenRaw : target.charLenClean;
    const candLen = keepParens ? cand.charLenRaw : cand.charLenClean;
    const targetWords = keepParens ? target.wordCountRaw : target.wordCountClean;
    const candWords = keepParens ? cand.wordCountRaw : cand.wordCountClean;

    let score = 0;

    // 1) تطابق فئة النقاط (200 / 400 / 600)
    const ptsDiff = Math.abs((target.points || 200) - (cand.points || 200));
    if (ptsDiff === 0) score += 22;
    else if (ptsDiff <= 200) score += 12;

    // 2) تطابق نوع الإجابة
    if (cand.answerType === "person_or_entity") score += 20;

    // 3) تطابق التنسيق (الأقواس، اللغة، البادئة)
    if (keepParens) {
      if (cand.hasParens && cand.hasLatinParens === target.hasLatinParens) score += 26;
      else score -= 35;
    }
    if (cand.hasLatin === target.hasLatin) score += 10;
    if (target.firstWordClean && target.wordCountClean >= 2 && cand.wordCountClean >= 2 && cand.firstWordClean === target.firstWordClean) {
      score += 28;
    } else if (cand.startsWithAl === target.startsWithAl) {
      score += 6;
    }

    // 4) تقارب عدد الكلمات (فارق 0 إلى 1 يأخذ أعلى نقاط)
    const wordDiff = Math.abs(targetWords - candWords);
    if (wordDiff === 0) score += 26;
    else if (wordDiff === 1) score += 16;
    else if (wordDiff === 2) score += 4;
    else score -= 15 * (wordDiff - 2);

    // 5) تقارب طول النص (النسبة المثالية 0.65 إلى 1.45)
    const ratio = candLen / Math.max(1, targetLen);
    if (ratio >= 0.65 && ratio <= 1.45) {
      score += Math.round(24 * (1 - Math.abs(1 - ratio) / 0.45));
    } else if (ratio >= 0.5 && ratio <= 1.75) {
      score -= 8;
    } else {
      score -= 35;
    }

    // تنويع عشوائي خفيف بين المرشحين المتكافئين في كل جولة
    score += rng() * 6;
    return score;
  }

  function collectEntityDistractors({
    targetRecord,
    questionNorm,
    keepParens,
    subPool,
    groupPool,
    globalPool,
    rng
  }) {
    const targetText = keepParens ? targetRecord.raw : targetRecord.clean;
    const targetNorm = keepParens ? targetRecord.normRaw : targetRecord.normClean;
    const targetLen = targetText.length;
    const targetWords = keepParens ? targetRecord.wordCountRaw : targetRecord.wordCountClean;

    const picked = [];
    const usedNorm = new Set([targetNorm]);
    const usedNoAl = new Set();
    const tNoAl = stripAlPrefix(targetNorm);
    if (tNoAl.length >= 3) usedNoAl.add(tNoAl);

    const tryPass = (pool, { minRatio, maxRatio, maxWordDiff, requireParensMatch }) => {
      if (picked.length >= 3 || !Array.isArray(pool) || pool.length === 0) return;

      const eligible = [];
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[i];
        if (!cand) continue;
        if (!targetRecord.isMultiPart && cand.isMultiPart) continue;
        if (targetRecord.isMultiPart && !cand.isMultiPart) continue;
        // استبعاد الأنواع غير المتوافقة (سنوات، أرقام+وحدة، صح/خطأ)
        if (cand.answerType === "boolean" || cand.answerType === "year" || cand.answerType === "number_unit") continue;
        if (requireParensMatch && !(cand.hasParens && cand.hasLatinParens === targetRecord.hasLatinParens)) continue;

        const disp = keepParens ? cand.raw : cand.clean;
        const norm = keepParens ? cand.normRaw : cand.normClean;
        if (!disp || disp.length > MAX_ANSWER_LEN || !norm) continue;
        if (usedNorm.has(norm)) continue;

        const noAl = stripAlPrefix(norm);
        if (noAl.length >= 3 && usedNoAl.has(noAl)) continue;

        // استبعاد التطابق الجزئي (substring) مع الإجابة الصحيحة أو الظهور الحرفي داخل نص السؤال
        if (hasSubstringOverlap(norm, targetNorm)) continue;
        if (isLiteralInQuestion(norm, questionNorm)) continue;

        const candLen = disp.length;
        const ratio = candLen / Math.max(1, targetLen);
        if (ratio < minRatio || ratio > maxRatio) continue;

        const candWords = keepParens ? cand.wordCountRaw : cand.wordCountClean;
        if (Math.abs(candWords - targetWords) > maxWordDiff) continue;

        eligible.push({
          disp,
          norm,
          noAl,
          score: scoreEntityCandidate(targetRecord, cand, keepParens, rng)
        });
      }

      eligible.sort((a, b) => b.score - a.score);

      for (let i = 0; i < eligible.length && picked.length < 3; i++) {
        const item = eligible[i];
        if (usedNorm.has(item.norm)) continue;
        if (item.noAl.length >= 3 && usedNoAl.has(item.noAl)) continue;
        // التأكد أيضاً ألا يكون المرشح الجديد جزءاً نصياً من بديل تم اختياره مسبقاً
        let overlapsPicked = false;
        for (let p = 0; p < picked.length; p++) {
          if (hasSubstringOverlap(item.norm, picked[p].norm)) {
            overlapsPicked = true;
            break;
          }
        }
        if (overlapsPicked) continue;

        usedNorm.add(item.norm);
        if (item.noAl.length >= 3) usedNoAl.add(item.noAl);
        picked.push(item);
      }
    };

    // 1) نفس الفئة — تطابق عالٍ
    tryPass(subPool, { minRatio: 0.55, maxRatio: 1.85, maxWordDiff: 2, requireParensMatch: keepParens });
    // 2) نفس المجموعة — تطابق عالٍ
    tryPass(groupPool, { minRatio: 0.6, maxRatio: 1.65, maxWordDiff: 2, requireParensMatch: keepParens });
    // 3) نفس الفئة — نطاق أوسع قليلاً
    tryPass(subPool, { minRatio: 0.45, maxRatio: 2.1, maxWordDiff: 3, requireParensMatch: keepParens });
    // 4) نفس المجموعة — نطاق أوسع قليلاً
    tryPass(groupPool, { minRatio: 0.5, maxRatio: 1.95, maxWordDiff: 3, requireParensMatch: keepParens });
    // 5) حل أخير فقط: من خارج المجموعة بنفس النوع وبشرط طول وعدد كلمات متقارب جداً
    tryPass(globalPool, { minRatio: 0.65, maxRatio: 1.45, maxWordDiff: 1, requireParensMatch: keepParens });
    // 6) توسيع طفيف للحل الأخير إذا لم تكتمل 3 بدائل بعد
    tryPass(globalPool, { minRatio: 0.55, maxRatio: 1.85, maxWordDiff: 2, requireParensMatch: keepParens });

    return picked.map((x) => x.disp);
  }

  function resolveCustomOptions(q, correctAnswer, rng) {
    const nativeArr = Array.isArray(q.options) ? q.options : Array.isArray(q.choices) ? q.choices : null;
    if (!nativeArr || nativeArr.length < 2) return null;

    const uniq = [];
    const seenNorm = new Set();
    nativeArr.forEach((opt) => {
      const txt = String(opt || "").trim();
      const nrm = normalizeArabicAnswer(txt);
      if (txt && txt.length <= MAX_ANSWER_LEN && nrm && !seenNorm.has(nrm)) {
        seenNorm.add(nrm);
        uniq.push(txt);
      }
    });

    if (uniq.length < 2) return null;

    // التأكد من وجود الإجابة الصحيحة بين الخيارات المخصصة
    let correctIdx = uniq.findIndex((x) => normalizeArabicAnswer(x) === normalizeArabicAnswer(correctAnswer));
    if (correctIdx < 0) {
      correctIdx = uniq.findIndex((x) => answersMatchLoosely(x, correctAnswer));
    }

    if (correctIdx >= 0) {
      const matchedCorrect = uniq[correctIdx];
      const others = uniq.filter((_, i) => i !== correctIdx);
      if (uniq.length >= 4) {
        const finalFour = shuffleArray([matchedCorrect, ...others.slice(0, 3)], rng);
        return {
          options: finalFour,
          correctIndex: finalFour.indexOf(matchedCorrect),
          correctAnswer: matchedCorrect,
          answerType: "custom",
          extractedExplanation: ""
        };
      }
      if (uniq.length === 2) {
        const finalTwo = shuffleArray([matchedCorrect, others[0]], rng);
        return {
          options: finalTwo,
          correctIndex: finalTwo.indexOf(matchedCorrect),
          correctAnswer: matchedCorrect,
          answerType: "custom",
          extractedExplanation: ""
        };
      }
    } else if (correctAnswer && correctAnswer.length <= MAX_ANSWER_LEN && uniq.length >= 3) {
      // إذا لم تكن answer موجودة ضمن المصفوفة المخصصة، نضمن إدراجها مع 3 بدائل منها
      const finalFour = shuffleArray([correctAnswer, ...uniq.slice(0, 3)], rng);
      return {
        options: finalFour,
        correctIndex: finalFour.indexOf(correctAnswer),
        correctAnswer,
        answerType: "custom",
        extractedExplanation: ""
      };
    }

    return null;
  }

  function generateQuestionOptions(q, cat, pools, rng = Math.random, prebuiltRecord = null) {
    const prompt = String(q.question || "").trim();
    const correctAnswer = String(q.answer || "").trim();
    const questionNorm = normalizeArabicAnswer(prompt);

    // 1) دعم الخيارات المخصصة أولاً (مع الخلط والتأكد من وجود answer بينها)
    const customRes = resolveCustomOptions(q, correctAnswer, rng);
    if (customRes) return customRes;

    // 2) تصنيف نوع الإجابة تلقائياً
    const classified = classifyAnswerType(prompt, correctAnswer);

    // 3أ) boolean: خياران فقط (صحيح/خطأ أو حقيقة/كذبة أو نعم/لا)
    if (classified.type === "boolean") {
      const shuffled = shuffleArray(classified.pair, rng);
      const correctIndex = shuffled.indexOf(classified.canonicalCorrect);
      if (correctIndex >= 0 && shuffled.length === 2) {
        return {
          options: shuffled,
          correctIndex,
          correctAnswer: shuffled[correctIndex],
          answerType: "boolean",
          extractedExplanation: classified.extraNote || ""
        };
      }
    }

    // 3ب) odd_one_out: استخراج الخيارات الأربعة مباشرة من نص السؤال
    if (classified.type === "odd_one_out") {
      const shuffled = shuffleArray(classified.options, rng);
      const correctIndex = shuffled.indexOf(classified.canonicalCorrect);
      if (correctIndex >= 0 && shuffled.length === 4) {
        return {
          options: shuffled,
          correctIndex,
          correctAnswer: shuffled[correctIndex],
          answerType: "odd_one_out",
          extractedExplanation: classified.extraNote || ""
        };
      }
    }

    // 3ج) dual_choice: استخراج الخيارين مباشرة من نص السؤال (خياران فقط)
    if (classified.type === "dual_choice") {
      const shuffled = shuffleArray(classified.options, rng);
      const correctIndex = shuffled.indexOf(classified.canonicalCorrect);
      if (correctIndex >= 0 && shuffled.length === 2) {
        return {
          options: shuffled,
          correctIndex,
          correctAnswer: shuffled[correctIndex],
          answerType: "dual_choice",
          extractedExplanation: classified.extraNote || ""
        };
      }
    }

    // 3د) year: توليد 3 سنوات قريبة ومنطقية بنفس التنسيق
    if (classified.type === "year") {
      const distractors = generateYearDistractors(classified, rng);
      if (distractors.length === 3) {
        const displayCorrect = classified.displayCorrect;
        const shuffled = shuffleArray([displayCorrect, ...distractors], rng);
        const correctIndex = shuffled.indexOf(displayCorrect);
        if (correctIndex >= 0 && shuffled.length === 4) {
          return {
            options: shuffled,
            correctIndex,
            correctAnswer: displayCorrect,
            answerType: "year",
            extractedExplanation: classified.extraNote || ""
          };
        }
      }
    }

    // 3هـ) number_unit: توليد 3 أرقام قريبة بنفس الوحدة والدقة العددية
    if (classified.type === "number_unit") {
      const distractors = generateNumberUnitDistractors(classified, rng);
      if (distractors.length === 3) {
        const displayCorrect = classified.displayCorrect;
        const shuffled = shuffleArray([displayCorrect, ...distractors], rng);
        const correctIndex = shuffled.indexOf(displayCorrect);
        if (correctIndex >= 0 && shuffled.length === 4) {
          return {
            options: shuffled,
            correctIndex,
            correctAnswer: displayCorrect,
            answerType: "number_unit",
            extractedExplanation: classified.extraNote || ""
          };
        }
      }
    }

    // 3و) person_or_entity وبقية الأسئلة: نظام التشابه المتعدد الطبقات + توحيد العرض
    const subId = String((cat && (cat.id || cat.name)) || "");
    const groupId = resolveSemanticGroupKey(cat);
    const targetRecord = prebuiltRecord || buildCandidateRecord(q, cat, subId, groupId);
    const subPool = (pools && pools.bySubId && pools.bySubId.get(subId)) || [];
    const groupPool = (pools && pools.byGroupId && pools.byGroupId.get(groupId)) || [];
    const globalPool = (pools && pools.global) || [];

    // إذا كانت الإجابة تحتوي على أقواس إنجليزية مختصرة (مثل (Hg) أو (Vitamin D))،
    // نُبقي الأقواس فقط إذا توفرت 3 بدائل متوافقة بنفس تنسيق الأقواس! وإلا نزيل الأقواس من الكل بالتساوي
    let distractors = [];
    let displayCorrect = targetRecord.clean;
    let extractedExplanation = targetRecord.hasParens ? extractParentheticalInfo(correctAnswer).note : "";

    if (targetRecord.isShortLatinTag) {
      const parensDistractors = collectEntityDistractors({
        targetRecord,
        questionNorm,
        keepParens: true,
        subPool,
        groupPool: groupId !== "general-misc" ? groupPool : [],
        globalPool: [], // لا نلجأ لخارج المجموعة فقط لأجل الأقواس
        rng
      });
      if (parensDistractors.length === 3) {
        distractors = parensDistractors;
        displayCorrect = targetRecord.raw;
        extractedExplanation = "";
      }
    }

    if (distractors.length < 3) {
      distractors = collectEntityDistractors({
        targetRecord,
        questionNorm,
        keepParens: false,
        subPool,
        groupPool,
        globalPool,
        rng
      });
      displayCorrect = targetRecord.clean;
    }

    if (distractors.length < 3) return null;

    const shuffled = shuffleArray([displayCorrect, ...distractors], rng);
    const correctIndex = shuffled.indexOf(displayCorrect);
    if (correctIndex < 0 || shuffled.length !== 4) return null;

    return {
      options: shuffled,
      correctIndex,
      correctAnswer: displayCorrect,
      answerType: "person_or_entity",
      extractedExplanation
    };
  }

  /**
   * بناء مجموعة أسئلة اختيار من متعدد ذكية ومتقاربة لطور «تحدي الكل / البطولة»
   * - يدعم الخيارات المخصصة (options/choices) أولاً وملفات taaleelah-tournament.json (schemaVersion: 3)
   * - يصنّف نوع الإجابة تلقائياً (year / number_unit / boolean / dual_choice / odd_one_out / person_or_entity)
   * - يطبّق نظام تقييم التشابه متعدد المستويات وتوحيد التنسيق ومنع التسريب البصري
   */
  function buildQuizRaceDeck({
    categories = [],
    scope = "all", // "all" | "main" | "sub"
    selectedMainId = "",
    selectedSubIds = [],
    questionCount = 10,
    rng = Math.random
  } = {}) {
    // دعم تمرير مصفوفة فئات أو كائن ملف taaleelah-tournament.json (schemaVersion: 3) مباشرة
    const rawCats = Array.isArray(categories)
      ? categories
      : categories && typeof categories === "object" && Array.isArray(categories.categories)
        ? categories.categories
        : [];
    const allCats = rawCats.filter((c) => c && c.isActive !== false && !c.archived && Array.isArray(c.questions));

    // فهرسة سجلات الإجابات الصالحة حسب الفئة الفرعية والمجموعة والبنك العام (مرة واحدة فقط)
    const bySubId = new Map();
    const byGroupId = new Map();
    const globalPool = [];
    const recByQuestion = new WeakMap();
    const subSet = new Set(Array.isArray(selectedSubIds) ? selectedSubIds : []);

    allCats.forEach((cat) => {
      const subId = String(cat.id || cat.name || "");
      const groupId = resolveSemanticGroupKey(cat);
      if (!bySubId.has(subId)) bySubId.set(subId, []);
      if (!byGroupId.has(groupId)) byGroupId.set(groupId, []);

      cat.questions.forEach((q) => {
        if (!isQuestionEligible(q, cat)) return;
        const rec = buildCandidateRecord(q, cat, subId, groupId);
        recByQuestion.set(q, rec);
        bySubId.get(subId).push(rec);
        byGroupId.get(groupId).push(rec);
        globalPool.push(rec);
      });
    });

    const pools = { bySubId, byGroupId, global: globalPool };

    const filteredCats = allCats.filter((cat) => {
      const subId = String(cat.id || cat.name || "");
      const mainId = resolveMainGroupId(cat);
      const groupId = resolveSemanticGroupKey(cat);
      if (scope === "main" && selectedMainId) {
        return mainId === selectedMainId || groupId === String(selectedMainId).toLowerCase();
      }
      if (scope === "sub" && subSet.size > 0) return subSet.has(subId);
      return true;
    });

    const eligibleEntries = [];
    const seenQIds = new Set();

    filteredCats.forEach((cat) => {
      const subId = String(cat.id || cat.name || "");
      const mainId = resolveMainGroupId(cat);

      cat.questions.forEach((q, idx) => {
        if (!isQuestionEligible(q, cat)) return;
        const qId = String(q.id || `qr_${subId}_${idx}`);
        if (seenQIds.has(qId)) return;
        seenQIds.add(qId);
        eligibleEntries.push({
          q,
          cat,
          subId,
          mainId,
          qId,
          rec: recByQuestion.get(q) || null
        });
      });
    });

    const limit = Math.max(1, Math.floor(Number(questionCount) || 10));
    const shuffledEntries = shuffleArray(eligibleEntries, rng);
    const deck = [];
    let skippedCount = 0;

    for (let i = 0; i < shuffledEntries.length && deck.length < limit; i++) {
      const entry = shuffledEntries[i];
      const { q, cat, subId, mainId, qId, rec } = entry;
      const built = generateQuestionOptions(q, cat, pools, rng, rec);
      if (!built || !Array.isArray(built.options) || built.options.length < 2 || built.correctIndex < 0) {
        skippedCount++;
        continue;
      }

      const imgRaw =
        (typeof q.questionImage === "string" && q.questionImage.trim()) ||
        (typeof q.image === "string" && q.image.trim()) ||
        (typeof q.imageUrl === "string" && q.imageUrl.trim()) ||
        "";
      const baseExplanation = typeof q.explanation === "string" ? q.explanation.trim() : "";
      const finalExplanation = baseExplanation || built.extractedExplanation || "";

      deck.push({
        id: qId,
        prompt: q.question.trim(),
        imageUrl: imgRaw,
        options: built.options,
        correctIndex: built.correctIndex,
        correctAnswer: built.correctAnswer,
        answerType: built.answerType,
        points: Number(q.points) || 200,
        explanation: finalExplanation,
        answerImage: typeof q.answerImage === "string" ? q.answerImage.trim() : "",
        categoryId: subId,
        categoryName: String(cat.name || "منوّعات"),
        categoryIcon: String(cat.icon || "🎯"),
        mainCategoryId: mainId
      });
    }

    const totalAvailable = Math.max(deck.length, eligibleEntries.length - skippedCount);
    return {
      totalAvailable,
      deck
    };
  }

  function countEligibleQuizRaceQuestions({
    categories = [],
    scope = "all",
    selectedMainId = "",
    selectedSubIds = []
  } = {}) {
    const rawCats = Array.isArray(categories)
      ? categories
      : categories && typeof categories === "object" && Array.isArray(categories.categories)
        ? categories.categories
        : [];
    const allCats = rawCats.filter((c) => c && c.isActive !== false && !c.archived && Array.isArray(c.questions));
    const subSet = new Set(Array.isArray(selectedSubIds) ? selectedSubIds : []);
    const seenQIds = new Set();
    let count = 0;

    allCats.forEach((cat) => {
      const subId = String(cat.id || cat.name || "");
      const mainId = resolveMainGroupId(cat);
      const groupId = resolveSemanticGroupKey(cat);
      if (scope === "main" && selectedMainId) {
        if (mainId !== selectedMainId && groupId !== String(selectedMainId).toLowerCase()) return;
      } else if (scope === "sub" && subSet.size > 0) {
        if (!subSet.has(subId)) return;
      }
      cat.questions.forEach((q, idx) => {
        if (!isQuestionEligible(q, cat)) return;
        const qId = String(q.id || `qr_${subId}_${idx}`);
        if (seenQIds.has(qId)) return;
        seenQIds.add(qId);
        count++;
      });
    });

    return count;
  }

  /**
   * معادلة احتساب نقاط سؤال واحد (الأساسية 500 + سرعة حتى 500 + بونص سلسلة +100..+300)
   */
  function computeQuizRaceScore({
    isCorrect = false,
    remainingMs = 0,
    totalMs = 15000,
    prevStreak = 0,
    streakBonusEnabled = true
  } = {}) {
    if (!isCorrect) {
      return {
        isCorrect: false,
        basePoints: 0,
        speedBonus: 0,
        streakBonus: 0,
        earnedPoints: 0,
        nextStreak: 0
      };
    }
    const safeTotal = Math.max(1000, Number(totalMs) || 15000);
    const safeRem = Math.max(0, Math.min(safeTotal, Number(remainingMs) || 0));
    const basePoints = 500;
    const speedBonus = Math.round(500 * (safeRem / safeTotal));
    const nextStreak = Math.max(0, Math.floor(Number(prevStreak) || 0)) + 1;
    const streakBonus =
      streakBonusEnabled && nextStreak >= 2 ? Math.min(300, (nextStreak - 1) * 100) : 0;
    return {
      isCorrect: true,
      basePoints,
      speedBonus,
      streakBonus,
      earnedPoints: basePoints + speedBonus + streakBonus,
      nextStreak
    };
  }

  class QuizRaceController {
    constructor() {
      this.modal = null;
      this.body = null;
      this.isOpenFlag = false;
      this.fullDisplayMode = false;

      // إعدادات السباق
      this.config = {
        scope: "all", // "all" | "main" | "sub"
        selectedMainId: "",
        selectedSubIds: [],
        questionCount: 10,
        timerSeconds: 15,
        streakBonusEnabled: true,
        autoAdvanceEnabled: false
      };

      // حالة الغرفة اللاسلكية
      this.room = {
        active: false,
        connected: false,
        code: "",
        playerUrl: "",
        joinLocked: false,
        playersMap: {},
        feedback: "",
        feedbackKind: "info"
      };

      // حالة السباق (البيانات السرية في ذاكرة المقدّم فقط!)
      this.phase = "setup"; // setup | question | reveal | leaderboard | game_over
      this.raceId = "";
      this._secretDeck = [];
      this.questionIndex = 0;
      this.countdownNumber = 0;
      this._questionStartServerMs = 0;
      this._questionEndServerMs = 0;
      this._answersMap = {}; // { uid: { questionIndex, optionIndex, submittedAtMs } }
      this._playerStats = {}; // { uid: { uid, name, avatar, score, streak, bestStreak, correctCount, answeredCount, fastestMs, prevRank } }
      this.lastRevealData = null;
      this.finalSummary = null;
      this._recordedRaceId = "";

      this._countdownTimer = null;
      this._questionTimer = null;
      this._autoAdvanceTimer = null;
      this._autoAdvanceRemaining = 0;
      this._remainingSeconds = 0;
      this._lastTickSec = null;
      this._qrCacheUrl = "";
      this._qrCacheSvg = "";
    }

    init() {
      this.modal = document.getElementById("quiz-race-modal");
      this.body = document.getElementById("quiz-race-body");
      if (!this.modal || !this.body) return;

      const btnClose = document.getElementById("btn-close-quiz-race");
      const btnFull = document.getElementById("btn-qr-full-display");
      const btnExitFull = document.getElementById("btn-qr-exit-full-display");

      if (btnClose) btnClose.addEventListener("click", () => this.close());
      if (btnFull) btnFull.addEventListener("click", () => this.setFullDisplayMode(!this.fullDisplayMode));
      if (btnExitFull) btnExitFull.addEventListener("click", () => this.setFullDisplayMode(false));

      this.modal.addEventListener("click", (e) => {
        if (e.target === this.modal && !this.fullDisplayMode) this.close();
      });

      this.body.addEventListener("click", (e) => this._handleClick(e));
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this._persistSession();
      });
      window.addEventListener("pagehide", () => {
        this._persistSession();
      });
    }

    _persistSession() {
      const store = window.TaaleelahSessionPersistence;
      if (!store || typeof store.save !== "function") return;
      if (!this.isOpenFlag) return;
      if (this.phase === "setup" || this.phase === "game_over") {
        if (this.phase === "game_over") store.clear("quiz-race");
        return;
      }
      try {
        const snapshot = {
          config: this.config ? JSON.parse(JSON.stringify(this.config)) : {},
          phase: this.phase,
          raceId: this.raceId || "",
          secretDeck: Array.isArray(this._secretDeck) ? JSON.parse(JSON.stringify(this._secretDeck.slice(0, 40))) : [],
          questionIndex: Math.max(0, Math.floor(Number(this.questionIndex) || 0)),
          answersMap: this._answersMap ? JSON.parse(JSON.stringify(this._answersMap)) : {},
          playerStats: this._playerStats ? JSON.parse(JSON.stringify(this._playerStats)) : {},
          lastRevealData: this.lastRevealData ? JSON.parse(JSON.stringify(this.lastRevealData)) : null,
          remainingSeconds: Math.max(0, Math.floor(Number(this._remainingSeconds) || 0))
        };
        store.save("quiz-race", snapshot);
      } catch (_err) {}
    }

    _clearPersistedSession() {
      const store = window.TaaleelahSessionPersistence;
      if (store && typeof store.clear === "function") {
        store.clear("quiz-race");
      }
    }

    _applyPersistedSession(saved) {
      if (!saved || typeof saved !== "object" || !saved.phase || saved.phase === "setup" || saved.phase === "game_over") {
        return false;
      }
      if (!Array.isArray(saved.secretDeck) || saved.secretDeck.length === 0) return false;
      this._clearAllTimers();
      if (saved.config && typeof saved.config === "object") {
        this.config = { ...this.config, ...saved.config };
      }
      this.phase = saved.phase;
      this.raceId = String(saved.raceId || this.raceId || "");
      this._secretDeck = saved.secretDeck;
      this.questionIndex = Math.max(0, Math.min(this._secretDeck.length - 1, Math.floor(Number(saved.questionIndex) || 0)));
      this.countdownNumber = 0;
      this._answersMap = saved.answersMap && typeof saved.answersMap === "object" ? saved.answersMap : {};
      this._playerStats = saved.playerStats && typeof saved.playerStats === "object" ? saved.playerStats : {};
      this.lastRevealData = saved.lastRevealData || null;
      this._remainingSeconds = Math.max(0, Math.floor(Number(saved.remainingSeconds) || Number(this.config.timerSeconds) || 15));
      return true;
    }

    isOpen() {
      return Boolean(this.isOpenFlag);
    }

    open(options = null) {
      if (!this.modal) this.init();
      if (!this.modal) return;
      this.isOpenFlag = true;
      this.fullDisplayMode = false;
      this._syncFullDisplayUI();
      this.modal.classList.add("open");
      this.modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      let resumed = false;
      if (options && options.resumeState) {
        resumed = this._applyPersistedSession(options.resumeState);
      }
      this._render();
      if (resumed) {
        this._toast("▶️ تمت متابعة سباق «تحدي الكل» من حيث توقفت!", "success");
      }
    }

    async close() {
      this.isOpenFlag = false;
      this._clearAllTimers();
      this.setFullDisplayMode(false);
      if (this.room.active) {
        await this.closeWirelessRoom({ silent: true });
      }
      this.phase = "setup";
      this._clearPersistedSession();
      if (this.modal) {
        this.modal.classList.remove("open");
        this.modal.setAttribute("aria-hidden", "true");
      }
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) document.body.style.overflow = "";
    }

    setFullDisplayMode(enabled) {
      this.fullDisplayMode = Boolean(enabled);
      this._syncFullDisplayUI();
      if (this.isOpenFlag) this._render();
    }

    _syncFullDisplayUI() {
      if (this.modal) this.modal.classList.toggle("is-full-display-mode", this.fullDisplayMode);
      const exitBtn = document.getElementById("btn-qr-exit-full-display");
      if (exitBtn) exitBtn.hidden = !this.fullDisplayMode;
      const btnFull = document.getElementById("btn-qr-full-display");
      if (btnFull) btnFull.textContent = this.fullDisplayMode ? "✕ إنهاء العرض الكامل" : "📺 وضع العرض الكامل";
    }

    _clearAllTimers() {
      if (this._countdownTimer) {
        clearInterval(this._countdownTimer);
        this._countdownTimer = null;
      }
      if (this._questionTimer) {
        clearInterval(this._questionTimer);
        this._questionTimer = null;
      }
      if (this._autoAdvanceTimer) {
        clearInterval(this._autoAdvanceTimer);
        this._autoAdvanceTimer = null;
      }
      this._lastTickSec = null;
    }

    _toast(msg, kind = "info") {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, kind);
      }
    }

    _playSfx(method, ...args) {
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio[method] === "function") {
        window.SeenJeemAudio[method](...args);
      }
    }

    _getServerNowMs() {
      const sync = window.SeenJeemQuizRaceSync;
      return sync && typeof sync.getServerNowMs === "function" ? sync.getServerNowMs() : Date.now();
    }

    _getAllCategories() {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function") {
        return window.SeenJeemHostBridge.getAllCategories();
      }
      return [];
    }

    _getMainCategoryOptions() {
      const cats = this._getAllCategories();
      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.buildMainCategoryGroups === "function") {
        return window.SeenJeemCategoryBrowser.buildMainCategoryGroups(cats).map((g) => ({
          id: g.id,
          label: g.label,
          icon: g.icon
        }));
      }
      const counts = new Map();
      cats.forEach((cat) => {
        const mId = resolveMainGroupId(cat);
        counts.set(mId, (counts.get(mId) || 0) + 1);
      });
      const catalog =
        window.SeenJeemCategoryBrowser && Array.isArray(window.SeenJeemCategoryBrowser.MAIN_CATEGORY_CATALOG)
          ? window.SeenJeemCategoryBrowser.MAIN_CATEGORY_CATALOG
          : [];
      const out = [];
      catalog.forEach((m) => {
        if (counts.has(m.id)) out.push({ id: m.id, label: m.label, icon: m.icon });
      });
      return out;
    }

    _getReadyQuestionStats() {
      const categories = this._getAllCategories();
      const totalEligible = countEligibleQuizRaceQuestions({
        categories,
        scope: this.config.scope,
        selectedMainId: this.config.selectedMainId,
        selectedSubIds: this.config.selectedSubIds
      });
      if (totalEligible <= 25) {
        const built = buildQuizRaceDeck({
          categories,
          scope: this.config.scope,
          selectedMainId: this.config.selectedMainId,
          selectedSubIds: this.config.selectedSubIds,
          questionCount: this.config.questionCount
        });
        return { totalAvailable: built.totalAvailable, usableCount: built.deck.length };
      }
      return {
        totalAvailable: totalEligible,
        usableCount: Math.min(totalEligible, Math.max(1, Math.floor(Number(this.config.questionCount) || 10)))
      };
    }

    _getCategoryLabel() {
      if (this.config.scope === "all") return "منوّعات عشوائية من كل البنك";
      if (this.config.scope === "main" && this.config.selectedMainId) {
        const m = this._getMainCategoryOptions().find((x) => x.id === this.config.selectedMainId);
        return m ? `${m.icon} ${m.label}` : "فئة رئيسية";
      }
      if (this.config.scope === "sub" && this.config.selectedSubIds.length > 0) {
        const cats = this._getAllCategories().filter((c) => this.config.selectedSubIds.includes(c.id));
        if (cats.length === 1) return `${cats[0].icon || "🎯"} ${cats[0].name}`;
        return `${cats.length} فئات مختارة`;
      }
      return "منوّعات عشوائية";
    }

    _getOrderedLobbyPlayers() {
      const map = this.room.playersMap || {};
      return Object.keys(map)
        .map((uid) => {
          const p = map[uid];
          if (!p || !p.name) return null;
          return {
            uid,
            name: String(p.name).trim(),
            avatar: typeof p.avatar === "string" && p.avatar.trim() ? p.avatar.trim() : "👤",
            joinedAt: Number(p.joinedAt) || 0
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.joinedAt - b.joinedAt);
    }

    _getSortedStandings() {
      return Object.values(this._playerStats)
        .map((st) => ({
          uid: st.uid,
          name: st.name,
          avatar: st.avatar,
          score: st.score,
          streak: st.streak,
          bestStreak: st.bestStreak,
          correctCount: st.correctCount,
          answeredCount: st.answeredCount,
          accuracy:
            this._secretDeck.length > 0
              ? Math.round((st.correctCount / Math.max(1, Math.min(this.questionIndex + 1, this._secretDeck.length))) * 100)
              : 0,
          fastestMs: st.fastestMs,
          prevRank: st.prevRank
        }))
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
          return (a.fastestMs || 999999) - (b.fastestMs || 999999);
        });
    }

    _getQrSvg() {
      if (!this.room.playerUrl || !window.SeenJeemQR) return "";
      if (this._qrCacheUrl !== this.room.playerUrl) {
        this._qrCacheUrl = this.room.playerUrl;
        try {
          this._qrCacheSvg = window.SeenJeemQR.toSVG(this.room.playerUrl, {
            size: 196,
            margin: 3,
            ariaLabel: `رمز غرفة تحدي الكل ${this.room.code}`
          });
        } catch (_err) {
          this._qrCacheSvg = "";
        }
      }
      return this._qrCacheSvg;
    }

    /* =========================================================
       إدارة الغرفة اللاسلكية (/quizRaceRooms/{roomCode})
       ========================================================= */
    async openWirelessRoom() {
      const sync = window.SeenJeemQuizRaceSync;
      if (!sync) return;
      if (!sync.isConfigured()) {
        this.room.feedbackKind = "warning";
        this.room.feedback = "⚠️ خدمة اللعب عبر الهواتف غير متاحة حالياً — تأكد من الاتصال بالإنترنت.";
        this._render();
        return;
      }
      this.room.feedbackKind = "info";
      this.room.feedback = "⏳ جاري إنشاء غرفة «تحدي الكل» وتوليد رمز الانضمام...";
      this._render();

      try {
        const info = await sync.createRoom({
          initialPublicState: this.buildSanitizedPublicState(),
          onPlayers: (map) => {
            this.room.playersMap = map && typeof map === "object" ? map : {};
            if (this.phase === "setup") {
              this._syncRoom();
            }
            this._render();
          },
          onAnswers: (ansMap) => this._onAnswersChanged(ansMap),
          onConnectionState: (isConn) => {
            this.room.connected = isConn;
            this._render();
          }
        });

        this.room.active = true;
        this.room.connected = true;
        this.room.code = info.roomCode;
        this.room.playerUrl = info.playerUrl;
        this.room.joinLocked = false;
        this.room.playersMap = {};
        this._qrCacheUrl = "";
        this.room.feedbackKind = "success";
        this.room.feedback = `✅ غرفة «تحدي الكل» جاهزة (${info.roomCode}) — امسح الرمز بهاتفك للانضمام!`;
        this._syncRoom();
        this._render();
        this._toast(`🏁 غرفة تحدي الكل ${info.roomCode} جاهزة!`, "success");
      } catch (err) {
        this.room.feedbackKind = "error";
        const msg = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
        this.room.feedback = `❌ ${msg}`;
        this._render();
      }
    }

    async closeWirelessRoom({ silent = false } = {}) {
      this._clearAllTimers();
      if (window.SeenJeemQuizRaceSync) {
        await window.SeenJeemQuizRaceSync.closeRoom();
      }
      this.room = {
        active: false,
        connected: false,
        code: "",
        playerUrl: "",
        joinLocked: false,
        playersMap: {},
        feedback: silent ? "" : "تم إغلاق غرفة اللعب بنجاح.",
        feedbackKind: "info"
      };
      this.phase = "setup";
      if (!silent) {
        this._render();
        this._toast("🔴 تم إغلاق غرفة تحدي الكل", "info");
      }
    }

    async toggleJoinLocked() {
      if (!this.room.active || !window.SeenJeemQuizRaceSync) return;
      this.room.joinLocked = !this.room.joinLocked;
      await window.SeenJeemQuizRaceSync.setJoinLocked(this.room.joinLocked);
      this._syncRoom();
      this._render();
    }

    async kickPlayer(uid) {
      if (!this.room.active || !window.SeenJeemQuizRaceSync || !uid) return;
      await window.SeenJeemQuizRaceSync.kickPlayer(uid);
      delete this.room.playersMap[uid];
      delete this._playerStats[uid];
      this._syncRoom();
      this._render();
      this._toast("🚫 تم طرد اللاعب من الغرفة", "info");
    }

    /* =========================================================
       آلة الحالات الخماسية (setup -> question -> reveal -> leaderboard -> game_over)
       ========================================================= */
    async startRace() {
      const lobbyPlayers = this._getOrderedLobbyPlayers();
      if (!this.room.active || lobbyPlayers.length < 1) {
        this._toast("⚠️ افتح الغرفة وانتظر انضمام لاعب واحد على الأقل لبدء السباق", "warning");
        return;
      }

      const built = buildQuizRaceDeck({
        categories: this._getAllCategories(),
        scope: this.config.scope,
        selectedMainId: this.config.selectedMainId,
        selectedSubIds: this.config.selectedSubIds,
        questionCount: this.config.questionCount
      });

      if (built.deck.length === 0) {
        this._toast("⚠️ لا توجد أسئلة كافية لبناء 4 خيارات من النطاق المختار — جرّب «منوّعات عشوائية».", "warning");
        return;
      }

      if (window.AdInterstitialModal) {
        const proceed = await window.AdInterstitialModal.showBeforeGame({ gameName: "تحدي الكل" });
        if (!proceed) return;
      }

      this._clearAllTimers();
      this.raceId = `qr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      this._secretDeck = built.deck;
      this.questionIndex = 0;
      this._answersMap = {};
      this.lastRevealData = null;
      this.finalSummary = null;
      this._recordedRaceId = "";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("game_start", {
          game_name: "تحدي الكل",
          players_count: lobbyPlayers.length
        });
      }

      this._playerStats = {};
      lobbyPlayers.forEach((p, idx) => {
        this._playerStats[p.uid] = {
          uid: p.uid,
          name: p.name,
          avatar: p.avatar,
          score: 0,
          streak: 0,
          bestStreak: 0,
          correctCount: 0,
          answeredCount: 0,
          fastestMs: null,
          prevRank: idx + 1
        };
      });

      if (window.SeenJeemQuizRaceSync) {
        await window.SeenJeemQuizRaceSync.clearAnswersAndResults({ clearResults: true });
      }

      this._playSfx("playTileOpen");
      this.startQuestionRound(0);
    }

    async startQuestionRound(idx) {
      this._clearAllTimers();
      if (idx >= this._secretDeck.length) {
        this.enterGameOver();
        return;
      }

      // حفظ الترتيب السابق قبل السؤال الجديد لعرض أسهم الصعود/الهبوط
      const beforeStandings = this._getSortedStandings();
      beforeStandings.forEach((p, rankIdx) => {
        if (this._playerStats[p.uid]) this._playerStats[p.uid].prevRank = rankIdx + 1;
      });

      this.questionIndex = idx;
      // خلط ترتيب الخيارات بـ Fisher-Yates في كل مرة يُعرض فيها السؤال
      const activeQ = this._secretDeck[idx];
      if (activeQ && Array.isArray(activeQ.options) && activeQ.options.length >= 2) {
        const correctText = activeQ.options[activeQ.correctIndex];
        const reshuffled = shuffleArray(activeQ.options);
        const nextCorrectIdx = reshuffled.indexOf(correctText);
        if (nextCorrectIdx >= 0) {
          activeQ.options = reshuffled;
          activeQ.correctIndex = nextCorrectIdx;
          activeQ.correctAnswer = reshuffled[nextCorrectIdx];
        }
      }
      this.phase = "question";
      this._answersMap = {};
      this.lastRevealData = null;
      this.countdownNumber = 3;
      this._remainingSeconds = this.config.timerSeconds;

      if (this.room.active && window.SeenJeemQuizRaceSync) {
        await window.SeenJeemQuizRaceSync.clearAnswersAndResults({ clearResults: false });
      }

      this._render();
      this._syncRoom();
      this._playSfx("playTick", false);

      // عدّاد تهيئة سريع 3.. 2.. 1..
      this._countdownTimer = setInterval(() => {
        this.countdownNumber -= 1;
        if (this.countdownNumber > 0) {
          this._playSfx("playTick", false);
          this._render();
          this._syncRoom();
          return;
        }
        clearInterval(this._countdownTimer);
        this._countdownTimer = null;
        this._openLiveQuestionTimer();
      }, 900);
    }

    _openLiveQuestionTimer() {
      const totalSecs = Math.max(5, Number(this.config.timerSeconds) || 15);
      const nowServer = this._getServerNowMs();
      this._questionStartServerMs = nowServer;
      this._questionEndServerMs = nowServer + totalSecs * 1000;
      this._remainingSeconds = totalSecs;
      this._lastTickSec = null;

      this._playSfx("playReveal");
      this._render();
      this._syncRoom();

      this._questionTimer = setInterval(() => {
        if (this.phase !== "question" || this.countdownNumber > 0) {
          clearInterval(this._questionTimer);
          this._questionTimer = null;
          return;
        }
        const remMs = Math.max(0, this._questionEndServerMs - this._getServerNowMs());
        const remSec = Math.max(0, Math.ceil(remMs / 1000));
        this._remainingSeconds = remSec;

        const el = document.getElementById("qr-live-timer-num");
        if (el) {
          el.textContent = `${remSec}`;
          el.classList.toggle("danger", remSec <= 5 && remSec > 0);
        }
        const bar = document.getElementById("qr-live-timer-bar");
        if (bar) {
          const pct = Math.max(0, Math.min(100, (remMs / (totalSecs * 1000)) * 100));
          bar.style.width = `${pct}%`;
        }

        if (remSec > 0 && remSec <= 5 && remSec !== this._lastTickSec) {
          this._lastTickSec = remSec;
          this._playSfx("playTick", true);
          if (remSec <= 3 && window.TaaleelahHaptics) {
            window.TaaleelahHaptics.tick();
          }
        }

        if (remMs <= 0) {
          clearInterval(this._questionTimer);
          this._questionTimer = null;
          this.revealCurrentQuestion();
        }
      }, 150);
    }

    _getActiveOnlineUids() {
      const onlineSet = new Set(Object.keys(this.room.playersMap || {}));
      return Object.keys(this._playerStats).filter((uid) => onlineSet.has(uid));
    }

    _countAnsweredForCurrent() {
      const activeUids = this._getActiveOnlineUids();
      let cnt = 0;
      activeUids.forEach((uid) => {
        const ans = this._answersMap[uid];
        if (ans && Number(ans.questionIndex) === this.questionIndex && Number.isInteger(Number(ans.optionIndex))) {
          cnt += 1;
        }
      });
      return { answered: cnt, total: Math.max(activeUids.length, Object.keys(this._playerStats).length) };
    }

    _onAnswersChanged(ansMap) {
      this._answersMap = ansMap && typeof ansMap === "object" ? ansMap : {};
      if (this.phase !== "question" || this.countdownNumber > 0) return;

      const { answered, total } = this._countAnsweredForCurrent();
      const counterEl = document.getElementById("qr-answered-counter");
      if (counterEl) counterEl.textContent = `${answered} / ${total} أجابوا`;

      const onlineUids = this._getActiveOnlineUids();
      if (onlineUids.length > 0 && answered >= onlineUids.length) {
        this.revealCurrentQuestion();
      }
    }

    async revealCurrentQuestion() {
      if (this.phase !== "question") return;
      this._clearAllTimers();
      this.phase = "reveal";

      const q = this._secretDeck[this.questionIndex];
      if (!q) return;

      const totalMs = Math.max(1000, (Number(this.config.timerSeconds) || 15) * 1000);
      const optCount = Math.max(2, Array.isArray(q.options) ? q.options.length : 4);
      const optionCounts = new Array(optCount).fill(0);
      const roundDetailsByUid = {};

      Object.keys(this._playerStats).forEach((uid) => {
        const st = this._playerStats[uid];
        const ans = this._answersMap[uid];
        const validAns =
          ans &&
          Number(ans.questionIndex) === this.questionIndex &&
          Number.isInteger(Number(ans.optionIndex)) &&
          Number(ans.optionIndex) >= 0 &&
          Number(ans.optionIndex) < optCount;

        const chosenIdx = validAns ? Number(ans.optionIndex) : null;
        if (chosenIdx !== null) {
          optionCounts[chosenIdx] += 1;
          st.answeredCount += 1;
        }

        const isCorrect = chosenIdx === q.correctIndex;
        let remainingMs = 0;
        let responseMs = null;
        if (validAns) {
          const subMs = Number(ans.submittedAtMs) || this._questionEndServerMs;
          remainingMs = Math.max(0, Math.min(totalMs, this._questionEndServerMs - subMs));
          responseMs = Math.max(100, Math.min(totalMs, subMs - this._questionStartServerMs));
        }

        const scoreCalc = computeQuizRaceScore({
          isCorrect,
          remainingMs,
          totalMs,
          prevStreak: st.streak,
          streakBonusEnabled: this.config.streakBonusEnabled
        });

        st.score += scoreCalc.earnedPoints;
        st.streak = scoreCalc.nextStreak;
        if (st.streak > st.bestStreak) st.bestStreak = st.streak;
        if (isCorrect) {
          st.correctCount += 1;
          if (responseMs && (!st.fastestMs || responseMs < st.fastestMs)) {
            st.fastestMs = responseMs;
          }
        }

        roundDetailsByUid[uid] = {
          questionIndex: this.questionIndex,
          isCorrect,
          timedOut: !validAns,
          chosenIndex: chosenIdx,
          correctIndex: q.correctIndex,
          correctOptionText: q.correctAnswer,
          basePoints: scoreCalc.basePoints,
          speedBonus: scoreCalc.speedBonus,
          streakBonus: scoreCalc.streakBonus,
          earnedPoints: scoreCalc.earnedPoints,
          totalScore: st.score,
          streak: st.streak
        };
      });

      // حساب الترتيب الحالي لكل لاعب وإرسال النتيجة الشخصية لهاتفه
      const sorted = this._getSortedStandings();
      sorted.forEach((p, idx) => {
        if (roundDetailsByUid[p.uid]) roundDetailsByUid[p.uid].rank = idx + 1;
      });

      const totalAnswers = optionCounts.reduce((s, c) => s + c, 0);
      this.lastRevealData = {
        questionIndex: this.questionIndex,
        correctIndex: q.correctIndex,
        correctOptionText: q.correctAnswer,
        explanation: q.explanation,
        answerImage: q.answerImage,
        optionCounts,
        totalAnswers,
        correctPlayersCount: optionCounts[q.correctIndex] || 0
      };

      if (this.room.active && window.SeenJeemQuizRaceSync) {
        await window.SeenJeemQuizRaceSync.publishPlayerResults(roundDetailsByUid);
      }

      this._playSfx("playCorrect");
      this._render();
      this._syncRoom();
    }

    showLeaderboard() {
      this._clearAllTimers();
      if (this.questionIndex + 1 >= this._secretDeck.length) {
        this.enterGameOver();
        return;
      }
      this.phase = "leaderboard";
      this._playSfx("playTileOpen");

      if (this.config.autoAdvanceEnabled) {
        this._autoAdvanceRemaining = 5;
        this._autoAdvanceTimer = setInterval(() => {
          this._autoAdvanceRemaining -= 1;
          const el = document.getElementById("qr-auto-next-sec");
          if (el) el.textContent = `${Math.max(0, this._autoAdvanceRemaining)}`;
          if (this._autoAdvanceRemaining <= 0) {
            this._clearAllTimers();
            this.startQuestionRound(this.questionIndex + 1);
          }
        }, 1000);
      }

      this._render();
      this._syncRoom();
    }

    enterGameOver() {
      this._clearAllTimers();
      this.phase = "game_over";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "تحدي الكل" });
      }

      const standings = this._getSortedStandings();
      this.finalSummary = {
        raceId: this.raceId,
        categoryLabel: this._getCategoryLabel(),
        questionCount: this._secretDeck.length,
        standings,
        timestamp: Date.now()
      };

      this._recordRaceStatsOnce(this.finalSummary);
      this._playSfx("playVictory");
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }

      this._render();
      this._syncRoom();
    }

    _recordRaceStatsOnce(summary) {
      if (!summary || !summary.raceId || this._recordedRaceId === summary.raceId) return;
      this._recordedRaceId = summary.raceId;
      const store = window.SeenJeemArchiveStore;
      if (!store || typeof store.recordQuizRaceSession !== "function") return;
      const profileId =
        window.SeenJeemHistoryStore && typeof window.SeenJeemHistoryStore.getActiveProfile === "function"
          ? window.SeenJeemHistoryStore.getActiveProfile().id
          : "default";

      store.recordQuizRaceSession({
        raceId: summary.raceId,
        profileId,
        playedAt: summary.timestamp,
        categoryLabel: summary.categoryLabel,
        questionCount: summary.questionCount,
        players: summary.standings.map((p, idx) => ({
          name: p.name,
          score: p.score,
          correctCount: p.correctCount,
          accuracy: p.accuracy,
          bestStreak: p.bestStreak,
          fastestMs: p.fastestMs || 0,
          rank: idx + 1,
          won: idx === 0 && p.score > 0
        }))
      });

      if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.scheduleAutoSync === "function") {
        window.SeenJeemCloudSync.scheduleAutoSync();
      }
    }

    async returnToLobbySameRoom() {
      this._clearAllTimers();
      this.phase = "setup";
      this._secretDeck = [];
      this.lastRevealData = null;
      this.finalSummary = null;
      if (this.room.active && window.SeenJeemQuizRaceSync) {
        await window.SeenJeemQuizRaceSync.clearAnswersAndResults({ clearResults: true });
      }
      this._render();
      this._syncRoom();
    }

    buildSanitizedPublicState() {
      const lobby = this._getOrderedLobbyPlayers();
      const roster =
        this.phase === "setup"
          ? lobby.map((p) => ({ uid: p.uid, name: p.name, avatar: p.avatar, score: 0 }))
          : this._getSortedStandings().map((p) => ({
              uid: p.uid,
              name: p.name,
              avatar: p.avatar,
              score: p.score,
              streak: p.streak,
              accuracy: p.accuracy,
              correctCount: p.correctCount
            }));

      const q = this._secretDeck[this.questionIndex] || null;
      const isLiveQ = this.phase === "question" && this.countdownNumber === 0;

      // حماية قاطعة: لا نضع correctIndex إطلاقاً في currentQuestion قبل مرحلة الكشف
      const publicQuestion =
        q && (this.phase === "question" || this.phase === "reveal")
          ? {
              prompt: q.prompt,
              options: q.options.slice(),
              categoryName: q.categoryName,
              categoryIcon: q.categoryIcon
            }
          : null;

      return {
        raceId: this.raceId,
        phase: this.phase,
        roomCode: this.room.code,
        joinLocked: this.room.joinLocked,
        questionIndex: this.questionIndex,
        totalQuestions: this._secretDeck.length || this.config.questionCount,
        countdownNumber: this.phase === "question" ? this.countdownNumber : 0,
        timer: isLiveQ
          ? { status: "running", totalSeconds: this.config.timerSeconds, endAtMs: this._questionEndServerMs }
          : { status: "idle", totalSeconds: this.config.timerSeconds, endAtMs: null },
        currentQuestion: publicQuestion,
        playersRoster: roster,
        revealData: this.phase === "reveal" || this.phase === "leaderboard" ? this.lastRevealData : null,
        finalStandings: this.phase === "game_over" && this.finalSummary ? this.finalSummary.standings : null
      };
    }

    _syncRoom() {
      if (this.room.active && window.SeenJeemQuizRaceSync) {
        window.SeenJeemQuizRaceSync.publishPublicState(this.buildSanitizedPublicState()).catch(() => {});
      }
    }

    /* =========================================================
       معالجة النقرات ورسم واجهات المراحل الـ 5
       ========================================================= */
    _handleClick(e) {
      const btn = e.target.closest("button");
      if (!btn) return;
      const act = btn.dataset.qrAct;
      if (!act) return;

      switch (act) {
        case "create-room":
          this.openWirelessRoom();
          break;
        case "close-room":
          this.closeWirelessRoom();
          break;
        case "toggle-lock":
          this.toggleJoinLocked();
          break;
        case "copy-url":
          if (this.room.playerUrl) {
            navigator.clipboard?.writeText(this.room.playerUrl).then(() => this._toast("📋 تم نسخ رابط الانضمام للسباق", "success"));
          }
          break;
        case "kick-player":
          if (btn.dataset.uid) this.kickPlayer(btn.dataset.uid);
          break;
        case "set-scope": {
          const sc = btn.dataset.val;
          if (sc === "all") {
            this.config.scope = "all";
            this.config.selectedMainId = "";
            this.config.selectedSubIds = [];
          } else if (sc === "main") {
            this.config.scope = "main";
            const mains = this._getMainCategoryOptions();
            if (!this.config.selectedMainId && mains[0]) this.config.selectedMainId = mains[0].id;
          } else if (sc === "sub") {
            this.config.scope = "sub";
          }
          this._render();
          break;
        }
        case "pick-main":
          this.config.scope = "main";
          this.config.selectedMainId = btn.dataset.val || "";
          this._render();
          break;
        case "toggle-sub": {
          const sid = btn.dataset.val;
          if (!sid) break;
          this.config.scope = "sub";
          const idx = this.config.selectedSubIds.indexOf(sid);
          if (idx >= 0) this.config.selectedSubIds.splice(idx, 1);
          else this.config.selectedSubIds.push(sid);
          this._render();
          break;
        }
        case "set-count":
          this.config.questionCount = Number(btn.dataset.val) || 10;
          this._render();
          break;
        case "set-timer":
          this.config.timerSeconds = Number(btn.dataset.val) || 15;
          this._render();
          break;
        case "toggle-streak":
          this.config.streakBonusEnabled = !this.config.streakBonusEnabled;
          this._render();
          break;
        case "toggle-auto-next":
          this.config.autoAdvanceEnabled = !this.config.autoAdvanceEnabled;
          this._render();
          break;
        case "start-race":
          this.startRace();
          break;
        case "reveal-now":
          this.revealCurrentQuestion();
          break;
        case "go-leaderboard":
          this.showLeaderboard();
          break;
        case "next-question":
          this.startQuestionRound(this.questionIndex + 1);
          break;
        case "report-question": {
          const curQ = this._secretDeck && this._secretDeck[this.questionIndex];
          if (curQ && window.TaaleelahQuestionReporter) {
            window.TaaleelahQuestionReporter.open({
              gameId: "tournament",
              gameName: "تحدي الكل",
              categoryId: curQ.categoryId || "",
              categoryName: curQ.categoryName || "تحدي الكل",
              questionId: curQ.id || "",
              points: Number(curQ.points) || 200,
              questionText: curQ.prompt || "",
              sourceMode: "normal",
              questionSnapshot: {
                id: curQ.id || "",
                categoryId: curQ.categoryId || "",
                categoryName: curQ.categoryName || "",
                question: curQ.prompt || "",
                answer: curQ.correctAnswer || (Array.isArray(curQ.options) ? curQ.options[curQ.correctIndex] : "") || "",
                options: Array.isArray(curQ.options) ? curQ.options : [],
                questionImage: curQ.imageUrl || "",
                points: Number(curQ.points) || 200
              }
            });
          }
          break;
        }
        case "open-result-card":
          if (this.finalSummary && window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openQuizRaceResultCard === "function") {
            window.SeenJeemHostBridge.openQuizRaceResultCard(this.finalSummary);
          }
          break;
        case "replay-same-room":
          this.returnToLobbySameRoom();
          break;
        case "exit-home":
          this.close();
          break;
        default:
          break;
      }
    }

    _render() {
      if (!this.body) return;
      if (this.phase === "setup") this.body.innerHTML = this._renderSetupHtml();
      else if (this.phase === "question") this.body.innerHTML = this._renderQuestionHtml();
      else if (this.phase === "reveal") this.body.innerHTML = this._renderRevealHtml();
      else if (this.phase === "leaderboard") this.body.innerHTML = this._renderLeaderboardHtml();
      else if (this.phase === "game_over") this.body.innerHTML = this._renderGameOverHtml();
      if (this.isOpenFlag) {
        if (this.phase === "game_over") {
          this._clearPersistedSession();
        } else if (this.phase !== "setup") {
          this._persistSession();
        }
      }
    }

    _renderSetupHtml() {
      const lobby = this._getOrderedLobbyPlayers();
      const readyStats = this._getReadyQuestionStats();
      const mains = this._getMainCategoryOptions();
      const allCats = this._getAllCategories().filter((c) => c && !c.isCharades && !c._hiddenInPlayerUI);
      const canStart = this.room.active && lobby.length >= 1 && readyStats.totalAvailable > 0;
      const syncConfigured = Boolean(window.SeenJeemQuizRaceSync && window.SeenJeemQuizRaceSync.isConfigured());

      return `
        <div class="qr-stage qr-setup-stage">
          <div class="qr-intro-banner">
            <div>
              <strong>🏁 تحدي الكل — سباق الاختيار من متعدد الجماعي!</strong>
              <p>يمسح الجميع الرمز بهواتفهم، ويتسابقون في نفس اللحظة بالإجابة على 4 خيارات بأسرع وقت لكسب نقاط السرعة والسلسلة!</p>
            </div>
            <span class="qr-ready-pill">✅ متاح ${readyStats.totalAvailable} سؤال جاهز</span>
          </div>

          <!-- 1) غرفة اللعب بالـ QR Code -->
          <section class="bank-section qr-room-section">
            <div class="bank-section-header">
              <h3 class="bank-section-title">📱 غرفة السباق (انضمام فوري بالهواتف)</h3>
              <span class="bank-count-pill">${this.room.active ? `🟢 الغرفة نشطة (${lobby.length} لاعب)` : "⚪ لم تُفتح غرفة بعد"}</span>
            </div>
            ${this.room.feedback ? `<div class="wireless-feedback-box is-${escapeHtml(this.room.feedbackKind)}">${escapeHtml(this.room.feedback)}</div>` : ""}
            ${
              !this.room.active
                ? `
                  <div class="qr-open-room-box">
                    <p>${syncConfigured ? "افتح غرفة اللعب الآن ليظهر رمز QR ورمز الغرفة وينضم المتسابقون بهواتفهم." : "⚠️ خدمة اللعب عبر الهواتف غير متاحة حالياً — تأكد من الاتصال بالإنترنت."}</p>
                    <button type="button" class="btn btn-primary btn-lg" data-qr-act="create-room" ${!syncConfigured ? "disabled" : ""}>
                      🏁 فتح غرفة «تحدي الكل» وإنشاء رمز QR
                    </button>
                  </div>
                `
                : `
                  <div class="mafia-lobby-grid">
                    <div class="mafia-qr-panel">
                      <div class="mafia-qr-svg">${this._getQrSvg()}</div>
                      <div class="mafia-room-code-big">رمز الغرفة: <strong>${escapeHtml(this.room.code)}</strong></div>
                      <div class="mafia-qr-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-qr-act="copy-url">📋 نسخ رابط الانضمام</button>
                        <a href="${escapeHtml(this.room.playerUrl)}" target="_blank" rel="noopener" class="btn btn-ghost btn-xs">↗️ فتح شاشة لاعب</a>
                      </div>
                      <div class="mafia-qr-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-qr-act="toggle-lock">
                          ${this.room.joinLocked ? "🔒 مقفلة (افتح)" : "🔓 قفل الانضمام"}
                        </button>
                        <button type="button" class="btn btn-danger-outline btn-xs" data-qr-act="close-room">🔴 إغلاق الغرفة</button>
                      </div>
                    </div>

                    <div class="mafia-players-panel">
                      <div class="mafia-sub-head">
                        <strong>المتسابقون المنضمون (${lobby.length})</strong>
                        <span class="mafia-count-hint">${lobby.length === 0 ? "امسح الرمز بهاتفك للانضمام" : "✅ جاهزون للانطلاق!"}</span>
                      </div>
                      ${
                        lobby.length === 0
                          ? `<div class="empty-inline-note">بانتظار مسح رمز QR من هواتف اللاعبين...</div>`
                          : `<div class="mafia-lobby-list">
                              ${lobby
                                .map(
                                  (p) => `
                                <div class="mafia-lobby-player">
                                  <span class="mafia-player-name">${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</span>
                                  <button type="button" class="btn btn-danger-outline btn-xxs" data-qr-act="kick-player" data-uid="${escapeHtml(p.uid)}">🚫 طرد</button>
                                </div>
                              `
                                )
                                .join("")}
                            </div>`
                      }
                    </div>
                  </div>
                `
            }
          </section>

          <!-- 2) إعدادات الأسئلة والمؤقت -->
          <section class="bank-section qr-config-section">
            <div class="bank-section-header">
              <h3 class="bank-section-title">⚙️ إعدادات السباق والأسئلة</h3>
              <span class="bank-count-pill">🎯 ${escapeHtml(this._getCategoryLabel())}</span>
            </div>

            <div class="qr-config-grid">
              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">📚 مصدر الأسئلة:</span>
                <div class="tactical-pills-row">
                  <button type="button" class="tactical-opt-btn${this.config.scope === "all" ? " active" : ""}" data-qr-act="set-scope" data-val="all">🎲 منوّعات عشوائية من كل البنك</button>
                  <button type="button" class="tactical-opt-btn${this.config.scope === "main" ? " active" : ""}" data-qr-act="set-scope" data-val="main">🗂️ فئة رئيسية</button>
                  <button type="button" class="tactical-opt-btn${this.config.scope === "sub" ? " active" : ""}" data-qr-act="set-scope" data-val="sub">🎯 فئات فرعية محددة</button>
                </div>
                ${
                  this.config.scope === "main"
                    ? `<div class="tactical-pills-row qr-sub-picker">
                        ${mains
                          .map(
                            (m) => `
                          <button type="button" class="tactical-opt-btn${this.config.selectedMainId === m.id ? " active" : ""}" data-qr-act="pick-main" data-val="${escapeHtml(m.id)}">
                            ${escapeHtml(m.icon)} ${escapeHtml(m.label)}
                          </button>
                        `
                          )
                          .join("")}
                      </div>`
                    : ""
                }
                ${
                  this.config.scope === "sub"
                    ? `<div class="tactical-pills-row qr-sub-picker">
                        ${allCats
                          .slice(0, 36)
                          .map(
                            (c) => `
                          <button type="button" class="tactical-opt-btn${this.config.selectedSubIds.includes(c.id) ? " active" : ""}" data-qr-act="toggle-sub" data-val="${escapeHtml(c.id)}">
                            ${escapeHtml(c.icon || "🎯")} ${escapeHtml(c.name)}
                          </button>
                        `
                          )
                          .join("")}
                      </div>`
                    : ""
                }
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">🔢 عدد الأسئلة:</span>
                <div class="tactical-pills-row">
                  ${[5, 10, 15, 20]
                    .map(
                      (n) => `<button type="button" class="tactical-opt-btn${this.config.questionCount === n ? " active" : ""}" data-qr-act="set-count" data-val="${n}">${n} أسئلة</button>`
                    )
                    .join("")}
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">⏱️ مدة الإجابة لكل سؤال:</span>
                <div class="tactical-pills-row">
                  ${[10, 15, 20, 30]
                    .map(
                      (s) => `<button type="button" class="tactical-opt-btn${this.config.timerSeconds === s ? " active" : ""}" data-qr-act="set-timer" data-val="${s}">${s} ثانية</button>`
                    )
                    .join("")}
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">🔥 خيارات الحماس:</span>
                <div class="tactical-pills-row">
                  <button type="button" class="tactical-opt-btn${this.config.streakBonusEnabled ? " active" : ""}" data-qr-act="toggle-streak">🔥 بونص السلسلة (+100 إلى +300)</button>
                  <button type="button" class="tactical-opt-btn${this.config.autoAdvanceEnabled ? " active" : ""}" data-qr-act="toggle-auto-next">⏩ انتقال تلقائي بعد الصدارة (5ث)</button>
                </div>
              </div>
            </div>
          </section>

          <div class="mafia-setup-footer">
            <button type="button" class="btn btn-primary btn-lg mafia-start-btn" data-qr-act="start-race" ${!canStart ? "disabled" : ""}>
              🚀 ابدأ سباق «تحدي الكل» (${Math.min(this.config.questionCount, readyStats.totalAvailable)} سؤال • ${lobby.length} لاعب)
            </button>
            <button type="button" class="btn btn-ghost btn-md" data-qr-act="exit-home">⬅️ العودة للقائمة الرئيسية</button>
          </div>
        </div>
      `;
    }

    _renderQuestionHtml() {
      const q = this._secretDeck[this.questionIndex];
      if (!q) return "";
      const { answered, total } = this._countAnsweredForCurrent();

      if (this.countdownNumber > 0) {
        return `
          <div class="qr-stage qr-center-stage">
            <div class="mafia-phase-pill">🏁 السؤال ${this.questionIndex + 1} من ${this._secretDeck.length} • ${escapeHtml(q.categoryIcon)} ${escapeHtml(q.categoryName)}</div>
            <h2 class="qr-countdown-heading">استعدوا...</h2>
            <div class="qr-giant-countdown">${this.countdownNumber}</div>
            <p class="mafia-big-sub">جهّزوا هواتفكم للاختيار بأقصى سرعة!</p>
          </div>
        `;
      }

      return `
        <div class="qr-stage qr-question-stage">
          <div class="qr-live-topbar">
            <span class="mafia-phase-pill">السؤال ${this.questionIndex + 1} / ${this._secretDeck.length} • ${escapeHtml(q.categoryIcon)} ${escapeHtml(q.categoryName)}</span>
            <span id="qr-answered-counter" class="qr-answered-pill">📩 ${answered} / ${total} أجابوا</span>
            <button type="button" class="qrep-trigger-btn is-compact" data-qr-act="report-question" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
            <div id="qr-live-timer-num" class="qr-timer-circle${this._remainingSeconds <= 5 ? " danger" : ""}">${this._remainingSeconds}</div>
          </div>

          <div class="qr-timer-track"><div id="qr-live-timer-bar" class="qr-timer-bar" style="width:100%"></div></div>

          <div class="qr-question-hero">
            <h2 class="qr-question-text">${escapeHtml(q.prompt)}</h2>
            ${
              q.imageUrl
                ? `<div class="qr-img-stage is-loading">
                    <img src="${escapeHtml(q.imageUrl)}" class="qr-question-img" alt="صورة السؤال" loading="eager" decoding="async" onload="this.parentElement.classList.remove('is-loading','has-error');this.hidden=false;" onerror="this.hidden=true;this.parentElement.classList.remove('is-loading');this.parentElement.classList.add('has-error');if(this.nextElementSibling)this.nextElementSibling.hidden=false;" />
                    <div class="safe-img-error-card" hidden>
                      <span>تعذّر تحميل الصورة حالياً</span>
                      <button type="button" class="btn btn-primary btn-xs" onclick="const box=this.parentElement;const img=box.previousElementSibling;if(img){box.hidden=true;img.hidden=false;img.parentElement.classList.remove('has-error');img.parentElement.classList.add('is-loading');const s=img.getAttribute('src')||'';img.removeAttribute('src');setTimeout(()=>img.setAttribute('src',s),30);}">🔄 إعادة المحاولة</button>
                    </div>
                  </div>`
                : ""
            }
          </div>

          <div class="qr-options-board${q.options.length === 2 ? " is-two-options" : ""}">
            ${q.options
              .map((optText, idx) => {
                const st = OPTION_STYLES[idx] || OPTION_STYLES[0];
                return `
                  <div class="qr-option-tile is-${st.key}">
                    <span class="qr-option-shape" aria-hidden="true">${st.shape}</span>
                    <span class="qr-option-label">${escapeHtml(optText)}</span>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="mafia-host-actions">
            <button type="button" class="btn btn-secondary btn-md" data-qr-act="reveal-now">⏭️ إنهاء المؤقت وكشف الإجابة الآن</button>
          </div>
        </div>
      `;
    }

    _renderRevealHtml() {
      const q = this._secretDeck[this.questionIndex];
      const rev = this.lastRevealData;
      if (!q || !rev) return "";
      const maxCnt = Math.max(1, ...(rev.optionCounts || [1]));

      return `
        <div class="qr-stage qr-reveal-stage">
          <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">
            <div class="mafia-phase-pill">✅ كشف الإجابة الصحيحة — السؤال ${this.questionIndex + 1} / ${this._secretDeck.length}</div>
            <button type="button" class="qrep-trigger-btn is-compact" data-qr-act="report-question" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
          </div>
          <h2 class="qr-question-text is-compact">${escapeHtml(q.prompt)}</h2>

          <!-- مخطط أعمدة توزيع اختيارات اللاعبين -->
          <div class="qr-bars-chart${q.options.length === 2 ? " is-two-options" : ""}" style="grid-template-columns:repeat(${Math.max(2, q.options.length)}, minmax(0, 1fr))">
            ${q.options
              .map((optText, idx) => {
                const st = OPTION_STYLES[idx] || OPTION_STYLES[0];
                const cnt = (rev.optionCounts && rev.optionCounts[idx]) || 0;
                const pct = Math.max(10, Math.round((cnt / maxCnt) * 100));
                const isRight = idx === rev.correctIndex;
                return `
                  <div class="qr-bar-col${isRight ? " is-correct" : " is-dim"}">
                    <div class="qr-bar-count">${cnt} ${isRight ? "✅" : ""}</div>
                    <div class="qr-bar-track">
                      <div class="qr-bar-fill is-${st.key}" style="height:${pct}%"></div>
                    </div>
                    <div class="qr-bar-shape is-${st.key}">${st.shape}</div>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="qr-options-board${q.options.length === 2 ? " is-two-options" : ""}">
            ${q.options
              .map((optText, idx) => {
                const st = OPTION_STYLES[idx] || OPTION_STYLES[0];
                const isRight = idx === rev.correctIndex;
                return `
                  <div class="qr-option-tile is-${st.key}${isRight ? " is-revealed-correct" : " is-revealed-wrong"}">
                    <span class="qr-option-shape">${isRight ? "✅" : st.shape}</span>
                    <span class="qr-option-label">${escapeHtml(optText)}</span>
                  </div>
                `;
              })
              .join("")}
          </div>

          ${
            rev.explanation || rev.answerImage
              ? `
                <div class="qr-explanation-box">
                  ${rev.explanation ? `<p>💡 ${escapeHtml(rev.explanation)}</p>` : ""}
                  ${rev.answerImage ? `<img src="${escapeHtml(rev.answerImage)}" class="qr-answer-img" alt="صورة الإجابة" loading="eager" decoding="async" onerror="this.hidden=true;" />` : ""}
                </div>
              `
              : ""
          }

          <div class="mafia-host-actions">
            <button type="button" class="btn btn-primary btn-lg" data-qr-act="go-leaderboard">
              ${this.questionIndex + 1 >= this._secretDeck.length ? "🏆 إعلان منصة التتويج النهائية ←" : "📊 عرض لوحة الصدارة ←"}
            </button>
          </div>
        </div>
      `;
    }

    _renderLeaderboardHtml() {
      const top5 = this._getSortedStandings().slice(0, 5);
      return `
        <div class="qr-stage qr-center-stage">
          <div class="mafia-phase-pill">📊 لوحة الصدارة بعد السؤال ${this.questionIndex + 1} / ${this._secretDeck.length}</div>
          <h2 class="mafia-big-title">أفضل المتسابقين الآن!</h2>

          <div class="qr-leaderboard-list">
            ${top5
              .map((p, idx) => {
                const curRank = idx + 1;
                const diff = (p.prevRank || curRank) - curRank;
                const arrow = diff > 0 ? `<span class="qr-rank-up">▲ +${diff}</span>` : diff < 0 ? `<span class="qr-rank-down">▼ ${diff}</span>` : `<span class="qr-rank-same">—</span>`;
                return `
                  <div class="qr-lb-row${idx === 0 ? " is-first" : ""}">
                    <div class="qr-lb-left">
                      <span class="qr-lb-rank">${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${curRank}`}</span>
                      <span class="qr-lb-name">${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</span>
                      ${p.streak >= 2 ? `<span class="qr-streak-badge">🔥 ${p.streak}</span>` : ""}
                      ${arrow}
                    </div>
                    <strong class="qr-lb-score">${p.score}</strong>
                  </div>
                `;
              })
              .join("")}
          </div>

          ${
            this.config.autoAdvanceEnabled
              ? `<p class="mafia-big-sub">⏩ الانتقال التلقائي للسؤال التالي خلال <strong id="qr-auto-next-sec">${this._autoAdvanceRemaining}</strong> ثوانٍ...</p>`
              : ""
          }

          <div class="mafia-host-actions">
            <button type="button" class="btn btn-primary btn-lg" data-qr-act="next-question">
              ➡️ السؤال التالي (${this.questionIndex + 2} / ${this._secretDeck.length})
            </button>
          </div>
        </div>
      `;
    }

    _renderGameOverHtml() {
      const sm = this.finalSummary || { standings: [], questionCount: 0 };
      const standings = sm.standings || [];
      const first = standings[0] || null;
      const second = standings[1] || null;
      const third = standings[2] || null;

      return `
        <div class="qr-stage qr-gameover-stage">
          <div class="mafia-phase-pill">🏆 نهاية سباق «تحدي الكل» • ${sm.questionCount} سؤال</div>
          <h2 class="mafia-big-title">${first ? `🎉 بطل السباق: ${escapeHtml(first.name)}!` : "انتهى السباق!"}</h2>

          <!-- منصة التتويج 1/2/3 -->
          <div class="qr-podium-wrap">
            ${
              second
                ? `<div class="qr-podium-col is-second">
                    <div class="qr-podium-avatar">${escapeHtml(second.avatar)}</div>
                    <div class="qr-podium-name">${escapeHtml(second.name)}</div>
                    <div class="qr-podium-block"><span class="qr-podium-medal">🥈</span><strong>${second.score}</strong></div>
                  </div>`
                : ""
            }
            ${
              first
                ? `<div class="qr-podium-col is-first">
                    <div class="qr-podium-avatar">${escapeHtml(first.avatar)}</div>
                    <div class="qr-podium-name">${escapeHtml(first.name)}</div>
                    <div class="qr-podium-block"><span class="qr-podium-medal">🥇</span><strong>${first.score}</strong></div>
                  </div>`
                : ""
            }
            ${
              third
                ? `<div class="qr-podium-col is-third">
                    <div class="qr-podium-avatar">${escapeHtml(third.avatar)}</div>
                    <div class="qr-podium-name">${escapeHtml(third.name)}</div>
                    <div class="qr-podium-block"><span class="qr-podium-medal">🥉</span><strong>${third.score}</strong></div>
                  </div>`
                : ""
            }
          </div>

          <!-- الترتيب الكامل مع الدقة وأسرع إجابة -->
          <section class="bank-section qr-full-standings">
            <h3 class="bank-section-title">📋 الترتيب الكامل والإحصائيات</h3>
            <div class="qr-standings-list">
              ${standings
                .map(
                  (p, idx) => `
                <div class="qr-standing-row${idx === 0 ? " is-first" : ""}">
                  <span><strong>#${idx + 1}</strong> ${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</span>
                  <span class="qr-standing-meta">دقة ${p.accuracy}%${p.fastestMs ? ` • ⚡ ${(p.fastestMs / 1000).toFixed(2)}ث` : ""}</span>
                  <strong>${p.score} نقطة</strong>
                </div>
              `
                )
                .join("")}
            </div>
          </section>

          <div class="mafia-host-actions">
            <button type="button" class="btn btn-gold-outline btn-lg" data-qr-act="open-result-card">
              📸 حفظ / مشاركة بطاقة النتيجة
            </button>
            <button type="button" class="btn btn-primary btn-lg" data-qr-act="replay-same-room">
              🔄 سباق جديد (نفس الغرفة واللاعبين)
            </button>
            <button type="button" class="btn btn-secondary btn-md" data-qr-act="exit-home">
              🏠 العودة للرئيسية
            </button>
          </div>
        </div>
      `;
    }
  }

  window.SeenJeemQuizRace = new QuizRaceController();
  window.SeenJeemQuizRaceEngine = {
    OPTION_STYLES,
    normalizeArabicAnswer,
    stripParenthetical,
    extractParentheticalInfo,
    shuffleArray,
    classifyAnswerType,
    generateQuestionOptions,
    buildQuizRaceDeck,
    computeQuizRaceScore
  };
})();
