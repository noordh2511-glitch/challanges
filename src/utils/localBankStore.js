/**
 * محرّر ومخزن بنك الأسئلة المحلي + محرك الدمج والتحديث الذكي بدون تكرار (Local Editable Bank Store)
 * - يحفظ البنك المحلي في IndexedDB (تجنباً لحد 5MB في localStorage، مع fallback تلقائي لـ localStorage)
 * - يدعم التصدير بـ 3 صيغ: questions.js (جاهز للنشر)، CSV (categories.csv + questions.csv بترميز UTF-8 BOM)، و JSON
 * - يدعم رفع ملفات JSON / CSV / questions.js مع تنقية كاملة عبر sheetSanitizer.js
 * - محرك Upsert & Deduplication ذكي على مرحلتين:
 *   1) المطابقة عبر id أولاً (تحديث في المكان بدون تكرار)
 *   2) المطابقة النصية العربية المطبّعة داخل نفس الفئة ثانياً (تحديث مع الحفاظ على id الأصلي لحماية historyStore)
 *   3) إضافة الأسئلة والفئات الجديدة بسلاسة مع توليد id فريد عند الحاجة
 * - يوفر شاشة معاينة الفروقات (Diff Preview) + نسخة تراجع فورية قبل كل استيراد (Undo Snapshot)
 */
