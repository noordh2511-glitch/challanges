/**
 * استوديو إدارة محتوى تعليلة الشامل (Taaleelah Master Content Studio)
 * ---------------------------------------------------------------------------------
 * صفحة مستقلة محمية للأدمن فقط بتدفّق تنقّل سلس من 3 مستويات بدون جمود أو قصّ للتمرير:
 * - المستوى 1 (لوحة الألعاب): شبكة جميع ألعاب وأوضاع المنصة (8 ألعاب) + تنزيل النسخة الشاملة الكاملة + فحص التطابق.
 * - المستوى 2 (لوحة اللعبة المختارة): شريط أدوات علوي (تنزيل JSON / رفع وتحديث بالدمج الذكي / + فئة جديدة) + بحث + فلاتر + إدارة الفئات.
 * - المستوى 3 (إدارة أسئلة/عناصر الفئة): نموذج مخصص لبنية كل لعبة + متصفح وبحث وتعديل وحذف + معاينة حية.
 */
(function () {
  "use strict";

  function getAdapters() {
    return window.AlMaidanStudioAdapters || null;
  }

  const DEFAULT_COVER = "src/assets/brand/default-card-cover.webp";
  const MAX_COVER_BYTES = 85 * 1024;
  const MAX_Q_IMAGE_BYTES = 130 * 1024;

  const SEEN_JEEM_TEMPLATES = Object.freeze([
    { id: "standard", icon: "📝", label: "سؤال ثقافي قياسي", sub: "نص + صورة/فيديو اختياري" },
    { id: "who-am-i", icon: "🕵️", label: "من أنا؟ (600)", sub: "3 تلميحات بخصم متدرج" },
    { id: "charades", icon: "🎭", label: "من غير كلام", sub: "عدّ كلمات وصياغة تلقائية" },
    { id: "video", icon: "🎬", label: "مشهد فيديو يوتيوب", sub: "معاينة التوقيت قبل الحفظ" },
    { id: "visual", icon: "👁️", label: "صورة بصرية", sub: "blur / zoom / memory / ..." }
  ]);

  const CHARADES_TYPES = Object.freeze([
    "فيلم عربي",
    "فيلم أجنبي",
    "مسلسل عربي",
    "مسلسل أجنبي",
    "شخصية مشهورة",
    "مثل شعبي",
    "أغنية",
    "مسرحية",
    "مهنة",
    "شيء يومي"
  ]);

  const VISUAL_SUBTYPES = Object.freeze([
    { id: "blur", label: "🌫️ تغبيش (blur)" },
    { id: "zoom", label: "🔎 تقريب (zoom)" },
    { id: "memory", label: "🧠 اختبار الذاكرة (memory)" },
    { id: "multi-image", label: "🔗 اربط الصور (multi-image)" },
    { id: "spot-diff", label: "👀 أوجد الفروقات — صورتان (spot-diff)" },
    { id: "differences", label: "🔍 أوجد الفروقات — صورة واحدة (differences)" }
  ]);

  const ZOOM_ORIGINS = Object.freeze([
    { value: "top right", label: "↗" },
    { value: "top center", label: "↑" },
    { value: "top left", label: "↖" },
    { value: "center right", label: "→" },
    { value: "center", label: "•" },
    { value: "center left", label: "←" },
    { value: "bottom right", label: "↘" },
    { value: "bottom center", label: "↓" },
    { value: "bottom left", label: "↙" }
  ]);

  const ICON_PRESETS = Object.freeze([
    "🎯", "🕵️", "⚽", "🎬", "🎭", "🌍", "🕌", "🇯🇴", "🔬", "🧩", "👁️", "🎵", "📚", "🏆", "🔥", "✨", "🚗", "☕", "🎮", "🧠"
  ]);

  const COLOR_PRESETS = Object.freeze([
    "#06b6d4", "#16a34a", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#6366f1", "#14b8a6", "#f97316", "#38bdf8"
  ]);

  /* =========================================================
     أدوات مساعدة نقية (Helpers)
     ========================================================= */
  function isAdmin() {
    return Boolean(
      window.SeenJeemAdminConfig &&
        typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.SeenJeemAdminConfig.isCurrentUserAdmin()
    );
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeArabic(raw) {
    const ad = getAdapters();
    if (ad && typeof ad.normalizeArabic === "function") return ad.normalizeArabic(raw);
    return String(raw || "").trim().toLowerCase();
  }

  function countArabicWords(text) {
    const cleaned = String(text || "")
      .replace(/[«»"'()\[\]{}؟?!.,،؛:|—–\-_\/\\]+/g, " ")
      .trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
  }

  function formatArabicWordCount(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n <= 0) return "0 كلمات";
    if (n === 1) return "كلمة واحدة";
    if (n === 2) return "كلمتان";
    if (n <= 10) return `${n} كلمات`;
    return `${n} كلمة`;
  }

  function buildCharadesQuestionText(subType, answerText) {
    const cleanType = String(subType || "فيلم").trim() || "فيلم";
    const count = countArabicWords(answerText);
    return `🎭 من غير كلام — ${cleanType} (${formatArabicWordCount(count)}) | مثّل العنوان بالإشارة فقط دون كلام أو حروف.`;
  }

  function extractYouTubeId(rawVal) {
    const ad = getAdapters();
    if (ad && typeof ad.extractYouTubeId === "function") return ad.extractYouTubeId(rawVal);
    return "";
  }

  function slugifyId(raw, prefix = "cat") {
    const ad = getAdapters();
    if (ad && typeof ad.slugifyId === "function") return ad.slugifyId(raw, prefix);
    return `${prefix}-${Date.now().toString(36)}`;
  }

  function sanitizeKey(raw) {
    const ad = getAdapters();
    if (ad && typeof ad.sanitizeKey === "function") return ad.sanitizeKey(raw);
    return String(raw || "").trim().replace(/[.#$\[\]\/\s]+/g, "_").slice(0, 120);
  }

  function showToast(msg, kind = "info") {
    if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
      window.SeenJeemHostBridge.showToast(msg, kind);
    }
  }

  function dataUrlByteLength(dataUrl) {
    const idx = String(dataUrl || "").indexOf(",");
    if (idx < 0) return 0;
    return Math.floor(((dataUrl.length - idx - 1) * 3) / 4);
  }

  async function compressAndUploadImage(file, { mode = "question", categoryId = "general" } = {}) {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      throw new Error("يرجى اختيار ملف صورة صالح (PNG / JPG / WebP).");
    }
    const mediaLib = window.AlMaidanMediaLibrary;
    if (
      mediaLib &&
      typeof mediaLib.isCloudinaryConfigured === "function" &&
      mediaLib.isCloudinaryConfigured() &&
      typeof mediaLib.uploadMedia === "function"
    ) {
      try {
        const res = await mediaLib.uploadMedia({
          file,
          title: file.name || `${mode}_${Date.now()}`,
          categoryId: categoryId || "studio",
          tags: [mode, "admin-studio"]
        });
        if (res && res.item && res.item.url) return { url: res.item.url, via: "cloudinary" };
      } catch (_cloudErr) {}
    }

    const maxBytes = mode === "cover" ? MAX_COVER_BYTES : MAX_Q_IMAGE_BYTES;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("تعذّر قراءة ملف الصورة."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("تعذّر معالجة الصورة المختارة."));
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            if (!ctx) return reject(new Error("Canvas غير مدعوم في هذا المتصفح."));
            const srcW = img.naturalWidth || img.width || 600;
            const srcH = img.naturalHeight || img.height || 400;
            if (mode === "cover") {
              canvas.width = 600;
              canvas.height = 400;
              const srcRatio = srcW / srcH;
              const dstRatio = 600 / 400;
              let sx = 0, sy = 0, sw = srcW, sh = srcH;
              if (srcRatio > dstRatio) {
                sw = Math.round(srcH * dstRatio);
                sx = Math.round((srcW - sw) / 2);
              } else {
                sh = Math.round(srcW / dstRatio);
                sy = Math.round((srcH - sh) / 2);
              }
              ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 600, 400);
            } else {
              const scale = Math.min(1, 960 / Math.max(srcW, srcH));
              canvas.width = Math.max(1, Math.round(srcW * scale));
              canvas.height = Math.max(1, Math.round(srcH * scale));
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            }
            let quality = 0.82;
            let out = canvas.toDataURL("image/webp", quality);
            while (dataUrlByteLength(out) > maxBytes && quality > 0.32) {
              quality = Math.max(0.3, quality - 0.1);
              out = canvas.toDataURL("image/webp", quality);
            }
            resolve(out);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    return { url: dataUrl, via: "compressed-webp" };
  }

  function detectBestTemplateForCategory(cat, gameId) {
    if (gameId === "charades") return "charades";
    if (gameId === "audio-challenge") return "audio";
    if (gameId === "lightning") return "lightning";
    if (gameId === "tournament") return "tournament";
    if (gameId === "out-of-loop") return cat && cat.id === "bs_undercover_pairs" ? "bara-pair" : "bara-word";
    if (gameId === "audience-challenge") return "feud";
    if (gameId === "mafia") return cat && cat.id === "mafia_roles" ? "mafia-role" : "mafia-scenario";
    if (!cat) return "standard";
    const cid = String(cat.id || "").toLowerCase();
    const qs = Array.isArray(cat.questions) ? cat.questions : [];
    if (
      String(cat.visualType || "").toLowerCase() === "who-am-i" ||
      cid.includes("who-am-i") ||
      qs.some((q) => q && String(q.visualType || "").toLowerCase() === "who-am-i") ||
      (qs.length >= 3 && qs.every((q) => q && Number(q.points) === 600))
    ) {
      return "who-am-i";
    }
    if (cid.startsWith("mgk-") || cat.group === "charades") return "charades";
    if (
      String(cat.visualType || "").toLowerCase() === "video" ||
      (qs.length > 0 && qs.filter((q) => q && q.visualType === "video").length >= Math.ceil(qs.length * 0.4))
    ) {
      return "video";
    }
    const visualSet = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences"]);
    if (
      cat.group === "visual" ||
      visualSet.has(String(cat.visualType || "").toLowerCase()) ||
      (qs.length > 0 && qs.filter((q) => q && visualSet.has(String(q.visualType || "").toLowerCase())).length >= Math.ceil(qs.length * 0.4))
    ) {
      return "visual";
    }
    return "standard";
  }

  function detectTemplateForQuestion(q, cat, gameId) {
    if (gameId !== "seen-jeem") return detectBestTemplateForCategory(cat, gameId);
    if (!q) return detectBestTemplateForCategory(cat, gameId);
    const vt = String(q.visualType || "normal").trim().toLowerCase();
    if (vt === "who-am-i") return "who-am-i";
    if (vt === "video") return "video";
    if (["blur", "zoom", "memory", "multi-image", "spot-diff", "differences"].includes(vt)) return "visual";
    if (cat && (String(cat.id || "").toLowerCase().startsWith("mgk-") || cat.group === "charades")) return "charades";
    return "standard";
  }

  /* =========================================================
     وحدة التحكم الرئيسية (MasterContentStudioController)
     ========================================================= */
  class MasterContentStudioController {
    constructor() {
      this._open = false;
      this._el = null;
      this._platformSubscribed = false;

      // التنقّل ذو الـ 3 مستويات: hub (لوحة الألعاب) -> game (لوحة اللعبة) -> category (إدارة الفئة)
      this._viewLevel = "hub";
      this._activeGameId = "seen-jeem";
      this._gamesSummary = [];
      this._catalog = [];
      this._baseCatIds = new Set();
      this._baseItemIds = new Set();
      this._sourceMeta = null;

      // حالة المستوى 2 (لوحة اللعبة والفئات)
      this._catSearch = "";
      this._catStatusFilter = "all"; // all | published | draft | archived
      this._catGroupFilter = "all"; // all | <groupId>
      this._collapsedGroups = new Set();
      this._groupsCollapseInitialized = false;
      this._catSearchTimer = null;
      this._browserSearchTimer = null;
      this._selectedCatId = "";
      this._selectedCatIds = new Set();
      this._importArchiveMissing = false;

      // حالة المستوى 3 (إدارة أسئلة/عناصر الفئة)
      this._activeTab = "browser"; // browser | builder | import
      this._template = "standard";
      this._editingItemId = null;
      this._form = this._createEmptyForm("standard");
      this._forceIgnoreDupWarning = false;
      this._attachMediaOpen = false;
      this._visualCompareRaw = false;
      this._memoryTestTimer = null;
      this._memoryTestRemaining = 0;
      this._videoPreviewCtrl = null;
      this._modalVideoPreviewCtrl = null;

      // حالة متصفح العناصر في المستوى 3
      this._browserSearch = "";
      this._browserPoints = "all";
      this._browserType = "all";
      this._browserStatus = "all";
      this._browserLimit = 60;

      // حالة محرك الرفع والدمج الذكي (Smart Upsert & Merge)
      this._importModalOpen = false;
      this._importTargetCatId = ""; // عند الرفع لفئة محددة فقط عبر «رفع ملف أسئلة لهذه الفئة»
      this._uploadedFileDataRef = { current: null }; // مرجع خارج DOM لتفادي انهيار Chrome OOM مع الملفات الضخمة (24MB+)
      this._uploadedFileMeta = null; // { name, sizeBytes, sizeMB, previewText, truncated }
      this._importManualText = ""; // للصق اليدوي الصغير في textarea فقط
      this._importAnalysis = null;
      this._importMode = "merge"; // merge | replace
      this._importReplaceConfirmed = false;
      this._importProgress = null;
      this._isUploading = false;
      this._needsManualRefresh = false;

      // نوافذ منبثقة داخلية
      this._catModal = null;
      this._previewModal = null;
      this._moveQModal = null;
      this._parityModal = null;

      // شريط الحالة
      this._syncState = "idle"; // idle | saving | error
      this._banner = null;
    }

    _createEmptyForm(template = "standard") {
      return {
        id: "",
        points: template === "who-am-i" ? 600 : 200,
        question: "",
        answer: "",
        hint: "",
        explanation: "",
        clues: ["", "", ""],
        cluePenalty: 150,
        charadesType: "فيلم عربي",
        charadesCustomType: "",
        questionImage: "",
        answerImage: "",
        images: ["", ""],
        visualSubtype: "blur",
        blurLevel: 12,
        zoomLevel: 3.5,
        zoomOrigin: "center",
        memorySeconds: 6,
        showPlus: true,
        differencesCount: 5,
        videoUrl: "",
        videoId: "",
        videoMode: "complete-scene",
        startTime: 0,
        questionEndTime: 15,
        endTime: 15,
        answerEndTime: 25,
        revealEndTime: 25,
        videoPreviewSegment: "question",
        audioUrl: "",
        audioStart: 0,
        audioEnd: "",
        options: ["", "", "", ""],
        // برا السالفة
        word: "",
        bulkWordsText: "",
        wordA: "",
        wordB: "",
        pairCategoryId: "bs_food",
        // تحدي الجمهور
        feudAnswers: [
          { text: "", points: 35, aliases: "" },
          { text: "", points: 25, aliases: "" },
          { text: "", points: 20, aliases: "" },
          { text: "", points: 12, aliases: "" },
          { text: "", points: 8, aliases: "" }
        ],
        // المافيا
        roleLabel: "",
        roleIcon: "🎭",
        roleTeam: "citizens",
        roleDescription: "",
        scenarioPhase: "night",
        scenarioTitle: "",
        scenarioText: "",
        disabled: false
      };
    }

    isOpen() {
      return this._open;
    }

    open(opts = {}) {
      if (!isAdmin()) {
        showToast("⛔ الوصول لاستوديو إدارة المحتوى محصور بحساب الأدمن المعتمد فقط.", "error");
        return false;
      }
      this._ensureContainer();
      this._ensurePlatformSubscriptions();
      this._open = true;
      this._el.hidden = false;
      document.body.style.overflow = "hidden";

      // تحميل حزم «تحدي الجمهور» الـ 14 تلقائياً في الخلفية إن لم تكن محمّلة بعد
      if (
        window.SeenJeemFamilyFeudBank &&
        typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function" &&
        (!window.SeenJeemFamilyFeudBank.areCrowdPacksLoaded || !window.SeenJeemFamilyFeudBank.areCrowdPacksLoaded())
      ) {
        window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded().then(() => {
          if (this._open) {
            this._reloadActiveData();
            this._render();
          }
        }).catch(() => {});
      }

      if (opts && opts.gameId && getAdapters() && getAdapters().STUDIO_GAME_MAP.has(opts.gameId)) {
        this._activeGameId = opts.gameId;
        this._viewLevel = "game";
      } else if (opts && opts.categoryId) {
        this._activeGameId = "seen-jeem";
        this._viewLevel = "category";
      } else {
        this._viewLevel = "hub";
      }

      this._reloadActiveData();

      if (opts && opts.categoryId && this._catalog.some((c) => c.id === opts.categoryId)) {
        this._enterCategory(opts.categoryId, { tab: opts.tab || "browser", skipRender: true });
      } else if (opts && opts.tab === "bulk") {
        this._activeGameId = "seen-jeem";
        this._viewLevel = "game";
        this._reloadActiveData();
        this._openImportModal({ skipRender: true });
      }

      this._render();
      this._scrollTop();
      return true;
    }

    openCategoryForEdit(categoryId, { gameId = "seen-jeem", openMetaModal = false, tab = "browser" } = {}) {
      const cid = String(categoryId || "").trim();
      if (!cid) return this.open({ gameId });
      const ok = this.open({ gameId, categoryId: cid, tab });
      if (!ok) return false;
      if (openMetaModal) {
        const cat = this._catalog.find((c) => c.id === cid);
        if (cat) {
          this._catModal = {
            mode: "edit",
            data: {
              id: cat.id,
              name: cat.name,
              icon: cat.icon || "🎯",
              color: cat.color || "#06b6d4",
              description: cat.description || "",
              groupId: this._getEffectiveGroupId(cat),
              coverPhoto: cat.coverPhoto || "",
              visualType: cat.visualType || "",
              isActive: cat.isActive !== false && !cat.archived,
              archived: cat.archived === true,
              sortOrder: cat.sortOrder
            }
          };
          this._render();
        }
      }
      return true;
    }

    _destroyVideoPreviews() {
      if (this._videoPreviewCtrl) {
        try {
          this._videoPreviewCtrl.destroy();
        } catch (_e) {}
        this._videoPreviewCtrl = null;
      }
      if (this._modalVideoPreviewCtrl) {
        try {
          this._modalVideoPreviewCtrl.destroy();
        } catch (_e) {}
        this._modalVideoPreviewCtrl = null;
      }
    }

    close() {
      this._clearMemoryTestTimer();
      this._destroyVideoPreviews();
      this._open = false;
      this._catModal = null;
      this._previewModal = null;
      this._moveQModal = null;
      this._parityModal = null;
      this._importModalOpen = false;
      if (this._el) {
        this._el.hidden = true;
        this._el.innerHTML = "";
      }
      document.body.style.overflow = "";
    }

    _scrollTop() {
      if (this._el) {
        try {
          this._el.scrollTop = 0;
        } catch (_e) {}
      }
    }

    _ensureContainer() {
      if (this._el && document.body.contains(this._el)) return;
      const el = document.createElement("div");
      el.id = "taaleelah-admin-studio-root";
      el.className = "aqs-overlay";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "استوديو إدارة محتوى تعليلة الشامل");
      el.hidden = true;
      document.body.appendChild(el);
      this._el = el;
    }

    _ensurePlatformSubscriptions() {
      if (this._platformSubscribed) return;
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.on !== "function") return;
      this._platformSubscribed = true;
      const handleRemote = () => this.onBankUpdated();
      platform.on("liveOverrides", handleRemote);
      platform.on("bankVersion", handleRemote);
    }

    onBankUpdated() {
      // منع إعادة جلب وتحميل آلاف الأسئلة تلقائياً أثناء عملية الرفع أو مباشرة بعد تحديث bankVersion داخل صفحة الأدمن
      if (this._isUploading || this._syncState === "saving" || this._needsManualRefresh) {
        return;
      }
      const prevCount = this._catalog.length;
      this._reloadActiveData();
      if (!this._open || !this._el) return;
      const activeEl = document.activeElement;
      const isTyping =
        activeEl &&
        this._el.contains(activeEl) &&
        (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA");
      if (!isTyping || this._catalog.length !== prevCount) {
        this._render();
      }
    }

    _manualRefreshCategoriesList() {
      this._needsManualRefresh = false;
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        try {
          window.SeenJeemHostBridge.refreshCustomPacks();
        } catch (_e) {}
      }
      this._reloadActiveData();
      this._setBanner("success", "🔄 تم تحديث قائمة الفئات والأسئلة بنجاح.");
      showToast("🔄 تم تحديث قائمة الفئات بنجاح", "success");
      this._render();
    }

    _reloadActiveData() {
      const ad = getAdapters();
      if (!ad) return;
      this._gamesSummary = ad.loadAllGamesSummary();
      const loaded = ad.loadGameCatalog(this._activeGameId);
      this._catalog = loaded.categories;
      this._baseCatIds = loaded.baseCatIds;
      this._baseItemIds = loaded.baseItemIds;
      this._sourceMeta = loaded.sourceMeta;
    }

    _getActiveGame() {
      const ad = getAdapters();
      if (!ad) return { id: "seen-jeem", name: "سين جيم", shortName: "سين جيم", icon: "🎯", exportFile: "taaleelah-seen-jeem.json", itemLabel: "سؤال", itemPlural: "أسئلة", usesGroups: true, storageKind: "per-question" };
      return ad.STUDIO_GAME_MAP.get(this._activeGameId) || ad.STUDIO_GAMES[0];
    }

    _getSelectedCategory() {
      return this._catalog.find((c) => c.id === this._selectedCatId) || null;
    }

    _enterHub() {
      this._clearMemoryTestTimer();
      this._viewLevel = "hub";
      this._selectedCatId = "";
      this._editingItemId = null;
      this._importModalOpen = false;
      this._reloadActiveData();
      this._render();
      this._scrollTop();
    }

    _enterGame(gameId, { groupFilter = "all" } = {}) {
      this._clearMemoryTestTimer();
      this._activeGameId = gameId || "seen-jeem";
      this._viewLevel = "game";
      this._selectedCatId = "";
      this._catSearch = "";
      this._catStatusFilter = "all";
      this._catGroupFilter = groupFilter || "all";
      this._editingItemId = null;
      this._importModalOpen = false;
      this._importAnalysis = null;
      this._reloadActiveData();
      this._render();
      this._scrollTop();
    }

    _enterCategory(catId, { tab = "browser", skipRender = false } = {}) {
      this._clearMemoryTestTimer();
      this._selectedCatId = catId;
      this._viewLevel = "category";
      this._editingItemId = null;
      this._forceIgnoreDupWarning = false;
      this._browserSearch = "";
      this._browserPoints = "all";
      this._browserType = "all";
      this._browserStatus = "all";
      this._browserLimit = 60;
      const cat = this._getSelectedCategory();
      const autoTpl = detectBestTemplateForCategory(cat, this._activeGameId);
      this._template = autoTpl;
      this._form = this._createEmptyForm(autoTpl);
      this._attachMediaOpen = false;
      this._activeTab = tab || "browser";
      if (!skipRender) {
        this._render();
        this._scrollTop();
      }
    }

    _goBack() {
      if (this._viewLevel === "category") {
        this._viewLevel = "game";
        this._editingItemId = null;
        this._reloadActiveData();
        this._render();
        this._scrollTop();
      } else if (this._viewLevel === "game") {
        this._enterHub();
      } else {
        this.close();
      }
    }

    _setBanner(kind, text) {
      this._banner = text ? { kind, text } : null;
    }

    _clearMemoryTestTimer() {
      if (this._memoryTestTimer) {
        clearInterval(this._memoryTestTimer);
        this._memoryTestTimer = null;
      }
      this._memoryTestRemaining = 0;
    }

    /* =========================================================
       التصدير الموثوق (ملف اللعبة + النسخة الشاملة الكاملة + فئة واحدة)
       ========================================================= */
    _getAllPlatformGroups() {
      const ad = getAdapters();
      if (!ad) return [];
      return typeof ad.getAllPlatformGroups === "function" ? ad.getAllPlatformGroups() : ad.PLATFORM_GROUPS || [];
    }

    _getAllPlatformGroupMap() {
      const ad = getAdapters();
      if (!ad) return new Map();
      return typeof ad.getAllPlatformGroupMap === "function"
        ? ad.getAllPlatformGroupMap()
        : ad.PLATFORM_GROUP_MAP || new Map();
    }

    async _copyTextToClipboard(text, label = "المسار") {
      const str = String(text || "").trim();
      if (!str) return;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(str);
        } else {
          const ta = document.createElement("textarea");
          ta.value = str;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        showToast(`📋 تم نسخ ${label}: ${str}`, "success");
      } catch (_err) {
        showToast(`📋 ${label}: ${str}`, "info");
      }
    }

    _openCreateCategoryModal({ entityType = "category", gameId = "", groupId = "" } = {}) {
      const ad = getAdapters();
      const targetGameId =
        gameId && ad && ad.STUDIO_GAME_MAP.has(gameId)
          ? gameId
          : this._viewLevel === "hub"
            ? "seen-jeem"
            : this._activeGameId || "seen-jeem";
      if (targetGameId !== this._activeGameId) {
        this._activeGameId = targetGameId;
        this._reloadActiveData();
      }
      const game = this._getActiveGame();
      const defaultGroup =
        groupId ||
        (this._catGroupFilter && this._catGroupFilter !== "all" ? this._catGroupFilter : "general-misc");
      this._catModal = {
        mode: "create",
        fromHub: this._viewLevel === "hub",
        slugTouched: false,
        inlineNewGroupOpen: false,
        inlineGroupName: "",
        inlineGroupSlug: "",
        inlineGroupSlugTouched: false,
        inlineGroupIcon: "📁",
        inlineGroupColor: "#06b6d4",
        data: {
          entityType: entityType === "group" && game.usesGroups ? "group" : "category",
          gameId: game.id,
          id: "",
          name: "",
          icon: entityType === "group" ? "📁" : game.icon || "🎯",
          color: game.color || "#06b6d4",
          description: "",
          groupId: defaultGroup,
          coverPhoto: "",
          visualType: "",
          isActive: false,
          archived: false
        }
      };
      this._render();
    }

    async _deleteCustomGroup(groupId) {
      if (!isAdmin() || !groupId) return;
      const grp = this._getAllPlatformGroupMap().get(groupId);
      if (!grp || !grp.isCustomGroup) return;
      const catsInside = this._catalog.filter((c) => this._getEffectiveGroupId(c) === groupId);
      if (catsInside.length > 0) {
        this._setBanner("warning", `لا يمكن حذف المجموعة «${grp.label}» لأنها تحتوي على ${catsInside.length} فئة فرعية. انقلها أو احذفها أولاً.`);
        this._render();
        return;
      }
      if (!window.confirm(`هل تريد حذف المجموعة الرئيسية المخصّصة «${grp.label}» (${groupId}) نهائياً من Firebase؟`)) return;
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.deleteAdminCategoryOverride(grp.overrideKey || `__group__${groupId}`);
        if (this._catGroupFilter === groupId) this._catGroupFilter = "all";
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner("success", `🗑️ تم حذف المجموعة «${grp.label}» نهائياً.`);
        showToast("🗑️ تم حذف المجموعة المخصّصة", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل حذف المجموعة.");
      }
      this._render();
    }

    async _exportSingleCategoryJson(gameId, categoryId) {
      const ad = getAdapters();
      if (!ad || !categoryId) return;
      if (gameId === "audience-challenge" && window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function") {
        await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded().catch(() => {});
      }
      const game = ad.STUDIO_GAME_MAP.get(gameId) || ad.STUDIO_GAMES[0];
      try {
        const catPayload =
          typeof ad.buildSingleCategoryExportPayload === "function"
            ? ad.buildSingleCategoryExportPayload(game.id, categoryId)
            : (ad.buildGameExportPayload(game.id, { onlyCategoryId: categoryId }).categories || [])[0];
        if (!catPayload) {
          this._setBanner("error", `تعذّر العثور على الفئة (${categoryId}) للتنزيل.`);
          this._render();
          return;
        }
        const safeFileId = String(catPayload.id || categoryId).trim().replace(/[<>:"/\\|?*]+/g, "-") || "category";
        const filename = `${safeFileId}.json`;
        const itemsArr =
          catPayload.questions || catPayload.words || catPayload.pairs || catPayload.roles || catPayload.scenarios || [];
        ad.triggerJsonDownload(filename, catPayload);
        const msg = `⬇️ تم تنزيل ملف الفئة ${filename} («${catPayload.name}» • ${itemsArr.length.toLocaleString("ar-EG")} عنصر) بنفس بنية data/seen-jeem/categories/.`;
        this._setBanner("success", msg);
        showToast(`⬇️ تم تنزيل ${filename}`, "success");
      } catch (err) {
        this._setBanner("error", err && err.message ? err.message : "فشل تنزيل ملف الفئة.");
      }
      this._render();
    }

    async _exportGameJson(gameId, { onlyCategoryId = "" } = {}) {
      if (onlyCategoryId) {
        return this._exportSingleCategoryJson(gameId, onlyCategoryId);
      }
      const ad = getAdapters();
      if (!ad) return;
      if (gameId === "audience-challenge" && window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function") {
        await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded().catch(() => {});
      }
      const game = ad.STUDIO_GAME_MAP.get(gameId) || ad.STUDIO_GAMES[0];
      const payload = ad.buildGameExportPayload(game.id);
      const filename = game.exportFile;
      ad.triggerJsonDownload(filename, payload);
      const msg = `💾 تم تنزيل ${filename} (${payload.categoriesCount} فئة • ${payload.questionsCount.toLocaleString("ar-EG")} عنصر).`;
      this._setBanner("success", msg);
      showToast(`💾 تم تنزيل ${filename}`, "success");
      this._render();
    }

    async _exportMasterBackupJson() {
      const ad = getAdapters();
      if (!ad) return;
      if (window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function") {
        await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded().catch(() => {});
      }
      const payload = ad.buildMasterBackupPayload();
      const filename = "taaleelah-master-backup.json";
      ad.triggerJsonDownload(filename, payload);
      const msg = `💾 تم تنزيل النسخة الشاملة الكاملة (${filename}) — تضم جميع الألعاب الـ ${payload.gamesCount} (${payload.totals.seenJeemCategories} فئة سين جيم + جميع الأوضاع الأخرى).`;
      this._setBanner("success", msg);
      showToast("💾 تم تنزيل النسخة الشاملة الكاملة بنجاح", "success");
      this._render();
    }

    /* =========================================================
       محرك الرفع والدمج الذكي (Smart Upsert & Merge)
       ========================================================= */
    _clearUploadedFileRef() {
      this._uploadedFileDataRef.current = null;
      this._uploadedFileMeta = null;
      this._importAnalysis = null;
      this._importReplaceConfirmed = false;
    }

    _openImportModal({ skipRender = false, targetCatId = "" } = {}) {
      this._importModalOpen = true;
      this._importTargetCatId = String(targetCatId || (this._viewLevel === "category" ? this._selectedCatId : "")).trim();
      this._importAnalysis = null;
      this._importMode = this._importTargetCatId ? "single-category-merge" : "merge";
      this._importReplaceConfirmed = false;
      this._importArchiveMissing = false;
      this._importProgress = null;
      if (!skipRender) this._render();
    }

    _runSmartImportAnalysis() {
      const ad = getAdapters();
      if (!ad) return;
      try {
        const lockedId = String(this._importTargetCatId || "").trim();
        const selectedCat = lockedId
          ? this._catalog.find((c) => c.id === lockedId) || null
          : this._viewLevel === "category"
            ? this._getSelectedCategory()
            : null;
        // القراءة أولاً من مرجع الملف المرفوع (خارج DOM)، وإذا كان فارغاً نقرأ من نص اللصق اليدوي
        const sourceText =
          typeof this._uploadedFileDataRef.current === "string" && this._uploadedFileDataRef.current.trim()
            ? this._uploadedFileDataRef.current
            : this._importManualText;
        const analysis = ad.analyzeGameSmartImport(this._activeGameId, sourceText, {
          selectedCat,
          lockToSelectedCat: Boolean(lockedId && selectedCat)
        });
        this._importAnalysis = analysis;
        this._importMode = analysis.isSingleCategoryUpload ? "single-category-merge" : "merge";
        this._importReplaceConfirmed = false;
        this._importArchiveMissing = false;
        const skippedCount = Number(
          analysis.skippedIdenticalCount !== undefined
            ? analysis.skippedIdenticalCount
            : analysis.skippedIdenticalItems && analysis.skippedIdenticalItems.length
              ? analysis.skippedIdenticalItems.length
              : 0
        );
        if (analysis.isSingleCategoryUpload && analysis.singleCategorySummary) {
          const sc = analysis.singleCategorySummary;
          this._setBanner(
            "info",
            `🛡️ وضع تحديث فئة واحدة آمن: سيتم تحديث فئة «${sc.name}» فقط (عدد الأسئلة ${sc.incomingItemsCount}) دون التأثير على باقي الفئات الـ ${sc.otherCategoriesCount}.`
          );
        } else {
          this._setBanner(
            "info",
            `🔍 اكتمل تحليل الملف: +${analysis.addedItems.length} جديد • ✏️ ${analysis.updatedItems.length} تحديث • ⏭️ ${skippedCount} متطابق (سيُتخطى).`
          );
        }
      } catch (err) {
        this._importAnalysis = null;
        this._setBanner("error", err && err.message ? err.message : "فشل تحليل الملف.");
      }
      this._render();
    }

    async _executeSmartImport() {
      if (!isAdmin() || !this._importAnalysis || this._isUploading) return;
      const ad = getAdapters();
      if (!ad) return;
      const a = this._importAnalysis;
      const isSingleCat = Boolean(a.isSingleCategoryUpload && a.singleCategorySummary);
      const isSingleCatReplace = isSingleCat && this._importMode === "single-category-replace";
      const isReplace = !isSingleCat && this._importMode === "replace";
      // عند رفع ملف فئة واحدة، يُمنع نهائياً أرشفة أو المساس بأي فئة أخرى
      const archiveMissing = !isSingleCat && isReplace && (!a.isPartialFile || this._importArchiveMissing === true);

      if (isSingleCat) {
        const sc = a.singleCategorySummary;
        if (isSingleCatReplace && !this._importReplaceConfirmed) {
          this._setBanner("warning", "يرجى تفعيل مربع تأكيد استبدال أسئلة هذه الفئة أولاً.");
          this._render();
          return;
        }
        const confirmText = isSingleCatReplace
          ? `سيتم تحديث واستبدال أسئلة فئة [${sc.name}] فقط (عدد الأسئلة ${sc.incomingItemsCount} • حذف ${a.replaceRemovedItems.length} سؤال غير موجود في الملف) دون التأثير على باقي الفئات الـ ${sc.otherCategoriesCount}.\n\nهل تريد المتابعة؟`
          : `سيتم تحديث فئة [${sc.name}] فقط (عدد الأسئلة ${sc.incomingItemsCount}) دون التأثير على باقي الفئات الـ ${sc.otherCategoriesCount}.\n\nهل تريد المتابعة؟`;
        if (!window.confirm(confirmText)) return;
      } else if (isReplace) {
        if (!this._importReplaceConfirmed) {
          this._setBanner("warning", "يرجى تفعيل مربع تأكيد الاستبدال أولاً.");
          this._render();
          return;
        }
        if (archiveMissing && a.replaceRemovedCategories.length > 0) {
          const ok = window.confirm(
            `⚠️ تحذير خطير: اخترت أرشفة ${a.replaceRemovedCategories.length} فئة غير موجودة في الملف المرفوع للعبة «${a.gameName}»!\n(الملف المرفوع يحتوي على ${a.totalIncomingCategories} فئة فقط من أصل ${a.totalCurrentCategories || a.replaceRemovedCategories.length} فئة).\nهل أنت متأكد تماماً؟`
          );
          if (!ok) return;
          if (a.isDangerousMassArchive) {
            const typed = window.prompt(
              `🔒 تأكيد مضاعف لمنع أرشفة جميع فئات اللعبة بالخطأ:\nاكتب كلمة «أرشفة» لتأكيد أرشفة ${a.replaceRemovedCategories.length} فئة:`
            );
            if (String(typed || "").trim() !== "أرشفة") {
              this._setBanner("info", "🛡️ تم إلغاء الأرشفة الجماعية — لحماية الفئات استخدم وضع «الدمج الذكي» أو أوقف خيار أرشفة بقية الفئات.");
              this._render();
              return;
            }
          }
        } else {
          const ok = window.confirm(
            `⚠️ تأكيد استبدال أسئلة الفئات المرفوعة (${a.totalIncomingCategories} فئة) وحذف ${a.replaceRemovedItems.length} عنصر غير موجود داخلها فقط (دون أرشفة بقية فئات اللعبة). هل تريد المتابعة؟`
          );
          if (!ok) return;
        }
      }

      // الاحتفاظ بأرقام الملخص النهائية فقط قبل تفريغ المراجع الثقيلة من الذاكرة
      const addedCount = a.addedItems.length;
      const updatedCount = a.updatedItems.length;
      const skippedCount = Number(
        a.skippedIdenticalCount !== undefined
          ? a.skippedIdenticalCount
          : a.skippedIdenticalItems && a.skippedIdenticalItems.length
            ? a.skippedIdenticalItems.length
            : 0
      );

      const totalChanges =
        a.newCategories.length +
        a.updatedCategories.length +
        addedCount +
        updatedCount +
        (isSingleCatReplace
          ? a.replaceRemovedItems.length
          : isReplace
            ? (archiveMissing ? a.replaceRemovedCategories.length : 0) + a.replaceRemovedItems.length
            : 0);

      if (totalChanges === 0) {
        this._setBanner("info", "✅ الملف مطابق تماماً للبيانات الحالية — لا توجد أي تعديلات جديدة للرفع.");
        this._render();
        return;
      }

      // تحرير نص الملف الخام فوراً قبل بدء الرفع لأن الفروقات جاهزة داخل analysis
      const singleCatNameForSummary = isSingleCat && a.singleCategorySummary ? a.singleCategorySummary.name : "";
      const singleCatOthersForSummary = isSingleCat && a.singleCategorySummary ? a.singleCategorySummary.otherCategoriesCount : 0;
      const effectiveImportMode = isSingleCat
        ? isSingleCatReplace
          ? "single-category-replace"
          : "single-category-merge"
        : isReplace
          ? "replace"
          : "merge";

      this._uploadedFileDataRef.current = null;
      this._isUploading = true;
      this._syncState = "saving";
      this._importProgress = { percent: 8, label: "⏳ جاري الدمج والنشر الفوري في Firebase..." };
      this._render();

      try {
        await ad.executeGameSmartImport(this._activeGameId, a, {
          mode: effectiveImportMode,
          archiveMissingCategories: archiveMissing,
          skipHostRefresh: true,
          onBeforeBumpVersion: () => {
            // تفريغ جميع المراجع الثقيلة ومصفوفات الـ diff من الذاكرة قبل تحديث config/bankVersion
            this._uploadedFileDataRef.current = null;
            this._uploadedFileMeta = null;
            this._importManualText = "";
            this._importAnalysis = null;
          },
          onProgress: (info) => {
            this._importProgress = { percent: info.percent || 50, label: info.label || "" };
            const bar = this._el && this._el.querySelector("#aqs-smart-import-bar");
            const lbl = this._el && this._el.querySelector("#aqs-smart-import-lbl");
            if (bar) bar.style.width = `${this._importProgress.percent}%`;
            if (lbl) lbl.textContent = this._importProgress.label;
          }
        });
        this._isUploading = false;
        this._syncState = "idle";
        this._importProgress = null;
        this._importAnalysis = null;
        this._uploadedFileDataRef.current = null;
        this._uploadedFileMeta = null;
        this._importManualText = "";
        this._importModalOpen = false;
        this._importTargetCatId = "";
        if (isSingleCat) {
          this._reloadActiveData();
        }
        // لا نعيد جلب 33,000+ سؤال تلقائياً؛ نتيح للأدمن زر «تحديث قائمة الفئات» يدوياً عند الحاجة
        this._needsManualRefresh = !isSingleCat;
        const summaryMsg = isSingleCat
          ? `🛡️ تم تحديث فئة «${singleCatNameForSummary}» فقط بنجاح (+${addedCount} جديد • ✏️ ${updatedCount} محدّث • ⏭️ ${skippedCount} متطابق) دون المساس بباقي الفئات الـ ${singleCatOthersForSummary}.`
          : `🚀 تم ${isReplace ? "الاستبدال الكامل" : "الدمج الذكي"} والنشر فوراً في Firebase: +${addedCount} جديد • ✏️ ${updatedCount} محدّث • ⏭️ ${skippedCount} متطابق تم تخطيه.`;
        this._setBanner("success", summaryMsg);
        showToast(
          isSingleCat ? `🛡️ تم تحديث فئة «${singleCatNameForSummary}» فقط بأمان!` : "🚀 تم الدمج والنشر فوراً في Firebase!",
          "success"
        );
      } catch (err) {
        this._isUploading = false;
        this._syncState = "error";
        this._importProgress = null;
        this._setBanner("error", err && err.message ? err.message : "فشل الدمج والنشر في Firebase.");
      }
      this._render();
    }

    /* =========================================================
       فحص التطابق الشامل (Parity Check)
       ========================================================= */
    runParityCheck({ openModal = false, logToConsole = true } = {}) {
      const ad = getAdapters();
      if (!ad) return null;
      this._reloadActiveData();
      const sjData = ad.loadGameCatalog("seen-jeem");
      const studioCats = sjData.categories;
      const bridge = window.SeenJeemHostBridge;
      const gameAllRaw = bridge && typeof bridge.getAllCategories === "function" ? bridge.getAllCategories() : [];
      const gameOfficial = (Array.isArray(gameAllRaw) ? gameAllRaw : []).filter(
        (c) => c && c.id && c._isVirtualAggregate !== true && !(c.isUserCustom === true && c.source === "custom-pack")
      );
      const studioById = new Map(studioCats.map((c) => [c.id, c]));

      const missingInStudio = [];
      gameOfficial.forEach((gc) => {
        if (!studioById.has(gc.id)) {
          missingInStudio.push({
            id: gc.id,
            name: gc.name || gc.id,
            group: ad.readRawGroupField(gc) || "(none)",
            questionsCount: Array.isArray(gc.questions) ? gc.questions.length : 0
          });
        }
      });

      const allGroups = this._getAllPlatformGroups();
      const allGroupMap = this._getAllPlatformGroupMap();
      const hiddenInSidebar = [];
      studioCats.forEach((cat) => {
        const effG = allGroupMap.has(cat.group) ? cat.group : ad.FALLBACK_GROUP_ID;
        if (!allGroupMap.has(effG)) hiddenInSidebar.push({ id: cat.id, name: cat.name, group: cat.group });
      });

      const arabCountries = ad.ARAB_COUNTRY_IDS.map((cid) => {
        const cat = studioById.get(cid) || null;
        const qs = cat && Array.isArray(cat.questions) ? cat.questions : [];
        const effG = cat ? (allGroupMap.has(cat.group) ? cat.group : ad.FALLBACK_GROUP_ID) : "";
        const editable = Boolean(cat && typeof cat.id === "string" && typeof cat.name === "string" && allGroupMap.has(effG));
        return {
          id: cid,
          name: cat ? cat.name : cid,
          icon: cat ? cat.icon : "🏳️",
          present: Boolean(cat),
          group: effG,
          rawGroup: cat ? cat._rawGroup || "" : "",
          questionsCount: qs.length,
          withoutHintOrExp: qs.filter((q) => q && (!q.hint || !q.explanation)).length,
          editable
        };
      });

      const arabPresentCount = arabCountries.filter((a) => a.present).length;
      const arabEditableCount = arabCountries.filter((a) => a.editable).length;
      const arabTotalQuestions = arabCountries.reduce((s, a) => s + a.questionsCount, 0);

      const groupBreakdown = allGroups.map((grp) => {
        const cats = studioCats.filter((c) => (allGroupMap.has(c.group) ? c.group : ad.FALLBACK_GROUP_ID) === grp.id);
        return {
          id: grp.id,
          icon: grp.icon,
          label: grp.label,
          categoriesCount: cats.length,
          questionsCount: cats.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0),
          isCoreBankGroup: ad.BANK_CORE_GROUP_IDS.includes(grp.id) || grp.id === "arab-countries",
          isFallback: Boolean(grp.isFallback)
        };
      });

      const studioTotalCategories = studioCats.length;
      const studioTotalQuestions = studioCats.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
      const gameTotalCategories = gameOfficial.length;
      const gameTotalQuestions = gameOfficial.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);

      const allPassed =
        missingInStudio.length === 0 &&
        hiddenInSidebar.length === 0 &&
        arabPresentCount === ad.ARAB_COUNTRY_IDS.length &&
        arabEditableCount === ad.ARAB_COUNTRY_IDS.length;

      const report = {
        checkedAt: new Date().toISOString(),
        allPassed,
        studioTotalCategories,
        studioTotalQuestions,
        gameTotalCategories,
        gameTotalQuestions,
        missingInStudio,
        hiddenInSidebar,
        arabPresentCount,
        arabEditableCount,
        arabTotalQuestions,
        arabCountries,
        groupBreakdown,
        gamesSummary: this._gamesSummary
      };

      if (logToConsole && typeof console !== "undefined") {
        try {
          console.group(`%c🎛️ [Taaleelah Master Studio] فحص التطابق — ${allPassed ? "✅ 100%" : "⚠️ ملاحظات"}`, "color:#38bdf8;font-weight:bold;");
          console.log("سين جيم:", `${studioTotalCategories} فئة • ${studioTotalQuestions} سؤال (اللعبة: ${gameTotalCategories} / ${gameTotalQuestions})`);
          console.log("الدول العربية الـ 22:", `${arabPresentCount}/22 • ${arabTotalQuestions} سؤال`);
          if (typeof console.table === "function") {
            console.table(this._gamesSummary.map((g) => ({ game: g.name, categories: g.totalCategories, items: g.totalItems })));
            console.table(arabCountries.map((a) => ({ id: a.id, name: a.name, group: a.group, questions: a.questionsCount, editable: a.editable })));
          }
          console.groupEnd();
        } catch (_e) {}
      }

      if (openModal) {
        this._parityModal = report;
        this._setBanner(
          allPassed ? "success" : "warning",
          allPassed
            ? `✅ فحص التطابق ناجح 100%: ${studioTotalCategories} فئة (${studioTotalQuestions.toLocaleString("ar-EG")} سؤال) + جميع الدول العربية (${arabPresentCount}/22) + جميع الألعاب الـ ${this._gamesSummary.length} جاهزة.`
            : `⚠️ تم رصد ملاحظات: مفقود ${missingInStudio.length} | الدول العربية ${arabPresentCount}/22.`
        );
        this._render();
      }

      return report;
    }

    /* =========================================================
       بناء وحفظ العناصر والأسئلة (حسب بنية كل لعبة)
       ========================================================= */
    _buildStandardQuestionFromForm(cat) {
      const f = this._form;
      const cid = cat ? cat.id : this._selectedCatId;
      const existingIds = new Set();
      this._catalog.forEach((c) => (c.questions || []).forEach((q) => q && q.id && existingIds.add(q.id)));

      const generateId = (pts) => {
        if (this._editingItemId) return this._editingItemId;
        if (f.id && String(f.id).trim()) return String(f.id).trim();
        const prefix = slugifyId(cid, "q").slice(0, 18);
        let n = 1;
        while (existingIds.has(`${prefix}-${pts}-${n}`)) n++;
        return `${prefix}-${pts}-${n}`;
      };

      const tpl = this._template;
      let points = [200, 400, 600].includes(Number(f.points)) ? Number(f.points) : 200;
      let visualType = "normal";
      let question = String(f.question || "").trim();
      const answer = String(f.answer || "").trim();
      const hint = String(f.hint || "").trim();
      const explanation = String(f.explanation || "").trim();

      if (tpl === "who-am-i") {
        points = 600;
        visualType = "who-am-i";
      } else if (tpl === "charades") {
        const subType = f.charadesType === "__custom__" ? f.charadesCustomType : f.charadesType;
        question = buildCharadesQuestionText(subType, answer);
        visualType = "normal";
      } else if (tpl === "video") {
        visualType = "video";
      } else if (tpl === "visual") {
        visualType = f.visualSubtype || "blur";
      } else if (tpl === "audio") {
        visualType = "audio";
      } else {
        const ytId = extractYouTubeId(f.videoId || f.videoUrl);
        if (ytId) visualType = "video";
      }

      const qObj = {
        id: generateId(points),
        categoryId: cid,
        points,
        visualType,
        question,
        answer,
        hint,
        explanation,
        questionImage: String(f.questionImage || "").trim(),
        answerImage: String(f.answerImage || "").trim(),
        disabled: Boolean(f.disabled)
      };

      if (tpl === "who-am-i") {
        qObj.clues = (Array.isArray(f.clues) ? f.clues : []).map((s) => String(s || "").trim()).filter(Boolean);
        const pen = Number(f.cluePenalty);
        qObj.cluePenalty = Number.isFinite(pen) && pen > 0 ? Math.round(pen) : 150;
      }

      if (tpl === "tournament") {
        const opts = (Array.isArray(f.options) ? f.options : []).map((s) => String(s || "").trim()).filter(Boolean);
        if (opts.length >= 2) qObj.options = opts;
      }

      if (tpl === "audio" || String(f.audioUrl || "").trim()) {
        qObj.audioUrl = String(f.audioUrl || "").trim();
        const ast = Number(f.audioStart);
        const aen = Number(f.audioEnd);
        if (Number.isFinite(ast) && ast >= 0) qObj.audioStart = ast;
        if (f.audioEnd !== "" && Number.isFinite(aen) && aen > 0) qObj.audioEnd = aen;
      }

      const ytId = extractYouTubeId(f.videoId || f.videoUrl);
      const rawVUrl = String(f.videoUrl || "").trim();
      const hasDirectMp4 = Boolean(rawVUrl && !ytId);
      if (tpl === "video" || ytId || hasDirectMp4) {
        if (ytId || hasDirectMp4) {
          qObj.videoType = ytId ? "youtube" : "mp4";
          if (ytId) {
            qObj.videoId = ytId;
            qObj.videoUrl = String(rawVUrl || `https://www.youtube.com/watch?v=${ytId}`).trim();
          } else {
            qObj.videoUrl = rawVUrl;
          }
          qObj.videoMode = f.videoMode === "scene-question" ? "scene-question" : "complete-scene";
          const st = Number(f.startTime);
          const qetRaw = f.questionEndTime !== undefined && f.questionEndTime !== "" ? Number(f.questionEndTime) : NaN;
          const etRaw = f.endTime !== undefined && f.endTime !== "" ? Number(f.endTime) : NaN;
          const aetRaw =
            f.answerEndTime !== undefined && f.answerEndTime !== ""
              ? Number(f.answerEndTime)
              : f.revealEndTime !== undefined && f.revealEndTime !== ""
                ? Number(f.revealEndTime)
                : NaN;
          if (Number.isFinite(st) && st >= 0) qObj.startTime = st;
          const effectiveQEnd = Number.isFinite(qetRaw) && qetRaw > 0 ? qetRaw : Number.isFinite(etRaw) && etRaw > 0 ? etRaw : null;
          if (effectiveQEnd !== null) {
            qObj.questionEndTime = effectiveQEnd;
            qObj.endTime = effectiveQEnd;
          }
          if (Number.isFinite(aetRaw) && aetRaw > 0 && (effectiveQEnd === null || aetRaw > effectiveQEnd)) {
            qObj.answerEndTime = aetRaw;
            qObj.revealEndTime = aetRaw;
          }
        }
      }

      if (tpl === "visual") {
        if (visualType === "blur") qObj.blurLevel = Math.max(4, Math.min(24, Number(f.blurLevel) || 12));
        else if (visualType === "zoom") {
          qObj.zoomLevel = Math.max(1.5, Math.min(6, Number(f.zoomLevel) || 3.5));
          qObj.zoomOrigin = String(f.zoomOrigin || "center").trim();
        } else if (visualType === "memory") {
          qObj.memorySeconds = Math.max(3, Math.min(20, Number(f.memorySeconds) || 6));
        } else if (visualType === "multi-image") {
          qObj.images = (Array.isArray(f.images) ? f.images : []).map((s) => String(s || "").trim()).filter(Boolean);
          qObj.showPlus = Boolean(f.showPlus);
        } else if (visualType === "spot-diff") {
          qObj.images = (Array.isArray(f.images) ? f.images : []).map((s) => String(s || "").trim()).filter(Boolean);
          qObj.differencesCount = Math.max(1, Math.min(15, Number(f.differencesCount) || 5));
        } else if (visualType === "differences") {
          qObj.differencesCount = Math.max(1, Math.min(15, Number(f.differencesCount) || 5));
        }
      }

      return qObj;
    }

    _validateForm(cat) {
      const errors = [];
      const warnings = [];
      if (!cat) {
        errors.push("يرجى اختيار فئة أولاً.");
        return { ok: false, errors, warnings, qObj: null };
      }

      const tpl = this._template;
      const f = this._form;

      if (tpl === "bara-word") {
        const single = String(f.word || "").trim();
        const bulkLines = String(f.bulkWordsText || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (!single && bulkLines.length === 0) errors.push("يرجى إدخال كلمة سرية واحدة أو قائمة كلمات (سطر لكل كلمة).");
        return { ok: errors.length === 0, errors, warnings, qObj: { id: this._editingItemId || `${cat.id}_add_${Date.now().toString(36)}`, word: single, bulkLines } };
      }

      if (tpl === "bara-pair") {
        const wA = String(f.wordA || "").trim();
        const wB = String(f.wordB || "").trim();
        if (!wA || !wB) errors.push("يجب إدخال كلمتي الزوج (كلمة الأغلبية وكلمة المتخفّي).");
        return {
          ok: errors.length === 0,
          errors,
          warnings,
          qObj: {
            id: this._editingItemId || `uc_${Date.now().toString(36)}`,
            pairCategoryId: String(f.pairCategoryId || "bs_food").trim(),
            wordA: wA,
            wordB: wB
          }
        };
      }

      if (tpl === "feud") {
        const qText = String(f.question || "").trim();
        const answers = (Array.isArray(f.feudAnswers) ? f.feudAnswers : [])
          .map((a) => ({
            text: String((a && a.text) || "").trim(),
            points: Math.max(0, Math.round(Number(a && a.points) || 0)),
            aliases: String((a && a.aliases) || "")
              .split(/[،,]+/)
              .map((x) => x.trim())
              .filter(Boolean)
          }))
          .filter((a) => a.text);
        if (!qText) errors.push("نص سؤال الجمهور مطلوب.");
        if (answers.length < 2) errors.push("يجب إدخال إجابتين على الأقل مع نقاطهما.");
        const sumPts = answers.reduce((s, a) => s + a.points, 0);
        if (answers.length >= 2 && sumPts !== 100) {
          warnings.push(`مجموع نقاط الإجابات حالياً (${sumPts}) — المثالي في تحدي الجمهور أن يكون 100.`);
        }
        return {
          ok: errors.length === 0,
          errors,
          warnings,
          qObj: {
            id: this._editingItemId || `ff_${slugifyId(cat.id, "p")}_${Date.now().toString(36)}`,
            pack: cat.id,
            question: qText,
            answers
          }
        };
      }

      if (tpl === "mafia-role") {
        const label = String(f.roleLabel || "").trim();
        if (!label) errors.push("اسم الدور مطلوب.");
        return {
          ok: errors.length === 0,
          errors,
          warnings,
          qObj: {
            id: this._editingItemId || slugifyId(label, "role"),
            label,
            icon: String(f.roleIcon || "🎭").trim(),
            team: String(f.roleTeam || "citizens").trim(),
            description: String(f.roleDescription || "").trim()
          }
        };
      }

      if (tpl === "mafia-scenario") {
        const title = String(f.scenarioTitle || "").trim();
        const text = String(f.scenarioText || "").trim();
        if (!title || !text) errors.push("عنوان السيناريو ونص الراوي مطلوبان.");
        return {
          ok: errors.length === 0,
          errors,
          warnings,
          qObj: {
            id: this._editingItemId || `mafia_sc_${Date.now().toString(36)}`,
            phase: String(f.scenarioPhase || "night").trim(),
            title,
            text
          }
        };
      }

      const qObj = this._buildStandardQuestionFromForm(cat);
      if (!qObj.answer) errors.push("حقل «الإجابة» مطلوب.");
      if (tpl !== "charades" && !qObj.question) errors.push("حقل «نص السؤال» مطلوب.");

      if (tpl === "who-am-i") {
        if (!Array.isArray(qObj.clues) || qObj.clues.length < 3) {
          errors.push("قالب «من أنا؟» يتطلب إدخال التلميحات الـ 3 الإضافية بالكامل.");
        }
        if (!qObj.cluePenalty || qObj.cluePenalty <= 0 || qObj.cluePenalty >= 600) {
          errors.push("قيمة خصم التلميح يجب أن تكون بين 1 و 599 نقطة.");
        }
      }
      if (tpl === "video") {
        if (!qObj.videoId) errors.push("يرجى لصق رابط يوتيوب صالح أو معرّف فيديو.");
        if (qObj.endTime !== undefined && qObj.startTime !== undefined && qObj.endTime <= qObj.startTime) {
          errors.push("وقت النهاية (endTime) يجب أن يكون أكبر من وقت البداية (startTime).");
        }
      }
      if (tpl === "audio" && !qObj.audioUrl) {
        errors.push("رابط الملف الصوتي (audioUrl) مطلوب في تحدي الصوت.");
      }
      if (tpl === "visual") {
        if (qObj.visualType === "multi-image" || qObj.visualType === "spot-diff") {
          if (!Array.isArray(qObj.images) || qObj.images.length < 2) errors.push("هذا النمط البصري يتطلب صورتين على الأقل.");
        } else if (!qObj.questionImage) {
          errors.push("يرجى رفع صورة السؤال أو إدخال رابطها.");
        }
      }

      const normQ = normalizeArabic(qObj.question);
      const normA = normalizeArabic(qObj.answer);
      const existingQs = Array.isArray(cat.questions) ? cat.questions : [];
      for (let i = 0; i < existingQs.length; i++) {
        const ex = existingQs[i];
        if (!ex || ex.id === this._editingItemId) continue;
        if (tpl !== "charades" && normQ && normalizeArabic(ex.question) === normQ) {
          warnings.push(`⚠️ تكرار محتمل في نص السؤال داخل نفس الفئة (${ex.id}).`);
          break;
        }
        if (normA && normalizeArabic(ex.answer) === normA) {
          warnings.push(`⚠️ الإجابة «${ex.answer}» موجودة مسبقاً داخل نفس الفئة (${ex.id}).`);
          break;
        }
      }

      return { ok: errors.length === 0, errors, warnings, qObj };
    }

    async _saveItemNow() {
      if (!isAdmin()) return;
      const cat = this._getSelectedCategory();
      const val = this._validateForm(cat);
      if (!val.ok) {
        this._setBanner("error", val.errors[0]);
        this._render();
        return;
      }
      if (val.warnings.length > 0 && !this._forceIgnoreDupWarning && this._template !== "feud") {
        this._setBanner("warning", `${val.warnings[0]} — فعّل خيار «تجاهل التحذير» للمتابعة.`);
        this._render();
        return;
      }

      const game = this._getActiveGame();
      const ad = getAdapters();
      const platform = window.AlMaidanPlatform;
      if (!platform) {
        this._setBanner("error", "خدمة المزامنة (AlMaidanPlatform) غير جاهزة.");
        this._render();
        return;
      }

      this._syncState = "saving";
      this._render();
      try {
        const isEdit = Boolean(this._editingItemId);
        if (game.storageKind === "per-question") {
          await platform.saveAdminPerQuestionOverride(val.qObj, {
            bumpVersion: true,
            action: isEdit ? "updated" : "added"
          });
        } else if (this._template === "bara-word" && !isEdit && val.qObj.bulkLines && val.qObj.bulkLines.length > 0) {
          const allLines = val.qObj.word ? [val.qObj.word, ...val.qObj.bulkLines] : val.qObj.bulkLines;
          const addedCount = await ad.saveBucketBulkWords(cat, allLines);
          this._syncState = "idle";
          this._reloadActiveData();
          this._form = this._createEmptyForm(this._template);
          this._setBanner("success", `✅ تم إضافة ${addedCount} كلمة جديدة إلى «${cat.name}» وحفظها فوراً في Firebase!`);
          showToast(`✅ تم إضافة ${addedCount} كلمة`, "success");
          this._render();
          return;
        } else {
          await ad.saveBucketItem(game.id, cat, val.qObj, { isEdit, baseItemIds: this._baseItemIds });
        }

        this._syncState = "idle";
        this._reloadActiveData();
        const savedId = val.qObj.id;
        this._editingItemId = null;
        this._forceIgnoreDupWarning = false;
        this._form = this._createEmptyForm(this._template);
        this._setBanner("success", isEdit ? `✅ تم تحديث العنصر (${savedId}) وحفظه فوراً في Firebase!` : `✅ تم إضافة العنصر (${savedId}) ونشره فوراً في Firebase!`);
        showToast(isEdit ? "✅ تم التحديث في Firebase" : "✅ تم الإضافة والنشر فوراً", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل الحفظ في Firebase.");
      }
      this._render();
    }

    async _deleteItem(item) {
      if (!isAdmin() || !item) return;
      const label = item.word || item.question || item.title || item.label || item.id;
      if (!window.confirm(`هل أنت متأكد من حذف العنصر (${item.id})؟\n\n"${String(label).slice(0, 90)}"`)) return;

      const game = this._getActiveGame();
      const cat = this._getSelectedCategory();
      const ad = getAdapters();
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        if (game.storageKind === "per-question") {
          const qid = String(item.id || "").trim();
          const cid = String(item.categoryId || (cat && cat.id) || "").trim();
          const inBaseOrBundled = Boolean(
            (this._baseItemIds && this._baseItemIds.has(qid)) ||
              item._isBaseQuestion === true ||
              !this._baseItemIds ||
              this._baseItemIds.size < 500 ||
              (platform &&
                typeof platform._isQuestionInBaseOrBundledBank === "function" &&
                platform._isQuestionInBaseOrBundledBank(qid, cid))
          );
          await platform.deleteAdminPerQuestionOverride(qid, {
            isBaseQuestion: inBaseOrBundled,
            categoryId: cid,
            bumpVersion: true
          });
        } else {
          await ad.deleteBucketItem(game.id, cat, item, { baseItemIds: this._baseItemIds });
        }
        this._syncState = "idle";
        this._reloadActiveData();
        if (this._editingItemId === item.id) {
          this._editingItemId = null;
          this._form = this._createEmptyForm(this._template);
        }
        this._setBanner("success", `🗑️ تم حذف العنصر (${item.id}) وحفظ التغيير في Firebase.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل الحذف.");
      }
      this._render();
    }

    async _toggleQuestionDisabled(q) {
      if (!isAdmin() || !q) return;
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        const updated = { ...q, disabled: !q.disabled };
        await platform.saveAdminPerQuestionOverride(updated, { bumpVersion: true, action: "updated" });
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner("success", updated.disabled ? `⏸️ تم تعطيل السؤال (${q.id}) مؤقتاً.` : `▶️ تم تفعيل السؤال (${q.id}) مجدداً.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل تحديث حالة السؤال.");
      }
      this._render();
    }

    async _confirmMoveQuestion(targetCatId) {
      if (!isAdmin() || !this._moveQModal || !targetCatId) return;
      const { q, fromCatId } = this._moveQModal;
      if (targetCatId === fromCatId) {
        this._moveQModal = null;
        this._render();
        return;
      }
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.saveAdminPerQuestionOverride({ ...q, categoryId: targetCatId }, { bumpVersion: true, action: "updated" });
        this._syncState = "idle";
        this._moveQModal = null;
        this._reloadActiveData();
        const targetCat = this._catalog.find((c) => c.id === targetCatId);
        this._setBanner("success", `📦 تم نقل السؤال (${q.id}) إلى «${targetCat ? targetCat.name : targetCatId}» فوراً.`);
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل نقل السؤال.");
      }
      this._render();
    }

    _loadItemIntoEditor(item) {
      const cat = this._getSelectedCategory();
      const tpl = detectTemplateForQuestion(item, cat, this._activeGameId);
      this._template = tpl;
      this._editingItemId = item.id;
      this._forceIgnoreDupWarning = false;
      const base = this._createEmptyForm(tpl);

      if (tpl === "bara-word") {
        this._form = { ...base, id: item.id, word: item.word || item.answer || "" };
      } else if (tpl === "bara-pair") {
        this._form = { ...base, id: item.id, wordA: item.wordA || "", wordB: item.wordB || "", pairCategoryId: item.pairCategoryId || "bs_food" };
      } else if (tpl === "feud") {
        const ans = Array.isArray(item.answers) && item.answers.length > 0
          ? item.answers.map((a) => ({
              text: a.text || "",
              points: Number(a.points) || 0,
              aliases: Array.isArray(a.aliases) ? a.aliases.join("، ") : ""
            }))
          : base.feudAnswers;
        this._form = { ...base, id: item.id, question: item.question || "", feudAnswers: ans };
      } else if (tpl === "mafia-role") {
        this._form = { ...base, id: item.id, roleLabel: item.label || "", roleIcon: item.icon || "🎭", roleTeam: item.team || "citizens", roleDescription: item.description || "" };
      } else if (tpl === "mafia-scenario") {
        this._form = { ...base, id: item.id, scenarioPhase: item.phase || "night", scenarioTitle: item.title || "", scenarioText: item.text || "" };
      } else {
        const cluesArr = Array.isArray(item.clues) ? item.clues.slice(0, 3) : [];
        while (cluesArr.length < 3) cluesArr.push("");
        const optsArr = Array.isArray(item.options) ? item.options.slice(0, 4) : [];
        while (optsArr.length < 4) optsArr.push("");
        let charadesType = "فيلم عربي";
        let charadesCustomType = "";
        if (tpl === "charades" && item.question) {
          const m = String(item.question).match(/[—–\-]\s*([^|(]+?)\s*\(/);
          if (m && m[1]) {
            const pt = m[1].trim();
            if (CHARADES_TYPES.includes(pt)) charadesType = pt;
            else {
              charadesType = "__custom__";
              charadesCustomType = pt;
            }
          }
        }
        this._form = {
          ...base,
          id: item.id || "",
          points: tpl === "who-am-i" ? 600 : ([200, 400, 600].includes(Number(item.points)) ? Number(item.points) : 200),
          question: item.question || "",
          answer: item.answer || "",
          hint: item.hint || "",
          explanation: item.explanation || "",
          clues: cluesArr,
          cluePenalty: Number(item.cluePenalty) > 0 ? Number(item.cluePenalty) : 150,
          charadesType,
          charadesCustomType,
          questionImage: item.questionImage || "",
          answerImage: item.answerImage || "",
          images: Array.isArray(item.images) && item.images.length >= 2 ? item.images.slice() : ["", ""],
          visualSubtype: ["blur", "zoom", "memory", "multi-image", "spot-diff", "differences"].includes(item.visualType) ? item.visualType : "blur",
          blurLevel: Number(item.blurLevel) || 12,
          zoomLevel: Number(item.zoomLevel) || 3.5,
          zoomOrigin: item.zoomOrigin || "center",
          memorySeconds: Number(item.memorySeconds) || 6,
          showPlus: item.showPlus !== false,
          differencesCount: Number(item.differencesCount) || 5,
          videoUrl: item.videoUrl || (item.videoId ? `https://www.youtube.com/watch?v=${item.videoId}` : ""),
          videoId: extractYouTubeId(item.videoId || item.videoUrl),
          videoMode: item.videoMode === "scene-question" ? "scene-question" : "complete-scene",
          startTime: Number.isFinite(Number(item.startTime)) ? Number(item.startTime) : 0,
          questionEndTime:
            item.questionEndTime !== undefined && item.questionEndTime !== null && item.questionEndTime !== "" && Number.isFinite(Number(item.questionEndTime))
              ? Number(item.questionEndTime)
              : item.stopBeforeAnswer !== undefined && item.stopBeforeAnswer !== null && item.stopBeforeAnswer !== "" && Number.isFinite(Number(item.stopBeforeAnswer))
                ? Number(item.stopBeforeAnswer)
                : Number.isFinite(Number(item.endTime))
                  ? Number(item.endTime)
                  : 15,
          endTime: Number.isFinite(Number(item.endTime)) ? Number(item.endTime) : 15,
          answerEndTime:
            item.answerEndTime !== undefined && item.answerEndTime !== null && item.answerEndTime !== "" && Number.isFinite(Number(item.answerEndTime))
              ? Number(item.answerEndTime)
              : item.revealEndTime !== undefined && item.revealEndTime !== null && item.revealEndTime !== "" && Number.isFinite(Number(item.revealEndTime))
                ? Number(item.revealEndTime)
                : "",
          revealEndTime: Number.isFinite(Number(item.revealEndTime)) ? Number(item.revealEndTime) : "",
          audioUrl: item.audioUrl || "",
          audioStart: Number.isFinite(Number(item.audioStart)) ? Number(item.audioStart) : 0,
          audioEnd: item.audioEnd !== undefined && item.audioEnd !== null ? String(item.audioEnd) : "",
          options: optsArr,
          disabled: Boolean(item.disabled)
        };
        this._attachMediaOpen = Boolean(item.questionImage || item.answerImage || item.videoId || item.videoUrl);
      }

      this._activeTab = "builder";
      this._setBanner("info", `✏️ وضع التعديل نشط للعنصر (${item.id})`);
      this._render();
      this._scrollTop();
    }

    /* =========================================================
       إدارة الفئات (نقل مجموعة / ترتيب / إنشاء وتعديل / أرشفة وحذف)
       ========================================================= */
    async _moveCategoryToGroup(catId, newGroupId) {
      if (!isAdmin() || !catId || !newGroupId) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat || cat.group === newGroupId) return;
      const game = this._getActiveGame();
      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.saveAdminCategoryOverride(
          catId,
          {
            gameMode: game.firebaseMode,
            name: cat.name,
            description: cat.description,
            icon: cat.icon,
            color: cat.color,
            groupId: newGroupId,
            coverPhoto: cat.coverPhoto,
            isActive: cat.isActive,
            archived: cat.archived,
            visualType: cat.visualType,
            sortOrder: cat.sortOrder
          },
          { bumpVersion: true }
        );
        this._syncState = "idle";
        this._reloadActiveData();
        const gObj = this._getAllPlatformGroupMap().get(newGroupId);
        this._setBanner("success", `✅ تم نقل فئة «${cat.name}» إلى مجموعة «${gObj ? gObj.label : newGroupId}» فوراً.`);
        showToast("✅ تم نقل الفئة وحفظ التعديل في Firebase", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل نقل الفئة.");
      }
      this._render();
    }

    async _reorderCategoryInGroup(catId, direction) {
      if (!isAdmin()) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat) return;
      const game = this._getActiveGame();
      const siblings = game.usesGroups
        ? this._getOrderedCategoriesForGroup(this._getEffectiveGroupId(cat))
        : this._catalog.slice();
      const idx = siblings.findIndex((c) => c.id === catId);
      const swapIdx = idx + direction;
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;

      const reordered = siblings.slice();
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);

      const platform = window.AlMaidanPlatform;
      const now = Date.now();
      const categoryUpdates = {};
      reordered.forEach((c, orderIdx) => {
        const key = sanitizeKey(c.id);
        categoryUpdates[key] = {
          categoryId: c.id,
          gameMode: game.firebaseMode,
          name: c.name,
          description: c.description || "",
          icon: c.icon || game.icon || "🎯",
          color: c.color || game.color || "#06b6d4",
          groupId: c.group || game.firebaseMode,
          coverPhoto: c.coverPhoto || "",
          isActive: c.isActive !== false,
          ...(c.archived ? { archived: true } : {}),
          ...(c.visualType ? { visualType: c.visualType } : {}),
          ...(!c._isBaseCategory ? { _isNewCategory: true } : {}),
          sortOrder: (orderIdx + 1) * 10,
          updatedAt: now
        };
      });

      this._syncState = "saving";
      this._render();
      try {
        await platform.batchSaveAdminOverrides({ categoryUpdates, questionUpdates: {}, bumpVersion: true });
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner("success", "✅ تم تحديث ترتيب الفئات فوراً.");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل تحديث الترتيب.");
      }
      this._render();
    }

    async _saveCategoryModal() {
      if (!isAdmin() || !this._catModal) return;
      const ad = getAdapters();
      const m = this._catModal;
      const d = m.data;
      const isCreate = m.mode === "create";
      const targetGameId = isCreate && d.gameId && ad && ad.STUDIO_GAME_MAP.has(d.gameId) ? d.gameId : this._activeGameId;
      if (targetGameId !== this._activeGameId) {
        this._activeGameId = targetGameId;
        this._reloadActiveData();
      }
      const game = this._getActiveGame();
      const entityType = isCreate && d.entityType === "group" && game.usesGroups ? "group" : "category";
      const name = String(d.name || "").trim();
      if (!name) {
        this._setBanner("error", entityType === "group" ? "يرجى إدخال اسم الفئة الرئيسية (المجموعة)." : "يرجى إدخال اسم الفئة.");
        this._render();
        return;
      }

      const platform = window.AlMaidanPlatform;
      const allGroups = this._getAllPlatformGroups();
      const allGroupIds = new Set(allGroups.map((g) => String(g.id || "").toLowerCase()));

      // حالة 1: إنشاء فئة رئيسية (مجموعة / Group)
      if (entityType === "group") {
        const rawSlug = String(d.id || "").trim() || (ad && typeof ad.suggestEnglishSlug === "function" ? ad.suggestEnglishSlug(name, "grp") : "");
        const groupSlug = slugifyId(rawSlug || name, "grp").toLowerCase();
        if (!/^[a-z0-9][a-z0-9_-]{1,41}$/.test(groupSlug)) {
          this._setBanner("error", "المعرّف التقني للمجموعة يجب أن يكون بأحرف إنجليزية وأرقام وشرطات فقط (حرفان على الأقل).");
          this._render();
          return;
        }
        if (allGroupIds.has(groupSlug)) {
          this._setBanner("error", `معرّف المجموعة «${groupSlug}» مستخدم مسبقاً، يرجى اختيار معرّف آخر.`);
          this._render();
          return;
        }
        const paths = ad && typeof ad.buildStandardCategoryPaths === "function"
          ? ad.buildStandardCategoryPaths(game.id, groupSlug)
          : {
              dataFile: `data/seen-jeem/categories/${groupSlug}.json`,
              coverPath: `/images/categories/${groupSlug}.webp`,
              assetsPath: `/assets/${groupSlug}/`
            };
        this._syncState = "saving";
        this._render();
        try {
          await platform.saveAdminCategoryOverride(
            `__group__${groupSlug}`,
            {
              entityType: "group",
              groupSlug,
              gameMode: "studio_group",
              name,
              description: String(d.description || "").trim(),
              icon: String(d.icon || "📁").trim(),
              color: String(d.color || "#06b6d4").trim(),
              groupId: groupSlug,
              coverPhoto: String(d.coverPhoto || "").trim(),
              isActive: d.isActive !== false,
              archived: false,
              paths,
              createdAt: Date.now()
            },
            { bumpVersion: true }
          );
          this._syncState = "idle";
          this._catModal = null;
          this._viewLevel = "game";
          this._catGroupFilter = groupSlug;
          this._collapsedGroups.delete(groupSlug);
          this._reloadActiveData();
          this._setBanner("success", `✅ تم إنشاء الفئة الرئيسية (المجموعة) «${name}» (${groupSlug}) وحفظها في Firebase! يمكنك الآن إنشاء فئات فرعية بداخلها.`);
          showToast(`✅ تم إنشاء المجموعة «${name}» بنجاح`, "success");
        } catch (err) {
          this._syncState = "error";
          this._setBanner("error", err && err.message ? err.message : "فشل حفظ المجموعة الرئيسية.");
        }
        this._render();
        return;
      }

      // حالة 2: إنشاء أو تعديل فئة فرعية (فئة أسئلة)
      const prefix = game.id === "out-of-loop" ? "bs" : game.id === "audience-challenge" ? "crowd" : game.id === "charades" ? "mgk" : "cat";
      const rawCid = isCreate ? String(d.id || "").trim() || (ad && typeof ad.suggestEnglishSlug === "function" ? ad.suggestEnglishSlug(name, prefix) : "") : d.id;
      const cid = isCreate ? slugifyId(rawCid || name, prefix).toLowerCase() : d.id;
      if (isCreate && !/^[a-z0-9][a-z0-9_-]{1,47}$/.test(cid)) {
        this._setBanner("error", "المعرّف التقني (slug) يجب أن يكون بأحرف إنجليزية وأرقام وشرطات فقط (حرفان على الأقل).");
        this._render();
        return;
      }
      if (isCreate && this._catalog.some((c) => String(c.id || "").toLowerCase() === cid)) {
        this._setBanner("error", `المعرّف «${cid}» مستخدم مسبقاً، يرجى اختيار معرّف آخر.`);
        this._render();
        return;
      }

      let resolvedGroupId = game.usesGroups
        ? String(d.groupId || "general-misc").trim()
        : game.id === "charades"
          ? "charades"
          : game.firebaseMode;

      // دعم إنشاء مجموعة رئيسية جديدة مباشرة أثناء إنشاء فئة فرعية
      let inlineGroupPayload = null;
      if (isCreate && game.usesGroups && m.inlineNewGroupOpen) {
        const gName = String(m.inlineGroupName || "").trim();
        if (!gName) {
          this._setBanner("error", "يرجى إدخال اسم المجموعة الرئيسية الجديدة أو إغلاق خيار إنشائها.");
          this._render();
          return;
        }
        const gSlug = slugifyId(String(m.inlineGroupSlug || "").trim() || gName, "grp").toLowerCase();
        if (!/^[a-z0-9][a-z0-9_-]{1,41}$/.test(gSlug)) {
          this._setBanner("error", "معرّف المجموعة الجديدة غير صالح.");
          this._render();
          return;
        }
        if (allGroupIds.has(gSlug)) {
          this._setBanner("error", `معرّف المجموعة الجديدة «${gSlug}» مستخدم مسبقاً.`);
          this._render();
          return;
        }
        resolvedGroupId = gSlug;
        inlineGroupPayload = {
          overrideId: `__group__${gSlug}`,
          data: {
            entityType: "group",
            groupSlug: gSlug,
            gameMode: "studio_group",
            name: gName,
            description: "",
            icon: String(m.inlineGroupIcon || "📁").trim(),
            color: String(m.inlineGroupColor || "#06b6d4").trim(),
            groupId: gSlug,
            isActive: true,
            archived: false,
            createdAt: Date.now()
          }
        };
      }

      const paths = ad && typeof ad.buildStandardCategoryPaths === "function"
        ? ad.buildStandardCategoryPaths(game.id, cid)
        : {
            dataFile: `data/seen-jeem/categories/${cid}.json`,
            coverPath: `/images/categories/${cid}.webp`,
            assetsPath: `/assets/${cid}/`
          };

      this._syncState = "saving";
      this._render();
      try {
        if (inlineGroupPayload) {
          await platform.saveAdminCategoryOverride(inlineGroupPayload.overrideId, inlineGroupPayload.data, { bumpVersion: false });
        }
        await platform.saveAdminCategoryOverride(
          cid,
          {
            entityType: "category",
            gameMode: game.firebaseMode,
            name,
            description: String(d.description || "").trim(),
            icon: String(d.icon || game.icon || "🎯").trim(),
            color: String(d.color || game.color || "#06b6d4").trim(),
            groupId: resolvedGroupId,
            coverPhoto: String(d.coverPhoto || "").trim(),
            visualType: game.id === "audio-challenge" ? "audio" : String(d.visualType || "").trim(),
            status: d.archived === true ? "archived" : d.isActive !== false ? "published" : "draft",
            isActive: d.isActive !== false,
            archived: d.archived === true,
            paths,
            emptyScaffold: isCreate ? true : undefined,
            createdAt: isCreate ? Date.now() : undefined,
            _isNewCategory: isCreate || !this._baseCatIds.has(cid),
            sortOrder: d.sortOrder
          },
          { bumpVersion: true }
        );
        this._syncState = "idle";
        this._catModal = null;
        this._reloadActiveData();
        if (isCreate) {
          this._catGroupFilter = game.usesGroups ? resolvedGroupId : "all";
          this._collapsedGroups.delete(resolvedGroupId);
          this._enterCategory(cid, { tab: "browser", skipRender: true });
        }
        this._setBanner(
          "success",
          isCreate
            ? `✅ تم إنشاء الفئة «${name}» وتوليد ملفها الفارغ (${paths.dataFile}) وحفظها في Firebase — يمكنك الآن إضافة الأسئلة يدوياً أو رفع ملف JSON جاهز لها!`
            : `✅ تم تحديث بيانات فئة «${name}» فوراً!`
        );
        showToast(isCreate ? "✅ تم إنشاء الفئة الفارغة وتوليد مساراتها" : "✅ تم حفظ تعديلات الفئة", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل حفظ الفئة.");
      }
      this._render();
    }

    async _archiveOrDeleteCategory(catId, permanent = false) {
      if (!isAdmin()) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat) return;
      const game = this._getActiveGame();
      const isBase = this._baseCatIds.has(catId);
      if (permanent && isBase) {
        this._setBanner("warning", "الفئات الأساسية يمكن أرشفتها وإخفاؤها عن اللاعبين بدلاً من حذفها نهائياً.");
        this._render();
        return;
      }
      const msg = permanent
        ? `هل أنت متأكد من حذف الفئة «${cat.name}» نهائياً من Firebase؟`
        : cat.archived
          ? `استعادة فئة «${cat.name}» وإتاحتها مجدداً؟`
          : `أرشفة وإخفاء فئة «${cat.name}» عن اللاعبين؟`;
      if (!window.confirm(msg)) return;

      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        if (permanent) {
          await platform.deleteAdminCategoryOverride(catId);
          this._catModal = null;
          this._reloadActiveData();
          if (this._selectedCatId === catId) {
            this._viewLevel = "game";
            this._selectedCatId = "";
          }
          this._setBanner("success", `🗑️ تم حذف الفئة «${cat.name}» نهائياً.`);
        } else {
          const nextArchived = !cat.archived;
          await platform.saveAdminCategoryOverride(
            catId,
            {
              gameMode: game.firebaseMode,
              name: cat.name,
              description: cat.description,
              icon: cat.icon,
              color: cat.color,
              groupId: cat.group || game.firebaseMode,
              coverPhoto: cat.coverPhoto,
              visualType: cat.visualType,
              isActive: !nextArchived,
              archived: nextArchived,
              sortOrder: cat.sortOrder
            },
            { bumpVersion: true }
          );
          this._catModal = null;
          this._reloadActiveData();
          this._setBanner("success", nextArchived ? `📦 تمت أرشفة فئة «${cat.name}».` : `✅ تمت استعادة فئة «${cat.name}» ونشرها.`);
        }
        this._syncState = "idle";
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشلت العملية.");
      }
      this._render();
    }

    _confirmStudioMassArchive(targetIds) {
      const targetSet = new Set(targetIds);
      const published = this._catalog.filter((c) => c && c.isActive && !c.archived);
      const remaining = published.filter((c) => !targetSet.has(c.id));
      if (published.length > 0 && remaining.length === 0) {
        const c1 = window.confirm(
          `⚠️ تحذير شديد: هذا الإجراء سيؤدي إلى أرشفة وإخفاء جميع الفئات المنشورة (${published.length} فئة) ولن تبقى أي فئة ظاهرة للاعبين!\nهل تريد المتابعة حقاً؟`
        );
        if (!c1) return false;
        const typed = window.prompt("🔒 تأكيد مضاعف لمنع إخفاء جميع الفئات بالخطأ:\nاكتب كلمة «تأكيد» للمتابعة:");
        return String(typed || "").trim() === "تأكيد";
      }
      return true;
    }

    async _quickToggleCategoryVisibility(catId) {
      if (!isAdmin() || !catId) return;
      const cat = this._catalog.find((c) => c.id === catId);
      if (!cat) return;
      const game = this._getActiveGame();
      const currentlyVisible = Boolean(cat.isActive && !cat.archived);
      const nextStatus = currentlyVisible ? "archived" : "published";
      if (nextStatus === "archived" && !this._confirmStudioMassArchive([catId])) return;

      const platform = window.AlMaidanPlatform;
      this._syncState = "saving";
      this._render();
      try {
        await platform.saveAdminCategoryOverride(
          catId,
          {
            gameMode: game.firebaseMode,
            name: cat.name,
            description: cat.description || "",
            icon: cat.icon || game.icon || "🎯",
            color: cat.color || game.color || "#06b6d4",
            groupId: cat.group || game.firebaseMode,
            coverPhoto: cat.coverPhoto || "",
            visualType: cat.visualType || "",
            status: nextStatus,
            isActive: nextStatus === "published",
            archived: nextStatus === "archived",
            sortOrder: cat.sortOrder
          },
          { bumpVersion: true }
        );
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner(
          "success",
          nextStatus === "published"
            ? `🟢 تم إظهار ونشر فئة «${cat.name}» في اللعبة فوراً.`
            : `📦 تم إخفاء وأرشفة فئة «${cat.name}» عن اللاعبين (تبقى قابلة للتعديل هنا).`
        );
        showToast(nextStatus === "published" ? "🟢 تم إظهار الفئة للاعبين" : "📦 تم إخفاء/أرشفة الفئة", "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل تحديث حالة الفئة.");
      }
      this._render();
    }

    async _restoreAllArchivedInGame() {
      if (!isAdmin()) return;
      const game = this._getActiveGame();
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.restoreAllArchivedCategories !== "function") return;
      const nonPub = this._catalog.filter((c) => c && (c.archived || !c.isActive));
      if (nonPub.length === 0) {
        this._setBanner("info", "✅ جميع فئات هذه اللعبة منشورة وظاهرة بالفعل.");
        this._render();
        return;
      }
      const ok = window.confirm(
        `هل تريد إظهار ونشر جميع الفئات المؤرشفة/المخفية (${nonPub.length} فئة) في «${game.name}» فوراً في Firebase والكاش المحلي بدون حذف أو تعديل أي سؤال؟`
      );
      if (!ok) return;

      this._syncState = "saving";
      this._setBanner("info", `⏳ جاري استعادة ونشر ${nonPub.length} فئة في Firebase...`);
      this._render();
      try {
        const res = await platform.restoreAllArchivedCategories({
          gameMode: game.firebaseMode,
          catalog: this._catalog,
          includeDrafts: true
        });
        this._selectedCatIds.clear();
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner("success", `✅ تمت استعادة ونشر ${res.restoredCount} فئة في «${game.name}» فوراً بدون المساس بأي سؤال!`);
        showToast(`✅ تم إظهار ونشر ${res.restoredCount} فئة بنجاح!`, "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل استعادة الفئات.");
      }
      this._render();
    }

    async _bulkChangeSelectedCategories(targetStatus) {
      if (!isAdmin() || this._selectedCatIds.size === 0) return;
      const game = this._getActiveGame();
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.batchUpdateCategoryStatuses !== "function") return;
      const byId = new Map(this._catalog.map((c) => [c.id, c]));
      const ids = Array.from(this._selectedCatIds).filter((id) => byId.has(id));
      if (ids.length === 0) return;

      if (targetStatus === "archived") {
        if (!this._confirmStudioMassArchive(ids)) return;
        if (!window.confirm(`هل تريد إخفاء وأرشفة ${ids.length} فئة محددة عن شاشة اللاعبين؟`)) return;
      } else {
        if (!window.confirm(`هل تريد إظهار ونشر ${ids.length} فئة محددة للاعبين فوراً؟`)) return;
      }

      const entries = ids.map((id) => {
        const c = byId.get(id);
        return {
          categoryId: c.id,
          status: targetStatus,
          gameMode: game.firebaseMode,
          name: c.name,
          description: c.description || "",
          icon: c.icon || game.icon || "🎯",
          color: c.color || game.color || "#06b6d4",
          groupId: c.group || game.firebaseMode,
          coverPhoto: c.coverPhoto || "",
          visualType: c.visualType,
          sortOrder: c.sortOrder,
          _isNewCategory: !this._baseCatIds.has(c.id)
        };
      });

      this._syncState = "saving";
      this._render();
      try {
        const res = await platform.batchUpdateCategoryStatuses(entries, { bumpVersion: true });
        this._selectedCatIds.clear();
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner(
          "success",
          targetStatus === "archived"
            ? `📦 تم إخفاء وأرشفة ${res.updatedCount} فئة وحفظها في Firebase.`
            : `✅ تم إظهار ونشر ${res.updatedCount} فئة في Firebase والكاش المحلي فوراً!`
        );
        showToast(targetStatus === "archived" ? `📦 تمت أرشفة ${res.updatedCount} فئة` : `✅ تم نشر ${res.updatedCount} فئة`, "success");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "فشل التحديث الجماعي للفئات.");
      }
      this._render();
    }

    async _refreshFromFirebase() {
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.syncBankOverridesByVersion !== "function") return;
      this._syncState = "saving";
      this._render();
      try {
        await platform.syncBankOverridesByVersion({ source: "master-studio-manual", force: true });
        this._syncState = "idle";
        this._reloadActiveData();
        this._setBanner("success", "🔄 تم سحب أحدث التعديلات من Firebase بنجاح.");
      } catch (err) {
        this._syncState = "error";
        this._setBanner("error", err && err.message ? err.message : "تعذّر التحديث من Firebase.");
      }
      this._render();
    }

    /* =========================================================
       مساعدات الفرز والتصفية
       ========================================================= */
    _getEffectiveGroupId(cat) {
      const ad = getAdapters();
      if (!ad || !cat) return "uncategorized";
      const allMap = this._getAllPlatformGroupMap();
      return allMap.has(cat.group) ? cat.group : ad.FALLBACK_GROUP_ID;
    }

    _getOrderedCategoriesForGroup(groupId) {
      const ad = getAdapters();
      return this._catalog
        .filter((c) => this._getEffectiveGroupId(c) === groupId)
        .sort((a, b) => {
          const ao = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 999999;
          const bo = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 999999;
          if (ao !== bo) return ao - bo;
          if (groupId === "arab-countries" && ad) {
            const aa = ad.ARAB_COUNTRY_ORDER_MAP.get(String(a.id || "").toLowerCase()) || 999;
            const ba = ad.ARAB_COUNTRY_ORDER_MAP.get(String(b.id || "").toLowerCase()) || 999;
            if (aa !== ba) return aa - ba;
          }
          return String(a.name || "").localeCompare(String(b.name || ""), "ar");
        });
    }

    _questionNeedsVideoCutoff(q) {
      if (!q || typeof q !== "object" || q.disabled === true) return false;
      const vt = String(q.visualType || "normal").toLowerCase();
      const hasVid = vt === "video" || Boolean(q.videoId || q.videoUrl);
      if (!hasVid) return false;
      const rawStop = q.questionEndTime !== undefined && q.questionEndTime !== null && q.questionEndTime !== ""
        ? Number(q.questionEndTime)
        : q.stopBeforeAnswer !== undefined && q.stopBeforeAnswer !== null && q.stopBeforeAnswer !== ""
          ? Number(q.stopBeforeAnswer)
          : NaN;
      return !Number.isFinite(rawStop) || rawStop <= 0;
    }

    _countCategoryVideosNeedingCutoff(cat) {
      if (!cat || !Array.isArray(cat.questions)) return 0;
      let n = 0;
      for (let i = 0; i < cat.questions.length; i++) {
        if (this._questionNeedsVideoCutoff(cat.questions[i])) n++;
      }
      return n;
    }

    _passesStatusFilter(cat) {
      if (this._catStatusFilter === "published") return Boolean(cat.isActive && !cat.archived);
      if (this._catStatusFilter === "draft") return Boolean(!cat.isActive && !cat.archived);
      if (this._catStatusFilter === "archived") return Boolean(cat.archived);
      if (this._catStatusFilter === "needs-video-cutoff") return this._countCategoryVideosNeedingCutoff(cat) > 0;
      return true;
    }

    _getFilteredItemsForSelectedCat(cat) {
      if (!cat) return [];
      const normSearch = normalizeArabic(this._browserSearch);
      const rawSearch = String(this._browserSearch || "").trim().toLowerCase();
      const imgTypes = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);
      return (cat.questions || []).filter((q) => {
        if (!q) return false;
        if (this._browserPoints !== "all" && Number(q.points) !== Number(this._browserPoints)) return false;
        if (this._browserStatus === "active" && q.disabled) return false;
        if (this._browserStatus === "disabled" && !q.disabled) return false;
        if (this._activeGameId === "seen-jeem" && this._browserType !== "all") {
          const vt = String(q.visualType || "normal").toLowerCase();
          const hasVid = vt === "video" || Boolean(q.videoId || q.videoUrl);
          const hasImg = Boolean(q.questionImage || q.answerImage || (Array.isArray(q.images) && q.images.length > 0) || imgTypes.has(vt));
          if (this._browserType === "who-am-i" && vt !== "who-am-i") return false;
          if (this._browserType === "video" && !hasVid) return false;
          if (this._browserType === "video-needs-cutoff" && !this._questionNeedsVideoCutoff(q)) return false;
          if (this._browserType === "image" && !hasImg) return false;
          if (this._browserType === "text" && (hasVid || hasImg || vt === "who-am-i")) return false;
        }
        if (normSearch || rawSearch) {
          const answersText = Array.isArray(q.answers) ? q.answers.map((a) => a.text).join(" ") : "";
          const hay = normalizeArabic(`${q.question || ""} ${q.answer || ""} ${q.word || ""} ${q.wordA || ""} ${q.wordB || ""} ${q.label || ""} ${q.title || ""} ${q.text || ""} ${q.description || ""} ${q.hint || ""} ${answersText}`);
          const idMatch = String(q.id || "").toLowerCase().includes(rawSearch);
          if (!idMatch && (!normSearch || !hay.includes(normSearch))) return false;
        }
        return true;
      });
    }

    /* =========================================================
       التصيير الرئيسي (3 مستويات بتمرير عمودي واحد سلس)
       ========================================================= */
    _render() {
      if (!this._open || !this._el) return;
      if (!isAdmin()) {
        this.close();
        return;
      }
      this._destroyVideoPreviews();

      const game = this._getActiveGame();
      const selectedCat = this._viewLevel === "category" ? this._getSelectedCategory() : null;

      const syncPillHtml =
        this._syncState === "saving"
          ? `<span class="aqs-sync-pill is-saving">⏳ جاري الحفظ في Firebase...</span>`
          : this._syncState === "error"
            ? `<span class="aqs-sync-pill is-error">⚠️ تعذّر الحفظ الأخير</span>`
            : `<span class="aqs-sync-pill">🟢 متصل بـ Firebase</span>`;

      const breadcrumbHtml = `
        <nav class="aqs-breadcrumb" aria-label="مسار التنقل">
          <button type="button" class="aqs-crumb${this._viewLevel === "hub" ? " is-current" : ""}" data-nav-level="hub">🏠 لوحة الألعاب</button>
          ${
            this._viewLevel === "game" || this._viewLevel === "category"
              ? `<span class="aqs-crumb-sep">‹</span>
                 <button type="button" class="aqs-crumb${this._viewLevel === "game" ? " is-current" : ""}" data-nav-level="game">${game.icon} ${escapeHtml(game.shortName)}</button>`
              : ""
          }
          ${
            this._viewLevel === "category" && selectedCat
              ? `<span class="aqs-crumb-sep">‹</span>
                 <span class="aqs-crumb is-current">${escapeHtml(selectedCat.icon || "📂")} ${escapeHtml(selectedCat.name)}</span>`
              : ""
          }
        </nav>
      `;

      this._el.innerHTML = `
        <div class="aqs-page-shell">
          <header class="aqs-topbar">
            <div class="aqs-topbar-main">
              <div class="aqs-topbar-row-primary">
                <div class="aqs-topbar-brand">
                  <div class="aqs-brand-icon" aria-hidden="true">🎛️</div>
                  <h1 class="aqs-brand-title" title="استوديو إدارة محتوى تعليلة الشامل">استوديو إدارة محتوى تعليلة الشامل</h1>
                </div>
                <div class="aqs-topbar-primary-actions">
                  ${
                    this._viewLevel !== "hub"
                      ? `<button type="button" class="aqs-btn aqs-btn-back aqs-btn-xs" data-aqs-action="go-back">← رجوع</button>`
                      : ""
                  }
                  <button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="close-studio">✕ إغلاق</button>
                </div>
              </div>
              <div class="aqs-topbar-row-secondary">
                <div class="aqs-topbar-status-group">
                  ${syncPillHtml}
                  <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="refresh-fb" title="تحديث أحدث التعديلات من Firebase">🔄 تحديث</button>
                </div>
                ${breadcrumbHtml}
              </div>
            </div>
          </header>

          ${
            this._banner
              ? `<div class="aqs-banner is-${escapeHtml(this._banner.kind)}">
                  <span>${escapeHtml(this._banner.text)}</span>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    ${
                      this._needsManualRefresh
                        ? `<button type="button" class="aqs-btn aqs-btn-primary aqs-btn-xs" data-aqs-action="manual-refresh-catalog">🔄 تحديث قائمة الفئات</button>`
                        : ""
                    }
                    <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="dismiss-banner">إخفاء</button>
                  </div>
                </div>`
              : this._needsManualRefresh
                ? `<div class="aqs-banner is-info">
                    <span>✅ تم نشر التحديثات — يمكنك تحديث قائمة الفئات عند الحاجة.</span>
                    <button type="button" class="aqs-btn aqs-btn-primary aqs-btn-xs" data-aqs-action="manual-refresh-catalog">🔄 تحديث قائمة الفئات</button>
                  </div>`
                : ""
          }

          <main class="aqs-stage">
            ${
              this._viewLevel === "hub"
                ? this._renderLevel1Hub()
                : this._viewLevel === "game"
                  ? this._renderLevel2Game(game)
                  : this._renderLevel3Category(game, selectedCat)
            }
          </main>
        </div>

        ${this._importModalOpen ? this._renderSmartImportModal(game) : ""}
        ${this._catModal ? this._renderCategoryModal(game) : ""}
        ${this._previewModal ? this._renderLivePreviewModal() : ""}
        ${this._moveQModal ? this._renderMoveQuestionModal() : ""}
        ${this._parityModal ? this._renderParityModal() : ""}
      `;

      this._bindEvents();
      this._mountStudioVideoPreviews();
    }

    _mountStudioVideoPreviews() {
      const playerMod = window.AlMaidanVideoScenePlayer;
      if (!playerMod || !this._el) return;

      // 1) معاينة الفيديو التفاعلية داخل محرّر الأسئلة لضبط «توقيت التوقف قبل الجواب» بدقة
      const editorStage = this._el.querySelector("#aqs-video-preview-stage");
      if (editorStage) {
        const f = this._form || {};
        const ytId = extractYouTubeId(f.videoId || f.videoUrl);
        const rawUrl = String(f.videoUrl || "").trim();
        if (ytId || rawUrl) {
          const liveTimeEl = this._el.querySelector("#aqs-video-live-time");
          this._videoPreviewCtrl = playerMod.mount(editorStage, {
            videoType: ytId ? "youtube" : "mp4",
            videoId: ytId,
            videoUrl: rawUrl,
            videoMode: f.videoMode === "scene-question" ? "scene-question" : "complete-scene",
            startTime: Number(f.startTime) || 0,
            questionEndTime: f.questionEndTime !== "" && f.questionEndTime !== undefined ? Number(f.questionEndTime) : Number(f.endTime) || null,
            answerEndTime: f.answerEndTime !== "" && f.answerEndTime !== undefined ? Number(f.answerEndTime) : (f.revealEndTime !== "" ? Number(f.revealEndTime) : null),
            isPreview: true,
            freeScrubPreview: true,
            maxReplays: Infinity,
            autoplay: false,
            muted: false,
            onTimeUpdate: (info) => {
              if (liveTimeEl && info && Number.isFinite(info.currentTime)) {
                const secRounded = Math.round(info.currentTime * 10) / 10;
                liveTimeEl.textContent = `⏱️ اللحظة الحالية: ${playerMod.formatPreciseSeconds ? playerMod.formatPreciseSeconds(info.currentTime) : playerMod.formatSeconds(info.currentTime)} (${secRounded} ث)`;
              }
            }
          });
        }
      }

      // 2) معاينة الفيديو داخل نافذة المعاينة الحية (Live Preview Modal) بنظام المرحلتين
      const modalStage = this._el.querySelector("#aqs-modal-video-stage");
      if (modalStage && this._previewModal && this._previewModal.q) {
        const q = this._previewModal.q;
        this._modalVideoPreviewCtrl = playerMod.mount(modalStage, {
          ...q,
          isPreview: false,
          maxReplays: Infinity,
          autoplay: false,
          muted: false,
          answerRevealed: Boolean(this._previewModal.showAnswer),
          onRevealAnswerClick: () => {
            if (this._previewModal) {
              this._previewModal.showAnswer = true;
              this._render();
            }
          }
        });
      }
    }

    /* =========================================================
       المستوى 1: الواجهة الرئيسية للاستوديو — لوحة ألعاب المنصة
       ========================================================= */
    _renderLevel1Hub() {
      const ad = getAdapters();
      const sjSummary = this._gamesSummary.find((g) => g.id === "seen-jeem") || { totalCategories: 0, totalItems: 0 };
      const sjFull = ad ? ad.loadGameCatalog("seen-jeem") : { categories: [] };
      const arabPresent = ad
        ? sjFull.categories.filter((c) => ad.ARAB_COUNTRY_ID_SET.has(String(c.id || "").toLowerCase())).length
        : 0;

      const standaloneTotalCats = this._gamesSummary
        .filter((g) => ["seen-jeem", "audience-challenge", "out-of-loop", "mafia"].includes(g.id))
        .reduce((s, g) => s + g.totalCategories, 0);
      const standaloneTotalItems = this._gamesSummary
        .filter((g) => ["seen-jeem", "audience-challenge", "out-of-loop", "mafia"].includes(g.id))
        .reduce((s, g) => s + g.totalItems, 0);

      const cardsHtml = this._gamesSummary
        .map(
          (g) => `
            <article class="aqs-game-card" style="--aqs-game-accent:${escapeHtml(g.color)};" data-open-game="${escapeHtml(g.id)}">
              <div class="aqs-game-card-head">
                <div class="aqs-game-card-icon">${g.icon}</div>
                <div class="aqs-game-card-titles">
                  <h3>${escapeHtml(g.name)}</h3>
                  <code class="aqs-game-file-tag">${escapeHtml(g.exportFile)}</code>
                </div>
              </div>
              <p class="aqs-game-card-desc">${escapeHtml(g.description)}</p>
              <div class="aqs-game-card-stats">
                <span class="aqs-stat-chip">📂 <strong>${g.totalCategories.toLocaleString("ar-EG")}</strong> فئة</span>
                <span class="aqs-stat-chip">❓ <strong>${g.totalItems.toLocaleString("ar-EG")}</strong> ${escapeHtml(g.itemPlural)}</span>
              </div>
              <div class="aqs-game-card-actions" data-stop-prop="1">
                <button type="button" class="aqs-btn aqs-btn-primary" data-open-game="${escapeHtml(g.id)}">📂 فتح وإدارة الفئات</button>
                <button type="button" class="aqs-btn aqs-btn-emerald aqs-btn-xs" data-export-game="${escapeHtml(g.id)}" title="تنزيل ${escapeHtml(g.exportFile)}">💾 JSON</button>
              </div>
            </article>
          `
        )
        .join("");

      return `
        <section class="aqs-hub-hero">
          <div class="aqs-hub-hero-text">
            <h2>🎮 لوحة إدارة جميع ألعاب منصة تعليلة</h2>
            <p>اختر أي لعبة أدناه لإدارة فئاتها وأسئلتها، أو تنزيل ملفها بصيغة JSON، أو رفع تحديثات جديدة بالدمج الذكي الفوري في Firebase.</p>
            <div class="aqs-hub-kpis">
              <span class="aqs-stat-chip">🎮 <strong>${this._gamesSummary.length}</strong> ألعاب وأوضاع</span>
              <span class="aqs-stat-chip">📂 إجمالي فئات المنصة: <strong>${standaloneTotalCats.toLocaleString("ar-EG")}</strong></span>
              <span class="aqs-stat-chip">❓ إجمالي العناصر: <strong>${standaloneTotalItems.toLocaleString("ar-EG")}</strong></span>
              <span class="aqs-stat-chip${arabPresent === 22 ? " is-ok" : " is-warn"}">🗺️ الدول العربية: <strong>${arabPresent}/22</strong></span>
            </div>
          </div>
          <div class="aqs-hub-hero-actions">
            <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="new-category">➕ إنشاء فئة جديدة</button>
            <button type="button" class="aqs-btn aqs-btn-emerald" data-aqs-action="export-master">💾 تنزيل النسخة الشاملة الكاملة</button>
            <button type="button" class="aqs-btn aqs-btn-gold" data-aqs-action="parity-check">🔍 فحص التطابق الشامل</button>
          </div>
        </section>

        <section class="aqs-games-grid" aria-label="قائمة ألعاب المنصة">
          ${cardsHtml}
        </section>
      `;
    }

    /* =========================================================
       المستوى 2: لوحة اللعبة المختارة (شريط الأدوات + قائمة الفئات)
       ========================================================= */
    _renderLevel2Game(game) {
      const ad = getAdapters();
      const totalCats = this._catalog.length;
      const totalItems = this._catalog.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
      const normSearch = normalizeArabic(this._catSearch);
      const rawSearch = String(this._catSearch || "").trim().toLowerCase();

      const publishedCount = this._catalog.filter((c) => c.isActive && !c.archived).length;
      const draftCount = this._catalog.filter((c) => !c.isActive && !c.archived).length;
      const archivedCount = this._catalog.filter((c) => c.archived).length;
      const needsVideoCutoffCatsCount =
        game.id === "seen-jeem"
          ? this._catalog.filter((c) => this._countCategoryVideosNeedingCutoff(c) > 0).length
          : 0;
      const needsVideoCutoffQsTotal =
        game.id === "seen-jeem"
          ? this._catalog.reduce((s, c) => s + this._countCategoryVideosNeedingCutoff(c), 0)
          : 0;
      const nonPublishedCount = archivedCount + draftCount;
      const visibleCatIdsInOrder = [];

      // تنظيف المعرّفات المحددة غير الموجودة في الكتالوج الحالي
      const knownIds = new Set(this._catalog.map((c) => c.id));
      Array.from(this._selectedCatIds).forEach((id) => {
        if (!knownIds.has(id)) this._selectedCatIds.delete(id);
      });

      let groupFilterHtml = "";
      let bodyHtml = "";
      let visibleCatsCount = 0;

      if (game.usesGroups && ad) {
        const allGroups = this._getAllPlatformGroups();
        const statusMatched = this._catalog.filter((c) => this._passesStatusFilter(c));
        const groupCounts = new Map();
        allGroups.forEach((g) => groupCounts.set(g.id, 0));
        statusMatched.forEach((c) => {
          const eg = this._getEffectiveGroupId(c);
          groupCounts.set(eg, (groupCounts.get(eg) || 0) + 1);
        });

        const quickGroups = allGroups.filter(
          (g) => g.alwaysShow || g.isCustomGroup || (groupCounts.get(g.id) || 0) > 0 || this._catGroupFilter === g.id
        );

        groupFilterHtml = `
          <div class="aqs-group-filter-bar" role="region" aria-label="فلتر المجموعات الرئيسية">
            <button type="button" class="aqs-grp-chip${this._catGroupFilter === "all" ? " active" : ""}" data-group-filter="all">
              <span>✨ الكل</span>
              <span class="aqs-grp-chip-cnt">${statusMatched.length}</span>
            </button>
            ${quickGroups
              .map((grp) => {
                const cnt = groupCounts.get(grp.id) || 0;
                return `
                  <button type="button" class="aqs-grp-chip${this._catGroupFilter === grp.id ? " active" : ""}${grp.isFallback ? " is-fallback" : ""}" data-group-filter="${grp.id}">
                    <span>${grp.icon} ${escapeHtml(grp.label)}</span>
                    <span class="aqs-grp-chip-cnt">${cnt}</span>
                  </button>
                `;
              })
              .join("")}
          </div>
        `;

        const visibleGroups = allGroups.filter((grp) => {
          if (this._catGroupFilter !== "all") return grp.id === this._catGroupFilter;
          return grp.alwaysShow || grp.isCustomGroup || (groupCounts.get(grp.id) || 0) > 0;
        });

        if (!this._groupsCollapseInitialized && visibleGroups.length > 1) {
          this._groupsCollapseInitialized = true;
          visibleGroups.slice(1).forEach((g) => this._collapsedGroups.add(g.id));
        }

        bodyHtml = visibleGroups
          .map((grp) => {
            const cats = this._getOrderedCategoriesForGroup(grp.id).filter((cat) => {
              if (!this._passesStatusFilter(cat)) return false;
              if (normSearch || rawSearch) {
                const hay = normalizeArabic(`${cat.name || ""} ${cat.description || ""} ${grp.label || ""} ${cat._rawGroup || ""}`);
                const idHay = `${String(cat.id || "").toLowerCase()} ${grp.id} ${String(cat._rawGroup || "").toLowerCase()}`;
                if ((!normSearch || !hay.includes(normSearch)) && !idHay.includes(rawSearch)) return false;
              }
              return true;
            });

            if ((normSearch || this._catStatusFilter !== "all") && this._catGroupFilter === "all" && cats.length === 0) return "";
            visibleCatsCount += cats.length;
            cats.forEach((c) => visibleCatIdsInOrder.push(c.id));
            const isCollapsed = !normSearch && this._catGroupFilter === "all" && this._collapsedGroups.has(grp.id);

            return `
              <section class="aqs-group-section${grp.isFallback ? " is-fallback-group" : ""}">
                <div class="aqs-group-header" data-toggle-group="${grp.id}" role="button" tabindex="0">
                  <span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span>${grp.icon} ${escapeHtml(grp.label)}</span>
                    ${grp.isCustomGroup ? `<span class="aqs-badge aqs-badge-pub">مجموعة مخصّصة</span>` : ""}
                  </span>
                  <span style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;" data-stop-prop="1">
                    ${grp.isCustomGroup ? `<button type="button" class="aqs-btn aqs-btn-primary aqs-btn-xs" data-new-subcat-in-group="${escapeHtml(grp.id)}" title="إضافة فئة فرعية داخل هذه المجموعة">➕ فئة فرعية</button>` : ""}
                    ${grp.isCustomGroup && cats.length === 0 ? `<button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-delete-custom-group="${escapeHtml(grp.id)}" title="حذف المجموعة المخصّصة الفارغة">🗑️</button>` : ""}
                    <span class="aqs-group-count" data-toggle-group="${grp.id}">${cats.length} فئة ${isCollapsed ? "◀" : "▼"}</span>
                  </span>
                </div>
                ${
                  isCollapsed
                    ? ""
                    : `<div class="aqs-cat-grid">
                        ${cats.map((cat, idx) => this._renderCategoryCard(cat, idx, cats.length, game)).join("") || `<div class="aqs-hint-note" style="padding:10px;">لا توجد فئات هنا بعد — اضغط «➕ إنشاء فئة جديدة» لإضافة أول فئة فرعية.</div>`}
                      </div>`
                }
              </section>
            `;
          })
          .join("");
      } else {
        const filtered = this._catalog.filter((cat) => {
          if (!this._passesStatusFilter(cat)) return false;
          if (normSearch || rawSearch) {
            const hay = normalizeArabic(`${cat.name || ""} ${cat.description || ""}`);
            if ((!normSearch || !hay.includes(normSearch)) && !String(cat.id || "").toLowerCase().includes(rawSearch)) return false;
          }
          return true;
        });
        visibleCatsCount = filtered.length;
        filtered.forEach((c) => visibleCatIdsInOrder.push(c.id));
        bodyHtml =
          filtered.length > 0
            ? `<div class="aqs-cat-grid">${filtered.map((cat, idx) => this._renderCategoryCard(cat, idx, filtered.length, game)).join("")}</div>`
            : `<div class="aqs-panel" style="text-align:center;">لا توجد فئات مطابقة حالياً — يمكنك إنشاء فئة جديدة أو رفع ملف JSON.</div>`;
      }

      const arabChipHtml =
        game.id === "seen-jeem" && ad
          ? (() => {
              const arabCnt = this._catalog.filter((c) => ad.ARAB_COUNTRY_ID_SET.has(String(c.id || "").toLowerCase())).length;
              return `<span class="aqs-stat-chip${arabCnt === 22 ? " is-ok" : " is-warn"}">🗺️ الدول العربية: <strong>${arabCnt}/22</strong></span>`;
            })()
          : "";

      const selectedCount = this._selectedCatIds.size;
      const allArchivedEmergency = totalCats > 0 && publishedCount === 0 && nonPublishedCount > 0;
      const studioRecoveryHtml =
        nonPublishedCount > 0
          ? `<div class="aqs-banner ${allArchivedEmergency ? "is-error" : "is-warning"}" style="margin:0 0 12px;">
               <span>${
                 allArchivedEmergency
                   ? `🚨 جميع الفئات (${nonPublishedCount}) مؤرشفة/مخفية حالياً (منشورة: 0) — جميع الـ ${totalItems.toLocaleString("ar-EG")} ${escapeHtml(game.itemLabel)} سليمة ولم تُحذف!`
                   : `📦 توجد ${archivedCount} فئة مؤرشفة${draftCount > 0 ? ` و ${draftCount} مسودة` : ""} — يمكنك استعادتها ونشرها دفعة واحدة أو تعديلها مباشرة.`
               }</span>
               <button type="button" class="aqs-btn aqs-btn-emerald aqs-btn-xs" data-aqs-action="restore-all-archived" ${this._syncState === "saving" ? "disabled" : ""}>
                 ♻️ إظهار ونشر جميع الفئات (${nonPublishedCount})
               </button>
             </div>`
          : "";

      const studioBulkBarHtml = `
        <div class="aqs-bulk-bar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="select-visible-cats" data-visible-count="${visibleCatIdsInOrder.length}">
              ☑️ تحديد المعروض (${visibleCatIdsInOrder.length})
            </button>
            ${selectedCount > 0 ? `<button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="clear-selected-cats">✕ إلغاء التحديد (${selectedCount})</button>` : ""}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="aqs-btn aqs-btn-emerald aqs-btn-xs" data-aqs-action="bulk-publish-cats" ${selectedCount === 0 || this._syncState === "saving" ? "disabled" : ""}>
              ✅ إظهار/نشر المحددة (${selectedCount})
            </button>
            <button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="bulk-archive-cats" ${selectedCount === 0 || this._syncState === "saving" ? "disabled" : ""}>
              📦 إخفاء/أرشفة المحددة (${selectedCount})
            </button>
          </div>
        </div>
      `;

      return `
        ${studioRecoveryHtml}
        <section class="aqs-game-toolbar-card" style="--aqs-game-accent:${escapeHtml(game.color)};">
          <div class="aqs-game-toolbar-head">
            <div class="aqs-game-toolbar-title">
              <span class="aqs-game-toolbar-icon">${game.icon}</span>
              <div>
                <h2>${escapeHtml(game.name)}</h2>
                <div class="aqs-hub-kpis">
                  <span class="aqs-stat-chip">📂 <strong>${totalCats.toLocaleString("ar-EG")}</strong> فئة ${visibleCatsCount !== totalCats ? `(يُعرض ${visibleCatsCount})` : ""}</span>
                  <span class="aqs-stat-chip">❓ <strong>${totalItems.toLocaleString("ar-EG")}</strong> ${escapeHtml(game.itemPlural)}</span>
                  ${arabChipHtml}
                </div>
              </div>
            </div>
            <div class="aqs-game-toolbar-actions">
              ${game.id !== "mafia" ? `<button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="new-category">➕ إنشاء فئة جديدة</button>` : ""}
              <button type="button" class="aqs-btn aqs-btn-emerald" data-export-game="${escapeHtml(game.id)}">💾 تنزيل ملف الأسئلة (.json)</button>
              <button type="button" class="aqs-btn aqs-btn-gold" data-aqs-action="open-smart-import">📤 رفع وتحديث ملف (.json)</button>
              ${game.id === "seen-jeem" ? `<button type="button" class="aqs-btn" data-aqs-action="parity-check">🔍 فحص التطابق</button>` : ""}
            </div>
          </div>

          <div class="aqs-game-filters-row">
            <input type="search" id="aqs-cat-search-input" class="aqs-input" placeholder="🔍 ابحث باسم الفئة أو المعرّف (مثال: saudi_arabia أو كرة القدم)..." value="${escapeHtml(this._catSearch)}" />
            <div class="aqs-filter-pills">
              <button type="button" class="aqs-pill${this._catStatusFilter === "all" ? " active" : ""}" data-cat-filter="all">الكل (${totalCats})</button>
              <button type="button" class="aqs-pill${this._catStatusFilter === "published" ? " active" : ""}" data-cat-filter="published">منشورة (${publishedCount})</button>
              <button type="button" class="aqs-pill${this._catStatusFilter === "draft" ? " active" : ""}" data-cat-filter="draft">مسودات (${draftCount})</button>
              <button type="button" class="aqs-pill${this._catStatusFilter === "archived" ? " active" : ""}" data-cat-filter="archived">أرشيف (${archivedCount})</button>
              ${
                game.id === "seen-jeem"
                  ? `<button type="button" class="aqs-pill${this._catStatusFilter === "needs-video-cutoff" ? " active" : ""}" data-cat-filter="needs-video-cutoff" title="الفئات التي تحتوي على أسئلة فيديو بدون توقيت توقف قبل الجواب">🎬 بحاجة لضبط التوقف (${needsVideoCutoffQsTotal} سؤال / ${needsVideoCutoffCatsCount} فئة)</button>`
                  : ""
              }
              ${game.usesGroups ? `<button type="button" class="aqs-pill" data-aqs-action="toggle-all-groups">📁 طي / فتح الكل</button>` : ""}
            </div>
          </div>

          ${studioBulkBarHtml}
          ${groupFilterHtml}
        </section>

        <section class="aqs-categories-body">
          ${bodyHtml || `<div class="aqs-panel" style="text-align:center;">لا توجد فئات مطابقة للبحث أو الفلتر الحالي.</div>`}
        </section>
      `;
    }

    _renderCategoryCard(cat, idx, totalInGroup, game) {
      const ad = getAdapters();
      const qs = Array.isArray(cat.questions) ? cat.questions : [];
      const h = game.storageKind === "per-question" ? (cat._health || (ad && ad.computeCategoryHealth(cat))) : null;
      const statusBadge = cat.archived
        ? `<span class="aqs-badge aqs-badge-archived">مؤرشفة</span>`
        : !cat.isActive
          ? `<span class="aqs-badge aqs-badge-draft">مسودة</span>`
          : `<span class="aqs-badge aqs-badge-pub">منشورة</span>`;
      const whoAmIBadge = h && h.isWhoAmI ? `<span class="aqs-badge aqs-badge-whoami">🕵️ 600</span>` : "";

      let healthBarHtml = "";
      if (h) {
        const totalActive = Math.max(1, h.active);
        const w200 = Math.round((h.p200 / totalActive) * 100);
        const w400 = Math.round((h.p400 / totalActive) * 100);
        const w600 = Math.round((h.p600 / totalActive) * 100);
        healthBarHtml = `
          <div class="aqs-health-bar-wrap">
            <div class="aqs-health-track">
              <div class="aqs-health-seg-200" style="width:${w200}%"></div>
              <div class="aqs-health-seg-400" style="width:${w400}%"></div>
              <div class="aqs-health-seg-600" style="width:${w600}%"></div>
            </div>
            <div class="aqs-health-meta">
              <div class="aqs-health-tiers">
                <span class="aqs-t200">200:${h.p200}</span>
                <span class="aqs-t400">400:${h.p400}</span>
                <span class="aqs-t600">600:${h.p600}</span>
              </div>
              <code class="aqs-cat-id-tag">${escapeHtml(cat.id)}</code>
            </div>
          </div>
        `;
      } else {
        healthBarHtml = `
          <div class="aqs-health-meta" style="margin-top:6px;">
            <span class="aqs-hint-note">${escapeHtml(String(cat.description || "").slice(0, 65))}</span>
            <code class="aqs-cat-id-tag">${escapeHtml(cat.id)}</code>
          </div>
        `;
      }

      const allGroups = this._getAllPlatformGroups();
      const moveSelectHtml =
        game.usesGroups && ad
          ? `<select class="aqs-cat-move-select" data-move-cat-group="${escapeHtml(cat.id)}" title="نقل الفئة لمجموعة رئيسية أخرى">
              ${allGroups.map((g) => `<option value="${g.id}"${g.id === this._getEffectiveGroupId(cat) ? " selected" : ""}>${g.icon} ${escapeHtml(g.label)}</option>`).join("")}
            </select>`
          : `<span class="aqs-hint-note" style="flex:1;min-width:0;">اضغط لفتح وإدارة العناصر</span>`;

      const isSelected = this._selectedCatIds.has(cat.id);
      const isVisible = Boolean(cat.isActive && !cat.archived);
      const catPaths =
        cat.paths && cat.paths.dataFile
          ? cat.paths
          : ad && typeof ad.buildStandardCategoryPaths === "function"
            ? ad.buildStandardCategoryPaths(game.id, cat.id)
            : { dataFile: `data/seen-jeem/categories/${cat.id}.json`, coverPath: `/images/categories/${cat.id}.webp`, assetsPath: `/assets/${cat.id}/` };

      return `
        <article class="aqs-cat-card${!cat.isActive ? " is-draft" : ""}${isSelected ? " is-selected" : ""}" data-open-cat="${escapeHtml(cat.id)}">
          <div class="aqs-cat-top">
            <label class="aqs-cat-select-wrap" data-stop-prop="1" title="تحديد الفئة للإجراء الجماعي">
              <input type="checkbox" class="aqs-cat-select-chk" data-select-cat="${escapeHtml(cat.id)}"${isSelected ? " checked" : ""} />
            </label>
            <img class="aqs-cat-thumb" src="${escapeHtml(cat.coverPhoto || DEFAULT_COVER)}" alt="" loading="lazy" decoding="async" width="60" height="40" onerror="this.src='${DEFAULT_COVER}'" />
            <div class="aqs-cat-info">
              <div class="aqs-cat-name-row">
                <span>${escapeHtml(cat.icon || game.icon || "🎯")}</span>
                <span class="aqs-cat-name" title="${escapeHtml(cat.name)}">${escapeHtml(cat.name)}</span>
                ${whoAmIBadge}
                ${statusBadge}
              </div>
              <div class="aqs-health-meta">
                <span><strong>${qs.length}</strong> ${escapeHtml(game.itemLabel)}${h && h.disabled > 0 ? ` (${h.disabled} معطّل)` : ""}</span>
                ${h ? `<span>${h.imgCount > 0 ? `🖼️${h.imgCount} ` : ""}${h.vidCount > 0 ? `🎬${h.vidCount} ` : ""}${h.audCount > 0 ? `🎵${h.audCount}` : ""}</span>` : ""}
              </div>
            </div>
          </div>

          ${healthBarHtml}

          <div class="aqs-cat-paths-box" data-stop-prop="1">
            <div class="aqs-path-row">
              <span>📄</span>
              <code class="aqs-path-code" title="${escapeHtml(catPaths.dataFile)}">${escapeHtml(catPaths.dataFile)}</code>
              <button type="button" class="aqs-btn aqs-btn-xs" style="padding:2px 7px;font-size:0.68rem;" data-copy-path="${escapeHtml(catPaths.dataFile)}" data-copy-label="مسار ملف JSON" title="نسخ مسار الملف">📋 نسخ</button>
            </div>
          </div>

          <div class="aqs-cat-quick-actions" data-stop-prop="1">
            ${moveSelectHtml}
            <div class="aqs-cat-actions-btns">
              <button type="button" class="aqs-btn aqs-btn-xs ${isVisible ? "aqs-btn-emerald" : "aqs-btn-gold"}" data-toggle-cat-vis="${escapeHtml(cat.id)}" title="${isVisible ? "إخفاء وأرشفة الفئة عن اللاعبين" : "إظهار ونشر الفئة للاعبين فوراً"}">
                ${isVisible ? "🟢 ظاهرة" : "📦 مخفية"}
              </button>
              ${game.id !== "mafia" ? `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-reorder-cat="${escapeHtml(cat.id)}" data-dir="-1" title="لأعلى" ${idx === 0 ? "disabled" : ""}>↑</button>` : ""}
              ${game.id !== "mafia" ? `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-reorder-cat="${escapeHtml(cat.id)}" data-dir="1" title="لأسفل" ${idx === totalInGroup - 1 ? "disabled" : ""}>↓</button>` : ""}
              ${game.id !== "mafia" ? `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-edit-cat="${escapeHtml(cat.id)}" title="تعديل بيانات وغلاف الفئة">⚙️</button>` : ""}
            </div>
          </div>
          <div class="aqs-cat-quick-actions" style="margin-top:6px;padding-top:6px;" data-stop-prop="1">
            <button type="button" class="aqs-btn aqs-btn-primary aqs-btn-xs" style="flex:1 1 110px;justify-content:center;" data-open-cat-builder="${escapeHtml(cat.id)}" title="إدارة وإضافة أسئلة يدوياً لهذه الفئة">
              📝 أسئلة يدوية
            </button>
            <button type="button" class="aqs-btn aqs-btn-gold aqs-btn-xs" style="flex:1 1 110px;justify-content:center;" data-import-for-cat="${escapeHtml(cat.id)}" title="رفع ملف JSON جاهز لتعبئة/دمج هذه الفئة فقط">
              📤 رفع JSON للفئة
            </button>
            <button type="button" class="aqs-btn aqs-btn-emerald aqs-btn-xs" style="flex:1 1 110px;justify-content:center;" data-export-cat="${escapeHtml(cat.id)}" title="تنزيل ملف ${escapeHtml(cat.id)}.json">
              ⬇️ تنزيل JSON
            </button>
          </div>
        </article>
      `;
    }

    /* =========================================================
       المستوى 3: إدارة أسئلة/عناصر الفئة المختارة بكامل الشاشة
       ========================================================= */
    _renderLevel3Category(game, cat) {
      if (!cat) {
        return `<div class="aqs-panel">لم يتم العثور على الفئة المطلوبة. <button type="button" class="aqs-btn aqs-btn-primary" data-nav-level="game">العودة لقائمة الفئات</button></div>`;
      }
      const ad = getAdapters();
      const grp = game.usesGroups && ad ? this._getAllPlatformGroupMap().get(this._getEffectiveGroupId(cat)) : null;
      const h = game.storageKind === "per-question" ? (cat._health || (ad && ad.computeCategoryHealth(cat))) : null;
      const catPaths =
        cat.paths && cat.paths.dataFile
          ? cat.paths
          : ad && typeof ad.buildStandardCategoryPaths === "function"
            ? ad.buildStandardCategoryPaths(game.id, cat.id)
            : { dataFile: `data/seen-jeem/categories/${cat.id}.json`, coverPath: `/images/categories/${cat.id}.webp`, assetsPath: `/assets/${cat.id}/` };

      return `
        <section class="aqs-cat-hero-card">
          <div class="aqs-cat-hero-info">
            <img class="aqs-cat-hero-cover" src="${escapeHtml(cat.coverPhoto || DEFAULT_COVER)}" alt="" onerror="this.src='${DEFAULT_COVER}'" />
            <div style="min-width:0;flex:1;">
              <h2 class="aqs-cat-hero-title">
                <span>${escapeHtml(cat.icon || game.icon || "🎯")}</span>
                <span>${escapeHtml(cat.name)}</span>
                <span class="aqs-badge ${cat.archived ? "aqs-badge-archived" : cat.isActive ? "aqs-badge-pub" : "aqs-badge-draft"}">${cat.archived ? "مؤرشفة (مخفية عن اللاعبين)" : cat.isActive ? "منشورة" : "مسودة"}</span>
              </h2>
              <div class="aqs-cat-hero-stats">
                <span>${game.icon} ${escapeHtml(game.shortName)}</span>
                ${grp ? `<span>• ${grp.icon} ${escapeHtml(grp.label)}</span>` : ""}
                <span>• <code>${escapeHtml(cat.id)}</code></span>
                <span>• <strong>${(cat.questions || []).length}</strong> ${escapeHtml(game.itemPlural)}</span>
                ${h ? `<span>• <strong class="aqs-t200">200:${h.p200}</strong> / <strong class="aqs-t400">400:${h.p400}</strong> / <strong class="aqs-t600">600:${h.p600}</strong></span>` : ""}
              </div>
            </div>
          </div>
          <div class="aqs-cat-hero-actions">
            <button type="button" class="aqs-btn aqs-btn-primary aqs-btn-xs" data-aqs-action="new-item-tab">📝 إدارة وإضافة أسئلة يدوياً</button>
            <button type="button" class="aqs-btn aqs-btn-gold aqs-btn-xs" data-import-for-cat="${escapeHtml(cat.id)}">📤 رفع ملف أسئلة لهذه الفئة</button>
            <button type="button" class="aqs-btn aqs-btn-emerald aqs-btn-xs" data-export-cat="${escapeHtml(cat.id)}">⬇️ تنزيل ${escapeHtml(cat.id)}.json</button>
            ${game.id !== "mafia" ? `<button type="button" class="aqs-btn aqs-btn-xs" data-edit-cat="${escapeHtml(cat.id)}">⚙️ تعديل الفئة والغلاف</button>` : ""}
            <button type="button" class="aqs-btn ${cat.isActive && !cat.archived ? "aqs-btn-danger" : "aqs-btn-emerald"} aqs-btn-xs" data-toggle-cat-vis="${escapeHtml(cat.id)}">
              ${cat.isActive && !cat.archived ? "📦 إخفاء/أرشفة الفئة" : "♻️ إظهار ونشر الفئة للاعبين"}
            </button>
          </div>
          <div class="aqs-cat-paths-box" style="width:100%;">
            <div class="aqs-path-row">
              <span>📄 ملف البيانات:</span>
              <code class="aqs-path-code">${escapeHtml(catPaths.dataFile)}</code>
              <button type="button" class="aqs-btn aqs-btn-xs" style="padding:2px 8px;font-size:0.7rem;" data-copy-path="${escapeHtml(catPaths.dataFile)}" data-copy-label="مسار ملف البيانات">📋 نسخ المسار</button>
            </div>
            <div class="aqs-path-row">
              <span>🖼️ مسار الغلاف:</span>
              <code class="aqs-path-code">${escapeHtml(catPaths.coverPath)}</code>
              <button type="button" class="aqs-btn aqs-btn-xs" style="padding:2px 8px;font-size:0.7rem;" data-copy-path="${escapeHtml(catPaths.coverPath)}" data-copy-label="مسار الغلاف">📋 نسخ</button>
            </div>
            <div class="aqs-path-row">
              <span>🗂️ مجلد الأصول:</span>
              <code class="aqs-path-code">${escapeHtml(catPaths.assetsPath)}</code>
              <button type="button" class="aqs-btn aqs-btn-xs" style="padding:2px 8px;font-size:0.7rem;" data-copy-path="${escapeHtml(catPaths.assetsPath)}" data-copy-label="مسار مجلد الأصول">📋 نسخ</button>
            </div>
          </div>
        </section>

        <nav class="aqs-workspace-tabs" role="tablist">
          <button type="button" class="aqs-tab-btn${this._activeTab === "browser" ? " active" : ""}" data-tab="browser">
            📋 عرض وإدارة العناصر (${(cat.questions || []).length})
          </button>
          <button type="button" class="aqs-tab-btn${this._activeTab === "builder" ? " active" : ""}" data-tab="builder">
            ${this._editingItemId ? `✏️ تعديل عنصر (${escapeHtml(this._editingItemId)})` : `➕ إضافة ${escapeHtml(game.itemLabel)} جديد`}
          </button>
        </nav>

        <div class="aqs-level3-body">
          ${this._activeTab === "builder" ? this._renderItemEditor(game, cat) : this._renderItemsBrowser(game, cat)}
        </div>
      `;
    }

    _renderItemsBrowser(game, cat) {
      const items = this._getFilteredItemsForSelectedCat(cat);
      const visible = items.slice(0, this._browserLimit);
      const needsCutoffInCat = game.id === "seen-jeem" ? this._countCategoryVideosNeedingCutoff(cat) : 0;

      return `
        <div class="aqs-panel">
          <div class="aqs-browser-toolbar">
            <input type="search" id="aqs-browser-search" class="aqs-input" style="flex:1;min-width:200px;" placeholder="🔍 ابحث داخل عناصر «${escapeHtml(cat.name)}»..." value="${escapeHtml(this._browserSearch)}" />
            ${
              game.storageKind === "per-question"
                ? `<select class="aqs-select" style="width:auto;" id="aqs-browser-points">
                    <option value="all"${this._browserPoints === "all" ? " selected" : ""}>كل النقاط</option>
                    <option value="200"${this._browserPoints === "200" ? " selected" : ""}>200</option>
                    <option value="400"${this._browserPoints === "400" ? " selected" : ""}>400</option>
                    <option value="600"${this._browserPoints === "600" ? " selected" : ""}>600</option>
                  </select>`
                : ""
            }
            ${
              game.id === "seen-jeem"
                ? `<select class="aqs-select" style="width:auto;" id="aqs-browser-type">
                    <option value="all"${this._browserType === "all" ? " selected" : ""}>كل الأنواع</option>
                    <option value="text"${this._browserType === "text" ? " selected" : ""}>📝 نصي</option>
                    <option value="image"${this._browserType === "image" ? " selected" : ""}>🖼️ صور</option>
                    <option value="video"${this._browserType === "video" ? " selected" : ""}>🎬 فيديو</option>
                    <option value="video-needs-cutoff"${this._browserType === "video-needs-cutoff" ? " selected" : ""}>🎬 بحاجة لضبط التوقف (${needsCutoffInCat})</option>
                    <option value="who-am-i"${this._browserType === "who-am-i" ? " selected" : ""}>🕵️ من أنا؟</option>
                  </select>
                  <button type="button" class="aqs-btn aqs-btn-xs${this._browserType === "video-needs-cutoff" ? " aqs-btn-gold" : ""}" data-aqs-action="toggle-video-needs-cutoff" title="تصفية أسئلة الفيديو التي لم يُضبط لها questionEndTime بعد">🎬 بحاجة لضبط التوقف (${needsCutoffInCat})</button>`
                : ""
            }
            <button type="button" class="aqs-btn aqs-btn-primary aqs-btn-xs" data-aqs-action="new-item-tab">➕ إضافة جديد</button>
          </div>

          <div class="aqs-hint-note" style="margin-bottom:10px;">
            النتائج: <strong>${items.length}</strong> عنصر ${items.length > visible.length ? `(يُعرض أول ${visible.length})` : ""}
          </div>

          <div class="aqs-q-list">
            ${
              visible.length === 0
                ? (cat.questions || []).length === 0
                  ? `<div style="text-align:center;padding:24px 14px;border:1px dashed rgba(56,189,248,0.35);border-radius:12px;background:rgba(15,23,42,0.5);">
                      <div style="font-size:1.5rem;margin-bottom:6px;">📂✨</div>
                      <div style="font-weight:800;color:#f8fafc;margin-bottom:4px;">الفئة الفارغة «${escapeHtml(cat.name)}» جاهزة الآن للبناء!</div>
                      <div class="aqs-hint-note" style="margin-bottom:14px;">يمكنك البدء بتعبئتها بإحدى الطريقتين فوراً أو تنزيل ملفها الفارغ <code>${escapeHtml(cat.id)}.json</code>:</div>
                      <div style="display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;">
                        <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="new-item-tab">📝 إدارة وإضافة أسئلة يدوياً</button>
                        <button type="button" class="aqs-btn aqs-btn-gold" data-import-for-cat="${escapeHtml(cat.id)}">📤 رفع ملف أسئلة لهذه الفئة (.json)</button>
                        <button type="button" class="aqs-btn aqs-btn-emerald" data-export-cat="${escapeHtml(cat.id)}">⬇️ تنزيل ملف ${escapeHtml(cat.id)}.json الفارغ</button>
                      </div>
                    </div>`
                  : `<div class="aqs-hint-note" style="text-align:center;padding:24px;">لا توجد عناصر مطابقة للبحث أو الفلتر الحالي.</div>`
                : visible.map((item) => this._renderItemRow(game, cat, item)).join("")
            }
          </div>

          ${
            items.length > visible.length
              ? `<div style="text-align:center;margin-top:14px;">
                  <button type="button" class="aqs-btn" data-aqs-action="load-more-q">عرض المزيد (${items.length - visible.length} متبقي)</button>
                </div>`
              : ""
          }
        </div>
      `;
    }

    _renderItemRow(game, cat, item) {
      if (game.id === "out-of-loop") {
        const isPair = cat.id === "bs_undercover_pairs";
        return `
          <article class="aqs-q-row">
            <div class="aqs-q-row-head">
              <div class="aqs-q-badges">
                <span class="aqs-badge aqs-badge-pub">${isPair ? "🎭 زوج متخفّي" : "🕵️ كلمة سرية"}</span>
                <code style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(item.id)}</code>
              </div>
              <div class="aqs-q-actions">
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-q-edit="${escapeHtml(item.id)}">✏️ تعديل</button>
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-q-del="${escapeHtml(item.id)}">🗑️</button>
              </div>
            </div>
            <div class="aqs-q-text">${isPair ? `${escapeHtml(item.wordA)} ↔ ${escapeHtml(item.wordB)}` : escapeHtml(item.word)}</div>
          </article>
        `;
      }

      if (game.id === "audience-challenge") {
        const ans = Array.isArray(item.answers) ? item.answers : [];
        const sumPts = ans.reduce((s, a) => s + (Number(a.points) || 0), 0);
        return `
          <article class="aqs-q-row">
            <div class="aqs-q-row-head">
              <div class="aqs-q-badges">
                <span class="aqs-badge" style="background:rgba(245,158,11,0.2);color:#fde68a;">${ans.length} إجابات • مجموع ${sumPts}</span>
                <code style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(item.id)}</code>
              </div>
              <div class="aqs-q-actions">
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-q-edit="${escapeHtml(item.id)}">✏️ تعديل</button>
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-q-del="${escapeHtml(item.id)}">🗑️</button>
              </div>
            </div>
            <div class="aqs-q-text">${escapeHtml(item.question)}</div>
            <div class="aqs-feud-answers-pills">
              ${ans.map((a) => `<span class="aqs-feud-pill">${escapeHtml(a.text)} <strong>(${a.points})</strong></span>`).join("")}
            </div>
          </article>
        `;
      }

      if (game.id === "mafia") {
        const isRole = cat.id === "mafia_roles";
        return `
          <article class="aqs-q-row">
            <div class="aqs-q-row-head">
              <div class="aqs-q-badges">
                <span class="aqs-badge aqs-badge-whoami">${isRole ? escapeHtml(item.team || "citizens") : escapeHtml(item.phase || "night")}</span>
                <code style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(item.id)}</code>
              </div>
              <div class="aqs-q-actions">
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-q-edit="${escapeHtml(item.id)}">✏️ تعديل</button>
                <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-q-del="${escapeHtml(item.id)}">🗑️</button>
              </div>
            </div>
            <div class="aqs-q-text">${isRole ? `${escapeHtml(item.icon || "🎭")} ${escapeHtml(item.label)}` : escapeHtml(item.title)}</div>
            <div class="aqs-hint-note">${escapeHtml(isRole ? item.description : item.text)}</div>
          </article>
        `;
      }

      const vt = String(item.visualType || "normal").toLowerCase();
      return `
        <article class="aqs-q-row${item.disabled ? " is-disabled" : ""}">
          <div class="aqs-q-row-head">
            <div class="aqs-q-badges">
              <span class="aqs-badge" style="background:rgba(56,189,248,0.18);color:#7dd3fc;">${Number(item.points) || 200} نقطة</span>
              <code style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(item.id)}</code>
              ${vt !== "normal" ? `<span class="aqs-badge aqs-badge-whoami">${escapeHtml(vt)}</span>` : ""}
              ${item.questionImage ? `<span class="aqs-badge aqs-badge-pub">🖼️ صورة</span>` : ""}
              ${
                item.videoId || item.videoUrl
                  ? this._questionNeedsVideoCutoff(item)
                    ? `<span class="aqs-badge aqs-badge-draft">🎬 فيديو • ⚠️ بحاجة لضبط التوقف</span>`
                    : `<span class="aqs-badge aqs-badge-pub">🎬 فيديو • 🔒 توقف ${escapeHtml(item.questionEndTime !== undefined ? item.questionEndTime : item.stopBeforeAnswer)}ث</span>`
                  : ""
              }
              ${item.audioUrl ? `<span class="aqs-badge aqs-badge-pub">🎵 صوت</span>` : ""}
              ${Array.isArray(item.options) && item.options.length > 0 ? `<span class="aqs-badge aqs-badge-pub">🏁 ${item.options.length} خيارات</span>` : ""}
              ${item.disabled ? `<span class="aqs-badge aqs-badge-archived">⏸️ معطّل</span>` : ""}
            </div>
            <div class="aqs-q-actions">
              <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-q-edit="${escapeHtml(item.id)}">✏️ تعديل</button>
              <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-gold" data-q-preview="${escapeHtml(item.id)}">👁️ معاينة</button>
              <button type="button" class="aqs-btn aqs-btn-xs" data-q-move="${escapeHtml(item.id)}">📦 نقل</button>
              <button type="button" class="aqs-btn aqs-btn-xs" data-q-toggle="${escapeHtml(item.id)}">${item.disabled ? "▶️ تفعيل" : "⏸️ تعطيل"}</button>
              <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-q-del="${escapeHtml(item.id)}">🗑️</button>
            </div>
          </div>
          <div class="aqs-q-text">${escapeHtml(item.question)}</div>
          ${vt === "who-am-i" && Array.isArray(item.clues) && item.clues.length > 0 ? `<div class="aqs-hint-note">🕵️ التلميحات: ${item.clues.map((c, i) => `[${i + 1}] ${escapeHtml(c)}`).join(" • ")}</div>` : ""}
          <div class="aqs-q-answer">✅ الإجابة: ${escapeHtml(item.answer)}</div>
        </article>
      `;
    }

    /* =========================================================
       محرّر العناصر المخصّص لبنية كل لعبة في المستوى 3
       ========================================================= */
    _renderItemEditor(game, cat) {
      const f = this._form;
      const tpl = this._template;
      const validation = this._validateForm(cat);

      const templateBarHtml =
        game.id === "seen-jeem"
          ? `<div class="aqs-template-bar">
              ${SEEN_JEEM_TEMPLATES.map(
                (t) => `
                  <button type="button" class="aqs-tpl-card${tpl === t.id ? " active" : ""}" data-select-tpl="${t.id}">
                    <span class="aqs-tpl-icon">${t.icon}</span>
                    <span>${escapeHtml(t.label)}<span class="aqs-tpl-sub">${escapeHtml(t.sub)}</span></span>
                  </button>
                `
              ).join("")}
            </div>`
          : "";

      let validatorHtml = "";
      if (validation.errors.length > 0 && (f.question || f.answer || f.word || f.wordA || f.roleLabel || f.scenarioTitle || this._editingItemId)) {
        validatorHtml = `<div class="aqs-validator-box is-error"><strong>⛔ حقول مطلوبة:</strong><br/>${validation.errors.map(escapeHtml).join("<br/>")}</div>`;
      } else if (validation.warnings.length > 0) {
        validatorHtml = `
          <div class="aqs-validator-box is-warn">
            <strong>⚠️ تنبيه:</strong> ${validation.warnings.map(escapeHtml).join(" • ")}
            ${
              tpl !== "feud"
                ? `<label style="display:flex;align-items:center;gap:6px;margin-top:6px;cursor:pointer;">
                    <input type="checkbox" id="aqs-ignore-dup-chk"${this._forceIgnoreDupWarning ? " checked" : ""} />
                    <span>تجاهل التحذير والمتابعة بالحفظ</span>
                  </label>`
                : ""
            }
          </div>
        `;
      } else if (validation.ok) {
        validatorHtml = `<div class="aqs-validator-box is-ok">✅ البيانات مكتملة وجاهزة للحفظ الفوري في Firebase.</div>`;
      }

      let fieldsHtml = "";
      if (tpl === "bara-word") {
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title"><span>🕵️ كلمة سرية لفئة «${escapeHtml(cat.name)}»</span></div>
            <div class="aqs-field">
              <label class="aqs-label">الكلمة السرية ${this._editingItemId ? "*" : "(أو استخدم الإضافة الجماعية أدناه)"}</label>
              <input type="text" class="aqs-input" data-form-field="word" placeholder="مثال: منسف" value="${escapeHtml(f.word)}" />
            </div>
            ${
              !this._editingItemId
                ? `<div class="aqs-field" style="margin-bottom:0;">
                    <label class="aqs-label">إضافة عدة كلمات دفعة واحدة (سطر لكل كلمة — اختياري)</label>
                    <textarea class="aqs-textarea" data-form-field="bulkWordsText" placeholder="مقلوبة&#10;شاورما&#10;فلافل">${escapeHtml(f.bulkWordsText)}</textarea>
                  </div>`
                : ""
            }
          </div>
        `;
      } else if (tpl === "bara-pair") {
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title"><span>🎭 زوج كلمات لطور الكلمة المزدوجة (Undercover)</span></div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">الكلمة الأولى — للأغلبية (wordA) *</label>
                <input type="text" class="aqs-input" data-form-field="wordA" placeholder="مثال: شاي" value="${escapeHtml(f.wordA)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الكلمة الثانية — للمتخفّي (wordB) *</label>
                <input type="text" class="aqs-input" data-form-field="wordB" placeholder="مثال: قهوة" value="${escapeHtml(f.wordB)}" />
              </div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">معرّف الفئة المرتبطة (مثال: bs_food / bs_drinks)</label>
              <input type="text" class="aqs-input" data-form-field="pairCategoryId" value="${escapeHtml(f.pairCategoryId)}" />
            </div>
          </div>
        `;
      } else if (tpl === "feud") {
        const answers = Array.isArray(f.feudAnswers) ? f.feudAnswers : [];
        const sumPts = answers.reduce((s, a) => s + (Number(a.points) || 0), 0);
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>👨‍👩‍👧‍👦 سؤال «تحدي الجمهور» وإجابات الاستطلاع</span>
              <span class="aqs-badge ${sumPts === 100 ? "aqs-badge-pub" : "aqs-badge-draft"}">مجموع النقاط: ${sumPts} / 100</span>
            </div>
            <div class="aqs-field">
              <label class="aqs-label">نص السؤال الموجّه للجمهور *</label>
              <textarea class="aqs-textarea" data-form-field="question" placeholder="مثال: اذكر شيئاً تفعله فور استيقاظك من النوم؟">${escapeHtml(f.question)}</textarea>
            </div>
            <div class="aqs-label" style="margin-bottom:8px;">
              <span>إجابات الجمهور (${answers.length})</span>
              <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="add-feud-ans">+ إضافة إجابة</button>
            </div>
            ${answers
              .map(
                (a, idx) => `
                  <div class="aqs-feud-row">
                    <input type="text" class="aqs-input" data-feud-idx="${idx}" data-feud-key="text" placeholder="الإجابة #${idx + 1}" value="${escapeHtml(a.text)}" />
                    <input type="number" class="aqs-input aqs-feud-pts-in" data-feud-idx="${idx}" data-feud-key="points" min="1" max="100" value="${escapeHtml(a.points)}" title="النقاط" />
                    <input type="text" class="aqs-input" data-feud-idx="${idx}" data-feud-key="aliases" placeholder="مرادفات (بفاصلة)..." value="${escapeHtml(a.aliases)}" />
                    ${answers.length > 2 ? `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-del-feud-idx="${idx}">✕</button>` : ""}
                  </div>
                `
              )
              .join("")}
          </div>
        `;
      } else if (tpl === "mafia-role") {
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title"><span>🕵️‍♂️ دور في لعبة المافيا</span></div>
            <div class="aqs-grid-3">
              <div class="aqs-field">
                <label class="aqs-label">اسم الدور *</label>
                <input type="text" class="aqs-input" data-form-field="roleLabel" value="${escapeHtml(f.roleLabel)}" placeholder="مثال: القنّاص" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الأيقونة</label>
                <input type="text" class="aqs-input" data-form-field="roleIcon" value="${escapeHtml(f.roleIcon)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الفريق</label>
                <select class="aqs-select" data-form-field="roleTeam">
                  <option value="citizens"${f.roleTeam === "citizens" ? " selected" : ""}>🏘️ فريق المواطنين</option>
                  <option value="mafia"${f.roleTeam === "mafia" ? " selected" : ""}>🕵️ فريق المافيا</option>
                  <option value="jester"${f.roleTeam === "jester" ? " selected" : ""}>🃏 فريق مستقل (المهرج)</option>
                </select>
              </div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">وصف الدور وقدرته السرية</label>
              <textarea class="aqs-textarea" data-form-field="roleDescription">${escapeHtml(f.roleDescription)}</textarea>
            </div>
          </div>
        `;
      } else if (tpl === "mafia-scenario") {
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title"><span>🎙️ سيناريو الراوي الآلي (المافيا)</span></div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">عنوان السيناريو *</label>
                <input type="text" class="aqs-input" data-form-field="scenarioTitle" value="${escapeHtml(f.scenarioTitle)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">المرحلة</label>
                <select class="aqs-select" data-form-field="scenarioPhase">
                  <option value="night"${f.scenarioPhase === "night" ? " selected" : ""}>🌙 الليل (night)</option>
                  <option value="dawn"${f.scenarioPhase === "dawn" ? " selected" : ""}>🌅 الفجر (dawn)</option>
                  <option value="day"${f.scenarioPhase === "day" ? " selected" : ""}>☀️ النهار والنقاش (day)</option>
                </select>
              </div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">نص الراوي *</label>
              <textarea class="aqs-textarea" data-form-field="scenarioText">${escapeHtml(f.scenarioText)}</textarea>
            </div>
          </div>
        `;
      } else if (tpl === "who-am-i") {
        const pen = Math.max(1, Number(f.cluePenalty) || 150);
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>🕵️ قالب «من أنا؟» — تحدي الـ 600 نقطة</span>
              <span class="aqs-badge aqs-badge-whoami">600 ← ${Math.max(0, 600 - pen)} ← ${Math.max(0, 600 - pen * 2)} ← ${Math.max(0, 600 - pen * 3)}</span>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">قيمة الخصم لكل تلميح (cluePenalty)</label>
                <input type="number" class="aqs-input" data-form-field="cluePenalty" min="25" max="500" step="25" value="${escapeHtml(f.cluePenalty)}" />
              </div>
              <div class="aqs-field">
                <label class="aqs-label">الإجابة الصحيحة *</label>
                <input type="text" class="aqs-input" data-form-field="answer" value="${escapeHtml(f.answer)}" />
              </div>
            </div>
            <div class="aqs-field">
              <label class="aqs-label">السؤال الأساسي (بقيمة 600 نقطة) *</label>
              <textarea class="aqs-textarea" data-form-field="question">${escapeHtml(f.question)}</textarea>
            </div>
            <div class="aqs-grid-3">
              <div class="aqs-field"><label class="aqs-label">تلميح 1 *</label><textarea class="aqs-textarea" data-clue-idx="0">${escapeHtml((f.clues && f.clues[0]) || "")}</textarea></div>
              <div class="aqs-field"><label class="aqs-label">تلميح 2 *</label><textarea class="aqs-textarea" data-clue-idx="1">${escapeHtml((f.clues && f.clues[1]) || "")}</textarea></div>
              <div class="aqs-field"><label class="aqs-label">تلميح 3 *</label><textarea class="aqs-textarea" data-clue-idx="2">${escapeHtml((f.clues && f.clues[2]) || "")}</textarea></div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">الشرح (اختياري)</label>
              <input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" />
            </div>
          </div>
          ${this._renderOptionalMediaSection(cat)}
        `;
      } else if (tpl === "charades") {
        const activeSub = f.charadesType === "__custom__" ? f.charadesCustomType : f.charadesType;
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>🎭 قالب «من غير كلام»</span>
              <span class="aqs-badge aqs-badge-pub">${formatArabicWordCount(countArabicWords(f.answer))}</span>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field">
                <label class="aqs-label">التصنيف الفرعي</label>
                <select class="aqs-select" data-form-field="charadesType">
                  ${CHARADES_TYPES.map((ct) => `<option value="${escapeHtml(ct)}"${f.charadesType === ct ? " selected" : ""}>${escapeHtml(ct)}</option>`).join("")}
                  <option value="__custom__"${f.charadesType === "__custom__" ? " selected" : ""}>✏️ تصنيف مخصص...</option>
                </select>
              </div>
              <div class="aqs-field"><label class="aqs-label">النقاط</label>${this._renderPointsButtons(f.points)}</div>
            </div>
            ${f.charadesType === "__custom__" ? `<div class="aqs-field"><label class="aqs-label">اسم التصنيف المخصص</label><input type="text" class="aqs-input" data-form-field="charadesCustomType" value="${escapeHtml(f.charadesCustomType)}" /></div>` : ""}
            <div class="aqs-field">
              <label class="aqs-label">الإجابة المطلوب تمثيلها *</label>
              <input type="text" class="aqs-input" data-form-field="answer" value="${escapeHtml(f.answer)}" />
            </div>
            <div class="aqs-field">
              <label class="aqs-label">صياغة السؤال التلقائية</label>
              <div class="aqs-charades-generated" id="aqs-charades-preview">${escapeHtml(buildCharadesQuestionText(activeSub, f.answer))}</div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;">
              <label class="aqs-label">فكرة التمثيل للممثّل (اختياري)</label>
              <input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" />
            </div>
          </div>
        `;
      } else if (tpl === "video") {
        const ytId = extractYouTubeId(f.videoId || f.videoUrl);
        const hasVideoSrc = Boolean(ytId || String(f.videoUrl || "").trim());
        const qEndVal = f.questionEndTime !== undefined && f.questionEndTime !== "" ? f.questionEndTime : f.endTime;
        const aEndVal = f.answerEndTime !== undefined && f.answerEndTime !== "" ? f.answerEndTime : f.revealEndTime;
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title"><span>🎬 مشهد فيديو (نظام المرحلتين Zero-Leak)</span>${ytId ? `<span class="aqs-badge aqs-badge-pub">✅ يوتيوب: ${escapeHtml(ytId)}</span>` : hasVideoSrc ? `<span class="aqs-badge aqs-badge-pub">✅ ملف MP4</span>` : ""}</div>
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">رابط الفيديو (يوتيوب أو MP4) *</label><input type="text" class="aqs-input" data-form-field="videoUrl" value="${escapeHtml(f.videoUrl || f.videoId)}" placeholder="https://youtube.com/watch?v=... أو رابط MP4" /></div>
              <div class="aqs-field"><label class="aqs-label">نمط المشهد</label><select class="aqs-select" data-form-field="videoMode"><option value="complete-scene"${f.videoMode === "complete-scene" ? " selected" : ""}>أكمل المشهد</option><option value="scene-question"${f.videoMode === "scene-question" ? " selected" : ""}>سؤال على المشهد</option></select></div>
            </div>
            <div class="aqs-grid-3">
              <div class="aqs-field"><label class="aqs-label">بداية المشهد — startTime (ث)</label><input type="number" class="aqs-input" data-form-field="startTime" min="0" step="0.5" value="${escapeHtml(f.startTime)}" /></div>
              <div class="aqs-field">
                <label class="aqs-label" for="aqs-question-end-time-input">🔒 توقيت التوقف قبل الجواب (بالثواني) *</label>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <input type="number" id="aqs-question-end-time-input" class="aqs-input" style="flex:1 1 90px;min-width:80px;" data-form-field="questionEndTime" min="0.5" step="0.5" value="${escapeHtml(qEndVal)}" placeholder="مثال: 14.5" />
                  <button type="button" class="aqs-btn aqs-btn-gold aqs-btn-xs" data-aqs-action="set-question-end-now" title="تعيين نقطة التوقف من اللحظة الحالية في المعاينة">⏱️ تعيين من اللحظة الحالية</button>
                </div>
              </div>
              <div class="aqs-field"><label class="aqs-label">نهاية مشهد الجواب — answerEndTime (ث، اختياري)</label><input type="number" class="aqs-input" data-form-field="answerEndTime" min="1" step="0.5" value="${escapeHtml(aEndVal)}" placeholder="اتركه فارغاً للتشغيل للنهاية" /></div>
            </div>
            ${
              hasVideoSrc
                ? `<div class="aqs-media-preview-box" style="margin-bottom:12px;padding:10px;">
                     <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                       <span id="aqs-video-live-time" class="aqs-badge aqs-badge-draft" style="font-variant-numeric:tabular-nums;">⏱️ اللحظة الحالية: 0:00.0 (0 ث)</span>
                       <div style="display:flex;gap:6px;flex-wrap:wrap;">
                         <button type="button" class="aqs-btn aqs-btn-gold aqs-btn-xs" data-aqs-action="set-question-end-now">⏱️ تعيين من اللحظة الحالية</button>
                         <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="test-video-lock">🔒 اختبار التوقف قبل الجواب</button>
                         <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="test-video-reveal">▶ معاينة مشهد الجواب</button>
                       </div>
                     </div>
                     <div id="aqs-video-preview-stage" class="video-scene-stage"></div>
                     <div id="aqs-video-stop-feedback" class="aqs-hint-note" style="margin-top:6px;">شغّل الفيديو أو اسحب الشريط للحظة التي تسبق كشف الإجابة مباشرة، ثم اضغط «تعيين من اللحظة الحالية».</div>
                   </div>`
                : ""
            }
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">نص السؤال *</label><textarea class="aqs-textarea" data-form-field="question">${escapeHtml(f.question)}</textarea></div>
              <div class="aqs-field"><label class="aqs-label">الإجابة الصحيحة *</label><textarea class="aqs-textarea" data-form-field="answer">${escapeHtml(f.answer)}</textarea></div>
            </div>
            <div class="aqs-grid-3">
              <div class="aqs-field"><label class="aqs-label">النقاط</label>${this._renderPointsButtons(f.points)}</div>
              <div class="aqs-field"><label class="aqs-label">التلميح</label><input type="text" class="aqs-input" data-form-field="hint" value="${escapeHtml(f.hint)}" /></div>
              <div class="aqs-field"><label class="aqs-label">الشرح</label><input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" /></div>
            </div>
          </div>
        `;
      } else if (tpl === "audio") {
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title"><span>🎵 مقطع «تحدي الصوت»</span></div>
            <div class="aqs-grid-3">
              <div class="aqs-field" style="grid-column:span 2;"><label class="aqs-label">رابط الملف الصوتي (audioUrl) *</label><input type="text" class="aqs-input" data-form-field="audioUrl" placeholder="https://... أو audio/..." value="${escapeHtml(f.audioUrl)}" /></div>
              <div class="aqs-field"><label class="aqs-label">النقاط</label>${this._renderPointsButtons(f.points)}</div>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">بداية التشغيل (ث)</label><input type="number" class="aqs-input" data-form-field="audioStart" min="0" value="${escapeHtml(f.audioStart)}" /></div>
              <div class="aqs-field"><label class="aqs-label">نهاية التشغيل (ث — اختياري)</label><input type="number" class="aqs-input" data-form-field="audioEnd" min="0" value="${escapeHtml(f.audioEnd)}" /></div>
            </div>
            ${f.audioUrl ? `<div style="margin-bottom:12px;"><audio controls src="${escapeHtml(f.audioUrl)}" style="width:100%;"></audio></div>` : ""}
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">نص السؤال *</label><input type="text" class="aqs-input" data-form-field="question" value="${escapeHtml(f.question || "استمع للمقطع الصوتي وحدّد الإجابة")}" /></div>
              <div class="aqs-field"><label class="aqs-label">الإجابة الصحيحة *</label><input type="text" class="aqs-input" data-form-field="answer" value="${escapeHtml(f.answer)}" /></div>
            </div>
            <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">الشرح (اختياري)</label><input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" /></div>
          </div>
        `;
      } else if (tpl === "visual") {
        const sub = f.visualSubtype || "blur";
        const isMulti = sub === "multi-image" || sub === "spot-diff";
        const imgs = Array.isArray(f.images) && f.images.length >= 2 ? f.images : ["", ""];
        const previewStyle = this._visualCompareRaw
          ? ""
          : sub === "blur"
            ? `filter:blur(${Math.max(4, Math.min(24, Number(f.blurLevel) || 12))}px);`
            : sub === "zoom"
              ? `transform:scale(${Number(f.zoomLevel) || 3.5});transform-origin:${escapeHtml(f.zoomOrigin || "center")};`
              : "";
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>👁️ قالب الصور البصرية</span>
              <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="toggle-visual-raw">${this._visualCompareRaw ? "إظهار التأثير" : "مقارنة بدون تأثير"}</button>
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">نوع التأثير</label><select class="aqs-select" data-form-field="visualSubtype">${VISUAL_SUBTYPES.map((vs) => `<option value="${vs.id}"${sub === vs.id ? " selected" : ""}>${escapeHtml(vs.label)}</option>`).join("")}</select></div>
              <div class="aqs-field"><label class="aqs-label">النقاط</label>${this._renderPointsButtons(f.points)}</div>
            </div>
            ${
              !isMulti
                ? `<div class="aqs-grid-2">
                    <div class="aqs-field"><label class="aqs-label">صورة السؤال *</label><div style="display:flex;gap:6px;"><input type="text" class="aqs-input" data-form-field="questionImage" value="${escapeHtml(f.questionImage)}" /><label class="aqs-btn aqs-btn-primary" style="cursor:pointer;">📤<input type="file" accept="image/*" hidden data-upload-target="questionImage" /></label></div></div>
                    <div class="aqs-field"><label class="aqs-label">صورة الإجابة (اختياري)</label><div style="display:flex;gap:6px;"><input type="text" class="aqs-input" data-form-field="answerImage" value="${escapeHtml(f.answerImage)}" /><label class="aqs-btn" style="cursor:pointer;">📤<input type="file" accept="image/*" hidden data-upload-target="answerImage" /></label></div></div>
                  </div>`
                : `<div class="aqs-field"><div class="aqs-label"><span>الصور (${imgs.length})</span><button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="add-multi-img">+ صورة</button></div>${imgs.map((u, idx) => `<div style="display:flex;gap:6px;margin-bottom:6px;"><input type="text" class="aqs-input" data-multi-img-idx="${idx}" value="${escapeHtml(u)}" /><label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">📤<input type="file" accept="image/*" hidden data-upload-multi-idx="${idx}" /></label>${imgs.length > 2 ? `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-danger" data-del-multi-idx="${idx}">✕</button>` : ""}</div>`).join("")}</div>`
            }
            ${
              sub === "blur"
                ? `<div class="aqs-field"><label class="aqs-label">شدة التغبيش: <strong>${f.blurLevel}px</strong></label><input type="range" min="4" max="24" step="1" value="${escapeHtml(f.blurLevel)}" data-form-field="blurLevel" /></div>`
                : sub === "zoom"
                  ? `<div class="aqs-grid-2"><div class="aqs-field"><label class="aqs-label">نسبة التقريب: <strong>${f.zoomLevel}×</strong></label><input type="range" min="1.5" max="6" step="0.2" value="${escapeHtml(f.zoomLevel)}" data-form-field="zoomLevel" /></div><div class="aqs-field"><label class="aqs-label">المركز</label><div class="aqs-zoom-origin-grid">${ZOOM_ORIGINS.map((zo) => `<button type="button" class="aqs-origin-dot${f.zoomOrigin === zo.value ? " active" : ""}" data-zoom-origin="${zo.value}">${zo.label}</button>`).join("")}</div></div></div>`
                  : sub === "memory"
                    ? `<div class="aqs-field"><label class="aqs-label">مدة الذاكرة: <strong>${f.memorySeconds}ث</strong></label><input type="range" min="3" max="15" step="1" value="${escapeHtml(f.memorySeconds)}" data-form-field="memorySeconds" /></div>`
                    : ""
            }
            ${!isMulti && f.questionImage ? `<div class="aqs-media-preview-box" style="margin-bottom:12px;"><img src="${escapeHtml(f.questionImage)}" alt="" style="${previewStyle}" /></div>` : ""}
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">نص السؤال *</label><textarea class="aqs-textarea" data-form-field="question">${escapeHtml(f.question)}</textarea></div>
              <div class="aqs-field"><label class="aqs-label">الإجابة الصحيحة *</label><textarea class="aqs-textarea" data-form-field="answer">${escapeHtml(f.answer)}</textarea></div>
            </div>
          </div>
        `;
      } else {
        // standard / lightning / tournament
        const opts = Array.isArray(f.options) && f.options.length === 4 ? f.options : ["", "", "", ""];
        fieldsHtml = `
          <div class="aqs-panel">
            <div class="aqs-panel-title">
              <span>${tpl === "tournament" ? "🏁 سؤال سباق «تحدي الكل / البطولة»" : tpl === "lightning" ? "⚡ سؤال سريع لـ «جولة البرق»" : "📝 سؤال ثقافي قياسي"}</span>
              ${this._editingItemId ? `<span class="aqs-badge aqs-badge-draft">تعديل: ${escapeHtml(this._editingItemId)}</span>` : ""}
            </div>
            <div class="aqs-grid-2">
              <div class="aqs-field"><label class="aqs-label">النقاط *</label>${this._renderPointsButtons(f.points)}</div>
              <div class="aqs-field"><label class="aqs-label">معرّف السؤال (اختياري)</label><input type="text" class="aqs-input" data-form-field="id" value="${escapeHtml(f.id)}" ${this._editingItemId ? "disabled" : ""} /></div>
            </div>
            <div class="aqs-field"><label class="aqs-label">نص السؤال *</label><textarea class="aqs-textarea" data-form-field="question">${escapeHtml(f.question)}</textarea></div>
            <div class="aqs-field"><label class="aqs-label">الإجابة الصحيحة *</label><input type="text" class="aqs-input" data-form-field="answer" value="${escapeHtml(f.answer)}" /></div>
            ${
              tpl === "tournament"
                ? `<div class="aqs-field">
                    <label class="aqs-label">خيارات الاختيار من متعدد الـ 4 (اختياري — يُولَّد تلقائياً من الفئة إن تُركت فارغة)</label>
                    <div class="aqs-grid-2">
                      ${opts.map((o, idx) => `<input type="text" class="aqs-input" data-opt-idx="${idx}" placeholder="خيار ${idx + 1}" value="${escapeHtml(o)}" />`).join("")}
                    </div>
                  </div>`
                : ""
            }
            <div class="aqs-grid-2">
              <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">التلميح (اختياري)</label><input type="text" class="aqs-input" data-form-field="hint" value="${escapeHtml(f.hint)}" /></div>
              <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">الشرح (اختياري)</label><input type="text" class="aqs-input" data-form-field="explanation" value="${escapeHtml(f.explanation)}" /></div>
            </div>
          </div>
          ${game.id === "seen-jeem" ? this._renderOptionalMediaSection(cat) : ""}
        `;
      }

      return `
        ${templateBarHtml}
        ${validatorHtml}
        ${fieldsHtml}
        <div class="aqs-editor-actions">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="save-item" ${this._syncState === "saving" ? "disabled" : ""}>
              ${this._editingItemId ? "💾 حفظ التعديل فوراً في Firebase" : "🚀 حفظ ونشر فوراً في Firebase"}
            </button>
            ${game.storageKind === "per-question" ? `<button type="button" class="aqs-btn aqs-btn-gold" data-aqs-action="preview-form">👁️ معاينة اللاعب</button>` : ""}
          </div>
          <button type="button" class="aqs-btn" data-aqs-action="reset-form">${this._editingItemId ? "إلغاء التعديل" : "🧹 تفريغ الحقول"}</button>
        </div>
      `;
    }

    _renderPointsButtons(currentPts) {
      return `
        <div class="aqs-points-group">
          ${[200, 400, 600]
            .map((p) => `<button type="button" class="aqs-pts-btn p${p}${Number(currentPts) === p ? " active" : ""}" data-set-points="${p}">${p}</button>`)
            .join("")}
        </div>
      `;
    }

    _renderOptionalMediaSection(cat) {
      const f = this._form;
      const ytId = extractYouTubeId(f.videoId || f.videoUrl);
      return `
        <div class="aqs-panel">
          <div class="aqs-panel-title">
            <span>🖼️🎬 وسائط اختيارية (صورة أو فيديو يوتيوب)</span>
            <button type="button" class="aqs-btn aqs-btn-xs" data-aqs-action="toggle-opt-media">${this._attachMediaOpen ? "إخفاء ▲" : "إرفاق صورة / فيديو ▼"}</button>
          </div>
          ${
            this._attachMediaOpen
              ? `<div class="aqs-grid-2">
                  <div class="aqs-field"><label class="aqs-label">صورة السؤال</label><div style="display:flex;gap:6px;"><input type="text" class="aqs-input" data-form-field="questionImage" value="${escapeHtml(f.questionImage)}" /><label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">📤<input type="file" accept="image/*" hidden data-upload-target="questionImage" /></label></div></div>
                  <div class="aqs-field"><label class="aqs-label">صورة الإجابة</label><div style="display:flex;gap:6px;"><input type="text" class="aqs-input" data-form-field="answerImage" value="${escapeHtml(f.answerImage)}" /><label class="aqs-btn aqs-btn-xs" style="cursor:pointer;">📤<input type="file" accept="image/*" hidden data-upload-target="answerImage" /></label></div></div>
                </div>
                <div class="aqs-grid-3">
                  <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">رابط فيديو (يوتيوب أو MP4)</label><input type="text" class="aqs-input" data-form-field="videoUrl" value="${escapeHtml(f.videoUrl || f.videoId)}" /></div>
                  <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">البداية (ث)</label><input type="number" class="aqs-input" data-form-field="startTime" min="0" step="0.5" value="${escapeHtml(f.startTime)}" /></div>
                  <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">توقيت التوقف قبل الجواب (بالثواني)</label><input type="number" id="aqs-question-end-time-input" class="aqs-input" data-form-field="questionEndTime" min="0.5" step="0.5" value="${escapeHtml(f.questionEndTime !== undefined && f.questionEndTime !== "" ? f.questionEndTime : f.endTime)}" /></div>
                </div>
                ${
                  ytId || String(f.videoUrl || "").trim()
                    ? `<div style="margin-top:10px;">
                         <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                           <span id="aqs-video-live-time" class="aqs-badge aqs-badge-pub">🎬 تم ربط الفيديو — ⏱️ 0:00.0</span>
                           <button type="button" class="aqs-btn aqs-btn-gold aqs-btn-xs" data-aqs-action="set-question-end-now">⏱️ تعيين من اللحظة الحالية</button>
                         </div>
                         <div id="aqs-video-preview-stage" class="video-scene-stage"></div>
                         <div id="aqs-video-stop-feedback" class="aqs-hint-note" style="margin-top:4px;"></div>
                       </div>`
                    : ""
                }`
              : `<div class="aqs-hint-note">يمكنك إرفاق صورة أو مقطع فيديو يوتيوب داخل «${escapeHtml(cat ? cat.name : "")}».</div>`
          }
        </div>
      `;
    }

    /* =========================================================
       النوافذ المنبثقة: الدمج الذكي / تعديل الفئة / المعاينة / التطابق
       ========================================================= */
    _renderSmartImportModal(game) {
      const a = this._importAnalysis;
      const meta = this._uploadedFileMeta;
      const lockedTargetCat = this._importTargetCatId
        ? this._catalog.find((c) => c.id === this._importTargetCatId) || null
        : null;
      const skippedDisplayCount = a
        ? Number(
            a.skippedIdenticalCount !== undefined
              ? a.skippedIdenticalCount
              : a.skippedIdenticalItems && a.skippedIdenticalItems.length
                ? a.skippedIdenticalItems.length
                : 0
          )
        : 0;
      return `
        <div class="aqs-modal-backdrop" data-close-modal="import">
          <div class="aqs-modal-card aqs-parity-card" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>${
                lockedTargetCat
                  ? `📤 رفع ملف أسئلة لفئة «${escapeHtml(lockedTargetCat.name)}» فقط`
                  : `📤 رفع وتحديث بالدمج الذكي — ${game.icon} ${escapeHtml(game.name)}`
              }</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="import" ${this._isUploading ? "disabled" : ""}>✕ إغلاق</button>
            </div>
            <div class="aqs-modal-body">
              ${
                lockedTargetCat
                  ? `<div class="aqs-validator-box is-ok" style="margin-top:0;">
                       🛡️ <strong>استيراد مقفول لفئة واحدة فقط:</strong> سيتم تعبئة/دمج الأسئلة داخل فئة <strong>${escapeHtml(lockedTargetCat.icon || "📂")} ${escapeHtml(lockedTargetCat.name)}</strong> (<code>${escapeHtml(lockedTargetCat.id)}</code>) فقط — يمكنك رفع ملف الفئة <code>${escapeHtml(lockedTargetCat.id)}.json</code> أو مصفوفة أسئلة <code>[...]</code> دون المساس بأي فئة أخرى في المنصة.
                     </div>`
                  : `<p class="aqs-hint-note" style="margin-top:0;">
                       اختر ملف <code>.json</code> أو <code>.js</code> (مثل <code>${escapeHtml(game.exportFile)}</code> أو فئة جديدة أو تعديلات على أسئلة قديمة) أو الصق النص أدناه.
                       سيُضيف المحرّك الجديد ويحدّث المعدّل ويتخطى المتطابق تلقائياً دون مسح الأسئلة القديمة.
                     </p>`
              }

              <div class="aqs-import-file-row">
                <label class="aqs-btn aqs-btn-primary" style="cursor:pointer;">
                  📂 اختيار ملف من الجهاز (.json / .js)
                  <input type="file" accept=".json,.js,application/json,text/javascript" hidden id="aqs-smart-file-input" ${this._isUploading ? "disabled" : ""} />
                </label>
                ${meta ? `<span class="aqs-badge aqs-badge-pub">📄 ${escapeHtml(meta.name)} (${escapeHtml(meta.sizeMB)} MB)</span>` : ""}
              </div>

              ${
                meta
                  ? `<div class="aqs-file-preview-card" style="margin-top:10px;">
                      <div class="aqs-file-preview-head">
                        <div class="aqs-file-preview-info">
                          <strong>📄 ${escapeHtml(meta.name)}</strong>
                          <span class="aqs-badge aqs-badge-pub">📦 ${escapeHtml(meta.sizeMB)} MB</span>
                          <span class="aqs-hint-note" style="margin:0;">محفوظ بالذاكرة خارج DOM لحماية المتصفح من التجمّد</span>
                        </div>
                        <button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="clear-uploaded-file" ${this._isUploading ? "disabled" : ""}>
                          ✕ إلغاء الملف والعودة للصق اليدوي
                        </button>
                      </div>
                      <pre class="aqs-file-preview-snippet" dir="ltr">${escapeHtml(meta.previewText)}${meta.truncated ? "\n... (يتم عرض أول 500 حرف فقط كمعاينة خفيفة)" : ""}</pre>
                    </div>`
                  : `<div class="aqs-field" style="margin-top:10px;">
                      <textarea id="aqs-smart-import-ta" class="aqs-textarea" style="min-height:150px;direction:ltr;text-align:left;font-family:monospace;font-size:0.8rem;" placeholder='{"categories": [{"id": "...", "name": "...", "questions": [...]}]}'>${escapeHtml(this._importManualText)}</textarea>
                    </div>`
              }

              <button type="button" class="aqs-btn aqs-btn-primary" style="margin-top:10px;" data-aqs-action="analyze-smart-import" ${this._isUploading ? "disabled" : ""}>🔍 فحص ومعاينة الفروقات قبل الدمج</button>

              ${
                this._importProgress
                  ? `<div style="margin-top:12px;">
                      <div id="aqs-smart-import-lbl" class="aqs-hint-note">${escapeHtml(this._importProgress.label)}</div>
                      <div class="aqs-progress-track"><div id="aqs-smart-import-bar" class="aqs-progress-fill" style="width:${this._importProgress.percent}%"></div></div>
                    </div>`
                  : ""
              }

              ${
                a
                  ? `<div class="aqs-panel" style="margin-top:14px;margin-bottom:0;background:rgba(9,15,31,0.9);">
                      <div class="aqs-panel-title"><span>📊 تقرير المعاينة قبل الدمج (Smart Upsert Diff)</span></div>
                      <div class="aqs-parity-metrics">
                        <div class="aqs-parity-stat">
                          <span class="aqs-parity-stat-label">فئات جديدة / محدّثة</span>
                          <strong style="color:#38bdf8;">+${a.newCategories.length} / ✏️ ${a.updatedCategories.length}</strong>
                          <span class="aqs-hint-note">إجمالي بالملف: ${a.totalIncomingCategories}</span>
                        </div>
                        <div class="aqs-parity-stat">
                          <span class="aqs-parity-stat-label">عناصر جديدة ستُضاف</span>
                          <strong style="color:#4ade80;">+${a.addedItems.length.toLocaleString("ar-EG")}</strong>
                          <span class="aqs-hint-note">تُضاف دون مسح القديم</span>
                        </div>
                        <div class="aqs-parity-stat">
                          <span class="aqs-parity-stat-label">عناصر قديمة ستُحدّث</span>
                          <strong style="color:#fbbf24;">✏️ ${a.updatedItems.length.toLocaleString("ar-EG")}</strong>
                          <span class="aqs-hint-note">بنفس المعرّف id</span>
                        </div>
                        <div class="aqs-parity-stat">
                          <span class="aqs-parity-stat-label">متطابقة (سيتم تخطيها)</span>
                          <strong style="color:#94a3b8;">⏭️ ${skippedDisplayCount.toLocaleString("ar-EG")}</strong>
                          <span class="aqs-hint-note">منع التكرار والرفع الزائد</span>
                        </div>
                      </div>

                      ${
                        a.invalidRows.length > 0
                          ? `<div class="aqs-validator-box is-error" style="margin-top:10px;">
                              <strong>❌ ملاحظات بنية (${a.invalidRows.length}):</strong><br/>
                              ${a.invalidRows.slice(0, 6).map(escapeHtml).join("<br/>")}
                            </div>`
                          : ""
                      }

                      ${
                        a.isSingleCategoryUpload && a.singleCategorySummary
                          ? `<div class="aqs-validator-box is-ok" style="margin-top:12px;">
                               <strong>🛡️ تم تفعيل وضع «تحديث/دمج هذه الفئة فقط» (Single-Category Merge) تلقائياً</strong><br/>
                               سيتم تحديث فئة <strong>[${escapeHtml(a.singleCategorySummary.name)}]</strong> فقط (عدد الأسئلة <strong>${a.singleCategorySummary.incomingItemsCount}</strong>) دون التأثير على باقي الفئات الـ <strong>${a.singleCategorySummary.otherCategoriesCount}</strong>.
                               <div class="aqs-hint-note" style="margin-top:4px;color:#bbf7d0;">
                                 • الحالة بعد الرفع: <strong>${a.singleCategorySummary.status === "archived" ? "مؤرشفة (محددة صراحةً في الملف)" : a.singleCategorySummary.status === "draft" ? "مسودة (محددة صراحةً في الملف)" : "منشورة (published)"}</strong> • حماية مطلقة: ممنوع المساس أو أرشفة أي فئة أخرى.
                               </div>
                             </div>
                             <div class="aqs-import-mode-box">
                               <label class="aqs-mode-radio${this._importMode !== "single-category-replace" ? " active" : ""}">
                                 <input type="radio" name="aqs-import-mode" value="single-category-merge"${this._importMode !== "single-category-replace" ? " checked" : ""} />
                                 <span><strong>✅ تحديث/دمج هذه الفئة فقط (موصى به — افتراضي):</strong> إضافة الأسئلة الجديدة وتحديث المعدّلة داخل «${escapeHtml(a.singleCategorySummary.name)}» فقط دون حذف أي سؤال قديم ودون المساس بباقي الفئات الـ ${a.singleCategorySummary.otherCategoriesCount}.</span>
                               </label>
                               <label class="aqs-mode-radio is-danger${this._importMode === "single-category-replace" ? " active" : ""}">
                                 <input type="radio" name="aqs-import-mode" value="single-category-replace"${this._importMode === "single-category-replace" ? " checked" : ""} />
                                 <span><strong>⚠️ استبدال أسئلة هذه الفئة فقط:</strong> مطابقة أسئلة «${escapeHtml(a.singleCategorySummary.name)}» للملف المرفوع (حذف ${a.replaceRemovedItems.length} سؤال محذوف داخل هذه الفئة فقط) مع حماية كاملة لباقي الفئات الـ ${a.singleCategorySummary.otherCategoriesCount}.</span>
                               </label>
                               ${
                                 this._importMode === "single-category-replace"
                                   ? `<label style="display:flex;align-items:center;gap:8px;margin-top:8px;color:#fecaca;font-size:0.82rem;cursor:pointer;">
                                       <input type="checkbox" id="aqs-confirm-replace-chk"${this._importReplaceConfirmed ? " checked" : ""} />
                                       <span>أؤكد استبدال أسئلة فئة «${escapeHtml(a.singleCategorySummary.name)}» فقط (دون المساس بأي فئة أخرى).</span>
                                     </label>`
                                   : ""
                               }
                             </div>
                             <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
                               <button type="button" class="aqs-btn ${this._importMode === "single-category-replace" ? "aqs-btn-danger" : "aqs-btn-emerald"}" data-aqs-action="execute-smart-import" ${this._syncState === "saving" ? "disabled" : ""}>
                                 ${this._importMode === "single-category-replace" ? `⚠️ تأكيد استبدال أسئلة «${escapeHtml(a.singleCategorySummary.name)}» فقط` : `🛡️ تأكيد تحديث فئة «${escapeHtml(a.singleCategorySummary.name)}» فقط والنشر في Firebase`}
                               </button>
                             </div>`
                          : `<div class="aqs-import-mode-box">
                               <label class="aqs-mode-radio${this._importMode === "merge" ? " active" : ""}">
                                 <input type="radio" name="aqs-import-mode" value="merge"${this._importMode === "merge" ? " checked" : ""} />
                                 <span><strong>✅ دمج ذكي (موصى به):</strong> إضافة الجديد + تحديث المعدّل + الإبقاء على جميع العناصر والفئات الأخرى.</span>
                               </label>
                               <label class="aqs-mode-radio is-danger${this._importMode === "replace" ? " active" : ""}">
                                 <input type="radio" name="aqs-import-mode" value="replace"${this._importMode === "replace" ? " checked" : ""} />
                                 <span><strong>⚠️ استبدال:</strong> ${
                                   a.isPartialFile
                                     ? `استبدال أسئلة الفئات الموجودة بالملف فقط (${a.totalIncomingCategories} فئة — حذف ${a.replaceRemovedItems.length} عنصر غير موجود داخلها).`
                                     : `أرشفة ${a.replaceRemovedCategories.length} فئة وحذف ${a.replaceRemovedItems.length} عنصر غير موجودة في الملف.`
                                 }</span>
                               </label>
                               ${
                                 this._importMode === "replace" && a.isPartialFile && a.replaceRemovedCategories.length > 0
                                   ? `<div class="aqs-validator-box is-warn" style="margin-top:8px;">
                                        🛡️ <strong>حماية تلقائية مفعّلة:</strong> الملف المرفوع يحتوي على ${a.totalIncomingCategories} فئة فقط (من أصل ${a.totalCurrentCategories}). لن يتم أرشفة بقية الـ ${a.replaceRemovedCategories.length} فئة إلا إذا فعّلت الخيار التالي صراحةً:
                                        <label style="display:flex;align-items:center;gap:8px;margin-top:6px;color:#fecaca;font-size:0.8rem;cursor:pointer;">
                                          <input type="checkbox" id="aqs-archive-missing-chk"${this._importArchiveMissing ? " checked" : ""} />
                                          <span>أرشفة الـ ${a.replaceRemovedCategories.length} فئة الأخرى غير الموجودة في هذا الملف (يتطلب تأكيداً مضاعفاً)</span>
                                        </label>
                                      </div>`
                                   : ""
                               }
                               ${
                                 this._importMode === "replace"
                                   ? `<label style="display:flex;align-items:center;gap:8px;margin-top:8px;color:#fecaca;font-size:0.82rem;cursor:pointer;">
                                       <input type="checkbox" id="aqs-confirm-replace-chk"${this._importReplaceConfirmed ? " checked" : ""} />
                                       <span>أؤكد رغبتي في تنفيذ الاستبدال وحذف العناصر غير الموجودة في الملف المرفوع.</span>
                                     </label>`
                                   : ""
                               }
                             </div>

                             <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
                               <button type="button" class="aqs-btn ${this._importMode === "replace" ? "aqs-btn-danger" : "aqs-btn-emerald"}" data-aqs-action="execute-smart-import" ${this._syncState === "saving" ? "disabled" : ""}>
                                 ${this._importMode === "replace" ? "⚠️ تنفيذ الاستبدال الكامل والنشر في Firebase" : "🚀 تأكيد الدمج والنشر فوراً في Firebase"}
                               </button>
                             </div>`
                      }
                    </div>`
                  : ""
              }
            </div>
          </div>
        </div>
      `;
    }

    _renderCategoryModal(game) {
      const ad = getAdapters();
      const m = this._catModal;
      const d = m.data;
      const isCreate = m.mode === "create";
      const isGroupMode = isCreate && d.entityType === "group" && game.usesGroups;
      const isBase = !isCreate && this._baseCatIds.has(d.id);
      const allGroups = this._getAllPlatformGroups();
      const allGroupMap = this._getAllPlatformGroupMap();
      const grp = game.usesGroups && ad ? (allGroupMap.get(d.groupId) || allGroups[0]) : null;

      const effectiveSlug = String(d.id || "").trim().toLowerCase();
      const slugValidFmt = !effectiveSlug || /^[a-z0-9][a-z0-9_-]{1,47}$/.test(effectiveSlug);
      const slugTaken = isCreate && effectiveSlug
        ? isGroupMode
          ? allGroups.some((g) => String(g.id || "").toLowerCase() === effectiveSlug)
          : this._catalog.some((c) => String(c.id || "").toLowerCase() === effectiveSlug)
        : false;
      const slugBadgeHtml = !isCreate
        ? ""
        : !effectiveSlug
          ? `<span class="aqs-hint-note" id="aqs-cm-slug-status">يُقترح تلقائياً بحروف إنجليزية عند كتابة الاسم</span>`
          : !slugValidFmt
            ? `<span class="aqs-badge aqs-badge-archived" id="aqs-cm-slug-status">⚠️ حروف إنجليزية وأرقام وشرطات فقط (حرفان+)</span>`
            : slugTaken
              ? `<span class="aqs-badge aqs-badge-archived" id="aqs-cm-slug-status">❌ المعرّف «${escapeHtml(effectiveSlug)}» مستخدم مسبقاً</span>`
              : `<span class="aqs-badge aqs-badge-pub" id="aqs-cm-slug-status">✅ المعرّف متاح</span>`;

      const previewSlug = effectiveSlug || "new-category";
      const previewPaths = ad && typeof ad.buildStandardCategoryPaths === "function"
        ? ad.buildStandardCategoryPaths(game.id, previewSlug)
        : {
            dataFile: `data/seen-jeem/categories/${previewSlug}.json`,
            coverPath: `/images/categories/${previewSlug}.webp`,
            assetsPath: `/assets/${previewSlug}/`
          };

      const creatableGames = ad ? ad.STUDIO_GAMES.filter((g) => g.id !== "mafia") : [];

      return `
        <div class="aqs-modal-backdrop" data-close-modal="cat">
          <div class="aqs-modal-card" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>${
                isCreate
                  ? isGroupMode
                    ? `📁 إنشاء فئة رئيسية (مجموعة) جديدة — ${escapeHtml(game.shortName)}`
                    : `➕ إنشاء فئة جديدة في «${escapeHtml(game.shortName)}»`
                  : `⚙️ تعديل فئة: ${escapeHtml(d.name)}`
              }</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="cat">✕</button>
            </div>
            <div class="aqs-modal-body">
              ${
                isCreate && m.fromHub && creatableGames.length > 0
                  ? `<div class="aqs-field">
                       <label class="aqs-label">اللعبة المستهدفة</label>
                       <select class="aqs-select" id="aqs-cm-game-select" data-cm-game-id="1">
                         ${creatableGames.map((g) => `<option value="${escapeHtml(g.id)}"${g.id === game.id ? " selected" : ""}>${g.icon} ${escapeHtml(g.name)}</option>`).join("")}
                       </select>
                     </div>`
                  : ""
              }
              ${
                isCreate && game.usesGroups
                  ? `<div class="aqs-field">
                       <label class="aqs-label">نوع الفئة</label>
                       <div class="aqs-type-switcher">
                         <button type="button" class="aqs-type-card${!isGroupMode ? " active" : ""}" data-cm-entity-type="category">
                           <strong>📂 فئة فرعية (فئة أسئلة داخل مجموعة)</strong>
                           <span>تولّد مساراً وملف JSON فارغاً جاهزاً للأسئلة</span>
                         </button>
                         <button type="button" class="aqs-type-card${isGroupMode ? " active" : ""}" data-cm-entity-type="group">
                           <strong>📁 فئة رئيسية (مجموعة / Group)</strong>
                           <span>قسم رئيسي يضم تحته فئات أسئلة فرعية</span>
                         </button>
                       </div>
                     </div>`
                  : ""
              }

              <div class="aqs-grid-2">
                <div>
                  <div class="aqs-field">
                    <label class="aqs-label">${isGroupMode ? "اسم المجموعة الرئيسية بالعربية *" : "اسم الفئة بالعربية *"}</label>
                    <input type="text" id="aqs-cm-name-input" class="aqs-input" data-cm-field="name" value="${escapeHtml(d.name)}" placeholder="${isGroupMode ? "مثال: الثقافة الأردنية" : "مثال: تاريخ البتراء"}" />
                  </div>
                  <div class="aqs-field">
                    <label class="aqs-label">
                      <span>المعرّف التقني (id / slug) *</span>
                      ${slugBadgeHtml}
                    </label>
                    <input type="text" id="aqs-cm-id-input" class="aqs-input" dir="ltr" style="text-align:left;font-family:monospace;" data-cm-field="id" value="${escapeHtml(d.id)}" placeholder="example-slug" ${isCreate ? "" : "disabled"} />
                  </div>
                  ${
                    !isGroupMode && game.usesGroups && ad
                      ? `<div class="aqs-field">
                           <label class="aqs-label">
                             <span>المجموعة الرئيسية الأب</span>
                             ${isCreate ? `<button type="button" class="aqs-btn aqs-btn-xs" style="padding:2px 8px;font-size:0.72rem;" data-cm-toggle-inline-group="1">${m.inlineNewGroupOpen ? "✕ اختيار مجموعة موجودة" : "➕ مجموعة رئيسية جديدة"}</button>` : ""}
                           </label>
                           ${
                             isCreate && m.inlineNewGroupOpen
                               ? `<div class="aqs-inline-new-group">
                                    <div class="aqs-field" style="margin-bottom:8px;">
                                      <label class="aqs-label">اسم المجموعة الرئيسية الجديدة *</label>
                                      <input type="text" class="aqs-input" data-cm-inline-field="inlineGroupName" value="${escapeHtml(m.inlineGroupName || "")}" placeholder="مثال: الثقافة الأردنية" />
                                    </div>
                                    <div class="aqs-grid-2" style="gap:8px;">
                                      <div class="aqs-field" style="margin-bottom:0;">
                                        <label class="aqs-label">معرّف المجموعة (slug)</label>
                                        <input type="text" id="aqs-cm-inline-slug" class="aqs-input" dir="ltr" style="text-align:left;font-family:monospace;" data-cm-inline-field="inlineGroupSlug" value="${escapeHtml(m.inlineGroupSlug || "")}" placeholder="jordan-culture" />
                                      </div>
                                      <div class="aqs-field" style="margin-bottom:0;">
                                        <label class="aqs-label">الأيقونة</label>
                                        <input type="text" class="aqs-input" style="text-align:center;" data-cm-inline-field="inlineGroupIcon" value="${escapeHtml(m.inlineGroupIcon || "📁")}" />
                                      </div>
                                    </div>
                                  </div>`
                               : `<select class="aqs-select" data-cm-field="groupId">${allGroups.map((g) => `<option value="${escapeHtml(g.id)}"${g.id === d.groupId ? " selected" : ""}>${g.icon} ${escapeHtml(g.label)}${g.isCustomGroup ? " ★" : ""}</option>`).join("")}</select>`
                           }
                         </div>`
                      : ""
                  }
                  ${
                    !isGroupMode && game.id === "seen-jeem"
                      ? `<div class="aqs-field"><label class="aqs-label">نمط الفئة الافتراضي</label><select class="aqs-select" data-cm-field="visualType"><option value=""${!d.visualType ? " selected" : ""}>📝 قياسي</option><option value="who-am-i"${d.visualType === "who-am-i" ? " selected" : ""}>🕵️ من أنا؟ (600)</option><option value="video"${d.visualType === "video" ? " selected" : ""}>🎬 فيديو</option><option value="blur"${d.visualType === "blur" ? " selected" : ""}>👁️ صور بصرية</option></select></div>`
                      : ""
                  }
                </div>
                <div>
                  <div class="aqs-field">
                    <label class="aqs-label">معاينة البطاقة</label>
                    <div class="aqs-cover-preview-card" style="border-color:${escapeHtml(d.color || "#38bdf8")};">
                      <img src="${escapeHtml(d.coverPhoto || DEFAULT_COVER)}" alt="" onerror="this.src='${DEFAULT_COVER}'" />
                      <div class="aqs-cover-preview-content">
                        <span style="font-size:1.6rem;">${escapeHtml(d.icon || (isGroupMode ? "📁" : "🎯"))}</span>
                        <div>
                          <div id="aqs-cm-preview-name" style="font-weight:800;color:#fff;">${escapeHtml(d.name || (isGroupMode ? "اسم المجموعة الرئيسية" : "اسم الفئة"))}</div>
                          <div style="font-size:0.74rem;color:#cbd5e1;">${isGroupMode ? "📁 مجموعة رئيسية" : grp ? `${grp.icon} ${escapeHtml(grp.label)}` : escapeHtml(game.shortName)} • ${d.archived ? "مؤرشفة" : d.isActive !== false ? "منشورة" : "مسودة"}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  ${
                    !isGroupMode
                      ? `<div class="aqs-field">
                           <label class="aqs-label">صورة الغلاف (coverPhoto)</label>
                           <div style="display:flex;gap:6px;">
                             <input type="text" class="aqs-input" data-cm-field="coverPhoto" value="${escapeHtml(d.coverPhoto || "")}" placeholder="${escapeHtml(previewPaths.coverPath)}" />
                             <label class="aqs-btn aqs-btn-primary" style="cursor:pointer;">📤<input type="file" accept="image/*" hidden id="aqs-cm-cover-upload" /></label>
                           </div>
                         </div>`
                      : ""
                  }
                  <div class="aqs-field">
                    <label class="aqs-label">الحالة المبدئية / الظهور</label>
                    <div class="aqs-filter-pills">
                      <button type="button" class="aqs-pill${d.isActive !== false && !d.archived ? " active" : ""}" data-cm-status="published">🟢 منشورة</button>
                      <button type="button" class="aqs-pill${d.isActive === false && !d.archived ? " active" : ""}" data-cm-status="draft">🔒 مسودة</button>
                      ${!isCreate ? `<button type="button" class="aqs-pill${d.archived === true ? " active" : ""}" data-cm-status="archived">📦 مخفية (مؤرشفة)</button>` : ""}
                    </div>
                  </div>
                </div>
              </div>

              ${
                !isGroupMode
                  ? `<div class="aqs-cat-paths-box" id="aqs-cm-paths-preview" style="margin-bottom:12px;">
                       <div style="font-size:0.75rem;font-weight:800;color:#bae6fd;margin-bottom:2px;">⚡ المسارات القياسية التي ستتولّد تلقائياً مع ملف الفئة الفارغ (<code>questions: []</code>):</div>
                       <div class="aqs-path-row"><span>📄 البيانات:</span><code class="aqs-path-code" data-cm-path="dataFile">${escapeHtml(previewPaths.dataFile)}</code></div>
                       <div class="aqs-path-row"><span>🖼️ الغلاف:</span><code class="aqs-path-code" data-cm-path="coverPath">${escapeHtml(previewPaths.coverPath)}</code></div>
                       <div class="aqs-path-row"><span>🗂️ الأصول:</span><code class="aqs-path-code" data-cm-path="assetsPath">${escapeHtml(previewPaths.assetsPath)}</code></div>
                     </div>`
                  : ""
              }

              <div class="aqs-grid-2">
                <div class="aqs-field">
                  <label class="aqs-label">الأيقونة / الإيموجي</label>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                    <input type="text" class="aqs-input" style="width:62px;text-align:center;" data-cm-field="icon" value="${escapeHtml(d.icon || (isGroupMode ? "📁" : "🎯"))}" />
                    ${ICON_PRESETS.slice(0, 10).map((ic) => `<button type="button" class="aqs-btn aqs-btn-xs aqs-btn-icon" data-cm-pick-icon="${ic}">${ic}</button>`).join("")}
                  </div>
                </div>
                <div class="aqs-field">
                  <label class="aqs-label">اللون</label>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    <input type="color" data-cm-field="color" value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(d.color || "") ? d.color : "#06b6d4")}" style="width:40px;height:32px;border:none;background:none;cursor:pointer;" />
                    ${COLOR_PRESETS.map((cl) => `<button type="button" data-cm-pick-color="${cl}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${d.color === cl ? "#fff" : "transparent"};background:${cl};cursor:pointer;"></button>`).join("")}
                  </div>
                </div>
              </div>
              <div class="aqs-field" style="margin-bottom:0;"><label class="aqs-label">الوصف المختصر</label><input type="text" class="aqs-input" data-cm-field="description" value="${escapeHtml(d.description || "")}" /></div>
            </div>
            <div class="aqs-modal-foot" style="justify-content:space-between;flex-wrap:wrap;">
              <div style="display:flex;gap:6px;">
                ${!isCreate ? `<button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="archive-cat">${d.archived ? "♻️ استعادة" : "📦 أرشفة"}</button>${!isBase ? `<button type="button" class="aqs-btn aqs-btn-danger aqs-btn-xs" data-aqs-action="delete-cat-perm">🗑️ حذف نهائي</button>` : ""}` : ""}
              </div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="aqs-btn" data-close-modal="cat">إلغاء</button>
                <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="save-cat-modal" ${slugTaken || !slugValidFmt ? "disabled" : ""}>
                  ${isCreate ? (isGroupMode ? "💾 إنشاء المجموعة الرئيسية" : "💾 إنشاء الفئة وتوليد الملف الفارغ") : "💾 حفظ التعديلات فوراً"}
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    _renderLivePreviewModal() {
      const pm = this._previewModal;
      const q = pm.q;
      const cat = pm.cat;
      const vt = String(q.visualType || "normal").toLowerCase();
      const isWhoAmI = vt === "who-am-i";
      const clues = isWhoAmI && Array.isArray(q.clues) ? q.clues : [];
      const pen = Number(q.cluePenalty) > 0 ? Number(q.cluePenalty) : 150;
      const curPts = isWhoAmI ? Math.max(0, 600 - pm.revealedClues * pen) : Number(q.points) || 200;
      const remClues = Math.max(0, clues.length - pm.revealedClues);
      const ytId = extractYouTubeId(q.videoId || q.videoUrl);

      let mediaHtml = "";
      if (ytId || (vt === "video" && q.videoUrl)) {
        mediaHtml = `<div id="aqs-modal-video-stage" class="video-scene-stage" style="margin-top:12px;"></div>`;
      } else if (q.audioUrl) {
        mediaHtml = `<div style="margin-top:12px;"><audio controls src="${escapeHtml(q.audioUrl)}" style="width:100%;"></audio></div>`;
      } else if (q.questionImage) {
        const st = pm.showAnswer ? "" : vt === "blur" ? `filter:blur(${Number(q.blurLevel) || 12}px);` : vt === "zoom" ? `transform:scale(${Number(q.zoomLevel) || 3.5});transform-origin:${escapeHtml(q.zoomOrigin || "center")};` : "";
        mediaHtml = `<div class="aqs-media-preview-box" style="margin-top:12px;"><img src="${escapeHtml(q.questionImage)}" alt="" style="${st}" /></div>`;
      }

      return `
        <div class="aqs-modal-backdrop" data-close-modal="preview">
          <div class="aqs-modal-card" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>${escapeHtml((cat && cat.icon) || "🎯")} ${escapeHtml((cat && cat.name) || "")} • ${curPts} نقطة</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="preview">✕ إغلاق</button>
            </div>
            <div class="aqs-modal-body" style="text-align:center;">
              <div style="font-size:1.15rem;font-weight:800;padding:12px;border-radius:12px;background:rgba(30,41,59,0.55);">${escapeHtml(q.question || "—")}</div>
              ${mediaHtml}
              ${
                isWhoAmI
                  ? `<div style="margin-top:12px;">
                      <button type="button" class="aqs-btn aqs-btn-gold" data-preview-action="next-clue" ${remClues <= 0 ? "disabled" : ""}>${remClues <= 0 ? "✓ عُرضت كل التلميحات" : `🕵️ أظهر تلميح (-${pen}) • متبقي ${remClues}`}</button>
                      ${pm.revealedClues > 0 ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">${clues.slice(0, pm.revealedClues).map((c, i) => `<div class="aqs-validator-box is-warn" style="margin:0;">تلميح ${i + 1}: ${escapeHtml(c)}</div>`).join("")}</div>` : ""}
                    </div>`
                  : q.hint
                    ? `<div class="aqs-hint-note" style="margin-top:10px;">💡 ${escapeHtml(q.hint)}</div>`
                    : ""
              }
              ${
                pm.showAnswer
                  ? `<div class="aqs-validator-box is-ok" style="margin-top:14px;"><strong>✅ الإجابة: ${escapeHtml(q.answer)}</strong>${q.explanation ? `<div style="margin-top:4px;">${escapeHtml(q.explanation)}</div>` : ""}</div>`
                  : ""
              }
            </div>
            <div class="aqs-modal-foot">
              <button type="button" class="aqs-btn aqs-btn-emerald" data-preview-action="toggle-answer">${pm.showAnswer ? "🙈 إخفاء الإجابة" : "✅ إظهار الإجابة"}</button>
              <button type="button" class="aqs-btn" data-close-modal="preview">إغلاق</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderMoveQuestionModal() {
      const m = this._moveQModal;
      return `
        <div class="aqs-modal-backdrop" data-close-modal="moveQ">
          <div class="aqs-modal-card" style="max-width:480px;" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>📦 نقل السؤال (${escapeHtml(m.q.id)})</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="moveQ">✕</button>
            </div>
            <div class="aqs-modal-body">
              <div class="aqs-field">
                <label class="aqs-label">اختر الفئة المستهدفة</label>
                <select class="aqs-select" id="aqs-move-q-target">
                  ${this._catalog.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === m.fromCatId ? " selected" : ""}>${escapeHtml(c.icon || "🎯")} ${escapeHtml(c.name)}${c.archived ? " [مؤرشفة]" : ""} (${c.id})</option>`).join("")}
                </select>
              </div>
            </div>
            <div class="aqs-modal-foot">
              <button type="button" class="aqs-btn" data-close-modal="moveQ">إلغاء</button>
              <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="confirm-move-q">📦 تأكيد النقل</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderParityModal() {
      const r = this._parityModal;
      if (!r) return "";
      const visibleGroups = (r.groupBreakdown || []).filter((g) => g.categoriesCount > 0 || g.isCoreBankGroup);
      return `
        <div class="aqs-modal-backdrop" data-close-modal="parity">
          <div class="aqs-modal-card aqs-parity-card" data-stop-prop="1">
            <div class="aqs-modal-head">
              <strong>🔍 تقرير فحص التطابق الشامل (اللعبة ↔ الاستوديو)</strong>
              <button type="button" class="aqs-btn aqs-btn-xs" data-close-modal="parity">✕ إغلاق</button>
            </div>
            <div class="aqs-modal-body">
              <div class="aqs-validator-box ${r.allPassed ? "is-ok" : "is-warn"}">
                <strong>${r.allPassed ? "✅ تطابق كامل 100% — جميع فئات اللعبة والدول العربية الـ 22 وجميع الألعاب ظاهرة وقابلة للتعديل!" : "⚠️ توجد ملاحظات تطابق:"}</strong>
              </div>
              <div class="aqs-parity-metrics">
                <div class="aqs-parity-stat"><span class="aqs-parity-stat-label">فئات سين جيم</span><strong>${r.studioTotalCategories.toLocaleString("ar-EG")}</strong><span class="aqs-hint-note">اللعبة: ${r.gameTotalCategories.toLocaleString("ar-EG")}</span></div>
                <div class="aqs-parity-stat"><span class="aqs-parity-stat-label">أسئلة سين جيم</span><strong>${r.studioTotalQuestions.toLocaleString("ar-EG")}</strong><span class="aqs-hint-note">اللعبة: ${r.gameTotalQuestions.toLocaleString("ar-EG")}</span></div>
                <div class="aqs-parity-stat"><span class="aqs-parity-stat-label">الدول العربية (22)</span><strong style="color:${r.arabPresentCount === 22 ? "#4ade80" : "#fbbf24"};">${r.arabPresentCount} / 22</strong><span class="aqs-hint-note">${r.arabTotalQuestions.toLocaleString("ar-EG")} سؤال</span></div>
                <div class="aqs-parity-stat"><span class="aqs-parity-stat-label">ألعاب المنصة</span><strong>${(r.gamesSummary || []).length}</strong><span class="aqs-hint-note">مفقود: ${r.missingInStudio.length + r.hiddenInSidebar.length}</span></div>
              </div>

              <div class="aqs-panel" style="margin-top:12px;">
                <div class="aqs-panel-title">
                  <span>🗺️ فئات الدول العربية الـ 22 (اضغط لفتح وتعديل أي دولة)</span>
                  <button type="button" class="aqs-btn aqs-btn-xs aqs-btn-primary" data-parity-jump-group="arab-countries">عرض الـ 22 دولة</button>
                </div>
                <div class="aqs-parity-arab-grid">
                  ${r.arabCountries
                    .map(
                      (a) => `
                        <button type="button" class="aqs-parity-arab-chip${a.present && a.editable ? " is-ok" : " is-miss"}" data-parity-jump-cat="${escapeHtml(a.id)}" ${a.present ? "" : "disabled"}>
                          <span>${escapeHtml(a.icon || "🏳️")} ${escapeHtml(a.name)}</span>
                          <span class="aqs-parity-arab-meta">${a.present ? `${a.questionsCount} ✓` : "مفقودة"}</span>
                        </button>
                      `
                    )
                    .join("")}
                </div>
              </div>

              <div class="aqs-panel" style="margin-bottom:0;">
                <div class="aqs-panel-title"><span>📂 توزيع المجموعات الرئيسية (${visibleGroups.length})</span></div>
                <div class="aqs-parity-groups-grid">
                  ${visibleGroups
                    .map(
                      (g) => `
                        <button type="button" class="aqs-parity-group-row" data-parity-jump-group="${escapeHtml(g.id)}">
                          <span>${g.icon} ${escapeHtml(g.label)}</span>
                          <span class="aqs-hint-note"><strong>${g.categoriesCount}</strong> فئة • ${g.questionsCount.toLocaleString("ar-EG")}</span>
                        </button>
                      `
                    )
                    .join("")}
                </div>
              </div>
            </div>
            <div class="aqs-modal-foot">
              <button type="button" class="aqs-btn aqs-btn-primary" data-aqs-action="parity-check">🔄 إعادة الفحص</button>
              <button type="button" class="aqs-btn" data-close-modal="parity">إغلاق</button>
            </div>
          </div>
        </div>
      `;
    }

    /* =========================================================
       ربط الأحداث (Event Binding)
       ========================================================= */
    _bindEvents() {
      const root = this._el;
      if (!root) return;

      root.querySelectorAll("[data-stop-prop]").forEach((el) => {
        el.addEventListener("click", (e) => e.stopPropagation());
      });

      // التنقل بالـ Breadcrumb
      root.querySelectorAll("[data-nav-level]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const lvl = btn.dataset.navLevel;
          if (lvl === "hub") this._enterHub();
          else if (lvl === "game") this._enterGame(this._activeGameId, { groupFilter: this._catGroupFilter });
        });
      });

      // فتح لعبة من المستوى 1
      root.querySelectorAll("[data-open-game]").forEach((el) => {
        el.addEventListener("click", () => {
          this._enterGame(el.dataset.openGame);
        });
      });

      // تصدير JSON للعبة أو فئة
      root.querySelectorAll("[data-export-game]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._exportGameJson(btn.dataset.exportGame);
        });
      });

      root.querySelectorAll("[data-export-cat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._exportSingleCategoryJson(this._activeGameId, btn.dataset.exportCat);
        });
      });

      root.querySelectorAll("[data-copy-path]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._copyTextToClipboard(btn.dataset.copyPath, btn.dataset.copyLabel || "المسار");
        });
      });

      root.querySelectorAll("[data-open-cat-builder]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._enterCategory(btn.dataset.openCatBuilder, { tab: "builder" });
        });
      });

      root.querySelectorAll("[data-import-for-cat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._openImportModal({ targetCatId: btn.dataset.importForCat });
        });
      });

      root.querySelectorAll("[data-new-subcat-in-group]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._openCreateCategoryModal({ entityType: "category", groupId: btn.dataset.newSubcatInGroup });
        });
      });

      root.querySelectorAll("[data-delete-custom-group]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._deleteCustomGroup(btn.dataset.deleteCustomGroup);
        });
      });

      // فتح فئة (الانتقال للمستوى 3)
      root.querySelectorAll("[data-open-cat]").forEach((card) => {
        card.addEventListener("click", () => {
          this._enterCategory(card.dataset.openCat);
        });
      });

      // أزرار الإجراءات العامة
      root.querySelectorAll("[data-aqs-action]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const act = btn.dataset.aqsAction;
          if (act === "close-studio") this.close();
          else if (act === "go-back") this._goBack();
          else if (act === "dismiss-banner") {
            this._banner = null;
            this._render();
          } else if (act === "refresh-fb") this._refreshFromFirebase();
          else if (act === "manual-refresh-catalog") this._manualRefreshCategoriesList();
          else if (act === "clear-uploaded-file") {
            this._clearUploadedFileRef();
            this._render();
          }
          else if (act === "export-master") this._exportMasterBackupJson();
          else if (act === "parity-check") this.runParityCheck({ openModal: true, logToConsole: true });
          else if (act === "open-smart-import") this._openImportModal();
          else if (act === "analyze-smart-import") this._runSmartImportAnalysis();
          else if (act === "execute-smart-import") this._executeSmartImport();
          else if (act === "restore-all-archived") this._restoreAllArchivedInGame();
          else if (act === "bulk-publish-cats") this._bulkChangeSelectedCategories("published");
          else if (act === "bulk-archive-cats") this._bulkChangeSelectedCategories("archived");
          else if (act === "clear-selected-cats") {
            this._selectedCatIds.clear();
            this._render();
          } else if (act === "select-visible-cats") {
            root.querySelectorAll("[data-select-cat]").forEach((chk) => {
              if (chk.dataset.selectCat) this._selectedCatIds.add(chk.dataset.selectCat);
            });
            this._render();
          }
          else if (act === "toggle-all-groups") {
            const ids = this._getAllPlatformGroups().map((g) => g.id);
            const allCollapsed = ids.every((id) => this._collapsedGroups.has(id));
            if (allCollapsed) this._collapsedGroups.clear();
            else ids.forEach((id) => this._collapsedGroups.add(id));
            this._render();
          } else if (act === "new-category") {
            this._openCreateCategoryModal({ entityType: "category" });
          } else if (act === "save-cat-modal") this._saveCategoryModal();
          else if (act === "archive-cat" && this._catModal) this._archiveOrDeleteCategory(this._catModal.data.id, false);
          else if (act === "delete-cat-perm" && this._catModal) this._archiveOrDeleteCategory(this._catModal.data.id, true);
          else if (act === "save-item") this._saveItemNow();
          else if (act === "new-item-tab") {
            this._editingItemId = null;
            this._form = this._createEmptyForm(this._template);
            this._activeTab = "builder";
            this._render();
          } else if (act === "reset-form") {
            this._editingItemId = null;
            this._forceIgnoreDupWarning = false;
            this._form = this._createEmptyForm(this._template);
            this._banner = null;
            this._render();
          } else if (act === "preview-form") {
            const cat = this._getSelectedCategory();
            const qObj = this._buildStandardQuestionFromForm(cat);
            this._previewModal = { q: qObj, cat, revealedClues: 0, showAnswer: false };
            this._render();
          } else if (act === "toggle-opt-media") {
            this._attachMediaOpen = !this._attachMediaOpen;
            this._render();
          } else if (act === "toggle-visual-raw") {
            this._visualCompareRaw = !this._visualCompareRaw;
            this._render();
          } else if (act === "add-multi-img") {
            if (!Array.isArray(this._form.images)) this._form.images = ["", ""];
            this._form.images.push("");
            this._render();
          } else if (act === "add-feud-ans") {
            if (!Array.isArray(this._form.feudAnswers)) this._form.feudAnswers = [];
            this._form.feudAnswers.push({ text: "", points: 5, aliases: "" });
            this._render();
          } else if (act === "load-more-q") {
            this._browserLimit += 60;
            this._render();
          } else if (act === "toggle-video-needs-cutoff") {
            this._browserType = this._browserType === "video-needs-cutoff" ? "all" : "video-needs-cutoff";
            this._browserLimit = 60;
            this._render();
          } else if (act === "confirm-move-q") {
            const sel = root.querySelector("#aqs-move-q-target");
            if (sel) this._confirmMoveQuestion(sel.value);
          } else if (act === "set-question-end-now") {
            if (!this._videoPreviewCtrl || typeof this._videoPreviewCtrl.getCurrentTime !== "function") {
              this._setBanner("warn", "شغّل معاينة الفيديو أولاً لتعيين نقطة التوقف من اللحظة الحالية.");
              this._render();
              return;
            }
            const rawSec = Number(this._videoPreviewCtrl.getCurrentTime());
            const roundedSec = Number.isFinite(rawSec) ? Math.max(0.5, Math.round(rawSec * 10) / 10) : 0;
            this._form.questionEndTime = roundedSec;
            this._form.endTime = roundedSec;
            if (this._videoPreviewCtrl.config) {
              this._videoPreviewCtrl.config.questionEndTime = roundedSec;
              this._videoPreviewCtrl.config.endTime = roundedSec;
              this._videoPreviewCtrl.config.hasRevealSegment = true;
            }
            const inp = root.querySelector("#aqs-question-end-time-input");
            if (inp) inp.value = String(roundedSec);
            const fb = root.querySelector("#aqs-video-stop-feedback");
            if (fb) {
              fb.textContent = `✅ تم تعيين «توقيت التوقف قبل الجواب» عند ${roundedSec} ثانية بنجاح — لا تنسَ حفظ السؤال.`;
              fb.style.color = "#86efac";
            }
          } else if (act === "test-video-lock") {
            if (this._videoPreviewCtrl) {
              const qEnd = Number(this._form.questionEndTime || this._form.endTime);
              const st = Number(this._form.startTime) || 0;
              if (this._videoPreviewCtrl.config && Number.isFinite(qEnd) && qEnd > st) {
                this._videoPreviewCtrl.config.startTime = st;
                this._videoPreviewCtrl.config.questionEndTime = qEnd;
                this._videoPreviewCtrl.config.endTime = qEnd;
              }
              this._videoPreviewCtrl.setAnswerRevealed(false);
              this._videoPreviewCtrl.playMain({ isReplay: false, fromUserGesture: true });
            }
          } else if (act === "test-video-reveal") {
            if (this._videoPreviewCtrl) {
              const qEnd = Number(this._form.questionEndTime || this._form.endTime);
              const aEnd = Number(this._form.answerEndTime || this._form.revealEndTime);
              if (this._videoPreviewCtrl.config && Number.isFinite(qEnd) && qEnd > 0) {
                this._videoPreviewCtrl.config.questionEndTime = qEnd;
                this._videoPreviewCtrl.config.endTime = qEnd;
                this._videoPreviewCtrl.config.answerEndTime = Number.isFinite(aEnd) && aEnd > qEnd ? aEnd : null;
                this._videoPreviewCtrl.config.revealEndTime = this._videoPreviewCtrl.config.answerEndTime;
                this._videoPreviewCtrl.config.hasRevealSegment = true;
              }
              this._videoPreviewCtrl.setAnswerRevealed(true);
              this._videoPreviewCtrl.playReveal({ fromUserGesture: true });
            }
          }
        });
      });

      // إغلاق النوافذ المنبثقة
      root.querySelectorAll("[data-close-modal]").forEach((el) => {
        el.addEventListener("click", (e) => {
          if (e.target !== el && el.classList.contains("aqs-modal-backdrop")) return;
          const m = el.dataset.closeModal;
          if (m === "cat") this._catModal = null;
          else if (m === "preview") this._previewModal = null;
          else if (m === "moveQ") this._moveQModal = null;
          else if (m === "parity") this._parityModal = null;
          else if (m === "import" && !this._isUploading) {
            this._importModalOpen = false;
            this._importTargetCatId = "";
            this._clearUploadedFileRef();
          }
          this._render();
        });
      });

      // فلاتر وبحث المستوى 2
      const catSearchEl = root.querySelector("#aqs-cat-search-input");
      if (catSearchEl) {
        catSearchEl.addEventListener("input", (e) => {
          const value = e.target.value;
          const pos = e.target.selectionStart;
          this._catSearch = value;
          clearTimeout(this._catSearchTimer);
          this._catSearchTimer = setTimeout(() => {
            this._render();
            const next = this._el && this._el.querySelector("#aqs-cat-search-input");
            if (next) {
              next.focus();
              if (pos !== null) next.setSelectionRange(pos, pos);
            }
          }, 200);
        });
      }

      root.querySelectorAll("[data-cat-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._catStatusFilter = btn.dataset.catFilter || "all";
          this._render();
        });
      });

      root.querySelectorAll("[data-group-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gid = btn.dataset.groupFilter || "all";
          this._catGroupFilter = gid;
          if (gid !== "all") this._collapsedGroups.delete(gid);
          this._render();
        });
      });

      root.querySelectorAll("[data-toggle-group]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gid = btn.dataset.toggleGroup;
          if (this._collapsedGroups.has(gid)) this._collapsedGroups.delete(gid);
          else this._collapsedGroups.add(gid);
          this._render();
        });
      });

      root.querySelectorAll("[data-select-cat]").forEach((chk) => {
        chk.addEventListener("change", () => {
          const cid = chk.dataset.selectCat;
          if (!cid) return;
          if (chk.checked) this._selectedCatIds.add(cid);
          else this._selectedCatIds.delete(cid);
          this._render();
        });
      });

      root.querySelectorAll("[data-toggle-cat-vis]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._quickToggleCategoryVisibility(btn.dataset.toggleCatVis);
        });
      });

      root.querySelectorAll("[data-move-cat-group]").forEach((sel) => {
        sel.addEventListener("change", () => this._moveCategoryToGroup(sel.dataset.moveCatGroup, sel.value));
      });

      root.querySelectorAll("[data-reorder-cat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._reorderCategoryInGroup(btn.dataset.reorderCat, Number(btn.dataset.dir) || 0);
        });
      });

      root.querySelectorAll("[data-edit-cat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const cat = this._catalog.find((c) => c.id === btn.dataset.editCat);
          if (!cat) return;
          this._catModal = {
            mode: "edit",
            data: {
              id: cat.id,
              name: cat.name,
              icon: cat.icon || "🎯",
              color: cat.color || "#06b6d4",
              description: cat.description || "",
              groupId: this._getEffectiveGroupId(cat),
              coverPhoto: cat.coverPhoto || "",
              visualType: cat.visualType || "",
              isActive: cat.isActive !== false,
              archived: cat.archived === true,
              sortOrder: cat.sortOrder
            }
          };
          this._render();
        });
      });

      // أحداث المستوى 3 (تبويبات، بحث، تعديل، حذف، معاينة، نقل)
      root.querySelectorAll("[data-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._activeTab = btn.dataset.tab || "browser";
          this._render();
        });
      });

      root.querySelectorAll("[data-select-tpl]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._template = btn.dataset.selectTpl;
          if (this._template === "who-am-i") this._form.points = 600;
          this._render();
        });
      });

      root.querySelectorAll("[data-set-points]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._form.points = Number(btn.dataset.setPoints) || 200;
          this._render();
        });
      });

      const bSearch = root.querySelector("#aqs-browser-search");
      if (bSearch) {
        bSearch.addEventListener("input", (e) => {
          const value = e.target.value;
          const pos = e.target.selectionStart;
          this._browserSearch = value;
          this._browserLimit = 60;
          clearTimeout(this._browserSearchTimer);
          this._browserSearchTimer = setTimeout(() => {
            this._render();
            const next = this._el && this._el.querySelector("#aqs-browser-search");
            if (next) {
              next.focus();
              if (pos !== null) next.setSelectionRange(pos, pos);
            }
          }, 200);
        });
      }

      const bindSel = (sel, prop) => {
        const el = root.querySelector(sel);
        if (el) el.addEventListener("change", () => { this[prop] = el.value; this._browserLimit = 60; this._render(); });
      };
      bindSel("#aqs-browser-points", "_browserPoints");
      bindSel("#aqs-browser-type", "_browserType");

      const findItem = (id) => {
        const cat = this._getSelectedCategory();
        return cat && (cat.questions || []).find((x) => x && x.id === id);
      };

      root.querySelectorAll("[data-q-edit]").forEach((btn) => {
        btn.addEventListener("click", () => { const it = findItem(btn.dataset.qEdit); if (it) this._loadItemIntoEditor(it); });
      });
      root.querySelectorAll("[data-q-del]").forEach((btn) => {
        btn.addEventListener("click", () => { const it = findItem(btn.dataset.qDel); if (it) this._deleteItem(it); });
      });
      root.querySelectorAll("[data-q-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => { const it = findItem(btn.dataset.qToggle); if (it) this._toggleQuestionDisabled(it); });
      });
      root.querySelectorAll("[data-q-preview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const it = findItem(btn.dataset.qPreview);
          if (it) { this._previewModal = { q: it, cat: this._getSelectedCategory(), revealedClues: 0, showAnswer: false }; this._render(); }
        });
      });
      root.querySelectorAll("[data-q-move]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const it = findItem(btn.dataset.qMove);
          if (it) { this._moveQModal = { q: it, fromCatId: this._selectedCatId }; this._render(); }
        });
      });

      // حقول نموذج المحرّر
      root.querySelectorAll("[data-form-field]").forEach((el) => {
        const key = el.dataset.formField;
        const isLive = ["visualSubtype", "charadesType", "videoMode", "blurLevel", "zoomLevel", "memorySeconds", "roleTeam", "scenarioPhase"].includes(key);
        const evt = el.tagName === "SELECT" ? "change" : "input";
        el.addEventListener(evt, (e) => {
          this._form[key] = e.target.value;
          if (key === "videoUrl") {
            const yt = extractYouTubeId(e.target.value);
            if (yt !== this._form.videoId) { this._form.videoId = yt; this._render(); return; }
          }
          if (key === "questionEndTime") {
            this._form.endTime = e.target.value;
          }
          if (key === "answerEndTime") {
            this._form.revealEndTime = e.target.value;
          }
          if (key === "answer" && this._template === "charades") {
            const p = this._el && this._el.querySelector("#aqs-charades-preview");
            const st = this._form.charadesType === "__custom__" ? this._form.charadesCustomType : this._form.charadesType;
            if (p) p.textContent = buildCharadesQuestionText(st, e.target.value);
          }
          if (isLive) this._render();
        });
        if (["questionImage", "answerImage", "audioUrl"].includes(key)) {
          el.addEventListener("change", () => this._render());
        }
      });

      root.querySelectorAll("[data-clue-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          if (!Array.isArray(this._form.clues)) this._form.clues = ["", "", ""];
          this._form.clues[Number(el.dataset.clueIdx)] = el.value;
        });
      });

      root.querySelectorAll("[data-opt-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          if (!Array.isArray(this._form.options)) this._form.options = ["", "", "", ""];
          this._form.options[Number(el.dataset.optIdx)] = el.value;
        });
      });

      root.querySelectorAll("[data-feud-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          const idx = Number(el.dataset.feudIdx);
          const k = el.dataset.feudKey;
          if (this._form.feudAnswers && this._form.feudAnswers[idx]) {
            this._form.feudAnswers[idx][k] = k === "points" ? Number(el.value) || 0 : el.value;
          }
        });
        if (el.dataset.feudKey === "points") el.addEventListener("change", () => this._render());
      });

      root.querySelectorAll("[data-del-feud-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.delFeudIdx);
          if (Array.isArray(this._form.feudAnswers) && this._form.feudAnswers.length > 2) {
            this._form.feudAnswers.splice(idx, 1);
            this._render();
          }
        });
      });

      root.querySelectorAll("[data-zoom-origin]").forEach((btn) => {
        btn.addEventListener("click", () => { this._form.zoomOrigin = btn.dataset.zoomOrigin; this._render(); });
      });

      root.querySelectorAll("[data-multi-img-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          if (!Array.isArray(this._form.images)) this._form.images = ["", ""];
          this._form.images[Number(el.dataset.multiImgIdx)] = el.value;
        });
      });

      root.querySelectorAll("[data-del-multi-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (Array.isArray(this._form.images) && this._form.images.length > 2) {
            this._form.images.splice(Number(btn.dataset.delMultiIdx), 1);
            this._render();
          }
        });
      });

      root.querySelectorAll("[data-upload-target]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const file = inp.files && inp.files[0];
          if (!file) return;
          this._setBanner("info", "⏳ جاري ضغط الصورة...");
          this._render();
          try {
            const res = await compressAndUploadImage(file, { mode: "question", categoryId: this._selectedCatId });
            this._form[inp.dataset.uploadTarget] = res.url;
            this._setBanner("success", "✅ تم تجهيز الصورة بنجاح.");
          } catch (err) {
            this._setBanner("error", err.message || "فشل معالجة الصورة.");
          }
          this._render();
        });
      });

      root.querySelectorAll("[data-upload-multi-idx]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const file = inp.files && inp.files[0];
          if (!file) return;
          const idx = Number(inp.dataset.uploadMultiIdx);
          try {
            const res = await compressAndUploadImage(file, { mode: "question", categoryId: this._selectedCatId });
            if (!Array.isArray(this._form.images)) this._form.images = ["", ""];
            this._form.images[idx] = res.url;
          } catch (err) {
            this._setBanner("error", err.message || "فشل معالجة الصورة.");
          }
          this._render();
        });
      });

      const dupChk = root.querySelector("#aqs-ignore-dup-chk");
      if (dupChk) dupChk.addEventListener("change", () => { this._forceIgnoreDupWarning = Boolean(dupChk.checked); });

      // أحداث نافذة الرفع والدمج الذكي
      const smartTa = root.querySelector("#aqs-smart-import-ta");
      if (smartTa) smartTa.addEventListener("input", () => { this._importManualText = smartTa.value; });

      const smartFile = root.querySelector("#aqs-smart-file-input");
      if (smartFile) {
        smartFile.addEventListener("change", async () => {
          const file = smartFile.files && smartFile.files[0];
          if (!file) return;
          try {
            const rawStr = typeof file.text === "function"
              ? await file.text()
              : await new Promise((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve(String(reader.result || ""));
                  reader.onerror = () => reject(new Error("تعذّر قراءة الملف المحدد."));
                  reader.readAsText(file, "utf-8");
                });
            // حفظ نص الملف الكامل داخل المرجع غير المرتبط بـ DOM فقط، وعرض بطاقة معاينة خفيفة (أول 500 حرف)
            this._uploadedFileDataRef.current = rawStr;
            this._uploadedFileMeta = {
              name: file.name,
              sizeBytes: file.size,
              sizeMB: (file.size / (1024 * 1024)).toFixed(2),
              previewText: rawStr.slice(0, 500),
              truncated: rawStr.length > 500
            };
            this._importAnalysis = null;
            this._importReplaceConfirmed = false;
            this._setBanner("info", `📄 تم تحميل «${file.name}» (${this._uploadedFileMeta.sizeMB} MB) — اضغط «فحص ومعاينة الفروقات قبل الدمج» للمتابعة.`);
          } catch (err) {
            this._clearUploadedFileRef();
            this._setBanner("error", err && err.message ? err.message : "فشل قراءة الملف المرفوع.");
          } finally {
            smartFile.value = "";
            this._render();
          }
        });
      }

      root.querySelectorAll("input[name='aqs-import-mode']").forEach((rad) => {
        rad.addEventListener("change", () => {
          const allowed = new Set(["merge", "replace", "single-category-merge", "single-category-replace"]);
          this._importMode = allowed.has(rad.value) ? rad.value : "merge";
          this._importReplaceConfirmed = false;
          this._render();
        });
      });

      const archiveMissingChk = root.querySelector("#aqs-archive-missing-chk");
      if (archiveMissingChk) {
        archiveMissingChk.addEventListener("change", () => {
          this._importArchiveMissing = Boolean(archiveMissingChk.checked);
        });
      }

      const confirmReplaceChk = root.querySelector("#aqs-confirm-replace-chk");
      if (confirmReplaceChk) {
        confirmReplaceChk.addEventListener("change", () => {
          this._importReplaceConfirmed = Boolean(confirmReplaceChk.checked);
        });
      }

      // أحداث نافذة تعديل/إنشاء الفئة
      if (this._catModal) {
        const ad = getAdapters();
        const updateLiveSlugDom = () => {
          const m = this._catModal;
          if (!m || m.mode !== "create") return;
          const d = m.data;
          const game = this._getActiveGame();
          const isGroupMode = d.entityType === "group" && game.usesGroups;
          const curSlug = String(d.id || "").trim().toLowerCase();
          const validFmt = !curSlug || /^[a-z0-9][a-z0-9_-]{1,47}$/.test(curSlug);
          const taken = curSlug
            ? isGroupMode
              ? this._getAllPlatformGroups().some((g) => String(g.id || "").toLowerCase() === curSlug)
              : this._catalog.some((c) => String(c.id || "").toLowerCase() === curSlug)
            : false;

          const statusEl = root.querySelector("#aqs-cm-slug-status");
          if (statusEl) {
            if (!curSlug) {
              statusEl.className = "aqs-hint-note";
              statusEl.textContent = "يُقترح تلقائياً بحروف إنجليزية عند كتابة الاسم";
            } else if (!validFmt) {
              statusEl.className = "aqs-badge aqs-badge-archived";
              statusEl.textContent = "⚠️ حروف إنجليزية وأرقام وشرطات فقط (حرفان+)";
            } else if (taken) {
              statusEl.className = "aqs-badge aqs-badge-archived";
              statusEl.textContent = `❌ المعرّف «${curSlug}» مستخدم مسبقاً`;
            } else {
              statusEl.className = "aqs-badge aqs-badge-pub";
              statusEl.textContent = "✅ المعرّف متاح";
            }
          }

          const saveBtn = root.querySelector("[data-aqs-action='save-cat-modal']");
          if (saveBtn) saveBtn.disabled = Boolean(taken || !validFmt);

          const pName = root.querySelector("#aqs-cm-preview-name");
          if (pName) pName.textContent = d.name || (isGroupMode ? "اسم المجموعة الرئيسية" : "اسم الفئة");

          const pathsWrap = root.querySelector("#aqs-cm-paths-preview");
          if (pathsWrap && ad && typeof ad.buildStandardCategoryPaths === "function") {
            const p = ad.buildStandardCategoryPaths(game.id, curSlug || "new-category");
            const df = pathsWrap.querySelector("[data-cm-path='dataFile']");
            const cp = pathsWrap.querySelector("[data-cm-path='coverPath']");
            const ap = pathsWrap.querySelector("[data-cm-path='assetsPath']");
            if (df) df.textContent = p.dataFile;
            if (cp) cp.textContent = p.coverPath;
            if (ap) ap.textContent = p.assetsPath;
          }
        };

        root.querySelectorAll("[data-cm-entity-type]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const nextType = btn.dataset.cmEntityType === "group" ? "group" : "category";
            this._catModal.data.entityType = nextType;
            if (nextType === "group" && (!this._catModal.data.icon || this._catModal.data.icon === "🎯")) {
              this._catModal.data.icon = "📁";
            } else if (nextType === "category" && this._catModal.data.icon === "📁") {
              this._catModal.data.icon = this._getActiveGame().icon || "🎯";
            }
            this._render();
          });
        });

        const gameSel = root.querySelector("[data-cm-game-id]");
        if (gameSel) {
          gameSel.addEventListener("change", () => {
            const nextGid = gameSel.value;
            this._catModal.data.gameId = nextGid;
            if (nextGid !== this._activeGameId) {
              this._activeGameId = nextGid;
              this._reloadActiveData();
            }
            const nextGame = this._getActiveGame();
            if (!nextGame.usesGroups) this._catModal.data.entityType = "category";
            this._render();
          });
        }

        root.querySelectorAll("[data-cm-toggle-inline-group]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this._catModal.inlineNewGroupOpen = !this._catModal.inlineNewGroupOpen;
            this._render();
          });
        });

        root.querySelectorAll("[data-cm-inline-field]").forEach((el) => {
          const fk = el.dataset.cmInlineField;
          el.addEventListener("input", (e) => {
            this._catModal[fk] = e.target.value;
            if (fk === "inlineGroupSlug") {
              this._catModal.inlineGroupSlugTouched = Boolean(String(e.target.value || "").trim());
            } else if (fk === "inlineGroupName" && !this._catModal.inlineGroupSlugTouched && ad && typeof ad.suggestEnglishSlug === "function") {
              const sug = ad.suggestEnglishSlug(e.target.value, "grp");
              this._catModal.inlineGroupSlug = sug;
              const slEl = root.querySelector("#aqs-cm-inline-slug");
              if (slEl) slEl.value = sug;
            }
          });
        });

        root.querySelectorAll("[data-cm-field]").forEach((el) => {
          const k = el.dataset.cmField;
          const evt = el.tagName === "SELECT" || el.type === "color" ? "change" : "input";
          el.addEventListener(evt, (e) => {
            this._catModal.data[k] = e.target.value;
            if (k === "id" && this._catModal.mode === "create") {
              this._catModal.slugTouched = Boolean(String(e.target.value || "").trim());
              updateLiveSlugDom();
              return;
            }
            if (k === "name" && this._catModal.mode === "create") {
              if (!this._catModal.slugTouched && ad && typeof ad.suggestEnglishSlug === "function") {
                const sug = ad.suggestEnglishSlug(e.target.value, this._catModal.data.entityType === "group" ? "grp" : "cat");
                this._catModal.data.id = sug;
                const idInp = root.querySelector("#aqs-cm-id-input");
                if (idInp) idInp.value = sug;
              }
              updateLiveSlugDom();
              return;
            }
            if (k === "groupId" || k === "color") this._render();
          });
        });
        root.querySelectorAll("[data-cm-status]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const st = btn.dataset.cmStatus;
            if (st === "archived") {
              this._catModal.data.isActive = false;
              this._catModal.data.archived = true;
            } else if (st === "draft") {
              this._catModal.data.isActive = false;
              this._catModal.data.archived = false;
            } else {
              this._catModal.data.isActive = true;
              this._catModal.data.archived = false;
            }
            this._render();
          });
        });
        root.querySelectorAll("[data-cm-active]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const active = btn.dataset.cmActive === "true";
            this._catModal.data.isActive = active;
            if (active) this._catModal.data.archived = false;
            this._render();
          });
        });
        root.querySelectorAll("[data-cm-pick-icon]").forEach((btn) => {
          btn.addEventListener("click", () => { this._catModal.data.icon = btn.dataset.cmPickIcon; this._render(); });
        });
        root.querySelectorAll("[data-cm-pick-color]").forEach((btn) => {
          btn.addEventListener("click", () => { this._catModal.data.color = btn.dataset.cmPickColor; this._render(); });
        });
        const cmUp = root.querySelector("#aqs-cm-cover-upload");
        if (cmUp) {
          cmUp.addEventListener("change", async () => {
            const file = cmUp.files && cmUp.files[0];
            if (!file) return;
            try {
              const res = await compressAndUploadImage(file, { mode: "cover", categoryId: this._catModal.data.id || "covers" });
              this._catModal.data.coverPhoto = res.url;
              this._setBanner("success", "✅ تم تجهيز الغلاف بنجاح.");
            } catch (err) {
              this._setBanner("error", err.message || "فشل معالجة الغلاف.");
            }
            this._render();
          });
        }
      }

      // أحداث معاينة اللاعب
      if (this._previewModal) {
        root.querySelectorAll("[data-preview-action]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.previewAction === "next-clue") {
              const maxC = Array.isArray(this._previewModal.q.clues) ? this._previewModal.q.clues.length : 0;
              if (this._previewModal.revealedClues < maxC) this._previewModal.revealedClues++;
            } else if (btn.dataset.previewAction === "toggle-answer") {
              this._previewModal.showAnswer = !this._previewModal.showAnswer;
            }
            this._render();
          });
        });
      }

      // أحداث نافذة التطابق الشامل (القفز السريع لأي دولة عربية أو مجموعة)
      root.querySelectorAll("[data-parity-jump-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cid = btn.dataset.parityJumpCat;
          if (!cid) return;
          this._parityModal = null;
          this._activeGameId = "seen-jeem";
          this._reloadActiveData();
          this._enterCategory(cid, { tab: "browser" });
        });
      });

      root.querySelectorAll("[data-parity-jump-group]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gid = btn.dataset.parityJumpGroup || "all";
          this._parityModal = null;
          this._enterGame("seen-jeem", { groupFilter: gid });
        });
      });
    }
  }

  window.AlMaidanAdminQuestionStudio = new MasterContentStudioController();
})();
