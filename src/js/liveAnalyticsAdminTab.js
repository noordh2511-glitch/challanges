/**
 * تبويب «الإحصائيات المباشرة» داخل لوحة الإدارة الموحّدة (Live Analytics Admin Tab)
 * ---------------------------------------------------------------------------------
 * - يُحمَّل عند الطلب فقط (Lazy-Loaded) عبر TaaleelahLazyLoader.
 * - يفتح Firebase RTDB listeners فقط عند فتح التبويب، ويُغلقها فوراً عند الخروج منه أو إغلاق لوحة الإدارة.
 * - يعرض:
 *   • كروت KPI علوية: المتصلون الآن (مع نقطة خضراء نابضة)، اللاعبون الفريدون، إجمالي الجلسات، متوسط مدة اللعب.
 *   • محدد تاريخ بتوقيت الأردن (اليوم / أمس / آخر 7 أيام).
 *   • قائمة المتصلين الآن (جدول على اللابتوب وبطاقات نظيفة على الموبايل) مع تحديث تلقائي لمدة الوجود.
 *   • توزيع الألعاب الـ 9 مع عدد الجولات ومتوسط المدة وأشرطة تقدم بصرية نظيفة بدون مكتبات خارجية.
 *   • حالة التحديثات: نسبة اللاعبين على آخر نسخة كود وآخر bankVersion.
 */
