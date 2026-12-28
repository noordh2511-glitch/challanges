/**
 * واجهة «الملف الشخصي للاعب» المحدّثة — منصة «تعليلة»
 * الهيكل:
 *  - بطاقة هوية علوية (Top Identity Hero Card) + محرر سريع مدمج للاسم والأفاتار واللون + شريط المستوى والـ XP
 *  - 4 بطاقات أرقام بارزة (KPI Mini-Cards): إجمالي الجولات، الانتصارات، رصيد النقاط/الألماس، اللعبة الأكثر لعباً
 *  - 4 تبويبات منظّمة (Clean Pill Tabs):
 *    1) 📊 الإحصائيات وسجل الجولات (أداء كل لعبة + آخر 10 جولات)
 *    2) ✨ فئاتي ومساهماتي (الفئات الخاصة + حالة طلبات النشر العام الحية من Firebase)
 *    3) 🏆 الإنجازات والأوسمة (6 أوسمة تحفيزية تُفتح تلقائياً)
 *    4) ⚙️ إعدادات الحساب (الصوت، الاهتزاز، المظهر، المفضلة، حالة تذكّرني، تسجيل الخروج)
 */
(function () {
  "use strict";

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
    if (!Number.isFinite(n) || n <= 0) return "حديثاً";
    try {
      return new Intl.DateTimeFormat("ar-JO", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(n));
    } catch (_err) {
      return new Date(n).toLocaleDateString("ar");
    }
  }

  function formatNumberCompact(num) {
    const n = Math.max(0, Math.floor(Number(num) || 0));
    try {
      return n.toLocaleString("en-US");
    } catch (_err) {
      return String(n);
    }
  }

  function formatRoundsLabel(num, suffix = "") {
    const n = Math.max(0, Math.floor(Number(num) || 0));
    let base = `${n} جولة`;
    if (n === 0) base = "0 جولات";
    else if (n === 1) base = "جولة واحدة";
    else if (n === 2) base = "جولتان";
    else if (n >= 3 && n <= 10) base = `${n} جولات`;
    return suffix ? `${base} ${suffix}` : base;
  }

  function getGameModeLabel(modeId) {
    if (window.AlMaidanAICategoryStudio && typeof window.AlMaidanAICategoryStudio.getGameModeMeta === "function") {
      const m = window.AlMaidanAICategoryStudio.getGameModeMeta(modeId);
      if (m) return `${m.icon || "🎯"} ${m.shortLabel || m.label}`;
    }
    const map = {
      jeopardy: "🎯 التحدي الثقافي",
      feud: "👥 تحدي الجمهور",
      bara_salfa: "🕵️ برا السالفة",
      blitz: "⚡ البرق السريع"
    };
    return map[modeId] || "🎯 تعليلة";
  }

  class PlayerProfileModalController {
    constructor() {
      this._activeTab = "stats"; // "stats" | "contributions" | "badges" | "settings"
      this._editingIdentity = false;
      this._platformBound = false;
      this._hooks = {};
      this._dnaPreviewUrl = null;
      this._dnaEscHandler = null;
    }

    configure(hooks = {}) {
      this._hooks = { ...this._hooks, ...hooks };
      if (!this._platformBound && window.AlMaidanPlatform && typeof window.AlMaidanPlatform.on === "function") {
        this._platformBound = true;
        window.AlMaidanPlatform.on("mySubmissions", () => {
          const modal = document.getElementById("profile-modal");
          if (modal && modal.classList.contains("open") && (this._activeTab === "contributions" || this._activeTab === "badges")) {
            this.render();
          }
        });
      }
    }

    open(initialTab = null) {
      if (initialTab && ["stats", "contributions", "badges", "settings"].includes(initialTab)) {
        this._activeTab = initialTab;
      }
      this._editingIdentity = false;
      this.render();
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.refreshMySubmissions === "function") {
        window.AlMaidanPlatform.refreshMySubmissions().catch(() => {});
      }
    }

    _toast(msg, type = "info") {
      if (typeof this._hooks.showToast === "function") {
        this._hooks.showToast(msg, type);
      } else if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, type);
      }
    }

    _close() {
      this._closeDnaPreviewSheet();
      if (typeof this._hooks.closeModal === "function") {
        this._hooks.closeModal();
      }
    }

    _icon(name, cls = "") {
      if (window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function") {
        return window.TaaleelahIcons.getIcon(name, cls);
      }
      return "";
    }

    _closeDnaPreviewSheet() {
      const existing = document.getElementById("pf-dna-preview-sheet");
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      if (this._dnaPreviewUrl) {
        try {
          URL.revokeObjectURL(this._dnaPreviewUrl);
        } catch (_err) {}
        this._dnaPreviewUrl = null;
      }
      if (this._dnaEscHandler) {
        document.removeEventListener("keydown", this._dnaEscHandler, true);
        this._dnaEscHandler = null;
      }
    }

    async _openDnaPreviewSheet(profile, stats) {
      const dnaApi = window.TaaleelahDnaCard;
      if (!dnaApi || typeof dnaApi.computeDnaProfile !== "function" || typeof dnaApi.generateDnaStoryCanvas !== "function") {
        this._toast("تعذّر تحميل مولّد بطاقة الـ DNA المعرفي حالياً", "warning");
        return;
      }

      const hostModal =
        document.getElementById("profile-modal") ||
        document.getElementById("player-profile-modal") ||
        document.body;
      if (!hostModal) return;

      this._closeDnaPreviewSheet();

      const archiveRecords =
        window.SeenJeemArchiveStore && typeof window.SeenJeemArchiveStore.getAll === "function"
          ? window.SeenJeemArchiveStore.getAll()
          : [];
      const dailyStats =
        window.TaaleelahDailyChallenge && typeof window.TaaleelahDailyChallenge.getStats === "function"
          ? window.TaaleelahDailyChallenge.getStats()
          : null;

      const dnaData = dnaApi.computeDnaProfile({
        archiveRecords,
        dailyStats,
        profile: profile || {},
        playerStats: stats || {}
      });

      const sheet = document.createElement("div");
      sheet.id = "pf-dna-preview-sheet";
      sheet.className = "pf-dna-preview-sheet";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-modal", "true");
      sheet.setAttribute("aria-labelledby", "pf-dna-sheet-title");
      sheet.innerHTML = `
        <div class="pf-dna-sheet-backdrop" data-pf-dna-close="1"></div>
        <div class="pf-dna-sheet-panel">
          <div class="pf-dna-sheet-header">
            <div class="pf-dna-sheet-heading-group">
              <span class="pf-dna-sheet-badge">
                ${this._icon("sparkles", "pf-dna-svg-sm")}
                <span>تعليلة Wrapped</span>
              </span>
              <h3 id="pf-dna-sheet-title" class="pf-dna-sheet-title">بطاقة الـ DNA المعرفي</h3>
            </div>
            <button type="button" id="pf-dna-btn-close-x" class="pf-dna-sheet-close-x" aria-label="إغلاق المعاينة" data-pf-dna-close="1">
              ${this._icon("x", "pf-dna-svg-md")}
            </button>
          </div>

          <div class="pf-dna-preview-stage" id="pf-dna-preview-stage">
            <div class="pf-dna-loading" role="status" aria-live="polite">
              <span>جاري رسم بطاقة الـ DNA المعرفي...</span>
            </div>
          </div>

          <div class="pf-dna-persona-strip">
            <span class="pf-dna-persona-label">لقبك المعرفي</span>
            <strong class="pf-dna-persona-text">${escapeHtml(dnaData.personaTitle)}</strong>
          </div>

          <div class="pf-dna-sheet-actions">
            <button type="button" id="pf-dna-btn-share" class="btn btn-primary pf-dna-action-btn pf-dna-share-btn" disabled>
              ${this._icon("share", "pf-dna-svg-md")}
              <span>مشاركة للستوري</span>
            </button>
            <button type="button" id="pf-dna-btn-download" class="btn btn-secondary pf-dna-action-btn pf-dna-download-btn" disabled>
              ${this._icon("download", "pf-dna-svg-md")}
              <span>تنزيل PNG</span>
            </button>
            <button type="button" id="pf-dna-btn-close" class="btn btn-ghost pf-dna-action-btn pf-dna-close-btn" data-pf-dna-close="1">
              ${this._icon("x", "pf-dna-svg-md")}
              <span>إغلاق</span>
            </button>
          </div>
        </div>
      `;

      hostModal.appendChild(sheet);

      const closeSheet = () => this._closeDnaPreviewSheet();
      sheet.querySelectorAll("[data-pf-dna-close]").forEach((el) => {
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          closeSheet();
        });
      });

      this._dnaEscHandler = (ev) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          closeSheet();
        }
      };
      document.addEventListener("keydown", this._dnaEscHandler, true);

      let generatedCanvas = null;
      let generatedBlob = null;

      try {
        generatedCanvas = await dnaApi.generateDnaStoryCanvas(dnaData);
        if (!document.getElementById("pf-dna-preview-sheet")) return;

        generatedBlob = await dnaApi.canvasToBlob(generatedCanvas);
        const stage = sheet.querySelector("#pf-dna-preview-stage");
        if (stage) {
          const img = document.createElement("img");
          img.id = "pf-dna-preview-img";
          img.className = "pf-dna-preview-img";
          img.alt = `بطاقة الـ DNA المعرفي للاعب ${dnaData.playerName}`;
          img.width = dnaApi.WIDTH || 1080;
          img.height = dnaApi.HEIGHT || 1920;

          if (generatedBlob) {
            this._dnaPreviewUrl = URL.createObjectURL(generatedBlob);
            img.src = this._dnaPreviewUrl;
          } else if (generatedCanvas && typeof generatedCanvas.toDataURL === "function") {
            img.src = generatedCanvas.toDataURL("image/png");
          }

          stage.innerHTML = "";
          stage.appendChild(img);
        }

        const btnShare = sheet.querySelector("#pf-dna-btn-share");
        const btnDownload = sheet.querySelector("#pf-dna-btn-download");

        if (btnShare) {
          btnShare.disabled = false;
          btnShare.addEventListener("click", async () => {
            btnShare.disabled = true;
            try {
              const res = await dnaApi.shareOrDownloadDnaCard(generatedBlob || generatedCanvas, {
                title: "تعليلة Wrapped — بطاقة الـ DNA المعرفي",
                text: `${dnaData.personaTitle} • اصنع بطاقتك على meedanplay.app @taaleelahplay`
              });
              if (res && res.ok) {
                this._toast(
                  res.method === "share" ? "تم فتح مشاركة بطاقة الستوري" : "تم تنزيل بطاقة الـ DNA المعرفي بصيغة PNG",
                  "success"
                );
              }
            } finally {
              if (document.getElementById("pf-dna-preview-sheet")) btnShare.disabled = false;
            }
          });
        }

        if (btnDownload) {
          btnDownload.disabled = false;
          btnDownload.addEventListener("click", async () => {
            btnDownload.disabled = true;
            try {
              const res = await dnaApi.downloadDnaCard(generatedBlob || generatedCanvas);
              if (res && res.ok) {
                this._toast("تم تنزيل بطاقة الـ DNA المعرفي (1080×1920 PNG)", "success");
              }
            } finally {
              if (document.getElementById("pf-dna-preview-sheet")) btnDownload.disabled = false;
            }
          });
        }
      } catch (_err) {
        const stage = sheet.querySelector("#pf-dna-preview-stage");
        if (stage) {
          stage.innerHTML = `<div class="pf-dna-loading"><span>تعذّر توليد البطاقة، حاول مرة أخرى.</span></div>`;
        }
      }
    }

    _collectUserCategoriesAndSubmissions() {
      const studio = window.AlMaidanAICategoryStudio && window.AlMaidanAICategoryStudio.manager;
      const privateCats = studio && typeof studio.getPrivateCategories === "function" ? studio.getPrivateCategories() : [];
      const platform = window.AlMaidanPlatform;
      const subs = platform && typeof platform.getMySubmissions === "function" ? platform.getMySubmissions() : [];

      const subByCustomId = new Map();
      const subById = new Map();
      subs.forEach((s) => {
        if (!s || !s.id) return;
        subById.set(s.id, s);
        if (s.sourceCustomId) subByCustomId.set(s.sourceCustomId, s);
      });

      const merged = [];
      const usedSubIds = new Set();

      privateCats.forEach((cat) => {
        const linkedSub =
          (cat.submissionId && subById.get(cat.submissionId)) ||
          subByCustomId.get(cat.id) ||
          null;
        if (linkedSub) usedSubIds.add(linkedSub.id);
        const status = linkedSub
          ? String(linkedSub.status || "pending")
          : cat.submissionStatus === "pending" || cat.submissionStatus === "approved" || cat.submissionStatus === "rejected"
            ? cat.submissionStatus
            : "private";
        merged.push({
          id: cat.id,
          categoryName: cat.categoryName || "فئة خاصة",
          icon: cat.icon || "✨",
          gameMode: cat.gameMode || "jeopardy",
          actionType: cat.actionType === "expand" ? "expand" : "new",
          questionsCount: Array.isArray(cat.questions) ? cat.questions.length : 0,
          status,
          rejectReason: (linkedSub && linkedSub.rejectReason) || "",
          createdAt: Number(cat.createdAt || (linkedSub && linkedSub.createdAt)) || 0,
          syncedCloud: Boolean(cat.syncedCloud)
        });
      });

      // إضافة أي طلبات نُشرت أو رُفضت حتى لو حُذفت الفئة المحلية لاحقاً
      subs.forEach((s) => {
        if (!s || !s.id || usedSubIds.has(s.id)) return;
        merged.push({
          id: s.id,
          categoryName: s.categoryName || "فئة مقترحة",
          icon: s.icon || "✨",
          gameMode: s.gameMode || "jeopardy",
          actionType: s.actionType === "expand" ? "expand" : "new",
          questionsCount: Number(s.questionsCount) || 0,
          status: String(s.status || "pending"),
          rejectReason: String(s.rejectReason || ""),
          createdAt: Number(s.createdAt) || 0,
          syncedCloud: true
        });
      });

      return merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }

    _resolveFavoritesList() {
      const browser = window.SeenJeemCategoryBrowser;
      const favIds = browser && typeof browser.loadFavorites === "function" ? browser.loadFavorites() : [];
      const allCats =
        window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function"
          ? window.SeenJeemHostBridge.getAllCategories()
          : [];
      const byId = new Map(allCats.map((c) => [c.id, c]));
      return favIds.map((id) => {
        const found = byId.get(id);
        return {
          id,
          name: (found && found.name) || id,
          icon: (found && found.icon) || "⭐"
        };
      });
    }

    render() {
      const body = document.getElementById("profile-modal-body");
      if (!body) return;

      const pm = window.SeenJeemProfile;
      const pmUtils = window.SeenJeemProfileUtils || {};
      const cs = window.SeenJeemCloudSync;
      const profile = pm ? pm.getProfile() : (pmUtils.createDefaultProfile ? pmUtils.createDefaultProfile() : {});
      const cloudSt = cs ? cs.getState() : { signedIn: false, status: "signed-out", user: null, rememberMe: true, lastSyncedAt: null };
      const stats = pm ? pm.computePlayerStats() : {
        totalSessions: 0,
        totalWins: 0,
        totalPoints: 0,
        diamonds: 0,
        mostPlayedGame: { name: "لم تبدأ بعد", icon: "🎮", count: 0 },
        level: 1,
        levelTitle: "لاعب جديد",
        levelIcon: "🌱",
        nextRankTitle: "متسابق نشيط",
        xp: 0,
        nextRankXp: 100,
        remainingXp: 100,
        progressPct: 0,
        games: {},
        recentRounds: [],
        badges: []
      };

      const accent = profile.accentColor || "#22d3ee";
      const googlePhoto = (cloudSt.signedIn && cloudSt.user && cloudSt.user.photoURL) || profile.avatarPhotoUrl || "";
      const showPhoto = Boolean(profile.avatarType === "google" && googlePhoto);
      const currentEmoji = profile.avatarEmoji || "🎯";
      const progressPct = Math.min(100, Math.max(0, Number(stats.progressPct) || 0));

      const avatars = Array.isArray(pmUtils.AVATAR_PRESETS) ? pmUtils.AVATAR_PRESETS : ["🎯", "🦁", "🦊", "🐺", "🦅", "🐉", "👑", "🎭"];
      const colorHexes = Array.isArray(pmUtils.COLOR_PRESETS) ? pmUtils.COLOR_PRESETS : ["#22d3ee", "#fbbf24", "#34d399", "#e879f9", "#fb7185", "#60a5fa", "#f97316", "#a78bfa"];
      const currentTitle = pmUtils.sanitizePlayerTitle
        ? pmUtils.sanitizePlayerTitle(profile.title || "")
        : String(profile.title || "").trim().slice(0, 26);
      const currentTitleMeta = pmUtils.getTitleMeta
        ? pmUtils.getTitleMeta(currentTitle)
        : { label: currentTitle, icon: "award", isEarned: false };
      const availableTitles = pm && typeof pm.getAvailableTitles === "function"
        ? pm.getAvailableTitles()
        : {
            unlocked: (Array.isArray(pmUtils.TITLE_PRESETS_META) ? pmUtils.TITLE_PRESETS_META : []).map((t) => ({
              ...t,
              isEarned: false,
              unlocked: true
            }))
          };
      const pfIcon = (iconName) =>
        window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function"
          ? window.TaaleelahIcons.getIcon(iconName, "pf-title-svg")
          : "";
      const contributions = this._collectUserCategoriesAndSubmissions();
      const unlockedBadgesCount = (stats.badges || []).filter((b) => b.unlocked).length;
      const totalBadgesCount = (stats.badges || []).length;

      const heroHtml = `
        <section class="pf-hero-card" style="--pf-accent: ${escapeHtml(accent)};">
          <div class="pf-hero-main">
            <div class="pf-avatar-ring" title="صورتك الشخصية">
              ${
                showPhoto
                  ? `<img src="${escapeHtml(googlePhoto)}" alt="${escapeHtml(profile.displayName)}" loading="lazy" decoding="async" />`
                  : `<span class="pf-avatar-emoji">${escapeHtml(currentEmoji)}</span>`
              }
              <span class="pf-level-chip" title="المستوى الحالي">${escapeHtml(stats.levelIcon || "🌱")} ${Number(stats.level) || 1}</span>
            </div>

            <div class="pf-hero-meta">
              <div class="pf-name-row">
                <h3 class="pf-player-name">${escapeHtml(profile.displayName || "لاعب جديد")}</h3>
                <button type="button" id="pf-btn-toggle-edit" class="btn btn-secondary btn-xxs pf-edit-pill">
                  ${this._editingIdentity ? "✕ إغلاق التعديل" : "✏️ تعديل الهوية"}
                </button>
              </div>
              <div class="pf-rank-row">
                <span class="pf-rank-badge">${escapeHtml(stats.levelIcon || "🌱")} ${escapeHtml(stats.levelTitle || "لاعب جديد")}</span>
                ${
                  currentTitle
                    ? `<span class="pf-title-badge${currentTitleMeta.isEarned ? " is-earned" : ""}" title="اللقب الظاهر في غرف التلفزيون">${pfIcon(currentTitleMeta.icon || "award")}<span>${escapeHtml(currentTitle)}</span></span>`
                    : ""
                }
                <span class="pf-sync-pill">${cloudSt.signedIn ? "🟢 محفوظ سحابياً" : "⚪ محلي"}</span>
              </div>
              <div class="pf-xp-box">
                <div class="pf-xp-bar" role="progressbar" aria-valuenow="${progressPct}" aria-valuemin="0" aria-valuemax="100">
                  <div class="pf-xp-fill" style="width: ${progressPct}%;"></div>
                </div>
                <div class="pf-xp-caption">
                  <span>${formatNumberCompact(stats.xp)} XP</span>
                  <span>متبقي ${formatNumberCompact(stats.remainingXp)} XP نحو «${escapeHtml(stats.nextRankTitle || "المستوى التالي")}»</span>
                </div>
              </div>
            </div>
          </div>

          ${
            this._editingIdentity
              ? `
            <div class="pf-inline-editor">
              <div class="pf-editor-row">
                <label for="pf-edit-name" class="input-label">الاسم المستعار:</label>
                <input type="text" id="pf-edit-name" class="text-input" maxlength="26" value="${escapeHtml(profile.displayName || "")}" placeholder="اكتب اسمك المستعار..." autocomplete="off" />
              </div>

              <div class="pf-editor-row">
                <span class="input-label">لقب اللاعب (يظهر على شاشة التلفزيون):</span>
                <div class="pf-titles-grid" role="radiogroup" aria-label="اختيار لقب اللاعب">
                  ${(availableTitles.unlocked || [])
                    .map(
                      (t) =>
                        `<button type="button" class="pf-title-opt${t.isEarned ? " is-earned" : ""}${currentTitle === t.label ? " active" : ""}" data-pf-title="${escapeHtml(t.label)}" aria-pressed="${currentTitle === t.label ? "true" : "false"}">${pfIcon(t.icon || "award")}<span>${escapeHtml(t.label)}</span></button>`
                    )
                    .join("")}
                  <button type="button" class="pf-title-opt is-none${!currentTitle ? " active" : ""}" data-pf-title="" aria-pressed="${!currentTitle ? "true" : "false"}"><span>بدون لقب</span></button>
                </div>
              </div>

              <div class="pf-editor-row">
                <span class="input-label">اختر صورتك الرمزية:</span>
                <div class="pf-avatars-grid">
                  ${
                    googlePhoto
                      ? `<button type="button" id="pf-pick-gphoto" class="pf-avatar-opt${showPhoto ? " active" : ""}" title="استخدام صورة حساب Google">
                          <img src="${escapeHtml(googlePhoto)}" alt="Google" />
                        </button>`
                      : ""
                  }
                  ${avatars
                    .map(
                      (ico) =>
                        `<button type="button" class="pf-avatar-opt${!showPhoto && currentEmoji === ico ? " active" : ""}" data-pf-avatar="${escapeHtml(ico)}">${escapeHtml(ico)}</button>`
                    )
                    .join("")}
                </div>
              </div>

              <div class="pf-editor-row">
                <span class="input-label">لون إطار الهوية:</span>
                <div class="profile-colors-row">
                  ${colorHexes
                    .map(
                      (hex) =>
                        `<button type="button" class="profile-color-dot${accent.toLowerCase() === hex.toLowerCase() ? " active" : ""}" data-pf-color="${escapeHtml(hex)}" style="background:${escapeHtml(hex)};" aria-label="لون ${escapeHtml(hex)}"></button>`
                    )
                    .join("")}
                </div>
              </div>

              <div class="pf-editor-actions">
                <button type="button" id="pf-btn-save-identity" class="btn btn-primary btn-xs">💾 حفظ في حسابي</button>
                <button type="button" id="pf-btn-cancel-identity" class="btn btn-ghost btn-xs">إلغاء</button>
              </div>
            </div>
          `
              : ""
          }

          <div class="pf-kpi-grid">
            <div class="pf-kpi-card">
              <span class="pf-kpi-ico" aria-hidden="true">🎮</span>
              <div class="pf-kpi-val">${formatNumberCompact(stats.totalSessions)}</div>
              <div class="pf-kpi-lbl">إجمالي الجولات</div>
            </div>
            <div class="pf-kpi-card">
              <span class="pf-kpi-ico" aria-hidden="true">🏆</span>
              <div class="pf-kpi-val">${formatNumberCompact(stats.totalWins)}</div>
              <div class="pf-kpi-lbl">عدد الانتصارات</div>
            </div>
            <div class="pf-kpi-card">
              <span class="pf-kpi-ico" aria-hidden="true">⭐</span>
              <div class="pf-kpi-val">${formatNumberCompact(stats.totalPoints)}${stats.diamonds > 0 ? ` <small class="pf-kpi-sub" title="رصيد الألعاب بدون إعلانات">• <bdi dir="ltr">${stats.diamonds}</bdi> 💎</small>` : ""}</div>
              <div class="pf-kpi-lbl">النقاط المكتسبة</div>
            </div>
            <div class="pf-kpi-card">
              <span class="pf-kpi-ico" aria-hidden="true">${escapeHtml((stats.mostPlayedGame && stats.mostPlayedGame.icon) || "🔥")}</span>
              <div class="pf-kpi-val pf-kpi-val-text">${escapeHtml((stats.mostPlayedGame && stats.mostPlayedGame.name) || "لم تبدأ بعد")}</div>
              <div class="pf-kpi-lbl">اللعبة الأكثر لعباً</div>
            </div>
          </div>
        </section>
      `;

      const tabsNavHtml = `
        <nav class="pf-tabs-bar" role="tablist" aria-label="أقسام الملف الشخصي">
          <button type="button" role="tab" class="pf-tab-btn${this._activeTab === "stats" ? " active" : ""}" aria-selected="${this._activeTab === "stats"}" data-pf-tab="stats">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
            <span>الإحصائيات والسجل</span>
          </button>
          <button type="button" role="tab" class="pf-tab-btn${this._activeTab === "contributions" ? " active" : ""}" aria-selected="${this._activeTab === "contributions"}" data-pf-tab="contributions">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"></path><path d="M5 3v4"></path><path d="M19 17v4"></path><path d="M3 5h4"></path><path d="M17 19h4"></path></svg>
            <span>فئاتي ومساهماتي</span>
            ${contributions.length > 0 ? `<span class="pf-tab-count">${contributions.length}</span>` : ""}
          </button>
          <button type="button" role="tab" class="pf-tab-btn${this._activeTab === "badges" ? " active" : ""}" aria-selected="${this._activeTab === "badges"}" data-pf-tab="badges">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>
            <span>الإنجازات والأوسمة</span>
            <span class="pf-tab-count" dir="ltr">${unlockedBadgesCount}/${totalBadgesCount}</span>
          </button>
          <button type="button" role="tab" class="pf-tab-btn${this._activeTab === "settings" ? " active" : ""}" aria-selected="${this._activeTab === "settings"}" data-pf-tab="settings">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <span>إعدادات الحساب</span>
          </button>
        </nav>
      `;

      let tabPanelHtml = "";
      if (this._activeTab === "stats") {
        tabPanelHtml = this._renderStatsTab(stats);
      } else if (this._activeTab === "contributions") {
        tabPanelHtml = this._renderContributionsTab(contributions);
      } else if (this._activeTab === "badges") {
        tabPanelHtml = this._renderBadgesTab(stats.badges || []);
      } else {
        tabPanelHtml = this._renderSettingsTab(profile, cloudSt);
      }

      body.innerHTML = `
        <div class="pf-shell">
          ${heroHtml}
          ${tabsNavHtml}
          <div class="pf-tab-panel" role="tabpanel">
            ${tabPanelHtml}
          </div>
        </div>
      `;

      this._bindEvents(body, profile, cloudSt, googlePhoto, showPhoto, currentEmoji, accent, stats);
    }

    _renderStatsTab(stats) {
      const g = stats.games || {};
      const sj = g.seenJeem || { matches: 0, wins: 0, topScore: 0 };
      const feud = g.feud || { matches: 0, wins: 0, topScore: 0 };
      const bara = g.baraSalfa || { rounds: 0, detectRate: 0, guessRate: 0, wins: 0 };
      const blitz = g.blitz || { matches: 0, wins: 0, topScore: 0 };
      const recent = Array.isArray(stats.recentRounds) ? stats.recentRounds : [];

      return `
        <section class="pf-dna-cta-card" aria-label="تعليلة Wrapped — بطاقة الـ DNA المعرفي">
          <div class="pf-dna-cta-lead">
            <span class="pf-dna-cta-ico" aria-hidden="true">
              ${this._icon("bar-chart-3", "pf-dna-cta-svg")}
            </span>
            <div class="pf-dna-cta-copy">
              <span class="pf-dna-cta-kicker">
                ${this._icon("sparkles", "pf-dna-kicker-svg")}
                <span>بطاقة 9:16 للستوري</span>
              </span>
              <h4 class="pf-dna-cta-title">تعليلة Wrapped — بطاقة الـ DNA المعرفي</h4>
              <p class="pf-dna-cta-desc">حلّل أسلوب لعبك في رادار 9:16 جاهز لستوري إنستغرام</p>
            </div>
          </div>
          <button type="button" id="pf-btn-open-dna-card" class="btn btn-primary pf-dna-cta-btn">
            ${this._icon("share", "pf-dna-btn-svg")}
            <span>إنشاء بطاقتي للستوري</span>
          </button>
        </section>

        <div class="pf-section-card">
          <h4 class="pf-section-heading">🎯 أداؤك في ألعاب تعليلة</h4>
          <div class="pf-games-grid">
            <div class="pf-game-mini">
              <div class="pf-game-mini-head"><span>🎯</span><strong>التحدي الثقافي</strong></div>
              <div class="pf-game-mini-nums">
                <span>${formatRoundsLabel(sj.matches)}</span>
                <span><strong>${sj.wins}</strong> فوز</span>
                <span>أعلى: <strong>${formatNumberCompact(sj.topScore)}</strong></span>
              </div>
            </div>
            <div class="pf-game-mini">
              <div class="pf-game-mini-head"><span>👥</span><strong>تحدي الجمهور</strong></div>
              <div class="pf-game-mini-nums">
                <span>${formatRoundsLabel(feud.matches)}</span>
                <span><strong>${feud.wins}</strong> فوز</span>
                <span>أعلى: <strong>${formatNumberCompact(feud.topScore)}</strong></span>
              </div>
            </div>
            <div class="pf-game-mini">
              <div class="pf-game-mini-head"><span>🕵️</span><strong>برا السالفة</strong></div>
              <div class="pf-game-mini-nums">
                <span>${formatRoundsLabel(bara.rounds)}</span>
                <span>كشف: <strong>${bara.detectRate}%</strong></span>
                <span>تمويه: <strong>${bara.guessRate}%</strong></span>
              </div>
            </div>
            <div class="pf-game-mini">
              <div class="pf-game-mini-head"><span>⚡</span><strong>جولة البرق</strong></div>
              <div class="pf-game-mini-nums">
                <span>${formatRoundsLabel(blitz.matches)}</span>
                <span><strong>${blitz.wins}</strong> فوز</span>
                <span>أعلى: <strong>${formatNumberCompact(blitz.topScore)}</strong></span>
              </div>
            </div>
          </div>
        </div>

        <div class="pf-section-card">
          <div class="pf-section-head-row">
            <h4 class="pf-section-heading">🕒 آخر 10 جولات</h4>
            ${recent.length > 0 ? `<span class="pf-muted-pill">${formatRoundsLabel(recent.length, "مسجّلة")}</span>` : ""}
          </div>
          ${
            recent.length === 0
              ? `
            <div class="pf-empty-state">
              <div class="pf-empty-ico" aria-hidden="true">🏟️</div>
              <h5>لم تلعب أي جولة بعد</h5>
              <p>ابدأ أول جولة تحدٍ الآن لتظهر نتائجك وسجلك وترتفع في المستوى والأوسمة!</p>
              <button type="button" id="pf-btn-start-first-round" class="btn btn-primary btn-xs">⚡ ابدأ جولة سريعة الآن</button>
            </div>
          `
              : `
            <div class="pf-rounds-list">
              ${recent
                .map((r) => {
                  const badgeCls =
                    r.resultType === "win"
                      ? "is-win"
                      : r.resultType === "loss"
                        ? "is-loss"
                        : r.resultType === "draw"
                          ? "is-draw"
                          : "is-done";
                  const badgeIco =
                    r.resultType === "win" ? "🏆" : r.resultType === "loss" ? "📉" : r.resultType === "draw" ? "🤝" : "✓";
                  return `
                    <div class="pf-round-row">
                      <div class="pf-round-icon" aria-hidden="true">${escapeHtml(r.gameIcon || "🎮")}</div>
                      <div class="pf-round-main">
                        <div class="pf-round-title">${escapeHtml(r.gameName)}</div>
                        <div class="pf-round-sub">${escapeHtml(r.subtitle || "")}${r.subtitle ? " • " : ""}${escapeHtml(formatDateArabic(r.playedAt))}</div>
                      </div>
                      <div class="pf-round-right">
                        <span class="pf-round-score">${escapeHtml(r.scoreText || "")}</span>
                        <span class="pf-result-badge ${badgeCls}">${badgeIco} ${escapeHtml(r.resultLabel || "مكتملة")}</span>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          `
          }
        </div>
      `;
    }

    _renderContributionsTab(items) {
      const renderStatusBadge = (item) => {
        if (item.status === "approved") {
          return `<span class="pf-status-badge is-approved">✅ منشورة للجميع</span>`;
        }
        if (item.status === "rejected") {
          return `<span class="pf-status-badge is-rejected">❌ مرفوضة</span>`;
        }
        if (item.status === "pending") {
          return `<span class="pf-status-badge is-pending">⏳ قيد المراجعة</span>`;
        }
        return `<span class="pf-status-badge is-private">🔒 خاصة بحسابك</span>`;
      };

      return `
        <div class="pf-section-card">
          <div class="pf-section-head-row pf-wrap-row">
            <div>
              <h4 class="pf-section-heading">✨ فئاتي ومساهماتي بالذكاء الاصطناعي</h4>
              <p class="pf-section-sub">تابع فئاتك الخاصة وحالة الفئات التي اقترحتها للنشر العام لجميع لاعبي تعليلة.</p>
            </div>
            <button type="button" id="pf-btn-open-ai-studio" class="btn btn-primary btn-xs">➕ إنشاء أو توسيع فئة جديدة</button>
          </div>

          ${
            items.length === 0
              ? `
            <div class="pf-empty-state">
              <div class="pf-empty-ico" aria-hidden="true">🤖</div>
              <h5>لم تُنشئ أي فئة خاصة بعد</h5>
              <p>استخدم مولّد الذكاء الاصطناعي لصناعة فئة مخصصة أو توسيع فئة موجودة واقتراحها لمجتمع تعليلة!</p>
              <button type="button" class="btn btn-primary btn-xs" data-pf-open-ai-empty="1">✨ اصنع فئتك الأولى الآن</button>
            </div>
          `
              : `
            <div class="pf-contrib-list">
              ${items
                .map(
                  (item) => `
                <article class="pf-contrib-card">
                  <div class="pf-contrib-top">
                    <div class="pf-contrib-title-wrap">
                      <span class="pf-contrib-ico" aria-hidden="true">${escapeHtml(item.icon || "✨")}</span>
                      <div>
                        <strong class="pf-contrib-name">${escapeHtml(item.categoryName)}</strong>
                        <div class="pf-contrib-meta">
                          <span>${escapeHtml(getGameModeLabel(item.gameMode))}</span>
                          <span>•</span>
                          <span>${item.actionType === "expand" ? "توسيع فئة" : "فئة جديدة"}</span>
                          <span>•</span>
                          <span>${Number(item.questionsCount) || 0} عنصر</span>
                        </div>
                      </div>
                    </div>
                    ${renderStatusBadge(item)}
                  </div>
                  ${
                    item.status === "rejected" && item.rejectReason
                      ? `<div class="pf-reject-reason">💬 سبب الرفض: ${escapeHtml(item.rejectReason)}</div>`
                      : ""
                  }
                </article>
              `
                )
                .join("")}
            </div>
          `
          }
        </div>
      `;
    }

    _renderBadgesTab(badges) {
      const unlocked = badges.filter((b) => b.unlocked).length;
      return `
        <div class="pf-section-card">
          <div class="pf-section-head-row">
            <h4 class="pf-section-heading">🏆 الأوسمة والإنجازات</h4>
            <span class="pf-muted-pill">مفتوح ${unlocked} من ${badges.length}</span>
          </div>
          <div class="pf-badges-grid">
            ${badges
              .map(
                (b) => `
              <div class="pf-badge-card ${b.unlocked ? "is-unlocked" : "is-locked"}">
                <div class="pf-badge-glow" aria-hidden="true"></div>
                <div class="pf-badge-ico">${escapeHtml(b.icon)}</div>
                <div class="pf-badge-body">
                  <div class="pf-badge-head">
                    <strong>${escapeHtml(b.name)}</strong>
                    <span class="pf-badge-pill">${b.unlocked ? "✅ مفتوح" : `🔒 <bdi>${escapeHtml(String(b.progressText || "").replace(/\s*\/\s*/g, " من "))}</bdi>`}</span>
                  </div>
                  <p>${escapeHtml(b.desc)}</p>
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    _renderSettingsTab(profile, cloudSt) {
      const isSoundOn = window.SeenJeemAudio ? !window.SeenJeemAudio.isMuted() : profile.soundEnabled !== false;
      const isHapticsOn = window.AlMaidanHaptics ? window.AlMaidanHaptics.isEnabled() : profile.hapticsEnabled !== false;
      const rawActiveTheme =
        (typeof this._hooks.getActiveTheme === "function" ? this._hooks.getActiveTheme() : null) ||
        profile.preferredTheme ||
        "original";
      const activeTheme =
        window.TaaleelahTheme && typeof window.TaaleelahTheme.normalize === "function"
          ? window.TaaleelahTheme.normalize(rawActiveTheme)
          : rawActiveTheme === "retro" || rawActiveTheme === "majlis"
            ? rawActiveTheme
            : "original";
      const favorites = this._resolveFavoritesList();
      const rememberMe = Boolean(cloudSt.rememberMe !== false);
      const isAdmin =
        typeof this._hooks.isAdminAllowed === "function"
          ? this._hooks.isAdminAllowed()
          : Boolean(window.AlMaidanPlatform && window.AlMaidanPlatform.isAdmin());
      const diamonds = window.AlMaidanPlatform ? window.AlMaidanPlatform.getUnlockedGames() : 0;

      return `
        <div class="pf-section-card">
          <h4 class="pf-section-heading">🎛️ التفضيلات السريعة</h4>
          <div class="pf-toggle-list">
            <div class="pf-toggle-row">
              <div>
                <strong>🔊 المؤثرات الصوتية</strong>
                <small>تشغيل أو كتم أصوات الأزرار والمؤقت والاحتفال</small>
              </div>
              <label class="pf-switch" aria-label="تفعيل المؤثرات الصوتية">
                <input type="checkbox" id="pf-toggle-sound" ${isSoundOn ? "checked" : ""} />
                <span class="pf-switch-slider"></span>
              </label>
            </div>

            <div class="pf-toggle-row">
              <div>
                <strong>📳 الاهتزاز التفاعلي (Haptics)</strong>
                <small>اهتزاز خفيف على الهواتف عند ضغط الجرس والإجابة</small>
              </div>
              <label class="pf-switch" aria-label="تفعيل الاهتزاز">
                <input type="checkbox" id="pf-toggle-haptics" ${isHapticsOn ? "checked" : ""} />
                <span class="pf-switch-slider"></span>
              </label>
            </div>

            <div class="pf-toggle-row pf-toggle-row-col">
              <div>
                <strong>🎨 مظهر المنصة المفضّل</strong>
                <small>يتزامن فوراً مع الواجهة ويُحفظ في حسابك</small>
              </div>
              <div class="pf-theme-pills">
                <button type="button" class="profile-chip-btn${activeTheme === "original" ? " active" : ""}" data-pf-theme="original"><span class="theme-swatch theme-swatch-original" aria-hidden="true"></span> الأصلي</button>
                <button type="button" class="profile-chip-btn${activeTheme === "retro" ? " active" : ""}" data-pf-theme="retro"><span class="theme-swatch theme-swatch-retro" aria-hidden="true"></span> أركيد</button>
                <button type="button" class="profile-chip-btn${activeTheme === "majlis" ? " active" : ""}" data-pf-theme="majlis"><span class="theme-swatch theme-swatch-majlis" aria-hidden="true"></span> مجلس</button>
              </div>
            </div>
          </div>
        </div>

        <div class="pf-section-card">
          <div class="pf-section-head-row">
            <h4 class="pf-section-heading">⭐ الفئات المفضلة</h4>
            <span class="pf-muted-pill">${favorites.length} فئة</span>
          </div>
          ${
            favorites.length === 0
              ? `<p class="pf-section-sub" style="margin:0;">لا توجد فئات مفضلة بعد — اضغط أيقونة النجمة ⭐ بجانب أي فئة لإضافتها هنا.</p>`
              : `
            <div class="pf-fav-chips">
              ${favorites
                .map(
                  (f) => `
                <span class="pf-fav-chip">
                  <span>${escapeHtml(f.icon)} ${escapeHtml(f.name)}</span>
                  <button type="button" class="pf-fav-remove" data-pf-remove-fav="${escapeHtml(f.id)}" title="إزالة من المفضلة" aria-label="إزالة ${escapeHtml(f.name)}">✕</button>
                </span>
              `
                )
                .join("")}
            </div>
          `
          }
        </div>

        <div class="pf-section-card">
          <h4 class="pf-section-heading">🔐 الحساب والجلسة</h4>
          <div class="pf-account-details">
            <div class="pf-detail-line">
              <span>📧 البريد الإلكتروني</span>
              <strong>${escapeHtml((cloudSt.user && cloudSt.user.email) || "غير مرتبط")}</strong>
            </div>
            <div class="pf-detail-line">
              <span>☁️ حالة المزامنة</span>
              <strong>${cloudSt.lastSyncedAt ? `محفوظ (${escapeHtml(formatDateArabic(cloudSt.lastSyncedAt))})` : "مفعّل تلقائياً"}</strong>
            </div>
            <div class="pf-detail-line">
              <span>💎 رصيد اللعب بدون إعلانات</span>
              <span class="pf-detail-inline">
                <strong>${diamonds} لعبة</strong>
                <button type="button" id="pf-btn-buy-cliq" class="btn btn-amber btn-xxs">شحن كليك</button>
              </span>
            </div>
          </div>

          <div class="pf-toggle-row" style="margin-top:0.75rem;">
            <div>
              <strong>🔑 تذكّرني (الدخول التلقائي)</strong>
              <small>${rememberMe ? "مفعّل — تبقى مسجّلاً تلقائياً بعد إغلاق المتصفح" : "موقف — تنتهي الجلسة فور إغلاق المتصفح"}</small>
            </div>
            <label class="pf-switch" aria-label="تفعيل تذكّرني">
              <input type="checkbox" id="pf-toggle-remember" ${rememberMe ? "checked" : ""} />
              <span class="pf-switch-slider"></span>
            </label>
          </div>

          <div class="pf-account-actions">
            <button type="button" id="pf-btn-sync-now" class="btn btn-secondary btn-sm">🔄 مزامنة بياناتي الآن</button>
            <button type="button" id="pf-btn-signout" class="btn btn-danger-outline btn-sm">🚪 تسجيل الخروج</button>
          </div>
          <div id="pf-settings-feedback" class="bank-feedback-box" hidden aria-live="polite"></div>
        </div>

        ${
          isAdmin
            ? `
          <div class="pf-section-card pf-admin-card">
            <h4 class="pf-section-heading">🛡️ إدارة المنصة والأسئلة (للمشرفين)</h4>
            <div class="profile-admin-btns">
              <button type="button" class="btn btn-gold-outline btn-xs" id="pf-btn-open-admin-studio">🎛️ استوديو الأسئلة</button>
              <button type="button" class="btn btn-gold-outline btn-xs" id="pf-btn-open-admin-panel">🛡️ لوحة الإدارة</button>
              <button type="button" class="btn btn-primary btn-xs" data-pf-admin-dash="payments">💳 طلبات الدفع</button>
              <button type="button" class="btn btn-secondary btn-xs" data-pf-admin-dash="controls">⚙️ التحكم والإعلانات</button>
              <button type="button" class="btn btn-secondary btn-xs" data-pf-admin-dash="community">💡 الاقتراحات والبلاغات</button>
              <button type="button" class="btn btn-secondary btn-xs" data-pf-admin-dash="siteInfo">🌐 معلومات الموقع</button>
            </div>
          </div>
        `
            : ""
        }
      `;
    }

    _bindEvents(body, profile, cloudSt, googlePhoto, showPhoto, currentEmoji, accent, stats) {
      const pm = window.SeenJeemProfile;
      const cs = window.SeenJeemCloudSync;

      // 1) تبديل التبويبات
      body.querySelectorAll("[data-pf-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextTab = btn.dataset.pfTab;
          if (!nextTab || nextTab === this._activeTab) return;
          this._activeTab = nextTab;
          if (nextTab === "contributions" && window.AlMaidanPlatform && typeof window.AlMaidanPlatform.refreshMySubmissions === "function") {
            window.AlMaidanPlatform.refreshMySubmissions().catch(() => {});
          }
          this.render();
        });
      });

      // 2) فتح/إغلاق محرر الهوية السريع
      const btnToggleEdit = body.querySelector("#pf-btn-toggle-edit");
      if (btnToggleEdit) {
        btnToggleEdit.addEventListener("click", () => {
          this._editingIdentity = !this._editingIdentity;
          this.render();
        });
      }

      if (this._editingIdentity) {
        let draftAvatarType = showPhoto ? "google" : "emoji";
        let draftAvatar = currentEmoji;
        let draftColor = accent;
        let draftTitle = String(profile.title || "").trim().slice(0, 26);

        body.querySelectorAll("[data-pf-title]").forEach((btn) => {
          btn.addEventListener("click", () => {
            draftTitle = String(btn.dataset.pfTitle || "").trim().slice(0, 26);
            body.querySelectorAll("[data-pf-title]").forEach((b) => {
              const isAct = b === btn;
              b.classList.toggle("active", isAct);
              b.setAttribute("aria-pressed", isAct ? "true" : "false");
            });
          });
        });

        const btnGPhoto = body.querySelector("#pf-pick-gphoto");
        if (btnGPhoto) {
          btnGPhoto.addEventListener("click", () => {
            draftAvatarType = "google";
            body.querySelectorAll(".pf-avatar-opt").forEach((b) => b.classList.toggle("active", b === btnGPhoto));
          });
        }
        body.querySelectorAll("[data-pf-avatar]").forEach((btn) => {
          btn.addEventListener("click", () => {
            draftAvatarType = "emoji";
            draftAvatar = btn.dataset.pfAvatar || "🎯";
            body.querySelectorAll(".pf-avatar-opt").forEach((b) => b.classList.toggle("active", b === btn));
          });
        });
        body.querySelectorAll("[data-pf-color]").forEach((btn) => {
          btn.addEventListener("click", () => {
            draftColor = btn.dataset.pfColor || "#22d3ee";
            body.querySelectorAll("[data-pf-color]").forEach((b) => b.classList.toggle("active", b === btn));
            const hero = body.querySelector(".pf-hero-card");
            if (hero) hero.style.setProperty("--pf-accent", draftColor);
          });
        });

        const btnCancel = body.querySelector("#pf-btn-cancel-identity");
        if (btnCancel) {
          btnCancel.addEventListener("click", () => {
            this._editingIdentity = false;
            this.render();
          });
        }

        const btnSaveId = body.querySelector("#pf-btn-save-identity");
        if (btnSaveId) {
          btnSaveId.addEventListener("click", async () => {
            const nameInp = body.querySelector("#pf-edit-name");
            const nextName = nameInp && nameInp.value.trim() ? nameInp.value.trim() : profile.displayName || "لاعب جديد";
            if (pm) {
              pm.updateProfile({
                displayName: nextName,
                title: draftTitle,
                avatarType: draftAvatarType,
                avatarEmoji: draftAvatar,
                avatarPhotoUrl: googlePhoto,
                accentColor: draftColor
              });
            }
            if (cs && cs.isSignedIn() && typeof cs.saveUserProfile === "function") {
              await cs.saveUserProfile(pm ? pm.getProfile() : null);
            }
            this._editingIdentity = false;
            if (typeof this._hooks.onProfileUpdated === "function") this._hooks.onProfileUpdated();
            this.render();
            this._toast("✅ تم حفظ تعديلات هويتك في حسابك!", "success");
          });
        }
      }

      // 3) أحداث تبويب الإحصائيات
      const btnOpenDnaCard = body.querySelector("#pf-btn-open-dna-card");
      if (btnOpenDnaCard) {
        btnOpenDnaCard.addEventListener("click", () => {
          this._openDnaPreviewSheet(profile, stats);
        });
      }

      const btnStartFirst = body.querySelector("#pf-btn-start-first-round");
      if (btnStartFirst) {
        btnStartFirst.addEventListener("click", () => {
          this._close();
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.launchQuickRound === "function") {
            window.SeenJeemHostBridge.launchQuickRound();
          }
        });
      }

      // 4) أحداث تبويب فئاتي ومساهماتي
      const openAIStudio = () => {
        this._close();
        if (window.SeenJeemCustomPackBuilder) {
          if (typeof window.SeenJeemCustomPackBuilder.openAIView === "function") {
            window.SeenJeemCustomPackBuilder.openAIView();
          } else if (typeof window.SeenJeemCustomPackBuilder.open === "function") {
            window.SeenJeemCustomPackBuilder.open();
          }
        }
      };
      const btnOpenAI = body.querySelector("#pf-btn-open-ai-studio");
      if (btnOpenAI) btnOpenAI.addEventListener("click", openAIStudio);
      const btnOpenAIEmpty = body.querySelector("[data-pf-open-ai-empty]");
      if (btnOpenAIEmpty) btnOpenAIEmpty.addEventListener("click", openAIStudio);

      // 5) أحداث تبويب إعدادات الحساب
      const toggleSound = body.querySelector("#pf-toggle-sound");
      if (toggleSound) {
        toggleSound.addEventListener("change", () => {
          const wantOn = Boolean(toggleSound.checked);
          if (typeof this._hooks.setSoundEnabled === "function") {
            this._hooks.setSoundEnabled(wantOn);
          } else if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
            window.SeenJeemAudio.setMuted(!wantOn, true);
          }
          if (pm) pm.updateProfile({ soundEnabled: wantOn });
          this._toast(wantOn ? "🔊 تم تفعيل المؤثرات الصوتية" : "🔇 تم كتم المؤثرات الصوتية", "info");
        });
      }

      const toggleHaptics = body.querySelector("#pf-toggle-haptics");
      if (toggleHaptics) {
        toggleHaptics.addEventListener("change", () => {
          const wantOn = Boolean(toggleHaptics.checked);
          if (window.AlMaidanHaptics) {
            window.AlMaidanHaptics.setEnabled(wantOn);
          } else if (pm) {
            pm.updateProfile({ hapticsEnabled: wantOn });
          }
          this._toast(wantOn ? "📳 تم تفعيل الاهتزاز التفاعلي" : "🔕 تم إيقاف الاهتزاز", "info");
        });
      }

      body.querySelectorAll("[data-pf-theme]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const theme = btn.dataset.pfTheme || "original";
          if (typeof this._hooks.applyTheme === "function") {
            this._hooks.applyTheme(theme, true);
          }
          if (pm) pm.updateProfile({ preferredTheme: theme });
          body.querySelectorAll("[data-pf-theme]").forEach((b) => b.classList.toggle("active", b === btn));
        });
      });

      body.querySelectorAll("[data-pf-remove-fav]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const catId = btn.dataset.pfRemoveFav;
          if (!catId) return;
          if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.toggleFavorite === "function") {
            window.SeenJeemCategoryBrowser.toggleFavorite(catId);
          } else {
            try {
              const raw = JSON.parse(localStorage.getItem("seen-jeem-favorites-v1") || "[]");
              const next = Array.isArray(raw) ? raw.filter((x) => x !== catId) : [];
              localStorage.setItem("seen-jeem-favorites-v1", JSON.stringify(next));
            } catch (_e) {}
          }
          if (cs && typeof cs.scheduleAutoSync === "function") cs.scheduleAutoSync();
          if (typeof this._hooks.onFavoritesChanged === "function") this._hooks.onFavoritesChanged();
          this.render();
          this._toast("⭐ تم إزالة الفئة من المفضلة", "info");
        });
      });

      const toggleRemember = body.querySelector("#pf-toggle-remember");
      if (toggleRemember) {
        toggleRemember.addEventListener("change", async () => {
          const wantRemember = Boolean(toggleRemember.checked);
          if (cs && typeof cs.applyAuthPersistence === "function") {
            await cs.applyAuthPersistence(wantRemember);
          }
          this.render();
          this._toast(
            wantRemember
              ? "🔑 تم تفعيل الدخول التلقائي للمرات القادمة"
              : "⏱️ ستنتهي جلستك تلقائياً عند إغلاق المتصفح",
            "info"
          );
        });
      }

      const btnBuyCliq = body.querySelector("#pf-btn-buy-cliq");
      if (btnBuyCliq) {
        btnBuyCliq.addEventListener("click", () => {
          this._close();
          if (window.AlMaidanPaymentModal) window.AlMaidanPaymentModal.open();
        });
      }

      const btnSyncNow = body.querySelector("#pf-btn-sync-now");
      if (btnSyncNow) {
        btnSyncNow.addEventListener("click", async () => {
          const fb = body.querySelector("#pf-settings-feedback");
          if (fb) {
            fb.hidden = false;
            fb.className = "bank-feedback-box is-info";
            fb.textContent = "🔄 جاري مزامنة وحفظ بياناتك الآن...";
          }
          if (cs) {
            if (typeof cs.syncUserProfile === "function") await cs.syncUserProfile();
            const res = await cs.syncNow({ silent: false });
            if (fb) {
              fb.className = `bank-feedback-box ${res.ok ? "is-success" : "is-warning"}`;
              fb.textContent = res.ok ? "✅ تم حفظ ومزامنة جميع بياناتك بنجاح!" : `⚠️ ${res.error || "تعذّر التحديث حالياً."}`;
            }
            if (res.ok) this._toast("✅ تم حفظ وتحديث بياناتك بنجاح!", "success");
          }
        });
      }

      const btnSignout = body.querySelector("#pf-btn-signout");
      if (btnSignout) {
        btnSignout.addEventListener("click", async () => {
          if (!cs) return;
          btnSignout.disabled = true;
          await cs.signOut();
          this._close();
          if (typeof this._hooks.onSignedOut === "function") {
            this._hooks.onSignedOut();
          }
          this._toast("🚪 تم تسجيل الخروج بنجاح", "info");
        });
      }

      body.querySelectorAll("[data-pf-admin-dash]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const tab = btn.dataset.pfAdminDash || "payments";
          this._close();
          if (window.AlMaidanAdminDashboard) window.AlMaidanAdminDashboard.open(tab);
        });
      });

      const btnOpenAdminStudioPf = body.querySelector("#pf-btn-open-admin-studio");
      if (btnOpenAdminStudioPf) {
        btnOpenAdminStudioPf.addEventListener("click", () => {
          this._close();
          if (window.AlMaidanAdminQuestionStudio && typeof window.AlMaidanAdminQuestionStudio.open === "function") {
            window.AlMaidanAdminQuestionStudio.open();
          }
        });
      }

      const btnOpenAdminPanelPf = body.querySelector("#pf-btn-open-admin-panel");
      if (btnOpenAdminPanelPf) {
        btnOpenAdminPanelPf.addEventListener("click", () => {
          this._close();
          if (window.AlMaidanAdminDashboard && typeof window.AlMaidanAdminDashboard.open === "function") {
            window.AlMaidanAdminDashboard.open("payments");
          }
        });
      }
    }
  }

  window.AlMaidanProfileModal = new PlayerProfileModalController();
})();
