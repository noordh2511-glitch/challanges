/**
 * واجهة «محرّر بنك الأسئلة المحلي» داخل لوحة الإدارة (#bank-manager-modal)
 * - مخصصة للأدمن فقط
 * - سحب Google Sheets وحفظه في IndexedDB + مفتاح الاعتماد على النسخة المحلية
 * - تعديل وإضافة وحذف الفئات والأسئلة مع معاينة الصور وتنقية فورية عبر sheetSanitizer.js
 * - تصدير كامل أو للفئة المحددة (questions.js / CSV بترميز UTF-8 BOM / JSON)
 * - رفع ملفات (JSON / CSV / questions.js) مع شاشة معاينة الفروقات (Diff Preview) والدمج الذكي بدون تكرار + زر التراجع
 */
(function () {
  "use strict";

  const PAGE_SIZE = 30;

  const GROUP_OPTIONS = Object.freeze([
    { id: "", label: "تلقائي / بدون مجموعة" },
    { id: "jordan", label: "🇯🇴 الأردن" },
    { id: "arab-countries", label: "🌍 الدول العربية" },
    { id: "islamic", label: "🕌 إسلاميات" },
    { id: "movies-series", label: "🎬 أفلام ومسلسلات" },
    { id: "football", label: "⚽ كرة القدم" },
    { id: "sports", label: "🏅 رياضات أخرى" },
    { id: "lifestyle", label: "✨ لايف ستايل" },
    { id: "culture-geo", label: "🌍 ثقافة وجغرافيا وتاريخ" },
    { id: "science-tech", label: "🔬 علوم وتقنية وطب" },
    { id: "entertainment", label: "🎭 فنون وترفيه" },
    { id: "puzzles", label: "🧩 ألغاز وذكاء" },
    { id: "visual", label: "👁️ تحديات بصرية وصور" },
    { id: "charades", label: "🎭 من غير كلام" },
    { id: "general-misc", label: "📚 منوّعات عامة" }
  ]);

  const VISUAL_TYPE_OPTIONS = Object.freeze([
    { id: "normal", label: "عادي (normal)" },
    { id: "blur", label: "تغبيش صورة (blur)" },
    { id: "zoom", label: "تقريب صورة (zoom)" },
    { id: "multi-image", label: "اربط الصور (multi-image)" },
    { id: "memory", label: "تحدي الذاكرة (memory)" },
    { id: "differences", label: "أوجد الفروقات (differences)" },
    { id: "spot-diff", label: "فروقات صورتين (spot-diff)" },
    { id: "invert", label: "ألوان معكوسة (invert)" },
    { id: "silhouette", label: "ظل أسود (silhouette)" },
    { id: "audio", label: "تحدي صوتي (audio)" },
    { id: "video", label: "🎬 فيديو مشهد (video)" }
  ]);

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateArabic(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return "—";
    try {
      return new Intl.DateTimeFormat("ar-JO", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(n));
    } catch (_err) {
      return new Date(n).toLocaleString("ar");
    }
  }

  function downloadBlobFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error(`تعذّر قراءة الملف «${file.name}».`));
      reader.readAsText(file, "UTF-8");
    });
  }

  function appendCacheBuster(url) {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}_t=${Date.now()}`;
  }

  class LocalBankEditorController {
    constructor() {
      this._hooks = {};
      this._selectedCatId = "";
      this._searchQuery = "";
      this._pointsFilter = "all";
      this._visualFilter = "all";
      this._page = 1;
      this._exportScope = "all"; // "all" | "selected"
      this._categoryFormMode = null; // null | "add" | "edit"
      this._questionFormState = null; // null | { mode: "add"|"edit", question: {...}, originalId: "" }
      this._pendingDiff = null; // { fileNames, diff, firebaseDiff, firebaseDiffError }
      this._cloudPublishing = false;
      this._cloudProgress = null;
      this._cloudPublishResult = null;
      this._pulling = false;
      this._feedback = null; // { type: "info"|"success"|"warning"|"error", text: "" }
    }

    configure(hooks = {}) {
      this._hooks = { ...this._hooks, ...hooks };
    }

    _isAdmin() {
      if (typeof this._hooks.isAdminAllowed === "function") return Boolean(this._hooks.isAdminAllowed());
      return Boolean(
        window.SeenJeemAdminConfig &&
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.SeenJeemAdminConfig.isCurrentUserAdmin()
      );
    }

    _toast(msg, type = "info") {
      if (typeof this._hooks.showToast === "function") {
        this._hooks.showToast(msg, type);
      } else if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, type);
      }
    }

    _confirm(title, message, confirmText, onConfirm) {
      if (typeof this._hooks.openConfirmDialog === "function") {
        this._hooks.openConfirmDialog({ title, message, confirmText, onConfirm });
      } else if (window.confirm(`${title}\n\n${message}`)) {
        onConfirm();
      }
    }

    _setFeedback(type, text) {
      this._feedback = text ? { type, text } : null;
    }

    _notifyBankChanged() {
      if (typeof this._hooks.onBankChanged === "function") {
        this._hooks.onBankChanged();
      }
    }

    _getStore() {
      return window.AlMaidanLocalBankStore || null;
    }

    _getWorkingCategories() {
      const store = this._getStore();
      if (!store) return [];
      const saved = store.getCategories();
      if (saved.length > 0) return saved;
      // إن لم تُسحب نسخة محلية بعد، نسمح بتهيئتها من البنك الحالي عند أول تعديل أو استيراد
      return [];
    }

    _ensureLocalSeedOrEmpty() {
      const store = this._getStore();
      if (!store) return [];
      const saved = store.getCategories();
      if (saved.length > 0) return saved;
      if (typeof this._hooks.getCurrentOfficialBank === "function") {
        const cur = this._hooks.getCurrentOfficialBank();
        if (Array.isArray(cur) && cur.length > 0) return store.cloneCategories(cur);
      }
      return [];
    }

    async _pullFromGoogleSheets() {
      if (!this._isAdmin()) return;
      const store = this._getStore();
      const sanitizer = window.SeenJeemSheetSanitizer;
      const cfg = window.SEEN_JEEM_SHEETS_CONFIG;
      if (!store || !sanitizer) {
        this._setFeedback("error", "مكوّنات التخزين أو المنقّي غير جاهزة.");
        this.render();
        return;
      }
      if (!cfg || !cfg.categoriesCsvUrl || !cfg.questionsCsvUrl) {
        this._setFeedback("warning", "لم يتم إعداد روابط categoriesCsvUrl و questionsCsvUrl في sheets-config.js.");
        this.render();
        return;
      }

      const executePull = async () => {
        this._pulling = true;
        this._setFeedback("info", "⏳ جاري سحب أحدث بيانات Google Sheets وتنقيتها وحفظها في IndexedDB...");
        this.render();

        try {
          const [catRes, qRes] = await Promise.all([
            fetch(appendCacheBuster(cfg.categoriesCsvUrl), { cache: "no-store" }),
            fetch(appendCacheBuster(cfg.questionsCsvUrl), { cache: "no-store" })
          ]);
          if (!catRes.ok || !qRes.ok) {
            throw new Error(`فشل الاتصال بالشيت (HTTP ${catRes.status} / ${qRes.status})`);
          }
          const [catCsv, qCsv] = await Promise.all([catRes.text(), qRes.text()]);

          const localKnownIds =
            typeof this._hooks.getLocalKnownCategoryIds === "function"
              ? this._hooks.getLocalKnownCategoryIds()
              : [];
          const parsed = sanitizer.sanitizeSheetsCsvToCategories(catCsv, qCsv, localKnownIds);

          // إكمال بيانات الفئات _shellOnly من البيانات الأساسية المحلية إن وُجدت حتى تكون كل فئة كاملة الحقول
          const fallbackMetaMap = new Map();
          if (typeof this._hooks.getBaseCategoriesMeta === "function") {
            (this._hooks.getBaseCategoriesMeta() || []).forEach((c) => {
              if (c && c.id) fallbackMetaMap.set(c.id, c);
            });
          }

          const hydratedCats = (parsed.categories || []).map((c) => {
            if (c._shellOnly && fallbackMetaMap.has(c.id)) {
              const base = fallbackMetaMap.get(c.id);
              return {
                id: c.id,
                name: base.name || c.id,
                icon: base.icon || "🎯",
                color: base.color || "#06b6d4",
                description: base.description || "",
                group: base.group,
                image: base.image,
                questions: c.questions || []
              };
            }
            return {
              id: c.id,
              name: c.name || c.id,
              icon: c.icon || "🎯",
              color: c.color || "#06b6d4",
              description: c.description || "",
              group: c.group,
              image: c.image,
              questions: c.questions || []
            };
          });

          const prevCats = store.getCategories();
          if (prevCats.length > 0) {
            await store.saveUndoSnapshot(prevCats, "قبل سحب Google Sheets");
          }

          const saveRes = await store.saveBank(hydratedCats, {
            source: "sheets",
            pulledAt: Date.now(),
            diagnostics: parsed.diagnostics
          });
          store.setEnabled(true);

          if (!this._selectedCatId || !hydratedCats.some((c) => c.id === this._selectedCatId)) {
            this._selectedCatId = (hydratedCats[0] && hydratedCats[0].id) || "";
          }
          this._page = 1;
          this._pendingDiff = null;
          this._categoryFormMode = null;
          this._questionFormState = null;

          const qTotal = hydratedCats.reduce((s, c) => s + (c.questions ? c.questions.length : 0), 0);
          this._setFeedback(
            "success",
            `✅ تم سحب ${hydratedCats.length} فئة و ${qTotal} سؤالاً صالحاً من Google Sheets وحفظها في ${saveRes.storage === "indexeddb" ? "IndexedDB" : "التخزين المحلي"} وتفعيل النسخة المحلية المعدّلة.`
          );
          this._toast(`✅ تم سحب ${qTotal} سؤالاً للنسخة المحلية بنجاح!`, "success");
          this._notifyBankChanged();
        } catch (err) {
          this._setFeedback("error", `❌ تعذّر سحب بنك الشيت: ${(err && err.message) || "تأكد من الاتصال بالإنترنت."}`);
          this._toast("❌ تعذّر سحب بيانات Google Sheets حالياً", "warning");
        } finally {
          this._pulling = false;
          this.render();
        }
      };

      const existing = store.getCategories();
      if (existing.length > 0) {
        this._confirm(
          "سحب أحدث نسخة من Google Sheets؟",
          "لديك نسخة محلية محفوظة حالياً. سيؤدي السحب إلى استبدال النسخة المحلية ببيانات Google Sheets الحالية (مع حفظ نسخة تراجع تلقائية قبل السحب).",
          "⬇️ نعم، اسحب من الشيت",
          () => executePull()
        );
      } else {
        await executePull();
      }
    }

    async _handleFilesSelected(fileList) {
      const store = this._getStore();
      if (!store || !fileList || fileList.length === 0) return;

      try {
        this._cloudPublishResult = null;
        this._cloudProgress = null;
        this._setFeedback("info", "⏳ جاري تحليل وتنقية الملف المرفوع وحساب الفروقات مقابل البنك الأساسي وFirebase...");
        this.render();

        const filesArr = Array.from(fileList);
        const fileEntries = await Promise.all(
          filesArr.map(async (f) => ({
            name: f.name,
            text: await readFileAsText(f)
          }))
        );

        const parsedUpload = store.parseUploadedFiles(fileEntries, {
          fallbackCategoryId: this._selectedCatId || ""
        });
        const baseCats = this._ensureLocalSeedOrEmpty();
        const diff = store.computeSmartMergeDiff(baseCats, parsedUpload);

        // حساب الفروقات الذكية مقابل البنك الأساسي + تعديلات Firebase الحالية للنشر المباشر لجميع اللاعبين
        let firebaseDiff = null;
        let firebaseDiffError = "";
        const platform = window.AlMaidanPlatform;
        if (platform && typeof platform.prepareSmartBankDiff === "function") {
          try {
            firebaseDiff = await platform.prepareSmartBankDiff(fileEntries, {
              fallbackCategoryId: this._selectedCatId || ""
            });
          } catch (fbErr) {
            firebaseDiffError = (fbErr && fbErr.message) || "تعذّر الاتصال بـ Firebase لحساب فروقات السيرفر.";
          }
        }

        this._pendingDiff = {
          fileNames: filesArr.map((f) => f.name).join(" + "),
          fileEntries,
          diff,
          firebaseDiff,
          firebaseDiffError
        };
        if (firebaseDiffError) {
          this._setFeedback("error", firebaseDiffError);
        } else {
          this._setFeedback(
            "info",
            `🔍 اكتمل فحص الملف (${this._pendingDiff.fileNames}) — راجع ملخص الفروقات أدناه ثم اضغط «نشر الفروقات لجميع اللاعبين عبر Firebase».`
          );
        }
      } catch (err) {
        this._pendingDiff = null;
        this._setFeedback("error", `❌ ${(err && err.message) || "تعذّر قراءة الملف المرفوع."}`);
      }
      this.render();
    }

    async _publishPendingToFirebase() {
      if (!this._pendingDiff || this._cloudPublishing) return;
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.publishSmartBankDiff !== "function") {
        this._setFeedback("error", "❌ خدمة المزامنة السحابية (platformService.js) غير متوفرة — لم يتم النشر للاعبين.");
        this.render();
        return;
      }

      const { fileNames, fileEntries, diff } = this._pendingDiff;
      let fbDiff = this._pendingDiff.firebaseDiff;

      this._cloudPublishing = true;
      this._cloudPublishResult = null;
      this._cloudProgress = {
        percent: 3,
        completedItems: 0,
        totalItems: fbDiff ? fbDiff.summary.totalUploadItems : 0,
        completedBatches: 0,
        totalBatches: fbDiff ? Math.max(1, Math.ceil(fbDiff.summary.totalUploadItems / 75)) : 1,
        label: "⏳ جاري التحقق من فروقات السيرفر والاتصال بـ Firebase..."
      };
      this._setFeedback("info", "⏳ جاري رفع الفروقات على دفعات إلى Firebase Realtime Database...");
      this.render();

      try {
        if (!fbDiff && Array.isArray(fileEntries)) {
          fbDiff = await platform.prepareSmartBankDiff(fileEntries, {
            fallbackCategoryId: this._selectedCatId || ""
          });
          this._pendingDiff.firebaseDiff = fbDiff;
        }
        if (!fbDiff) {
          throw new Error("تعذّر تجهيز بيانات الفروقات للنشر على Firebase.");
        }

        const res = await platform.publishSmartBankDiff(fbDiff, {
          batchSize: 75,
          onProgress: (prog) => {
            this._cloudProgress = prog;
            const lbl = document.getElementById("lbe-cloud-progress-label");
            const pct = document.getElementById("lbe-cloud-progress-pct");
            const fill = document.getElementById("lbe-cloud-progress-fill");
            const sub = document.getElementById("lbe-cloud-progress-sub");
            if (lbl) lbl.textContent = prog.label || "";
            if (pct) pct.textContent = `${Number(prog.percent) || 0}%`;
            if (fill) fill.style.width = `${Math.min(100, Math.max(2, Number(prog.percent) || 0))}%`;
            if (sub) {
              sub.innerHTML = `تم رفع <strong>${Number(prog.completedItems) || 0}</strong> من أصل <strong>${Number(prog.totalItems) || 0}</strong> عنصر (دفعة ${Number(prog.completedBatches) || 0} / ${Number(prog.totalBatches) || 0})`;
            }
          }
        });

        // مزامنة النسخة المحلية فقط بعد نجاح الرفع السحابي الفعلي
        const store = this._getStore();
        if (store && store.isEnabled() && diff && Array.isArray(diff.mergedCategories) && diff.mergedCategories.length > 0) {
          await store.saveBank(diff.mergedCategories, { source: "firebase-synced" }).catch(() => {});
        }

        this._cloudPublishing = false;
        this._cloudProgress = null;
        this._pendingDiff = null;
        this._cloudPublishResult = {
          ...res,
          fileNames,
          publishedAt: Date.now()
        };

        const msg = res.noChanges
          ? "✅ جميع الأسئلة والفئات مطابقة تماماً للنسخة المنشورة حالياً على Firebase."
          : `✅ تم النشر لجميع اللاعبين بنجاح (إصدار #${res.bankVersion})`;
        this._setFeedback("success", msg);
        this._toast(msg, "success");
        this._notifyBankChanged();
      } catch (err) {
        // عدم الاكتفاء بالحفظ المحلي بصمت عند فشل الرفع إلى Firebase!
        this._cloudPublishing = false;
        this._cloudProgress = null;
        const errMsg = (err && err.message) || "❌ فشل الرفع إلى Firebase — لم يتم نشر التعديلات للاعبين.";
        this._setFeedback("error", errMsg);
        this._toast("❌ فشل الرفع إلى Firebase — راجع رسالة الخطأ!", "error");
      }
      this.render();
    }

    async _applyPendingImport(mode) {
      const store = this._getStore();
      if (!store || !this._pendingDiff || !this._pendingDiff.diff) return;

      const { diff, fileNames } = this._pendingDiff;
      const targetCategories = mode === "replace" ? diff.replaceCategories : diff.mergedCategories;

      if (!Array.isArray(targetCategories) || targetCategories.length === 0) {
        this._setFeedback("warning", "⚠️ لا توجد فئات أو أسئلة صالحة لتطبيقها من الملف المرفوع.");
        this.render();
        return;
      }

      try {
        // حفظ نسخة تراجع تلقائية قبل أي استيراد
        const currentBefore = this._ensureLocalSeedOrEmpty();
        if (currentBefore.length > 0) {
          await store.saveUndoSnapshot(
            currentBefore,
            mode === "replace" ? `قبل استبدال (${fileNames})` : `قبل دمج (${fileNames})`
          );
        }

        await store.saveBank(targetCategories, {
          source: mode === "replace" ? "import-replace" : "import-merge"
        });
        store.setEnabled(true);

        if (!this._selectedCatId || !targetCategories.some((c) => c.id === this._selectedCatId)) {
          this._selectedCatId = (targetCategories[0] && targetCategories[0].id) || "";
        }
        this._pendingDiff = null;
        this._page = 1;

        const totalQ = targetCategories.reduce((s, c) => s + (c.questions ? c.questions.length : 0), 0);
        const msg =
          mode === "replace"
            ? `♻️ تم استبدال البنك المحلي بالكامل (${targetCategories.length} فئة • ${totalQ} سؤالاً). يمكنك التراجع في أي لحظة.`
            : `🔀 تم الدمج الذكي بنجاح: +${diff.summary.addedCount} جديد • ✏️ ${diff.summary.updatedCount} محدّث • ♻️ ${diff.summary.unchangedOrDuplicateCount} بدون تكرار.`;
        this._setFeedback("success", msg);
        this._toast(msg, "success");
        this._notifyBankChanged();
      } catch (err) {
        this._setFeedback("error", `❌ تعذّر حفظ الاستيراد: ${(err && err.message) || ""}`);
      }
      this.render();
    }

    async _undoLastImport() {
      const store = this._getStore();
      if (!store) return;
      const res = await store.undoLastImport();
      if (!res.ok) {
        this._setFeedback("warning", res.error || "لا توجد نسخة سابقة.");
      } else {
        this._pendingDiff = null;
        this._setFeedback("success", "↶ تم التراجع واستعادة الحالة السابقة للبنك المحلي بنجاح!");
        this._toast("↶ تم التراجع عن آخر استيراد بنجاح", "info");
        this._notifyBankChanged();
      }
      this.render();
    }

    _getCategoriesForExport() {
      const cats = this._ensureLocalSeedOrEmpty();
      if (this._exportScope === "selected" && this._selectedCatId) {
        return cats.filter((c) => c.id === this._selectedCatId);
      }
      return cats;
    }

    _exportBank(format) {
      const store = this._getStore();
      if (!store) return;
      const cats = this._getCategoriesForExport();
      if (cats.length === 0) {
        this._toast("⚠️ لا توجد فئات لتصديرها — اسحب الشيت أولاً.", "warning");
        return;
      }
      const suffix = this._exportScope === "selected" && cats[0] ? `-${cats[0].id}` : "";

      if (format === "js") {
        const jsText = store.exportAsQuestionsJs(cats);
        downloadBlobFile(suffix ? `questions${suffix}.js` : "questions.js", jsText, "application/javascript;charset=utf-8");
        this._toast(`⬇️ تم تنزيل ${suffix ? `questions${suffix}.js` : "questions.js"} جاهزاً للنشر!`, "success");
      } else if (format === "csv") {
        const { categoriesCsv, questionsCsv } = store.exportAsCsvPair(cats);
        downloadBlobFile(`categories${suffix}.csv`, categoriesCsv, "text/csv;charset=utf-8");
        setTimeout(() => {
          downloadBlobFile(`questions${suffix}.csv`, questionsCsv, "text/csv;charset=utf-8");
        }, 280);
        this._toast("⬇️ تم تنزيل categories.csv و questions.csv بترميز UTF-8 (BOM)!", "success");
      } else if (format === "json") {
        const jsonText = store.exportAsJson(cats);
        downloadBlobFile(`taaleelah-bank${suffix}.json`, jsonText, "application/json;charset=utf-8");
        this._toast("⬇️ تم تنزيل النسخة الاحتياطية JSON بنجاح!", "success");
      }
    }

    async _saveCategoryForm(formEl) {
      const store = this._getStore();
      const sanitizer = window.SeenJeemSheetSanitizer;
      if (!store || !sanitizer || !formEl) return;

      const rawId = String((formEl.querySelector("#lbe-cat-id") || {}).value || "").trim();
      const rawName = String((formEl.querySelector("#lbe-cat-name") || {}).value || "").trim();
      const rawIcon = String((formEl.querySelector("#lbe-cat-icon") || {}).value || "🎯").trim();
      const rawColor = String((formEl.querySelector("#lbe-cat-color") || {}).value || "#06b6d4").trim();
      const rawDesc = String((formEl.querySelector("#lbe-cat-desc") || {}).value || "").trim();
      const rawGroup = String((formEl.querySelector("#lbe-cat-group") || {}).value || "").trim();

      if (!rawName) {
        this._setFeedback("warning", "يرجى إدخال اسم الفئة.");
        this.render();
        return;
      }

      const finalId = rawId || store.slugifyCategoryId(rawName);
      const cleanCat = sanitizer.sanitizeCategoryRow({
        id: finalId,
        name: rawName,
        icon: rawIcon,
        color: rawColor,
        description: rawDesc,
        group: rawGroup
      });
      if (!cleanCat) {
        this._setFeedback("error", "بيانات الفئة غير صالحة — تحقق من المعرّف والاسم.");
        this.render();
        return;
      }

      const cats = this._ensureLocalSeedOrEmpty();
      if (this._categoryFormMode === "add") {
        if (cats.some((c) => c.id === cleanCat.id)) {
          this._setFeedback("warning", `يوجد فئة أخرى بنفس المعرّف (${cleanCat.id}). اختر معرّفاً مختلفاً.`);
          this.render();
          return;
        }
        cats.unshift(cleanCat);
        this._selectedCatId = cleanCat.id;
      } else {
        const idx = cats.findIndex((c) => c.id === this._selectedCatId);
        if (idx === -1) return;
        const oldCat = cats[idx];
        const newId = cleanCat.id;
        if (newId !== oldCat.id && cats.some((c, i) => i !== idx && c.id === newId)) {
          this._setFeedback("warning", `المعرّف (${newId}) مستخدم لفئة أخرى.`);
          this.render();
          return;
        }
        cats[idx] = {
          ...cleanCat,
          questions: (oldCat.questions || []).map((q) => ({ ...q, categoryId: newId }))
        };
        this._selectedCatId = newId;
      }

      await store.saveBank(cats, { source: "local-edit" });
      store.setEnabled(true);
      this._categoryFormMode = null;
      this._setFeedback("success", `✅ تم حفظ الفئة «${cleanCat.name}» وتحديث البنك النشط فوراً.`);
      this._toast(`✅ تم حفظ الفئة «${cleanCat.name}»`, "success");
      this._notifyBankChanged();
      this.render();
    }

    _deleteSelectedCategory() {
      const store = this._getStore();
      if (!store || !this._selectedCatId) return;
      const cats = this._ensureLocalSeedOrEmpty();
      const target = cats.find((c) => c.id === this._selectedCatId);
      if (!target) return;

      this._confirm(
        `حذف الفئة «${target.name}»؟`,
        `سيتم حذف الفئة وجميع أسئلتها (${(target.questions || []).length} سؤالاً) من النسخة المحلية المعدّلة (يمكنك التراجع فوراً).`,
        "🗑️ نعم، احذف الفئة",
        async () => {
          await store.saveUndoSnapshot(cats, `قبل حذف فئة ${target.name}`);
          const next = cats.filter((c) => c.id !== target.id);
          await store.saveBank(next, { source: "local-edit" });
          store.setEnabled(true);
          this._selectedCatId = (next[0] && next[0].id) || "";
          this._categoryFormMode = null;
          this._questionFormState = null;
          this._page = 1;
          this._setFeedback("info", `🗑️ تم حذف الفئة «${target.name}» من النسخة المحلية.`);
          this._toast(`🗑️ تم حذف الفئة «${target.name}»`, "info");
          this._notifyBankChanged();
          this.render();
        }
      );
    }

    async _saveQuestionForm(formEl) {
      const store = this._getStore();
      const sanitizer = window.SeenJeemSheetSanitizer;
      if (!store || !sanitizer || !formEl || !this._questionFormState) return;

      const cats = this._ensureLocalSeedOrEmpty();
      const catIdx = cats.findIndex((c) => c.id === this._selectedCatId);
      if (catIdx === -1) return;
      const cat = cats[catIdx];

      const allIds = new Set();
      cats.forEach((c) => (c.questions || []).forEach((q) => { if (q && q.id) allIds.add(q.id); }));

      const val = (sel) => String((formEl.querySelector(sel) || {}).value || "").trim();
      const points = Number(val("#lbe-q-points")) || 200;
      const visualType = val("#lbe-q-vtype") || "normal";
      const rawId = val("#lbe-q-id");
      const origId = this._questionFormState.originalId || "";

      if (origId) allIds.delete(origId);
      let finalId = rawId;
      if (!finalId) {
        finalId = store.generateUniqueQuestionId(cat.id, points, allIds);
      } else if (allIds.has(finalId)) {
        this._setFeedback("warning", `المعرّف «${finalId}» مستخدم مسبقاً لسؤال آخر — اختر معرّفاً فريداً.`);
        this.render();
        return;
      }

      const imagesRaw = val("#lbe-q-images")
        .split(/\r?\n|\|/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join("|");

      const showPlusEl = formEl.querySelector("#lbe-q-showplus");
      const rawRow = {
        id: finalId,
        categoryId: cat.id,
        points,
        visualType,
        question: val("#lbe-q-text"),
        answer: val("#lbe-q-answer"),
        hint: val("#lbe-q-hint"),
        explanation: val("#lbe-q-explanation"),
        questionImage: val("#lbe-q-qimg"),
        answerImage: val("#lbe-q-aimg"),
        images: imagesRaw,
        blurLevel: val("#lbe-q-blur"),
        zoomLevel: val("#lbe-q-zoom"),
        zoomOrigin: val("#lbe-q-zoom-origin"),
        memorySeconds: val("#lbe-q-memory"),
        differencesCount: val("#lbe-q-diff"),
        showPlus: showPlusEl ? Boolean(showPlusEl.checked) : false,
        audioUrl: val("#lbe-q-audio"),
        audioStart: val("#lbe-q-audio-start"),
        audioEnd: val("#lbe-q-audio-end"),
        mediaId: val("#lbe-q-media-id"),
        videoType: val("#lbe-q-vtype-src"),
        videoUrl: val("#lbe-q-vurl"),
        videoId: val("#lbe-q-vid"),
        videoMode: val("#lbe-q-vmode"),
        startTime: val("#lbe-q-vstart"),
        questionEndTime: val("#lbe-q-vend"),
        endTime: val("#lbe-q-vend"),
        answerEndTime: val("#lbe-q-vrevend"),
        revealEndTime: val("#lbe-q-vrevend")
      };

      const res = sanitizer.sanitizeQuestionRow(rawRow, {
        defaultCategoryId: cat.id,
        allowLegacyLocalVisuals: true
      });
      if (!res.valid || !res.question) {
        this._setFeedback("error", `❌ تعذّر حفظ السؤال: تأكد من نص السؤال والإجابة وقيمة النقاط (200/400/600).`);
        this.render();
        return;
      }

      if (this._questionFormState.mode === "add") {
        cat.questions.unshift(res.question);
      } else {
        const qIdx = cat.questions.findIndex((q) => q.id === origId);
        if (qIdx >= 0) {
          cat.questions[qIdx] = res.question;
        } else {
          cat.questions.unshift(res.question);
        }
      }

      await store.saveBank(cats, { source: "local-edit" });
      store.setEnabled(true);
      this._questionFormState = null;
      this._setFeedback("success", `✅ تم حفظ السؤال (${res.question.id}) وتحديث اللعبة فوراً.`);
      this._toast("✅ تم حفظ السؤال وتحديث البنك بنجاح!", "success");
      this._notifyBankChanged();
      this.render();
    }

    _deleteQuestion(questionId) {
      const store = this._getStore();
      if (!store || !this._selectedCatId || !questionId) return;
      const cats = this._ensureLocalSeedOrEmpty();
      const cat = cats.find((c) => c.id === this._selectedCatId);
      if (!cat) return;
      const target = (cat.questions || []).find((q) => q.id === questionId);
      if (!target) return;

      this._confirm(
        "حذف السؤال من النسخة المحلية؟",
        `سيتم حذف السؤال (${target.id}): «${String(target.question || "").slice(0, 90)}»`,
        "🗑️ نعم، احذف السؤال",
        async () => {
          cat.questions = cat.questions.filter((q) => q.id !== questionId);
          await store.saveBank(cats, { source: "local-edit" });
          store.setEnabled(true);
          if (this._questionFormState && this._questionFormState.originalId === questionId) {
            this._questionFormState = null;
          }
          this._setFeedback("info", `🗑️ تم حذف السؤال (${questionId}) وتحديث البنك فوراً.`);
          this._toast("🗑️ تم حذف السؤال", "info");
          this._notifyBankChanged();
          this.render();
        }
      );
    }

    async openAddQuestionForm() {
      if (!this._isAdmin()) return;
      const store = this._getStore();
      if (!store) return;

      let categories = this._getWorkingCategories();
      if (categories.length === 0) {
        categories = this._ensureLocalSeedOrEmpty();
        if (categories.length > 0) {
          await store.saveBank(categories, { source: "official-seed" });
        }
      }

      if (categories.length === 0) {
        this._categoryFormMode = "add";
        this._questionFormState = null;
        this.render();
        return;
      }

      if (!this._selectedCatId || !categories.some((c) => c.id === this._selectedCatId)) {
        this._selectedCatId = categories[0].id;
      }
      this._categoryFormMode = null;
      this._questionFormState = {
        mode: "add",
        originalId: "",
        question: { id: "", points: 200, visualType: "normal", question: "", answer: "", hint: "", explanation: "", questionImage: "", answerImage: "" }
      };
      this.render();
      const form = document.getElementById("lbe-q-form");
      if (form) form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    render() {
      const qSlot = document.getElementById("bank-local-editor-questions-slot");
      const ioSlot = document.getElementById("bank-local-editor-io-slot");
      const legacyRoot = document.getElementById("bank-local-editor-section");
      const useDualSlots = Boolean(qSlot && ioSlot);

      if (!useDualSlots && !legacyRoot) return;

      if (!this._isAdmin()) {
        if (useDualSlots) {
          qSlot.hidden = true;
          qSlot.innerHTML = "";
          ioSlot.hidden = true;
          ioSlot.innerHTML = "";
        }
        if (legacyRoot) {
          legacyRoot.hidden = true;
          legacyRoot.innerHTML = "";
        }
        return;
      }

      if (useDualSlots) {
        qSlot.hidden = false;
        ioSlot.hidden = false;
      } else {
        legacyRoot.hidden = false;
      }

      const store = this._getStore();
      if (!store) {
        const msgHtml = `<p class="bank-export-note">تعذّر تحميل مخزن البنك المحلي.</p>`;
        if (useDualSlots) {
          qSlot.innerHTML = `<section class="bank-section">${msgHtml}</section>`;
          ioSlot.innerHTML = "";
        } else {
          legacyRoot.innerHTML = msgHtml;
        }
        return;
      }

      const st = store.getState();
      const categories = this._getWorkingCategories();
      if (categories.length > 0 && (!this._selectedCatId || !categories.some((c) => c.id === this._selectedCatId))) {
        this._selectedCatId = categories[0].id;
      }
      const activeCat = categories.find((c) => c.id === this._selectedCatId) || null;

      // تصفية الأسئلة في الفئة المحددة
      const allCatQuestions = activeCat && Array.isArray(activeCat.questions) ? activeCat.questions : [];
      const qNeedle = this._searchQuery.trim().toLowerCase();
      const filteredQuestions = allCatQuestions.filter((q) => {
        if (!q) return false;
        if (this._pointsFilter !== "all" && Number(q.points) !== Number(this._pointsFilter)) return false;
        const vt = String(q.visualType || "normal").toLowerCase();
        if (this._visualFilter !== "all" && vt !== this._visualFilter) return false;
        if (qNeedle) {
          const hay = `${q.id || ""} ${q.question || ""} ${q.answer || ""} ${q.hint || ""}`.toLowerCase();
          if (!hay.includes(qNeedle)) return false;
        }
        return true;
      });

      const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
      if (this._page > totalPages) this._page = totalPages;
      const startIdx = (this._page - 1) * PAGE_SIZE;
      const pageItems = filteredQuestions.slice(startIdx, startIdx + PAGE_SIZE);

      const feedbackHtml = this._feedback
        ? `<div class="bank-feedback-box is-${escapeHtml(this._feedback.type || "info")}" aria-live="polite">${escapeHtml(this._feedback.text)}</div>`
        : "";

      const controlsHtml = `
        <section class="bank-section lbe-controls-card" aria-label="حالة النسخة المحلية">
          <div class="bank-section-header lbe-header">
            <div class="lbe-header-title-wrap">
              <h3 class="bank-section-title">🛠️ محرّر بنك الأسئلة المحلي</h3>
              <p class="lbe-sub-status">
                ${
                  st.hasLocalBank
                    ? `محفوظ في IndexedDB: <strong>${st.categoriesCount}</strong> فئة • <strong>${st.questionsCount}</strong> سؤالاً • آخر تحديث: ${escapeHtml(formatDateArabic(st.updatedAt))}`
                    : "لم يتم سحب نسخة محلية للتعديل بعد — اضغط «سحب بنك الشيت» للبدء."
                }
              </p>
            </div>
            <span class="lbe-mode-badge ${st.enabled && st.hasLocalBank ? "is-active" : ""}">
              ${st.enabled && st.hasLocalBank ? "🟢 النسخة المحلية مفعّلة" : "☁️ المزامنة التلقائية مفعّلة"}
            </span>
          </div>

          <div class="lbe-top-controls">
            <button type="button" id="lbe-btn-pull-sheets" class="btn btn-primary btn-sm" ${this._pulling ? "disabled" : ""}>
              ${this._pulling ? "⏳ جاري سحب الشيت..." : "⬇️ سحب بنك الشيت للنسخة المحلية"}
            </button>

            <label class="lbe-toggle-pill" for="lbe-toggle-use-local">
              <input type="checkbox" id="lbe-toggle-use-local" ${st.enabled ? "checked" : ""} ${!st.hasLocalBank ? "disabled" : ""} />
              <span class="lbe-toggle-track" aria-hidden="true"></span>
              <span class="lbe-toggle-label">الاعتماد على النسخة المحلية المعدّلة</span>
            </label>

            ${
              st.hasUndo
                ? `<button type="button" id="lbe-btn-undo-import" class="btn btn-gold-outline btn-xs" title="${escapeHtml(st.undoReason || "استعادة الحالة السابقة")}">
                    ↶ تراجع عن آخر استيراد
                  </button>`
                : ""
            }
          </div>

          ${feedbackHtml}
        </section>
      `;

      const renderPagerHtml = (isBottom = false) =>
        totalPages > 1
          ? `<div class="lbe-pager">
              <button type="button" ${isBottom ? "" : 'id="lbe-page-prev"'} data-lbe-page="prev" class="btn btn-ghost btn-xxs" ${this._page <= 1 ? "disabled" : ""}>السابق</button>
              <span class="lbe-page-counter">صفحة <bdi dir="ltr">${this._page} / ${totalPages}</bdi></span>
              <button type="button" ${isBottom ? "" : 'id="lbe-page-next"'} data-lbe-page="next" class="btn btn-ghost btn-xxs" ${this._page >= totalPages ? "disabled" : ""}>التالي</button>
            </div>`
          : "";

      const editorHtml = `
        <section class="bank-section lbe-editor-box" aria-label="إدارة الفئات والأسئلة">
          <div class="lbe-cat-bar">
            <div class="lbe-cat-select-wrap">
              <label for="lbe-cat-select" class="input-label">📂 الفئة النشطة:</label>
              <select id="lbe-cat-select" class="lbe-select">
                ${
                  categories.length === 0
                    ? `<option value="">— لا توجد فئات محلية بعد —</option>`
                    : categories
                        .map(
                          (c) =>
                            `<option value="${escapeHtml(c.id)}" ${c.id === this._selectedCatId ? "selected" : ""}>${escapeHtml(c.icon || "🎯")} ${escapeHtml(c.name)} (${(c.questions || []).length} سؤال) [${escapeHtml(c.id)}]</option>`
                        )
                        .join("")
                }
              </select>
            </div>
            <div class="lbe-cat-actions">
              <button type="button" id="lbe-btn-add-cat" class="btn btn-primary btn-xs">➕ فئة جديدة</button>
              <button type="button" id="lbe-btn-edit-cat" class="btn btn-secondary btn-xs" ${!activeCat ? "disabled" : ""}>✏️ تعديل</button>
              <button type="button" id="lbe-btn-del-cat" class="btn btn-danger-outline btn-xs" ${!activeCat ? "disabled" : ""}>🗑️ حذف</button>
            </div>
          </div>

          ${this._categoryFormMode ? this._renderCategoryFormHtml(activeCat) : ""}

          ${
            activeCat
              ? `
            <div class="lbe-q-toolbar">
              <input type="search" id="lbe-q-search" class="text-input lbe-search-input" value="${escapeHtml(this._searchQuery)}" placeholder="🔍 ابحث بنص السؤال أو الإجابة أو الـ id..." autocomplete="off" />
              <div class="lbe-q-filters-row">
                <select id="lbe-filter-points" class="lbe-select lbe-select-xs" aria-label="فلترة النقاط">
                  <option value="all" ${this._pointsFilter === "all" ? "selected" : ""}>كل النقاط</option>
                  <option value="200" ${this._pointsFilter === "200" ? "selected" : ""}>200 نقطة</option>
                  <option value="400" ${this._pointsFilter === "400" ? "selected" : ""}>400 نقطة</option>
                  <option value="600" ${this._pointsFilter === "600" ? "selected" : ""}>600 نقطة</option>
                </select>
                <select id="lbe-filter-vtype" class="lbe-select lbe-select-xs" aria-label="فلترة النوع البصري">
                  <option value="all" ${this._visualFilter === "all" ? "selected" : ""}>كل الأنواع</option>
                  ${VISUAL_TYPE_OPTIONS.map(
                    (vt) => `<option value="${escapeHtml(vt.id)}" ${this._visualFilter === vt.id ? "selected" : ""}>${escapeHtml(vt.label)}</option>`
                  ).join("")}
                </select>
                <button type="button" id="lbe-btn-add-question" class="btn btn-primary btn-xs">➕ سؤال جديد</button>
              </div>
            </div>

            ${this._questionFormState ? this._renderQuestionFormHtml() : ""}

            <div class="lbe-q-meta-bar">
              <span>عرض <strong>${filteredQuestions.length}</strong> من أصل <strong>${allCatQuestions.length}</strong> سؤال في «${escapeHtml(activeCat.name)}»</span>
              ${renderPagerHtml(false)}
            </div>

            <div class="lbe-q-list">
              ${
                pageItems.length === 0
                  ? `<div class="bank-empty-state">لا توجد أسئلة مطابقة للفلتر الحالي. اضغط «➕ سؤال جديد» للإضافة.</div>`
                  : pageItems
                      .map((q, idx) => {
                        const rowNum = startIdx + idx + 1;
                        const vt = q.visualType || "normal";
                        const thumb = q.questionImage || (Array.isArray(q.images) && q.images[0]) || "";
                        return `
                          <article class="lbe-q-row">
                            <div class="lbe-q-badges">
                              <span class="lbe-q-num" dir="ltr">#${rowNum}</span>
                              <span class="lbe-pts-badge pts-${Number(q.points) || 200}">${Number(q.points) || 200} نقطة</span>
                              <span class="lbe-vt-badge">${escapeHtml(vt)}</span>
                              <code class="lbe-id-code" dir="ltr">${escapeHtml(q.id)}</code>
                            </div>

                            <div class="lbe-q-body">
                              <div class="lbe-q-content">
                                <div class="lbe-q-text">${escapeHtml(q.question)}</div>
                                <div class="lbe-q-answer">✅ الإجابة: <strong>${escapeHtml(q.answer)}</strong></div>
                                ${q.hint ? `<div class="lbe-q-hint">💡 التلميح: ${escapeHtml(q.hint)}</div>` : ""}
                              </div>
                              ${
                                thumb
                                  ? `<img src="${escapeHtml(thumb)}" alt="" class="lbe-q-thumb" loading="lazy" onerror="this.style.display='none'" />`
                                  : ""
                              }
                            </div>

                            <div class="lbe-q-row-actions">
                              <button type="button" class="btn btn-secondary btn-xxs" data-lbe-edit-q="${escapeHtml(q.id)}">✏️ تعديل</button>
                              <button type="button" class="btn btn-danger-outline btn-xxs" data-lbe-del-q="${escapeHtml(q.id)}">🗑️ حذف</button>
                            </div>
                          </article>
                        `;
                      })
                      .join("")
              }
            </div>

            ${totalPages > 1 && pageItems.length > 6 ? `<div class="lbe-q-meta-bar is-bottom"><span>التنقل بين الصفحات</span>${renderPagerHtml(true)}</div>` : ""}
          `
              : `<div class="bank-empty-state">اسحب بنك الشيت أو أنشئ فئة جديدة للبدء بتعديل الأسئلة مباشرة من هنا.</div>`
          }
        </section>
      `;

      const ioHtml = `
        <section class="bank-section lbe-io-card" aria-label="تنزيل البنك">
          <div class="bank-section-header lbe-io-head">
            <h3 class="bank-section-title">📤 تنزيل البنك المعدّل</h3>
            <select id="lbe-export-scope" class="lbe-select lbe-select-xs" aria-label="نطاق التصدير">
              <option value="all" ${this._exportScope === "all" ? "selected" : ""}>البنك الكامل (${categories.length} فئة)</option>
              ${
                activeCat
                  ? `<option value="selected" ${this._exportScope === "selected" ? "selected" : ""}>الفئة المحددة (${escapeHtml(activeCat.name)})</option>`
                  : ""
              }
            </select>
          </div>
          <div class="lbe-io-btns">
            <button type="button" id="lbe-btn-export-js" class="btn btn-amber btn-xs" ${categories.length === 0 ? "disabled" : ""}>⬇️ questions.js</button>
            <button type="button" id="lbe-btn-export-csv" class="btn btn-secondary btn-xs" ${categories.length === 0 ? "disabled" : ""}>⬇️ جدول CSV</button>
            <button type="button" id="lbe-btn-export-json" class="btn btn-secondary btn-xs" ${categories.length === 0 ? "disabled" : ""}>⬇️ ملف JSON</button>
          </div>
        </section>

        <section class="bank-section lbe-io-card" aria-label="الرفع والتحديث الذكي">
          <div class="bank-section-header lbe-io-head">
            <h3 class="bank-section-title">📥 الرفع والتحديث الذكي (Smart Upsert)</h3>
          </div>
          <label class="lbe-upload-dropzone" for="lbe-file-upload">
            <span class="lbe-upload-dropzone-icon" aria-hidden="true">⬆️</span>
            <span class="lbe-upload-dropzone-title">اختر ملفاً للرفع والتحديث بدون تكرار</span>
            <span class="lbe-upload-dropzone-sub">JSON / questions.js / CSV (ملف واحد أو ملفي categories + questions معاً)</span>
          </label>
          <input type="file" id="lbe-file-upload" accept=".json,.csv,.js,application/json,text/csv,text/javascript" multiple hidden />
          ${feedbackHtml}
          ${this._cloudPublishing && this._cloudProgress ? this._renderCloudProgressHtml() : ""}
          ${this._cloudPublishResult ? this._renderCloudConfirmHtml() : ""}
          ${this._pendingDiff && !this._cloudPublishing ? this._renderDiffPreviewHtml() : ""}
        </section>
      `;

      if (useDualSlots) {
        qSlot.innerHTML = `${controlsHtml}${editorHtml}`;
        ioSlot.innerHTML = ioHtml;
        this._bindEvents([qSlot, ioSlot], categories, activeCat);
      } else {
        legacyRoot.innerHTML = `${controlsHtml}${ioHtml}${editorHtml}`;
        this._bindEvents([legacyRoot], categories, activeCat);
      }
    }

    _renderCloudProgressHtml() {
      const prog = this._cloudProgress || {};
      const pct = Math.min(100, Math.max(2, Number(prog.percent) || 0));
      return `
        <div class="cap-banksync-progress-card" style="margin:12px 0;" aria-live="polite">
          <div class="cap-banksync-progress-top">
            <span id="lbe-cloud-progress-label">${escapeHtml(prog.label || "⏳ جاري رفع الفروقات إلى Firebase...")}</span>
            <strong id="lbe-cloud-progress-pct">${pct}%</strong>
          </div>
          <div class="cap-banksync-progress-track">
            <div class="cap-banksync-progress-fill" id="lbe-cloud-progress-fill" style="width:${pct}%"></div>
          </div>
          <div class="cap-banksync-progress-sub" id="lbe-cloud-progress-sub">
            تم رفع <strong>${Number(prog.completedItems) || 0}</strong> من أصل <strong>${Number(prog.totalItems) || 0}</strong> عنصر (دفعة ${Number(prog.completedBatches) || 0} / ${Number(prog.totalBatches) || 0})
          </div>
        </div>
      `;
    }

    _renderCloudConfirmHtml() {
      const res = this._cloudPublishResult;
      if (!res || !res.summary) return "";
      const s = res.summary;
      return `
        <div class="cap-banksync-confirm-card" style="margin:12px 0;" role="status" aria-live="polite">
          <div class="cap-banksync-confirm-head">
            <span class="cap-banksync-confirm-icon">✅</span>
            <div>
              <h4>${
                res.noChanges
                  ? "لا توجد فروقات جديدة — النسخة المنشورة متطابقة بالفعل"
                  : `تم النشر لجميع اللاعبين بنجاح (إصدار #${escapeHtml(String(res.bankVersion))})`
              }</h4>
              <p class="lbe-sub-status" style="margin:2px 0 0;">
                الملف: <strong>${escapeHtml(res.fileNames || "taaleelah-bank.json")}</strong> • ${escapeHtml(formatDateArabic(res.publishedAt))}
              </p>
            </div>
          </div>
          <div class="cap-banksync-kpi-grid">
            <div class="cap-banksync-kpi is-upd"><span>✏️ أسئلة تم تحديثها فعلياً على السيرفر</span><strong>${s.updatedQuestionsCount}</strong></div>
            <div class="cap-banksync-kpi is-add"><span>🆕 أسئلة جديدة أُضيفت</span><strong>${s.addedQuestionsCount}</strong></div>
            <div class="cap-banksync-kpi is-del"><span>🗑️ أسئلة قديمة حُذفت</span><strong>${Number(s.deletedQuestionsCount) || 0}</strong></div>
            <div class="cap-banksync-kpi is-skip"><span>♻️ أسئلة متطابقة تم تجاهلها دون تكرار</span><strong>${s.unchangedQuestionsCount}</strong></div>
            <div class="cap-banksync-kpi is-cat"><span>📂 فئات معدّلة أو جديدة</span><strong>${s.categoriesChangedCount}</strong></div>
          </div>
          <div class="cap-banksync-status-banner">
            🌐 <strong>حالة المزامنة العامة:</strong>
            ${
              res.noChanges
                ? "النسخة المنشورة محدثة بالكامل لدى جميع اللاعبين."
                : `تم النشر لجميع اللاعبين بنجاح (إصدار #${escapeHtml(String(res.bankVersion))})`
            }
          </div>
        </div>
      `;
    }

    _renderDiffPreviewHtml() {
      const { fileNames, diff, firebaseDiff, firebaseDiffError } = this._pendingDiff;
      const fbSummary = firebaseDiff && firebaseDiff.summary ? firebaseDiff.summary : null;
      const s = diff.summary;
      const rejected = (firebaseDiff && firebaseDiff.rejectedRows) || diff.rejectedRows || [];
      const addedCount = fbSummary ? fbSummary.addedQuestionsCount : s.addedCount;
      const updatedCount = fbSummary ? fbSummary.updatedQuestionsCount : s.updatedCount;
      const deletedCount = fbSummary ? Number(fbSummary.deletedQuestionsCount) || 0 : 0;
      const skippedCount = fbSummary ? fbSummary.unchangedQuestionsCount : s.unchangedOrDuplicateCount;
      const catsCount = fbSummary ? fbSummary.categoriesChangedCount : s.categoriesTouchedCount;
      const rejectedCount = fbSummary ? fbSummary.rejectedCount : s.rejectedCount;
      const totalCloudItems = fbSummary ? fbSummary.totalUploadItems : addedCount + updatedCount + deletedCount + catsCount;

      return `
        <div class="lbe-diff-card" aria-live="polite">
          <div class="lbe-diff-head">
            <h4>🔎 معاينة الفروقات الذكية قبل النشر (Smart Diff Preview)</h4>
            <span class="lbe-diff-file">${escapeHtml(fileNames)}</span>
          </div>

          ${
            firebaseDiffError
              ? `<div class="cap-banksync-error-box" style="margin-bottom:10px;" role="alert"><strong>🚨 تنبيه اتصال Firebase:</strong> <p>${escapeHtml(firebaseDiffError)}</p></div>`
              : ""
          }

          <div class="lbe-diff-grid">
            <div class="lbe-diff-kpi is-upd"><span>✏️ أسئلة معدّلة ستُحدّث</span><strong>${updatedCount}</strong></div>
            <div class="lbe-diff-kpi is-add"><span>🆕 أسئلة جديدة ستُضاف</span><strong>${addedCount}</strong></div>
            <div class="lbe-diff-kpi is-del"><span>🗑️ أسئلة قديمة ستُحذف</span><strong>${deletedCount}</strong></div>
            <div class="lbe-diff-kpi is-skip"><span>♻️ متطابقة سيتم تجاهلها</span><strong>${skippedCount}</strong></div>
            <div class="lbe-diff-kpi is-cat"><span>📂 فئات جديدة أو معدّلة</span><strong>${catsCount}</strong></div>
            <div class="lbe-diff-kpi is-err"><span>⚠️ صفوف بها أخطاء مستبعدة</span><strong>${rejectedCount}</strong></div>
          </div>

          ${
            rejected.length > 0
              ? `
            <details class="lbe-diff-errors" open>
              <summary>⚠️ تفاصيل الصفوف المستبعدة (${rejected.length})</summary>
              <ul>
                ${rejected
                  .slice(0, 20)
                  .map(
                    (r) =>
                      `<li><strong>سطر ${r.rowNumber || "—"}</strong> (${escapeHtml(r.fileName || "")}${r.id ? ` • ${escapeHtml(r.id)}` : ""}): ${escapeHtml(r.reason)}${r.preview ? ` — <em>«${escapeHtml(r.preview)}»</em>` : ""}</li>`
                  )
                  .join("")}
                ${rejected.length > 20 ? `<li>... و ${rejected.length - 20} صفوف أخرى مستبعدة.</li>` : ""}
              </ul>
            </details>
          `
              : ""
          }

          <div class="lbe-diff-actions">
            <button type="button" id="lbe-btn-publish-firebase" class="btn btn-primary btn-sm" ${fbSummary && totalCloudItems === 0 ? "disabled" : ""}>
              ${
                fbSummary && totalCloudItems === 0
                  ? "✅ لا توجد فروقات جديدة للرفع على السيرفر"
                  : `🚀 نشر الفروقات لجميع اللاعبين عبر Firebase (${totalCloudItems} عنصر)`
              }
            </button>
            <button type="button" id="lbe-btn-apply-merge" class="btn btn-secondary btn-sm">💾 حفظ محلي فقط (للتجربة على هذا الجهاز)</button>
            <button type="button" id="lbe-btn-apply-replace" class="btn btn-danger-outline btn-sm">♻️ استبدال محلي كامل</button>
            <button type="button" id="lbe-btn-cancel-diff" class="btn btn-ghost btn-sm">✕ إلغاء</button>
          </div>
        </div>
      `;
    }

    _renderCategoryFormHtml(activeCat) {
      const isEdit = this._categoryFormMode === "edit" && activeCat;
      const c = isEdit ? activeCat : { id: "", name: "", icon: "🎯", color: "#06b6d4", description: "", group: "" };
      return `
        <form id="lbe-cat-form" class="lbe-form-card">
          <div class="lbe-form-head">
            <strong>${isEdit ? `✏️ تعديل الفئة: ${escapeHtml(c.name)}` : "➕ إضافة فئة جديدة"}</strong>
            <button type="button" id="lbe-cat-form-cancel" class="btn btn-ghost btn-xxs">✕ إغلاق</button>
          </div>
          <div class="lbe-form-grid">
            <div class="lbe-field">
              <label for="lbe-cat-name" class="input-label">اسم الفئة *</label>
              <input type="text" id="lbe-cat-name" class="text-input" value="${escapeHtml(c.name)}" required maxlength="60" placeholder="مثال: جغرافيا الأردن" />
            </div>
            <div class="lbe-field">
              <label for="lbe-cat-id" class="input-label">المعرّف (id — يُولّد تلقائياً إن تُرك فارغاً)</label>
              <input type="text" id="lbe-cat-id" class="text-input" dir="ltr" value="${escapeHtml(c.id)}" maxlength="48" placeholder="jordan-geo" />
            </div>
            <div class="lbe-field">
              <label for="lbe-cat-icon" class="input-label">الأيقونة (Emoji)</label>
              <input type="text" id="lbe-cat-icon" class="text-input" value="${escapeHtml(c.icon || "🎯")}" maxlength="8" />
            </div>
            <div class="lbe-field">
              <label for="lbe-cat-color" class="input-label">اللون</label>
              <input type="color" id="lbe-cat-color" class="lbe-color-input" value="${/^#[0-9a-f]{6}$/i.test(c.color || "") ? escapeHtml(c.color) : "#06b6d4"}" />
            </div>
            <div class="lbe-field">
              <label for="lbe-cat-group" class="input-label">المجموعة (group)</label>
              <select id="lbe-cat-group" class="lbe-select">
                ${GROUP_OPTIONS.map(
                  (g) => `<option value="${escapeHtml(g.id)}" ${(c.group || "") === g.id ? "selected" : ""}>${escapeHtml(g.label)}</option>`
                ).join("")}
              </select>
            </div>
            <div class="lbe-field lbe-field-wide">
              <label for="lbe-cat-desc" class="input-label">الوصف القصير</label>
              <input type="text" id="lbe-cat-desc" class="text-input" value="${escapeHtml(c.description || "")}" maxlength="160" placeholder="وصف مختصر يظهر على بطاقة الفئة" />
            </div>
          </div>
          <div class="lbe-form-actions">
            <button type="submit" class="btn btn-primary btn-xs">💾 حفظ الفئة</button>
          </div>
        </form>
      `;
    }

    _renderQuestionFormHtml() {
      const st = this._questionFormState;
      const isEdit = st.mode === "edit";
      const q = st.question || {};
      const vt = String(q.visualType || "normal").toLowerCase();
      const imagesStr = Array.isArray(q.images) ? q.images.join("\n") : "";

      return `
        <form id="lbe-q-form" class="lbe-form-card">
          <div class="lbe-form-head">
            <strong>${isEdit ? `✏️ تعديل السؤال (${escapeHtml(q.id || "")})` : "➕ إضافة سؤال جديد"}</strong>
            <button type="button" id="lbe-q-form-cancel" class="btn btn-ghost btn-xxs">✕ إغلاق</button>
          </div>

          <div class="lbe-form-grid">
            <div class="lbe-field">
              <label for="lbe-q-id" class="input-label">معرّف السؤال (id — تلقائي عند الإضافة)</label>
              <input type="text" id="lbe-q-id" class="text-input" dir="ltr" value="${escapeHtml(q.id || "")}" placeholder="يُولّد تلقائياً إن تُرك فارغاً" />
            </div>
            <div class="lbe-field">
              <label for="lbe-q-points" class="input-label">النقاط *</label>
              <select id="lbe-q-points" class="lbe-select">
                <option value="200" ${Number(q.points) === 200 ? "selected" : ""}>200 نقطة</option>
                <option value="400" ${Number(q.points) === 400 ? "selected" : ""}>400 نقطة</option>
                <option value="600" ${Number(q.points) === 600 ? "selected" : ""}>600 نقطة</option>
              </select>
            </div>
            <div class="lbe-field">
              <label for="lbe-q-vtype" class="input-label">النوع البصري (visualType)</label>
              <select id="lbe-q-vtype" class="lbe-select">
                ${VISUAL_TYPE_OPTIONS.map(
                  (opt) => `<option value="${escapeHtml(opt.id)}" ${vt === opt.id ? "selected" : ""}>${escapeHtml(opt.label)}</option>`
                ).join("")}
              </select>
            </div>

            <div class="lbe-field lbe-field-wide">
              <label for="lbe-q-text" class="input-label">نص السؤال *</label>
              <textarea id="lbe-q-text" class="text-input" rows="2" required placeholder="اكتب نص السؤال هنا...">${escapeHtml(q.question || "")}</textarea>
            </div>

            <div class="lbe-field lbe-field-wide">
              <label for="lbe-q-answer" class="input-label">الإجابة الصحيحة *</label>
              <input type="text" id="lbe-q-answer" class="text-input" required value="${escapeHtml(q.answer || "")}" placeholder="الإجابة المعتمدة" />
            </div>

            <div class="lbe-field">
              <label for="lbe-q-hint" class="input-label">تلميح (hint — اختياري)</label>
              <input type="text" id="lbe-q-hint" class="text-input" value="${escapeHtml(q.hint || "")}" placeholder="تلميح يظهر عند الطلب" />
            </div>
            <div class="lbe-field">
              <label for="lbe-q-explanation" class="input-label">توضيح الإجابة (explanation — اختياري)</label>
              <input type="text" id="lbe-q-explanation" class="text-input" value="${escapeHtml(q.explanation || "")}" placeholder="معلومة إضافية بعد كشف الإجابة" />
            </div>

            <div class="lbe-field">
              <label for="lbe-q-qimg" class="input-label">صورة السؤال (questionImage)</label>
              <input type="text" id="lbe-q-qimg" class="text-input" dir="ltr" value="${escapeHtml(q.questionImage || "")}" placeholder="رابط أو مسار صورة السؤال" />
              <div class="cap-q-media-btn-row" style="margin-top:6px;">
                <button type="button" class="btn btn-secondary btn-xxs" data-lbe-pick-media="qimg" data-media-kind="image">📂 اختر من مكتبة اللعبة</button>
                <button type="button" class="btn btn-primary btn-xxs" data-lbe-upload-media="qimg" data-media-kind="image">⬆️ رفع جديد للمكتبة</button>
              </div>
              <div class="lbe-img-preview-box" id="lbe-qimg-preview" ${q.questionImage ? "" : "hidden"}>
                ${q.questionImage ? `<img src="${escapeHtml(q.questionImage)}" alt="معاينة صورة السؤال" />` : ""}
              </div>
            </div>
            <div class="lbe-field">
              <label for="lbe-q-aimg" class="input-label">صورة الإجابة (answerImage)</label>
              <input type="text" id="lbe-q-aimg" class="text-input" dir="ltr" value="${escapeHtml(q.answerImage || "")}" placeholder="رابط أو مسار صورة الإجابة" />
              <div class="cap-q-media-btn-row" style="margin-top:6px;">
                <button type="button" class="btn btn-secondary btn-xxs" data-lbe-pick-media="aimg" data-media-kind="image">📂 اختر من مكتبة اللعبة</button>
                <button type="button" class="btn btn-primary btn-xxs" data-lbe-upload-media="aimg" data-media-kind="image">⬆️ رفع جديد للمكتبة</button>
              </div>
              <div class="lbe-img-preview-box" id="lbe-aimg-preview" ${q.answerImage ? "" : "hidden"}>
                ${q.answerImage ? `<img src="${escapeHtml(q.answerImage)}" alt="معاينة صورة الإجابة" />` : ""}
              </div>
            </div>
            <input type="hidden" id="lbe-q-media-id" value="${escapeHtml(q.mediaId || "")}" />

            <div class="lbe-field lbe-field-wide" id="lbe-extra-visual-fields">
              <div class="lbe-form-grid">
                <div class="lbe-field lbe-field-wide" data-vt-show="multi-image spot-diff">
                  <label for="lbe-q-images" class="input-label">صور متعددة (رابط في كل سطر أو مفصولة بـ |)</label>
                  <textarea id="lbe-q-images" class="text-input" dir="ltr" rows="2" placeholder="img1.webp | img2.webp">${escapeHtml(imagesStr)}</textarea>
                </div>
                <div class="lbe-field" data-vt-show="blur">
                  <label for="lbe-q-blur" class="input-label">شدة التغبيش (blurLevel)</label>
                  <input type="number" id="lbe-q-blur" class="text-input" min="2" max="60" step="1" value="${escapeHtml(q.blurLevel !== undefined ? q.blurLevel : 10)}" />
                </div>
                <div class="lbe-field" data-vt-show="zoom">
                  <label for="lbe-q-zoom" class="input-label">درجة التقريب (zoomLevel)</label>
                  <input type="number" id="lbe-q-zoom" class="text-input" min="1.2" max="10" step="0.1" value="${escapeHtml(q.zoomLevel !== undefined ? q.zoomLevel : 3.8)}" />
                </div>
                <div class="lbe-field" data-vt-show="zoom">
                  <label for="lbe-q-zoom-origin" class="input-label">نقطة التقريب (zoomOrigin)</label>
                  <input type="text" id="lbe-q-zoom-origin" class="text-input" dir="ltr" value="${escapeHtml(q.zoomOrigin || "50% 50%")}" placeholder="50% 50%" />
                </div>
                <div class="lbe-field" data-vt-show="memory">
                  <label for="lbe-q-memory" class="input-label">ثواني الذاكرة (memorySeconds)</label>
                  <input type="number" id="lbe-q-memory" class="text-input" min="3" max="60" step="1" value="${escapeHtml(q.memorySeconds !== undefined ? q.memorySeconds : 10)}" />
                </div>
                <div class="lbe-field" data-vt-show="differences spot-diff">
                  <label for="lbe-q-diff" class="input-label">عدد الفروقات (differencesCount)</label>
                  <input type="number" id="lbe-q-diff" class="text-input" min="1" max="20" step="1" value="${escapeHtml(q.differencesCount !== undefined ? q.differencesCount : 5)}" />
                </div>
                <div class="lbe-field" data-vt-show="multi-image">
                  <label class="lbe-check-inline" for="lbe-q-showplus">
                    <input type="checkbox" id="lbe-q-showplus" ${q.showPlus === true ? "checked" : ""} />
                    <span>إظهار علامة (+) بين الصور (showPlus)</span>
                  </label>
                </div>
                <div class="lbe-field lbe-field-wide" data-vt-show="audio">
                  <label for="lbe-q-audio" class="input-label">رابط الصوت (audioUrl)</label>
                  <input type="text" id="lbe-q-audio" class="text-input" dir="ltr" value="${escapeHtml(q.audioUrl || "")}" placeholder="https://...mp3" />
                </div>
                <div class="lbe-field" data-vt-show="audio">
                  <label for="lbe-q-audio-start" class="input-label">بداية المقطع بالثواني (audioStart)</label>
                  <input type="number" id="lbe-q-audio-start" class="text-input" min="0" step="0.5" value="${escapeHtml(q.audioStart !== undefined ? q.audioStart : "")}" />
                </div>
                <div class="lbe-field" data-vt-show="audio">
                  <label for="lbe-q-audio-end" class="input-label">نهاية المقطع بالثواني (audioEnd)</label>
                  <input type="number" id="lbe-q-audio-end" class="text-input" min="0" step="0.5" value="${escapeHtml(q.audioEnd !== undefined ? q.audioEnd : "")}" />
                </div>
                <div class="lbe-field" data-vt-show="video">
                  <label for="lbe-q-vmode" class="input-label">نمط مشهد الفيديو (videoMode)</label>
                  <select id="lbe-q-vmode" class="lbe-select">
                    <option value="complete-scene"${String(q.videoMode || "") === "complete-scene" ? " selected" : ""}>🎬 أكمل المشهد (complete-scene)</option>
                    <option value="scene-question"${String(q.videoMode || "") !== "complete-scene" ? " selected" : ""}>🎥 سؤال على المشهد (scene-question)</option>
                  </select>
                </div>
                <div class="lbe-field" data-vt-show="video">
                  <label for="lbe-q-vtype-src" class="input-label">مصدر الفيديو (videoType)</label>
                  <select id="lbe-q-vtype-src" class="lbe-select">
                    <option value="mp4"${String(q.videoType || "") !== "youtube" ? " selected" : ""}>📁 مكتبة اللعبة / رابط MP4</option>
                    <option value="youtube"${String(q.videoType || "") === "youtube" ? " selected" : ""}>▶️ رابط يوتيوب (youtube)</option>
                  </select>
                </div>
                <div class="lbe-field lbe-field-wide" data-vt-show="video" id="lbe-v-mp4-wrap">
                  <label for="lbe-q-vurl" class="input-label">رابط الفيديو (videoUrl)</label>
                  <input type="text" id="lbe-q-vurl" class="text-input" dir="ltr" value="${escapeHtml(q.videoUrl || "")}" placeholder="https://... أو /assets/media/..." />
                  <div class="cap-q-media-btn-row" style="margin-top:6px;">
                    <button type="button" class="btn btn-secondary btn-xxs" data-lbe-pick-media="vurl" data-media-kind="video">📂 اختر من مكتبة اللعبة</button>
                    <button type="button" class="btn btn-primary btn-xxs" data-lbe-upload-media="vurl" data-media-kind="video">⬆️ رفع جديد للمكتبة وربطه مباشرة</button>
                  </div>
                </div>
                <div class="lbe-field lbe-field-wide" data-vt-show="video" id="lbe-v-yt-wrap">
                  <label for="lbe-q-vid" class="input-label">رابط يوتيوب أو معرّف الفيديو (videoId — استخراج تلقائي)</label>
                  <input type="text" id="lbe-q-vid" class="text-input" dir="ltr" value="${escapeHtml(q.videoId || "")}" placeholder="الصق أي رابط يوتيوب أو معرّف الـ 11 حرفاً" />
                </div>
                <div class="lbe-field" data-vt-show="video">
                  <label for="lbe-q-vstart" class="input-label">بداية المقطع بالثواني (startTime)</label>
                  <input type="number" id="lbe-q-vstart" class="text-input" min="0" step="0.5" value="${escapeHtml(q.startTime !== undefined ? q.startTime : 0)}" />
                </div>
                <div class="lbe-field" data-vt-show="video">
                  <label for="lbe-q-vend" class="input-label">🔒 توقيت التوقف قبل الجواب (بالثواني)</label>
                  <input type="number" id="lbe-q-vend" class="text-input" min="0.5" step="0.5" value="${escapeHtml(q.questionEndTime !== undefined && q.questionEndTime !== null ? q.questionEndTime : q.stopBeforeAnswer !== undefined && q.stopBeforeAnswer !== null ? q.stopBeforeAnswer : q.endTime !== undefined ? q.endTime : "")}" />
                </div>
                <div class="lbe-field" data-vt-show="video">
                  <label for="lbe-q-vrevend" class="input-label">نهاية مشهد الجواب (answerEndTime - اختياري)</label>
                  <input type="number" id="lbe-q-vrevend" class="text-input" min="1" step="0.5" value="${escapeHtml(q.answerEndTime !== undefined && q.answerEndTime !== null ? q.answerEndTime : q.revealEndTime !== undefined ? q.revealEndTime : "")}" />
                </div>
                <div class="lbe-field lbe-field-wide" data-vt-show="video">
                  <button type="button" id="lbe-btn-trim-preview" class="btn btn-amber btn-xs">✂️ معاينة القصّ قبل الحفظ</button>
                </div>
              </div>
            </div>
          </div>

          <div class="lbe-form-actions">
            <button type="submit" class="btn btn-primary btn-xs">💾 حفظ وتنقية السؤال</button>
          </div>
        </form>
      `;
    }

    _syncContextualVisualFields(formEl) {
      if (!formEl) return;
      const vt = String((formEl.querySelector("#lbe-q-vtype") || {}).value || "normal").toLowerCase();
      let anyVisible = false;
      formEl.querySelectorAll("[data-vt-show]").forEach((el) => {
        const list = String(el.getAttribute("data-vt-show") || "").split(/\s+/);
        const show = list.includes(vt);
        el.hidden = !show;
        if (show) anyVisible = true;
      });
      if (vt === "video") {
        const vSrc = String((formEl.querySelector("#lbe-q-vtype-src") || {}).value || "mp4").toLowerCase();
        const mp4Wrap = formEl.querySelector("#lbe-v-mp4-wrap");
        const ytWrap = formEl.querySelector("#lbe-v-yt-wrap");
        if (mp4Wrap) mp4Wrap.hidden = vSrc !== "mp4";
        if (ytWrap) ytWrap.hidden = vSrc !== "youtube";
      }
      const wrap = formEl.querySelector("#lbe-extra-visual-fields");
      if (wrap) wrap.hidden = !anyVisible;
    }

    _bindEvents(rootsInput, categories, activeCat) {
      const store = this._getStore();
      const roots = Array.isArray(rootsInput) ? rootsInput.filter(Boolean) : [rootsInput].filter(Boolean);
      const qOne = (sel) => {
        for (const r of roots) {
          const found = r.querySelector(sel);
          if (found) return found;
        }
        return null;
      };
      const qAll = (sel) => {
        const list = [];
        roots.forEach((r) => list.push(...r.querySelectorAll(sel)));
        return list;
      };

      const btnPull = qOne("#lbe-btn-pull-sheets");
      if (btnPull) btnPull.addEventListener("click", () => this._pullFromGoogleSheets());

      const toggleUseLocal = qOne("#lbe-toggle-use-local");
      if (toggleUseLocal && store) {
        toggleUseLocal.addEventListener("change", () => {
          const next = Boolean(toggleUseLocal.checked);
          store.setEnabled(next);
          this._setFeedback(
            "info",
            next
              ? "🟢 تم تفعيل الاعتماد على النسخة المحلية المعدّلة (لن تستبدلها المزامنة التلقائية)."
              : "☁️ تم العودة للاعتماد على مزامنة Google Sheets التلقائية."
          );
          this._toast(next ? "🟢 يعمل التطبيق الآن بالنسخة المحلية المعدّلة" : "☁️ عاد التطبيق لمزامنة الشيت التلقائية", "info");
          this._notifyBankChanged();
          this.render();
        });
      }

      const btnUndo = qOne("#lbe-btn-undo-import");
      if (btnUndo) btnUndo.addEventListener("click", () => this._undoLastImport());

      const exportScopeSel = qOne("#lbe-export-scope");
      if (exportScopeSel) {
        exportScopeSel.addEventListener("change", () => {
          this._exportScope = exportScopeSel.value === "selected" ? "selected" : "all";
        });
      }
      const btnExpJs = qOne("#lbe-btn-export-js");
      if (btnExpJs) btnExpJs.addEventListener("click", () => this._exportBank("js"));
      const btnExpCsv = qOne("#lbe-btn-export-csv");
      if (btnExpCsv) btnExpCsv.addEventListener("click", () => this._exportBank("csv"));
      const btnExpJson = qOne("#lbe-btn-export-json");
      if (btnExpJson) btnExpJson.addEventListener("click", () => this._exportBank("json"));

      const fileUpload = qOne("#lbe-file-upload");
      if (fileUpload) {
        fileUpload.addEventListener("change", () => {
          if (fileUpload.files && fileUpload.files.length > 0) {
            this._handleFilesSelected(fileUpload.files);
            fileUpload.value = "";
          }
        });
      }

      const btnPublishFb = qOne("#lbe-btn-publish-firebase");
      if (btnPublishFb) btnPublishFb.addEventListener("click", () => this._publishPendingToFirebase());

      const btnApplyMerge = qOne("#lbe-btn-apply-merge");
      if (btnApplyMerge) btnApplyMerge.addEventListener("click", () => this._applyPendingImport("merge"));
      const btnApplyReplace = qOne("#lbe-btn-apply-replace");
      if (btnApplyReplace) {
        btnApplyReplace.addEventListener("click", () => {
          this._confirm(
            "تأكيد الاستبدال الكامل بالملف المرفوع؟",
            "سيتم استبدال كامل النسخة المحلية الحالية بمحتوى الملف المرفوع فقط (سيتم حفظ نسخة تراجع تلقائية قبل الاستبدال).",
            "♻️ نعم، استبدل بالكامل",
            () => this._applyPendingImport("replace")
          );
        });
      }
      const btnCancelDiff = qOne("#lbe-btn-cancel-diff");
      if (btnCancelDiff) {
        btnCancelDiff.addEventListener("click", () => {
          this._pendingDiff = null;
          this._setFeedback("", "");
          this.render();
        });
      }

      const catSelect = qOne("#lbe-cat-select");
      if (catSelect) {
        catSelect.addEventListener("change", () => {
          this._selectedCatId = catSelect.value;
          this._page = 1;
          this._categoryFormMode = null;
          this._questionFormState = null;
          this.render();
        });
      }

      const btnAddCat = qOne("#lbe-btn-add-cat");
      if (btnAddCat) {
        btnAddCat.addEventListener("click", () => {
          this._categoryFormMode = "add";
          this._questionFormState = null;
          this.render();
        });
      }
      const btnEditCat = qOne("#lbe-btn-edit-cat");
      if (btnEditCat && activeCat) {
        btnEditCat.addEventListener("click", () => {
          this._categoryFormMode = "edit";
          this._questionFormState = null;
          this.render();
        });
      }
      const btnDelCat = qOne("#lbe-btn-del-cat");
      if (btnDelCat) btnDelCat.addEventListener("click", () => this._deleteSelectedCategory());

      const catForm = qOne("#lbe-cat-form");
      if (catForm) {
        catForm.addEventListener("submit", (e) => {
          e.preventDefault();
          this._saveCategoryForm(catForm);
        });
        const cancelCatBtn = catForm.querySelector("#lbe-cat-form-cancel");
        if (cancelCatBtn) {
          cancelCatBtn.addEventListener("click", () => {
            this._categoryFormMode = null;
            this.render();
          });
        }
      }

      const qSearch = qOne("#lbe-q-search");
      if (qSearch) {
        qSearch.addEventListener("input", () => {
          this._searchQuery = qSearch.value;
          this._page = 1;
          const pos = qSearch.selectionStart;
          this.render();
          const fresh = document.getElementById("lbe-q-search");
          if (fresh) {
            fresh.focus();
            try { fresh.setSelectionRange(pos, pos); } catch (_e) {}
          }
        });
      }

      const ptsFilter = qOne("#lbe-filter-points");
      if (ptsFilter) {
        ptsFilter.addEventListener("change", () => {
          this._pointsFilter = ptsFilter.value;
          this._page = 1;
          this.render();
        });
      }

      const vtFilter = qOne("#lbe-filter-vtype");
      if (vtFilter) {
        vtFilter.addEventListener("change", () => {
          this._visualFilter = vtFilter.value;
          this._page = 1;
          this.render();
        });
      }

      const btnAddQ = qOne("#lbe-btn-add-question");
      if (btnAddQ && activeCat) {
        btnAddQ.addEventListener("click", () => {
          this._categoryFormMode = null;
          this._questionFormState = {
            mode: "add",
            originalId: "",
            question: { id: "", points: 200, visualType: "normal", question: "", answer: "", hint: "", explanation: "", questionImage: "", answerImage: "" }
          };
          this.render();
        });
      }

      const qForm = qOne("#lbe-q-form");
      if (qForm) {
        this._syncContextualVisualFields(qForm);
        const vtSel = qForm.querySelector("#lbe-q-vtype");
        if (vtSel) {
          vtSel.addEventListener("change", () => this._syncContextualVisualFields(qForm));
        }
        const vSrcSel = qForm.querySelector("#lbe-q-vtype-src");
        if (vSrcSel) {
          vSrcSel.addEventListener("change", () => this._syncContextualVisualFields(qForm));
        }

        const ytInp = qForm.querySelector("#lbe-q-vid");
        if (ytInp) {
          const extractYt = () => {
            const fn =
              window.AlMaidanVideoScenePlayer && window.AlMaidanVideoScenePlayer.extractYouTubeId;
            if (!fn) return;
            const id = fn(ytInp.value);
            if (id && ytInp.value.trim() !== id) ytInp.value = id;
          };
          ytInp.addEventListener("input", extractYt);
          ytInp.addEventListener("paste", () => setTimeout(extractYt, 0));
        }

        const trimBtn = qForm.querySelector("#lbe-btn-trim-preview");
        if (trimBtn && window.AlMaidanQuestionsStudio) {
          trimBtn.addEventListener("click", () => {
            const gVal = (s) => String((qForm.querySelector(s) || {}).value || "").trim();
            window.AlMaidanQuestionsStudio.openVideoTrimPreview({
              videoType: gVal("#lbe-q-vtype-src") || "mp4",
              videoUrl: gVal("#lbe-q-vurl"),
              videoId: gVal("#lbe-q-vid"),
              videoMode: gVal("#lbe-q-vmode") || "complete-scene",
              startTime: gVal("#lbe-q-vstart"),
              questionEndTime: gVal("#lbe-q-vend"),
              endTime: gVal("#lbe-q-vend"),
              answerEndTime: gVal("#lbe-q-vrevend"),
              revealEndTime: gVal("#lbe-q-vrevend"),
              onSetStopTime: (sec) => {
                const endInp = qForm.querySelector("#lbe-q-vend");
                if (endInp) endInp.value = String(sec);
              }
            });
          });
        }

        const applyPickedMedia = (targetKey, item) => {
          if (!item) return;
          const midInp = qForm.querySelector("#lbe-q-media-id");
          if (targetKey === "vurl") {
            const inp = qForm.querySelector("#lbe-q-vurl");
            if (inp) inp.value = item.url;
            if (midInp) midInp.value = item.id;
          } else if (targetKey === "qimg") {
            const inp = qForm.querySelector("#lbe-q-qimg");
            if (inp) {
              inp.value = item.url;
              inp.dispatchEvent(new Event("input"));
            }
            if (midInp) midInp.value = item.id;
          } else if (targetKey === "aimg") {
            const inp = qForm.querySelector("#lbe-q-aimg");
            if (inp) {
              inp.value = item.url;
              inp.dispatchEvent(new Event("input"));
            }
          }
        };

        qForm.querySelectorAll("[data-lbe-pick-media]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (!window.AlMaidanQuestionsStudio) return;
            window.AlMaidanQuestionsStudio.openMediaPicker({
              mediaType: btn.dataset.mediaKind || "image",
              categoryId: this._selectedCatId || "general",
              onSelect: (picked) => applyPickedMedia(btn.dataset.lbePickMedia, picked)
            });
          });
        });

        qForm.querySelectorAll("[data-lbe-upload-media]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (!window.AlMaidanQuestionsStudio) return;
            const kind = btn.dataset.mediaKind || "image";
            const qText = String((qForm.querySelector("#lbe-q-text") || {}).value || "").trim().slice(0, 60);
            window.AlMaidanQuestionsStudio.triggerQuickUploadAndBind({
              accept: kind === "video" ? "video/mp4,video/webm,.mp4,.webm" : "image/*",
              categoryId: this._selectedCatId || "general",
              defaultTitle: qText,
              onUploaded: (uploaded) => applyPickedMedia(btn.dataset.lbeUploadMedia, uploaded)
            });
          });
        });

        const bindLivePreview = (inputId, previewId) => {
          const inp = qForm.querySelector(inputId);
          const box = qForm.querySelector(previewId);
          if (!inp || !box) return;
          inp.addEventListener("input", () => {
            const url = inp.value.trim();
            if (!url) {
              box.hidden = true;
              box.innerHTML = "";
            } else {
              box.hidden = false;
              box.innerHTML = `<img src="${escapeHtml(url)}" alt="معاينة" onerror="this.parentElement.hidden=true" />`;
            }
          });
        };
        bindLivePreview("#lbe-q-qimg", "#lbe-qimg-preview");
        bindLivePreview("#lbe-q-aimg", "#lbe-aimg-preview");

        qForm.addEventListener("submit", (e) => {
          e.preventDefault();
          this._saveQuestionForm(qForm);
        });
        const cancelQBtn = qForm.querySelector("#lbe-q-form-cancel");
        if (cancelQBtn) {
          cancelQBtn.addEventListener("click", () => {
            this._questionFormState = null;
            this.render();
          });
        }
      }

      qAll('[data-lbe-page="prev"]').forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this._page > 1) {
            this._page--;
            this.render();
          }
        });
      });
      qAll('[data-lbe-page="next"]').forEach((btn) => {
        btn.addEventListener("click", () => {
          this._page++;
          this.render();
        });
      });

      qAll("[data-lbe-edit-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const qId = btn.dataset.lbeEditQ;
          if (!activeCat || !qId) return;
          const found = (activeCat.questions || []).find((q) => q.id === qId);
          if (!found) return;
          this._categoryFormMode = null;
          this._questionFormState = {
            mode: "edit",
            originalId: found.id,
            question: { ...found }
          };
          this.render();
          const form = document.getElementById("lbe-q-form");
          if (form) form.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      });

      qAll("[data-lbe-del-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const qId = btn.dataset.lbeDelQ;
          if (qId) this._deleteQuestion(qId);
        });
      });
    }
  }

  window.AlMaidanLocalBankEditor = new LocalBankEditorController();
})();
