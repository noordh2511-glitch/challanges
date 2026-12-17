/**
 * نافذة التبليغ الموحّدة عن أخطاء الأسئلة (TaaleelahQuestionReporter)
 * - نافذة منبثقة خفيفة (Modal على الشاشات الكبيرة / Bottom Sheet على الجوال بوضعية RTL)
 * - لا تُعيد تحميل اللعبة ولا تفقد حالة الجولة الحالية
 * - توقف العداد مؤقتاً أثناء كتابة البلاغ وتستأنفه عند الإغلاق (عند تمرير onPauseTimer / onResumeTimer)
 * - لا تُسرّب الإجابة الصحيحة أبداً (Zero-Leak)
 */
(function () {
  "use strict";

  const MODAL_ID = "taaleelah-qreport-modal";
  let _overlayEl = null;
  let _context = null;
  let _selectedReason = "wrong_answer";
  let _busy = false;
  let _timerPausedByModal = false;

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showMiniToast(msg, kind = "info") {
    try {
      if (typeof window.showToast === "function") {
        window.showToast(msg, kind);
        return;
      }
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, kind);
        return;
      }
    } catch (_e) {}

    let toast = document.getElementById("taaleelah-qrep-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "taaleelah-qrep-toast";
      toast.className = "qrep-floating-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.setAttribute("data-kind", kind);
    toast.classList.add("is-visible");
    clearTimeout(toast._tid);
    toast._tid = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 3200);
  }

  function ensureModalElement() {
    if (_overlayEl && document.body.contains(_overlayEl)) return _overlayEl;
    const existing = document.getElementById(MODAL_ID);
    if (existing) {
      _overlayEl = existing;
      return _overlayEl;
    }
    const el = document.createElement("div");
    el.id = MODAL_ID;
    el.className = "qrep-modal-overlay";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "qrep-modal-title");
    el.setAttribute("aria-hidden", "true");
    el.hidden = true;
    document.body.appendChild(el);
    _overlayEl = el;
    return _overlayEl;
  }

  function onKeyDown(e) {
    if (e.key === "Escape" && _overlayEl && !_overlayEl.hidden) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }

  function renderModal() {
    const el = ensureModalElement();
    const svc = window.TaaleelahQuestionReports;
    const reasons = svc ? svc.REPORT_REASONS : [];
    const ctx = _context || {};
    const qText = String(ctx.questionText || (ctx.questionSnapshot && ctx.questionSnapshot.question) || "").trim();
    const qPreview = qText.length > 125 ? `${qText.slice(0, 125)}…` : qText;
    const catLabel = String(ctx.categoryName || ctx.gameName || "السؤال الحالي").trim();
    const alreadySame = svc && svc.hasSubmittedInSession(ctx.questionId, _selectedReason);

    el.innerHTML = `
      <div class="qrep-modal-sheet" dir="rtl">
        <div class="qrep-sheet-handle" aria-hidden="true"></div>
        <header class="qrep-modal-head">
          <div class="qrep-head-title-wrap">
            <span class="qrep-head-ico" aria-hidden="true">🚩</span>
            <div>
              <h3 id="qrep-modal-title" class="qrep-modal-title">تبليغ عن خطأ بالسؤال</h3>
              <p class="qrep-modal-sub">${escapeHtml(catLabel)}${ctx.points ? ` • ${Number(ctx.points)} نقطة` : ""}</p>
            </div>
          </div>
          <button type="button" id="qrep-btn-close" class="qrep-close-btn" aria-label="إغلاق نافذة التبليغ">✕</button>
        </header>

        ${
          qPreview
            ? `<div class="qrep-question-preview" aria-label="نص السؤال المبلّغ عنه">${escapeHtml(qPreview)}</div>`
            : ""
        }

        <div class="qrep-section-label">اختر سبب الخطأ:</div>
        <div class="qrep-reasons-grid" role="radiogroup" aria-label="سبب الخطأ">
          ${reasons
            .map(
              (r) => `
                <button
                  type="button"
                  class="qrep-reason-chip${_selectedReason === r.id ? " is-active" : ""}"
                  data-qrep-reason="${escapeHtml(r.id)}"
                  role="radio"
                  aria-checked="${_selectedReason === r.id ? "true" : "false"}"
                >
                  <span aria-hidden="true">${escapeHtml(r.icon)}</span>
                  <span>${escapeHtml(r.label)}</span>
                </button>
              `
            )
            .join("")}
        </div>

        <label for="qrep-note-input" class="qrep-section-label">ملاحظة مختصرة (اختياري):</label>
        <textarea
          id="qrep-note-input"
          class="qrep-note-input"
          rows="2"
          maxlength="300"
          placeholder="مثال: الإجابة الصحيحة هي ... أو الرابط لا يعمل..."
        ></textarea>

        <div id="qrep-feedback" class="qrep-feedback"${alreadySame ? "" : " hidden"} aria-live="polite">
          ${alreadySame ? "ℹ️ تم إرسال نفس البلاغ لهذا السؤال مسبقاً في هذه الجلسة." : ""}
        </div>

        <footer class="qrep-modal-actions">
          <button type="button" id="qrep-btn-cancel" class="btn btn-secondary btn-sm">إلغاء</button>
          <button type="button" id="qrep-btn-submit" class="btn btn-amber btn-sm"${_busy || alreadySame ? " disabled" : ""}>
            ${_busy ? "⏳ جاري الإرسال..." : "🚩 إرسال البلاغ"}
          </button>
        </footer>
      </div>
    `;

    el.onclick = (e) => {
      if (e.target === el) close();
    };

    const closeBtn = el.querySelector("#qrep-btn-close");
    const cancelBtn = el.querySelector("#qrep-btn-cancel");
    const submitBtn = el.querySelector("#qrep-btn-submit");
    const noteInput = el.querySelector("#qrep-note-input");
    const feedbackEl = el.querySelector("#qrep-feedback");

    if (closeBtn) closeBtn.addEventListener("click", close);
    if (cancelBtn) cancelBtn.addEventListener("click", close);

    el.querySelectorAll("[data-qrep-reason]").forEach((btn) => {
      btn.addEventListener("click", () => {
        _selectedReason = btn.getAttribute("data-qrep-reason") || "other";
        el.querySelectorAll("[data-qrep-reason]").forEach((b) => {
          const active = b.getAttribute("data-qrep-reason") === _selectedReason;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-checked", active ? "true" : "false");
        });
        const dup = svc && svc.hasSubmittedInSession(ctx.questionId, _selectedReason);
        if (feedbackEl) {
          feedbackEl.hidden = !dup;
          feedbackEl.className = "qrep-feedback";
          feedbackEl.textContent = dup ? "ℹ️ تم إرسال نفس البلاغ لهذا السؤال مسبقاً في هذه الجلسة." : "";
        }
        if (submitBtn) submitBtn.disabled = _busy || Boolean(dup);
      });
    });

    if (submitBtn) {
      submitBtn.addEventListener("click", async () => {
        if (_busy || !svc || !_context) return;
        _busy = true;
        submitBtn.disabled = true;
        submitBtn.textContent = "⏳ جاري الإرسال...";
        const note = noteInput ? noteInput.value.trim() : "";

        try {
          const res = await svc.submitReport({
            gameId: _context.gameId || "seen-jeem",
            gameName: _context.gameName || "",
            categoryId: _context.categoryId || "",
            categoryName: _context.categoryName || "",
            questionId: _context.questionId,
            points: _context.points,
            reason: _selectedReason,
            note,
            sourceMode: _context.sourceMode || "normal",
            questionSnapshot: _context.questionSnapshot || {}
          });

          if (res && res.ok) {
            if (typeof _context.onSubmitted === "function") {
              try {
                _context.onSubmitted(res.report);
              } catch (_e) {}
            }
            close();
            showMiniToast("✅ تم إرسال البلاغ بنجاح — شكراً لمساعدتك في تحسين تعليلة!", "success");
          } else {
            if (feedbackEl) {
              feedbackEl.hidden = false;
              feedbackEl.className = "qrep-feedback is-error";
              feedbackEl.textContent = (res && res.error) || "تعذّر إرسال البلاغ حالياً.";
            }
            submitBtn.disabled = false;
            submitBtn.textContent = "🚩 إرسال البلاغ";
          }
        } catch (err) {
          if (feedbackEl) {
            feedbackEl.hidden = false;
            feedbackEl.className = "qrep-feedback is-error";
            feedbackEl.textContent = (err && err.message) || "حدث خطأ أثناء إرسال البلاغ.";
          }
          submitBtn.disabled = false;
          submitBtn.textContent = "🚩 إرسال البلاغ";
        } finally {
          _busy = false;
        }
      });
    }
  }

  function open(context = {}) {
    if (!context || !context.questionId) {
      showMiniToast("لا يوجد سؤال نشط حالياً للتبليغ عنه.", "warning");
      return false;
    }
    _context = context;
    _selectedReason = context.defaultReason || "wrong_answer";
    _busy = false;

    // إيقاف العداد المحلي مؤقتاً أثناء كتابة البلاغ دون فقدان حالة الجولة
    _timerPausedByModal = false;
    if (typeof context.onPauseTimer === "function") {
      try {
        _timerPausedByModal = Boolean(context.onPauseTimer());
      } catch (_e) {}
    }

    const el = ensureModalElement();
    renderModal();
    el.hidden = false;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    document.addEventListener("keydown", onKeyDown, true);
    return true;
  }

  function close() {
    if (!_overlayEl) return;
    _overlayEl.classList.remove("open");
    _overlayEl.setAttribute("aria-hidden", "true");
    _overlayEl.hidden = true;
    document.removeEventListener("keydown", onKeyDown, true);

    const ctx = _context;
    const shouldResume = _timerPausedByModal;
    _timerPausedByModal = false;
    _context = null;

    if (shouldResume && ctx && typeof ctx.onResumeTimer === "function") {
      try {
        ctx.onResumeTimer();
      } catch (_e) {}
    }
  }

  function renderReportButtonHtml(attrs = "") {
    return `<button type="button" class="qrep-trigger-btn" ${attrs} title="تبليغ عن خطأ بالسؤال" aria-label="تبليغ عن خطأ بالسؤال"><span aria-hidden="true">🚩</span><span>تبليغ عن خطأ</span></button>`;
  }

  window.TaaleelahQuestionReporter = {
    open,
    close,
    renderReportButtonHtml
  };
})();
