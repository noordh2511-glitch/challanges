/**
 * مركز «📚 إدارة الأسئلة» الكامل بملء الشاشة (Full-Page Questions & Categories Admin Studio — منصة تعليلة)
 * - يدمج إدارة جميع الفئات الرسمية (Live Overrides على Firebase) + طلبات فئات اللاعبين + الفئات المنشورة + الاستيراد المباشر بالذكاء الاصطناعي.
 * - محمي بصلاحيات الأدمن فقط (isAdmin + _assertAdmin + database.rules.json).
 * - 4 تبويبات رئيسية مع بحث وفلتر حسب اللعبة والمجموعة الرئيسية:
 *   1) 📚 جميع الفئات الرسمية (official)
 *   2) 📥 طلبات اللاعبين (pending)
 *   3) ✅ فئات اللاعبين المنشورة (published + أرشيف المرفوضة)
 *   4) 🤖 إضافة/توسيع بالذكاء الاصطناعي (aiImport — نشر وحقن مباشر للأدمن)
 */
(function () {
  "use strict";

  const DEFAULT_COVER = "src/assets/brand/default-card-cover.webp";
  const MAX_COVER_BYTES = 80 * 1024; // 80 KB

  const PLATFORM_GROUPS = Object.freeze([
    { id: "football", label: "⚽ كرة القدم", cover: "images/groups/football.webp" },
    { id: "sports", label: "🏅 رياضات أخرى", cover: "images/groups/sports.webp" },
    { id: "culture-geo", label: "🌍 ثقافة وجغرافيا وتاريخ", cover: "images/groups/culture-geo.webp" },
    { id: "science-tech", label: "🔬 علوم وتقنية وطب", cover: "images/groups/science-tech.webp" },
    { id: "entertainment", label: "🎬 فنون وترفيه وذكريات", cover: "images/groups/entertainment.webp" },
    { id: "movies-series", label: "🎥 أفلام ومسلسلات", cover: "images/groups/movies-series.webp" },
    { id: "arab-countries", label: "🗺️ الدول العربية", cover: "images/groups/arab-countries.webp" },
    { id: "jordan", label: "🇯🇴 الأردن", cover: "images/groups/jordan.webp" },
    { id: "islamic", label: "🕌 إسلاميات", cover: "images/groups/islamic.webp" },
    { id: "lifestyle", label: "✨ لايف ستايل", cover: "images/groups/lifestyle.webp" },
    { id: "puzzles", label: "🧩 ألغاز وتحديات ذكاء", cover: "images/groups/puzzles.webp" },
    { id: "visual", label: "👁️ تحديات بصرية وصور", cover: "images/groups/visual.webp" },
    { id: "charades", label: "🎭 من غير كلام", cover: "images/groups/charades.webp" },
    { id: "general-misc", label: "📚 منوّعات عامة", cover: "images/groups/general-misc.webp" }
  ]);

  const BUILTIN_COVER_GALLERY = Object.freeze([
    { label: "غلاف تعليلة الشامل", url: DEFAULT_COVER },
    ...PLATFORM_GROUPS.map((g) => ({ label: g.label, url: g.cover }))
  ]);

  const QUESTION_VISUAL_TYPES = Object.freeze([
    { id: "normal", label: "📝 نصي / صورة عادية (normal)" },
    { id: "video", label: "🎬 فيديو مشهد (video)" },
    { id: "blur", label: "🌫️ صورة مغبّشة (blur)" },
    { id: "zoom", label: "🔎 صورة مُقرّبة (zoom)" },
    { id: "memory", label: "🧠 اختبار الذاكرة (memory)" },
    { id: "differences", label: "🔍 أوجد الفروقات (differences)" },
    { id: "multi-image", label: "🔗 اربط الصور (multi-image)" },
    { id: "audio", label: "🎵 تحدي صوتي (audio)" },
    { id: "invert", label: "🎨 ألوان معكوسة (invert)" },
    { id: "silhouette", label: "👤 تحدي الظل (silhouette)" }
  ]);

  function extractYouTubeIdSafe(rawVal) {
    if (
      window.AlMaidanVideoScenePlayer &&
      typeof window.AlMaidanVideoScenePlayer.extractYouTubeId === "function"
    ) {
      return window.AlMaidanVideoScenePlayer.extractYouTubeId(rawVal);
    }
    if (
      window.SeenJeemSheetSanitizer &&
      typeof window.SeenJeemSheetSanitizer.extractYouTubeVideoId === "function"
    ) {
      return window.SeenJeemSheetSanitizer.extractYouTubeVideoId(rawVal);
    }
    const str = String(rawVal || "").trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{11})/i);
    return m && m[1] ? m[1] : "";
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]/]/g, "_")
      .slice(0, 120);
  }

  function formatDateAr(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return "—";
    try {
      return new Intl.DateTimeFormat("ar-JO", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(n));
    } catch (_err) {
      return new Date(n).toLocaleString();
    }
  }

  function showToast(msg, kind = "info") {
    if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
      window.SeenJeemHostBridge.showToast(msg, kind);
    }
  }

  function getGroupMeta(groupId) {
    return PLATFORM_GROUPS.find((g) => g.id === groupId) || PLATFORM_GROUPS[PLATFORM_GROUPS.length - 1];
  }

  function getGameMeta(modeId) {
    const studio = window.AlMaidanAICategoryStudio;
    if (studio && typeof studio.getGameModeMeta === "function") {
      return studio.getGameModeMeta(modeId);
    }
    return { id: modeId || "jeopardy", icon: "🎯", shortLabel: modeId || "سين جيم", unitLabel: "سؤال", color: "#06b6d4" };
  }

  function dataUrlByteLength(dataUrl) {
    const idx = String(dataUrl || "").indexOf(",");
    if (idx < 0) return 0;
    const b64 = dataUrl.slice(idx + 1);
    return Math.floor((b64.length * 3) / 4);
  }

  /**
   * ضغط وتصغير صورة الغلاف المرفوعة عبر Canvas إلى 600×400 WebP بوزن ≤ 80KB
   */
  function compressCoverTo600x400Webp(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith("image/")) {
        reject(new Error("يرجى اختيار ملف صورة صالح (PNG / JPG / WebP)."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("تعذّر قراءة ملف الصورة."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("تعذّر معالجة الصورة المختارة."));
        img.onload = () => {
          try {
            const targetW = 600;
            const targetH = 400;
            const canvas = document.createElement("canvas");
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("Canvas غير مدعوم في هذا المتصفح."));
              return;
            }
            const srcW = img.naturalWidth || img.width || targetW;
            const srcH = img.naturalHeight || img.height || targetH;
            const srcRatio = srcW / srcH;
            const dstRatio = targetW / targetH;
            let sx = 0, sy = 0, sw = srcW, sh = srcH;
            if (srcRatio > dstRatio) {
              sw = Math.round(srcH * dstRatio);
              sx = Math.round((srcW - sw) / 2);
            } else {
              sh = Math.round(srcW / dstRatio);
              sy = Math.round((srcH - sh) / 2);
            }
            ctx.fillStyle = "#090e1a";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

            let best = "";
            for (const q of [0.82, 0.72, 0.62, 0.52, 0.42]) {
              const out = canvas.toDataURL("image/webp", q);
              best = out;
              if (out.startsWith("data:image/webp") && dataUrlByteLength(out) <= MAX_COVER_BYTES) {
                break;
              }
            }
            if (!best.startsWith("data:image/webp")) {
              best = canvas.toDataURL("image/jpeg", 0.72);
            }
            resolve({ dataUrl: best, bytes: dataUrlByteLength(best) });
          } catch (err) {
            reject(err);
          }
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * جمع جميع الفئات الرسمية في المنصة عبر الألعاب المختلفة مع تطبيق معاينة الـ Live Overrides
   */
  function collectOfficialCategoriesSnapshot() {
    const p = window.AlMaidanPlatform;
    const getCatOv = (id) => (p && typeof p.getAdminCategoryOverride === "function" ? p.getAdminCategoryOverride(id) : null);
    const getQOv = (id) => (p && typeof p.getAdminQuestionOverride === "function" ? p.getAdminQuestionOverride(id) : null);
    const browser = window.SeenJeemCategoryBrowser;
    const list = [];

    // 1) فئات سين جيم والبرق السريع (الشيت + البيانات المدمجة)
    const bridge = window.SeenJeemHostBridge;
    const rawSj =
      bridge && typeof bridge.getRawOfficialCategories === "function"
        ? bridge.getRawOfficialCategories()
        : bridge && typeof bridge.getAllCategories === "function"
          ? bridge.getAllCategories().filter((c) => c && !c.isUserCustom && !c.isCommunityPublic)
          : [];

    rawSj.forEach((cat) => {
      if (!cat || !cat.id) return;
      const cOv = getCatOv(cat.id);
      const qOv = getQOv(cat.id);
      let resolvedGroup = "general-misc";
      if (cOv && cOv.groupId) {
        resolvedGroup = cOv.groupId;
      } else if (browser && typeof browser.resolveMainCategoryInfo === "function") {
        const info = browser.resolveMainCategoryInfo(cat);
        if (info && info.id && info.id !== "custom-packs") resolvedGroup = info.id;
      } else if (cat.group) {
        resolvedGroup = cat.group;
      }

      const defaultCover =
        (cOv && cOv.coverPhoto) ||
        cat.coverPhoto ||
        cat.coverImage ||
        cat.image ||
        `images/categories/${cat.id}.webp`;

      const baseQs = Array.isArray(cat.questions) ? cat.questions : [];
      const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
      const perQList =
        p && typeof p.getPerQuestionOverridesForCategory === "function"
          ? p.getPerQuestionOverridesForCategory(cat.id)
          : [];
      const baseIdSet = new Set(baseQs.map((q) => (q && q.id ? String(q.id).trim() : "")).filter(Boolean));
      const perQAddedCount = perQList.filter((pq) => pq && pq.deleted !== true && pq.id && !baseIdSet.has(String(pq.id).trim())).length;
      const perQDeletedBaseCount = perQList.filter((pq) => pq && pq.deleted === true && pq.id && baseIdSet.has(String(pq.id).trim())).length;

      const activeCount =
        Math.max(
          0,
          baseQs.filter((q) => q && q.id && !delMap[q.id] && !delMap[sanitizeKey(q.id)]).length - perQDeletedBaseCount
        ) +
        addedList.length +
        perQAddedCount;

      const st =
        window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
          ? window.AlMaidanPlatformUtils.resolveCategoryStatus(cOv, cat)
          : {
              status: cOv && cOv.archived === true ? "archived" : cOv && cOv.isActive === false ? "draft" : "published",
              isActive: cOv ? cOv.isActive !== false && cOv.archived !== true : true,
              archived: Boolean(cOv && cOv.archived === true)
            };

      list.push({
        id: cat.id,
        gameMode: "jeopardy",
        categoryName: (cOv && cOv.name) || cat.name || cat.id,
        description: (cOv && cOv.description) || cat.description || "",
        icon: (cOv && cOv.icon) || cat.icon || "🎯",
        groupId: resolvedGroup,
        coverPhoto: defaultCover,
        isActive: st.isActive,
        archived: st.archived,
        status: st.status,
        hasOverride: Boolean(
          cOv ||
            perQList.length > 0 ||
            (qOv && (addedList.length || Object.keys(edMap).length || Object.keys(delMap).length))
        ),
        questionCount: activeCount,
        _rawBaseQuestions: baseQs
      });
    });

    // 2) حزم تحدي الجمهور (14 حزمة رسمية)
    const feudBank = window.SeenJeemFamilyFeudBank;
    if (feudBank && typeof feudBank.getRawOfficialPacks === "function") {
      feudBank.getRawOfficialPacks().forEach((pk) => {
        const cOv = getCatOv(pk.id);
        const qOv = getQOv(pk.id);
        const baseQs = feudBank.getRawOfficialQuestionsByPack(pk.id) || [];
        const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
        const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
        const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
        const activeCount =
          baseQs.filter((q) => q && q.id && !delMap[q.id] && !delMap[sanitizeKey(q.id)]).length + addedList.length;

        list.push({
          id: pk.id,
          gameMode: "feud",
          categoryName: (cOv && cOv.name) || pk.label || pk.shortLabel || pk.id,
          description: (cOv && cOv.description) || pk.description || "",
          icon: (cOv && cOv.icon) || pk.icon || "👥",
          groupId: (cOv && cOv.groupId) || "entertainment",
          coverPhoto: (cOv && cOv.coverPhoto) || pk.coverPhoto || DEFAULT_COVER,
          isActive: cOv ? cOv.isActive !== false : true,
          hasOverride: Boolean(cOv || (qOv && (addedList.length || Object.keys(edMap).length || Object.keys(delMap).length))),
          questionCount: activeCount,
          _rawBaseQuestions: baseQs
        });
      });
    }

    // 3) فئات مين برا السالفة (12 فئة رسمية)
    const bsBank = window.SeenJeemBaraSalfaBank;
    if (bsBank && typeof bsBank.getRawOfficialCategories === "function") {
      bsBank.getRawOfficialCategories().forEach((cat) => {
        const cOv = getCatOv(cat.id);
        const qOv = getQOv(cat.id);
        const baseWords = (cat.words || []).map((w, idx) => ({ id: `${cat.id}_w_${idx}`, word: w }));
        const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
        const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
        const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
        const activeCount =
          baseWords.filter((w) => !delMap[w.id] && !delMap[w.word] && !delMap[sanitizeKey(w.word)]).length + addedList.length;

        list.push({
          id: cat.id,
          gameMode: "bara_salfa",
          categoryName: (cOv && cOv.name) || cat.name || cat.id,
          description: (cOv && cOv.description) || "فئة كلمات رسمية في لعبة برا السالفة",
          icon: (cOv && cOv.icon) || cat.icon || "🕵️",
          groupId: (cOv && cOv.groupId) || "general-misc",
          coverPhoto: (cOv && cOv.coverPhoto) || DEFAULT_COVER,
          isActive: cOv ? cOv.isActive !== false : true,
          hasOverride: Boolean(cOv || (qOv && (addedList.length || Object.keys(edMap).length || Object.keys(delMap).length))),
          questionCount: activeCount,
          _rawBaseQuestions: baseWords
        });
      });
    }

    return list;
  }

  class CommunityAdminPage {
    constructor() {
      this._el = null;
      this._open = false;
      this._loading = false;
      this._tab = "official"; // "official" | "pending" | "published" | "aiImport"
      this._pubSubFilter = "published"; // "published" | "rejected"
      this._officialStatusFilter = "all"; // "all" | "published" | "archived" | "draft"
      this._search = "";
      this._searchTimer = null;
      this._listLimit = 40;
      this._gameFilter = "all";
      this._groupFilter = "all";
      this._submissions = [];
      this._published = [];
      this._official = [];
      this._editing = null; // { kind: "official"|"submission"|"published", origGameMode, data, deletedIds: Set, baseIds: Set, qSearch: "", showJsonImport: false, inlineJson: "", inlineErr: "" }
      this._coverTab = "upload"; // "upload" | "url" | "gallery"
      this._rejectReason = "";
      this._feedback = "";
      this._feedbackKind = "info";
      this._returnToAdminDash = false;
      this._aiDraft = {
        gameMode: "jeopardy",
        actionType: "new",
        categoryName: "",
        targetCategoryId: "",
        groupId: "general-misc",
        coverPhoto: DEFAULT_COVER,
        coverTab: "gallery",
        count: 20,
        rawJson: "",
        validation: null,
        publishing: false
      };
      this._bankSync = {
        fileNames: "",
        analyzing: false,
        uploading: false,
        diff: null,
        progress: null, // { percent, completedItems, totalItems, completedBatches, totalBatches, label }
        error: "",
        publishResult: null // { bankVersion, noChanges, totalBatches, totalUploadedItems, summary, fileNames, publishedAt }
      };
      this._cleanup = {
        scanning: false,
        running: false,
        preview: null, // { bundledCategoriesCount, totalKeysCount, keysToDelete, deleteCount, preservedKeysCount, preservedBreakdown, backupFilename }
        progress: null,
        error: "",
        result: null // { deletedCount, preservedKeysCount, totalBatches, bankVersion, backupFilename, completedAt }
      };
      this._mediaLib = {
        items: [],
        loaded: false,
        loading: false,
        typeFilter: "all", // "all" | "image" | "video"
        catFilter: "all",
        search: "",
        uploadCategoryId: "movies-series",
        uploadTitle: "",
        uploadTags: "",
        pendingFile: null,
        oversizedWarning: "",
        uploading: false,
        progress: null, // { percent, label }
        error: "",
        previewItem: null,
        cloudNameDraft: "",
        uploadPresetDraft: "",
        cloudinaryConfigLoaded: false,
        cloudinarySettingsOpen: false,
        cloudinarySaving: false,
        cloudinaryFeedback: ""
      };
      this._mediaPicker = null; // { mediaType: "all"|"image"|"video", categoryId, search, typeFilter, onSelect }
      this._trimPreview = null; // { config, controller }
      this._quickUploadBusyKey = "";
    }

    _ensureRoot() {
      if (this._el) return this._el;
      const div = document.createElement("div");
      div.id = "al-maidan-community-admin-page";
      div.className = "cap-fullpage";
      div.setAttribute("aria-hidden", "true");
      document.body.appendChild(div);
      this._el = div;
      return div;
    }

    async open({ tab = "official", returnToAdminDash = true, focusCategoryId = "" } = {}) {
      const p = window.AlMaidanPlatform;
      if (!p || !p.isAdmin()) {
        showToast("🔒 صفحة إدارة الأسئلة متاحة لإدارة المنصة فقط.", "warning");
        return;
      }
      this._returnToAdminDash = Boolean(returnToAdminDash);
      if (window.AlMaidanAdminDashboard && typeof window.AlMaidanAdminDashboard.close === "function") {
        window.AlMaidanAdminDashboard.close();
      }
      this._tab = tab || "official";
      this._editing = null;
      this._feedback = "";
      this._ensureRoot();
      this._open = true;
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      if (window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function") {
        await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded();
      }
      await this.refreshData();
      if (focusCategoryId) {
        const target = (this._official || []).find((x) => x && x.id === focusCategoryId);
        if (target) {
          this._openOfficialEditor(target);
        }
      }
    }

    close({ reopenDash = false } = {}) {
      this._closeTrimPreview();
      this._mediaPicker = null;
      if (this._mediaLib) this._mediaLib.previewItem = null;
      this._open = false;
      this._editing = null;
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (reopenDash && window.AlMaidanAdminDashboard && typeof window.AlMaidanAdminDashboard.open === "function") {
        window.AlMaidanAdminDashboard.open("liveMonitor");
      } else if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    async refreshData() {
      const p = window.AlMaidanPlatform;
      if (!p || !p.isAdmin()) return;
      this._loading = true;
      this._render();
      try {
        const [subs, pub] = await Promise.all([
          p.fetchAdminPendingSubmissions().catch(() => []),
          p.fetchAllPublicCommunityCategories().catch(() => [])
        ]);
        this._submissions = Array.isArray(subs) ? subs : [];
        this._published = Array.isArray(pub) ? pub : [];
        this._official = collectOfficialCategoriesSnapshot();
      } catch (err) {
        this._feedbackKind = "error";
        this._feedback = (err && err.message) || "تعذّر تحميل بيانات الأسئلة والفئات.";
      } finally {
        this._loading = false;
        this._render();
      }
    }

    _openOfficialEditor(officialItem) {
      const p = window.AlMaidanPlatform;
      const qOv = p && typeof p.getAdminQuestionOverride === "function" ? p.getAdminQuestionOverride(officialItem.id) : null;
      const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];

      const baseQs = Array.isArray(officialItem._rawBaseQuestions) ? officialItem._rawBaseQuestions : [];
      const baseIds = new Set();
      const deletedIds = new Set(Object.keys(delMap).filter((k) => delMap[k]));
      const mergedQuestions = [];
      const seenQIds = new Set();
      const perQMap =
        p && typeof p.getPerQuestionOverridesMap === "function" ? p.getPerQuestionOverridesMap() : new Map();
      const perQForCat =
        p && typeof p.getPerQuestionOverridesForCategory === "function"
          ? p.getPerQuestionOverridesForCategory(officialItem.id)
          : [];

      baseQs.forEach((rawQ) => {
        if (!rawQ || !rawQ.id) return;
        baseIds.add(rawQ.id);
        const sk = sanitizeKey(rawQ.id);
        const pqOv = perQMap.get(rawQ.id) || null;
        if (pqOv && pqOv.deleted === true) return;
        if (!pqOv && (delMap[rawQ.id] || delMap[sk])) return;
        const ed = edMap[rawQ.id] || edMap[sk];
        let merged =
          ed && typeof ed === "object"
            ? { ...JSON.parse(JSON.stringify(rawQ)), ...JSON.parse(JSON.stringify(ed)), id: rawQ.id }
            : JSON.parse(JSON.stringify(rawQ));
        if (pqOv && typeof pqOv === "object") {
          merged = { ...merged, ...JSON.parse(JSON.stringify(pqOv)), id: rawQ.id };
        }
        merged._isBase = true;
        seenQIds.add(rawQ.id);
        mergedQuestions.push(merged);
      });

      addedList.forEach((aq, idx) => {
        if (!aq || typeof aq !== "object") return;
        const copy = JSON.parse(JSON.stringify(aq));
        copy.id = copy.id || `ov_${officialItem.id}_${idx + 1}`;
        if (seenQIds.has(copy.id)) return;
        const pqOv = perQMap.get(copy.id) || null;
        if (pqOv && pqOv.deleted === true) return;
        const finalCopy = pqOv ? { ...copy, ...JSON.parse(JSON.stringify(pqOv)), id: copy.id } : copy;
        finalCopy._isBase = false;
        seenQIds.add(finalCopy.id);
        mergedQuestions.push(finalCopy);
      });

      perQForCat.forEach((pqOv) => {
        if (!pqOv || typeof pqOv !== "object" || pqOv.deleted === true) return;
        const qid = String(pqOv.id || "").trim();
        if (!qid || seenQIds.has(qid)) return;
        const copy = JSON.parse(JSON.stringify(pqOv));
        copy.id = qid;
        copy._isBase = false;
        seenQIds.add(qid);
        mergedQuestions.push(copy);
      });

      this._editing = {
        kind: "official",
        origGameMode: officialItem.gameMode,
        baseIds,
        deletedIds,
        qSearch: "",
        showJsonImport: false,
        inlineJson: "",
        inlineErr: "",
        data: {
          id: officialItem.id,
          gameMode: officialItem.gameMode,
          actionType: "new",
          groupId: officialItem.groupId || "general-misc",
          coverPhoto: officialItem.coverPhoto || DEFAULT_COVER,
          isActive: officialItem.isActive !== false,
          categoryName: officialItem.categoryName || officialItem.id,
          description: officialItem.description || "",
          icon: officialItem.icon || getGameMeta(officialItem.gameMode).icon,
          hasOverride: officialItem.hasOverride,
          questions: mergedQuestions
        }
      };
      this._feedback = "";
      this._render();
      if (this._el) this._el.scrollTop = 0;
    }

    _openEditor(kind, record) {
      if (kind === "official") {
        this._openOfficialEditor(record);
        return;
      }
      const clone = JSON.parse(JSON.stringify(record || {}));
      clone.gameMode = clone.gameMode || "jeopardy";
      clone.actionType = clone.actionType === "expand" ? "expand" : "new";
      clone.groupId = clone.groupId || "general-misc";
      clone.coverPhoto = clone.coverPhoto || DEFAULT_COVER;
      clone.isActive = clone.isActive !== false;
      clone.questions = Array.isArray(clone.questions) ? clone.questions : [];
      this._editing = {
        kind,
        origGameMode: clone._origGameMode || clone.gameMode,
        baseIds: new Set(),
        deletedIds: new Set(),
        qSearch: "",
        showJsonImport: false,
        inlineJson: "",
        inlineErr: "",
        data: clone
      };
      this._rejectReason = clone.rejectReason || "";
      this._feedback = "";
      this._render();
      if (this._el) this._el.scrollTop = 0;
    }

    _syncEditorFromDom() {
      if (!this._editing || !this._el) return;
      const d = this._editing.data;
      const getVal = (sel) => {
        const el = this._el.querySelector(sel);
        return el ? el.value : null;
      };
      const name = getVal("#cap-ed-name");
      if (name !== null) d.categoryName = name.trim();
      const icon = getVal("#cap-ed-icon");
      if (icon !== null) d.icon = icon.trim() || "✨";
      const desc = getVal("#cap-ed-desc");
      if (desc !== null) d.description = desc.trim();
      const gm = getVal("#cap-ed-gamemode");
      if (gm !== null && this._editing.kind !== "official") d.gameMode = gm;
      const grp = getVal("#cap-ed-group");
      if (grp !== null) d.groupId = grp;
      const act = getVal("#cap-ed-action");
      if (act !== null) d.actionType = act === "expand" ? "expand" : "new";
      const tgt = getVal("#cap-ed-target");
      if (tgt !== null) d.targetCategoryId = tgt;
      const activeChk = this._el.querySelector("#cap-ed-active");
      if (activeChk) d.isActive = Boolean(activeChk.checked);
      const urlInp = this._el.querySelector("#cap-ed-cover-url");
      if (urlInp && urlInp.value.trim()) d.coverPhoto = urlInp.value.trim();

      const qs = Array.isArray(d.questions) ? d.questions : [];
      const numericQFields = new Set([
        "points",
        "blurLevel",
        "zoomLevel",
        "memorySeconds",
        "differencesCount",
        "audioStart",
        "audioEnd",
        "startTime",
        "endTime",
        "revealEndTime"
      ]);
      this._el.querySelectorAll("[data-cap-q-field]").forEach((inp) => {
        const idx = Number(inp.dataset.qIdx);
        const field = inp.dataset.capQField;
        if (!qs[idx]) return;
        let nextVal;
        if (inp.type === "checkbox") {
          nextVal = Boolean(inp.checked);
        } else if (field === "points") {
          nextVal = Number(inp.value) || 200;
        } else if (numericQFields.has(field)) {
          const raw = String(inp.value || "").trim();
          nextVal = raw === "" ? undefined : Number.isFinite(Number(raw)) ? Number(raw) : undefined;
        } else if (field === "images") {
          const arr = String(inp.value || "")
            .split(/\r?\n|\|/)
            .map((s) => s.trim())
            .filter(Boolean);
          nextVal = arr.length > 0 ? arr : undefined;
        } else {
          nextVal = String(inp.value || "").trim();
        }
        const prevSig = Array.isArray(qs[idx][field]) ? qs[idx][field].join("|") : qs[idx][field];
        const nextSig = Array.isArray(nextVal) ? nextVal.join("|") : nextVal;
        if (prevSig !== nextSig) {
          if (nextVal === undefined) {
            delete qs[idx][field];
          } else {
            qs[idx][field] = nextVal;
          }
          qs[idx]._dirty = true;
        }
        // استخراج تلقائي لمعرّف يوتيوب عند إدخال أي رابط يوتيوب في حقل videoId
        if (field === "videoId" && typeof nextVal === "string" && nextVal) {
          const extracted = extractYouTubeIdSafe(nextVal);
          if (extracted && extracted !== qs[idx].videoId) {
            qs[idx].videoId = extracted;
            qs[idx]._dirty = true;
          }
        }
      });
      this._el.querySelectorAll("[data-cap-feud-text]").forEach((inp) => {
        const [qi, ai] = String(inp.dataset.capFeudText || "").split(":").map(Number);
        if (qs[qi] && Array.isArray(qs[qi].answers) && qs[qi].answers[ai]) {
          const val = inp.value.trim();
          if (qs[qi].answers[ai].text !== val) {
            qs[qi].answers[ai].text = val;
            qs[qi]._dirty = true;
          }
        }
      });
      this._el.querySelectorAll("[data-cap-feud-pts]").forEach((inp) => {
        const [qi, ai] = String(inp.dataset.capFeudPts || "").split(":").map(Number);
        if (qs[qi] && Array.isArray(qs[qi].answers) && qs[qi].answers[ai]) {
          const val = Math.max(1, Math.round(Number(inp.value) || 1));
          if (qs[qi].answers[ai].points !== val) {
            qs[qi].answers[ai].points = val;
            qs[qi]._dirty = true;
          }
        }
      });
      this._el.querySelectorAll("[data-cap-feud-aliases]").forEach((inp) => {
        const [qi, ai] = String(inp.dataset.capFeudAliases || "").split(":").map(Number);
        if (qs[qi] && Array.isArray(qs[qi].answers) && qs[qi].answers[ai]) {
          const arr = inp.value
            .split(/[,،]/)
            .map((s) => s.trim())
            .filter(Boolean);
          qs[qi].answers[ai].aliases = arr.length > 0 ? arr : [qs[qi].answers[ai].text || ""];
          qs[qi]._dirty = true;
        }
      });
    }

    _validateEditorQuestions(d) {
      const qs = Array.isArray(d.questions) ? d.questions : [];
      if (qs.length === 0) return { ok: false, issues: ["يجب أن تحتوي الفئة على سؤال واحد على الأقل."] };
      const issues = [];
      if (d.gameMode === "feud") {
        qs.forEach((q, idx) => {
          const ans = Array.isArray(q.answers) ? q.answers : [];
          const sum = ans.reduce((s, a) => s + (Number(a.points) || 0), 0);
          if (!String(q.question || "").trim()) issues.push(`السؤال #${idx + 1}: نص السؤال فارغ.`);
          if (ans.length < 4) issues.push(`السؤال #${idx + 1}: أقل من 4 إجابات.`);
          if (sum !== 100) issues.push(`السؤال #${idx + 1}: مجموع النقاط = ${sum} (يجب أن يساوي 100).`);
        });
      } else if (d.gameMode === "bara_salfa") {
        qs.forEach((q, idx) => {
          if (!String(q.word || "").trim()) issues.push(`الكلمة #${idx + 1}: فارغة.`);
        });
      } else {
        qs.forEach((q, idx) => {
          if (!String(q.question || "").trim()) issues.push(`السؤال #${idx + 1}: نص السؤال فارغ.`);
          if (!String(q.answer || "").trim()) issues.push(`السؤال #${idx + 1}: نص الإجابة فارغ.`);
          if (String(q.visualType || "").toLowerCase() === "video") {
            const vType = String(q.videoType || "").toLowerCase() === "youtube" ? "youtube" : "mp4";
            if (vType === "youtube" && !extractYouTubeIdSafe(q.videoId || q.videoUrl || "")) {
              issues.push(`السؤال #${idx + 1}: يرجى إدخال رابط أو معرّف يوتيوب صالح.`);
            }
            if (vType === "mp4" && !String(q.videoUrl || "").trim()) {
              issues.push(`السؤال #${idx + 1}: يرجى اختيار فيديو من المكتبة أو إدخال رابط MP4.`);
            }
            const st = Number(q.startTime || 0);
            if (q.endTime !== undefined && q.endTime !== "" && Number(q.endTime) <= st) {
              issues.push(`السؤال #${idx + 1}: ثانية التوقف (endTime) يجب أن تكون أكبر من ثانية البداية (startTime).`);
            }
            if (
              q.revealEndTime !== undefined &&
              q.revealEndTime !== "" &&
              q.endTime !== undefined &&
              q.endTime !== "" &&
              Number(q.revealEndTime) <= Number(q.endTime)
            ) {
              issues.push(`السؤال #${idx + 1}: ثانية تكملة المشهد (revealEndTime) يجب أن تكون أكبر من ثانية التوقف (endTime).`);
            }
          }
        });
      }
      return { ok: issues.length === 0, issues };
    }

    _updateLivePreviewCard() {
      if (!this._editing || !this._el) return;
      const d = this._editing.data;
      const gm = getGameMeta(d.gameMode);
      const grp = getGroupMeta(d.groupId);
      const img = this._el.querySelector("#cap-preview-img");
      const title = this._el.querySelector("#cap-preview-title");
      const icon = this._el.querySelector("#cap-preview-icon");
      const groupBadge = this._el.querySelector("#cap-preview-group");
      const countBadge = this._el.querySelector("#cap-preview-count");
      const stateBadge = this._el.querySelector("#cap-preview-state");
      if (img) img.src = d.coverPhoto || DEFAULT_COVER;
      if (title) title.textContent = d.categoryName || "اسم الفئة";
      if (icon) icon.textContent = d.icon || gm.icon;
      if (groupBadge) groupBadge.textContent = grp.label;
      if (countBadge) countBadge.textContent = `${(d.questions || []).length} ${gm.unitLabel}`;
      if (stateBadge) {
        stateBadge.textContent = d.isActive ? "✅ مفعّلة للجميع" : "⏸️ مخفية مؤقتاً";
        stateBadge.className = `cap-prev-status ${d.isActive ? "is-on" : "is-off"}`;
      }
    }

    _render() {
      if (!this._el || !this._open) return;
      const pendingList = this._submissions.filter((s) => s.status === "pending");
      const rejectedList = this._submissions.filter((s) => s.status === "rejected");
      const publishedList = this._published;
      const officialList = this._official;

      let mainBody = "";
      if (this._editing) {
        mainBody = this._buildEditorHtml();
      } else if (this._tab === "mediaLibrary") {
        mainBody = this._buildTabsHeaderHtml(officialList, pendingList, publishedList) + this._buildMediaLibraryHtml();
      } else if (this._tab === "aiImport") {
        mainBody = this._buildTabsHeaderHtml(officialList, pendingList, publishedList) + this._buildAdminAiImportHtml();
      } else if (this._tab === "bankSync") {
        mainBody = this._buildTabsHeaderHtml(officialList, pendingList, publishedList) + this._buildBankSyncHtml();
      } else {
        mainBody =
          this._buildTabsHeaderHtml(officialList, pendingList, publishedList) +
          this._buildListHtml(officialList, pendingList, publishedList, rejectedList);
      }

      const p = window.AlMaidanPlatform;
      const curBankVer = p && typeof p.getBankVersion === "function" ? p.getBankVersion() : 0;

      this._el.innerHTML = `
        <header class="cap-topbar">
          <div class="cap-topbar-right">
            <button type="button" id="cap-btn-back-dash" class="btn btn-secondary btn-sm">
              ← العودة للوحة الإدارة
            </button>
            <div>
              <h1 class="cap-title">📚 إدارة الأسئلة والفئات</h1>
              <p class="cap-subtitle">مركز التحكم الشامل بجميع الفئات الرسمية وفئات اللاعبين والأغلفة والمجموعات والأسئلة الحية</p>
            </div>
          </div>
          <div class="cap-topbar-left">
            <span class="cap-stat-pill">📚 رسمية: <strong>${officialList.length}</strong></span>
            <span class="cap-stat-pill is-pending">📥 معلّقة: <strong>${pendingList.length}</strong></span>
            <span class="cap-stat-pill is-pub">✅ منشورة: <strong>${publishedList.length}</strong></span>
            ${curBankVer > 0 ? `<span class="cap-stat-pill" title="إصدار بنك الأسئلة الحي في Firebase">☁️ إصدار: <strong>#${escapeHtml(String(curBankVer))}</strong></span>` : ""}
            <button type="button" id="cap-btn-refresh" class="btn btn-gold-outline btn-sm" ${this._loading ? "disabled" : ""}>🔄 تحديث</button>
          </div>
        </header>

        <main class="cap-container">
          ${this._feedback ? `<div class="bank-feedback-box is-${escapeHtml(this._feedbackKind)}" style="margin-bottom:14px;">${escapeHtml(this._feedback)}</div>` : ""}
          ${this._loading ? `<div class="platform-empty-box" style="padding:40px;">⏳ جاري تحميل جميع الفئات والأسئلة...</div>` : mainBody}
        </main>
      `;

      this._bindGlobalEvents();
      if (this._editing) {
        this._bindEditorEvents();
      } else if (this._tab === "mediaLibrary") {
        this._bindTopTabsEvents();
        this._bindMediaLibraryEvents();
      } else if (this._tab === "aiImport") {
        this._bindTopTabsEvents();
        this._bindAdminAiImportEvents();
      } else if (this._tab === "bankSync") {
        this._bindTopTabsEvents();
        this._bindBankSyncEvents();
      } else {
        this._bindTopTabsEvents();
        this._bindListEvents(officialList, pendingList, publishedList, rejectedList);
      }
    }

    _buildTabsHeaderHtml(officialList, pendingList, publishedList) {
      const mlCount = Array.isArray(this._mediaLib.items) ? this._mediaLib.items.length : 0;
      return `
        <div class="cap-controls-bar" style="margin-bottom:14px;">
          <div class="cap-tabs" role="tablist">
            <button type="button" class="cap-tab${this._tab === "official" ? " active" : ""}" data-cap-tab="official">
              📚 جميع الفئات الرسمية (${officialList.length})
            </button>
            <button type="button" class="cap-tab${this._tab === "mediaLibrary" ? " active" : ""}" data-cap-tab="mediaLibrary">
              📁 مكتبة الوسائط ${mlCount > 0 ? `(${mlCount})` : ""}
            </button>
            <button type="button" class="cap-tab${this._tab === "bankSync" ? " active" : ""}" data-cap-tab="bankSync">
              ☁️ رفع ومزامنة taaleelah-bank.json
            </button>
            <button type="button" class="cap-tab${this._tab === "pending" ? " active" : ""}" data-cap-tab="pending">
              📥 طلبات اللاعبين ${pendingList.length > 0 ? `<span class="admin-tab-red-badge">${pendingList.length}</span>` : ""}
            </button>
            <button type="button" class="cap-tab${this._tab === "published" ? " active" : ""}" data-cap-tab="published">
              ✅ فئات اللاعبين المنشورة (${publishedList.length})
            </button>
            <button type="button" class="cap-tab${this._tab === "aiImport" ? " active" : ""}" data-cap-tab="aiImport">
              🤖 إضافة/توسيع بالذكاء الاصطناعي
            </button>
          </div>
        </div>
      `;
    }

    async _ensureMediaLibraryLoaded(forceRefresh = false) {
      const mlSvc = window.AlMaidanMediaLibrary;
      if (!mlSvc) return [];
      const ml = this._mediaLib;
      if (!forceRefresh && ml.loaded && !ml.loading) return ml.items;
      ml.loading = true;
      ml.error = "";
      if (this._tab === "mediaLibrary" && this._open) this._render();
      try {
        const [items, cfg] = await Promise.all([
          mlSvc.listMedia({ forceRefresh }),
          mlSvc.loadCloudinaryConfig({ forceRefresh })
        ]);
        ml.items = items;
        ml.loaded = true;
        if (cfg) {
          ml.cloudNameDraft = cfg.cloudName || "";
          ml.uploadPresetDraft = cfg.uploadPreset || "meedan_media";
          ml.cloudinaryConfigLoaded = true;
          if (!mlSvc.isCloudinaryConfigured(cfg)) {
            ml.cloudinarySettingsOpen = true;
          }
        }
      } catch (err) {
        ml.error = (err && err.message) || "تعذّر تحميل مكتبة الوسائط.";
      } finally {
        ml.loading = false;
        if (this._tab === "mediaLibrary" && this._open) this._render();
      }
      return ml.items;
    }

    _getMediaCategoryOptions() {
      const seen = new Set();
      const opts = [
        { id: "general", label: "📁 عام (general)" },
        { id: "movies-series", label: "🎬 أفلام ومسلسلات (movies-series)" }
      ];
      seen.add("general");
      seen.add("movies-series");
      (this._official || []).forEach((c) => {
        if (!c || !c.id || seen.has(c.id)) return;
        seen.add(c.id);
        opts.push({ id: c.id, label: `${c.icon || "🎯"} ${c.categoryName || c.id}` });
      });
      return opts;
    }

    _buildMediaLibraryHtml() {
      const mlSvc = window.AlMaidanMediaLibrary;
      const ml = this._mediaLib;
      const catOpts = this._getMediaCategoryOptions();
      const qNorm = String(ml.search || "").trim().toLowerCase();
      const filtered = (ml.items || []).filter((item) => {
        if (ml.typeFilter !== "all" && item.type !== ml.typeFilter) return false;
        if (ml.catFilter !== "all" && item.categoryId !== ml.catFilter) return false;
        if (qNorm) {
          const hay = [item.title, item.categoryId, item.id, ...(Array.isArray(item.tags) ? item.tags : [])]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      });

      const imgCount = (ml.items || []).filter((x) => x.type === "image").length;
      const vidCount = (ml.items || []).filter((x) => x.type === "video").length;
      const liveCloudCfg = mlSvc ? mlSvc.getCloudinaryConfigSync() : { cloudName: "YOUR_CLOUD_NAME", uploadPreset: "meedan_media" };
      const curCloudName = ml.cloudinaryConfigLoaded ? ml.cloudNameDraft : liveCloudCfg.cloudName;
      const curPreset = ml.cloudinaryConfigLoaded ? ml.uploadPresetDraft : liveCloudCfg.uploadPreset;
      const isCloudReady = mlSvc ? mlSvc.isCloudinaryConfigured(liveCloudCfg) : false;

      return `
        <div class="cap-panel cap-medialib-panel">
          <div class="cap-medialib-head">
            <div>
              <h3 class="cap-panel-title" style="margin-bottom:4px;">📁 مكتبة وسائط اللعبة الدائمة (Cloudinary CDN المجاني + Local Assets)</h3>
              <p class="platform-muted-note" style="margin:0;">
                ارفع الصور (تُضغط تلقائياً إلى WebP بعرض أقصى 1280px) ومقاطع الفيديو (MP4 / WebM مع توليد صورة مصغّرة تلقائياً من Cloudinary) بدون ترقية Firebase Blaze، وتُحفظ الفهارس في Realtime Database المجاني لتعمل لدى جميع اللاعبين.
              </p>
            </div>
            <div class="cap-banksync-meta-pills">
              <span class="admin-pill-badge ${isCloudReady ? "is-live" : "is-pending-red"}">
                ${isCloudReady ? `☁️ Cloudinary: ${escapeHtml(liveCloudCfg.cloudName)}` : "⚠️ Cloudinary غير مضبوط"}
              </span>
              <span class="admin-pill-badge">📦 الإجمالي: ${(ml.items || []).length}</span>
              <span class="admin-pill-badge">🖼️ صور: ${imgCount}</span>
              <span class="admin-pill-badge">🎬 فيديوهات: ${vidCount}</span>
              <button type="button" id="cap-ml-toggle-cloud-cfg" class="btn btn-gold-outline btn-xs">⚙️ إعدادات Cloudinary</button>
              <button type="button" id="cap-ml-refresh" class="btn btn-secondary btn-xs" ${ml.loading ? "disabled" : ""}>🔄 تحديث المكتبة</button>
            </div>
          </div>

          ${
            ml.cloudinarySettingsOpen || !isCloudReady
              ? `<div class="cap-ml-cloud-cfg-box">
                   <div class="cap-ml-cloud-cfg-head">
                     <div>
                       <strong>⚙️ إعدادات Cloudinary المجاني (تُحفظ في Firebase تحت <code>config/cloudinary</code>)</strong>
                       <p class="platform-muted-note" style="margin:2px 0 0;font-size:0.78rem;">
                         من لوحة Cloudinary → <strong>Settings → Upload → Upload presets</strong> أنشئ Preset بصلاحية <strong>Unsigned</strong> (مثال: <code>meedan_media</code>) ثم أدخل <code>Cloud Name</code> هنا.
                       </p>
                     </div>
                     ${isCloudReady ? `<button type="button" id="cap-ml-close-cloud-cfg" class="btn btn-ghost btn-xxs">✕ إخفاء</button>` : ""}
                   </div>
                   <div class="cap-ml-cloud-cfg-grid">
                     <div class="platform-field">
                       <label class="input-label">☁️ Cloud Name:</label>
                       <input type="text" id="cap-ml-cloud-name" class="text-input" dir="ltr" placeholder="مثال: dxyz12345" value="${escapeHtml(curCloudName === "YOUR_CLOUD_NAME" ? "" : curCloudName)}" />
                     </div>
                     <div class="platform-field">
                       <label class="input-label">🔑 Unsigned Upload Preset:</label>
                       <input type="text" id="cap-ml-cloud-preset" class="text-input" dir="ltr" placeholder="meedan_media" value="${escapeHtml(curPreset || "meedan_media")}" />
                     </div>
                     <div class="platform-field" style="display:flex;align-items:flex-end;">
                       <button type="button" id="cap-ml-save-cloud-cfg" class="btn btn-primary btn-sm" style="width:100%;" ${ml.cloudinarySaving ? "disabled" : ""}>
                         ${ml.cloudinarySaving ? "⏳ جاري الحفظ..." : "💾 حفظ إعدادات Cloudinary"}
                       </button>
                     </div>
                   </div>
                   ${ml.cloudinaryFeedback ? `<div class="platform-muted-note" style="margin-top:8px;color:#a7f3d0;">${escapeHtml(ml.cloudinaryFeedback)}</div>` : ""}
                 </div>`
              : ""
          }

          <!-- منطقة الرفع بالسحب والإفلات -->
          <div class="cap-ml-upload-card">
            <div class="cap-ml-upload-meta-grid">
              <div class="platform-field">
                <label class="input-label">📂 الفئة المرتبطة (المجلد: <code>meedan-library/{categoryId}</code>):</label>
                <select id="cap-ml-up-cat" class="text-input">
                  ${catOpts
                    .map(
                      (c) =>
                        `<option value="${escapeHtml(c.id)}"${ml.uploadCategoryId === c.id ? " selected" : ""}>${escapeHtml(c.label)}</option>`
                    )
                    .join("")}
                </select>
              </div>
              <div class="platform-field">
                <label class="input-label">🏷️ عنوان الوسيط (اختياري — يُؤخذ من اسم الملف تلقائياً):</label>
                <input type="text" id="cap-ml-up-title" class="text-input" maxlength="100" placeholder="مثال: مشهد عادل إمام - مدرسة المشاغبين" value="${escapeHtml(ml.uploadTitle)}" />
              </div>
              <div class="platform-field">
                <label class="input-label">🔖 وسوم للبحث السريع (مفصولة بفاصلة):</label>
                <input type="text" id="cap-ml-up-tags" class="text-input" maxlength="140" placeholder="مسلسلات، كوميديا، مصر" value="${escapeHtml(ml.uploadTags)}" />
              </div>
            </div>

            <div class="cap-banksync-upload-box cap-ml-dropzone" id="cap-ml-dropzone">
              <div class="cap-banksync-upload-icon">☁️</div>
              <div class="cap-banksync-upload-copy">
                <strong>اسحب وأفلت صورة أو مقطع فيديو هنا للرفع المباشر إلى Cloudinary</strong>
                <span>الصور (PNG / JPG / WebP) تُضغط تلقائياً لـ WebP (1280px) • الفيديو (MP4 / WebM) يُولّد له Thumbnail تلقائياً من الثانية الأولى.</span>
              </div>
              <label for="cap-ml-file-input" class="btn btn-primary btn-sm cpb-file-label${ml.uploading ? " is-disabled" : ""}">
                ${ml.uploading ? "⏳ جاري الرفع..." : "⬆️ اختيار ملف صورة أو فيديو"}
              </label>
              <input type="file" id="cap-ml-file-input" accept="image/*,video/mp4,video/webm,.mp4,.webm" hidden ${ml.uploading ? "disabled" : ""} />
            </div>

            ${
              ml.oversizedWarning
                ? `<div class="cap-ml-warn-box" role="alert">
                     <div>
                       <strong>⚠️ تنبيه حجم الفيديو:</strong>
                       <span>${escapeHtml(ml.oversizedWarning)}</span>
                     </div>
                     <div style="display:flex;gap:8px;flex-wrap:wrap;">
                       <button type="button" id="cap-ml-confirm-oversized" class="btn btn-amber btn-xs" ${ml.uploading ? "disabled" : ""}>⬆️ متابعة الرفع على أي حال</button>
                       <button type="button" id="cap-ml-cancel-oversized" class="btn btn-ghost btn-xs">✕ إلغاء</button>
                     </div>
                   </div>`
                : ""
            }

            ${
              ml.uploading && ml.progress
                ? `<div class="cap-banksync-progress-card" id="cap-ml-progress-card" aria-live="polite" style="margin-top:12px;">
                     <div class="cap-banksync-progress-top">
                       <span id="cap-ml-progress-label">${escapeHtml(ml.progress.label || "جاري الرفع...")}</span>
                       <strong id="cap-ml-progress-pct">${Number(ml.progress.percent) || 0}%</strong>
                     </div>
                     <div class="cap-banksync-progress-track">
                       <div class="cap-banksync-progress-fill" id="cap-ml-progress-fill" style="width:${Math.min(100, Math.max(2, Number(ml.progress.percent) || 0))}%"></div>
                     </div>
                   </div>`
                : ""
            }

            ${
              ml.error
                ? `<div class="cap-banksync-error-box" style="margin-top:12px;" role="alert">
                     <strong>🚨 خطأ في مكتبة الوسائط</strong>
                     <p>${escapeHtml(ml.error)}</p>
                   </div>`
                : ""
            }
          </div>

          <!-- شريط الفلترة والبحث -->
          <div class="cap-ml-filter-bar">
            <div class="cap-ml-type-pills" role="group" aria-label="فلتر نوع الوسائط">
              <button type="button" class="btn ${ml.typeFilter === "all" ? "btn-primary" : "btn-secondary"} btn-xs" data-ml-type="all">الكل (${(ml.items || []).length})</button>
              <button type="button" class="btn ${ml.typeFilter === "image" ? "btn-primary" : "btn-secondary"} btn-xs" data-ml-type="image">🖼️ صور (${imgCount})</button>
              <button type="button" class="btn ${ml.typeFilter === "video" ? "btn-primary" : "btn-secondary"} btn-xs" data-ml-type="video">🎬 فيديوهات (${vidCount})</button>
            </div>
            <select id="cap-ml-cat-filter" class="text-input" style="max-width:230px;">
              <option value="all"${ml.catFilter === "all" ? " selected" : ""}>📂 كل الفئات</option>
              ${catOpts
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}"${ml.catFilter === c.id ? " selected" : ""}>${escapeHtml(c.label)}</option>`
                )
                .join("")}
            </select>
            <input type="search" id="cap-ml-search" class="text-input" placeholder="🔍 بحث بالعنوان أو الوسوم..." value="${escapeHtml(ml.search)}" />
          </div>

          <!-- شبكة عرض الوسائط -->
          ${
            ml.loading
              ? `<div class="platform-empty-box" style="padding:36px;">⏳ جاري تحميل مكتبة الوسائط من Firebase والمجلد المحلي...</div>`
              : filtered.length === 0
                ? `<div class="platform-empty-box" style="padding:36px;">لا توجد وسائط مطابقة حالياً — اسحب صورة أو مقطع فيديو أعلاه للرفع الدائم.</div>`
                : `<div class="cap-ml-grid">
                    ${filtered
                      .map((item) => {
                        const isVid = item.type === "video";
                        const thumb = item.thumbnailUrl || (isVid ? "" : item.url);
                        const sizeStr = mlSvc ? mlSvc.formatBytes(item.sizeBytes) : "";
                        const durStr = isVid && item.durationSec > 0 && mlSvc ? mlSvc.formatDuration(item.durationSec) : "";
                        const isLocal = item.source === "local";
                        return `
                          <article class="cap-ml-card">
                            <div class="cap-ml-thumb" data-ml-preview="${escapeHtml(item.id)}" role="button" tabindex="0" title="معاينة">
                              ${
                                thumb
                                  ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
                                  : `<div class="cap-ml-thumb-placeholder">${isVid ? "🎬" : "🖼️"}</div>`
                              }
                              <span class="cap-ml-badge-type ${isVid ? "is-vid" : "is-img"}">${isVid ? "🎬 فيديو" : "🖼️ صورة"}</span>
                              ${durStr ? `<span class="cap-ml-badge-dur">${escapeHtml(durStr)}</span>` : ""}
                              <span class="cap-ml-badge-src ${isLocal ? "is-local" : "is-cloud"}">${isLocal ? "💾 محلي" : "☁️ Cloudinary"}</span>
                            </div>
                            <div class="cap-ml-card-body">
                              <strong class="cap-ml-card-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</strong>
                              <div class="cap-ml-card-meta">
                                <span>📂 ${escapeHtml(item.categoryId || "general")}</span>
                                ${sizeStr ? `<span>• ${escapeHtml(sizeStr)}</span>` : ""}
                              </div>
                              ${
                                Array.isArray(item.tags) && item.tags.length > 0
                                  ? `<div class="cap-ml-tags">${item.tags
                                      .slice(0, 4)
                                      .map((t) => `<span class="cap-ml-tag">#${escapeHtml(t)}</span>`)
                                      .join("")}</div>`
                                  : ""
                              }
                              <div class="cap-ml-card-actions">
                                <button type="button" class="btn btn-secondary btn-xxs" data-ml-preview="${escapeHtml(item.id)}">👁️ معاينة</button>
                                <button type="button" class="btn btn-gold-outline btn-xxs" data-ml-copy="${escapeHtml(item.id)}">📋 نسخ الرابط</button>
                                ${
                                  isLocal
                                    ? `<span class="platform-muted-note" style="font-size:0.72rem;">ملف مشروع</span>`
                                    : `<button type="button" class="btn btn-danger-outline btn-xxs" data-ml-delete="${escapeHtml(item.id)}">🗑️ حذف</button>`
                                }
                              </div>
                            </div>
                          </article>
                        `;
                      })
                      .join("")}
                  </div>`
          }
        </div>
      `;
    }

    _bindMediaLibraryEvents() {
      const mlSvc = window.AlMaidanMediaLibrary;
      const ml = this._mediaLib;
      if (!this._el || !mlSvc) return;

      if (!ml.loaded && !ml.loading) {
        this._ensureMediaLibraryLoaded(false);
      }

      const startUpload = async (file) => {
        if (!file || ml.uploading) return;
        const titleInp = this._el.querySelector("#cap-ml-up-title");
        const catSel = this._el.querySelector("#cap-ml-up-cat");
        const tagsInp = this._el.querySelector("#cap-ml-up-tags");
        if (titleInp) ml.uploadTitle = titleInp.value.trim();
        if (catSel) ml.uploadCategoryId = catSel.value || "general";
        if (tagsInp) ml.uploadTags = tagsInp.value.trim();

        ml.uploading = true;
        ml.oversizedWarning = "";
        ml.pendingFile = null;
        ml.error = "";
        ml.progress = { percent: 3, label: "⏳ جاري تحضير الملف للرفع..." };
        this._render();

        try {
          const uploaded = await mlSvc.uploadMedia({
            file,
            title: ml.uploadTitle,
            categoryId: ml.uploadCategoryId,
            tags: ml.uploadTags,
            onProgress: (prog) => {
              ml.progress = prog;
              const lbl = this._el && this._el.querySelector("#cap-ml-progress-label");
              const pct = this._el && this._el.querySelector("#cap-ml-progress-pct");
              const fill = this._el && this._el.querySelector("#cap-ml-progress-fill");
              if (lbl) lbl.textContent = prog.label || "";
              if (pct) pct.textContent = `${Number(prog.percent) || 0}%`;
              if (fill) fill.style.width = `${Math.min(100, Math.max(2, Number(prog.percent) || 0))}%`;
            }
          });
          ml.items = [uploaded, ...(ml.items || []).filter((x) => x.id !== uploaded.id)];
          ml.loaded = true;
          ml.uploadTitle = "";
          ml.uploadTags = "";
          showToast(`✅ تم رفع «${uploaded.title}» إلى مكتبة اللعبة بنجاح!`, "success");
        } catch (err) {
          ml.error = (err && err.message) || "تعذّر رفع الملف.";
          showToast("❌ فشل رفع الملف إلى مكتبة الوسائط.", "error");
        } finally {
          ml.uploading = false;
          ml.progress = null;
          this._render();
        }
      };

      const handleChosenFile = (file) => {
        if (!file) return;
        const type = mlSvc.detectMediaType(file);
        if (!type) {
          ml.error = "صيغة الملف غير مدعومة. اختر صورة (PNG/JPG/WebP) أو فيديو (MP4/WebM).";
          this._render();
          return;
        }
        ml.error = "";
        if (mlSvc.isOversizedVideo(file)) {
          ml.pendingFile = file;
          ml.oversizedWarning = `حجم هذا الفيديو (${mlSvc.formatBytes(file.size)}) أكبر من 10MB — يُنصح بضغطه ليكون أسرع على جوالات اللاعبين، أو يمكنك متابعة الرفع.`;
          this._render();
          return;
        }
        startUpload(file);
      };

      this._el.querySelector("#cap-ml-refresh")?.addEventListener("click", () => {
        this._ensureMediaLibraryLoaded(true);
      });
      this._el.querySelector("#cap-ml-toggle-cloud-cfg")?.addEventListener("click", () => {
        ml.cloudinarySettingsOpen = !ml.cloudinarySettingsOpen;
        ml.cloudinaryFeedback = "";
        this._render();
      });
      this._el.querySelector("#cap-ml-close-cloud-cfg")?.addEventListener("click", () => {
        ml.cloudinarySettingsOpen = false;
        ml.cloudinaryFeedback = "";
        this._render();
      });
      this._el.querySelector("#cap-ml-cloud-name")?.addEventListener("input", (e) => {
        ml.cloudNameDraft = e.target.value;
      });
      this._el.querySelector("#cap-ml-cloud-preset")?.addEventListener("input", (e) => {
        ml.uploadPresetDraft = e.target.value;
      });
      this._el.querySelector("#cap-ml-save-cloud-cfg")?.addEventListener("click", async () => {
        const nameInp = this._el.querySelector("#cap-ml-cloud-name");
        const presetInp = this._el.querySelector("#cap-ml-cloud-preset");
        ml.cloudNameDraft = nameInp ? nameInp.value.trim() : ml.cloudNameDraft;
        ml.uploadPresetDraft = presetInp ? presetInp.value.trim() : ml.uploadPresetDraft;
        ml.cloudinarySaving = true;
        ml.error = "";
        ml.cloudinaryFeedback = "";
        this._render();
        try {
          const saved = await mlSvc.saveCloudinaryConfig({
            cloudName: ml.cloudNameDraft,
            uploadPreset: ml.uploadPresetDraft
          });
          ml.cloudNameDraft = saved.cloudName;
          ml.uploadPresetDraft = saved.uploadPreset;
          ml.cloudinaryConfigLoaded = true;
          ml.cloudinaryFeedback = `✅ تم حفظ إعدادات Cloudinary (${saved.cloudName} / ${saved.uploadPreset}) في Firebase بنجاح!`;
          showToast("✅ تم حفظ إعدادات Cloudinary بنجاح!", "success");
        } catch (err) {
          ml.error = (err && err.message) || "تعذّر حفظ إعدادات Cloudinary.";
          showToast("❌ تعذّر حفظ إعدادات Cloudinary.", "error");
        } finally {
          ml.cloudinarySaving = false;
          this._render();
        }
      });
      this._el.querySelector("#cap-ml-up-cat")?.addEventListener("change", (e) => {
        ml.uploadCategoryId = e.target.value;
      });
      this._el.querySelector("#cap-ml-up-title")?.addEventListener("input", (e) => {
        ml.uploadTitle = e.target.value;
      });
      this._el.querySelector("#cap-ml-up-tags")?.addEventListener("input", (e) => {
        ml.uploadTags = e.target.value;
      });

      const fileInp = this._el.querySelector("#cap-ml-file-input");
      fileInp?.addEventListener("change", () => {
        if (fileInp.files && fileInp.files[0]) {
          handleChosenFile(fileInp.files[0]);
          fileInp.value = "";
        }
      });

      const dropzone = this._el.querySelector("#cap-ml-dropzone");
      if (dropzone) {
        dropzone.addEventListener("dragover", (e) => {
          e.preventDefault();
          dropzone.classList.add("is-dragover");
        });
        dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
        dropzone.addEventListener("drop", (e) => {
          e.preventDefault();
          dropzone.classList.remove("is-dragover");
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleChosenFile(e.dataTransfer.files[0]);
          }
        });
      }

      this._el.querySelector("#cap-ml-confirm-oversized")?.addEventListener("click", () => {
        if (ml.pendingFile) startUpload(ml.pendingFile);
      });
      this._el.querySelector("#cap-ml-cancel-oversized")?.addEventListener("click", () => {
        ml.pendingFile = null;
        ml.oversizedWarning = "";
        this._render();
      });

      this._el.querySelectorAll("[data-ml-type]").forEach((btn) => {
        btn.addEventListener("click", () => {
          ml.typeFilter = btn.dataset.mlType || "all";
          this._render();
        });
      });

      this._el.querySelector("#cap-ml-cat-filter")?.addEventListener("change", (e) => {
        ml.catFilter = e.target.value || "all";
        this._render();
      });

      this._el.querySelector("#cap-ml-search")?.addEventListener("input", (e) => {
        ml.search = e.target.value;
        this._render();
        const inp = this._el.querySelector("#cap-ml-search");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      });

      this._el.querySelectorAll("[data-ml-preview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = (ml.items || []).find((x) => x.id === btn.dataset.mlPreview);
          if (item) this._openStandaloneMediaPreview(item);
        });
      });

      this._el.querySelectorAll("[data-ml-copy]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const item = (ml.items || []).find((x) => x.id === btn.dataset.mlCopy);
          if (!item) return;
          try {
            await navigator.clipboard.writeText(item.url);
            showToast("📋 تم نسخ رابط الوسيط بنجاح!", "success");
          } catch (_e) {
            window.prompt("انسخ الرابط:", item.url);
          }
        });
      });

      this._el.querySelectorAll("[data-ml-delete]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const item = (ml.items || []).find((x) => x.id === btn.dataset.mlDelete);
          if (!item) return;
          const usages = mlSvc.findMediaUsages(item);
          let confirmMsg = `هل أنت متأكد من حذف «${item.title}» من فهرس مكتبة الوسائط في Firebase Realtime Database؟`;
          if (usages.length > 0) {
            const sample = usages
              .slice(0, 4)
              .map((u) => `• [${u.categoryName}] ${u.questionText || u.questionId}`)
              .join("\n");
            confirmMsg = `⚠️ تحذير: هذا الملف مستخدم حالياً في ${usages.length} سؤال!\n\n${sample}${
              usages.length > 4 ? `\n...وغيرها (${usages.length - 4})` : ""
            }\n\nهل تريد المتابعة وحذفه من فهرس المكتبة؟`;
          }
          if (!window.confirm(confirmMsg)) return;
          btn.disabled = true;
          try {
            await mlSvc.deleteMedia(item);
            ml.items = (ml.items || []).filter((x) => x.id !== item.id);
            showToast("🗑️ تم حذف العنصر من فهرس مكتبة الوسائط.", "info");
            this._render();
          } catch (err) {
            btn.disabled = false;
            ml.error = (err && err.message) || "تعذّر حذف الملف.";
            this._render();
          }
        });
      });
    }

    _openStandaloneMediaPreview(item) {
      if (!item) return;
      const existing = document.getElementById("almaidan-ml-preview-overlay");
      if (existing) existing.remove();

      const overlay = document.createElement("div");
      overlay.id = "almaidan-ml-preview-overlay";
      overlay.className = "cap-submodal-overlay open";
      overlay.innerHTML = `
        <div class="cap-submodal-card cap-submodal-md" role="dialog" aria-modal="true" aria-label="معاينة الوسيط">
          <div class="cap-submodal-head">
            <strong>${item.type === "video" ? "🎬" : "🖼️"} ${escapeHtml(item.title)}</strong>
            <button type="button" class="q-modal-close-btn" id="ml-prev-close" aria-label="إغلاق">✕</button>
          </div>
          <div class="cap-submodal-body">
            ${
              item.type === "video"
                ? `<video class="cap-ml-preview-video" src="${escapeHtml(item.url)}" controls playsinline autoplay></video>`
                : `<img class="cap-ml-preview-img" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title)}" />`
            }
            <div class="cap-ml-preview-meta">
              <code>${escapeHtml(item.url)}</code>
              <button type="button" class="btn btn-gold-outline btn-xs" id="ml-prev-copy">📋 نسخ الرابط</button>
            </div>
          </div>
        </div>
      `;
      const close = () => {
        const vid = overlay.querySelector("video");
        if (vid) {
          try {
            vid.pause();
            vid.removeAttribute("src");
          } catch (_e) {}
        }
        overlay.remove();
      };
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) close();
      });
      overlay.querySelector("#ml-prev-close")?.addEventListener("click", close);
      overlay.querySelector("#ml-prev-copy")?.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(item.url);
          showToast("📋 تم نسخ الرابط!", "success");
        } catch (_e) {}
      });
      document.body.appendChild(overlay);
    }

    /**
     * نافذة منبثقة عامة لاختيار أي صورة أو فيديو من «مكتبة اللعبة» بنقرة واحدة
     * (تعمل من داخل محرّر الأسئلة الرسمي ومن داخل المحرّر المحلي localBankEditor.js)
     */
    async openMediaPicker({ mediaType = "all", categoryId = "", onSelect = null } = {}) {
      const mlSvc = window.AlMaidanMediaLibrary;
      if (!mlSvc) {
        showToast("وحدة مكتبة الوسائط غير متوفرة.", "error");
        return;
      }
      const existing = document.getElementById("almaidan-ml-picker-overlay");
      if (existing) existing.remove();

      const overlay = document.createElement("div");
      overlay.id = "almaidan-ml-picker-overlay";
      overlay.className = "cap-submodal-overlay open";
      document.body.appendChild(overlay);

      const pickerState = {
        typeFilter: mediaType === "image" || mediaType === "video" ? mediaType : "all",
        catFilter: "all",
        search: "",
        items: [],
        loading: true
      };

      const close = () => overlay.remove();

      const renderPicker = () => {
        const qNorm = pickerState.search.trim().toLowerCase();
        const filtered = (pickerState.items || []).filter((item) => {
          if (pickerState.typeFilter !== "all" && item.type !== pickerState.typeFilter) return false;
          if (pickerState.catFilter !== "all" && item.categoryId !== pickerState.catFilter) return false;
          if (qNorm) {
            const hay = [item.title, item.categoryId, ...(Array.isArray(item.tags) ? item.tags : [])]
              .filter(Boolean)
              .join(" ")
              .toLowerCase();
            if (!hay.includes(qNorm)) return false;
          }
          return true;
        });

        overlay.innerHTML = `
          <div class="cap-submodal-card cap-submodal-lg" role="dialog" aria-modal="true" aria-label="اختر من مكتبة اللعبة">
            <div class="cap-submodal-head">
              <div>
                <strong>📂 اختر من مكتبة اللعبة ${mediaType === "video" ? "(مقاطع فيديو)" : mediaType === "image" ? "(صور)" : ""}</strong>
                <div class="platform-muted-note" style="font-size:0.78rem;">اضغط على أي ملف لربطه مباشرةً بالسؤال مع حفظ <code>mediaId</code> تلقائياً</div>
              </div>
              <button type="button" class="q-modal-close-btn" id="ml-pick-close" aria-label="إغلاق">✕</button>
            </div>
            <div class="cap-submodal-body">
              <div class="cap-ml-filter-bar" style="margin-bottom:12px;">
                ${
                  mediaType === "all"
                    ? `<div class="cap-ml-type-pills">
                         <button type="button" class="btn ${pickerState.typeFilter === "all" ? "btn-primary" : "btn-secondary"} btn-xs" data-pick-type="all">الكل</button>
                         <button type="button" class="btn ${pickerState.typeFilter === "image" ? "btn-primary" : "btn-secondary"} btn-xs" data-pick-type="image">🖼️ صور</button>
                         <button type="button" class="btn ${pickerState.typeFilter === "video" ? "btn-primary" : "btn-secondary"} btn-xs" data-pick-type="video">🎬 فيديوهات</button>
                       </div>`
                    : ""
                }
                <input type="search" id="ml-pick-search" class="text-input" placeholder="🔍 بحث بالعنوان أو الوسم..." value="${escapeHtml(pickerState.search)}" />
                <button type="button" id="ml-pick-refresh" class="btn btn-secondary btn-xs">🔄 تحديث</button>
              </div>
              ${
                pickerState.loading
                  ? `<div class="platform-empty-box" style="padding:30px;">⏳ جاري تحميل مكتبة الوسائط...</div>`
                  : filtered.length === 0
                    ? `<div class="platform-empty-box" style="padding:30px;">لا توجد ملفات مطابقة في المكتبة — يمكنك رفع ملف جديد مباشرة باستخدام زر «⬆️ رفع جديد للمكتبة».</div>`
                    : `<div class="cap-ml-grid cap-ml-picker-grid">
                        ${filtered
                          .map((item) => {
                            const isVid = item.type === "video";
                            const thumb = item.thumbnailUrl || (isVid ? "" : item.url);
                            const durStr = isVid && item.durationSec > 0 ? mlSvc.formatDuration(item.durationSec) : "";
                            return `
                              <button type="button" class="cap-ml-pick-item" data-pick-id="${escapeHtml(item.id)}">
                                <div class="cap-ml-thumb">
                                  ${
                                    thumb
                                      ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
                                      : `<div class="cap-ml-thumb-placeholder">${isVid ? "🎬" : "🖼️"}</div>`
                                  }
                                  <span class="cap-ml-badge-type ${isVid ? "is-vid" : "is-img"}">${isVid ? "🎬 فيديو" : "🖼️ صورة"}</span>
                                  ${durStr ? `<span class="cap-ml-badge-dur">${escapeHtml(durStr)}</span>` : ""}
                                </div>
                                <div class="cap-ml-pick-meta">
                                  <strong>${escapeHtml(item.title)}</strong>
                                  <span>📂 ${escapeHtml(item.categoryId || "general")} • ${escapeHtml(mlSvc.formatBytes(item.sizeBytes))}</span>
                                </div>
                              </button>
                            `;
                          })
                          .join("")}
                      </div>`
              }
            </div>
          </div>
        `;

        overlay.querySelector("#ml-pick-close")?.addEventListener("click", close);
        overlay.querySelector("#ml-pick-refresh")?.addEventListener("click", async () => {
          pickerState.loading = true;
          renderPicker();
          pickerState.items = await mlSvc.listMedia({ forceRefresh: true });
          this._mediaLib.items = pickerState.items;
          this._mediaLib.loaded = true;
          pickerState.loading = false;
          renderPicker();
        });
        overlay.querySelectorAll("[data-pick-type]").forEach((b) => {
          b.addEventListener("click", () => {
            pickerState.typeFilter = b.dataset.pickType || "all";
            renderPicker();
          });
        });
        overlay.querySelector("#ml-pick-search")?.addEventListener("input", (e) => {
          pickerState.search = e.target.value;
          renderPicker();
          const inp = overlay.querySelector("#ml-pick-search");
          if (inp) {
            inp.focus();
            inp.setSelectionRange(inp.value.length, inp.value.length);
          }
        });
        overlay.querySelectorAll("[data-pick-id]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const picked = (pickerState.items || []).find((x) => x.id === btn.dataset.pickId);
            if (picked && typeof onSelect === "function") {
              onSelect(picked);
            }
            close();
          });
        });
      };

      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) close();
      });

      renderPicker();
      try {
        pickerState.items = await mlSvc.listMedia({ forceRefresh: false });
        this._mediaLib.items = pickerState.items;
        this._mediaLib.loaded = true;
      } catch (_err) {
        pickerState.items = [];
      }
      pickerState.loading = false;
      renderPicker();
    }

    /**
     * نافذة «معاينة القصّ» لاختبار startTime → endTime و revealEndTime قبل حفظ السؤال
     */
    openVideoTrimPreview(rawVideoConfig) {
      const playerMod = window.AlMaidanVideoScenePlayer;
      if (!playerMod) {
        showToast("مشغّل الفيديو غير متوفر حالياً.", "error");
        return;
      }
      this._closeTrimPreview();
      const cfg = playerMod.resolveVideoConfig(rawVideoConfig || {});
      if (cfg.videoType === "youtube" && !cfg.videoId) {
        showToast("⚠️ يرجى إدخال رابط أو معرّف يوتيوب صالح أولاً لمعاينة القصّ.", "warning");
        return;
      }
      if (cfg.videoType === "mp4" && !cfg.videoUrl) {
        showToast("⚠️ يرجى اختيار فيديو من المكتبة أو إدخال رابط MP4 أولاً لمعاينة القصّ.", "warning");
        return;
      }

      const overlay = document.createElement("div");
      overlay.id = "almaidan-video-trim-overlay";
      overlay.className = "cap-submodal-overlay open";
      overlay.innerHTML = `
        <div class="cap-submodal-card cap-submodal-md" role="dialog" aria-modal="true" aria-label="معاينة القصّ">
          <div class="cap-submodal-head">
            <div>
              <strong>✂️ معاينة القصّ وضبط التوقف قبل الجواب (${cfg.badgeIcon} ${cfg.badgeLabel})</strong>
              <div class="platform-muted-note" id="trim-prev-summary" style="font-size:0.78rem;">
                مقطع السؤال: <strong>${playerMod.formatSeconds(cfg.startTime)}</strong> → <strong>${cfg.questionEndTime !== null ? playerMod.formatSeconds(cfg.questionEndTime) : "النهاية"}</strong>
                ${cfg.hasRevealSegment ? ` • مشهد الجواب: <strong>${playerMod.formatSeconds(cfg.questionEndTime)}</strong> → <strong>${cfg.answerEndTime !== null ? playerMod.formatSeconds(cfg.answerEndTime) : "نهاية الفيديو"}</strong>` : ""}
              </div>
            </div>
            <button type="button" class="q-modal-close-btn" id="trim-prev-close" aria-label="إغلاق">✕</button>
          </div>
          <div class="cap-submodal-body">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <span id="trim-prev-live-clock" class="platform-muted-note" style="font-weight:700;font-variant-numeric:tabular-nums;">⏱️ اللحظة الحالية: 0:00.0</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-amber btn-xs" id="trim-prev-set-stop-now">⏱️ تعيين من اللحظة الحالية</button>
                <button type="button" class="btn btn-secondary btn-xs" id="trim-prev-test-lock">🔒 اختبار التوقف</button>
              </div>
            </div>
            <div id="trim-prev-stage" class="video-scene-stage"></div>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const stage = overlay.querySelector("#trim-prev-stage");
      const liveClock = overlay.querySelector("#trim-prev-live-clock");
      const summaryEl = overlay.querySelector("#trim-prev-summary");
      const ctrl = playerMod.mount(stage, {
        ...cfg,
        isPreview: true,
        freeScrubPreview: true,
        maxReplays: Infinity,
        autoplay: true,
        muted: false,
        onTimeUpdate: (info) => {
          if (liveClock && info && Number.isFinite(info.currentTime)) {
            const r = Math.round(info.currentTime * 10) / 10;
            liveClock.textContent = `⏱️ اللحظة الحالية: ${playerMod.formatPreciseSeconds ? playerMod.formatPreciseSeconds(info.currentTime) : playerMod.formatSeconds(info.currentTime)} (${r} ث)`;
          }
        }
      });

      const onSetStopTime = rawVideoConfig && typeof rawVideoConfig.onSetStopTime === "function" ? rawVideoConfig.onSetStopTime : null;
      overlay.querySelector("#trim-prev-set-stop-now")?.addEventListener("click", () => {
        if (!ctrl || typeof ctrl.getCurrentTime !== "function") return;
        const sec = Math.max(0.5, Math.round(Number(ctrl.getCurrentTime()) * 10) / 10);
        if (ctrl.config) {
          ctrl.config.questionEndTime = sec;
          ctrl.config.endTime = sec;
          ctrl.config.hasRevealSegment = true;
        }
        if (onSetStopTime) onSetStopTime(sec);
        if (summaryEl) {
          summaryEl.innerHTML = `✅ تم تعيين التوقف قبل الجواب عند <strong>${sec} ث</strong> (${playerMod.formatSeconds(sec)})`;
        }
        showToast(`✅ تم تعيين «توقيت التوقف قبل الجواب» عند ${sec} ثانية`, "success");
      });
      overlay.querySelector("#trim-prev-test-lock")?.addEventListener("click", () => {
        if (!ctrl) return;
        ctrl.setAnswerRevealed(false);
        ctrl.playMain({ isReplay: false, fromUserGesture: true });
      });

      this._trimPreview = { overlay, controller: ctrl };
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) this._closeTrimPreview();
      });
      overlay.querySelector("#trim-prev-close")?.addEventListener("click", () => this._closeTrimPreview());
    }

    _closeTrimPreview() {
      if (this._trimPreview) {
        try {
          if (this._trimPreview.controller) this._trimPreview.controller.destroy();
        } catch (_e) {}
        try {
          if (this._trimPreview.overlay) this._trimPreview.overlay.remove();
        } catch (_e) {}
        this._trimPreview = null;
      }
    }

    /**
     * رفع ملف جديد مباشرة إلى «مكتبة الوسائط» وربطه تلقائياً بالسؤال
     */
    triggerQuickUploadAndBind({ accept = "image/*", categoryId = "general", defaultTitle = "", onUploaded = null } = {}) {
      const mlSvc = window.AlMaidanMediaLibrary;
      if (!mlSvc) {
        showToast("وحدة مكتبة الوسائط غير متوفرة.", "error");
        return;
      }
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = accept;
      inp.style.display = "none";
      document.body.appendChild(inp);

      inp.addEventListener("change", async () => {
        const file = inp.files && inp.files[0];
        inp.remove();
        if (!file) return;
        if (mlSvc.isOversizedVideo(file)) {
          const ok = window.confirm(
            `⚠️ تنبيه: حجم الفيديو (${mlSvc.formatBytes(file.size)}) أكبر من 10MB.\nيُنصح بضغطه لتسريع التحميل على الموبايل.\nهل تريد المتابعة بالرفع المباشر؟`
          );
          if (!ok) return;
        }

        // شريط تقدّم عائم صغير أثناء الرفع المباشر من داخل السؤال
        const toastEl = document.createElement("div");
        toastEl.className = "cap-quick-upload-toast";
        toastEl.innerHTML = `
          <div class="cap-qu-head">
            <span id="cap-qu-label">⏳ جاري الرفع إلى مكتبة اللعبة...</span>
            <strong id="cap-qu-pct">5%</strong>
          </div>
          <div class="cap-banksync-progress-track">
            <div class="cap-banksync-progress-fill" id="cap-qu-fill" style="width:5%"></div>
          </div>
        `;
        document.body.appendChild(toastEl);

        try {
          const uploaded = await mlSvc.uploadMedia({
            file,
            title: defaultTitle || file.name.replace(/\.[^.]+$/, ""),
            categoryId: categoryId || "general",
            tags: categoryId || "",
            onProgress: (prog) => {
              const lbl = toastEl.querySelector("#cap-qu-label");
              const pct = toastEl.querySelector("#cap-qu-pct");
              const fill = toastEl.querySelector("#cap-qu-fill");
              if (lbl) lbl.textContent = prog.label || "جاري الرفع...";
              if (pct) pct.textContent = `${Number(prog.percent) || 0}%`;
              if (fill) fill.style.width = `${Math.min(100, Math.max(4, Number(prog.percent) || 0))}%`;
            }
          });
          this._mediaLib.items = [uploaded, ...(this._mediaLib.items || []).filter((x) => x.id !== uploaded.id)];
          this._mediaLib.loaded = true;
          showToast(`✅ تم رفع «${uploaded.title}» وربطه بالسؤال تلقائياً!`, "success");
          if (typeof onUploaded === "function") onUploaded(uploaded);
        } catch (err) {
          showToast(`❌ ${(err && err.message) || "تعذّر الرفع إلى مكتبة اللعبة"}`, "error");
        } finally {
          setTimeout(() => toastEl.remove(), 350);
        }
      });

      inp.click();
    }

    _buildBankSyncHtml() {
      const p = window.AlMaidanPlatform;
      const bs = this._bankSync;
      const curVer = p && typeof p.getBankVersion === "function" ? p.getBankVersion() : 0;
      const serverPerQCount =
        p && typeof p.getPerQuestionOverridesList === "function" ? p.getPerQuestionOverridesList().length : 0;
      const serverCatOvCount =
        p && typeof p.getAdminCategoryOverridesMap === "function"
          ? Object.keys(p.getAdminCategoryOverridesMap() || {}).length
          : 0;

      const diff = bs.diff;
      const s = diff ? diff.summary : null;
      const prog = bs.progress;
      const pubRes = bs.publishResult;

      return `
        <div class="cap-panel cap-banksync-panel">
          <div class="cap-banksync-head">
            <div>
              <h3 class="cap-panel-title" style="margin-bottom:4px;">☁️ الرفع الذكي بالفروقات (Smart Diff Sync) لملف <code>taaleelah-bank.json</code></h3>
              <p class="platform-muted-note" style="margin:0;">
                يقارن النظام الملف المرفوع مع البنك الأساسي وتعديلات Firebase الحالية، ويرفع <strong>الفروقات فقط</strong> (الأسئلة المعدّلة والجديدة والفئات المعدّلة) على دفعات صغيرة إلى <code>admin/questionOverrides</code> و<code>admin/categoryOverrides</code> ثم يحدّث <code>config/bankVersion</code> لإجبار جميع اللاعبين على التحديث تلقائياً دون تكرار.
              </p>
            </div>
            <div class="cap-banksync-meta-pills">
              <span class="admin-pill-badge is-live">☁️ الإصدار الحي: ${curVer > 0 ? `#${escapeHtml(String(curVer))}` : "الأساسي"}</span>
              <span class="admin-pill-badge">📝 تعديلات الأسئلة بالسيرفر: ${serverPerQCount}</span>
              <span class="admin-pill-badge">📂 تعديلات الفئات بالسيرفر: ${serverCatOvCount}</span>
            </div>
          </div>

          <div class="cap-banksync-upload-box" id="cap-banksync-dropzone">
            <div class="cap-banksync-upload-icon">📤</div>
            <div class="cap-banksync-upload-copy">
              <strong>اختر ملف بنك الأسئلة المعدّل (<code>taaleelah-bank.json</code>)</strong>
              <span>يدعم JSON / CSV / questions.js — يتم استخراج الفروقات فقط تلقائياً دون رفع كامل الـ 12,613 سؤالاً.</span>
            </div>
            <label for="cap-banksync-file" class="btn btn-primary btn-sm cpb-file-label ${bs.analyzing || bs.uploading ? "is-disabled" : ""}">
              ${bs.analyzing ? "⏳ جاري تحليل ومقارنة الملف..." : "📂 اختيار ملف taaleelah-bank.json"}
            </label>
            <input type="file" id="cap-banksync-file" accept=".json,.csv,.js,application/json,text/csv,text/javascript" multiple hidden ${bs.analyzing || bs.uploading ? "disabled" : ""} />
          </div>

          ${
            bs.error
              ? `<div class="cap-banksync-error-box" role="alert">
                   <strong>🚨 تعذّر إتمام الرفع إلى Firebase</strong>
                   <p>${escapeHtml(bs.error)}</p>
                 </div>`
              : ""
          }

          ${
            prog && bs.uploading
              ? `<div class="cap-banksync-progress-card" id="cap-banksync-progress-card" aria-live="polite">
                   <div class="cap-banksync-progress-top">
                     <span id="cap-banksync-progress-label">${escapeHtml(prog.label || "جاري الرفع على دفعات...")}</span>
                     <strong id="cap-banksync-progress-pct">${Number(prog.percent) || 0}%</strong>
                   </div>
                   <div class="cap-banksync-progress-track">
                     <div class="cap-banksync-progress-fill" id="cap-banksync-progress-fill" style="width:${Math.min(100, Math.max(2, Number(prog.percent) || 0))}%"></div>
                   </div>
                   <div class="cap-banksync-progress-sub" id="cap-banksync-progress-sub">
                     تم رفع <strong>${Number(prog.completedItems) || 0}</strong> من أصل <strong>${Number(prog.totalItems) || 0}</strong> عنصر (دفعة ${Number(prog.completedBatches) || 0} / ${Number(prog.totalBatches) || 0})
                   </div>
                 </div>`
              : ""
          }

          ${
            pubRes
              ? `<div class="cap-banksync-confirm-card" role="status" aria-live="polite">
                   <div class="cap-banksync-confirm-head">
                     <span class="cap-banksync-confirm-icon">✅</span>
                     <div>
                       <h4>${
                         pubRes.noChanges
                           ? "البنك متطابق تماماً مع النسخة المنشورة حالياً"
                           : `تم النشر لجميع اللاعبين بنجاح (إصدار #${escapeHtml(String(pubRes.bankVersion))})`
                       }</h4>
                       <p class="platform-muted-note" style="margin:2px 0 0;">
                         الملف: <strong>${escapeHtml(pubRes.fileNames || "taaleelah-bank.json")}</strong> • ${escapeHtml(formatDateAr(pubRes.publishedAt))}
                         ${pubRes.totalBatches > 0 ? ` • تم الرفع على ${pubRes.totalBatches} دفعة عبر update()` : ""}
                       </p>
                     </div>
                   </div>

                   <div class="cap-banksync-kpi-grid">
                     <div class="cap-banksync-kpi is-upd">
                       <span>✏️ أسئلة تم تحديثها فعلياً على السيرفر</span>
                       <strong>${pubRes.summary.updatedQuestionsCount}</strong>
                     </div>
                     <div class="cap-banksync-kpi is-add">
                       <span>🆕 أسئلة جديدة أُضيفت</span>
                       <strong>${pubRes.summary.addedQuestionsCount}</strong>
                     </div>
                     <div class="cap-banksync-kpi is-del">
                       <span>🗑️ أسئلة قديمة حُذفت</span>
                       <strong>${Number(pubRes.summary.deletedQuestionsCount) || 0}</strong>
                     </div>
                     <div class="cap-banksync-kpi is-skip">
                       <span>♻️ أسئلة متطابقة تم تجاهلها دون تكرار</span>
                       <strong>${pubRes.summary.unchangedQuestionsCount}</strong>
                     </div>
                     <div class="cap-banksync-kpi is-cat">
                       <span>📂 فئات معدّلة أو جديدة</span>
                       <strong>${pubRes.summary.categoriesChangedCount}</strong>
                     </div>
                   </div>

                   <div class="cap-banksync-status-banner">
                     🌐 <strong>حالة المزامنة العامة:</strong>
                     ${
                       pubRes.noChanges
                         ? "جميع اللاعبين يملكون أحدث نسخة بالفعل (لم تكن هناك فروقات للرفع)."
                         : `تم النشر لجميع اللاعبين بنجاح (إصدار #${escapeHtml(String(pubRes.bankVersion))}) — سيقوم التطبيق تلقائياً بكسر الكاش وتحديث الأسئلة عند فتح اللعبة أو قبل بدء الجولة.`
                     }
                   </div>
                   ${
                     !pubRes.noChanges
                       ? `<div style="margin-top:12px;">
                            <button type="button" id="cap-banksync-btn-refresh-cats" class="btn btn-primary btn-sm">🔄 تحديث قائمة الفئات</button>
                          </div>`
                       : ""
                   }
                 </div>`
              : ""
          }

          ${
            diff && s && !bs.uploading
              ? `<div class="lbe-diff-card cap-banksync-diff-card" aria-live="polite">
                   <div class="lbe-diff-head">
                     <h4>🔎 معاينة الفروقات الذكية قبل النشر إلى Firebase</h4>
                     <span class="lbe-diff-file">${escapeHtml(bs.fileNames)} (${s.totalIncomingQuestions} سؤالاً في الملف)</span>
                   </div>

                   <div class="lbe-diff-grid">
                     <div class="lbe-diff-kpi is-upd"><span>✏️ أسئلة معدّلة ستُحدّث</span><strong>${s.updatedQuestionsCount}</strong></div>
                     <div class="lbe-diff-kpi is-add"><span>🆕 أسئلة جديدة ستُضاف</span><strong>${s.addedQuestionsCount}</strong></div>
                     <div class="lbe-diff-kpi is-del"><span>🗑️ أسئلة قديمة ستُحذف</span><strong>${Number(s.deletedQuestionsCount) || 0}</strong></div>
                     <div class="lbe-diff-kpi is-skip"><span>♻️ متطابقة سيتم تجاهلها</span><strong>${s.unchangedQuestionsCount}</strong></div>
                     <div class="lbe-diff-kpi is-cat"><span>📂 فئات جديدة أو معدّلة</span><strong>${s.categoriesChangedCount}</strong></div>
                     <div class="lbe-diff-kpi is-err"><span>⚠️ صفوف مستبعدة بأخطاء</span><strong>${s.rejectedCount}</strong></div>
                   </div>

                   <p class="platform-muted-note" style="margin:8px 0 12px;">
                     📦 إجمالي العناصر التي ستُرفع فعلياً إلى Firebase: <strong>${s.totalUploadItems}</strong> عنصر فقط (مقارنةً بـ ${diff.baseQuestionsCount} سؤال في البنك الأساسي + ${diff.existingServerOverridesCount} تعديلاً قائماً في Firebase) — سيتم الرفع على دفعات بحجم 75 عنصراً لكل دفعة.
                   </p>

                   ${
                     (diff.sampleUpdated && diff.sampleUpdated.length > 0) || (diff.sampleAdded && diff.sampleAdded.length > 0)
                       ? `<details class="cap-banksync-samples">
                            <summary>👁️ عرض عيّنة من الأسئلة المعدّلة / الجديدة (${(diff.sampleUpdated || []).length + (diff.sampleAdded || []).length})</summary>
                            <ul>
                              ${(diff.sampleUpdated || [])
                                .map(
                                  (item) =>
                                    `<li><span class="admin-pill-badge">✏️ تحديث</span> <code>${escapeHtml(item.id)}</code> (${escapeHtml(item.categoryId)}): ${escapeHtml(String(item.question || "").slice(0, 90))}</li>`
                                )
                                .join("")}
                              ${(diff.sampleAdded || [])
                                .map(
                                  (item) =>
                                    `<li><span class="admin-pill-badge is-live">🆕 جديد</span> <code>${escapeHtml(item.id)}</code> (${escapeHtml(item.categoryId)}): ${escapeHtml(String(item.question || "").slice(0, 90))}</li>`
                                )
                                .join("")}
                            </ul>
                          </details>`
                       : ""
                   }

                   ${
                     diff.rejectedRows && diff.rejectedRows.length > 0
                       ? `<details class="lbe-diff-errors">
                            <summary>⚠️ تفاصيل الصفوف المستبعدة (${diff.rejectedRows.length})</summary>
                            <ul>
                              ${diff.rejectedRows
                                .slice(0, 20)
                                .map(
                                  (r) =>
                                    `<li><strong>سطر ${r.rowNumber || "—"}</strong> (${escapeHtml(r.fileName || "")}${r.id ? ` • ${escapeHtml(r.id)}` : ""}): ${escapeHtml(r.reason)}</li>`
                                )
                                .join("")}
                            </ul>
                          </details>`
                       : ""
                   }

                   <div class="lbe-diff-actions" style="margin-top:14px;">
                     <button type="button" id="cap-banksync-btn-publish" class="btn btn-primary btn-md" ${s.totalUploadItems === 0 ? "disabled" : ""}>
                       ${
                         s.totalUploadItems === 0
                           ? "✅ لا توجد فروقات جديدة للرفع (متطابق تماماً)"
                           : `🚀 نشر الفروقات لجميع اللاعبين عبر Firebase (${s.totalUploadItems} عنصر)`
                       }
                     </button>
                     <button type="button" id="cap-banksync-btn-cancel" class="btn btn-ghost btn-sm">✕ إلغاء</button>
                   </div>
                 </div>`
              : ""
          }

          ${this._buildSeenJeemCleanupHtml()}
        </div>
      `;
    }

    _buildSeenJeemCleanupHtml() {
      const cl = this._cleanup;
      const bs = this._bankSync;
      const busy = cl.scanning || cl.running || bs.uploading;
      const pv = cl.preview;
      const prog = cl.progress;
      const res = cl.result;
      const bd = (pv && pv.preservedBreakdown) || { bara_salfa: 0, family_feud: 0, mafia: 0, other: 0 };

      return `
        <div class="lbe-diff-card" style="margin-top:18px;border-color:rgba(245,158,11,0.35);" aria-live="polite">
          <div class="lbe-diff-head" style="align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
              <h4 style="margin:0 0 4px;">🧹 تنظيف تعديلات «سين جيم» المدمجة من Firebase</h4>
              <p class="platform-muted-note" style="margin:0;">
                بعد دمج بنك «سين جيم» المنقّح في حزم المستودع، يمكنك تنظيف مفاتيح <code>admin/questionOverrides</code> الخاصة بفئات «سين جيم» المدمجة فقط (<code>_overrideType === "question"</code>) لتسريع التحميل وتخفيف حجم قاعدة البيانات.
                يتم أولاً تنزيل <strong>نسخة احتياطية JSON تلقائياً</strong> مع حماية كاملة لباقي الأطوار (<code>bs_*</code> برا السالفة، <code>crowd-*</code> تحدي الجمهور، والمافيا).
              </p>
            </div>
            <button type="button" id="cap-banksync-btn-cleanup-scan" class="btn btn-secondary btn-sm" ${busy ? "disabled" : ""}>
              ${cl.scanning ? "⏳ جاري الفحص وتنزيل النسخة الاحتياطية..." : "🧹 تنظيف تعديلات سين جيم المدمجة من Firebase"}
            </button>
          </div>

          ${
            cl.error
              ? `<div class="cap-banksync-error-box" style="margin-top:12px;" role="alert">
                   <strong>🚨 تعذّر تنفيذ تنظيف Firebase</strong>
                   <p>${escapeHtml(cl.error)}</p>
                 </div>`
              : ""
          }

          ${
            cl.running && prog
              ? `<div class="cap-banksync-progress-card" id="cap-cleanup-progress-card" style="margin-top:12px;" aria-live="polite">
                   <div class="cap-banksync-progress-top">
                     <span id="cap-cleanup-progress-label">${escapeHtml(prog.label || "🧹 جاري التنظيف على دفعات...")}</span>
                     <strong id="cap-cleanup-progress-pct">${Number(prog.percent) || 0}%</strong>
                   </div>
                   <div class="cap-banksync-progress-track">
                     <div class="cap-banksync-progress-fill" id="cap-cleanup-progress-fill" style="width:${Math.min(100, Math.max(2, Number(prog.percent) || 0))}%"></div>
                   </div>
                   <div class="cap-banksync-progress-sub" id="cap-cleanup-progress-sub">
                     تم حذف <strong>${(Number(prog.completedItems) || 0).toLocaleString("en-US")}</strong> من أصل <strong>${(Number(prog.totalItems) || 0).toLocaleString("en-US")}</strong> مفتاح (دفعة ${Number(prog.completedBatches) || 0} / ${Number(prog.totalBatches) || 0})
                   </div>
                 </div>`
              : ""
          }

          ${
            pv && !cl.running
              ? `<div class="lbe-diff-card" style="margin-top:12px;background:rgba(15,23,42,0.55);" role="region">
                   <div class="lbe-diff-head">
                     <h4>🔎 معاينة وتأكيد التنظيف الانتقائي قبل الحذف</h4>
                     <span class="lbe-diff-file">فئات سين جيم المدمجة: ${pv.bundledCategoriesCount} فئة</span>
                   </div>

                   <div class="lbe-diff-grid" style="margin-top:8px;">
                     <div class="lbe-diff-kpi is-del">
                       <span>🗑️ مفاتيح «سين جيم» التي ستُحذف</span>
                       <strong>${pv.deleteCount.toLocaleString("en-US")}</strong>
                     </div>
                     <div class="lbe-diff-kpi is-add">
                       <span>🛡️ مفاتيح محمية لباقي الأطوار (لن تُمسّ)</span>
                       <strong>${pv.preservedKeysCount.toLocaleString("en-US")}</strong>
                     </div>
                     <div class="lbe-diff-kpi is-skip">
                       <span>📦 إجمالي مفاتيح questionOverrides حالياً</span>
                       <strong>${pv.totalKeysCount.toLocaleString("en-US")}</strong>
                     </div>
                     <div class="lbe-diff-kpi is-cat">
                       <span>⚡ عدد الدفعات (1,000 مفتاح/دفعة)</span>
                       <strong>${Math.ceil(pv.deleteCount / 1000)}</strong>
                     </div>
                   </div>

                   <p class="platform-muted-note" style="margin:10px 0 6px;">
                     🛡️ <strong>تفصيل المفاتيح المحفوظة والمحمية:</strong>
                     برا السالفة (<code>bs_*</code>): <strong>${bd.bara_salfa}</strong> •
                     تحدي الجمهور (<code>crowd-*</code>): <strong>${bd.family_feud}</strong> •
                     المافيا: <strong>${bd.mafia}</strong> •
                     أخرى / فئات غير مدمجة: <strong>${bd.other}</strong>.
                   </p>
                   <p class="platform-muted-note" style="margin:0 0 12px;color:#34d399;">
                     💾 تم تنزيل النسخة الاحتياطية الكاملة تلقائياً على جهازك: <code>${escapeHtml(pv.backupFilename)}</code>
                   </p>

                   <div class="lbe-diff-actions">
                     <button type="button" id="cap-banksync-btn-cleanup-confirm" class="btn btn-primary btn-sm" ${pv.deleteCount === 0 ? "disabled" : ""}>
                       ${
                         pv.deleteCount === 0
                           ? "✅ لا توجد تعديلات مدمجة لسين جيم بحاجة للتنظيف"
                           : `🧹 تأكيد وحذف ${pv.deleteCount.toLocaleString("en-US")} مفتاحاً لسين جيم فقط`
                       }
                     </button>
                     <button type="button" id="cap-banksync-btn-cleanup-cancel" class="btn btn-ghost btn-sm">✕ إلغاء</button>
                   </div>
                 </div>`
              : ""
          }

          ${
            res && !cl.running
              ? `<div class="cap-banksync-confirm-card" style="margin-top:12px;" role="status" aria-live="polite">
                   <div class="cap-banksync-confirm-head">
                     <span class="cap-banksync-confirm-icon">✅</span>
                     <div>
                       <h4>اكتمل تنظيف تعديلات «سين جيم» المدمجة بنجاح (إصدار #${escapeHtml(String(res.bankVersion))})</h4>
                       <p class="platform-muted-note" style="margin:2px 0 0;">
                         تم حذف <strong>${res.deletedCount.toLocaleString("en-US")}</strong> مفتاحاً على <strong>${res.totalBatches}</strong> دفعة •
                         المفاتيح المحمية المتبقية لباقي الأطوار: <strong>${res.preservedKeysCount.toLocaleString("en-US")}</strong> •
                         النسخة الاحتياطية: <code>${escapeHtml(res.backupFilename)}</code>
                       </p>
                     </div>
                   </div>
                 </div>`
              : ""
          }
        </div>
      `;
    }

    _bindBankSyncEvents() {
      const p = window.AlMaidanPlatform;
      const bs = this._bankSync;
      if (!p || !this._el) return;

      const handleFiles = async (fileList) => {
        if (!fileList || fileList.length === 0) return;
        const filesArr = Array.from(fileList);
        bs.analyzing = true;
        bs.error = "";
        bs.diff = null;
        bs.publishResult = null;
        bs.fileNames = filesArr.map((f) => f.name).join(" + ");
        this._render();

        try {
          const fileEntries = await Promise.all(
            filesArr.map(async (f) => ({
              name: f.name,
              text: await f.text()
            }))
          );
          const diff = await p.prepareSmartBankDiff(fileEntries);
          bs.diff = diff;
          bs.error = "";
          if (diff.summary.totalUploadItems === 0) {
            showToast("✅ تم الفحص: جميع الأسئلة والفئات مطابقة تماماً للنسخة المنشورة حالياً.", "info");
          } else {
            showToast(
              `🔍 تم استخراج ${diff.summary.totalUploadItems} تعديلاً/إضافة فقط من أصل ${diff.summary.totalIncomingQuestions} سؤالاً!`,
              "success"
            );
          }
        } catch (err) {
          bs.diff = null;
          bs.error = (err && err.message) || "تعذّر تحليل الملف المرفوع.";
          showToast("❌ تعذّر تحليل ملف البنك.", "error");
        } finally {
          bs.analyzing = false;
          this._render();
        }
      };

      const fileInp = this._el.querySelector("#cap-banksync-file");
      if (fileInp) {
        fileInp.addEventListener("change", () => {
          if (fileInp.files && fileInp.files.length > 0) {
            handleFiles(fileInp.files);
            fileInp.value = "";
          }
        });
      }

      const dropzone = this._el.querySelector("#cap-banksync-dropzone");
      if (dropzone) {
        dropzone.addEventListener("dragover", (e) => {
          e.preventDefault();
          dropzone.classList.add("is-dragover");
        });
        dropzone.addEventListener("dragleave", () => {
          dropzone.classList.remove("is-dragover");
        });
        dropzone.addEventListener("drop", (e) => {
          e.preventDefault();
          dropzone.classList.remove("is-dragover");
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleFiles(e.dataTransfer.files);
          }
        });
      }

      this._el.querySelector("#cap-banksync-btn-cancel")?.addEventListener("click", () => {
        bs.diff = null;
        bs.error = "";
        bs.progress = null;
        this._render();
      });

      this._el.querySelector("#cap-banksync-btn-refresh-cats")?.addEventListener("click", () => {
        if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
          try {
            window.SeenJeemHostBridge.refreshCustomPacks();
          } catch (_e) {}
        }
        this._official = collectOfficialCategoriesSnapshot();
        showToast("🔄 تم تحديث قائمة الفئات بنجاح!", "success");
        this._render();
      });

      this._el.querySelector("#cap-banksync-btn-publish")?.addEventListener("click", async () => {
        if (!bs.diff || bs.uploading) return;
        const diffRef = bs.diff;
        const finalSummary = diffRef.summary ? { ...diffRef.summary } : {};
        bs.uploading = true;
        bs.error = "";
        bs.publishResult = null;
        bs.progress = {
          percent: 3,
          completedItems: 0,
          totalItems: finalSummary.totalUploadItems || 0,
          completedBatches: 0,
          totalBatches: Math.max(1, Math.ceil((finalSummary.totalUploadItems || 0) / 75)),
          label: "⏳ جاري الاتصال بـ Firebase وبدء رفع الفروقات..."
        };
        this._render();

        try {
          const res = await p.publishSmartBankDiff(diffRef, {
            batchSize: 75,
            skipHostRefresh: true,
            onBeforeBumpVersion: () => {
              // تفريغ مصفوفات الـ diff الثقيلة من الذاكرة قبل تحديث config/bankVersion
              bs.diff = null;
            },
            onProgress: (prog) => {
              bs.progress = prog;
              // تحديث شريط التقدّم مباشرة في الـ DOM بسلاسة دون إعادة رسم كامل الصفحة
              const lbl = this._el && this._el.querySelector("#cap-banksync-progress-label");
              const pct = this._el && this._el.querySelector("#cap-banksync-progress-pct");
              const fill = this._el && this._el.querySelector("#cap-banksync-progress-fill");
              const sub = this._el && this._el.querySelector("#cap-banksync-progress-sub");
              if (lbl) lbl.textContent = prog.label || "";
              if (pct) pct.textContent = `${Number(prog.percent) || 0}%`;
              if (fill) fill.style.width = `${Math.min(100, Math.max(2, Number(prog.percent) || 0))}%`;
              if (sub) {
                sub.innerHTML = `تم رفع <strong>${Number(prog.completedItems) || 0}</strong> من أصل <strong>${Number(prog.totalItems) || 0}</strong> عنصر (دفعة ${Number(prog.completedBatches) || 0} / ${Number(prog.totalBatches) || 0})`;
              }
            }
          });

          bs.uploading = false;
          bs.diff = null;
          bs.progress = null;
          bs.publishResult = {
            ...res,
            summary: res.summary || finalSummary,
            fileNames: bs.fileNames,
            publishedAt: Date.now()
          };
          showToast(
            res.noChanges
              ? "✅ لا توجد فروقات للرفع — البنك محدّث بالفعل."
              : `✅ تم النشر لجميع اللاعبين بنجاح (إصدار #${res.bankVersion})!`,
            "success"
          );
          this._render();
        } catch (err) {
          bs.uploading = false;
          bs.progress = null;
          bs.error = (err && err.message) || "فشل الرفع إلى Firebase — لم يتم النشر للاعبين.";
          showToast("❌ فشل الرفع إلى Firebase — راجع رسالة الخطأ.", "error");
          this._render();
        }
      });

      // أزرار التنظيف الآمن لتعديلات «سين جيم» المدمجة في Firebase
      const cl = this._cleanup;

      this._el.querySelector("#cap-banksync-btn-cleanup-scan")?.addEventListener("click", async () => {
        if (cl.scanning || cl.running || bs.uploading) return;
        if (typeof p.prepareSeenJeemOverridesCleanup !== "function") {
          cl.error = "دالة التنظيف غير متوفرة — حدّث الصفحة (Ctrl+F5) ثم أعد المحاولة.";
          this._render();
          return;
        }
        cl.scanning = true;
        cl.error = "";
        cl.preview = null;
        cl.result = null;
        cl.progress = null;
        this._render();

        try {
          const prep = await p.prepareSeenJeemOverridesCleanup();
          // 1) تنزيل نسخة احتياطية JSON تلقائياً على جهاز الأدمن قبل أي حذف
          const nowDate = new Date();
          const pad2 = (n) => String(n).padStart(2, "0");
          const ts = `${nowDate.getFullYear()}${pad2(nowDate.getMonth() + 1)}${pad2(nowDate.getDate())}-${pad2(nowDate.getHours())}${pad2(nowDate.getMinutes())}${pad2(nowDate.getSeconds())}`;
          const backupFilename = `backup-questionOverrides-${ts}.json`;
          try {
            const jsonText = JSON.stringify(prep.rawOverrides || {});
            const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
            const objUrl = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = objUrl;
            a.download = backupFilename;
            a.style.display = "none";
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => {
              try {
                URL.revokeObjectURL(objUrl);
              } catch (_e) {}
            }, 5000);
          } catch (dlErr) {
            throw new Error(
              `❌ تعذّر تنزيل النسخة الاحتياطية التلقائية (${backupFilename}) — تم إيقاف التنظيف لحماية بياناتك: ${(dlErr && dlErr.message) || dlErr}`
            );
          }

          // تفريغ النسخة الضخمة من الذاكرة بعد حفظ النسخة الاحتياطية والاحتفاظ بالمفاتيح وملخص المعاينة فقط
          cl.preview = {
            bundledCategoriesCount: prep.bundledCategoriesCount,
            totalKeysCount: prep.totalKeysCount,
            keysToDelete: prep.keysToDelete,
            deleteCount: prep.deleteCount,
            preservedKeysCount: prep.preservedKeysCount,
            preservedBreakdown: prep.preservedBreakdown,
            backupFilename
          };
          showToast(
            `💾 تم تنزيل النسخة الاحتياطية (${backupFilename}) وفحص ${prep.totalKeysCount.toLocaleString("en-US")} مفتاحاً — راجع المعاينة ثم أكّد التنظيف.`,
            "info"
          );
        } catch (err) {
          cl.preview = null;
          cl.error = (err && err.message) || "تعذّر فحص تعديلات Firebase للتنظيف.";
          showToast("❌ تعذّر تجهيز التنظيف.", "error");
        } finally {
          cl.scanning = false;
          this._render();
        }
      });

      this._el.querySelector("#cap-banksync-btn-cleanup-cancel")?.addEventListener("click", () => {
        if (cl.running) return;
        cl.preview = null;
        cl.error = "";
        cl.progress = null;
        this._render();
      });

      this._el.querySelector("#cap-banksync-btn-cleanup-confirm")?.addEventListener("click", async () => {
        if (!cl.preview || cl.running || cl.preview.deleteCount === 0) return;
        const pv = cl.preview;
        const bd = pv.preservedBreakdown || {};
        const ok = window.confirm(
          `تأكيد التنظيف الانتقائي لتعديلات «سين جيم» المدمجة في Firebase:\n\n` +
            `• سيتم حذف: ${pv.deleteCount.toLocaleString("en-US")} مفتاحاً لأسئلة «سين جيم» المدمجة ضمن ${pv.bundledCategoriesCount} فئة فقط.\n` +
            `• سيتم حفظ وحماية: ${pv.preservedKeysCount.toLocaleString("en-US")} مفتاحاً لباقي الأطوار (برا السالفة: ${bd.bara_salfa || 0}، تحدي الجمهور: ${bd.family_feud || 0}، المافيا: ${bd.mafia || 0}، أخرى: ${bd.other || 0}).\n` +
            `• النسخة الاحتياطية المحمّلة: ${pv.backupFilename}\n\n` +
            `هل تريد المتابعة والبدء بالحذف على دفعات (1,000 مفتاح/دفعة)؟`
        );
        if (!ok) return;

        const keysRef = pv.keysToDelete;
        const preservedCountSnapshot = pv.preservedKeysCount;
        const backupFilenameSnapshot = pv.backupFilename;

        cl.running = true;
        cl.error = "";
        cl.result = null;
        cl.progress = {
          percent: 2,
          completedItems: 0,
          totalItems: keysRef.length,
          completedBatches: 0,
          totalBatches: Math.max(1, Math.ceil(keysRef.length / 1000)),
          label: "🧹 جاري الاتصال بـ Firebase وبدء التنظيف..."
        };
        this._render();

        try {
          const res = await p.executeSeenJeemOverridesCleanup(keysRef, {
            batchSize: 1000,
            onProgress: (prog) => {
              cl.progress = prog;
              const lbl = this._el && this._el.querySelector("#cap-cleanup-progress-label");
              const pct = this._el && this._el.querySelector("#cap-cleanup-progress-pct");
              const fill = this._el && this._el.querySelector("#cap-cleanup-progress-fill");
              const sub = this._el && this._el.querySelector("#cap-cleanup-progress-sub");
              if (lbl) lbl.textContent = prog.label || "";
              if (pct) pct.textContent = `${Number(prog.percent) || 0}%`;
              if (fill) fill.style.width = `${Math.min(100, Math.max(2, Number(prog.percent) || 0))}%`;
              if (sub) {
                sub.innerHTML = `تم حذف <strong>${(Number(prog.completedItems) || 0).toLocaleString("en-US")}</strong> من أصل <strong>${(Number(prog.totalItems) || 0).toLocaleString("en-US")}</strong> مفتاح (دفعة ${Number(prog.completedBatches) || 0} / ${Number(prog.totalBatches) || 0})`;
              }
            }
          });

          cl.running = false;
          cl.preview = null;
          cl.progress = null;
          cl.result = {
            ...res,
            preservedKeysCount: preservedCountSnapshot,
            backupFilename: backupFilenameSnapshot,
            completedAt: Date.now()
          };
          showToast(
            `✅ اكتمل تنظيف ${res.deletedCount.toLocaleString("en-US")} مفتاحاً لسين جيم وحماية ${preservedCountSnapshot} مفتاحاً للأطوار الأخرى (إصدار #${res.bankVersion})!`,
            "success"
          );
          this._render();
        } catch (err) {
          cl.running = false;
          cl.progress = null;
          cl.error = (err && err.message) || "فشل تنظيف مفاتيح سين جيم من Firebase.";
          showToast("❌ فشل التنظيف — راجع رسالة الخطأ.", "error");
          this._render();
        }
      });
    }

    _buildListHtml(officialList, pendingList, publishedList, rejectedList) {
      const studio = window.AlMaidanAICategoryStudio;
      const modes = studio ? studio.GAME_MODES : [];
      const activeRaw =
        this._tab === "official"
          ? officialList
          : this._tab === "pending"
            ? pendingList
            : this._pubSubFilter === "rejected"
              ? rejectedList
              : publishedList;

      const qNorm = String(this._search || "").trim().toLowerCase();
      const offPubCount = officialList.filter((i) => i.isActive !== false && !i.archived).length;
      const offArchCount = officialList.filter((i) => i.archived === true).length;
      const offDraftCount = officialList.filter((i) => i.isActive === false && !i.archived).length;
      const offNonPubCount = offArchCount + offDraftCount;

      const filtered = activeRaw.filter((item) => {
        if (this._tab === "official" && this._officialStatusFilter !== "all") {
          const itemArchived = item.archived === true;
          const itemPub = item.isActive !== false && !itemArchived;
          const itemDraft = item.isActive === false && !itemArchived;
          if (this._officialStatusFilter === "published" && !itemPub) return false;
          if (this._officialStatusFilter === "archived" && !itemArchived) return false;
          if (this._officialStatusFilter === "draft" && !itemDraft) return false;
        }
        if (this._gameFilter !== "all" && item.gameMode !== this._gameFilter) return false;
        if (this._groupFilter !== "all" && (item.groupId || "general-misc") !== this._groupFilter) return false;
        if (qNorm) {
          const hay = [
            item.categoryName,
            item.id,
            item.groupId,
            getGroupMeta(item.groupId).label,
            item.submittedByName,
            item.submittedBy && item.submittedBy.name,
            item.submittedBy && item.submittedBy.email
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      });

      const subToggleHtml =
        this._tab === "official"
          ? `<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
               <div style="display:flex;gap:6px;flex-wrap:wrap;">
                 <button type="button" class="btn ${this._officialStatusFilter === "all" ? "btn-primary" : "btn-secondary"} btn-xs" data-cap-off-status="all">الكل (${officialList.length})</button>
                 <button type="button" class="btn ${this._officialStatusFilter === "published" ? "btn-primary" : "btn-secondary"} btn-xs" data-cap-off-status="published">🟢 ظاهرة (${offPubCount})</button>
                 <button type="button" class="btn ${this._officialStatusFilter === "archived" ? "btn-primary" : "btn-secondary"} btn-xs" data-cap-off-status="archived">📦 مؤرشفة (${offArchCount})</button>
                 <button type="button" class="btn ${this._officialStatusFilter === "draft" ? "btn-primary" : "btn-secondary"} btn-xs" data-cap-off-status="draft">🔒 مسودات (${offDraftCount})</button>
               </div>
               ${
                 offNonPubCount > 0
                   ? `<button type="button" id="btn-cap-restore-all-official" class="btn btn-steal-win btn-xs">♻️ إظهار ونشر جميع الفئات (${offNonPubCount})</button>`
                   : ""
               }
             </div>`
          : this._tab === "published"
            ? `<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
                 <button type="button" class="btn ${this._pubSubFilter === "published" ? "btn-primary" : "btn-secondary"} btn-xs" data-cap-pub-sub="published">✅ المنشورة حالياً (${publishedList.length})</button>
                 <button type="button" class="btn ${this._pubSubFilter === "rejected" ? "btn-primary" : "btn-secondary"} btn-xs" data-cap-pub-sub="rejected">❌ المرفوضة / المؤرشفة (${rejectedList.length})</button>
               </div>`
            : "";

      const cardsHtml =
        filtered.length === 0
          ? `<div class="platform-empty-box" style="padding:36px;">لا توجد فئات مطابقة لخيارات البحث والفلترة الحالية.</div>`
          : `<div class="cap-cards-grid">
              ${filtered
                .slice(0, this._listLimit || 40)
                .map((item) => {
                  const gm = getGameMeta(item.gameMode);
                  const grp = getGroupMeta(item.groupId || "general-misc");
                  const cover = item.coverPhoto || DEFAULT_COVER;
                  const count =
                    typeof item.questionCount === "number"
                      ? item.questionCount
                      : Array.isArray(item.questions)
                        ? item.questions.length
                        : 0;
                  const isOfficial = this._tab === "official";
                  const isPub = this._tab === "published" && this._pubSubFilter === "published";
                  const isRej = this._tab === "published" && this._pubSubFilter === "rejected";
                  const isActive = item.isActive !== false;
                  const submitterName =
                    item.submittedByName || (item.submittedBy && item.submittedBy.name) || "";

                  return `
                    <article class="cap-cat-card${!isActive ? " is-hidden-cat" : ""}">
                      <div class="cap-cat-thumb">
                        <img src="${escapeHtml(cover)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${DEFAULT_COVER}'" />
                        <div class="cap-cat-thumb-overlay"></div>
                        <span class="cap-cat-thumb-game">${escapeHtml(gm.icon)} ${escapeHtml(gm.shortLabel)}</span>
                        ${
                          isOfficial
                            ? `<span class="cap-cat-thumb-status ${!isActive ? "is-off" : item.hasOverride ? "is-wait" : "is-on"}">${!isActive ? "⏸️ مخفية" : item.hasOverride ? "✨ معدّلة حياً" : "✅ رسمية"}</span>`
                            : isPub
                              ? `<span class="cap-cat-thumb-status ${isActive ? "is-on" : "is-off"}">${isActive ? "✅ نشطة" : "⏸️ مخفية"}</span>`
                              : isRej
                                ? `<span class="cap-cat-thumb-status is-off">❌ مرفوضة</span>`
                                : `<span class="cap-cat-thumb-status is-wait">⏳ معلّقة</span>`
                        }
                        <div class="cap-cat-thumb-title">${escapeHtml(item.icon || gm.icon)} ${escapeHtml(item.categoryName || item.id)}</div>
                      </div>
                      <div class="cap-cat-body">
                        <div class="cap-cat-meta-row">
                          <span>📂 ${escapeHtml(grp.label)}</span>
                          <span>•</span>
                          <strong>${count} ${escapeHtml(gm.unitLabel)}</strong>
                          <span>•</span>
                          <code>${escapeHtml(item.id)}</code>
                        </div>
                        ${
                          submitterName
                            ? `<div class="platform-muted-note" style="font-size:0.78rem;">👤 ${escapeHtml(submitterName)} • ${escapeHtml(formatDateAr(item.approvedAt || item.createdAt))}</div>`
                            : ""
                        }
                        ${item.rejectReason ? `<div class="platform-muted-note" style="color:#fda4af;font-size:0.78rem;">سبب الرفض: ${escapeHtml(item.rejectReason)}</div>` : ""}
                        <div class="cap-cat-actions">
                          <button type="button" class="btn btn-primary btn-xs" data-cap-open-editor="${escapeHtml(item.id)}" data-cap-kind="${isOfficial ? "official" : isPub ? "published" : "submission"}">
                            ${isOfficial ? "✏️ إدارة الأسئلة والبطاقة" : isPub ? "✏️ إدارة وتعديل" : "👁️ مراجعة وتعديل"}
                          </button>
                          ${
                            isOfficial
                              ? `<button type="button" class="btn ${isActive && !item.archived ? "btn-secondary" : "btn-steal-win"} btn-xs" data-cap-toggle-official="${escapeHtml(item.id)}" data-cap-next="${isActive && !item.archived ? "0" : "1"}">
                                   ${isActive && !item.archived ? "📦 إخفاء/أرشفة" : "♻️ إظهار ونشر"}
                                 </button>`
                              : isPub
                                ? `<button type="button" class="btn btn-secondary btn-xs" data-cap-toggle-active="${escapeHtml(item.id)}" data-cap-mode="${escapeHtml(item.gameMode)}" data-cap-next="${isActive ? "0" : "1"}">
                                     ${isActive ? "⏸️ إخفاء" : "▶️ تفعيل"}
                                   </button>
                                   <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-pub="${escapeHtml(item.id)}" data-cap-mode="${escapeHtml(item.gameMode)}">🗑️</button>`
                                : isRej
                                  ? `<button type="button" class="btn btn-gold-outline btn-xs" data-cap-restore="${escapeHtml(item.id)}">↩️ استعادة</button>
                                     <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-sub="${escapeHtml(item.id)}">🗑️ حذف</button>`
                                  : ""
                          }
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join("")}
            </div>
            ${filtered.length > (this._listLimit || 40) ? `<div style="margin-top:14px;text-align:center;"><button type="button" id="btn-cap-load-more" class="btn btn-secondary">عرض المزيد</button></div>` : ""}`;

      return `
        ${subToggleHtml}
        <div class="cap-filters-row" style="margin-bottom:16px;">
          <input type="search" id="cap-search-input" class="text-input" placeholder="🔍 ابحث باسم الفئة، معرّفها، اللاعب، أو المجموعة..." value="${escapeHtml(this._search)}" />
          <select id="cap-game-filter" class="text-input" style="max-width:200px;">
            <option value="all"${this._gameFilter === "all" ? " selected" : ""}>🎮 كل الألعاب</option>
            ${modes.map((m) => `<option value="${escapeHtml(m.id)}"${this._gameFilter === m.id ? " selected" : ""}>${escapeHtml(m.icon)} ${escapeHtml(m.shortLabel)}</option>`).join("")}
          </select>
          <select id="cap-group-filter" class="text-input" style="max-width:230px;">
            <option value="all"${this._groupFilter === "all" ? " selected" : ""}>📂 كل المجموعات الرئيسية</option>
            ${PLATFORM_GROUPS.map((g) => `<option value="${escapeHtml(g.id)}"${this._groupFilter === g.id ? " selected" : ""}>${escapeHtml(g.label)}</option>`).join("")}
          </select>
        </div>
        ${cardsHtml}
      `;
    }

    _buildAdminAiImportHtml() {
      const studio = window.AlMaidanAICategoryStudio;
      if (!studio) return `<div class="bank-feedback-box is-error">وحدة الذكاء الاصطناعي غير متاحة.</div>`;
      const st = this._aiDraft;
      const gm = studio.getGameModeMeta(st.gameMode);
      const existingCats = studio.getExistingCategoriesForGame(st.gameMode);
      if (st.actionType === "expand" && !st.targetCategoryId && existingCats.length > 0) {
        st.targetCategoryId = existingCats[0].id;
      }
      const selectedTarget = existingCats.find((c) => c.id === st.targetCategoryId) || null;
      const prompt = studio.buildPrompt({
        gameMode: st.gameMode,
        actionType: st.actionType,
        categoryName: st.categoryName,
        targetCategoryId: st.targetCategoryId,
        targetCategoryName: selectedTarget ? selectedTarget.name : "",
        count: st.count
      });
      const val = st.validation;
      const valHtml = val
        ? !val.ok
          ? `<div class="cpb-ai-val-box is-error"><strong>❌ أخطاء في الـ JSON (${val.errors.length}):</strong><ul class="cpb-ai-err-list">${val.errors.slice(0, 10).map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul></div>`
          : `<div class="cpb-ai-val-box is-success"><strong>✅ جاهز للنشر الفوري! تم التحقق من ${val.data.questions.length} ${escapeHtml(gm.unitLabel)} بدون أخطاء («${escapeHtml(val.data.categoryName)}»).</strong></div>`
        : "";

      return `
        <div class="cap-panel" style="margin-bottom:16px;">
          <h3 class="cap-panel-title">🤖 إضافة فئة جديدة أو حقن أسئلة بالذكاء الاصطناعي (بصلاحية الأدمن مباشرة)</h3>
          <p class="platform-muted-note" style="margin:-6px 0 14px;">اختر الإعدادات وانسخ البرومبت، ثم الصق الـ JSON لنشر فئة جديدة فوراً في المجموعة المختارة أو حقن الأسئلة داخل أي فئة رسمية قائمة.</p>

          <div class="cpb-ai-grid">
            <div class="platform-field">
              <label class="input-label">🎮 اللعبة المستهدفة:</label>
              <select id="cap-ai-game" class="text-input">
                ${studio.GAME_MODES.map((m) => `<option value="${escapeHtml(m.id)}"${st.gameMode === m.id ? " selected" : ""}>${escapeHtml(m.icon)} ${escapeHtml(m.label)}</option>`).join("")}
              </select>
            </div>
            <div class="platform-field">
              <label class="input-label">📌 نوع العملية:</label>
              <select id="cap-ai-action" class="text-input">
                <option value="new"${st.actionType === "new" ? " selected" : ""}>✨ إنشاء فئة جديدة ونشرها للجميع فوراً</option>
                <option value="expand"${st.actionType === "expand" ? " selected" : ""}>💉 حقن أسئلة داخل فئة موجودة أصلاً</option>
              </select>
            </div>
            ${
              st.actionType === "expand"
                ? `<div class="platform-field">
                     <label class="input-label">📂 الفئة المستهدفة للحقن (${existingCats.length}):</label>
                     <select id="cap-ai-target" class="text-input">
                       ${existingCats.map((c) => `<option value="${escapeHtml(c.id)}"${st.targetCategoryId === c.id ? " selected" : ""}>${escapeHtml(c.icon || "📁")} ${escapeHtml(c.name)}</option>`).join("")}
                     </select>
                   </div>`
                : `<div class="platform-field">
                     <label class="input-label">🏷️ اسم الفئة الجديدة:</label>
                     <input type="text" id="cap-ai-catname" class="text-input" maxlength="80" placeholder="مثال: أساطير الكرة العربية..." value="${escapeHtml(st.categoryName)}" />
                   </div>
                   <div class="platform-field">
                     <label class="input-label">📂 المجموعة الرئيسية (Parent Group):</label>
                     <select id="cap-ai-group" class="text-input">
                       ${PLATFORM_GROUPS.map((g) => `<option value="${escapeHtml(g.id)}"${st.groupId === g.id ? " selected" : ""}>${escapeHtml(g.label)}</option>`).join("")}
                     </select>
                   </div>`
            }
            <div class="platform-field">
              <label class="input-label">🔢 العدد المطلوب:</label>
              <select id="cap-ai-count" class="text-input">
                ${[10, 15, 20, 30].map((n) => `<option value="${n}"${Number(st.count) === n ? " selected" : ""}>${n} ${escapeHtml(gm.unitLabel)}</option>`).join("")}
              </select>
            </div>
          </div>

          ${
            st.actionType === "new"
              ? `<div style="margin:12px 0;">
                   <label class="input-label">🖼️ صورة الغلاف للفئة الجديدة:</label>
                   <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px;">
                     <img id="cap-ai-cover-prev" src="${escapeHtml(st.coverPhoto || DEFAULT_COVER)}" alt="" style="width:120px;height:80px;object-fit:cover;border-radius:10px;border:1px solid rgba(56,189,248,0.4);" />
                     <label for="cap-ai-cover-file" class="btn btn-secondary btn-xs cpb-file-label">📤 رفع غلاف (600×400 WebP)</label>
                     <input type="file" id="cap-ai-cover-file" accept="image/*" hidden />
                     <select id="cap-ai-cover-gal" class="text-input" style="max-width:240px;">
                       ${BUILTIN_COVER_GALLERY.map((g) => `<option value="${escapeHtml(g.url)}"${st.coverPhoto === g.url ? " selected" : ""}>${escapeHtml(g.label)}</option>`).join("")}
                     </select>
                   </div>
                 </div>`
              : ""
          }

          <div class="cpb-ai-prompt-wrap" style="margin-bottom:14px;">
            <div class="cpb-ai-prompt-bar">
              <span>📋 البرومبت الجاهز للنسخ</span>
              <button type="button" id="cap-ai-copy" class="btn btn-primary btn-xs">📋 نسخ البرومبت</button>
            </div>
            <textarea id="cap-ai-prompt" class="text-input cpb-ai-prompt-ta" rows="6" readonly>${escapeHtml(prompt)}</textarea>
          </div>

          <div class="cpb-ai-import-bar">
            <label for="cap-ai-json-file" class="btn btn-secondary btn-xs cpb-file-label">📂 رفع ملف .json</label>
            <input type="file" id="cap-ai-json-file" accept=".json,application/json,text/plain" hidden />
            <button type="button" id="cap-ai-validate" class="btn btn-amber btn-xs">🔍 فحص ومعاينة الـ JSON</button>
          </div>
          <textarea id="cap-ai-json-in" class="text-input cpb-ai-json-ta" rows="8" dir="ltr" placeholder="الصق رد الذكاء الاصطناعي هنا...">${escapeHtml(st.rawJson)}</textarea>
          ${valHtml}

          <div style="margin-top:14px;display:flex;justify-content:flex-end;">
            <button type="button" id="cap-ai-publish-now" class="btn btn-primary btn-md" ${st.publishing ? "disabled" : ""}>
              ${st.publishing ? "⏳ جاري النشر..." : st.actionType === "expand" ? "💉 حقن الأسئلة ونشرها فوراً للجميع" : "🚀 نشر الفئة الجديدة فوراً للجميع"}
            </button>
          </div>
        </div>
      `;
    }

    _buildEditorHtml() {
      const ed = this._editing;
      const d = ed.data;
      const isOfficial = ed.kind === "official";
      const isPub = ed.kind === "published";
      const studio = window.AlMaidanAICategoryStudio;
      const modes = studio ? studio.GAME_MODES : [];
      const gm = getGameMeta(d.gameMode);
      const grp = getGroupMeta(d.groupId);
      const existingCats = studio ? studio.getExistingCategoriesForGame(d.gameMode) : [];
      const val = this._validateEditorQuestions(d);
      const qs = Array.isArray(d.questions) ? d.questions : [];
      const qSearchNorm = String(ed.qSearch || "").trim().toLowerCase();

      const indexedQs = qs
        .map((q, idx) => ({ q, idx }))
        .filter(({ q }) => {
          if (!qSearchNorm) return true;
          const hay = [
            q.question,
            q.answer,
            q.hint,
            q.word,
            ...(Array.isArray(q.answers) ? q.answers.map((a) => a.text) : [])
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return hay.includes(qSearchNorm);
        });

      const questionsHtml =
        indexedQs.length === 0
          ? `<div class="platform-empty-box">لا توجد أسئلة مطابقة. اضغط «➕ إضافة سؤال يدوياً» أو «🤖 استيراد JSON».</div>`
          : indexedQs
              .slice(0, 80)
              .map(({ q, idx }) => {
                if (d.gameMode === "bara_salfa") {
                  return `
                    <div class="cap-q-card">
                      <div class="cap-q-head">
                        <strong>كلمة #${idx + 1} ${q._isBase === false ? `<span class="cpb-ai-pill">جديدة</span>` : ""}</strong>
                        <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-q="${idx}">🗑️ حذف</button>
                      </div>
                      <input type="text" class="text-input" data-cap-q-field="word" data-q-idx="${idx}" value="${escapeHtml(q.word || "")}" />
                    </div>
                  `;
                }
                if (d.gameMode === "feud") {
                  const ans = Array.isArray(q.answers) ? q.answers : [];
                  const sum = ans.reduce((s, a) => s + (Number(a.points) || 0), 0);
                  return `
                    <div class="cap-q-card${sum !== 100 ? " has-val-warn" : ""}">
                      <div class="cap-q-head">
                        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                          <strong>سؤال #${idx + 1}</strong>
                          <span class="admin-pill-badge${sum === 100 ? " is-live" : " is-pending-red"}">مجموع النقاط: ${sum}/100</span>
                          ${q._isBase === false ? `<span class="cpb-ai-pill">مُضاف</span>` : ""}
                        </div>
                        <div style="display:flex;gap:6px;">
                          <button type="button" class="btn btn-secondary btn-xs" data-cap-feud-add-ans="${idx}">➕ إجابة</button>
                          <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-q="${idx}">🗑️ حذف</button>
                        </div>
                      </div>
                      <label class="input-label">نص السؤال:</label>
                      <input type="text" class="text-input" data-cap-q-field="question" data-q-idx="${idx}" value="${escapeHtml(q.question || "")}" style="margin-bottom:8px;" />
                      <div class="cap-feud-ans-grid">
                        ${ans
                          .map(
                            (a, aIdx) => `
                          <div class="cap-feud-ans-row">
                            <input type="text" class="text-input" placeholder="نص الإجابة" data-cap-feud-text="${idx}:${aIdx}" value="${escapeHtml(a.text || "")}" />
                            <input type="number" class="text-input" style="max-width:74px;" min="1" max="100" data-cap-feud-pts="${idx}:${aIdx}" value="${Number(a.points) || 0}" />
                            <input type="text" class="text-input" placeholder="مرادفات (مفصولة بفاصلة)" data-cap-feud-aliases="${idx}:${aIdx}" value="${escapeHtml((Array.isArray(a.aliases) ? a.aliases : []).join("، "))}" />
                            <button type="button" class="btn btn-danger-outline btn-xs" data-cap-feud-del-ans="${idx}:${aIdx}" title="حذف الإجابة">✕</button>
                          </div>
                        `
                          )
                          .join("")}
                      </div>
                    </div>
                  `;
                }
                const qVt = String(q.visualType || "normal").trim().toLowerCase() || "normal";
                const qVType = String(q.videoType || "").trim().toLowerCase() === "youtube" ? "youtube" : "mp4";
                const qVMode = String(q.videoMode || "").trim().toLowerCase() === "complete-scene" ? "complete-scene" : "scene-question";
                const isVideoQ = qVt === "video";
                const isMultiImgQ = qVt === "multi-image" || qVt === "spot-diff";
                const extractedYtId = isVideoQ && qVType === "youtube" ? extractYouTubeIdSafe(q.videoId || q.videoUrl || "") : "";

                return `
                  <div class="cap-q-card${isVideoQ ? " is-video-q-card" : ""}">
                    <div class="cap-q-head">
                      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                        <strong>سؤال #${idx + 1}</strong>
                        ${q._isBase === false ? `<span class="cpb-ai-pill">مُضاف حياً</span>` : ""}
                        ${isVideoQ ? `<span class="admin-pill-badge is-live">${qVMode === "complete-scene" ? "🎬 أكمل المشهد" : "🎥 سؤال على المشهد"}</span>` : ""}
                        ${q.mediaId ? `<span class="admin-pill-badge" title="مرتبط بمكتبة الوسائط">📁 ${escapeHtml(q.mediaId)}</span>` : ""}
                      </div>
                      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                        <select class="text-input" style="width:auto;padding:4px 10px;" data-cap-q-field="visualType" data-cap-q-rerender="1" data-q-idx="${idx}" title="نوع السؤال البصري">
                          ${QUESTION_VISUAL_TYPES.map(
                            (opt) => `<option value="${escapeHtml(opt.id)}"${qVt === opt.id ? " selected" : ""}>${escapeHtml(opt.label)}</option>`
                          ).join("")}
                        </select>
                        ${
                          d.gameMode === "jeopardy"
                            ? `<select class="text-input" style="width:auto;padding:4px 10px;" data-cap-q-field="points" data-q-idx="${idx}">
                                 <option value="200"${Number(q.points) === 200 ? " selected" : ""}>200 نقطة</option>
                                 <option value="400"${Number(q.points) === 400 ? " selected" : ""}>400 نقطة</option>
                                 <option value="600"${Number(q.points) === 600 ? " selected" : ""}>600 نقطة</option>
                               </select>`
                            : ""
                        }
                        <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-q="${idx}">🗑️ حذف</button>
                      </div>
                    </div>
                    <div class="cap-q-fields">
                      <div>
                        <label class="input-label">السؤال:</label>
                        <input type="text" class="text-input" data-cap-q-field="question" data-q-idx="${idx}" value="${escapeHtml(q.question || "")}" />
                      </div>
                      <div>
                        <label class="input-label">الإجابة:</label>
                        <input type="text" class="text-input" data-cap-q-field="answer" data-q-idx="${idx}" value="${escapeHtml(q.answer || "")}" />
                      </div>
                      <div class="cap-two-col">
                        <div>
                          <label class="input-label">تلميح (اختياري):</label>
                          <input type="text" class="text-input" data-cap-q-field="hint" data-q-idx="${idx}" value="${escapeHtml(q.hint || "")}" />
                        </div>
                        <div>
                          <label class="input-label">توضيح الإجابة (اختياري):</label>
                          <input type="text" class="text-input" data-cap-q-field="explanation" data-q-idx="${idx}" value="${escapeHtml(q.explanation || "")}" />
                        </div>
                      </div>

                      ${
                        isVideoQ
                          ? `<div class="cap-q-video-box">
                               <div class="cap-q-video-box-head">
                                 <strong>🎬 إعدادات مشهد الفيديو (<code>visualType: "video"</code>)</strong>
                                 <button type="button" class="btn btn-amber btn-xs" data-cap-q-trim-preview="${idx}">✂️ معاينة القصّ</button>
                               </div>
                               <div class="cap-two-col">
                                 <div>
                                   <label class="input-label">نمط المشهد (videoMode):</label>
                                   <select class="text-input" data-cap-q-field="videoMode" data-cap-q-rerender="1" data-q-idx="${idx}">
                                     <option value="complete-scene"${qVMode === "complete-scene" ? " selected" : ""}>🎬 أكمل المشهد (complete-scene)</option>
                                     <option value="scene-question"${qVMode === "scene-question" ? " selected" : ""}>🎥 سؤال على المشهد (scene-question)</option>
                                   </select>
                                 </div>
                                 <div>
                                   <label class="input-label">مصدر الفيديو (videoType):</label>
                                   <select class="text-input" data-cap-q-field="videoType" data-cap-q-rerender="1" data-q-idx="${idx}">
                                     <option value="mp4"${qVType === "mp4" ? " selected" : ""}>📁 مكتبة اللعبة / رابط MP4</option>
                                     <option value="youtube"${qVType === "youtube" ? " selected" : ""}>▶️ رابط يوتيوب (YouTube)</option>
                                   </select>
                                 </div>
                               </div>

                               ${
                                 qVType === "mp4"
                                   ? `<div class="cap-q-media-row">
                                        <label class="input-label">رابط الفيديو المباشر أو من مكتبة اللعبة (videoUrl):</label>
                                        <div class="cap-q-media-input-group">
                                          <input type="text" class="text-input" dir="ltr" placeholder="https://... أو /assets/media/..." data-cap-q-field="videoUrl" data-q-idx="${idx}" value="${escapeHtml(q.videoUrl || "")}" />
                                          <button type="button" class="btn btn-secondary btn-xs" data-cap-q-pick-media="${idx}" data-media-target="videoUrl" data-media-kind="video">📂 اختر من مكتبة اللعبة</button>
                                          <button type="button" class="btn btn-primary btn-xs" data-cap-q-upload-media="${idx}" data-media-target="videoUrl" data-media-kind="video">⬆️ رفع جديد للمكتبة وربطه مباشرة</button>
                                        </div>
                                      </div>`
                                   : `<div class="cap-q-media-row">
                                        <label class="input-label">رابط يوتيوب أو معرّف الفيديو (videoId — يستخرج المعرّف تلقائياً من أي صيغة رابط):</label>
                                        <div class="cap-q-media-input-group">
                                          <input type="text" class="text-input" dir="ltr" placeholder="الصق أي رابط يوتيوب (watch?v= / youtu.be / shorts) أو المعرّف..." data-cap-q-field="videoId" data-cap-yt-extract="${idx}" data-q-idx="${idx}" value="${escapeHtml(q.videoId || "")}" />
                                          <span class="admin-pill-badge${extractedYtId ? " is-live" : ""}" id="cap-yt-id-badge-${idx}">${extractedYtId ? `✅ ID: ${escapeHtml(extractedYtId)}` : "بانتظار رابط يوتيوب"}</span>
                                        </div>
                                      </div>`
                               }

                               <div class="cap-q-timing-grid">
                                 <div>
                                   <label class="input-label">⏱️ بداية المقطع بالثواني (startTime):</label>
                                   <input type="number" class="text-input" min="0" step="0.5" placeholder="مثال: 42" data-cap-q-field="startTime" data-q-idx="${idx}" value="${q.startTime !== undefined && q.startTime !== null ? escapeHtml(q.startTime) : 0}" />
                                 </div>
                                 <div>
                                   <label class="input-label">⏹️ توقّف قبل الإجابة (endTime):</label>
                                   <input type="number" class="text-input" min="1" step="0.5" placeholder="مثال: 56" data-cap-q-field="endTime" data-q-idx="${idx}" value="${q.endTime !== undefined && q.endTime !== null ? escapeHtml(q.endTime) : ""}" />
                                 </div>
                                 <div>
                                   <label class="input-label">🎬 نهاية تكملة المشهد عند الكشف (revealEndTime - اختياري):</label>
                                   <input type="number" class="text-input" min="1" step="0.5" placeholder="مثال: 63" data-cap-q-field="revealEndTime" data-q-idx="${idx}" value="${q.revealEndTime !== undefined && q.revealEndTime !== null ? escapeHtml(q.revealEndTime) : ""}" />
                                 </div>
                               </div>
                             </div>`
                          : isMultiImgQ
                            ? `<div class="cap-q-media-box">
                                 <label class="input-label">🖼️ الصور المتعددة (رابط في كل سطر أو مفصولة بـ |):</label>
                                 <textarea class="text-input" dir="ltr" rows="2" placeholder="رابط الصورة 1&#10;رابط الصورة 2" data-cap-q-field="images" data-q-idx="${idx}">${escapeHtml(Array.isArray(q.images) ? q.images.join("\n") : "")}</textarea>
                                 <div class="cap-q-media-btn-row">
                                   <button type="button" class="btn btn-secondary btn-xs" data-cap-q-pick-media="${idx}" data-media-target="images" data-media-kind="image">📂 اختر صورة من مكتبة اللعبة</button>
                                   <button type="button" class="btn btn-primary btn-xs" data-cap-q-upload-media="${idx}" data-media-target="images" data-media-kind="image">⬆️ رفع جديد للمكتبة وإضافته</button>
                                 </div>
                               </div>`
                            : `<div class="cap-q-media-box">
                                 <div class="cap-q-media-row">
                                   <label class="input-label">🖼️ صورة السؤال (questionImage — اختياري):</label>
                                   <div class="cap-q-media-input-group">
                                     <input type="text" class="text-input" dir="ltr" placeholder="رابط أو مسار صورة السؤال..." data-cap-q-field="questionImage" data-q-idx="${idx}" value="${escapeHtml(q.questionImage || "")}" />
                                     <button type="button" class="btn btn-secondary btn-xs" data-cap-q-pick-media="${idx}" data-media-target="questionImage" data-media-kind="image">📂 اختر من مكتبة اللعبة</button>
                                     <button type="button" class="btn btn-primary btn-xs" data-cap-q-upload-media="${idx}" data-media-target="questionImage" data-media-kind="image">⬆️ رفع جديد للمكتبة وربطه مباشرة</button>
                                   </div>
                                   ${q.questionImage ? `<img class="cap-q-mini-thumb" src="${escapeHtml(q.questionImage)}" alt="" loading="lazy" />` : ""}
                                 </div>
                                 <div class="cap-q-media-row" style="margin-top:8px;">
                                   <label class="input-label">✅ صورة الإجابة (answerImage — اختياري):</label>
                                   <div class="cap-q-media-input-group">
                                     <input type="text" class="text-input" dir="ltr" placeholder="رابط أو مسار صورة الإجابة..." data-cap-q-field="answerImage" data-q-idx="${idx}" value="${escapeHtml(q.answerImage || "")}" />
                                     <button type="button" class="btn btn-secondary btn-xs" data-cap-q-pick-media="${idx}" data-media-target="answerImage" data-media-kind="image">📂 اختر من مكتبة اللعبة</button>
                                     <button type="button" class="btn btn-primary btn-xs" data-cap-q-upload-media="${idx}" data-media-target="answerImage" data-media-kind="image">⬆️ رفع جديد للمكتبة وربطه مباشرة</button>
                                   </div>
                                 </div>
                               </div>`
                      }
                    </div>
                  </div>
                `;
              })
              .join("");

      return `
        <div class="cap-editor-topbar">
          <button type="button" id="cap-ed-back-list" class="btn btn-secondary btn-sm">← العودة لقائمة الفئات</button>
          <div class="cap-editor-badges">
            <span class="admin-pill-badge">${isOfficial ? "📚 فئة رسمية (تعديل حي عبر Firebase Overrides)" : isPub ? "✅ فئة مجتمعية منشورة" : d.status === "rejected" ? "❌ طلب مرفوض" : "📥 طلب بانتظار المراجعة"}</span>
            <span class="platform-muted-note">المعرّف: <code>${escapeHtml(d.id)}</code></span>
          </div>
        </div>

        <div class="cap-editor-layout">
          <aside class="cap-editor-sidebar">
            <section class="cap-panel">
              <h3 class="cap-panel-title">👁️ معاينة حيّة للبطاقة (Live Card Preview)</h3>
              <div class="cap-live-preview-card">
                <img id="cap-preview-img" src="${escapeHtml(d.coverPhoto || DEFAULT_COVER)}" alt="" onerror="this.onerror=null;this.src='${DEFAULT_COVER}'" />
                <div class="cap-live-preview-overlay"></div>
                <span id="cap-preview-state" class="cap-prev-status ${d.isActive ? "is-on" : "is-off"}">${d.isActive ? "✅ مفعّلة للجميع" : "⏸️ مخفية مؤقتاً"}</span>
                <span id="cap-preview-group" class="cap-prev-group">${escapeHtml(grp.label)}</span>
                <div class="cap-live-preview-bottom">
                  <span id="cap-preview-icon" class="cap-prev-icon">${escapeHtml(d.icon || gm.icon)}</span>
                  <strong id="cap-preview-title" class="cap-prev-title">${escapeHtml(d.categoryName || "اسم الفئة")}</strong>
                  <span id="cap-preview-count" class="cap-prev-count">${qs.length} ${escapeHtml(gm.unitLabel)}</span>
                </div>
              </div>
            </section>

            <section class="cap-panel">
              <h3 class="cap-panel-title">🗂️ إعدادات البطاقة والمجموعة الرئيسية</h3>
              <div class="cap-form-stack">
                <div class="platform-field">
                  <label class="input-label">🏷️ اسم الفئة:</label>
                  <input type="text" id="cap-ed-name" class="text-input" maxlength="90" value="${escapeHtml(d.categoryName || "")}" />
                </div>
                <div class="cap-two-col">
                  <div class="platform-field">
                    <label class="input-label">🎨 الأيقونة:</label>
                    <input type="text" id="cap-ed-icon" class="text-input" maxlength="8" value="${escapeHtml(d.icon || gm.icon)}" />
                  </div>
                  <div class="platform-field">
                    <label class="input-label">🎮 اللعبة:</label>
                    <select id="cap-ed-gamemode" class="text-input" ${isOfficial ? "disabled" : ""}>
                      ${modes.map((m) => `<option value="${escapeHtml(m.id)}"${d.gameMode === m.id ? " selected" : ""}>${escapeHtml(m.icon)} ${escapeHtml(m.shortLabel)}</option>`).join("")}
                    </select>
                  </div>
                </div>
                <div class="platform-field">
                  <label class="input-label">📝 الوصف:</label>
                  <textarea id="cap-ed-desc" class="text-input" rows="2" maxlength="240">${escapeHtml(d.description || "")}</textarea>
                </div>
                <div class="platform-field">
                  <label class="input-label">📂 المجموعة الرئيسية (نقل الفئة لأي قسم — <code>groupId</code>):</label>
                  <select id="cap-ed-group" class="text-input">
                    ${PLATFORM_GROUPS.map((g) => `<option value="${escapeHtml(g.id)}"${d.groupId === g.id ? " selected" : ""}>${escapeHtml(g.label)}</option>`).join("")}
                  </select>
                </div>
                ${
                  !isOfficial
                    ? `<div class="platform-field">
                         <label class="input-label">📌 نوع النشر:</label>
                         <select id="cap-ed-action" class="text-input">
                           <option value="new"${d.actionType !== "expand" ? " selected" : ""}>✨ نشر كفئة مستقلة جديدة</option>
                           <option value="expand"${d.actionType === "expand" ? " selected" : ""}>➕ دمج الأسئلة داخل فئة موجودة أصلاً</option>
                         </select>
                       </div>
                       ${
                         d.actionType === "expand"
                           ? `<div class="platform-field">
                                <label class="input-label">🎯 الفئة المستهدفة للدمج:</label>
                                <select id="cap-ed-target" class="text-input">
                                  ${existingCats.map((c) => `<option value="${escapeHtml(c.id)}"${d.targetCategoryId === c.id ? " selected" : ""}>${escapeHtml(c.icon || "📁")} ${escapeHtml(c.name)}</option>`).join("")}
                                </select>
                              </div>`
                           : ""
                       }`
                    : ""
                }
                <label class="admin-toggle-row" style="margin-top:4px;">
                  <div>
                    <strong>⚡ إظهار / إخفاء الفئة (<code>isActive</code>)</strong>
                    <span class="platform-muted-note">إيقاف المفتاح يخفي الفئة مؤقتاً عن اللاعبين دون حذفها</span>
                  </div>
                  <input type="checkbox" id="cap-ed-active" class="admin-switch-input" ${d.isActive ? "checked" : ""} />
                </label>
              </div>
            </section>

            <section class="cap-panel">
              <h3 class="cap-panel-title">🖼️ صورة الغلاف (Cover Photo — 600×400 WebP)</h3>
              <div class="cap-cover-tabs">
                <button type="button" class="cap-cover-tab${this._coverTab === "upload" ? " active" : ""}" data-cap-cover-tab="upload">📤 رفع من الجهاز</button>
                <button type="button" class="cap-cover-tab${this._coverTab === "url" ? " active" : ""}" data-cap-cover-tab="url">🔗 رابط مباشر</button>
                <button type="button" class="cap-cover-tab${this._coverTab === "gallery" ? " active" : ""}" data-cap-cover-tab="gallery">🖼️ معرض المنصة</button>
              </div>
              ${
                this._coverTab === "upload"
                  ? `<div class="cap-cover-box">
                       <label for="cap-ed-cover-file" class="btn btn-primary btn-sm cpb-file-label">📤 اختر صورة (ضغط تلقائي 600×400 WebP ≤ 80KB)</label>
                       <input type="file" id="cap-ed-cover-file" accept="image/*" hidden />
                     </div>`
                  : this._coverTab === "url"
                    ? `<div class="cap-cover-box">
                         <input type="url" id="cap-ed-cover-url" class="text-input" dir="ltr" placeholder="https://..." value="${escapeHtml(d.coverPhoto && !d.coverPhoto.startsWith("data:") ? d.coverPhoto : "")}" />
                         <button type="button" id="cap-ed-cover-apply-url" class="btn btn-secondary btn-xs" style="margin-top:8px;">✓ تطبيق ومعاينة الرابط</button>
                       </div>`
                    : `<div class="cap-cover-gallery">
                         ${BUILTIN_COVER_GALLERY.map(
                           (item) => `
                           <button type="button" class="cap-gal-item${d.coverPhoto === item.url ? " active" : ""}" data-cap-gal-url="${escapeHtml(item.url)}">
                             <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.label)}" loading="lazy" />
                             <span>${escapeHtml(item.label)}</span>
                           </button>
                         `
                         ).join("")}
                       </div>`
              }
            </section>
          </aside>

          <section class="cap-editor-main">
            <div class="cap-panel">
              <div class="cap-q-toolbar">
                <div>
                  <h3 class="cap-panel-title" style="margin:0;">📝 إدارة الأسئلة (${qs.length} ${escapeHtml(gm.unitLabel)})</h3>
                  <div style="margin-top:4px;">
                    ${
                      val.ok
                        ? `<span class="admin-pill-badge is-live">✅ جميع الأسئلة سليمة وجاهزة</span>`
                        : `<span class="admin-pill-badge is-pending-red">⚠️ توجد ${val.issues.length} ملاحظات تحتاج تصحيحاً</span>`
                    }
                  </div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button type="button" id="cap-btn-add-q" class="btn btn-gold-outline btn-xs">➕ إضافة ${escapeHtml(gm.unitLabel)} يدوياً</button>
                  <button type="button" id="cap-btn-toggle-inline-json" class="btn btn-ai-glow btn-xs">🤖 استيراد أسئلة بصيغة JSON</button>
                </div>
              </div>

              ${
                ed.showJsonImport
                  ? `<div class="cpb-ai-step-card" style="margin:0 0 14px;">
                       <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                         <strong>🤖 لصق أسئلة JSON لإضافتها مباشرة داخل هذه الفئة (${escapeHtml(gm.shortLabel)})</strong>
                         <button type="button" id="cap-inline-json-close" class="btn btn-ghost btn-xs">✕ إغلاق</button>
                       </div>
                       <textarea id="cap-inline-json-ta" class="text-input cpb-ai-json-ta" rows="5" dir="ltr" placeholder='الصق رد الذكاء الاصطناعي (JSON) هنا...'>${escapeHtml(ed.inlineJson)}</textarea>
                       ${ed.inlineErr ? `<div class="cpb-ai-val-box is-error" style="margin-top:6px;">${escapeHtml(ed.inlineErr)}</div>` : ""}
                       <div style="margin-top:8px;display:flex;gap:8px;">
                         <button type="button" id="cap-inline-json-apply" class="btn btn-primary btn-xs">✓ تحقق وأضف الأسئلة للقائمة</button>
                       </div>
                     </div>`
                  : ""
              }

              <div style="margin-bottom:12px;">
                <input type="search" id="cap-q-search" class="text-input" placeholder="🔍 ابحث داخل أسئلة هذه الفئة..." value="${escapeHtml(ed.qSearch)}" />
              </div>

              ${
                !val.ok
                  ? `<div class="cpb-ai-val-box is-error" style="margin-bottom:10px;"><ul class="cpb-ai-err-list">${val.issues.slice(0, 6).map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>`
                  : ""
              }

              <div class="cap-questions-list">${questionsHtml}</div>
              ${indexedQs.length > 80 ? `<p class="platform-muted-note" style="margin-top:10px;text-align:center;">يتم عرض أول 80 سؤالاً — استخدم شريط البحث أعلاه لتعديل أي سؤال محدد بسرعة.</p>` : ""}
            </div>

            <div class="cap-sticky-actions">
              <div class="cap-action-group">
                <button type="button" id="cap-btn-save-edits" class="btn btn-primary btn-md">
                  ${isOfficial ? "💾 حفظ ونشر التعديلات فوراً" : "💾 حفظ التعديلات"}
                </button>
                ${
                  isOfficial && d.hasOverride
                    ? `<button type="button" id="cap-btn-reset-official" class="btn btn-secondary btn-md">↩️ استعادة بطاقة الفئة الأصلية</button>`
                    : ""
                }
                ${
                  !isOfficial && !isPub
                    ? `<button type="button" id="cap-btn-approve-pub" class="btn btn-ai-glow btn-md">✅ اعتماد ونشر للجميع</button>`
                    : ""
                }
                ${
                  isPub
                    ? `<button type="button" id="cap-btn-toggle-pub" class="btn btn-amber btn-md">${d.isActive ? "⏸️ إخفاء مؤقت" : "▶️ تفعيل"}</button>
                       <button type="button" id="cap-btn-delete-pub" class="btn btn-danger-outline btn-md">🗑️ حذف نهائي</button>`
                    : ""
                }
              </div>
              ${
                !isOfficial && !isPub
                  ? `<div class="cap-reject-inline">
                       <input type="text" id="cap-ed-reject-reason" class="text-input" maxlength="200" placeholder="سبب الرفض (اختياري)..." value="${escapeHtml(this._rejectReason)}" />
                       <button type="button" id="cap-btn-reject-sub" class="btn btn-danger-outline btn-sm">❌ رفض</button>
                     </div>`
                  : ""
              }
            </div>
          </section>
        </div>
      `;
    }

    _bindGlobalEvents() {
      this._el.querySelector("#cap-btn-back-dash")?.addEventListener("click", () => {
        this.close({ reopenDash: this._returnToAdminDash });
      });
      this._el.querySelector("#cap-btn-refresh")?.addEventListener("click", () => this.refreshData());
    }

    _bindTopTabsEvents() {
      this._el.querySelectorAll("[data-cap-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._tab = btn.dataset.capTab || "official";
          this._feedback = "";
          this._render();
        });
      });
    }

    _bindListEvents(officialList, pendingList, publishedList, rejectedList) {
      const p = window.AlMaidanPlatform;
      this._el.querySelectorAll("[data-cap-pub-sub]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._pubSubFilter = btn.dataset.capPubSub || "published";
          this._render();
        });
      });

      this._el.querySelector("#cap-search-input")?.addEventListener("input", (e) => {
        const value = e.target.value;
        const pos = e.target.selectionStart;
        this._search = value;
        this._listLimit = 40;
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => {
          this._render();
          const inp = this._el.querySelector("#cap-search-input");
          if (inp) {
            inp.focus();
            if (pos !== null) inp.setSelectionRange(pos, pos);
          }
        }, 200);
      });

      this._el.querySelector("#btn-cap-load-more")?.addEventListener("click", () => {
        this._listLimit = (this._listLimit || 40) + 40;
        this._render();
      });

      this._el.querySelector("#cap-game-filter")?.addEventListener("change", (e) => {
        this._gameFilter = e.target.value;
        this._render();
      });

      this._el.querySelector("#cap-group-filter")?.addEventListener("change", (e) => {
        this._groupFilter = e.target.value;
        this._render();
      });

      this._el.querySelectorAll("[data-cap-open-editor]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.capOpenEditor;
          const kind = btn.dataset.capKind;
          const pool =
            kind === "official"
              ? officialList
              : kind === "published"
                ? publishedList
                : [...pendingList, ...rejectedList];
          const found = pool.find((x) => x.id === id);
          if (found) this._openEditor(kind, found);
        });
      });

      this._el.querySelectorAll("[data-cap-off-status]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._officialStatusFilter = btn.dataset.capOffStatus || "all";
          this._render();
        });
      });

      this._el.querySelector("#btn-cap-restore-all-official")?.addEventListener("click", async (e) => {
        const nonPub = officialList.filter((i) => i.archived === true || i.isActive === false);
        if (nonPub.length === 0) return;
        const ok = window.confirm(
          `هل تريد إظهار ونشر جميع الفئات المؤرشفة/المخفية (${nonPub.length} فئة) وإعادتها إلى «منشورة» في Firebase والكاش المحلي فوراً بدون المساس بأي سؤال؟`
        );
        if (!ok) return;
        e.currentTarget.disabled = true;
        try {
          const res = await p.restoreAllArchivedCategories({
            gameMode: "all",
            catalog: officialList.map((i) => ({
              id: i.id,
              gameMode: i.gameMode,
              name: i.categoryName,
              description: i.description,
              icon: i.icon,
              group: i.groupId,
              coverPhoto: i.coverPhoto,
              isActive: i.isActive,
              archived: i.archived
            })),
            includeDrafts: true
          });
          this._feedbackKind = "success";
          this._feedback = `✅ تمت استعادة ونشر ${res.restoredCount} فئة فوراً بدون حذف أو تعديل أي سؤال!`;
          showToast(this._feedback, "success");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر استعادة الفئات.";
          this._render();
        }
      });

      this._el.querySelectorAll("[data-cap-toggle-official]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const cid = btn.dataset.capToggleOfficial;
          const nextActive = btn.dataset.capNext === "1";
          const item = officialList.find((x) => x.id === cid);
          if (!item) return;
          if (!nextActive && item.gameMode === "jeopardy") {
            const pubJeop = officialList.filter((x) => x.gameMode === "jeopardy" && x.isActive !== false && !x.archived);
            if (pubJeop.length === 1 && pubJeop[0].id === cid) {
              if (!window.confirm("⚠️ تحذير: هذه آخر فئة ظاهرة في التحدي الثقافي! هل تريد إخفاء جميع الفئات حقاً؟")) return;
              if (String(window.prompt("🔒 تأكيد مضاعف: اكتب «تأكيد» لإخفاء آخر فئة ظاهرة:") || "").trim() !== "تأكيد") return;
            }
          }
          btn.disabled = true;
          try {
            await p.saveAdminCategoryOverride(
              item.id,
              {
                gameMode: item.gameMode || "jeopardy",
                name: item.categoryName,
                description: item.description || "",
                icon: item.icon || "🎯",
                groupId: item.groupId || "general-misc",
                coverPhoto: item.coverPhoto || "",
                status: nextActive ? "published" : "archived",
                isActive: nextActive,
                archived: !nextActive
              },
              { bumpVersion: true }
            );
            showToast(nextActive ? `🟢 تم إظهار ونشر فئة «${item.categoryName}» فوراً!` : `📦 تم إخفاء وأرشفة فئة «${item.categoryName}».`, "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر تحديث حالة الفئة.";
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-toggle-active]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          try {
            await p.togglePublicCommunityCategoryActive(btn.dataset.capMode, btn.dataset.capToggleActive, btn.dataset.capNext === "1");
            showToast(btn.dataset.capNext === "1" ? "▶️ تم تفعيل الفئة للجميع!" : "⏸️ تم إخفاء الفئة مؤقتاً.", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر تحديث الحالة.";
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-del-pub]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.confirm("هل أنت متأكد من الحذف النهائي لهذه الفئة المنشورة؟")) return;
          btn.disabled = true;
          try {
            await p.deletePublicCommunityCategory(btn.dataset.capMode, btn.dataset.capDelPub);
            showToast("🗑️ تم حذف الفئة المنشورة نهائياً.", "info");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر الحذف.";
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-restore]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          try {
            await p.restoreRejectedSubmission(btn.dataset.capRestore);
            showToast("↩️ تمت استعادة الطلب إلى قائمة المراجعة!", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر الاستعادة.";
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-del-sub]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.confirm("حذف الطلب نهائياً من السجل؟")) return;
          btn.disabled = true;
          try {
            await p.deleteSubmissionPermanently(btn.dataset.capDelSub);
            showToast("🗑️ تم حذف الطلب نهائياً.", "info");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر الحذف.";
            this._render();
          }
        });
      });
    }

    _bindAdminAiImportEvents() {
      const studio = window.AlMaidanAICategoryStudio;
      const p = window.AlMaidanPlatform;
      const st = this._aiDraft;
      if (!studio) return;

      const updatePromptDom = () => {
        const ta = this._el.querySelector("#cap-ai-prompt");
        if (!ta) return;
        const cats = studio.getExistingCategoriesForGame(st.gameMode);
        const sel = cats.find((c) => c.id === st.targetCategoryId) || null;
        ta.value = studio.buildPrompt({
          gameMode: st.gameMode,
          actionType: st.actionType,
          categoryName: st.categoryName,
          targetCategoryId: st.targetCategoryId,
          targetCategoryName: sel ? sel.name : "",
          count: st.count
        });
      };

      this._el.querySelector("#cap-ai-game")?.addEventListener("change", (e) => {
        st.gameMode = e.target.value;
        st.targetCategoryId = "";
        st.validation = null;
        this._render();
      });
      this._el.querySelector("#cap-ai-action")?.addEventListener("change", (e) => {
        st.actionType = e.target.value;
        st.validation = null;
        this._render();
      });
      this._el.querySelector("#cap-ai-target")?.addEventListener("change", (e) => {
        st.targetCategoryId = e.target.value;
        updatePromptDom();
      });
      this._el.querySelector("#cap-ai-catname")?.addEventListener("input", (e) => {
        st.categoryName = e.target.value;
        updatePromptDom();
      });
      this._el.querySelector("#cap-ai-group")?.addEventListener("change", (e) => {
        st.groupId = e.target.value;
      });
      this._el.querySelector("#cap-ai-count")?.addEventListener("change", (e) => {
        st.count = Number(e.target.value) || 20;
        updatePromptDom();
      });
      this._el.querySelector("#cap-ai-cover-gal")?.addEventListener("change", (e) => {
        st.coverPhoto = e.target.value || DEFAULT_COVER;
        const img = this._el.querySelector("#cap-ai-cover-prev");
        if (img) img.src = st.coverPhoto;
      });
      this._el.querySelector("#cap-ai-cover-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const res = await compressCoverTo600x400Webp(file);
          st.coverPhoto = res.dataUrl;
          const img = this._el.querySelector("#cap-ai-cover-prev");
          if (img) img.src = st.coverPhoto;
          showToast(`✅ تم ضغط الغلاف (${(res.bytes / 1024).toFixed(1)} KB)`, "success");
        } catch (err) {
          showToast(`❌ ${(err && err.message) || "تعذّر معالجة الصورة"}`, "error");
        }
        e.target.value = "";
      });
      this._el.querySelector("#cap-ai-copy")?.addEventListener("click", async (e) => {
        const ta = this._el.querySelector("#cap-ai-prompt");
        if (!ta) return;
        try {
          await navigator.clipboard.writeText(ta.value);
          e.currentTarget.textContent = "✅ تم النسخ!";
          showToast("📋 تم نسخ البرومبت!", "success");
          setTimeout(() => {
            if (e.currentTarget) e.currentTarget.textContent = "📋 نسخ البرومبت";
          }, 2000);
        } catch (_err) {}
      });

      const jsonTa = this._el.querySelector("#cap-ai-json-in");
      jsonTa?.addEventListener("input", (e) => {
        st.rawJson = e.target.value;
      });
      this._el.querySelector("#cap-ai-json-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        st.rawJson = await file.text();
        runVal();
        this._render();
        e.target.value = "";
      });

      const runVal = () => {
        if (jsonTa) st.rawJson = jsonTa.value;
        const cats = studio.getExistingCategoriesForGame(st.gameMode);
        const sel = cats.find((c) => c.id === st.targetCategoryId) || null;
        st.validation = studio.parseAndValidateAICategoryJSON(st.rawJson, {
          gameMode: st.gameMode,
          actionType: st.actionType,
          categoryName: st.categoryName,
          targetCategoryId: st.targetCategoryId,
          targetCategoryName: sel ? sel.name : ""
        });
        return st.validation;
      };

      this._el.querySelector("#cap-ai-validate")?.addEventListener("click", () => {
        runVal();
        this._render();
      });

      this._el.querySelector("#cap-ai-publish-now")?.addEventListener("click", async () => {
        const res = runVal();
        if (!res || !res.ok) {
          this._render();
          return;
        }
        st.publishing = true;
        this._render();
        try {
          const pubRes = await p.adminPublishDirectCategory(
            {
              ...res.data,
              groupId: st.groupId,
              coverPhoto: st.coverPhoto || DEFAULT_COVER
            },
            { bumpVersion: true }
          );
          st.publishing = false;
          st.rawJson = "";
          st.validation = null;
          this._feedbackKind = "success";
          this._feedback =
            pubRes.mode === "injected"
              ? `💉 تم حقن ${pubRes.addedCount} عنصر جديد داخل الفئة (${pubRes.targetCategoryId}) وتحديث المنصة فوراً!`
              : `🚀 تم نشر الفئة الجديدة «${pubRes.record.categoryName}» للجميع داخل «${getGroupMeta(pubRes.record.groupId).label}»!`;
          showToast(this._feedback, "success");
          this._tab = pubRes.mode === "injected" ? "official" : "published";
          await this.refreshData();
        } catch (err) {
          st.publishing = false;
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر النشر المباشر.";
          this._render();
        }
      });
    }

    _bindEditorEvents() {
      const p = window.AlMaidanPlatform;
      const ed = this._editing;
      const d = ed.data;

      this._el.querySelector("#cap-ed-back-list")?.addEventListener("click", () => {
        this._editing = null;
        this._feedback = "";
        this._render();
      });

      ["#cap-ed-name", "#cap-ed-icon", "#cap-ed-group", "#cap-ed-active"].forEach((sel) => {
        this._el.querySelector(sel)?.addEventListener("input", () => {
          this._syncEditorFromDom();
          this._updateLivePreviewCard();
        });
        this._el.querySelector(sel)?.addEventListener("change", () => {
          this._syncEditorFromDom();
          this._updateLivePreviewCard();
        });
      });

      this._el.querySelector("#cap-ed-gamemode")?.addEventListener("change", () => {
        this._syncEditorFromDom();
        this._render();
      });

      this._el.querySelector("#cap-ed-action")?.addEventListener("change", () => {
        this._syncEditorFromDom();
        this._render();
      });

      this._el.querySelector("#cap-q-search")?.addEventListener("input", (e) => {
        this._syncEditorFromDom();
        ed.qSearch = e.target.value;
        this._render();
        const inp = this._el.querySelector("#cap-q-search");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      });

      this._el.querySelectorAll("[data-cap-cover-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          this._coverTab = btn.dataset.capCoverTab || "upload";
          this._render();
        });
      });

      this._el.querySelector("#cap-ed-cover-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        this._syncEditorFromDom();
        try {
          const res = await compressCoverTo600x400Webp(file);
          d.coverPhoto = res.dataUrl;
          this._updateLivePreviewCard();
          showToast(`✅ تم ضغط الغلاف (600×400 WebP — ${(res.bytes / 1024).toFixed(1)} KB)`, "success");
        } catch (err) {
          showToast(`❌ ${(err && err.message) || "تعذّر معالجة الصورة"}`, "error");
        }
        e.target.value = "";
      });

      this._el.querySelector("#cap-ed-cover-apply-url")?.addEventListener("click", () => {
        const inp = this._el.querySelector("#cap-ed-cover-url");
        if (inp && inp.value.trim()) {
          d.coverPhoto = inp.value.trim();
          this._updateLivePreviewCard();
          showToast("✓ تم تحديث معاينة الغلاف!", "success");
        }
      });

      this._el.querySelectorAll("[data-cap-gal-url]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          d.coverPhoto = btn.dataset.capGalUrl || DEFAULT_COVER;
          this._render();
        });
      });

      // استيراد JSON سريع داخل الفئة المفتوحة
      this._el.querySelector("#cap-btn-toggle-inline-json")?.addEventListener("click", () => {
        this._syncEditorFromDom();
        ed.showJsonImport = !ed.showJsonImport;
        ed.inlineErr = "";
        this._render();
      });
      this._el.querySelector("#cap-inline-json-close")?.addEventListener("click", () => {
        ed.showJsonImport = false;
        this._render();
      });
      this._el.querySelector("#cap-inline-json-apply")?.addEventListener("click", () => {
        this._syncEditorFromDom();
        const ta = this._el.querySelector("#cap-inline-json-ta");
        ed.inlineJson = ta ? ta.value : "";
        const studio = window.AlMaidanAICategoryStudio;
        if (!studio) return;
        const res = studio.parseAndValidateAICategoryJSON(ed.inlineJson, {
          gameMode: d.gameMode,
          actionType: "expand",
          targetCategoryId: d.id,
          categoryName: d.categoryName
        });
        if (!res.ok) {
          ed.inlineErr = res.errors.join(" • ");
          this._render();
          return;
        }
        const incoming = res.data.questions.map((q) => ({ ...q, _isBase: false }));
        d.questions = [...incoming, ...(d.questions || [])];
        ed.inlineJson = "";
        ed.inlineErr = "";
        ed.showJsonImport = false;
        showToast(`✅ تمت إضافة ${incoming.length} عنصر من الـ JSON — اضغط «حفظ ونشر التعديلات» لتثبيتها!`, "success");
        this._render();
      });

      // إضافة وحذف الأسئلة
      this._el.querySelector("#cap-btn-add-q")?.addEventListener("click", () => {
        this._syncEditorFromDom();
        if (!Array.isArray(d.questions)) d.questions = [];
        const uid = `adm_q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        if (d.gameMode === "bara_salfa") {
          d.questions.unshift({ id: uid, word: "", _isBase: false });
        } else if (d.gameMode === "feud") {
          d.questions.unshift({
            id: uid,
            question: "سألنا 100 شخص: ",
            _isBase: false,
            answers: [
              { text: "", points: 35, aliases: [] },
              { text: "", points: 25, aliases: [] },
              { text: "", points: 15, aliases: [] },
              { text: "", points: 12, aliases: [] },
              { text: "", points: 8, aliases: [] },
              { text: "", points: 5, aliases: [] }
            ]
          });
        } else {
          d.questions.unshift({ id: uid, points: 200, visualType: "normal", question: "", answer: "", hint: "", _isBase: false });
        }
        this._render();
      });

      this._el.querySelectorAll("[data-cap-del-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const idx = Number(btn.dataset.capDelQ);
          if (idx >= 0 && Array.isArray(d.questions) && d.questions[idx]) {
            const removed = d.questions.splice(idx, 1)[0];
            if (ed.kind === "official" && removed && removed._isBase && removed.id) {
              ed.deletedIds.add(removed.id);
            }
            this._render();
          }
        });
      });

      // إعادة رسم بطاقة السؤال عند تغيير النوع البصري أو مصدر الفيديو أو نمط المشهد
      this._el.querySelectorAll("[data-cap-q-rerender]").forEach((sel) => {
        sel.addEventListener("change", () => {
          this._syncEditorFromDom();
          const idx = Number(sel.dataset.qIdx);
          if (d.questions[idx] && d.questions[idx].visualType === "video") {
            if (!d.questions[idx].videoType) d.questions[idx].videoType = "mp4";
            if (!d.questions[idx].videoMode) d.questions[idx].videoMode = "complete-scene";
            if (d.questions[idx].startTime === undefined) d.questions[idx].startTime = 0;
          }
          this._render();
        });
      });

      // استخراج videoId تلقائياً من أي صيغة رابط يوتيوب فور اللصق أو الكتابة
      this._el.querySelectorAll("[data-cap-yt-extract]").forEach((inp) => {
        const updateYt = () => {
          const idx = Number(inp.dataset.capYtExtract);
          const extracted = extractYouTubeIdSafe(inp.value);
          const badge = this._el && this._el.querySelector(`#cap-yt-id-badge-${idx}`);
          if (extracted && inp.value.trim() !== extracted) {
            inp.value = extracted;
          }
          if (d.questions[idx]) {
            d.questions[idx].videoId = extracted || inp.value.trim();
            d.questions[idx]._dirty = true;
          }
          if (badge) {
            badge.textContent = extracted ? `✅ ID: ${extracted}` : "⚠️ رابط يوتيوب غير مكتمل";
            badge.classList.toggle("is-live", Boolean(extracted));
          }
        };
        inp.addEventListener("input", updateYt);
        inp.addEventListener("paste", () => setTimeout(updateYt, 0));
      });

      // زر «✂️ معاينة القصّ» لاختبار startTime → endTime و revealEndTime قبل الحفظ
      this._el.querySelectorAll("[data-cap-q-trim-preview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const idx = Number(btn.dataset.capQTrimPreview);
          if (d.questions[idx]) {
            this.openVideoTrimPreview(d.questions[idx]);
          }
        });
      });

      // زر «📂 اختر من مكتبة اللعبة» بجانب حقول الصور والفيديو
      this._el.querySelectorAll("[data-cap-q-pick-media]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const idx = Number(btn.dataset.capQPickMedia);
          const target = btn.dataset.mediaTarget || "questionImage";
          const mediaKind = btn.dataset.mediaKind || "image";
          this.openMediaPicker({
            mediaType: mediaKind,
            categoryId: d.id || "general",
            onSelect: (picked) => {
              const q = d.questions && d.questions[idx];
              if (!q || !picked) return;
              if (target === "images") {
                const cur = Array.isArray(q.images) ? q.images.slice() : [];
                cur.push(picked.url);
                q.images = cur;
                q.mediaId = picked.id;
              } else if (target === "videoUrl") {
                q.visualType = "video";
                q.videoType = "mp4";
                q.videoUrl = picked.url;
                q.mediaId = picked.id;
              } else {
                q[target] = picked.url;
                if (target === "questionImage") q.mediaId = picked.id;
              }
              q._dirty = true;
              showToast(`✅ تم ربط «${picked.title}» بالسؤال #${idx + 1}!`, "success");
              this._render();
            }
          });
        });
      });

      // زر «⬆️ رفع جديد للمكتبة وربطه مباشرة» بجانب حقول الصور والفيديو
      this._el.querySelectorAll("[data-cap-q-upload-media]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const idx = Number(btn.dataset.capQUploadMedia);
          const target = btn.dataset.mediaTarget || "questionImage";
          const mediaKind = btn.dataset.mediaKind || "image";
          const q = d.questions && d.questions[idx];
          this.triggerQuickUploadAndBind({
            accept: mediaKind === "video" ? "video/mp4,video/webm,.mp4,.webm" : "image/*",
            categoryId: d.id || "general",
            defaultTitle: q && q.question ? String(q.question).slice(0, 60) : "",
            onUploaded: (uploaded) => {
              const curQ = d.questions && d.questions[idx];
              if (!curQ || !uploaded) return;
              if (target === "images") {
                const cur = Array.isArray(curQ.images) ? curQ.images.slice() : [];
                cur.push(uploaded.url);
                curQ.images = cur;
                curQ.mediaId = uploaded.id;
              } else if (target === "videoUrl") {
                curQ.visualType = "video";
                curQ.videoType = "mp4";
                curQ.videoUrl = uploaded.url;
                curQ.mediaId = uploaded.id;
              } else {
                curQ[target] = uploaded.url;
                if (target === "questionImage") curQ.mediaId = uploaded.id;
              }
              curQ._dirty = true;
              this._render();
            }
          });
        });
      });

      this._el.querySelectorAll("[data-cap-feud-add-ans]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const qi = Number(btn.dataset.capFeudAddAns);
          if (d.questions[qi] && Array.isArray(d.questions[qi].answers) && d.questions[qi].answers.length < 8) {
            d.questions[qi].answers.push({ text: "", points: 5, aliases: [] });
            d.questions[qi]._dirty = true;
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-feud-del-ans]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const [qi, ai] = String(btn.dataset.capFeudDelAns || "").split(":").map(Number);
          if (d.questions[qi] && Array.isArray(d.questions[qi].answers) && d.questions[qi].answers.length > 4) {
            d.questions[qi].answers.splice(ai, 1);
            d.questions[qi]._dirty = true;
            this._render();
          }
        });
      });

      // الحفظ والنشر
      this._el.querySelector("#cap-btn-save-edits")?.addEventListener("click", async (e) => {
        this._syncEditorFromDom();
        const val = this._validateEditorQuestions(d);
        if (!val.ok) {
          this._feedbackKind = "error";
          this._feedback = `⚠️ يرجى تصحيح الأخطاء قبل الحفظ: ${val.issues[0]}`;
          this._render();
          return;
        }
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          if (ed.kind === "official") {
            // 1) حفظ تعديلات الفئة الحية (groupId, coverPhoto, name, description, icon, isActive, archived)
            await p.saveAdminCategoryOverride(
              d.id,
              {
                gameMode: d.gameMode,
                name: d.categoryName,
                description: d.description,
                icon: d.icon,
                groupId: d.groupId,
                coverPhoto: d.coverPhoto,
                status: d.isActive ? "published" : (d.archived ? "archived" : "draft"),
                isActive: d.isActive,
                archived: d.isActive ? false : Boolean(d.archived)
              },
              { bumpVersion: false }
            );

            // 2) فصل الأسئلة إلى added / edited / deleted
            const existingQOv = p.getAdminQuestionOverride(d.id) || {};
            const editedMap = existingQOv.edited && typeof existingQOv.edited === "object" ? { ...existingQOv.edited } : {};
            const addedList = [];
            const deletedMap = {};
            ed.deletedIds.forEach((qid) => {
              deletedMap[sanitizeKey(qid)] = true;
            });

            (d.questions || []).forEach((q) => {
              const cleanQ = { ...q };
              const isBase = Boolean(cleanQ._isBase);
              const isDirty = Boolean(cleanQ._dirty);
              delete cleanQ._isBase;
              delete cleanQ._dirty;
              if (!isBase) {
                addedList.push(cleanQ);
              } else if (isDirty) {
                editedMap[sanitizeKey(cleanQ.id)] = cleanQ;
              }
            });

            await p.saveAdminQuestionOverride(
              d.id,
              {
                gameMode: d.gameMode,
                added: addedList,
                edited: editedMap,
                deleted: deletedMap
              },
              { bumpVersion: true }
            );

            d.hasOverride = true;
            this._feedbackKind = "success";
            this._feedback = `💾 تم حفظ ونشر التعديلات الحية على «${d.categoryName}» ورفع نسخة البيانات فوراً لجميع اللاعبين!`;
          } else if (ed.kind === "published") {
            await p.updatePublicCommunityCategory(ed.origGameMode, d.id, d);
            ed.origGameMode = d.gameMode;
            this._feedbackKind = "success";
            this._feedback = `💾 تم حفظ التعديلات على الفئة المنشورة «${d.categoryName}» بنجاح!`;
          } else {
            await p.savePendingSubmissionDraft(d.id, d);
            this._feedbackKind = "success";
            this._feedback = `💾 تم حفظ مسوّدة الطلب «${d.categoryName}» بنجاح!`;
          }
          showToast("💾 تم الحفظ والنشر بنجاح!", "success");
          await this.refreshData();
        } catch (err) {
          btn.disabled = false;
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر حفظ التعديلات.";
          this._render();
        }
      });

      this._el.querySelector("#cap-btn-reset-official")?.addEventListener("click", async (e) => {
        if (!window.confirm("هل تريد إزالة تعديلات بطاقة هذه الفئة (الاسم/المجموعة/الغلاف) والعودة للإعدادات الأصلية؟")) return;
        e.currentTarget.disabled = true;
        try {
          await p.deleteAdminCategoryOverride(d.id);
          this._editing = null;
          this._feedbackKind = "info";
          this._feedback = "↩️ تمت استعادة إعدادات البطاقة الأصلية للفئة.";
          showToast("↩️ تمت استعادة إعدادات الفئة الأصلية.", "info");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر الاستعادة.";
          this._render();
        }
      });

      this._el.querySelector("#cap-btn-approve-pub")?.addEventListener("click", async (e) => {
        this._syncEditorFromDom();
        const val = this._validateEditorQuestions(d);
        if (!val.ok) {
          this._feedbackKind = "error";
          this._feedback = `⚠️ يرجى تصحيح الأسئلة قبل الاعتماد: ${val.issues[0]}`;
          this._render();
          return;
        }
        e.currentTarget.disabled = true;
        try {
          const res = await p.approvePendingSubmission(d.id, d);
          this._editing = null;
          this._tab = "published";
          this._feedbackKind = "success";
          this._feedback = `✅ تم اعتماد ونشر «${res.publicRecord.categoryName}» للجميع داخل «${getGroupMeta(res.publicRecord.groupId).label}»!`;
          showToast("✅ تم نشر الفئة للجميع بنجاح!", "success");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر نشر الفئة.";
          this._render();
        }
      });

      this._el.querySelector("#cap-btn-toggle-pub")?.addEventListener("click", async (e) => {
        this._syncEditorFromDom();
        const next = !d.isActive;
        e.currentTarget.disabled = true;
        try {
          await p.togglePublicCommunityCategoryActive(ed.origGameMode, d.id, next);
          d.isActive = next;
          this._feedbackKind = "success";
          this._feedback = next ? "▶️ تمت إعادة تفعيل الفئة للجميع." : "⏸️ تم إخفاء الفئة مؤقتاً.";
          showToast(this._feedback, "success");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر تغيير الحالة.";
          this._render();
        }
      });

      this._el.querySelector("#cap-btn-delete-pub")?.addEventListener("click", async (e) => {
        if (!window.confirm(`حذف فئة «${d.categoryName}» نهائياً من السيرفر؟`)) return;
        e.currentTarget.disabled = true;
        try {
          await p.deletePublicCommunityCategory(ed.origGameMode, d.id);
          this._editing = null;
          this._feedbackKind = "info";
          this._feedback = "🗑️ تم حذف الفئة المنشورة نهائياً.";
          showToast("🗑️ تم حذف الفئة نهائياً.", "info");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر الحذف.";
          this._render();
        }
      });

      this._el.querySelector("#cap-btn-reject-sub")?.addEventListener("click", async (e) => {
        const reasonInp = this._el.querySelector("#cap-ed-reject-reason");
        const reason = reasonInp ? reasonInp.value.trim() : "";
        e.currentTarget.disabled = true;
        try {
          await p.rejectPendingSubmission(d.id, reason);
          this._editing = null;
          this._tab = "published";
          this._pubSubFilter = "rejected";
          this._feedbackKind = "info";
          this._feedback = "❌ تم رفض الطلب وإشعار اللاعب.";
          showToast("تم رفض الطلب.", "info");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر الرفض.";
          this._render();
        }
      });
    }
  }

  const instance = new CommunityAdminPage();
  window.AlMaidanCommunityAdminPage = instance;
  window.AlMaidanQuestionsStudio = instance;
})();
