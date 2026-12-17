/**
 * لوحة إدارة «🚩 بلاغات الأسئلة» داخل لوحة التحكم الموحّدة (Unified Admin Workspace)
 * - بطاقات KPIs: إجمالي البلاغات، قيد المراجعة، تم التعديل، مرفوضة، عدد الأسئلة الفريدة
 * - فلاتر: اللعبة، الفئة، نوع الخطأ، الحالة، بحث نصي
 * - تجميع البلاغات المتكررة على نفس السؤال + إجراءات سريعة (تفاصيل، تعديل فوري، مُعالج، رفض، حذف)
 * - تنزيل الأسئلة المُبلّغ عنها JSON (taaleelah-reported-questions-YYYY-MM-DD.json)
 * - رفع ملف الأسئلة المعدّلة JSON مع معاينة ومقارنة (Preview & Diff) قبل الاعتماد + تحديث تلقائي لحالة البلاغات إلى fixed
 *   + خيار تنزيل نسخة الفئة المحدّثة JSON للمستودع
 */
(function () {
  "use strict";

  const SLOT_ID = "admin-ws-question-reports-slot";

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateTimeAr(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return "—";
    try {
      return new Intl.DateTimeFormat("ar-JO", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(n));
    } catch (_e) {
      return new Date(n).toLocaleString();
    }
  }

  function formatDiffValue(val) {
    if (val === undefined || val === null || val === "") return "(فارغ)";
    if (Array.isArray(val)) {
      return val
        .map((a, i) =>
          a && typeof a === "object" ? `${i + 1}. ${a.text || ""} (${Number(a.points) || 0})` : String(a)
        )
        .join(" | ");
    }
    if (typeof val === "object") {
      try {
        return JSON.stringify(val);
      } catch (_e) {
        return String(val);
      }
    }
    return String(val);
  }

  class QuestionReportsAdminTab {
    constructor() {
      this._reports = [];
      this._loading = false;
      this._busy = false;
      this._feedback = "";
      this._feedbackKind = "info";

      // فلاتر
      this._filterGame = "all";
      this._filterCategory = "all";
      this._filterReason = "all";
      this._filterStatus = "all"; // all | pending | fixed | rejected
      this._searchQuery = "";

      // حالة التفاعل
      this._selectedGroupKeys = new Set();
      this._expandedGroupKey = "";
      this._editingGroupKey = "";

      // حالة الاستيراد والمعاينة
      this._importFileName = "";
      this._importPreview = null;
      this._importProgressText = "";
      this._lastApplyResult = null;
    }

    _getSlot() {
      return document.getElementById(SLOT_ID);
    }

    _setFeedback(kind, text) {
      this._feedbackKind = kind || "info";
      this._feedback = text || "";
    }

    _syncBadges() {
      const pendingCount = this._reports.filter((r) => r.status === "pending").length;
      const tabBadge = document.getElementById("admin-tab-reports-badge");
      if (tabBadge) {
        tabBadge.textContent = String(pendingCount);
        tabBadge.hidden = pendingCount === 0;
      }
      const kpiEl = document.getElementById("admin-kpi-reports");
      const kpiCard = document.getElementById("admin-kpi-reports-card");
      if (kpiEl) kpiEl.textContent = String(pendingCount);
      if (kpiCard) kpiCard.classList.toggle("is-alert", pendingCount > 0);

      // تحديث شارة التبويب في AlMaidanAdminDashboard المستقلة إن وُجدت
      const standaloneBadge = document.getElementById("admin-dash-qrep-badge");
      if (standaloneBadge) {
        standaloneBadge.textContent = String(pendingCount);
        standaloneBadge.hidden = pendingCount === 0;
      }
    }

    async refreshBadge() {
      const svc = window.TaaleelahQuestionReports;
      if (!svc) return;
      try {
        this._reports = await svc.loadAllReports();
        this._syncBadges();
      } catch (_e) {}
    }

    async refresh() {
      const svc = window.TaaleelahQuestionReports;
      if (!svc) return;
      this._loading = true;
      this.render();
      try {
        this._reports = await svc.loadAllReports();
        this._syncBadges();
      } catch (err) {
        this._setFeedback("error", (err && err.message) || "تعذّر تحميل بلاغات الأسئلة.");
      } finally {
        this._loading = false;
        this.render();
      }
    }

    _getFilteredGroups() {
      const svc = window.TaaleelahQuestionReports;
      if (!svc) return [];
      const allGroups = svc.groupReportsByQuestion(this._reports);
      const qNorm = svc.normalizeArabicSearch(this._searchQuery);

      return allGroups.filter((g) => {
        if (this._filterGame !== "all" && g.gameId !== this._filterGame) return false;
        if (this._filterCategory !== "all" && g.categoryId !== this._filterCategory) return false;
        if (this._filterStatus !== "all" && g.status !== this._filterStatus) return false;
        if (this._filterReason !== "all" && !g.reasonsList.includes(this._filterReason)) return false;

        if (qNorm) {
          const snap = g.questionSnapshot || {};
          const hay = svc.normalizeArabicSearch(
            [
              g.questionId,
              g.categoryId,
              g.categoryName,
              g.gameName,
              snap.question || "",
              snap.answer || "",
              (g.notes || []).map((n) => n.text).join(" ")
            ].join(" ")
          );
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      });
    }

    renderInto(containerEl) {
      if (!containerEl) return;
      const svc = window.TaaleelahQuestionReports;
      if (!svc) {
        containerEl.innerHTML = `<div class="platform-empty-box">خدمة بلاغات الأسئلة غير محمّلة.</div>`;
        return;
      }

      const allReports = this._reports;
      const totalReports = allReports.length;
      const pendingCount = allReports.filter((r) => r.status === "pending").length;
      const fixedCount = allReports.filter((r) => r.status === "fixed").length;
      const rejectedCount = allReports.filter((r) => r.status === "rejected").length;
      const allGroups = svc.groupReportsByQuestion(allReports);
      const uniqueQuestionsCount = allGroups.length;
      const filteredGroups = this._getFilteredGroups();

      // تنظيف التحديد من العناصر غير الموجودة
      const validKeys = new Set(allGroups.map((g) => g.groupKey));
      Array.from(this._selectedGroupKeys).forEach((k) => {
        if (!validKeys.has(k)) this._selectedGroupKeys.delete(k);
      });

      // قوائم الفلاتر الديناميكية
      const gameOptionsMap = new Map();
      const catOptionsMap = new Map();
      allGroups.forEach((g) => {
        if (g.gameId && !gameOptionsMap.has(g.gameId)) {
          gameOptionsMap.set(g.gameId, g.gameName || g.gameId);
        }
        if (g.categoryId && !catOptionsMap.has(g.categoryId)) {
          catOptionsMap.set(g.categoryId, g.categoryName || g.categoryId);
        }
      });

      const selectedInFiltered = filteredGroups.filter((g) => this._selectedGroupKeys.has(g.groupKey));
      const pendingGroups = allGroups.filter((g) => g.status === "pending");
      const allFilteredChecked = filteredGroups.length > 0 && selectedInFiltered.length === filteredGroups.length;

      containerEl.innerHTML = `
        <section id="admin-qrep-workspace" class="bank-section qrep-admin-section" dir="rtl" aria-label="إدارة بلاغات الأسئلة">
          <div class="bank-section-header qrep-admin-head">
            <div>
              <h3 class="bank-section-title">🚩 بلاغات الأسئلة</h3>
              <span class="bank-section-hint">مراجعة بلاغات اللاعبين، تنزيل دفعة JSON للتعديل، وإعادة الرفع مع المعاينة والمقارنة الفورية</span>
            </div>
            <button type="button" class="btn btn-secondary btn-xs" data-qrep-admin-act="refresh"${this._loading ? " disabled" : ""}>
              ${this._loading ? "⏳ جاري التحديث..." : "🔄 تحديث البلاغات"}
            </button>
          </div>

          ${
            this._feedback
              ? `<div class="bank-feedback-box is-${escapeHtml(this._feedbackKind)}" aria-live="polite" style="margin-bottom:12px;">${escapeHtml(this._feedback)}</div>`
              : ""
          }

          <!-- بطاقات KPIs -->
          <div class="qrep-kpi-grid" aria-label="ملخص بلاغات الأسئلة">
            <div class="qrep-kpi-card">
              <span>إجمالي البلاغات</span>
              <strong>${totalReports}</strong>
            </div>
            <div class="qrep-kpi-card is-pending">
              <span>قيد المراجعة</span>
              <strong>${pendingCount}</strong>
            </div>
            <div class="qrep-kpi-card is-fixed">
              <span>تم التعديل</span>
              <strong>${fixedCount}</strong>
            </div>
            <div class="qrep-kpi-card is-rejected">
              <span>مرفوضة</span>
              <strong>${rejectedCount}</strong>
            </div>
            <div class="qrep-kpi-card is-unique">
              <span>أسئلة فريدة</span>
              <strong>${uniqueQuestionsCount}</strong>
            </div>
          </div>

          <!-- شريط التنزيل وإعادة الرفع (Export / Import) -->
          <div class="qrep-io-grid">
            <div class="qrep-io-box">
              <div class="qrep-io-title">⬇️ تنزيل للتعديل (JSON)</div>
              <p class="qrep-io-desc">يُصدّر ملفاً نظيفاً بصيغة <code>question_reports_fix_batch</code> جاهزاً للتعديل مع <code>_reportMeta</code> للقراءة فقط.</p>
              <div class="qrep-io-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-xs"
                  data-qrep-admin-act="export-json"
                  ${filteredGroups.length === 0 ? "disabled" : ""}
                >
                  ⬇️ تنزيل الأسئلة المُبلّغ عنها JSON (${selectedInFiltered.length > 0 ? `${selectedInFiltered.length} محدد` : `${filteredGroups.length}`})
                </button>
                <button
                  type="button"
                  class="btn btn-amber btn-xs"
                  data-qrep-admin-act="export-pending-json"
                  ${pendingGroups.length === 0 ? "disabled" : ""}
                >
                  ⏳ تنزيل المعلّقة فقط (${pendingGroups.length})
                </button>
              </div>
            </div>

            <div class="qrep-io-box qrep-upload-zone" id="qrep-upload-dropzone">
              <div class="qrep-io-title">📤 رفع ملف الأسئلة المعدّلة JSON</div>
              <p class="qrep-io-desc">اختر أو اسحب ملف JSON المعدّل لعرض <strong>معاينة ومقارنة (قبل / بعد)</strong> قبل التطبيق الفوري.</p>
              <div class="qrep-io-actions">
                <label class="btn btn-steal-win btn-xs qrep-file-label">
                  📂 اختيار ملف JSON معدل
                  <input type="file" id="qrep-import-file-input" accept=".json,application/json" hidden />
                </label>
                ${
                  this._importFileName
                    ? `<span class="qrep-file-name-pill">📄 ${escapeHtml(this._importFileName)}</span>`
                    : ""
                }
              </div>
            </div>
          </div>

          <!-- شاشة المعاينة والمقارنة (Preview & Diff) -->
          ${this._renderImportPreviewHtml()}

          <!-- نتيجة آخر تطبيق ناجح + تنزيل ملفات الفئات الثابتة (اختياري) -->
          ${this._renderLastApplyResultHtml()}

          <!-- شريط البحث والفلاتر -->
          <div class="qrep-filters-bar">
            <input
              type="search"
              id="qrep-filter-search"
              class="text-input qrep-search-input"
              placeholder="🔍 بحث في نص السؤال، الإجابة، المعرّف، الفئة، أو الملاحظات..."
              value="${escapeHtml(this._searchQuery)}"
              autocomplete="off"
            />
            <select id="qrep-filter-game" class="text-input qrep-select" aria-label="تصفية حسب اللعبة">
              <option value="all"${this._filterGame === "all" ? " selected" : ""}>كل الألعاب</option>
              ${Array.from(gameOptionsMap.entries())
                .map(
                  ([gid, gname]) =>
                    `<option value="${escapeHtml(gid)}"${this._filterGame === gid ? " selected" : ""}>${escapeHtml(gname)}</option>`
                )
                .join("")}
            </select>
            <select id="qrep-filter-cat" class="text-input qrep-select" aria-label="تصفية حسب الفئة">
              <option value="all"${this._filterCategory === "all" ? " selected" : ""}>كل الفئات</option>
              ${Array.from(catOptionsMap.entries())
                .map(
                  ([cid, cname]) =>
                    `<option value="${escapeHtml(cid)}"${this._filterCategory === cid ? " selected" : ""}>${escapeHtml(cname)}</option>`
                )
                .join("")}
            </select>
            <select id="qrep-filter-reason" class="text-input qrep-select" aria-label="تصفية حسب نوع الخطأ">
              <option value="all"${this._filterReason === "all" ? " selected" : ""}>كل أنواع الأخطاء</option>
              ${svc.REPORT_REASONS.map(
                (r) =>
                  `<option value="${escapeHtml(r.id)}"${this._filterReason === r.id ? " selected" : ""}>${escapeHtml(r.icon)} ${escapeHtml(r.label)}</option>`
              ).join("")}
            </select>
            <select id="qrep-filter-status" class="text-input qrep-select" aria-label="تصفية حسب الحالة">
              <option value="all"${this._filterStatus === "all" ? " selected" : ""}>كل الحالات</option>
              <option value="pending"${this._filterStatus === "pending" ? " selected" : ""}>⏳ قيد المراجعة</option>
              <option value="fixed"${this._filterStatus === "fixed" ? " selected" : ""}>✅ تم التعديل</option>
              <option value="rejected"${this._filterStatus === "rejected" ? " selected" : ""}>✖️ مرفوضة</option>
            </select>
          </div>

          <!-- شريط تحديد الكل -->
          ${
            filteredGroups.length > 0
              ? `
                <div class="qrep-list-toolbar">
                  <label class="qrep-select-all-label">
                    <input type="checkbox" id="qrep-select-all-cb"${allFilteredChecked ? " checked" : ""} />
                    <span>تحديد الكل (${filteredGroups.length} سؤال فريد)</span>
                  </label>
                  ${
                    selectedInFiltered.length > 0
                      ? `<span class="qrep-selected-pill">محدد: ${selectedInFiltered.length}</span>`
                      : ""
                  }
                </div>
              `
              : ""
          }

          <!-- قائمة البلاغات المجمّعة -->
          <div class="qrep-groups-list">
            ${
              this._loading && totalReports === 0
                ? `<div class="platform-empty-box">⏳ جاري تحميل بلاغات الأسئلة...</div>`
                : filteredGroups.length === 0
                  ? `<div class="platform-empty-box">لا توجد بلاغات مطابقة لمعايير التصفية الحالية.</div>`
                  : filteredGroups.map((g) => this._renderGroupCardHtml(g)).join("")
            }
          </div>
        </section>
      `;

      this._bindEvents(containerEl, filteredGroups, pendingGroups);
    }

    _renderImportPreviewHtml() {
      const p = this._importPreview;
      if (!p) return "";
      if (!p.ok) {
        return `
          <div class="qrep-preview-box is-error">
            <div class="qrep-preview-head">
              <strong>⚠️ فشل قراءة ملف JSON</strong>
              <button type="button" class="btn btn-ghost btn-xxs" data-qrep-admin-act="clear-import">✕ إغلاق</button>
            </div>
            <p>${escapeHtml(p.error || "الملف غير صالح.")}</p>
          </div>
        `;
      }

      return `
        <div class="qrep-preview-box" aria-live="polite">
          <div class="qrep-preview-head">
            <div>
              <strong>🔍 معاينة ومقارنة قبل التطبيق (Preview & Diff)</strong>
              <span class="qrep-preview-sub">الملف: ${escapeHtml(this._importFileName || "batch.json")}</span>
            </div>
            <button type="button" class="btn btn-ghost btn-xxs" data-qrep-admin-act="clear-import">✕ إلغاء المعاينة</button>
          </div>

          <div class="qrep-preview-stats">
            <span class="qrep-stat-chip">إجمالي في الملف: <strong>${p.totalInFile}</strong></span>
            <span class="qrep-stat-chip is-ok">مطابقة: <strong>${p.matchedCount}</strong></span>
            <span class="qrep-stat-chip is-changed">تغيّرت فعلياً: <strong>${p.changed.length}</strong></span>
            <span class="qrep-stat-chip">بدون تغيير: <strong>${p.unchanged.length}</strong></span>
            <span class="qrep-stat-chip${p.invalid.length > 0 ? " is-bad" : ""}">غير صالحة / غير مطابقة: <strong>${p.invalid.length}</strong></span>
          </div>

          ${
            p.invalid.length > 0
              ? `
                <div class="qrep-invalid-list">
                  <strong>⚠️ عناصر مستبعدة (${p.invalid.length}):</strong>
                  <ul>
                    ${p.invalid
                      .slice(0, 12)
                      .map(
                        (inv) =>
                          `<li><code>${escapeHtml(inv.questionId || `#${inv.index + 1}`)}</code> — ${escapeHtml(inv.reason)}</li>`
                      )
                      .join("")}
                  </ul>
                </div>
              `
              : ""
          }

          ${
            p.changed.length === 0
              ? `<div class="platform-empty-box" style="margin:10px 0;">لا توجد أي تعديلات فعلية بين الملف المرفوع والأسئلة الحالية.</div>`
              : `
                <div class="qrep-diff-list">
                  ${p.changed
                    .map(
                      (item) => `
                        <div class="qrep-diff-card">
                          <div class="qrep-diff-card-head">
                            <strong>${escapeHtml(item.categoryName || item.categoryId)}</strong>
                            <code>${escapeHtml(item.questionId)}</code>
                            <span class="qrep-mini-badge">${item.changes.length} تعديل</span>
                          </div>
                          <div class="qrep-diff-rows">
                            ${item.changes
                              .map(
                                (ch) => `
                                  <div class="qrep-diff-row">
                                    <span class="qrep-diff-field">${escapeHtml(ch.label)}</span>
                                    <div class="qrep-diff-before"><small>قبل:</small> ${escapeHtml(formatDiffValue(ch.before))}</div>
                                    <div class="qrep-diff-after"><small>بعد:</small> ${escapeHtml(formatDiffValue(ch.after))}</div>
                                  </div>
                                `
                              )
                              .join("")}
                          </div>
                        </div>
                      `
                    )
                    .join("")}
                </div>
              `
          }

          ${
            this._importProgressText
              ? `<div class="qrep-progress-note">${escapeHtml(this._importProgressText)}</div>`
              : ""
          }

          <div class="qrep-preview-actions">
            <button
              type="button"
              class="btn btn-steal-win btn-sm"
              data-qrep-admin-act="apply-import"
              ${this._busy || p.changed.length === 0 ? "disabled" : ""}
            >
              ${this._busy ? "⏳ جاري الاعتماد والرفع..." : `✅ اعتماد ورفع التعديلات (${p.changed.length})`}
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-qrep-admin-act="clear-import"${this._busy ? " disabled" : ""}>
              إلغاء
            </button>
          </div>
        </div>
      `;
    }

    _renderLastApplyResultHtml() {
      const res = this._lastApplyResult;
      if (!res) return "";
      const staticCats = (res.touchedCategories || []).filter((c) => c && c.categoryId);
      return `
        <div class="qrep-apply-result-box">
          <div class="qrep-preview-head">
            <strong>✅ تم اعتماد ورفع ${res.appliedCount} سؤال بنجاح وتحديث ${res.fixedReportsCount} بلاغ إلى «تم التعديل»</strong>
            <button type="button" class="btn btn-ghost btn-xxs" data-qrep-admin-act="dismiss-apply-result">✕</button>
          </div>
          ${
            staticCats.length > 0
              ? `
                <div class="qrep-static-export-row">
                  <span>📦 خيار اختياري للمستودع — تنزيل نسخة الفئات المحدّثة JSON:</span>
                  <div class="qrep-static-export-btns">
                    ${staticCats
                      .map(
                        (c) => `
                          <button
                            type="button"
                            class="btn btn-secondary btn-xxs"
                            data-qrep-download-cat="${escapeHtml(c.categoryId)}"
                            data-qrep-download-game="${escapeHtml(c.gameId || "seen-jeem")}"
                          >
                            ⬇️ ${escapeHtml(c.categoryName || c.categoryId)}.json
                          </button>
                        `
                      )
                      .join("")}
                  </div>
                </div>
              `
              : ""
          }
        </div>
      `;
    }

    _renderGroupCardHtml(g) {
      const svc = window.TaaleelahQuestionReports;
      const live = svc.findLiveQuestion(g.gameId, g.categoryId, g.questionId);
      const qObj = (live && live.question) || g.questionSnapshot || {};
      const isChecked = this._selectedGroupKeys.has(g.groupKey);
      const isExpanded = this._expandedGroupKey === g.groupKey;
      const isEditing = this._editingGroupKey === g.groupKey;
      const isFeud = g.gameId === "audience-challenge" || Array.isArray(qObj.answers);

      const statusBadge =
        g.status === "fixed"
          ? `<span class="qrep-status-pill is-fixed">✅ تم التعديل</span>`
          : g.status === "rejected"
            ? `<span class="qrep-status-pill is-rejected">✖️ مرفوض</span>`
            : `<span class="qrep-status-pill is-pending">⏳ قيد المراجعة</span>`;

      const reasonsChipsHtml = Object.keys(g.reasonCounts || {})
        .map((rid) => {
          const meta = svc.getReasonMeta(rid);
          const cnt = g.reasonCounts[rid];
          return `<span class="qrep-reason-tag">${escapeHtml(meta.icon)} ${escapeHtml(meta.label)}${cnt > 1 ? ` ×${cnt}` : ""}</span>`;
        })
        .join("");

      const notesHtml =
        g.notes && g.notes.length > 0
          ? `<div class="qrep-notes-box">
              ${g.notes
                .slice(0, 4)
                .map((n) => `<div class="qrep-note-line">💬 ${escapeHtml(n.text)}</div>`)
                .join("")}
            </div>`
          : "";

      let editFormHtml = "";
      if (isEditing) {
        if (isFeud) {
          const ansText = JSON.stringify(qObj.answers || [], null, 2);
          editFormHtml = `
            <form class="qrep-inline-edit-form" data-qrep-edit-form="${escapeHtml(g.groupKey)}">
              <div class="qrep-edit-grid">
                <label class="qrep-edit-field is-full">
                  <span>نص سؤال تحدي الجمهور:</span>
                  <input type="text" name="question" class="text-input" value="${escapeHtml(qObj.question || "")}" required />
                </label>
                <label class="qrep-edit-field is-full">
                  <span>قائمة الإجابات (JSON: text, points, aliases):</span>
                  <textarea name="answersJson" class="text-input" rows="5" dir="ltr">${escapeHtml(ansText)}</textarea>
                </label>
              </div>
              <div class="qrep-edit-actions">
                <button type="submit" class="btn btn-steal-win btn-xs"${this._busy ? " disabled" : ""}>💾 حفظ التعديل وتحديث الحالة إلى مُعالج</button>
                <button type="button" class="btn btn-secondary btn-xs" data-qrep-cancel-edit="1">إلغاء</button>
              </div>
            </form>
          `;
        } else {
          editFormHtml = `
            <form class="qrep-inline-edit-form" data-qrep-edit-form="${escapeHtml(g.groupKey)}">
              <div class="qrep-edit-grid">
                <label class="qrep-edit-field is-full">
                  <span>نص السؤال:</span>
                  <textarea name="question" class="text-input" rows="2" required>${escapeHtml(qObj.question || "")}</textarea>
                </label>
                <label class="qrep-edit-field">
                  <span>الإجابة الصحيحة:</span>
                  <input type="text" name="answer" class="text-input" value="${escapeHtml(qObj.answer || "")}" required />
                </label>
                <label class="qrep-edit-field">
                  <span>النقاط:</span>
                  <input type="number" name="points" class="text-input" value="${Number(qObj.points || g.points || 200)}" min="50" max="1000" step="50" />
                </label>
                <label class="qrep-edit-field">
                  <span>التلميح (اختياري):</span>
                  <input type="text" name="hint" class="text-input" value="${escapeHtml(qObj.hint || "")}" />
                </label>
                <label class="qrep-edit-field">
                  <span>الشرح / التوضيح (اختياري):</span>
                  <input type="text" name="explanation" class="text-input" value="${escapeHtml(qObj.explanation || "")}" />
                </label>
                <label class="qrep-edit-field">
                  <span>رابط الصورة (اختياري):</span>
                  <input type="text" name="questionImage" class="text-input" dir="ltr" value="${escapeHtml(qObj.questionImage || qObj.image || qObj.imageUrl || "")}" />
                </label>
                <label class="qrep-edit-field">
                  <span>رابط الفيديو (اختياري):</span>
                  <input type="text" name="videoUrl" class="text-input" dir="ltr" value="${escapeHtml(qObj.videoUrl || (qObj.videoId ? `https://www.youtube.com/watch?v=${qObj.videoId}` : ""))}" />
                </label>
              </div>
              <div class="qrep-edit-actions">
                <button type="submit" class="btn btn-steal-win btn-xs"${this._busy ? " disabled" : ""}>💾 حفظ التعديل الفوري وتحديث الحالة</button>
                <button type="button" class="btn btn-secondary btn-xs" data-qrep-cancel-edit="1">إلغاء</button>
              </div>
            </form>
          `;
        }
      }

      let detailsHtml = "";
      if (isExpanded) {
        const imgUrl =
          window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.resolveImageUrl === "function"
            ? window.AlMaidanSmartImage.resolveImageUrl(qObj.questionImage || qObj.image || qObj.imageUrl || "")
            : qObj.questionImage || "";
        detailsHtml = `
          <div class="qrep-details-drawer">
            <div class="qrep-details-meta">
              <span><strong>المعرّف:</strong> <code>${escapeHtml(g.questionId)}</code></span>
              <span><strong>الفئة:</strong> <code>${escapeHtml(g.categoryId)}</code> (${escapeHtml(g.categoryName)})</span>
              <span><strong>الوضع:</strong> ${g.sourceModesList.includes("tv") ? "📺 تعليلة TV" : "🎮 اللعب العادي"}</span>
            </div>
            ${qObj.hint ? `<div class="qrep-detail-line"><strong>💡 التلميح:</strong> ${escapeHtml(qObj.hint)}</div>` : ""}
            ${qObj.explanation ? `<div class="qrep-detail-line"><strong>📘 الشرح:</strong> ${escapeHtml(qObj.explanation)}</div>` : ""}
            ${imgUrl ? `<div class="qrep-detail-line"><strong>🖼️ الصورة:</strong> <a href="${escapeHtml(imgUrl)}" target="_blank" rel="noopener noreferrer" dir="ltr">${escapeHtml(imgUrl)}</a></div>` : ""}
            ${qObj.videoUrl || qObj.videoId ? `<div class="qrep-detail-line"><strong>🎬 الفيديو:</strong> <code dir="ltr">${escapeHtml(qObj.videoUrl || qObj.videoId)}</code></div>` : ""}
            ${
              isFeud && Array.isArray(qObj.answers)
                ? `<div class="qrep-detail-line"><strong>🎤 إجابات الجمهور:</strong> ${escapeHtml(formatDiffValue(qObj.answers))}</div>`
                : ""
            }
            <div class="qrep-subreports-list">
              <strong>سجل البلاغات الفردية (${g.reports.length}):</strong>
              ${g.reports
                .map((r) => {
                  const rm = svc.getReasonMeta(r.reason);
                  return `<div class="qrep-subreport-row">
                    <span>${escapeHtml(rm.icon)} ${escapeHtml(rm.label)}</span>
                    <span>${r.sourceMode === "tv" ? "📺 TV" : "🎮 عادي"}</span>
                    <span>${escapeHtml(formatDateTimeAr(r.createdAt))}</span>
                    ${r.note ? `<span class="qrep-subreport-note">«${escapeHtml(r.note)}»</span>` : ""}
                  </div>`;
                })
                .join("")}
            </div>
          </div>
        `;
      }

      return `
        <article class="qrep-group-card is-status-${escapeHtml(g.status)}">
          <div class="qrep-group-top">
            <label class="qrep-group-check-wrap">
              <input type="checkbox" class="qrep-group-cb" data-qrep-select="${escapeHtml(g.groupKey)}"${isChecked ? " checked" : ""} />
              <span class="qrep-count-pill">${g.reportCount} ${g.reportCount === 1 ? "بلاغ" : "بلاغات"}</span>
            </label>
            ${statusBadge}
            <span class="qrep-mini-badge">${escapeHtml(g.gameName)}</span>
            <span class="qrep-mini-badge is-cat">${escapeHtml(g.categoryName || g.categoryId)}</span>
            <span class="qrep-mini-badge">${Number(g.points) || 200} نقطة</span>
            ${g.sourceModesList.includes("tv") ? `<span class="qrep-mini-badge is-tv">📺 TV</span>` : ""}
            <span class="qrep-time-label">${escapeHtml(formatDateTimeAr(g.latestAt))}</span>
          </div>

          <div class="qrep-group-body">
            <div class="qrep-q-text"><strong>السؤال:</strong> ${escapeHtml(qObj.question || "—")}</div>
            ${
              !isFeud && qObj.answer
                ? `<div class="qrep-a-text"><strong>الإجابة الحالية:</strong> ${escapeHtml(qObj.answer)}</div>`
                : ""
            }
            <div class="qrep-reasons-row">${reasonsChipsHtml}</div>
            ${notesHtml}
          </div>

          <div class="qrep-group-actions">
            <button type="button" class="btn btn-ghost btn-xxs" data-qrep-act="details" data-qrep-key="${escapeHtml(g.groupKey)}">
              ${isExpanded ? "🔼 إخفاء التفاصيل" : "👁️ عرض التفاصيل"}
            </button>
            <button type="button" class="btn btn-primary btn-xxs" data-qrep-act="edit" data-qrep-key="${escapeHtml(g.groupKey)}">
              ✏️ تعديل فوري
            </button>
            ${
              g.status !== "fixed"
                ? `<button type="button" class="btn btn-steal-win btn-xxs" data-qrep-act="mark-fixed" data-qrep-key="${escapeHtml(g.groupKey)}"${this._busy ? " disabled" : ""}>
                     ✅ تعليم كمُعالج
                   </button>`
                : ""
            }
            ${
              g.status !== "rejected"
                ? `<button type="button" class="btn btn-secondary btn-xxs" data-qrep-act="reject" data-qrep-key="${escapeHtml(g.groupKey)}"${this._busy ? " disabled" : ""}>
                     ✖️ رفض / تجاهل
                   </button>`
                : ""
            }
            <button type="button" class="btn btn-danger-outline btn-xxs" data-qrep-act="delete" data-qrep-key="${escapeHtml(g.groupKey)}"${this._busy ? " disabled" : ""}>
              🗑️ حذف
            </button>
          </div>

          ${editFormHtml}
          ${detailsHtml}
        </article>
      `;
    }

    _handleImportFile(file) {
      if (!file) return;
      const svc = window.TaaleelahQuestionReports;
      if (!svc) return;
      this._importFileName = file.name || "edited-questions.json";
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          this._importPreview = svc.previewFixBatchImport(parsed, this._reports);
          this._lastApplyResult = null;
          this._setFeedback("info", "");
        } catch (_err) {
          this._importPreview = {
            ok: false,
            error: "الملف ليس JSON صالحاً — يرجى التأكد من صيغة الفواصل وعلامات التنصيص."
          };
        }
        this.render();
      };
      reader.onerror = () => {
        this._importPreview = { ok: false, error: "تعذّر قراءة الملف من جهازك." };
        this.render();
      };
      reader.readAsText(file, "utf-8");
    }

    _bindEvents(containerEl, filteredGroups, pendingGroups) {
      const svc = window.TaaleelahQuestionReports;
      const byKey = new Map(filteredGroups.map((g) => [g.groupKey, g]));

      const searchInp = containerEl.querySelector("#qrep-filter-search");
      if (searchInp) {
        searchInp.addEventListener("input", () => {
          this._searchQuery = searchInp.value;
          const pos = searchInp.selectionStart;
          this.render();
          const re = this._getSlot()?.querySelector("#qrep-filter-search");
          if (re) {
            re.focus();
            try {
              re.setSelectionRange(pos, pos);
            } catch (_e) {}
          }
        });
      }

      const gameSel = containerEl.querySelector("#qrep-filter-game");
      if (gameSel) {
        gameSel.addEventListener("change", () => {
          this._filterGame = gameSel.value;
          this.render();
        });
      }
      const catSel = containerEl.querySelector("#qrep-filter-cat");
      if (catSel) {
        catSel.addEventListener("change", () => {
          this._filterCategory = catSel.value;
          this.render();
        });
      }
      const reasonSel = containerEl.querySelector("#qrep-filter-reason");
      if (reasonSel) {
        reasonSel.addEventListener("change", () => {
          this._filterReason = reasonSel.value;
          this.render();
        });
      }
      const statusSel = containerEl.querySelector("#qrep-filter-status");
      if (statusSel) {
        statusSel.addEventListener("change", () => {
          this._filterStatus = statusSel.value;
          this.render();
        });
      }

      const selAllCb = containerEl.querySelector("#qrep-select-all-cb");
      if (selAllCb) {
        selAllCb.addEventListener("change", () => {
          if (selAllCb.checked) {
            filteredGroups.forEach((g) => this._selectedGroupKeys.add(g.groupKey));
          } else {
            filteredGroups.forEach((g) => this._selectedGroupKeys.delete(g.groupKey));
          }
          this.render();
        });
      }

      containerEl.querySelectorAll("[data-qrep-select]").forEach((cb) => {
        cb.addEventListener("change", () => {
          const k = cb.getAttribute("data-qrep-select");
          if (cb.checked) this._selectedGroupKeys.add(k);
          else this._selectedGroupKeys.delete(k);
          this.render();
        });
      });

      const fileInp = containerEl.querySelector("#qrep-import-file-input");
      if (fileInp) {
        fileInp.addEventListener("change", () => {
          const file = fileInp.files && fileInp.files[0];
          if (file) this._handleImportFile(file);
        });
      }

      const dropzone = containerEl.querySelector("#qrep-upload-dropzone");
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
          const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (file) this._handleImportFile(file);
        });
      }

      containerEl.querySelectorAll("[data-qrep-admin-act]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const act = btn.getAttribute("data-qrep-admin-act");
          if (act === "refresh") {
            await this.refresh();
          } else if (act === "export-json") {
            const chosen = filteredGroups.filter((g) => this._selectedGroupKeys.has(g.groupKey));
            const target = chosen.length > 0 ? chosen : filteredGroups;
            const res = svc.downloadFixBatchJson(target);
            this._setFeedback("success", `✅ تم تنزيل ${res.batch.count} سؤال في الملف: ${res.filename}`);
            this.render();
          } else if (act === "export-pending-json") {
            const res = svc.downloadFixBatchJson(pendingGroups);
            this._setFeedback("success", `✅ تم تنزيل ${res.batch.count} سؤال معلّق في الملف: ${res.filename}`);
            this.render();
          } else if (act === "clear-import") {
            this._importFileName = "";
            this._importPreview = null;
            this._importProgressText = "";
            this.render();
          } else if (act === "dismiss-apply-result") {
            this._lastApplyResult = null;
            this.render();
          } else if (act === "apply-import" && this._importPreview && !this._busy) {
            this._busy = true;
            this._importProgressText = "⏳ جاري رفع التعديلات إلى قاعدة البيانات...";
            this.render();
            try {
              const res = await svc.applyFixBatch(this._importPreview, {
                onProgress: (cur, tot) => {
                  this._importProgressText = `⏳ جاري اعتماد التعديل ${cur} من ${tot}...`;
                  const el = this._getSlot()?.querySelector(".qrep-progress-note");
                  if (el) el.textContent = this._importProgressText;
                }
              });
              this._lastApplyResult = res;
              this._importPreview = null;
              this._importFileName = "";
              this._importProgressText = "";
              if (res.errors && res.errors.length > 0) {
                this._setFeedback(
                  "warning",
                  `⚠️ تم اعتماد ${res.appliedCount} تعديل وفشل ${res.errors.length} عنصر (${res.errors[0].message}).`
                );
              } else {
                this._setFeedback(
                  "success",
                  `✅ تم اعتماد ورفع ${res.appliedCount} تعديل وتحديث ${res.fixedReportsCount} بلاغ إلى «تم التعديل»!`
                );
              }
              await this.refresh();
            } catch (err) {
              this._setFeedback("error", (err && err.message) || "تعذّر اعتماد التعديلات.");
              this._importProgressText = "";
              this.render();
            } finally {
              this._busy = false;
            }
          }
        });
      });

      containerEl.querySelectorAll("[data-qrep-download-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cid = btn.getAttribute("data-qrep-download-cat");
          const gid = btn.getAttribute("data-qrep-download-game") || "seen-jeem";
          const fname = svc.downloadUpdatedCategoryJson(cid, gid);
          if (fname) {
            this._setFeedback("success", `📦 تم تنزيل نسخة الفئة المحدّثة: ${fname}`);
          } else {
            this._setFeedback("warning", "تعذّر العثور على الفئة للتصدير.");
          }
          this.render();
        });
      });

      containerEl.querySelectorAll("[data-qrep-act]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const act = btn.getAttribute("data-qrep-act");
          const key = btn.getAttribute("data-qrep-key");
          const group = byKey.get(key);
          if (!group) return;

          if (act === "details") {
            this._expandedGroupKey = this._expandedGroupKey === key ? "" : key;
            this.render();
          } else if (act === "edit") {
            this._editingGroupKey = this._editingGroupKey === key ? "" : key;
            this.render();
          } else if (act === "mark-fixed") {
            this._busy = true;
            this.render();
            try {
              await svc.updateReportsStatus(group.reports, "fixed");
              this._setFeedback("success", `✅ تم تعليم ${group.reportCount} بلاغ كمُعالج.`);
              await this.refresh();
            } finally {
              this._busy = false;
            }
          } else if (act === "reject") {
            this._busy = true;
            this.render();
            try {
              await svc.updateReportsStatus(group.reports, "rejected");
              this._setFeedback("info", `✖️ تم رفض/تجاهل ${group.reportCount} بلاغ.`);
              await this.refresh();
            } finally {
              this._busy = false;
            }
          } else if (act === "delete") {
            if (!window.confirm(`هل تريد حذف جميع البلاغات المرتبطة بهذا السؤال (${group.reportCount}) نهائياً؟`)) {
              return;
            }
            this._busy = true;
            this.render();
            try {
              await svc.deleteReports(group.reports);
              this._selectedGroupKeys.delete(key);
              this._setFeedback("success", `🗑️ تم حذف ${group.reportCount} بلاغ.`);
              await this.refresh();
            } finally {
              this._busy = false;
            }
          }
        });
      });

      containerEl.querySelectorAll("[data-qrep-cancel-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._editingGroupKey = "";
          this.render();
        });
      });

      containerEl.querySelectorAll("[data-qrep-edit-form]").forEach((form) => {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (this._busy) return;
          const key = form.getAttribute("data-qrep-edit-form");
          const group = byKey.get(key);
          if (!group) return;
          const live = svc.findLiveQuestion(group.gameId, group.categoryId, group.questionId);
          const baseQ = (live && live.question) || group.questionSnapshot || {};
          const fd = new FormData(form);
          const isFeud = group.gameId === "audience-challenge" || Array.isArray(baseQ.answers);

          let nextQ = {
            ...baseQ,
            id: group.questionId,
            categoryId: (live && live.categoryId) || group.categoryId,
            question: String(fd.get("question") || "").trim()
          };

          if (isFeud) {
            try {
              const parsedAns = JSON.parse(String(fd.get("answersJson") || "[]"));
              if (!Array.isArray(parsedAns) || parsedAns.length < 2) {
                this._setFeedback("error", "يجب توفير إجابتين على الأقل بصيغة JSON صالحة.");
                this.render();
                return;
              }
              nextQ.answers = parsedAns;
            } catch (_err) {
              this._setFeedback("error", "صيغة JSON لإجابات الجمهور غير صالحة.");
              this.render();
              return;
            }
          } else {
            nextQ.answer = String(fd.get("answer") || "").trim();
            nextQ.points = Number(fd.get("points")) || Number(baseQ.points) || 200;
            nextQ.hint = String(fd.get("hint") || "").trim();
            nextQ.explanation = String(fd.get("explanation") || "").trim();
            nextQ.questionImage = String(fd.get("questionImage") || "").trim();
            nextQ.videoUrl = String(fd.get("videoUrl") || "").trim();
            if (nextQ.videoUrl && window.AlMaidanVideoScenePlayer) {
              const vid = window.AlMaidanVideoScenePlayer.extractYouTubeId(nextQ.videoUrl);
              if (vid) {
                nextQ.videoId = vid;
                nextQ.videoType = "youtube";
                nextQ.visualType = "video";
              } else {
                nextQ.videoType = "mp4";
                nextQ.visualType = "video";
              }
            }
          }

          this._busy = true;
          this.render();
          try {
            await svc.applySingleQuestionEdit({
              gameId: group.gameId,
              categoryId: nextQ.categoryId,
              questionObj: nextQ,
              linkedReports: group.reports
            });
            this._editingGroupKey = "";
            this._setFeedback("success", "✅ تم حفظ التعديل الفوري على السؤال وتحديث حالة البلاغ إلى «تم التعديل»!");
            await this.refresh();
          } catch (err) {
            this._setFeedback("error", (err && err.message) || "تعذّر حفظ التعديل الفوري.");
            this.render();
          } finally {
            this._busy = false;
          }
        });
      });
    }

    render() {
      const slot = this._getSlot();
      if (slot) {
        this.renderInto(slot);
      }
      const standaloneSlot = document.getElementById("admin-dash-qrep-slot");
      if (standaloneSlot) {
        this.renderInto(standaloneSlot);
      }
    }
  }

  window.TaaleelahQuestionReportsAdmin = new QuestionReportsAdminTab();
})();