(function () {
  "use strict";

  const IDB_NAME = "taaleelah_local_bank_db_v1";
  const IDB_VERSION = 1;
  const IDB_STORE = "bankStore";
  const KEY_ACTIVE_BANK = "activeBank";
  const KEY_UNDO_SNAPSHOT = "undoSnapshot";

  const LS_ENABLED_KEY = "taaleelah_use_local_bank_v1";
  const LS_FALLBACK_BANK_KEY = "taaleelah_local_bank_fallback_v1";
  const LS_FALLBACK_UNDO_KEY = "taaleelah_local_bank_undo_fallback_v1";

  const CATEGORIES_CSV_COLUMNS = Object.freeze([
    "id",
    "name",
    "icon",
    "color",
    "description",
    "group"
  ]);

  const QUESTIONS_CSV_BASE_COLUMNS = Object.freeze([
    "categoryId",
    "id",
    "points",
    "visualType",
    "question",
    "answer",
    "questionImage",
    "answerImage",
    "images",
    "hint",
    "explanation",
    "blurLevel",
    "differencesCount",
    "zoomLevel",
    "zoomOrigin",
    "memorySeconds",
    "showPlus"
  ]);

  const QUESTIONS_CSV_AUDIO_COLUMNS = Object.freeze([
    "audioUrl",
    "audioStart",
    "audioEnd"
  ]);

  const QUESTIONS_CSV_VIDEO_COLUMNS = Object.freeze([
    "mediaId",
    "videoType",
    "videoUrl",
    "videoId",
    "videoMode",
    "startTime",
    "endTime",
    "revealEndTime"
  ]);

  const REJECT_REASON_AR = Object.freeze({
    "non-object-row": "صف غير صالح (ليس كائناً)",
    "missing-required-fields": "حقول أساسية ناقصة (نص السؤال أو الإجابة أو الفئة)",
    "invalid-points": "قيمة النقاط غير صالحة (يجب أن تكون 200 أو 400 أو 600)",
    "missing-category": "معرّف الفئة مفقود أو غير مرتبط بفئة صالحة"
  });

  function getSanitizer() {
    if (typeof window !== "undefined" && window.SeenJeemSheetSanitizer) {
      return window.SeenJeemSheetSanitizer;
    }
    if (typeof globalThis !== "undefined" && globalThis.SeenJeemSheetSanitizer) {
      return globalThis.SeenJeemSheetSanitizer;
    }
    return null;
  }

  /**
   * تطبيع النص العربي للمطابقة الذكية ومنع التكرار:
   * حذف التشكيل والتطويل، توحيد أ/إ/آ -> ا، ة -> ه، ى -> ي، وحذف علامات الترقيم والمسافات الزائدة
   */
  function normalizeArabicText(raw) {
    if (typeof raw !== "string") return "";
    return raw
      .trim()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[؟?!.,،؛:"'«»()\[\]{}\-_/\\]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function slugifyCategoryId(raw) {
    const cleaned = String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned.slice(0, 48) || `cat-${Date.now().toString(36)}`;
  }

  function generateUniqueQuestionId(categoryId, points, existingIdsSet) {
    const catPrefix = String(categoryId || "q")
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 18) || "q";
    const pts = [200, 400, 600].includes(Number(points)) ? Number(points) : 200;
    let attempt = 1;
    while (attempt <= 9999) {
      const candidate = `${catPrefix}-${pts}-${attempt}`;
      if (!existingIdsSet.has(candidate)) {
        existingIdsSet.add(candidate);
        return candidate;
      }
      attempt++;
    }
    const fallback = `${catPrefix}-${pts}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    existingIdsSet.add(fallback);
    return fallback;
  }

  function stripUndefinedFields(obj) {
    if (!obj || typeof obj !== "object") return obj;
    const out = {};
    Object.keys(obj).forEach((k) => {
      const v = obj[k];
      if (v !== undefined) {
        out[k] = Array.isArray(v) ? v.slice() : v;
      }
    });
    return out;
  }

  function cloneCategories(categories) {
    if (!Array.isArray(categories)) return [];
    return categories.map((cat) => {
      const cleanCat = stripUndefinedFields({
        id: cat.id,
        name: cat.name || cat.id,
        icon: cat.icon || "🎯",
        color: cat.color || "#06b6d4",
        description: cat.description || "",
        group: cat.group,
        image: cat.coverPhoto || cat.image,
        coverPhoto: cat.coverPhoto || cat.image,
        mainCategory: cat.mainCategory,
        mainIcon: cat.mainIcon,
        visualType: cat.visualType,
        sortOrder: cat.sortOrder,
        isActive: cat.isActive === false ? false : undefined
      });
      cleanCat.questions = Array.isArray(cat.questions)
        ? cat.questions.map((q) => stripUndefinedFields({ ...q, categoryId: cleanCat.id }))
        : [];
      return cleanCat;
    });
  }

  function canonicalQuestionSignature(q) {
    if (!q || typeof q !== "object") return "";
    const norm = {
      points: Number(q.points) || 0,
      visualType: String(q.visualType || "normal").trim().toLowerCase(),
      question: String(q.question || "").trim(),
      answer: String(q.answer || "").trim(),
      questionImage: String(q.questionImage || "").trim(),
      answerImage: String(q.answerImage || "").trim(),
      images: Array.isArray(q.images) ? q.images.map((s) => String(s || "").trim()).filter(Boolean) : [],
      hint: String(q.hint || "").trim(),
      explanation: String(q.explanation || "").trim(),
      clues: Array.isArray(q.clues) ? q.clues.map((s) => String(s || "").trim()).filter(Boolean) : [],
      cluePenalty: q.cluePenalty !== undefined && q.cluePenalty !== null && q.cluePenalty !== "" ? Number(q.cluePenalty) : null,
      disabled: q.disabled === true,
      blurLevel: q.blurLevel !== undefined && q.blurLevel !== null ? Number(q.blurLevel) : null,
      differencesCount: q.differencesCount !== undefined && q.differencesCount !== null ? Number(q.differencesCount) : null,
      zoomLevel: q.zoomLevel !== undefined && q.zoomLevel !== null ? Number(q.zoomLevel) : null,
      zoomOrigin: q.zoomOrigin ? String(q.zoomOrigin).trim() : "",
      memorySeconds: q.memorySeconds !== undefined && q.memorySeconds !== null ? Number(q.memorySeconds) : null,
      showPlus: q.showPlus === true ? true : false,
      audioUrl: String(q.audioUrl || "").trim(),
      audioStart: q.audioStart !== undefined && q.audioStart !== null ? Number(q.audioStart) : null,
      audioEnd: q.audioEnd !== undefined && q.audioEnd !== null ? Number(q.audioEnd) : null,
      mediaId: String(q.mediaId || "").trim(),
      videoType: String(q.videoType || "").trim().toLowerCase(),
      videoUrl: String(q.videoUrl || "").trim(),
      videoId: String(q.videoId || "").trim(),
      videoMode: String(q.videoMode || "").trim().toLowerCase(),
      startTime: q.startTime !== undefined && q.startTime !== null && q.startTime !== "" ? Number(q.startTime) : null,
      questionEndTime: q.questionEndTime !== undefined && q.questionEndTime !== null && q.questionEndTime !== "" ? Number(q.questionEndTime) : null,
      stopBeforeAnswer: q.stopBeforeAnswer !== undefined && q.stopBeforeAnswer !== null && q.stopBeforeAnswer !== "" ? Number(q.stopBeforeAnswer) : null,
      endTime: q.endTime !== undefined && q.endTime !== null && q.endTime !== "" ? Number(q.endTime) : null,
      answerEndTime: q.answerEndTime !== undefined && q.answerEndTime !== null && q.answerEndTime !== "" ? Number(q.answerEndTime) : null,
      revealEndTime: q.revealEndTime !== undefined && q.revealEndTime !== null && q.revealEndTime !== "" ? Number(q.revealEndTime) : null
    };
    return JSON.stringify(norm);
  }

  function canonicalCategoryMetaSignature(cat) {
    if (!cat || typeof cat !== "object") return "";
    return JSON.stringify({
      name: String(cat.name || "").trim(),
      icon: String(cat.icon || "🎯").trim(),
      color: String(cat.color || "").trim(),
      description: String(cat.description || "").trim(),
      group: String(cat.group || "").trim().toLowerCase(),
      image: String(cat.image || "").trim()
    });
  }

  /* =========================================================
     المصدّرون (Export: questions.js / CSV with UTF-8 BOM / JSON)
     ========================================================= */
  function csvEscapeCell(val) {
    if (val === undefined || val === null) return "";
    const str = String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportAsQuestionsJs(categories) {
    const cleanCats = cloneCategories(categories).map((cat) => {
      const catOut = {
        id: cat.id,
        name: cat.name,
        icon: cat.icon || "🎯",
        color: cat.color || "#06b6d4",
        description: cat.description || ""
      };
      if (cat.group) catOut.group = cat.group;
      if (cat.image) catOut.image = cat.image;
      catOut.questions = (cat.questions || []).map((q) => {
        const qOut = {
          id: q.id,
          points: Number(q.points) || 200,
          question: q.question || "",
          answer: q.answer || "",
          questionImage: q.questionImage || "",
          answerImage: q.answerImage || ""
        };
        if (q.visualType && q.visualType !== "normal") qOut.visualType = q.visualType;
        if (Array.isArray(q.clues) && q.clues.length > 0) qOut.clues = q.clues.slice();
        if (q.cluePenalty !== undefined && q.cluePenalty !== null && Number.isFinite(Number(q.cluePenalty))) qOut.cluePenalty = Number(q.cluePenalty);
        if (q.disabled === true) qOut.disabled = true;
        if (Array.isArray(q.images) && q.images.length > 0) qOut.images = q.images.slice();
        if (q.hint) qOut.hint = q.hint;
        if (q.explanation) qOut.explanation = q.explanation;
        if (q.blurLevel !== undefined && q.blurLevel !== null) qOut.blurLevel = q.blurLevel;
        if (q.differencesCount !== undefined && q.differencesCount !== null) qOut.differencesCount = q.differencesCount;
        if (q.zoomLevel !== undefined && q.zoomLevel !== null) qOut.zoomLevel = q.zoomLevel;
        if (q.zoomOrigin) qOut.zoomOrigin = q.zoomOrigin;
        if (q.memorySeconds !== undefined && q.memorySeconds !== null) qOut.memorySeconds = q.memorySeconds;
        if (q.showPlus === true) qOut.showPlus = true;
        if (q.audioUrl) qOut.audioUrl = q.audioUrl;
        if (q.audioStart !== undefined && q.audioStart !== null) qOut.audioStart = q.audioStart;
        if (q.audioEnd !== undefined && q.audioEnd !== null) qOut.audioEnd = q.audioEnd;
        if (q.mediaId) qOut.mediaId = q.mediaId;
        if (q.videoType) qOut.videoType = q.videoType;
        if (q.videoUrl) qOut.videoUrl = q.videoUrl;
        if (q.videoId) qOut.videoId = q.videoId;
        if (q.videoMode) qOut.videoMode = q.videoMode;
        if (q.startTime !== undefined && q.startTime !== null && q.startTime !== "") qOut.startTime = Number(q.startTime);
        if (q.questionEndTime !== undefined && q.questionEndTime !== null && q.questionEndTime !== "") qOut.questionEndTime = Number(q.questionEndTime);
        if (q.stopBeforeAnswer !== undefined && q.stopBeforeAnswer !== null && q.stopBeforeAnswer !== "") qOut.stopBeforeAnswer = Number(q.stopBeforeAnswer);
        if (q.endTime !== undefined && q.endTime !== null && q.endTime !== "") qOut.endTime = Number(q.endTime);
        if (q.answerEndTime !== undefined && q.answerEndTime !== null && q.answerEndTime !== "") qOut.answerEndTime = Number(q.answerEndTime);
        if (q.revealEndTime !== undefined && q.revealEndTime !== null && q.revealEndTime !== "") qOut.revealEndTime = Number(q.revealEndTime);
        return qOut;
      });
      return catOut;
    });

    const header = [
      "/**",
      " * بنك أسئلة منصة «تعليلة» (مصدّر من محرّر بنك الأسئلة المحلي)",
      ` * تاريخ التصدير: ${new Date().toISOString()}`,
      ` * الفئات: ${cleanCats.length} | الأسئلة: ${cleanCats.reduce((s, c) => s + c.questions.length, 0)}`,
      " */",
      ""
    ].join("\n");

    return `${header}window.SEEN_JEEM_DATA = ${JSON.stringify({ categories: cleanCats }, null, 2)};\n`;
  }

  function exportAsCsvPair(categories) {
    const cleanCats = cloneCategories(categories);
    const hasAudioCols = cleanCats.some((c) =>
      (c.questions || []).some((q) => q && (q.audioUrl || q.audioStart !== undefined || q.audioEnd !== undefined))
    );
    const hasVideoCols = cleanCats.some((c) =>
      (c.questions || []).some((q) => q && (q.visualType === "video" || q.mediaId || q.videoUrl || q.videoId || q.videoType))
    );
    const qCols = [
      ...QUESTIONS_CSV_BASE_COLUMNS,
      ...(hasAudioCols ? QUESTIONS_CSV_AUDIO_COLUMNS : []),
      ...(hasVideoCols ? QUESTIONS_CSV_VIDEO_COLUMNS : [])
    ];

    const catLines = [CATEGORIES_CSV_COLUMNS.join(",")];
    cleanCats.forEach((cat) => {
      catLines.push(
        [
          csvEscapeCell(cat.id),
          csvEscapeCell(cat.name),
          csvEscapeCell(cat.icon || "🎯"),
          csvEscapeCell(cat.color || ""),
          csvEscapeCell(cat.description || ""),
          csvEscapeCell(cat.group || "")
        ].join(",")
      );
    });

    const qLines = [qCols.join(",")];
    cleanCats.forEach((cat) => {
      (cat.questions || []).forEach((q) => {
        const row = [
          csvEscapeCell(cat.id),
          csvEscapeCell(q.id),
          csvEscapeCell(q.points),
          csvEscapeCell(q.visualType || "normal"),
          csvEscapeCell(q.question || ""),
          csvEscapeCell(q.answer || ""),
          csvEscapeCell(q.questionImage || ""),
          csvEscapeCell(q.answerImage || ""),
          csvEscapeCell(Array.isArray(q.images) ? q.images.join("|") : ""),
          csvEscapeCell(q.hint || ""),
          csvEscapeCell(q.explanation || ""),
          csvEscapeCell(q.blurLevel !== undefined && q.blurLevel !== null ? q.blurLevel : ""),
          csvEscapeCell(q.differencesCount !== undefined && q.differencesCount !== null ? q.differencesCount : ""),
          csvEscapeCell(q.zoomLevel !== undefined && q.zoomLevel !== null ? q.zoomLevel : ""),
          csvEscapeCell(q.zoomOrigin || ""),
          csvEscapeCell(q.memorySeconds !== undefined && q.memorySeconds !== null ? q.memorySeconds : ""),
          csvEscapeCell(q.showPlus === true ? "TRUE" : "")
        ];
        if (hasAudioCols) {
          row.push(
            csvEscapeCell(q.audioUrl || ""),
            csvEscapeCell(q.audioStart !== undefined && q.audioStart !== null ? q.audioStart : ""),
            csvEscapeCell(q.audioEnd !== undefined && q.audioEnd !== null ? q.audioEnd : "")
          );
        }
        if (hasVideoCols) {
          row.push(
            csvEscapeCell(q.mediaId || ""),
            csvEscapeCell(q.videoType || ""),
            csvEscapeCell(q.videoUrl || ""),
            csvEscapeCell(q.videoId || ""),
            csvEscapeCell(q.videoMode || ""),
            csvEscapeCell(q.startTime !== undefined && q.startTime !== null ? q.startTime : ""),
            csvEscapeCell(q.endTime !== undefined && q.endTime !== null ? q.endTime : ""),
            csvEscapeCell(q.revealEndTime !== undefined && q.revealEndTime !== null ? q.revealEndTime : "")
          );
        }
        qLines.push(row.join(","));
      });
    });

    return {
      categoriesCsv: `\uFEFF${catLines.join("\r\n")}`,
      questionsCsv: `\uFEFF${qLines.join("\r\n")}`
    };
  }

  function exportAsJson(categories) {
    const cleanCats = cloneCategories(categories);
    return JSON.stringify(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        categoriesCount: cleanCats.length,
        questionsCount: cleanCats.reduce((s, c) => s + c.questions.length, 0),
        categories: cleanCats
      },
      null,
      2
    );
  }

  /* =========================================================
     محلل الملفات المرفوعة (JSON / questions.js / CSV)
     ========================================================= */
  function extractDataFromJsFile(jsText) {
    const src = String(jsText || "").replace(/^\uFEFF/, "").trim();
    if (!src) throw new Error("الملف فارغ.");
    const sandboxWin = {};
    try {
      const runner = new Function(
        "window",
        "self",
        "globalThis",
        `${src}\nreturn { data: window.SEEN_JEEM_DATA || null, extra: window.SEEN_JEEM_EXTRA_CATEGORIES || null };`
      );
      const res = runner(sandboxWin, sandboxWin, sandboxWin);
      if (res && res.data && Array.isArray(res.data.categories)) {
        return res.data.categories;
      }
      if (res && Array.isArray(res.extra)) {
        return res.extra;
      }
    } catch (err) {
      throw new Error(`تعذّر قراءة ملف JavaScript: ${(err && err.message) || "صيغة غير صالحة"}`);
    }
    throw new Error("لم يتم العثور على window.SEEN_JEEM_DATA أو window.SEEN_JEEM_EXTRA_CATEGORIES داخل الملف.");
  }

  /**
   * تحليل ملف واحد أو عدة ملفات (مثل categories.csv + questions.csv معاً أو JSON أو questions.js)
   * وإرجاع قائمة فئات وصفوف أسئلة خام + أخطاء التنقية
   */
  function parseUploadedFiles(fileEntries, options = {}) {
    const sanitizer = getSanitizer();
    if (!sanitizer) {
      throw new Error("المنقّي (sheetSanitizer.js) غير متوفر.");
    }

    const entries = Array.isArray(fileEntries) ? fileEntries : [];
    if (entries.length === 0) {
      throw new Error("يرجى اختيار ملف واحد على الأقل.");
    }

    const incomingCategories = []; // { id, name, icon, color, description, group, image, _explicitMeta: true }
    const incomingQuestions = [];  // { rawRow, rowNumber, fileName, explicitId, defaultCategoryId }
    const rejectedRows = [];

    const ingestCategoriesArray = (arr, fileName) => {
      arr.forEach((rawCat, idx) => {
        if (!rawCat || typeof rawCat !== "object") return;
        // دعم مصفوفة أسئلة مسطّحة داخل JSON (تحتوي question & answer بدلاً من questions[])
        if (typeof rawCat.question === "string" && typeof rawCat.answer === "string" && !Array.isArray(rawCat.questions)) {
          const explicitId = rawCat.id !== undefined && rawCat.id !== null && String(rawCat.id).trim() ? String(rawCat.id).trim() : "";
          incomingQuestions.push({
            rawRow: rawCat,
            rowNumber: idx + 1,
            fileName,
            explicitId,
            defaultCategoryId: String(rawCat.categoryId || options.fallbackCategoryId || "").trim()
          });
          return;
        }
        const cleanCat = sanitizer.sanitizeCategoryRow(rawCat);
        if (!cleanCat) {
          if (rawCat && (rawCat.name || rawCat.id)) {
            rejectedRows.push({
              rowNumber: idx + 1,
              fileName,
              id: String(rawCat.id || ""),
              reason: "بيانات الفئة ناقصة (يجب توفر id و name)",
              preview: String(rawCat.name || rawCat.id || "").slice(0, 60)
            });
          }
          return;
        }
        incomingCategories.push({ ...cleanCat, _explicitMeta: true });
        const rawQs = Array.isArray(rawCat.questions) ? rawCat.questions : [];
        rawQs.forEach((rawQ, qIdx) => {
          const explicitId = rawQ && rawQ.id !== undefined && rawQ.id !== null && String(rawQ.id).trim()
            ? String(rawQ.id).trim()
            : "";
          incomingQuestions.push({
            rawRow: rawQ,
            rowNumber: qIdx + 1,
            fileName,
            explicitId,
            defaultCategoryId: cleanCat.id
          });
        });
      });
    };

    entries.forEach((entry) => {
      const fileName = String((entry && entry.name) || "upload").trim();
      const text = String((entry && entry.text) || "").replace(/^\uFEFF/, "");
      const lowerName = fileName.toLowerCase();
      const trimmed = text.trim();

      if (!trimmed) {
        rejectedRows.push({
          rowNumber: 0,
          fileName,
          id: "",
          reason: "الملف فارغ",
          preview: fileName
        });
        return;
      }

      // 1) JSON
      if (lowerName.endsWith(".json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch (err) {
          throw new Error(`خطأ في صيغة JSON داخل «${fileName}»: ${(err && err.message) || ""}`);
        }
        if (Array.isArray(parsed)) {
          ingestCategoriesArray(parsed, fileName);
        } else if (parsed && Array.isArray(parsed.categories)) {
          ingestCategoriesArray(parsed.categories, fileName);
        } else if (parsed && Array.isArray(parsed.questions)) {
          ingestCategoriesArray([parsed], fileName);
        } else {
          throw new Error(`بنية JSON غير مدعومة في «${fileName}» — يجب أن تحتوي على categories أو مصفوفة فئات/أسئلة.`);
        }
        return;
      }

      // 2) JavaScript (questions.js / extra-questions.js)
      if (lowerName.endsWith(".js") || /SEEN_JEEM_(DATA|EXTRA_CATEGORIES)/.test(trimmed)) {
        const cats = extractDataFromJsFile(trimmed);
        ingestCategoriesArray(cats, fileName);
        return;
      }

      // 3) CSV (فئات أو أسئلة)
      const rows = sanitizer.parseCSV(trimmed);
      if (rows.length === 0) {
        rejectedRows.push({
          rowNumber: 0,
          fileName,
          id: "",
          reason: "ملف CSV لا يحتوي على صفوف بيانات صالحة",
          preview: fileName
        });
        return;
      }

      const headerKeys = new Set(Object.keys(rows[0] || {}).map((k) => k.trim().toLowerCase()));
      const isQuestionsCsv = headerKeys.has("question") && headerKeys.has("answer");
      const isCategoriesCsv = !isQuestionsCsv && headerKeys.has("id") && headerKeys.has("name");

      if (isCategoriesCsv) {
        rows.forEach((row, idx) => {
          const cleanCat = sanitizer.sanitizeCategoryRow(row);
          if (!cleanCat) {
            rejectedRows.push({
              rowNumber: idx + 2,
              fileName,
              id: String(row.id || ""),
              reason: "صف فئة ناقص (يجب توفر id و name)",
              preview: String(row.name || row.id || "").slice(0, 60)
            });
            return;
          }
          incomingCategories.push({ ...cleanCat, _explicitMeta: true });
        });
      } else if (isQuestionsCsv) {
        rows.forEach((row, idx) => {
          const explicitId = row.id !== undefined && row.id !== null && String(row.id).trim()
            ? String(row.id).trim()
            : "";
          incomingQuestions.push({
            rawRow: row,
            rowNumber: idx + 2,
            fileName,
            explicitId,
            defaultCategoryId: String(row.categoryId || row.categoryid || options.fallbackCategoryId || "").trim()
          });
        });
      } else {
        throw new Error(
          `أعمدة ملف CSV «${fileName}» غير متوافقة (المتوقع: ملف فئات يحتوي id,name أو ملف أسئلة يحتوي categoryId,id,points,question,answer).`
        );
      }
    });

    // تنقية جميع الأسئلة عبر sheetSanitizer.js
    const sanitizedQuestions = [];
    let autoTempCounter = 1;

    incomingQuestions.forEach((item) => {
      const raw = item.rawRow;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        rejectedRows.push({
          rowNumber: item.rowNumber,
          fileName: item.fileName,
          id: "",
          reason: REJECT_REASON_AR["non-object-row"],
          preview: ""
        });
        return;
      }

      const catId = String(raw.categoryId || raw.categoryid || item.defaultCategoryId || "").trim();
      if (!catId) {
        rejectedRows.push({
          rowNumber: item.rowNumber,
          fileName: item.fileName,
          id: item.explicitId,
          reason: REJECT_REASON_AR["missing-category"],
          preview: String(raw.question || "").slice(0, 60)
        });
        return;
      }

      // إذا كان id ناقصاً في الصف المرفوع، نمرّر id مؤقتاً ليمر بفحص المنقّي الصارم ثم نولّد id نهائياً فريداً في مرحلة الدمج
      const tempId = item.explicitId || `__autoid_${autoTempCounter++}`;
      const rowForSanitizer = { ...raw, id: tempId, categoryId: catId };
      const res = sanitizer.sanitizeQuestionRow(rowForSanitizer, {
        defaultCategoryId: catId,
        allowLegacyLocalVisuals: true
      });

      if (!res.valid || !res.question) {
        rejectedRows.push({
          rowNumber: item.rowNumber,
          fileName: item.fileName,
          id: item.explicitId,
          reason: REJECT_REASON_AR[res.rejectedReason] || `صف غير صالح (${res.rejectedReason || "خطأ"})`,
          preview: String(raw.question || raw.answer || "").slice(0, 65)
        });
        return;
      }

      sanitizedQuestions.push({
        question: res.question,
        hadExplicitId: Boolean(item.explicitId),
        rowNumber: item.rowNumber,
        fileName: item.fileName
      });
    });

    return {
      incomingCategories,
      sanitizedQuestions,
      rejectedRows
    };
  }

  /* =========================================================
     محرك الدمج والتحديث الذكي ومنع التكرار (Smart Upsert & Diff Preview)
     ========================================================= */
  function computeSmartMergeDiff(existingCategories, parsedUpload) {
    const merged = cloneCategories(existingCategories);
    const catById = new Map();
    const catByNormName = new Map();

    merged.forEach((cat) => {
      catById.set(cat.id, cat);
      const normName = normalizeArabicText(cat.name);
      if (normName && !catByNormName.has(normName)) {
        catByNormName.set(normName, cat);
      }
    });

    let categoriesAddedCount = 0;
    let categoriesUpdatedCount = 0;
    const touchedCatIds = new Set();

    // 1) معالجة الفئات القادمة (إضافة جديدة أو تحديث بيانات فئة قائمة)
    (parsedUpload.incomingCategories || []).forEach((inCat) => {
      if (!inCat || !inCat.id) return;
      let existingCat = catById.get(inCat.id);
      if (!existingCat && inCat.name) {
        const norm = normalizeArabicText(inCat.name);
        if (norm && catByNormName.has(norm)) {
          existingCat = catByNormName.get(norm);
        }
      }

      if (!existingCat) {
        const newCat = stripUndefinedFields({
          id: inCat.id,
          name: inCat.name || inCat.id,
          icon: inCat.icon || "🎯",
          color: inCat.color || "#06b6d4",
          description: inCat.description || "",
          group: inCat.group,
          image: inCat.image,
          mainCategory: inCat.mainCategory,
          mainIcon: inCat.mainIcon,
          questions: []
        });
        merged.push(newCat);
        catById.set(newCat.id, newCat);
        const norm = normalizeArabicText(newCat.name);
        if (norm) catByNormName.set(norm, newCat);
        categoriesAddedCount++;
        touchedCatIds.add(newCat.id);
      } else {
        const beforeSig = canonicalCategoryMetaSignature(existingCat);
        if (inCat.name) existingCat.name = inCat.name;
        if (inCat.icon) existingCat.icon = inCat.icon;
        if (inCat.color) existingCat.color = inCat.color;
        if (inCat.description !== undefined && inCat.description !== "") existingCat.description = inCat.description;
        if (inCat.group) existingCat.group = inCat.group;
        if (inCat.image) existingCat.image = inCat.image;
        const afterSig = canonicalCategoryMetaSignature(existingCat);
        if (beforeSig !== afterSig) {
          categoriesUpdatedCount++;
          touchedCatIds.add(existingCat.id);
        }
        // ربط المعرّف البديل إن كان المطابق بالاسم
        if (inCat.id !== existingCat.id) {
          catById.set(inCat.id, existingCat);
        }
      }
    });

    // فهرسة جميع الأسئلة الحالية للبحث الفوري بالـ id وبالنص العربي المطبّع
    const existingIdsSet = new Set();
    const qById = new Map();       // id -> { cat, idx }
    const qByCatText = new Map();  // `${cat.id}::${normText}` -> { cat, idx }

    merged.forEach((cat) => {
      (cat.questions || []).forEach((q, idx) => {
        if (!q || !q.id) return;
        existingIdsSet.add(q.id);
        qById.set(q.id, { cat, idx });
        const normQ = normalizeArabicText(q.question);
        if (normQ) {
          qByCatText.set(`${cat.id}::${normQ}`, { cat, idx });
        }
      });
    });

    let addedCount = 0;
    let updatedCount = 0;
    let unchangedOrDuplicateCount = 0;
    const sampleAdded = [];
    const sampleUpdated = [];

    // 2) معالجة الأسئلة القادمة وفق آلية المطابقة الصارمة (ID أولاً ثم النص العربي المطبّع)
    (parsedUpload.sanitizedQuestions || []).forEach((item) => {
      const inQ = item.question;
      let targetCat = catById.get(inQ.categoryId);

      // إذا كانت الفئة غير موجودة في البنك ولا في ملف الفئات -> إنشاؤها تلقائياً بسلاسة
      if (!targetCat) {
        targetCat = {
          id: inQ.categoryId,
          name: inQ.categoryId,
          icon: "✨",
          color: "#06b6d4",
          description: "",
          questions: []
        };
        merged.push(targetCat);
        catById.set(targetCat.id, targetCat);
        categoriesAddedCount++;
        touchedCatIds.add(targetCat.id);
      }

      const normIncomingText = normalizeArabicText(inQ.question);

      // المرحلة 1: المطابقة عبر الـ id أولاً (فقط إذا كان id حقيقياً من الملف وليس مؤقتاً)
      const matchedById = item.hadExplicitId ? qById.get(inQ.id) : null;
      // المرحلة 2: المطابقة النصية العربية المطبّعة داخل نفس الفئة
      const match = matchedById || (normIncomingText ? qByCatText.get(`${targetCat.id}::${normIncomingText}`) || null : null);

      if (match) {
        const curCat = match.cat;
        const curQ = curCat.questions[match.idx];
        const prevSig = canonicalQuestionSignature(curQ);

        // الحفاظ على id الأصلي وترتيب السؤال في مكانه (للحفاظ على historyStore)
        const updatedQ = stripUndefinedFields({
          ...inQ,
          id: curQ.id,
          categoryId: curCat.id
        });
        const nextSig = canonicalQuestionSignature(updatedQ);

        // عند المطابقة النصية بدون تطابق id: إذا كانت جميع الحقول الأخرى مطابقة (والفرق فقط في التشكيل أو علامات الترقيم) يُعدّ مكرراً ويُتخطى
        const isSemanticDuplicateOnTextMatch =
          !matchedById &&
          canonicalQuestionSignature({ ...curQ, question: normIncomingText, answer: normalizeArabicText(curQ.answer) }) ===
            canonicalQuestionSignature({ ...updatedQ, question: normIncomingText, answer: normalizeArabicText(updatedQ.answer) });

        if (prevSig === nextSig || isSemanticDuplicateOnTextMatch) {
          unchangedOrDuplicateCount++;
        } else {
          // تحديث فهرس النص المطبّع إذا تغيّر نص السؤال
          const prevNorm = normalizeArabicText(curQ.question);
          if (prevNorm && prevNorm !== normIncomingText) {
            qByCatText.delete(`${curCat.id}::${prevNorm}`);
          }
          curCat.questions[match.idx] = updatedQ;
          if (normIncomingText) {
            qByCatText.set(`${curCat.id}::${normIncomingText}`, { cat: curCat, idx: match.idx });
          }
          updatedCount++;
          touchedCatIds.add(curCat.id);
          if (sampleUpdated.length < 8) {
            sampleUpdated.push({ id: updatedQ.id, categoryName: curCat.name, question: updatedQ.question });
          }
        }
        return;
      }

      // المرحلة 3: سؤال جديد فعلياً -> توليد id فريد إذا كان ناقصاً أو متصادماً وإضافته للفئة
      const finalId =
        item.hadExplicitId && !existingIdsSet.has(inQ.id)
          ? inQ.id
          : generateUniqueQuestionId(targetCat.id, inQ.points, existingIdsSet);
      existingIdsSet.add(finalId);

      const newQ = stripUndefinedFields({
        ...inQ,
        id: finalId,
        categoryId: targetCat.id
      });
      const newIdx = targetCat.questions.length;
      targetCat.questions.push(newQ);
      qById.set(newQ.id, { cat: targetCat, idx: newIdx });
      if (normIncomingText) {
        qByCatText.set(`${targetCat.id}::${normIncomingText}`, { cat: targetCat, idx: newIdx });
      }
      addedCount++;
      touchedCatIds.add(targetCat.id);
      if (sampleAdded.length < 8) {
        sampleAdded.push({ id: newQ.id, categoryName: targetCat.name, question: newQ.question });
      }
    });

    // بناء نسخة الاستبدال الكامل (Replace) النظيفة مع منع التكرار داخل الملف المرفوع نفسه أيضاً
    const replaceDiff = computeReplaceOnly(parsedUpload);

    return {
      summary: {
        addedCount,
        updatedCount,
        unchangedOrDuplicateCount,
        categoriesAddedCount,
        categoriesUpdatedCount,
        categoriesTouchedCount: touchedCatIds.size,
        rejectedCount: (parsedUpload.rejectedRows || []).length
      },
      rejectedRows: parsedUpload.rejectedRows || [],
      sampleAdded,
      sampleUpdated,
      mergedCategories: merged,
      replaceCategories: replaceDiff
    };
  }

  function computeReplaceOnly(parsedUpload) {
    const out = [];
    const catById = new Map();
    const seenIds = new Set();
    const seenCatTexts = new Set();

    (parsedUpload.incomingCategories || []).forEach((inCat) => {
      if (!inCat || !inCat.id || catById.has(inCat.id)) return;
      const clean = stripUndefinedFields({
        id: inCat.id,
        name: inCat.name || inCat.id,
        icon: inCat.icon || "🎯",
        color: inCat.color || "#06b6d4",
        description: inCat.description || "",
        group: inCat.group,
        image: inCat.image,
        questions: []
      });
      out.push(clean);
      catById.set(clean.id, clean);
    });

    (parsedUpload.sanitizedQuestions || []).forEach((item) => {
      const q = item.question;
      let targetCat = catById.get(q.categoryId);
      if (!targetCat) {
        targetCat = {
          id: q.categoryId,
          name: q.categoryId,
          icon: "✨",
          color: "#06b6d4",
          description: "",
          questions: []
        };
        out.push(targetCat);
        catById.set(targetCat.id, targetCat);
      }

      const normText = normalizeArabicText(q.question);
      const textKey = normText ? `${targetCat.id}::${normText}` : "";
      if (item.hadExplicitId && seenIds.has(q.id)) return;
      if (textKey && seenCatTexts.has(textKey)) return;

      const finalId =
        item.hadExplicitId && !seenIds.has(q.id)
          ? q.id
          : generateUniqueQuestionId(targetCat.id, q.points, seenIds);
      seenIds.add(finalId);
      if (textKey) seenCatTexts.add(textKey);

      targetCat.questions.push(stripUndefinedFields({ ...q, id: finalId, categoryId: targetCat.id }));
    });

    return out;
  }

  /* =========================================================
     مخزن IndexedDB مع Fallback لـ localStorage
     ========================================================= */
  class LocalBankStore {
    constructor() {
      this._db = null;
      this._ready = false;
      this._bank = null; // { schemaVersion, categories, source, pulledAt, updatedAt, diagnostics }
      this._undoSnapshot = null; // { savedAt, reason, categories }
      this._enabled = this._loadEnabledFlag();
      this._listeners = new Set();
    }

    _loadEnabledFlag() {
      try {
        return localStorage.getItem(LS_ENABLED_KEY) === "1";
      } catch (_err) {
        return false;
      }
    }

    isEnabled() {
      return Boolean(this._enabled);
    }

    setEnabled(val) {
      this._enabled = Boolean(val);
      try {
        localStorage.setItem(LS_ENABLED_KEY, this._enabled ? "1" : "0");
      } catch (_err) {}
      this._emit();
      return this._enabled;
    }

    onChange(cb) {
      if (typeof cb === "function") this._listeners.add(cb);
      return () => this._listeners.delete(cb);
    }

    _emit() {
      const snap = this.getState();
      this._listeners.forEach((cb) => {
        try {
          cb(snap);
        } catch (_err) {}
      });
    }

    getState() {
      const categories = this._bank && Array.isArray(this._bank.categories) ? this._bank.categories : [];
      const questionsCount = categories.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
      return {
        ready: this._ready,
        enabled: this._enabled,
        hasLocalBank: categories.length > 0,
        categoriesCount: categories.length,
        questionsCount,
        source: (this._bank && this._bank.source) || "",
        pulledAt: (this._bank && this._bank.pulledAt) || null,
        updatedAt: (this._bank && this._bank.updatedAt) || null,
        hasUndo: Boolean(this._undoSnapshot && Array.isArray(this._undoSnapshot.categories)),
        undoSavedAt: (this._undoSnapshot && this._undoSnapshot.savedAt) || null,
        undoReason: (this._undoSnapshot && this._undoSnapshot.reason) || ""
      };
    }

    getCategories() {
      return this._bank && Array.isArray(this._bank.categories) ? cloneCategories(this._bank.categories) : [];
    }

    getDiagnostics() {
      return (this._bank && this._bank.diagnostics) || null;
    }

    _openIdb() {
      if (this._db) return Promise.resolve(this._db);
      if (typeof indexedDB === "undefined") return Promise.resolve(null);
      return new Promise((resolve) => {
        try {
          const req = indexedDB.open(IDB_NAME, IDB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
              db.createObjectStore(IDB_STORE);
            }
          };
          req.onsuccess = (e) => {
            this._db = e.target.result;
            resolve(this._db);
          };
          req.onerror = () => resolve(null);
        } catch (_err) {
          resolve(null);
        }
      });
    }

    async _idbGet(key) {
      const db = await this._openIdb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readonly");
          const req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_err) {
          resolve(null);
        }
      });
    }

    async _idbSet(key, value) {
      const db = await this._openIdb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_err) {
          resolve(false);
        }
      });
    }

    async _idbDelete(key) {
      const db = await this._openIdb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).delete(key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_err) {
          resolve(false);
        }
      });
    }

    async init() {
      if (this._ready) return this.getState();
      try {
        let bank = await this._idbGet(KEY_ACTIVE_BANK);
        let undo = await this._idbGet(KEY_UNDO_SNAPSHOT);

        if (!bank) {
          try {
            const raw = localStorage.getItem(LS_FALLBACK_BANK_KEY);
            if (raw) bank = JSON.parse(raw);
          } catch (_e) {}
        }
        if (!undo) {
          try {
            const rawUndo = localStorage.getItem(LS_FALLBACK_UNDO_KEY);
            if (rawUndo) undo = JSON.parse(rawUndo);
          } catch (_e) {}
        }

        if (bank && Array.isArray(bank.categories)) {
          this._bank = bank;
        }
        if (undo && Array.isArray(undo.categories)) {
          this._undoSnapshot = undo;
        }
      } catch (_err) {}
      this._ready = true;
      this._emit();
      return this.getState();
    }

    async saveBank(categories, meta = {}) {
      const now = Date.now();
      const payload = {
        schemaVersion: 1,
        categories: cloneCategories(categories),
        source: meta.source || (this._bank && this._bank.source) || "local",
        pulledAt: meta.pulledAt !== undefined ? meta.pulledAt : (this._bank && this._bank.pulledAt) || now,
        updatedAt: now,
        diagnostics: meta.diagnostics !== undefined ? meta.diagnostics : (this._bank && this._bank.diagnostics) || null
      };
      this._bank = payload;

      const savedIdb = await this._idbSet(KEY_ACTIVE_BANK, payload);
      if (!savedIdb) {
        try {
          localStorage.setItem(LS_FALLBACK_BANK_KEY, JSON.stringify(payload));
        } catch (_err) {
          throw new Error("مساحة التخزين المحلي ممتلئة — تعذّر حفظ النسخة المحلية.");
        }
      }
      this._emit();
      return { ok: true, storage: savedIdb ? "indexeddb" : "localstorage", state: this.getState() };
    }

    async saveUndoSnapshot(categories, reason = "استيراد ملف") {
      if (!Array.isArray(categories) || categories.length === 0) return false;
      const snap = {
        savedAt: Date.now(),
        reason: String(reason || "استيراد").slice(0, 80),
        categories: cloneCategories(categories)
      };
      this._undoSnapshot = snap;
      const savedIdb = await this._idbSet(KEY_UNDO_SNAPSHOT, snap);
      if (!savedIdb) {
        try {
          localStorage.setItem(LS_FALLBACK_UNDO_KEY, JSON.stringify(snap));
        } catch (_err) {}
      }
      this._emit();
      return true;
    }

    async undoLastImport() {
      if (!this._undoSnapshot || !Array.isArray(this._undoSnapshot.categories)) {
        return { ok: false, error: "لا توجد نسخة سابقة للتراجع إليها." };
      }
      const restored = cloneCategories(this._undoSnapshot.categories);
      this._undoSnapshot = null;
      await this._idbDelete(KEY_UNDO_SNAPSHOT);
      try {
        localStorage.removeItem(LS_FALLBACK_UNDO_KEY);
      } catch (_err) {}
      await this.saveBank(restored, { source: "undo-restored" });
      return { ok: true, categories: restored, state: this.getState() };
    }
  }

  const store = new LocalBankStore();

  const api = {
    store,
    normalizeArabicText,
    slugifyCategoryId,
    generateUniqueQuestionId,
    cloneCategories,
    exportAsQuestionsJs,
    exportAsCsvPair,
    exportAsJson,
    parseUploadedFiles,
    computeSmartMergeDiff,
    CATEGORIES_CSV_COLUMNS,
    QUESTIONS_CSV_BASE_COLUMNS,
    init: () => store.init(),
    isEnabled: () => store.isEnabled(),
    setEnabled: (v) => store.setEnabled(v),
    getState: () => store.getState(),
    getCategories: () => store.getCategories(),
    getDiagnostics: () => store.getDiagnostics(),
    saveBank: (cats, meta) => store.saveBank(cats, meta),
    saveUndoSnapshot: (cats, reason) => store.saveUndoSnapshot(cats, reason),
    undoLastImport: () => store.undoLastImport(),
    onChange: (cb) => store.onChange(cb)
  };

  if (typeof window !== "undefined") {
    window.AlMaidanLocalBankStore = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
