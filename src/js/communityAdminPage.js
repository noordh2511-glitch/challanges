/**
 * صفحة إدارة فئات اللاعبين الكاملة (Full-Page Community Admin Studio — منصة الميدان)
 * - صفحة كاملة مستقلة بملء الشاشة (Full-Page View) محمية بصلاحيات الأدمن فقط.
 * - 3 تبويبات مع بحث وفلتر حسب اللعبة:
 *   1) بانتظار المراجعة (pending)
 *   2) المنشورة للجميع (published)
 *   3) المرفوضة / المؤرشفة (rejected)
 * - محرر شامل لكل فئة:
 *   • الاسم، الوصف، الأيقونة، اللعبة المستهدفة، المجموعة الرئيسية (groupId)، نوع النشر (جديدة/دمج)، ومفتاح isActive
 *   • استوديو صورة الغلاف (رفع من الجهاز مع ضغط Canvas إلى 600×400 WebP ≤ 80KB / رابط مباشر / معرض أغلفة المنصة)
 *   • معاينة حيّة للبطاقة (Live Card Preview)
 *   • محرر كامل للأسئلة (تعديل، إضافة سؤال جديد، حذف سؤال، وتدقيق فوري لمجموع نقاط تحدي الجمهور = 100)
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
    { label: "غلاف الميدان الشامل", url: DEFAULT_COVER },
    ...PLATFORM_GROUPS.map((g) => ({ label: g.label, url: g.cover }))
  ]);

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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
              // fallback لمتصفحات لا تدعم ترميز WebP في Canvas
              best = canvas.toDataURL("image/jpeg", 0.72);
            }
            resolve({
              dataUrl: best,
              bytes: dataUrlByteLength(best)
            });
          } catch (err) {
            reject(err);
          }
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  class CommunityAdminPage {
    constructor() {
      this._el = null;
      this._open = false;
      this._loading = false;
      this._tab = "pending"; // "pending" | "published" | "rejected"
      this._search = "";
      this._gameFilter = "all";
      this._submissions = [];
      this._published = [];
      this._editing = null; // { kind: "submission"|"published", origGameMode, data: {...} }
      this._coverTab = "upload"; // "upload" | "url" | "gallery"
      this._rejectReason = "";
      this._feedback = "";
      this._feedbackKind = "info";
      this._returnToAdminDash = false;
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

    async open({ tab = "pending", returnToAdminDash = true } = {}) {
      const p = window.AlMaidanPlatform;
      if (!p || !p.isAdmin()) {
        showToast("🔒 صفحة إدارة فئات اللاعبين متاحة لإدارة المنصة فقط.", "warning");
        return;
      }
      this._returnToAdminDash = Boolean(returnToAdminDash);
      if (window.AlMaidanAdminDashboard && typeof window.AlMaidanAdminDashboard.close === "function") {
        window.AlMaidanAdminDashboard.close();
      }
      this._tab = tab || "pending";
      this._editing = null;
      this._feedback = "";
      this._ensureRoot();
      this._open = true;
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      await this.refreshData();
    }

    close({ reopenDash = false } = {}) {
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
      } catch (err) {
        this._feedbackKind = "error";
        this._feedback = (err && err.message) || "تعذّر تحميل بيانات فئات اللاعبين.";
      } finally {
        this._loading = false;
        this._render();
      }
    }

    _openEditor(kind, record) {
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
      if (gm !== null) d.gameMode = gm;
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
      this._el.querySelectorAll("[data-cap-q-field]").forEach((inp) => {
        const idx = Number(inp.dataset.qIdx);
        const field = inp.dataset.capQField;
        if (!qs[idx]) return;
        qs[idx][field] = field === "points" ? Number(inp.value) || 200 : inp.value.trim();
      });
      this._el.querySelectorAll("[data-cap-feud-text]").forEach((inp) => {
        const [qi, ai] = String(inp.dataset.capFeudText || "").split(":").map(Number);
        if (qs[qi] && Array.isArray(qs[qi].answers) && qs[qi].answers[ai]) {
          qs[qi].answers[ai].text = inp.value.trim();
        }
      });
      this._el.querySelectorAll("[data-cap-feud-pts]").forEach((inp) => {
        const [qi, ai] = String(inp.dataset.capFeudPts || "").split(":").map(Number);
        if (qs[qi] && Array.isArray(qs[qi].answers) && qs[qi].answers[ai]) {
          qs[qi].answers[ai].points = Math.max(1, Math.round(Number(inp.value) || 1));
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

      const mainBody = this._editing
        ? this._buildEditorHtml()
        : this._buildListHtml(pendingList, publishedList, rejectedList);

      this._el.innerHTML = `
        <header class="cap-topbar">
          <div class="cap-topbar-right">
            <button type="button" id="cap-btn-back-dash" class="btn btn-secondary btn-sm">
              ← العودة للوحة الإدارة
            </button>
            <div>
              <h1 class="cap-title">🎛️ إدارة فئات اللاعبين</h1>
              <p class="cap-subtitle">مراجعة، تعديل، تخصيص المجموعة والغلاف، ونشر أو إخفاء فئات المجتمع مباشرة</p>
            </div>
          </div>
          <div class="cap-topbar-left">
            <span class="cap-stat-pill is-pending">📥 معلّقة: <strong>${pendingList.length}</strong></span>
            <span class="cap-stat-pill is-pub">✅ منشورة: <strong>${publishedList.length}</strong></span>
            <span class="cap-stat-pill is-rej">❌ مرفوضة: <strong>${rejectedList.length}</strong></span>
            <button type="button" id="cap-btn-refresh" class="btn btn-gold-outline btn-sm" ${this._loading ? "disabled" : ""}>🔄 تحديث</button>
          </div>
        </header>

        <main class="cap-container">
          ${this._feedback ? `<div class="bank-feedback-box is-${escapeHtml(this._feedbackKind)}" style="margin-bottom:14px;">${escapeHtml(this._feedback)}</div>` : ""}
          ${this._loading ? `<div class="platform-empty-box" style="padding:40px;">⏳ جاري تحميل بيانات فئات اللاعبين من Firebase...</div>` : mainBody}
        </main>
      `;

      this._bindGlobalEvents();
      if (this._editing) {
        this._bindEditorEvents();
      } else {
        this._bindListEvents(pendingList, publishedList, rejectedList);
      }
    }

    _buildListHtml(pendingList, publishedList, rejectedList) {
      const studio = window.AlMaidanAICategoryStudio;
      const modes = studio ? studio.GAME_MODES : [];
      const activeRaw =
        this._tab === "pending"
          ? pendingList
          : this._tab === "published"
            ? publishedList
            : rejectedList;

      const qNorm = String(this._search || "").trim().toLowerCase();
      const filtered = activeRaw.filter((item) => {
        if (this._gameFilter !== "all" && item.gameMode !== this._gameFilter) return false;
        if (qNorm) {
          const hay = [
            item.categoryName,
            item.id,
            item.groupId,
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

      const cardsHtml =
        filtered.length === 0
          ? `<div class="platform-empty-box" style="padding:36px;">لا توجد فئات في هذا القسم مطابقة لمعايير البحث الحالية.</div>`
          : `<div class="cap-cards-grid">
              ${filtered
                .map((item) => {
                  const gm = getGameMeta(item.gameMode);
                  const grp = getGroupMeta(item.groupId || "general-misc");
                  const cover = item.coverPhoto || DEFAULT_COVER;
                  const count = Array.isArray(item.questions) ? item.questions.length : 0;
                  const submitterName =
                    item.submittedByName || (item.submittedBy && item.submittedBy.name) || "لاعب الميدان";
                  const submitterEmail = (item.submittedBy && item.submittedBy.email) || "";
                  const isPub = this._tab === "published";
                  const isRej = this._tab === "rejected";
                  const isActive = item.isActive !== false;

                  return `
                    <article class="cap-cat-card${isPub && !isActive ? " is-hidden-cat" : ""}">
                      <div class="cap-cat-thumb">
                        <img src="${escapeHtml(cover)}" alt="" onerror="this.onerror=null;this.src='${DEFAULT_COVER}'" />
                        <div class="cap-cat-thumb-overlay"></div>
                        <span class="cap-cat-thumb-game">${escapeHtml(gm.icon)} ${escapeHtml(gm.shortLabel)}</span>
                        ${
                          isPub
                            ? `<span class="cap-cat-thumb-status ${isActive ? "is-on" : "is-off"}">${isActive ? "✅ نشطة" : "⏸️ مخفية"}</span>`
                            : isRej
                              ? `<span class="cap-cat-thumb-status is-off">❌ مرفوضة</span>`
                              : `<span class="cap-cat-thumb-status is-wait">⏳ معلّقة</span>`
                        }
                        <div class="cap-cat-thumb-title">${escapeHtml(item.icon || gm.icon)} ${escapeHtml(item.categoryName || "بدون اسم")}</div>
                      </div>
                      <div class="cap-cat-body">
                        <div class="cap-cat-meta-row">
                          <span>📂 ${escapeHtml(grp.label)}</span>
                          <span>•</span>
                          <strong>${count} ${escapeHtml(gm.unitLabel)}</strong>
                          <span>•</span>
                          <span>${item.actionType === "expand" ? "➕ دمج وتوسيع" : "✨ فئة مستقلة"}</span>
                        </div>
                        <div class="platform-muted-note" style="font-size:0.78rem;">
                          👤 ${escapeHtml(submitterName)}${submitterEmail ? ` (${escapeHtml(submitterEmail)})` : ""} • ${escapeHtml(formatDateAr(item.approvedAt || item.createdAt))}
                        </div>
                        ${item.rejectReason ? `<div class="platform-muted-note" style="color:#fda4af;font-size:0.78rem;">سبب الرفض: ${escapeHtml(item.rejectReason)}</div>` : ""}
                        <div class="cap-cat-actions">
                          <button type="button" class="btn btn-primary btn-xs" data-cap-open-editor="${escapeHtml(item.id)}" data-cap-kind="${isPub ? "published" : "submission"}">
                            ${isPub ? "✏️ إدارة وتعديل" : "👁️ مراجعة وتعديل"}
                          </button>
                          ${
                            isPub
                              ? `<button type="button" class="btn btn-secondary btn-xs" data-cap-toggle-active="${escapeHtml(item.id)}" data-cap-mode="${escapeHtml(item.gameMode)}" data-cap-next="${isActive ? "0" : "1"}">
                                   ${isActive ? "⏸️ إخفاء مؤقت" : "▶️ تفعيل"}
                                 </button>
                                 <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-pub="${escapeHtml(item.id)}" data-cap-mode="${escapeHtml(item.gameMode)}">🗑️ حذف</button>`
                              : isRej
                                ? `<button type="button" class="btn btn-gold-outline btn-xs" data-cap-restore="${escapeHtml(item.id)}">↩️ استعادة</button>
                                   <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-sub="${escapeHtml(item.id)}">🗑️ حذف نهائي</button>`
                                : ""
                          }
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join("")}
            </div>`;

      return `
        <div class="cap-controls-bar">
          <div class="cap-tabs" role="tablist">
            <button type="button" class="cap-tab${this._tab === "pending" ? " active" : ""}" data-cap-tab="pending">
              📥 بانتظار المراجعة ${pendingList.length > 0 ? `<span class="admin-tab-red-badge">${pendingList.length}</span>` : ""}
            </button>
            <button type="button" class="cap-tab${this._tab === "published" ? " active" : ""}" data-cap-tab="published">
              ✅ المنشورة للجميع (${publishedList.length})
            </button>
            <button type="button" class="cap-tab${this._tab === "rejected" ? " active" : ""}" data-cap-tab="rejected">
              ❌ المرفوضة / المؤرشفة (${rejectedList.length})
            </button>
          </div>
          <div class="cap-filters">
            <input type="search" id="cap-search-input" class="text-input" placeholder="🔍 ابحث باسم الفئة، اللاعب، أو المجموعة..." value="${escapeHtml(this._search)}" />
            <select id="cap-game-filter" class="text-input" style="max-width:210px;">
              <option value="all"${this._gameFilter === "all" ? " selected" : ""}>🎮 كل الألعاب</option>
              ${modes.map((m) => `<option value="${escapeHtml(m.id)}"${this._gameFilter === m.id ? " selected" : ""}>${escapeHtml(m.icon)} ${escapeHtml(m.shortLabel)}</option>`).join("")}
            </select>
          </div>
        </div>
        ${cardsHtml}
      `;
    }

    _buildEditorHtml() {
      const ed = this._editing;
      const d = ed.data;
      const isPub = ed.kind === "published";
      const studio = window.AlMaidanAICategoryStudio;
      const modes = studio ? studio.GAME_MODES : [];
      const gm = getGameMeta(d.gameMode);
      const grp = getGroupMeta(d.groupId);
      const existingCats = studio ? studio.getExistingCategoriesForGame(d.gameMode) : [];
      const val = this._validateEditorQuestions(d);
      const qs = Array.isArray(d.questions) ? d.questions : [];

      const questionsHtml =
        qs.length === 0
          ? `<div class="platform-empty-box">لا توجد أسئلة بعد. اضغط «➕ إضافة سؤال جديد» أدناه.</div>`
          : qs
              .map((q, idx) => {
                if (d.gameMode === "bara_salfa") {
                  return `
                    <div class="cap-q-card">
                      <div class="cap-q-head">
                        <strong>كلمة #${idx + 1}</strong>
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
                        <div style="display:flex;gap:8px;align-items:center;">
                          <strong>سؤال #${idx + 1}</strong>
                          <span class="admin-pill-badge${sum === 100 ? " is-live" : " is-pending-red"}">مجموع النقاط: ${sum}/100</span>
                        </div>
                        <div style="display:flex;gap:6px;">
                          <button type="button" class="btn btn-secondary btn-xs" data-cap-feud-add-ans="${idx}">➕ إجابة</button>
                          <button type="button" class="btn btn-danger-outline btn-xs" data-cap-del-q="${idx}">🗑️ حذف السؤال</button>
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
                return `
                  <div class="cap-q-card">
                    <div class="cap-q-head">
                      <strong>سؤال #${idx + 1}</strong>
                      <div style="display:flex;gap:6px;align-items:center;">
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
                      <div>
                        <label class="input-label">تلميح (اختياري):</label>
                        <input type="text" class="text-input" data-cap-q-field="hint" data-q-idx="${idx}" value="${escapeHtml(q.hint || "")}" />
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("");

      return `
        <div class="cap-editor-topbar">
          <button type="button" id="cap-ed-back-list" class="btn btn-secondary btn-sm">← العودة لقائمة الفئات</button>
          <div class="cap-editor-badges">
            <span class="admin-pill-badge">${isPub ? "✅ فئة منشورة حالياً" : d.status === "rejected" ? "❌ طلب مرفوض" : "📥 طلب بانتظار المراجعة"}</span>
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
              <h3 class="cap-panel-title">🗂️ التحكم بالتصنيف ومكان الإدراج</h3>
              <div class="cap-form-stack">
                <div class="platform-field">
                  <label class="input-label">🏷️ اسم الفئة:</label>
                  <input type="text" id="cap-ed-name" class="text-input" maxlength="80" value="${escapeHtml(d.categoryName || "")}" />
                </div>
                <div class="cap-two-col">
                  <div class="platform-field">
                    <label class="input-label">🎨 الأيقونة:</label>
                    <input type="text" id="cap-ed-icon" class="text-input" maxlength="8" value="${escapeHtml(d.icon || gm.icon)}" />
                  </div>
                  <div class="platform-field">
                    <label class="input-label">🎮 اللعبة المستهدفة:</label>
                    <select id="cap-ed-gamemode" class="text-input">
                      ${modes.map((m) => `<option value="${escapeHtml(m.id)}"${d.gameMode === m.id ? " selected" : ""}>${escapeHtml(m.icon)} ${escapeHtml(m.shortLabel)}</option>`).join("")}
                    </select>
                  </div>
                </div>
                <div class="platform-field">
                  <label class="input-label">📝 وصف مختصر:</label>
                  <textarea id="cap-ed-desc" class="text-input" rows="2" maxlength="220">${escapeHtml(d.description || "")}</textarea>
                </div>
                <div class="platform-field">
                  <label class="input-label">📂 المجموعة الرئيسية (Parent Group — مكان ظهور البطاقة):</label>
                  <select id="cap-ed-group" class="text-input">
                    ${PLATFORM_GROUPS.map((g) => `<option value="${escapeHtml(g.id)}"${d.groupId === g.id ? " selected" : ""}>${escapeHtml(g.label)}</option>`).join("")}
                  </select>
                </div>
                <div class="platform-field">
                  <label class="input-label">📌 نوع النشر:</label>
                  <select id="cap-ed-action" class="text-input">
                    <option value="new"${d.actionType !== "expand" ? " selected" : ""}>✨ نشر كفئة مستقلة جديدة</option>
                    <option value="expand"${d.actionType === "expand" ? " selected" : ""}>➕ دمج الأسئلة داخل فئة موجودة أصلاً</option>
                  </select>
                </div>
                ${
                  d.actionType === "expand"
                    ? `<div class="platform-field">
                         <label class="input-label">🎯 الفئة المستهدفة للدمج المباشر:</label>
                         <select id="cap-ed-target" class="text-input">
                           ${existingCats.map((c) => `<option value="${escapeHtml(c.id)}"${d.targetCategoryId === c.id ? " selected" : ""}>${escapeHtml(c.icon || "📁")} ${escapeHtml(c.name)}</option>`).join("")}
                         </select>
                       </div>`
                    : ""
                }
                <label class="admin-toggle-row" style="margin-top:4px;">
                  <div>
                    <strong>⚡ حالة الظهور للاعبين (<code>isActive</code>)</strong>
                    <span class="platform-muted-note">إيقاف المفتاح يخفي الفئة مؤقتاً دون حذفها</span>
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
                       <label for="cap-ed-cover-file" class="btn btn-primary btn-sm cpb-file-label">📤 اختر صورة من جهازك (ضغط تلقائي 600×400 WebP ≤ 80KB)</label>
                       <input type="file" id="cap-ed-cover-file" accept="image/*" hidden />
                       <p class="platform-muted-note" style="margin:6px 0 0;">يتم قصّ الصورة تلقائياً بنسبة 3:2 وضغطها بصيغة WebP خفيفة جداً قبل الحفظ.</p>
                     </div>`
                  : this._coverTab === "url"
                    ? `<div class="cap-cover-box">
                         <label class="input-label">رابط الصورة المباشر (HTTPS أو مسار محلي):</label>
                         <input type="url" id="cap-ed-cover-url" class="text-input" dir="ltr" placeholder="https://..." value="${escapeHtml(d.coverPhoto && !d.coverPhoto.startsWith("data:") ? d.coverPhoto : "")}" />
                         <button type="button" id="cap-ed-cover-apply-url" class="btn btn-secondary btn-xs" style="margin-top:8px;">✓ تطبيق ومعاينة الرابط</button>
                       </div>`
                    : `<div class="cap-cover-gallery">
                         ${BUILTIN_COVER_GALLERY.map(
                           (item) => `
                           <button type="button" class="cap-gal-item${d.coverPhoto === item.url ? " active" : ""}" data-cap-gal-url="${escapeHtml(item.url)}" title="${escapeHtml(item.label)}">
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
                  <h3 class="cap-panel-title" style="margin:0;">📝 مراجعة وتعديل الأسئلة (${qs.length} ${escapeHtml(gm.unitLabel)})</h3>
                  <div style="margin-top:4px;">
                    ${
                      val.ok
                        ? `<span class="admin-pill-badge is-live">✅ جميع الأسئلة الـ ${qs.length} سليمة وجاهزة للنشر</span>`
                        : `<span class="admin-pill-badge is-pending-red">⚠️ توجد ${val.issues.length} ملاحظات تحتاج تصحيحاً</span>`
                    }
                  </div>
                </div>
                <button type="button" id="cap-btn-add-q" class="btn btn-gold-outline btn-sm">➕ إضافة ${escapeHtml(gm.unitLabel)} جديد</button>
              </div>

              ${
                !val.ok
                  ? `<div class="cpb-ai-val-box is-error" style="margin-bottom:10px;">
                       <ul class="cpb-ai-err-list">${val.issues.slice(0, 8).map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>
                     </div>`
                  : ""
              }

              <div class="cap-questions-list">${questionsHtml}</div>
            </div>

            <div class="cap-sticky-actions">
              <div class="cap-action-group">
                <button type="button" id="cap-btn-save-edits" class="btn btn-secondary btn-md">💾 حفظ التعديلات</button>
                ${
                  !isPub
                    ? `<button type="button" id="cap-btn-approve-pub" class="btn btn-primary btn-md">✅ اعتماد ونشر للجميع</button>`
                    : `<button type="button" id="cap-btn-toggle-pub" class="btn btn-amber btn-md">${d.isActive ? "⏸️ إخفاء مؤقت" : "▶️ إعادة تفعيل"}</button>
                       <button type="button" id="cap-btn-delete-pub" class="btn btn-danger-outline btn-md">🗑️ حذف نهائي</button>`
                }
              </div>
              ${
                !isPub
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

    _bindListEvents(pendingList, publishedList, rejectedList) {
      const p = window.AlMaidanPlatform;
      this._el.querySelectorAll("[data-cap-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._tab = btn.dataset.capTab || "pending";
          this._feedback = "";
          this._render();
        });
      });

      this._el.querySelector("#cap-search-input")?.addEventListener("input", (e) => {
        this._search = e.target.value;
        this._render();
        const inp = this._el.querySelector("#cap-search-input");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      });

      this._el.querySelector("#cap-game-filter")?.addEventListener("change", (e) => {
        this._gameFilter = e.target.value;
        this._render();
      });

      this._el.querySelectorAll("[data-cap-open-editor]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.capOpenEditor;
          const kind = btn.dataset.capKind;
          const pool = kind === "published" ? publishedList : [...pendingList, ...rejectedList];
          const found = pool.find((x) => x.id === id);
          if (found) this._openEditor(kind, found);
        });
      });

      this._el.querySelectorAll("[data-cap-toggle-active]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.capToggleActive;
          const mode = btn.dataset.capMode;
          const next = btn.dataset.capNext === "1";
          btn.disabled = true;
          try {
            await p.togglePublicCommunityCategoryActive(mode, id, next);
            showToast(next ? "▶️ تم تفعيل الفئة للجميع!" : "⏸️ تم إخفاء الفئة مؤقتاً.", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر تحديث حالة الفئة.";
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-del-pub]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.confirm("هل أنت متأكد من الحذف النهائي لهذه الفئة المنشورة من السيرفر؟")) return;
          btn.disabled = true;
          try {
            await p.deletePublicCommunityCategory(btn.dataset.capMode, btn.dataset.capDelPub);
            showToast("🗑️ تم حذف الفئة المنشورة نهائياً.", "info");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر حذف الفئة.";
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
            this._feedback = (err && err.message) || "تعذّر استعادة الطلب.";
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-del-sub]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.confirm("هل تريد حذف هذا الطلب نهائياً من السجل؟")) return;
          btn.disabled = true;
          try {
            await p.deleteSubmissionPermanently(btn.dataset.capDelSub);
            showToast("🗑️ تم حذف الطلب نهائياً.", "info");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = (err && err.message) || "تعذّر حذف الطلب.";
            this._render();
          }
        });
      });
    }

    _bindEditorEvents() {
      const p = window.AlMaidanPlatform;
      const d = this._editing.data;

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

      // إضافة وحذف الأسئلة والإجابات
      this._el.querySelector("#cap-btn-add-q")?.addEventListener("click", () => {
        this._syncEditorFromDom();
        if (!Array.isArray(d.questions)) d.questions = [];
        const uid = `adm_q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        if (d.gameMode === "bara_salfa") {
          d.questions.push({ id: uid, word: "" });
        } else if (d.gameMode === "feud") {
          d.questions.push({
            id: uid,
            question: "سألنا 100 شخص: ",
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
          d.questions.push({ id: uid, points: 200, visualType: "normal", question: "", answer: "", hint: "" });
        }
        this._render();
      });

      this._el.querySelectorAll("[data-cap-del-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const idx = Number(btn.dataset.capDelQ);
          if (idx >= 0 && Array.isArray(d.questions)) {
            d.questions.splice(idx, 1);
            this._render();
          }
        });
      });

      this._el.querySelectorAll("[data-cap-feud-add-ans]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._syncEditorFromDom();
          const qi = Number(btn.dataset.capFeudAddAns);
          if (d.questions[qi] && Array.isArray(d.questions[qi].answers) && d.questions[qi].answers.length < 8) {
            d.questions[qi].answers.push({ text: "", points: 5, aliases: [] });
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
            this._render();
          }
        });
      });

      // أزرار الحفظ والنشر والإخفاء والحذف والرفض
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
          if (this._editing.kind === "published") {
            await p.updatePublicCommunityCategory(this._editing.origGameMode, d.id, d);
            this._editing.origGameMode = d.gameMode;
            this._feedbackKind = "success";
            this._feedback = `💾 تم حفظ جميع التعديلات على الفئة المنشورة «${d.categoryName}» بنجاح!`;
          } else {
            await p.savePendingSubmissionDraft(d.id, d);
            this._feedbackKind = "success";
            this._feedback = `💾 تم حفظ التعديلات على مسوّدة الطلب «${d.categoryName}» بنجاح!`;
          }
          showToast("💾 تم حفظ التعديلات في Firebase!", "success");
          await this.refreshData();
        } catch (err) {
          btn.disabled = false;
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر حفظ التعديلات.";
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
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const res = await p.approvePendingSubmission(d.id, d);
          this._editing = null;
          this._tab = "published";
          this._feedbackKind = "success";
          this._feedback = `✅ تم اعتماد ونشر «${res.publicRecord.categoryName}» للجميع داخل قسم «${getGroupMeta(res.publicRecord.groupId).label}»!`;
          showToast("✅ تم نشر الفئة للجميع بنجاح!", "success");
          await this.refreshData();
        } catch (err) {
          btn.disabled = false;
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
          await p.togglePublicCommunityCategoryActive(this._editing.origGameMode, d.id, next);
          d.isActive = next;
          this._feedbackKind = "success";
          this._feedback = next ? "▶️ تمت إعادة تفعيل الفئة للجميع." : "⏸️ تم إخفاء الفئة مؤقتاً دون حذفها.";
          showToast(this._feedback, "success");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر تغيير الحالة.";
          this._render();
        }
      });

      this._el.querySelector("#cap-btn-delete-pub")?.addEventListener("click", async (e) => {
        if (!window.confirm(`هل أنت متأكد من الحذف النهائي لفئة «${d.categoryName}» من السيرفر؟`)) return;
        e.currentTarget.disabled = true;
        try {
          await p.deletePublicCommunityCategory(this._editing.origGameMode, d.id);
          this._editing = null;
          this._feedbackKind = "info";
          this._feedback = "🗑️ تم حذف الفئة المنشورة نهائياً.";
          showToast("🗑️ تم حذف الفئة نهائياً.", "info");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر حذف الفئة.";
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
          this._tab = "rejected";
          this._feedbackKind = "info";
          this._feedback = "❌ تم رفض الطلب وإشعار اللاعب.";
          showToast("تم رفض الطلب.", "info");
          await this.refreshData();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = (err && err.message) || "تعذّر رفض الطلب.";
          this._render();
        }
      });
    }
  }

  window.AlMaidanCommunityAdminPage = new CommunityAdminPage();
})();