(function () {
  "use strict";

  const SLOT_ID = "admin-ws-live-analytics-slot";
  const DEFAULT_APP_VERSION = String(window.TAALEELAH_APP_VERSION || "v6.0.48").trim();

  const MODE_META = Object.freeze({
    home: { label: "الشاشة الرئيسية", icon: "🏠", color: "#94a3b8", isGame: false },
    seen_jeem: { label: "سين جيم", icon: "🎯", color: "#38bdf8", isGame: true },
    family_feud: { label: "تحدي الجمهور", icon: "🎤", color: "#f59e0b", isGame: true },
    bara_salfa: { label: "مين برا السالفة", icon: "🕵️", color: "#a855f7", isGame: true },
    mafia: { label: "المافيا", icon: "🕶️", color: "#ef4444", isGame: true },
    charades: { label: "من غير كلام", icon: "🎭", color: "#f97316", isGame: true },
    blitz: { label: "جولة البرق", icon: "⚡", color: "#eab308", isGame: true },
    audio_challenge: { label: "تحدي الصوت", icon: "🎵", color: "#ec4899", isGame: true },
    quiz_race: { label: "تحدي الكل", icon: "🏁", color: "#3b82f6", isGame: true },
    taaleelah_tv: { label: "تعليلة TV", icon: "📺", color: "#14b8a6", isGame: true }
  });

  const DEVICE_META = Object.freeze({
    mobile: { label: "جوال", icon: "📱" },
    desktop: { label: "لابتوب", icon: "💻" },
    tv: { label: "تلفزيون", icon: "📺" }
  });

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getJordanDateKey(offsetDays = 0) {
    const d = new Date(Date.now() + offsetDays * 86400000);
    if (
      window.TaaleelahLiveAnalytics &&
      typeof window.TaaleelahLiveAnalytics.getJordanDateKey === "function"
    ) {
      return window.TaaleelahLiveAnalytics.getJordanDateKey(d);
    }
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Amman",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(d);
      const y = parts.find((p) => p.type === "year")?.value;
      const m = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      if (y && m && day) return `${y}-${m}-${day}`;
    } catch (_e) {}
    return new Date(d.getTime() + 3 * 3600000).toISOString().slice(0, 10);
  }

  function toSafeVersionKey(raw, maxLen = 64) {
    const clean = String(raw || "unknown")
      .trim()
      .replace(/[.#$\[\]\/\s]+/g, "_")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");
    return (clean || "unknown").slice(0, maxLen);
  }

  function formatVersionDisplay(raw) {
    const str = String(raw || "").trim();
    if (!str || str === "unknown" || str === "base") return str === "base" ? "النسخة الأساسية" : "غير محدد";
    if (/^v\d+(_\d+)+$/i.test(str)) return str.replace(/_/g, ".");
    if (/^\d+_\d+_\d+_[a-f0-9]+$/i.test(str)) return str.replace(/_/g, ".");
    return str;
  }

  function formatShortBankVersion(raw) {
    const disp = formatVersionDisplay(raw);
    if (disp.length <= 20) return disp;
    const parts = disp.split(".");
    if (parts.length >= 4) {
      return `${parts[0]}.${parts[1]}…${parts[parts.length - 1].slice(0, 6)}`;
    }
    return `${disp.slice(0, 16)}…`;
  }

  function formatDurationArabic(totalSec) {
    const s = Math.max(0, Math.round(Number(totalSec) || 0));
    if (s < 60) return `${s} ث`;
    const mins = Math.floor(s / 60);
    const remSec = s % 60;
    if (mins < 60) {
      return remSec > 0 ? `${mins} د ${remSec} ث` : `${mins} د`;
    }
    const hrs = Math.floor(mins / 60);
    const remMin = mins % 60;
    return `${hrs} س ${remMin} د`;
  }

  function formatLiveClock(startedAtMs) {
    const start = Number(startedAtMs);
    if (!Number.isFinite(start) || start <= 0) return "0:00";
    const diffSec = Math.max(0, Math.floor((Date.now() - start) / 1000));
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function isAdmin() {
    return Boolean(
      window.SeenJeemAdminConfig &&
        typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.SeenJeemAdminConfig.isCurrentUserAdmin()
    );
  }

  class LiveAnalyticsAdminTab {
    constructor() {
      this._active = false;
      this._range = "today"; // today | yesterday | last7
      this._deviceFilter = "all"; // all | mobile | desktop | tv
      this._liveSessions = [];
      this._dailySnapshots = Object.create(null);
      this._unsubs = [];
      this._tickTimer = null;
      this._loading = false;
      this._errorMsg = "";
      this._latestBankVersion = "";
      this._lastUpdatedAt = 0;
    }

    _getSlot() {
      return document.getElementById(SLOT_ID);
    }

    async _resolveLatestBankVersion() {
      if (this._latestBankVersion) return this._latestBankVersion;
      try {
        if (
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.getManifestVersion === "function"
        ) {
          const mv = String(window.SeenJeemHostBridge.getManifestVersion() || "").trim();
          if (mv) {
            this._latestBankVersion = mv;
            return mv;
          }
        }
      } catch (_e) {}
      try {
        const res = await fetch(`./data/seen-jeem/manifest.json?t=${Date.now()}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const mv = String((data && (data.version || data.contentHash || data.builtAt)) || "").trim();
          if (mv) {
            this._latestBankVersion = mv;
            return mv;
          }
        }
      } catch (_e) {}
      return "";
    }

    _detachListeners() {
      this._unsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_e) {}
      });
      this._unsubs = [];
      if (this._tickTimer) {
        clearInterval(this._tickTimer);
        this._tickTimer = null;
      }
    }

    async activate() {
      if (!isAdmin()) {
        this._errorMsg = "هذه اللوحة متاحة لحساب الأدمن المعتمد فقط.";
        this._render();
        return;
      }
      this._active = true;
      this._loading = true;
      this._errorMsg = "";
      this._render();

      await this._resolveLatestBankVersion();
      if (!this._active) return;

      await this._subscribe();
      this._startLiveDurationTicker();
    }

    deactivate() {
      this._active = false;
      this._detachListeners();
    }

    _startLiveDurationTicker() {
      if (this._tickTimer) clearInterval(this._tickTimer);
      this._tickTimer = setInterval(() => {
        if (!this._active) return;
        const slot = this._getSlot();
        if (!slot) return;
        slot.querySelectorAll("[data-la-started-at]").forEach((el) => {
          const started = Number(el.getAttribute("data-la-started-at"));
          if (Number.isFinite(started) && started > 0) {
            el.textContent = formatLiveClock(started);
          }
        });
      }, 1000);
    }

    _getDateKeysForRange() {
      if (this._range === "yesterday") return [getJordanDateKey(-1)];
      if (this._range === "last7") {
        const keys = [];
        for (let i = 0; i < 7; i++) keys.push(getJordanDateKey(-i));
        return keys;
      }
      return [getJordanDateKey(0)];
    }

    async _subscribe() {
      this._detachListeners();
      this._dailySnapshots = Object.create(null);

      if (!window.AlMaidanPlatform || typeof window.AlMaidanPlatform.ensureReady !== "function") {
        this._loading = false;
        this._errorMsg = "خدمة Firebase غير مهيّأة حالياً.";
        this._render();
        return;
      }

      try {
        const { sdk, db } = await window.AlMaidanPlatform.ensureReady({ requireAuth: true });
        if (!this._active) return;
        const { ref, onValue, get } = sdk.dbMod;

        // 1) المستمع المباشر للمتصلين الآن
        const liveRef = ref(db, "analytics/live");
        const unsubLive = onValue(
          liveRef,
          (snap) => {
            if (!this._active) return;
            const raw = snap.val() || {};
            const now = Date.now();
            const list = [];
            Object.keys(raw).forEach((sid) => {
              const item = raw[sid];
              if (!item || typeof item !== "object") return;
              const startedAt = Number(item.startedAt) || now;
              list.push({
                sessionId: sid,
                startedAt,
                updatedAt: Number(item.updatedAt) || startedAt,
                currentMode: String(item.currentMode || "home"),
                device: String(item.device || "desktop"),
                appVersion: String(item.appVersion || "—"),
                bankVersion: String(item.bankVersion || "base")
              });
            });
            list.sort((a, b) => b.startedAt - a.startedAt);
            this._liveSessions = list;
            this._loading = false;
            this._errorMsg = "";
            this._lastUpdatedAt = Date.now();
            this._syncLiveBadge(list.length);
            this._render();
          },
          (err) => {
            if (!this._active) return;
            this._loading = false;
            const code = String((err && err.code) || "");
            if (code.toUpperCase().includes("PERMISSION")) {
              this._errorMsg =
                "تم رفض قراءة مسار analytics من Firebase (PERMISSION_DENIED). يرجى نسخ قواعد analytics من database.rules.json ولصقها في Firebase Console → Realtime Database → Rules.";
            } else {
              this._errorMsg = (err && err.message) || "تعذّر الاتصال ببيانات الإحصائيات المباشرة.";
            }
            this._render();
          }
        );
        this._unsubs.push(unsubLive);

        // 2) بيانات الفترة الزمنية المختارة
        const dateKeys = this._getDateKeysForRange();
        if (this._range === "today") {
          const todayKey = dateKeys[0];
          const dayRef = ref(db, `analytics/daily/${todayKey}`);
          const unsubDay = onValue(
            dayRef,
            (snap) => {
              if (!this._active) return;
              this._dailySnapshots[todayKey] = snap.val() || {};
              this._loading = false;
              this._lastUpdatedAt = Date.now();
              this._render();
            },
            () => {}
          );
          this._unsubs.push(unsubDay);
        } else {
          // أمس أو آخر 7 أيام: جلب فوري لكل يوم (مع اشتراك لحظي لليوم الحالي إن كان ضمن آخر 7 أيام)
          const todayKey = getJordanDateKey(0);
          await Promise.all(
            dateKeys.map(async (dk) => {
              const dRef = ref(db, `analytics/daily/${dk}`);
              if (dk === todayKey) {
                const unsubToday = onValue(
                  dRef,
                  (snap) => {
                    if (!this._active) return;
                    this._dailySnapshots[dk] = snap.val() || {};
                    this._lastUpdatedAt = Date.now();
                    this._render();
                  },
                  () => {}
                );
                this._unsubs.push(unsubToday);
              } else {
                try {
                  const snap = await get(dRef);
                  this._dailySnapshots[dk] = snap.val() || {};
                } catch (_e) {
                  this._dailySnapshots[dk] = {};
                }
              }
            })
          );
          if (!this._active) return;
          this._loading = false;
          this._lastUpdatedAt = Date.now();
          this._render();
        }
      } catch (err) {
        this._loading = false;
        this._errorMsg = (err && err.message) || "تعذّر تهيئة اتصال Firebase.";
        this._render();
      }
    }

    _syncLiveBadge(count) {
      const badge = document.getElementById("admin-tab-analytics-badge");
      if (!badge) return;
      const n = Math.max(0, Number(count) || 0);
      badge.textContent = String(n);
      badge.hidden = n === 0;
    }

    _aggregateDailyMetrics() {
      const dateKeys = this._getDateKeysForRange();
      const agg = {
        totalSessions: 0,
        uniqueVisitors: 0,
        totalDurationSec: 0,
        completedSessions: 0,
        modes: Object.create(null),
        appVersions: Object.create(null),
        bankVersions: Object.create(null)
      };

      dateKeys.forEach((dk) => {
        const day = this._dailySnapshots[dk];
        if (!day || typeof day !== "object") return;
        agg.totalSessions += Number(day.totalSessions) || 0;
        agg.uniqueVisitors += Number(day.uniqueVisitors) || 0;
        agg.totalDurationSec += Number(day.totalDurationSec) || 0;
        agg.completedSessions += Number(day.completedSessions) || 0;

        if (day.modes && typeof day.modes === "object") {
          Object.keys(day.modes).forEach((mk) => {
            const mObj = day.modes[mk];
            if (!mObj || typeof mObj !== "object") return;
            if (!agg.modes[mk]) agg.modes[mk] = { plays: 0, totalDurationSec: 0 };
            agg.modes[mk].plays += Number(mObj.plays) || 0;
            agg.modes[mk].totalDurationSec += Number(mObj.totalDurationSec) || 0;
          });
        }

        if (day.appVersions && typeof day.appVersions === "object") {
          Object.keys(day.appVersions).forEach((vk) => {
            agg.appVersions[vk] = (agg.appVersions[vk] || 0) + (Number(day.appVersions[vk]) || 0);
          });
        }

        if (day.bankVersions && typeof day.bankVersions === "object") {
          Object.keys(day.bankVersions).forEach((bk) => {
            agg.bankVersions[bk] = (agg.bankVersions[bk] || 0) + (Number(day.bankVersions[bk]) || 0);
          });
        }
      });

      return agg;
    }

    _renderVersionBreakdown(mapObj, latestRaw, title, subtitle) {
      const entries = Object.keys(mapObj || {})
        .map((k) => ({ key: k, count: Number(mapObj[k]) || 0 }))
        .filter((e) => e.count > 0)
        .sort((a, b) => b.count - a.count);

      const total = entries.reduce((sum, e) => sum + e.count, 0);
      const latestSafeKey = latestRaw ? toSafeVersionKey(latestRaw, 64) : "";
      const latestCount = latestSafeKey ? Number(mapObj[latestSafeKey] || 0) : 0;
      const pct = total > 0 && latestSafeKey ? Math.round((latestCount / total) * 100) : 0;
      const latestDisplay = latestRaw ? formatShortBankVersion(latestRaw) : "غير محدد";

      return `
        <div class="la-card la-version-card">
          <div class="la-card-head">
            <div class="la-card-head-text">
              <h4 class="la-card-title">${escapeHtml(title)}</h4>
              <span class="la-muted-sub">${escapeHtml(subtitle)}: <strong dir="ltr">${escapeHtml(latestDisplay)}</strong></span>
            </div>
            <span class="la-pct-pill ${pct >= 80 ? "is-good" : pct >= 40 ? "is-mid" : "is-low"}">${pct}%</span>
          </div>
          <div class="la-bar-track" aria-hidden="true">
            <div class="la-bar-fill ${pct >= 80 ? "is-good" : pct >= 40 ? "is-mid" : "is-low"}" style="width:${Math.min(100, Math.max(0, pct))}%"></div>
          </div>
          ${
            entries.length === 0
              ? `<p class="la-empty-inline">لا توجد بيانات إصدارات مسجّلة في هذه الفترة بعد.</p>`
              : `<div class="la-version-list">
                  ${entries
                    .slice(0, 6)
                    .map((e) => {
                      const share = total > 0 ? Math.round((e.count / total) * 100) : 0;
                      const isLatest = latestSafeKey && e.key === latestSafeKey;
                      const label = formatShortBankVersion(e.key);
                      return `
                        <div class="la-version-row ${isLatest ? "is-latest" : ""}">
                          <span class="la-version-tag" dir="ltr" title="${escapeHtml(formatVersionDisplay(e.key))}">
                            ${isLatest ? "✅ " : ""}${escapeHtml(label)}
                          </span>
                          <span class="la-version-meta">${e.count.toLocaleString("en-US")} جلسة (${share}%)</span>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
          }
        </div>
      `;
    }

    _render() {
      const slot = this._getSlot();
      if (!slot) return;

      const agg = this._aggregateDailyMetrics();
      const liveAll = this._liveSessions;
      const liveFiltered =
        this._deviceFilter === "all"
          ? liveAll
          : liveAll.filter((s) => s.device === this._deviceFilter);

      const mobileCount = liveAll.filter((s) => s.device === "mobile").length;
      const desktopCount = liveAll.filter((s) => s.device === "desktop").length;
      const tvCount = liveAll.filter((s) => s.device === "tv").length;

      const avgSessionSec =
        agg.completedSessions > 0
          ? Math.round(agg.totalDurationSec / agg.completedSessions)
          : agg.totalSessions > 0
            ? Math.round(agg.totalDurationSec / agg.totalSessions)
            : 0;

      const rangeLabel =
        this._range === "today"
          ? `اليوم (${getJordanDateKey(0)})`
          : this._range === "yesterday"
            ? `أمس (${getJordanDateKey(-1)})`
            : `آخر 7 أيام (${getJordanDateKey(-6)} ← ${getJordanDateKey(0)})`;

      // توزيع الألعاب التسعة
      const gameKeys = Object.keys(MODE_META).filter((k) => MODE_META[k].isGame);
      const modeRows = gameKeys
        .map((k) => {
          const stat = agg.modes[k] || { plays: 0, totalDurationSec: 0 };
          return {
            key: k,
            meta: MODE_META[k],
            plays: stat.plays,
            totalDurationSec: stat.totalDurationSec,
            avgSec: stat.plays > 0 ? Math.round(stat.totalDurationSec / stat.plays) : 0
          };
        })
        .sort((a, b) => b.plays - a.plays || b.totalDurationSec - a.totalDurationSec);

      const totalPlays = modeRows.reduce((s, r) => s + r.plays, 0);
      const maxPlays = Math.max(1, modeRows[0] ? modeRows[0].plays : 1);

      const latestBankSafe = this._latestBankVersion ? toSafeVersionKey(this._latestBankVersion, 64) : "";

      slot.innerHTML = `
        <div class="la-root">
          <div class="la-header-bar">
            <div class="la-header-title-wrap">
              <h3 class="la-title">📡 الإحصائيات المباشرة وتتبع الإصدارات</h3>
              <p class="la-subtitle">
                توقيت الأردن (Asia/Amman) • <strong>${escapeHtml(rangeLabel)}</strong>
              </p>
            </div>
            <div class="la-header-controls">
              <div class="la-range-pills" role="group" aria-label="نطاق التاريخ">
                <button type="button" class="la-pill-btn${this._range === "today" ? " is-active" : ""}" data-la-range="today">اليوم</button>
                <button type="button" class="la-pill-btn${this._range === "yesterday" ? " is-active" : ""}" data-la-range="yesterday">أمس</button>
                <button type="button" class="la-pill-btn${this._range === "last7" ? " is-active" : ""}" data-la-range="last7">آخر 7 أيام</button>
              </div>
              <button type="button" class="btn btn-secondary btn-xs la-refresh-btn" data-la-action="refresh">
                🔄 تحديث
              </button>
            </div>
          </div>

          ${
            this._errorMsg
              ? `<div class="la-alert-box is-warn" role="alert">⚠️ ${escapeHtml(this._errorMsg)}</div>`
              : ""
          }

          <!-- كروت KPI العلوية -->
          <div class="la-kpi-grid" aria-label="مؤشرات الأداء المباشرة">
            <div class="la-kpi-card is-live">
              <div class="la-kpi-top">
                <span class="la-live-dot" aria-hidden="true"></span>
                <span class="la-kpi-label">المتصلون الآن</span>
              </div>
              <strong class="la-kpi-value">${liveAll.length.toLocaleString("en-US")}</strong>
              <span class="la-kpi-sub">📱 ${mobileCount} • 💻 ${desktopCount} • 📺 ${tvCount}</span>
            </div>

            <div class="la-kpi-card">
              <div class="la-kpi-top">
                <span aria-hidden="true">👤</span>
                <span class="la-kpi-label">اللاعبون الفريدون</span>
              </div>
              <strong class="la-kpi-value">${agg.uniqueVisitors.toLocaleString("en-US")}</strong>
              <span class="la-kpi-sub">بدون تكرار عند التحديث</span>
            </div>

            <div class="la-kpi-card">
              <div class="la-kpi-top">
                <span aria-hidden="true">🚀</span>
                <span class="la-kpi-label">إجمالي الجلسات</span>
              </div>
              <strong class="la-kpi-value">${agg.totalSessions.toLocaleString("en-US")}</strong>
              <span class="la-kpi-sub">مكتملة: ${agg.completedSessions.toLocaleString("en-US")}</span>
            </div>

            <div class="la-kpi-card">
              <div class="la-kpi-top">
                <span aria-hidden="true">⏱️</span>
                <span class="la-kpi-label">متوسط مدة اللعب</span>
              </div>
              <strong class="la-kpi-value">${escapeHtml(formatDurationArabic(avgSessionSec))}</strong>
              <span class="la-kpi-sub">إجمالي: ${escapeHtml(formatDurationArabic(agg.totalDurationSec))}</span>
            </div>
          </div>

          <!-- اللوحتان الرئيسيتان: المتصلون الآن + توزيع الألعاب -->
          <div class="la-main-grid">
            <section class="la-card" aria-label="المتصلون الآن">
              <div class="la-card-head">
                <div class="la-card-head-text">
                  <h4 class="la-card-title">🟢 المتصلون الآن (${liveFiltered.length})</h4>
                  <span class="la-muted-sub">يتحدث تلقائياً عبر Firebase Presence</span>
                </div>
                <div class="la-mini-filters" role="group" aria-label="فلتر نوع الجهاز">
                  <button type="button" class="la-mini-pill${this._deviceFilter === "all" ? " is-active" : ""}" data-la-device="all">الكل</button>
                  <button type="button" class="la-mini-pill${this._deviceFilter === "mobile" ? " is-active" : ""}" data-la-device="mobile">📱</button>
                  <button type="button" class="la-mini-pill${this._deviceFilter === "desktop" ? " is-active" : ""}" data-la-device="desktop">💻</button>
                  <button type="button" class="la-mini-pill${this._deviceFilter === "tv" ? " is-active" : ""}" data-la-device="tv">📺</button>
                </div>
              </div>

              ${
                this._loading && liveAll.length === 0
                  ? `<div class="la-empty-state">⏳ جاري الاتصال ببيانات الحضور المباشر...</div>`
                  : liveFiltered.length === 0
                    ? `<div class="la-empty-state">لا يوجد لاعبون متصلون مطابقون حالياً.</div>`
                    : `<div class="la-presence-table-wrap">
                        <table class="la-presence-table">
                          <thead>
                            <tr>
                              <th>اللعبة / الشاشة</th>
                              <th>الجهاز</th>
                              <th>مدة الوجود</th>
                              <th>الإصدار والبنك</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${liveFiltered
                              .map((s) => {
                                const m = MODE_META[s.currentMode] || MODE_META.home;
                                const d = DEVICE_META[s.device] || DEVICE_META.desktop;
                                const isLatestApp = s.appVersion === DEFAULT_APP_VERSION;
                                const isLatestBank =
                                  latestBankSafe && toSafeVersionKey(s.bankVersion, 64) === latestBankSafe;
                                return `
                                  <tr>
                                    <td data-label="اللعبة">
                                      <span class="la-mode-chip" style="--mode-accent:${m.color}">
                                        <span aria-hidden="true">${m.icon}</span>
                                        <span>${escapeHtml(m.label)}</span>
                                      </span>
                                    </td>
                                    <td data-label="الجهاز">
                                      <span class="la-device-pill">${d.icon} ${escapeHtml(d.label)}</span>
                                    </td>
                                    <td data-label="مدة الوجود">
                                      <strong class="la-clock-val" dir="ltr" data-la-started-at="${s.startedAt}">${escapeHtml(formatLiveClock(s.startedAt))}</strong>
                                    </td>
                                    <td data-label="الإصدار">
                                      <div class="la-ver-badges">
                                        <span class="la-ver-chip ${isLatestApp ? "is-ok" : "is-old"}" dir="ltr">${escapeHtml(s.appVersion)}</span>
                                        <span class="la-ver-chip ${isLatestBank ? "is-ok" : "is-muted"}" dir="ltr" title="${escapeHtml(s.bankVersion)}">${escapeHtml(formatShortBankVersion(s.bankVersion))}</span>
                                      </div>
                                    </td>
                                  </tr>
                                `;
                              })
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
              }
            </section>

            <section class="la-card" aria-label="توزيع الألعاب">
              <div class="la-card-head">
                <div class="la-card-head-text">
                  <h4 class="la-card-title">🎮 توزيع الألعاب الأكثر لعباً</h4>
                  <span class="la-muted-sub">إجمالي الجولات: <strong>${totalPlays.toLocaleString("en-US")}</strong></span>
                </div>
              </div>

              <div class="la-modes-list">
                ${modeRows
                  .map((r) => {
                    const widthPct = totalPlays > 0 ? Math.round((r.plays / maxPlays) * 100) : 0;
                    const sharePct = totalPlays > 0 ? Math.round((r.plays / totalPlays) * 100) : 0;
                    return `
                      <div class="la-mode-row">
                        <div class="la-mode-row-head">
                          <span class="la-mode-name">
                            <span aria-hidden="true">${r.meta.icon}</span>
                            <span>${escapeHtml(r.meta.label)}</span>
                          </span>
                          <span class="la-mode-stats">
                            <strong>${r.plays.toLocaleString("en-US")}</strong> جولة
                            <span class="la-dot-sep">•</span>
                            متوسط ${escapeHtml(formatDurationArabic(r.avgSec))}
                            <span class="la-dot-sep">•</span>
                            ${sharePct}%
                          </span>
                        </div>
                        <div class="la-bar-track" aria-hidden="true">
                          <div class="la-bar-fill" style="width:${widthPct}%;background:${r.meta.color}"></div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </section>
          </div>

          <!-- حالة التحديثات اليوم -->
          <div class="la-versions-grid">
            ${this._renderVersionBreakdown(
              agg.appVersions,
              DEFAULT_APP_VERSION,
              "⚡ حالة تحديث الكود (App Version)",
              "آخر إصدار منشور"
            )}
            ${this._renderVersionBreakdown(
              agg.bankVersions,
              this._latestBankVersion,
              "📚 حالة تحديث بنك الأسئلة (Bank Version)",
              "آخر Manifest"
            )}
          </div>
        </div>
      `;

      this._bindEvents(slot);
    }

    _bindEvents(slot) {
      slot.querySelectorAll("[data-la-range]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.getAttribute("data-la-range");
          if (!next || next === this._range) return;
          this._range = next;
          this._loading = true;
          this._render();
          this._subscribe();
        });
      });

      slot.querySelectorAll("[data-la-device]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.getAttribute("data-la-device");
          if (!next || next === this._deviceFilter) return;
          this._deviceFilter = next;
          this._render();
        });
      });

      const refreshBtn = slot.querySelector('[data-la-action="refresh"]');
      if (refreshBtn) {
        refreshBtn.addEventListener("click", () => {
          this._loading = true;
          this._render();
          this._subscribe();
        });
      }
    }
  }

  const controller = new LiveAnalyticsAdminTab();

  window.TaaleelahLiveAnalyticsAdmin = {
    activate: () => controller.activate(),
    deactivate: () => controller.deactivate(),
    refresh: () => controller.activate()
  };
})();
