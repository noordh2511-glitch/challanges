/**
 * نوافذ المنصة التجارية والتفاعلية لمنصة «تعليلة» (meedanplay.app):
 * 1) AlMaidanPaymentModal: بوابة الدفع عبر كليك (CliQ) مع قراءة الأسعار وبيانات التحويل من appConfig/monetization
 * 2) AlMaidanBugReportModal: التبليغ عن مشكلة مع إرفاق صورة (≤ 5MB) -> FormSubmit + bugReports/
 * 3) AlMaidanSuggestModal: اقتراح فئة جديدة -> categorySuggestions/
 * 4) AlMaidanNotificationsUI: جرس إشعارات اللاعبين اللحظي (userNotifications/{uid}) + رصيد الألعاب
 * 5) AlMaidanAdminDashboard: لوحة تحكم الأدمن الشاملة بأربع تبويبات (متاحة لبريد الأدمن فقط داخل البروفايل)
 */
(function () {
  "use strict";

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg, kind = "info") {
    if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
      window.SeenJeemHostBridge.showToast(msg, kind);
    }
  }

  function friendlyErr(err, fallback) {
    if (window.AlMaidanFriendlyError) {
      return window.AlMaidanFriendlyError(err, fallback);
    }
    return fallback;
  }

  function formatDateTimeAr(ts) {
    if (!ts) return "";
    try {
      return new Date(Number(ts)).toLocaleString("ar-JO", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (_err) {
      return "";
    }
  }

  function ensureModalRoot(id, extraClass = "") {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("div");
      el.id = id;
      el.className = `modal-overlay platform-modal-overlay ${extraClass}`.trim();
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-hidden", "true");
      document.body.appendChild(el);
    }
    return el;
  }

  /* =========================================================
     1) نافذة الدفع عبر كليك (CliQ PaymentModal)
     ========================================================= */
  class PaymentModalController {
    constructor() {
      this._el = null;
      this._selectedPkg = "single";
      this._submitting = false;
      this._submittedSuccess = false;
      this._errorMsg = "";
      this._onClosed = null;
    }

    open({ onClosed = null } = {}) {
      this._onClosed = typeof onClosed === "function" ? onClosed : null;
      this._selectedPkg = "single";
      this._submitting = false;
      this._submittedSuccess = false;
      this._errorMsg = "";
      this._el = ensureModalRoot("al-maidan-payment-modal", "cliq-payment-overlay");
      this._render();
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    }

    close() {
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
      const cb = this._onClosed;
      this._onClosed = null;
      if (cb) cb();
    }

    _getPackages() {
      const cfg = window.AlMaidanPlatform ? window.AlMaidanPlatform.getMonetization() : {};
      const singlePrice = Number(cfg.singleGamePrice) > 0 ? Number(cfg.singleGamePrice) : 0.5;
      const pack5Price = Number(cfg.pack5Price) > 0 ? Number(cfg.pack5Price) : 2.0;
      const pack5Count = Number(cfg.pack5Count) > 0 ? Math.floor(Number(cfg.pack5Count)) : 5;
      return {
        single: { key: "single", label: "لعبة واحدة بدون إعلانات", gamesCount: 1, amount: singlePrice, badge: "سريع" },
        pack5: { key: "pack5", label: `باقة ${pack5Count} ألعاب بدون إعلانات`, gamesCount: pack5Count, amount: pack5Price, badge: "الأكثر توفيراً" }
      };
    }

    _render() {
      if (!this._el) return;
      const cfg = window.AlMaidanPlatform ? window.AlMaidanPlatform.getMonetization() : {};
      const pkgs = this._getPackages();
      const activePkg = pkgs[this._selectedPkg] || pkgs.single;
      const cliqAlias = String(cfg.cliqAlias || "MEEDANPLAY");
      const cliqBank = String(cfg.cliqBank || "البنك العربي");
      const cliqHolder = String(cfg.cliqHolderName || "منصة تعليلة");
      const currentCredits = window.AlMaidanPlatform ? window.AlMaidanPlatform.getUnlockedGames() : 0;

      this._el.innerHTML = `
        <div class="modal-card platform-modal-card cliq-modal-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>💎</span> تفعيل اللعب بدون إعلانات (كليك CliQ)</h2>
              <p class="bank-sources-summary">رصيدك الحالي: <strong>${currentCredits}</strong> لعبة بدون إعلانات</p>
            </div>
            <button type="button" id="btn-close-payment-modal" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
          </div>

          <div class="bank-modal-scroll-body platform-modal-body">
            ${
              this._submittedSuccess
                ? `
                  <div class="platform-success-box">
                    <div class="platform-success-ico">✅</div>
                    <h3>تم استلام طلبك بنجاح!</h3>
                    <p>تم استلام طلبك بنجاح، سيتم تفعيل رصيدك خلال دقائق بعد التحقق من التحويل.</p>
                    <p class="platform-muted-note">سيصلك إشعار فوري داخل التطبيق فور التفعيل.</p>
                    <button type="button" id="btn-payment-done-close" class="btn btn-primary btn-lg">العودة إلى الألعاب</button>
                  </div>
                `
                : `
                  <div class="cliq-step-title">1. اختر الباقة المناسبة:</div>
                  <div class="cliq-packages-grid">
                    ${Object.values(pkgs)
                      .map(
                        (pkg) => `
                      <button type="button" class="cliq-pkg-card${this._selectedPkg === pkg.key ? " is-selected" : ""}" data-cliq-pkg="${pkg.key}">
                        <span class="cliq-pkg-badge">${escapeHtml(pkg.badge)}</span>
                        <strong class="cliq-pkg-name">${escapeHtml(pkg.label)}</strong>
                        <span class="cliq-pkg-price">${pkg.amount.toFixed(2)} د.أ</span>
                      </button>
                    `
                      )
                      .join("")}
                  </div>

                  <div class="cliq-step-title">2. حوّل المبلغ (${activePkg.amount.toFixed(2)} د.أ) عبر كليك (CliQ):</div>
                  <div class="cliq-info-box">
                    <div class="cliq-info-row">
                      <span class="cliq-info-label">الاسم المستعار (Alias):</span>
                      <div class="cliq-alias-group">
                        <strong class="cliq-alias-val" dir="ltr">${escapeHtml(cliqAlias)}</strong>
                        <button type="button" id="btn-copy-cliq-alias" class="btn btn-secondary btn-xxs">📋 نسخ</button>
                      </div>
                    </div>
                    <div class="cliq-info-row">
                      <span class="cliq-info-label">اسم البنك:</span>
                      <strong>${escapeHtml(cliqBank)}</strong>
                    </div>
                    <div class="cliq-info-row">
                      <span class="cliq-info-label">اسم صاحب الحساب:</span>
                      <strong>${escapeHtml(cliqHolder)}</strong>
                    </div>
                  </div>

                  <div class="cliq-step-title">3. تأكيد التحويل:</div>
                  <form id="cliq-confirm-form" class="platform-form">
                    <div class="platform-field">
                      <label for="cliq-sender-name" class="input-label">اسم المحوّل (إلزامي) *</label>
                      <input type="text" id="cliq-sender-name" class="text-input" maxlength="80" required placeholder="اكتب اسمك كما يظهر في التحويل البنكي..." autocomplete="name" />
                    </div>
                    <div class="platform-field">
                      <label for="cliq-ref-note" class="input-label">رقم المرجع أو ملاحظة (اختياري)</label>
                      <input type="text" id="cliq-ref-note" class="text-input" maxlength="160" placeholder="رقم العملية أو أي ملاحظة إضافية..." autocomplete="off" />
                    </div>
                    ${this._errorMsg ? `<div class="bank-feedback-box is-error">⚠️ ${escapeHtml(this._errorMsg)}</div>` : ""}
                    <button type="submit" id="btn-submit-cliq" class="btn btn-primary btn-lg" ${this._submitting ? "disabled" : ""}>
                      ${this._submitting ? "⏳ جاري إرسال الطلب..." : `✅ تأكيد التحويل (${activePkg.amount.toFixed(2)} د.أ)`}
                    </button>
                  </form>
                `
            }
          </div>
        </div>
      `;

      const closeBtn = this._el.querySelector("#btn-close-payment-modal");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());

      const doneBtn = this._el.querySelector("#btn-payment-done-close");
      if (doneBtn) doneBtn.addEventListener("click", () => this.close());

      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };

      this._el.querySelectorAll("[data-cliq-pkg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._selectedPkg = btn.dataset.cliqPkg || "single";
          this._render();
        });
      });

      const copyBtn = this._el.querySelector("#btn-copy-cliq-alias");
      if (copyBtn) {
        copyBtn.addEventListener("click", () => {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(cliqAlias).then(() => {
              showToast(`📋 تم نسخ الاسم المستعار: ${cliqAlias}`, "success");
            });
          } else {
            showToast(`الاسم المستعار: ${cliqAlias}`, "info");
          }
        });
      }

      const form = this._el.querySelector("#cliq-confirm-form");
      if (form) {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (this._submitting) return;
          const senderName = (this._el.querySelector("#cliq-sender-name")?.value || "").trim();
          const referenceNote = (this._el.querySelector("#cliq-ref-note")?.value || "").trim();
          if (senderName.length < 2) {
            this._errorMsg = "يرجى كتابة اسم المحوّل بشكل صحيح.";
            this._render();
            return;
          }
          this._submitting = true;
          this._errorMsg = "";
          this._render();
          try {
            await window.AlMaidanPlatform.submitPaymentRequest({
              packageKey: activePkg.key,
              gamesCount: activePkg.gamesCount,
              amount: activePkg.amount,
              senderName,
              referenceNote
            });
            this._submitting = false;
            this._submittedSuccess = true;
            showToast("✅ تم استلام طلب الدفع عبر كليك بنجاح!", "success");
            this._render();
          } catch (err) {
            this._submitting = false;
            this._errorMsg = friendlyErr(err, "تعذّر إرسال الطلب حالياً، يرجى المحاولة مرة أخرى.");
            this._render();
          }
        });
      }
    }
  }

  /* =========================================================
     2) نافذة التبليغ عن مشكلة مع صورة (BugReportModal)
     ========================================================= */
  class BugReportModalController {
    constructor() {
      this._el = null;
      this._selectedFile = null;
      this._submitting = false;
      this._submitted = false;
      this._errorMsg = "";
    }

    open() {
      this._selectedFile = null;
      this._submitting = false;
      this._submitted = false;
      this._errorMsg = "";
      this._el = ensureModalRoot("al-maidan-bug-modal");
      this._render();
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    }

    close() {
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    _render() {
      if (!this._el) return;
      const games = [
        "التحدي الثقافي",
        "تحدي الجمهور",
        "برا السالفة",
        "المافيا",
        "تحدي الكل (سباق الأسئلة)",
        "جولة البرق",
        "من غير كلام",
        "تحدي الصوت",
        "نظام البطولة",
        "عام / الصفحة الرئيسية"
      ];

      this._el.innerHTML = `
        <div class="modal-card platform-modal-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>🐞</span> التبليغ عن مشكلة</h2>
              <p class="bank-sources-summary">ساعدنا في تحسين «تعليلة» بإرسال تفاصيل المشكلة مع لقطة شاشة اختيارية</p>
            </div>
            <button type="button" id="btn-close-bug-modal" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
          </div>

          <div class="bank-modal-scroll-body platform-modal-body">
            ${
              this._submitted
                ? `
                  <div class="platform-success-box">
                    <div class="platform-success-ico">✅</div>
                    <h3>شكراً لك! تم استلام البلاغ بنجاح</h3>
                    <p>سيقوم فريق «تعليلة» بمراجعة المشكلة ومعالجتها في أقرب وقت ممكن.</p>
                    <button type="button" id="btn-bug-done-close" class="btn btn-primary btn-lg">إغلاق</button>
                  </div>
                `
                : `
                  <form id="bug-report-form" class="platform-form">
                    <div class="platform-field">
                      <label for="bug-game-select" class="input-label">اللعبة / القسم:</label>
                      <select id="bug-game-select" class="text-input">
                        ${games.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("")}
                      </select>
                    </div>
                    <div class="platform-field">
                      <label for="bug-desc-input" class="input-label">وصف المشكلة (إلزامي) *</label>
                      <textarea id="bug-desc-input" class="text-input" rows="4" maxlength="1500" required placeholder="اشرح لنا ما حدث بالتفصيل..."></textarea>
                    </div>
                    <div class="platform-field">
                      <label for="bug-email-input" class="input-label">بريدك الإلكتروني (اختياري للرد عليك)</label>
                      <input type="email" id="bug-email-input" class="text-input" dir="ltr" maxlength="120" placeholder="name@example.com" />
                    </div>
                    <div class="platform-field">
                      <label for="bug-screenshot-input" class="input-label">إرفاق صورة / لقطة شاشة (اختياري — بحد أقصى 5 ميجابايت)</label>
                      <input type="file" id="bug-screenshot-input" class="text-input" accept="image/*" />
                      <div id="bug-file-info" class="platform-muted-note"></div>
                    </div>
                    ${this._errorMsg ? `<div class="bank-feedback-box is-error">⚠️ ${escapeHtml(this._errorMsg)}</div>` : ""}
                    <button type="submit" id="btn-submit-bug" class="btn btn-primary btn-lg" ${this._submitting ? "disabled" : ""}>
                      ${this._submitting ? "⏳ جاري إرسال البلاغ..." : "📤 إرسال البلاغ"}
                    </button>
                  </form>
                `
            }
          </div>
        </div>
      `;

      const closeBtn = this._el.querySelector("#btn-close-bug-modal");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      const doneBtn = this._el.querySelector("#btn-bug-done-close");
      if (doneBtn) doneBtn.addEventListener("click", () => this.close());
      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };

      const fileInput = this._el.querySelector("#bug-screenshot-input");
      const fileInfo = this._el.querySelector("#bug-file-info");
      if (fileInput) {
        fileInput.addEventListener("change", () => {
          const f = fileInput.files && fileInput.files[0];
          if (!f) {
            this._selectedFile = null;
            if (fileInfo) fileInfo.textContent = "";
            return;
          }
          if (f.size > 5 * 1024 * 1024) {
            this._selectedFile = null;
            fileInput.value = "";
            if (fileInfo) fileInfo.textContent = "⚠️ حجم الصورة أكبر من 5 ميجابايت — يرجى اختيار صورة أصغر.";
            return;
          }
          this._selectedFile = f;
          const kb = Math.round(f.size / 1024);
          if (fileInfo) fileInfo.textContent = `📎 تم اختيار: ${f.name} (${kb} كيلوبايت)`;
        });
      }

      const form = this._el.querySelector("#bug-report-form");
      if (form) {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (this._submitting) return;
          const gameName = this._el.querySelector("#bug-game-select")?.value || "عام";
          const description = (this._el.querySelector("#bug-desc-input")?.value || "").trim();
          const playerEmail = (this._el.querySelector("#bug-email-input")?.value || "").trim();
          if (description.length < 5) {
            this._errorMsg = "يرجى كتابة وصف واضح للمشكلة.";
            this._render();
            return;
          }

          this._submitting = true;
          this._errorMsg = "";
          const submitBtn = this._el.querySelector("#btn-submit-bug");
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "⏳ جاري إرسال البلاغ...";
          }
          try {
            await window.AlMaidanPlatform.submitBugReport({
              gameName,
              description,
              playerEmail,
              screenshotFile: this._selectedFile
            });
            this._submitting = false;
            this._submitted = true;
            showToast("✅ تم إرسال البلاغ بنجاح، شكراً لمساهمتك!", "success");
            this._render();
          } catch (err) {
            this._submitting = false;
            this._errorMsg = friendlyErr(err, "تعذّر إرسال البلاغ حالياً، يرجى المحاولة مرة أخرى.");
            this._render();
          }
        });
      }
    }
  }

  /* =========================================================
     3) نافذة اقتراح فئة جديدة (SuggestCategoryModal)
     ========================================================= */
  class SuggestCategoryModalController {
    constructor() {
      this._el = null;
      this._submitting = false;
      this._submitted = false;
      this._errorMsg = "";
    }

    open() {
      this._submitting = false;
      this._submitted = false;
      this._errorMsg = "";
      this._el = ensureModalRoot("al-maidan-suggest-modal");
      this._render();
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    }

    close() {
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    _render() {
      if (!this._el) return;
      this._el.innerHTML = `
        <div class="modal-card platform-modal-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>💡</span> اقتراح فئة جديدة</h2>
              <p class="bank-sources-summary">اقترح فئة أسئلة تود رؤيتها في «تعليلة» وسنُشعرك فور إضافتها!</p>
            </div>
            <button type="button" id="btn-close-suggest-modal" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
          </div>

          <div class="bank-modal-scroll-body platform-modal-body">
            ${
              this._submitted
                ? `
                  <div class="platform-success-box">
                    <div class="platform-success-ico">🎉</div>
                    <h3>تم إرسال اقتراحك بنجاح!</h3>
                    <p>سيقوم فريقنا بمراجعة الفئة المقترحة، وسيصلك إشعار فوري داخل التطبيق فور إضافتها.</p>
                    <button type="button" id="btn-suggest-done-close" class="btn btn-primary btn-lg">رائع، متابعة</button>
                  </div>
                `
                : `
                  <form id="suggest-category-form" class="platform-form">
                    <div class="platform-field">
                      <label for="suggest-cat-name" class="input-label">اسم الفئة المقترحة (إلزامي) *</label>
                      <input type="text" id="suggest-cat-name" class="text-input" maxlength="60" required placeholder="مثال: أمثال شعبية أردنية، ألعاب بلايستيشن، مسلسلات كرتون..." />
                    </div>
                    <div class="platform-field">
                      <label for="suggest-cat-desc" class="input-label">وصف مختصر أو أمثلة أسئلة (اختياري)</label>
                      <textarea id="suggest-cat-desc" class="text-input" rows="4" maxlength="600" placeholder="اكتب فكرة الفئة أو أمثلة بسيطة للأسئلة التي تحب أن تتضمنها..."></textarea>
                    </div>
                    ${this._errorMsg ? `<div class="bank-feedback-box is-error">⚠️ ${escapeHtml(this._errorMsg)}</div>` : ""}
                    <button type="submit" id="btn-submit-suggest" class="btn btn-primary btn-lg" ${this._submitting ? "disabled" : ""}>
                      ${this._submitting ? "⏳ جاري الإرسال..." : "✨ إرسال الاقتراح"}
                    </button>
                  </form>
                `
            }
          </div>
        </div>
      `;

      const closeBtn = this._el.querySelector("#btn-close-suggest-modal");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      const doneBtn = this._el.querySelector("#btn-suggest-done-close");
      if (doneBtn) doneBtn.addEventListener("click", () => this.close());
      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };

      const form = this._el.querySelector("#suggest-category-form");
      if (form) {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (this._submitting) return;
          const categoryName = (this._el.querySelector("#suggest-cat-name")?.value || "").trim();
          const description = (this._el.querySelector("#suggest-cat-desc")?.value || "").trim();
          if (categoryName.length < 2) {
            this._errorMsg = "يرجى كتابة اسم الفئة المقترحة.";
            this._render();
            return;
          }
          this._submitting = true;
          this._errorMsg = "";
          this._render();
          try {
            await window.AlMaidanPlatform.submitCategorySuggestion({ categoryName, description });
            this._submitting = false;
            this._submitted = true;
            showToast("💡 تم إرسال اقتراحك بنجاح!", "success");
            this._render();
          } catch (err) {
            this._submitting = false;
            this._errorMsg = friendlyErr(err, "تعذّر إرسال الاقتراح حالياً، يرجى المحاولة مرة أخرى.");
            this._render();
          }
        });
      }
    }
  }

  /* =========================================================
     4) واجهة إشعارات اللاعبين (UserNotifications) + رصيد الألعاب
     ========================================================= */
  class NotificationsUIController {
    constructor() {
      this._el = null;
      this._isOpen = false;
    }

    init() {
      const p = window.AlMaidanPlatform;
      if (!p) return;

      const updateHeaderBadges = () => {
        const unread = p.getUnreadNotificationsCount();
        const badge = document.getElementById("notif-unread-badge");
        if (badge) {
          badge.textContent = unread > 9 ? "9+" : String(unread);
          badge.hidden = unread === 0;
        }
        const credits = p.getUnlockedGames();
        const creditsPill = document.getElementById("btn-unlocked-games-pill");
        const creditsCount = document.getElementById("unlocked-games-count");
        if (creditsCount) creditsCount.textContent = String(credits);
        if (creditsPill) {
          let totalSessions = 0;
          try {
            if (window.SeenJeemProfile && typeof window.SeenJeemProfile.computePlayerStats === "function") {
              totalSessions = Number(window.SeenJeemProfile.computePlayerStats().totalSessions) || 0;
            }
          } catch (_e) {}
          // إخفاء شارة الجواهر تلقائياً للزائر الجديد الذي لم يلعب بعد ورصيده 0
          creditsPill.hidden = credits <= 0 && totalSessions === 0;
        }
        if (this._isOpen) this._render();
      };

      p.on("notifications", updateHeaderBadges);
      p.on("credits", updateHeaderBadges);
      updateHeaderBadges();

      const bellBtn = document.getElementById("btn-open-notifications");
      if (bellBtn) bellBtn.addEventListener("click", () => this.open());

      const creditsPill = document.getElementById("btn-unlocked-games-pill");
      if (creditsPill) {
        creditsPill.addEventListener("click", () => {
          if (window.AlMaidanPaymentModal) window.AlMaidanPaymentModal.open();
        });
      }
    }

    open() {
      this._el = ensureModalRoot("al-maidan-notifications-modal");
      this._isOpen = true;
      this._render();
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      if (window.AlMaidanPlatform) {
        window.AlMaidanPlatform.markAllNotificationsRead().catch(() => {});
      }
    }

    close() {
      this._isOpen = false;
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    _render() {
      if (!this._el) return;
      const list = window.AlMaidanPlatform ? window.AlMaidanPlatform.getNotifications() : [];
      this._el.innerHTML = `
        <div class="modal-card platform-modal-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>🔔</span> الإشعارات</h2>
              <p class="bank-sources-summary">تنبيهات تفعيل الرصيد والفئات المقترحة</p>
            </div>
            <button type="button" id="btn-close-notif-modal" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
          </div>
          <div class="bank-modal-scroll-body platform-modal-body">
            ${
              list.length === 0
                ? `<div class="platform-empty-box">لا توجد إشعارات حالياً — ستظهر هنا إشعارات تفعيل رصيد كليك والفئات الجديدة التي تقترحها.</div>`
                : `<div class="notif-list">
                    ${list
                      .map(
                        (n) => `
                      <div class="notif-item${n.read !== true ? " is-unread" : ""}">
                        <span class="notif-item-ico">${n.type === "payment_approved" ? "💎" : "🎉"}</span>
                        <div class="notif-item-body">
                          <div class="notif-item-msg">${escapeHtml(n.message)}</div>
                          <div class="notif-item-date">${escapeHtml(formatDateTimeAr(n.createdAt))}</div>
                        </div>
                      </div>
                    `
                      )
                      .join("")}
                  </div>`
            }
          </div>
        </div>
      `;

      const closeBtn = this._el.querySelector("#btn-close-notif-modal");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };
    }
  }

  /* =========================================================
     5) لوحة تحكم الأدمن الشاملة (4 تبويبات — داخل بروفايل الأدمن فقط)
     ========================================================= */
  class AdminDashboardController {
    constructor() {
      this._el = null;
      this._activeTab = "liveMonitor"; // liveMonitor | flaggedQueue | controls | visualHealth | payments | community | feudSurveys | monetization | siteInfo
      this._loading = false;
      this._data = {
        paymentRequests: [],
        categorySuggestions: [],
        bugReports: [],
        flaggedQuestions: [],
        liveMonitor: null,
        feudSurveys: []
      };
      this._catSearch = "";
      this._catOnlyOverridden = false;
      this._catStatusFilter = "all"; // all | published | archived | draft | coming_soon
      this._catSelectedIds = new Set();
      this._catDisplayLimit = 80;
      this._catBulkBusy = false;
      this._catBulkProgressLabel = "";
      this._reviewingSub = null;
      this._rejectReason = "";
      this._feedback = "";
      this._feedbackKind = "info";
    }

    _getUnifiedSeenJeemCategories(settingsOverride = null) {
      const p = window.AlMaidanPlatform;
      const ad = window.AlMaidanStudioAdapters;
      const settings = settingsOverride || (p && typeof p.getSiteSettings === "function" ? p.getSiteSettings() : {});
      const siteOverrides = (settings && settings.categoryOverrides) || {};
      const resolveSt =
        window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
          ? window.AlMaidanPlatformUtils.resolveCategoryStatus
          : (raw) => {
              const obj = raw && typeof raw === "object" ? raw : {};
              const st = typeof obj.status === "string" ? obj.status.trim().toLowerCase() : "";
              if (obj.archived === true || st === "archived") return { status: "archived", isActive: false, archived: true };
              if (obj.isActive === false || st === "draft") return { status: "draft", isActive: false, archived: false };
              return { status: "published", isActive: true, archived: false };
            };

      let list = [];
      if (ad && typeof ad.loadGameCatalog === "function") {
        try {
          const loaded = ad.loadGameCatalog("seen-jeem");
          if (loaded && Array.isArray(loaded.categories)) {
            list = loaded.categories;
          }
        } catch (_e) {}
      }

      if (list.length === 0 && window.SeenJeemHostBridge) {
        const rawBase =
          typeof window.SeenJeemHostBridge.getRawOfficialCategories === "function"
            ? window.SeenJeemHostBridge.getRawOfficialCategories()
            : typeof window.SeenJeemHostBridge.getAllCategories === "function"
              ? window.SeenJeemHostBridge.getAllCategories()
              : [];
        list = Array.isArray(rawBase) ? rawBase : [];
      }

      const groupMap = ad && ad.PLATFORM_GROUP_MAP ? ad.PLATFORM_GROUP_MAP : null;
      return list
        .filter((c) => c && c.id && c._isVirtualAggregate !== true)
        .map((c) => {
          const cid = String(c.id).trim();
          const cOv = p && typeof p.getAdminCategoryOverride === "function" ? p.getAdminCategoryOverride(cid) : null;
          const st = resolveSt(cOv, c);
          const siteSt = siteOverrides[cid] || "";
          let effectiveStatus = st.status; // published | draft | archived
          if (effectiveStatus !== "archived" && siteSt === "hidden") {
            effectiveStatus = "archived";
          } else if (effectiveStatus === "published" && siteSt === "coming_soon") {
            effectiveStatus = "coming_soon";
          }
          const grpId = String((cOv && cOv.groupId) || c.group || c.groupId || "general-misc").trim();
          const grpObj = groupMap ? groupMap.get(grpId) : null;
          return {
            ...c,
            id: cid,
            name: (cOv && typeof cOv.name === "string" && cOv.name.trim()) ? cOv.name.trim() : (c.name || cid),
            icon: (cOv && typeof cOv.icon === "string" && cOv.icon.trim()) ? cOv.icon.trim() : (c.icon || "🎯"),
            group: grpId,
            groupLabel: grpObj ? `${grpObj.icon} ${grpObj.label}` : grpId,
            isActive: st.isActive,
            archived: st.archived,
            siteStatus: siteSt || "active",
            effectiveStatus,
            isVisibleInGame: effectiveStatus === "published" || effectiveStatus === "coming_soon",
            questionsCount: Array.isArray(c.questions) ? c.questions.length : 0
          };
        })
        .sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id), "ar"));
    }

    _openCategoryEditor(catId) {
      const cid = String(catId || "").trim();
      if (!cid) return;
      const studio = window.AlMaidanAdminQuestionStudio;
      if (studio && typeof studio.openCategoryForEdit === "function") {
        studio.openCategoryForEdit(cid, { gameId: "seen-jeem" });
        return;
      }
      if (studio && typeof studio.open === "function") {
        studio.open({ gameId: "seen-jeem", categoryId: cid });
        return;
      }
      const cap = window.AlMaidanCommunityAdminPage;
      if (cap && typeof cap.open === "function") {
        cap.open({ tab: "official", focusCategoryId: cid });
        return;
      }
      showToast("تعذّر فتح محرّر الفئة حالياً.", "warning");
    }

    _confirmMassArchiveGuard(targetArchiveIds, unifiedCats) {
      const targetSet = new Set(targetArchiveIds);
      const currentlyPublished = unifiedCats.filter((c) => c.effectiveStatus === "published" || c.effectiveStatus === "coming_soon");
      const remainingPublished = currentlyPublished.filter((c) => !targetSet.has(c.id));
      const wouldArchiveAll = currentlyPublished.length > 0 && remainingPublished.length === 0;
      if (!wouldArchiveAll) return true;

      const step1 = window.confirm(
        `⚠️ تحذير شديد: هذا الإجراء سيؤدي إلى إخفاء/أرشفة جميع الفئات الظاهرة (${currentlyPublished.length} فئة) ولن تبقى أي فئة منشورة للاعبين في التحدي الثقافي!\nهل تريد المتابعة حقاً؟`
      );
      if (!step1) return false;

      const typed = window.prompt(
        `🔒 تأكيد مضاعف مطلوب لمنع الأرشفة بالخطأ:\nاكتب كلمة «تأكيد» لإتمام إخفاء جميع الفئات:`
      );
      return String(typed || "").trim() === "تأكيد";
    }

    _mapTabToUnifiedWorkspace(initialTab = "liveMonitor") {
      const map = {
        payments: { tab: "finance", focus: "#admin-ws-card-payments" },
        monetization: { tab: "finance", focus: "#admin-monetization-form" },
        siteInfo: { tab: "finance", focus: "#admin-siteinfo-form" },
        playerSubmissions: { tab: "community", focus: "#admin-ws-card-submissions" },
        community: { tab: "community", focus: "#admin-ws-card-suggestions" },
        feudSurveys: { tab: "community", focus: "#admin-feud-survey-form" },
        flaggedQueue: { tab: "reports", focus: "#admin-ws-card-flagged-queue" },
        liveMonitor: { tab: "controls", focus: "#admin-ws-card-livemonitor" },
        controls: { tab: "controls", focus: "#admin-site-settings-form" },
        visualHealth: { tab: "controls", focus: "#admin-ws-card-visualhealth" }
      };
      return map[initialTab] || { tab: "overview", focus: null };
    }

    _hasEmbeddedSlots() {
      return Boolean(document.getElementById("admin-ws-platform-finance-slot"));
    }

    _isAdminAllowed() {
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.isAdmin === "function" && window.AlMaidanPlatform.isAdmin()) {
        return true;
      }
      if (
        window.SeenJeemAdminConfig &&
        typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.SeenJeemAdminConfig.isCurrentUserAdmin()
      ) {
        return true;
      }
      return false;
    }

    async open(initialTab = "liveMonitor") {
      if (!this._isAdminAllowed()) {
        showToast("🔒 لوحة التحكم متاحة لإدارة المنصة فقط.", "warning");
        return;
      }
      this._activeTab = initialTab || "liveMonitor";
      this._feedback = "";

      if (
        this._hasEmbeddedSlots() &&
        window.SeenJeemHostBridge &&
        typeof window.SeenJeemHostBridge.openUnifiedAdminWorkspace === "function"
      ) {
        const mapped = this._mapTabToUnifiedWorkspace(initialTab);
        window.SeenJeemHostBridge.openUnifiedAdminWorkspace(mapped.tab, mapped.focus);
        return;
      }

      this._el = ensureModalRoot("al-maidan-admin-dashboard-modal", "admin-dash-overlay");
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      await this.refreshData();
    }

    close() {
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (
        this._hasEmbeddedSlots() &&
        window.SeenJeemHostBridge &&
        typeof window.SeenJeemHostBridge.closeUnifiedAdminWorkspace === "function"
      ) {
        window.SeenJeemHostBridge.closeUnifiedAdminWorkspace();
      }
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    async refreshEmbedded() {
      if (!this._isAdminAllowed() || !this._hasEmbeddedSlots()) return;
      await this.refreshData();
    }

    async refreshData() {
      this._loading = true;
      this._render();
      try {
        const p = window.AlMaidanPlatform;
        if (!p) {
          this._loading = false;
          this._render();
          return;
        }
        const [adminData, surveysRes, liveMonitor, flaggedQuestions, playerSubmissions] = await Promise.all([
          typeof p.loadAdminData === "function" ? p.loadAdminData().catch(() => ({})) : Promise.resolve({}),
          window.SeenJeemFamilyFeudSync && typeof window.SeenJeemFamilyFeudSync.listSurveys === "function"
            ? window.SeenJeemFamilyFeudSync.listSurveys().catch(() => ({ list: [] }))
            : Promise.resolve({ list: [] }),
          typeof p.loadLiveMonitorData === "function" ? p.loadLiveMonitorData().catch(() => null) : Promise.resolve(null),
          typeof p.loadFlaggedQuestions === "function" ? p.loadFlaggedQuestions().catch(() => []) : Promise.resolve([]),
          typeof p.fetchAdminPendingSubmissions === "function" ? p.fetchAdminPendingSubmissions().catch(() => []) : Promise.resolve([])
        ]);
        this._data = adminData || {};
        this._data.feudSurveys = Array.isArray(surveysRes && surveysRes.list) ? surveysRes.list : [];
        this._data.liveMonitor = liveMonitor;
        this._data.flaggedQuestions = Array.isArray(flaggedQuestions) ? flaggedQuestions : [];
        this._data.playerSubmissions = Array.isArray(playerSubmissions) ? playerSubmissions : [];
      } catch (err) {
        this._feedbackKind = "error";
        this._feedback = friendlyErr(err, "تعذّر تحميل بيانات لوحة التحكم حالياً.");
      } finally {
        this._loading = false;
        this._render();
      }
    }

    _getMergedFlaggedQueue() {
      const remote = Array.isArray(this._data.flaggedQuestions) ? this._data.flaggedQuestions : [];
      const merged = remote.map((r) => ({ ...r, _source: "firebase" }));
      const seenKeys = new Set(merged.map((r) => String(r.id || r.questionId || "")));
      if (window.SeenJeemFlaggedStore && typeof window.SeenJeemFlaggedStore.getAll === "function") {
        window.SeenJeemFlaggedStore.getAll().forEach((localItem) => {
          const key = String(localItem.reportId || localItem.questionId || "");
          if (key && !seenKeys.has(key) && !seenKeys.has(localItem.questionId)) {
            seenKeys.add(key);
            merged.push({
              id: localItem.reportId || localItem.questionId,
              questionId: localItem.questionId,
              categoryId: localItem.categoryId || "",
              categoryName: localItem.categoryName || "",
              points: localItem.points || 200,
              questionText: localItem.questionText || "",
              answerText: localItem.answerText || "",
              reason: localItem.reason || "other",
              note: localItem.note || "",
              status: "open",
              createdAt: localItem.flaggedAt || localItem.reportedAt || Date.now(),
              _source: "local"
            });
          }
        });
      }
      return merged.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    }

    _computeVisualAssetsHealth() {
      const verifiedSet = window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS instanceof Set
        ? window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS
        : new Set(Array.isArray(window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS_LIST) ? window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS_LIST : []);
      const allCats =
        window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function"
          ? window.SeenJeemHostBridge.getAllCategories()
          : [];
      const smartImg = window.AlMaidanSmartImage;
      const VISUAL_TYPES = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);

      const rows = [];
      const missingEntries = [];
      let totalVerifiedFilesCount = verifiedSet.size;
      let totalMissingFiles = 0;

      allCats.forEach((cat) => {
        if (!cat || !cat.id || cat._isVirtualAggregate === true) return;
        const idLower = String(cat.id).toLowerCase();
        const isShVisual =
          idLower.startsWith("sh16-") ||
          idLower.startsWith("sh5-flags-") ||
          idLower === "visual-challenge" ||
          idLower === "multi-image-connect" ||
          idLower === "blur-images" ||
          idLower === "spot-the-difference" ||
          idLower === "extreme-zoom" ||
          idLower === "memory-images";
        const qs = Array.isArray(cat.questions) ? cat.questions : [];
        const visualQs = qs.filter((q) => {
          if (!q || typeof q !== "object") return false;
          const vt = String(q.visualType || "normal").trim().toLowerCase();
          return (
            VISUAL_TYPES.has(vt) ||
            Boolean(q.questionImage || q.image || q.imageUrl || q.answerImage) ||
            (Array.isArray(q.images) && q.images.length > 0)
          );
        });
        if (!isShVisual && visualQs.length === 0) return;

        let verifiedImgs = 0;
        let expectedImgs = 0;
        let playableQs = 0;
        const missingPaths = [];

        visualQs.forEach((q) => {
          const req =
            smartImg && typeof smartImg.getQuestionRequiredImages === "function"
              ? smartImg.getQuestionRequiredImages(q)
              : [];
          let qAllOk = req.length > 0;
          req.forEach((rawPath) => {
            expectedImgs += 1;
            const norm = "/" + String(rawPath || "").trim().replace(/^(\.\/|\/)+/, "");
            const ok =
              smartImg && typeof smartImg.isVerifiedImageUrl === "function"
                ? smartImg.isVerifiedImageUrl(rawPath)
                : /^https?:\/\//i.test(rawPath) || verifiedSet.has(norm);
            if (ok) {
              verifiedImgs += 1;
            } else {
              qAllOk = false;
              missingPaths.push(norm);
              missingEntries.push({
                categoryId: cat.id,
                categoryName: cat.name || cat.id,
                questionId: q.id || "",
                path: norm
              });
            }
          });
          if (qAllOk) playableQs += 1;
        });

        const pct = expectedImgs > 0 ? Math.round((verifiedImgs / expectedImgs) * 100) : 0;
        totalMissingFiles += missingPaths.length;
        rows.push({
          id: cat.id,
          name: cat.name || cat.id,
          questionsCount: visualQs.length,
          playableQs,
          verifiedImgs,
          expectedImgs,
          pct,
          missingPaths
        });
      });

      rows.sort((a, b) => {
        const aSh16 = a.id.startsWith("sh16-") ? 0 : 1;
        const bSh16 = b.id.startsWith("sh16-") ? 0 : 1;
        if (aSh16 !== bSh16) return aSh16 - bSh16;
        if (a.pct !== b.pct) return a.pct - b.pct;
        return a.id.localeCompare(b.id);
      });

      const readyCount = rows.filter((r) => r.expectedImgs > 0 && r.missingPaths.length === 0).length;
      const playableCatsCount = rows.filter((r) => r.playableQs >= 6).length;
      return { rows, missingEntries, totalVerifiedFilesCount, readyCount, playableCatsCount, totalMissingFiles };
    }

    _aggregateSurveyResponses(responses) {
      const norm = (s) =>
        String(s || "")
          .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
          .replace(/[أإآ]/g, "ا")
          .replace(/ة/g, "ه")
          .replace(/ى/g, "ي")
          .toLowerCase()
          .trim()
          .replace(/^ال(?=\S{3,})/, "")
          .replace(/\s+/g, " ");

      const buckets = new Map();
      (Array.isArray(responses) ? responses : []).forEach((r) => {
        const raw = String((r && r.answer) || "").trim();
        if (!raw) return;
        const key = norm(raw) || raw.toLowerCase();
        if (!buckets.has(key)) {
          buckets.set(key, { text: raw, count: 0 });
        }
        buckets.get(key).count += 1;
      });

      const sorted = Array.from(buckets.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 6);

      const total = sorted.reduce((s, item) => s + item.count, 0);
      if (total <= 0) return [];
      let running = 0;
      return sorted.map((item, idx) => {
        const pct =
          idx === sorted.length - 1
            ? Math.max(1, 100 - running)
            : Math.max(1, Math.round((item.count / total) * 100));
        running += pct;
        return { text: item.text, count: item.count, points: pct };
      });
    }

    _buildContext() {
      const p = window.AlMaidanPlatform || {};
      const site = typeof p.getSiteInfo === "function" ? p.getSiteInfo() : {};
      const mon = typeof p.getMonetization === "function" ? p.getMonetization() : {};
      const settings = typeof p.getSiteSettings === "function" ? p.getSiteSettings() : {};
      const disabledMap = typeof p.getDisabledQuestionsMap === "function" ? p.getDisabledQuestionsMap() : {};
      const pays = Array.isArray(this._data.paymentRequests) ? this._data.paymentRequests : [];
      const sugs = Array.isArray(this._data.categorySuggestions) ? this._data.categorySuggestions : [];
      const bugs = Array.isArray(this._data.bugReports) ? this._data.bugReports : [];
      const surveys = Array.isArray(this._data.feudSurveys) ? this._data.feudSurveys : [];
      const playerSubs = Array.isArray(this._data.playerSubmissions) ? this._data.playerSubmissions : [];
      const flaggedList = this._getMergedFlaggedQueue();
      const liveMon = this._data.liveMonitor;

      const pendingPays = pays.filter((r) => r.status === "pending");
      const approvedPays = pays.filter((r) => r.status === "approved");
      const totalApprovedSales = approvedPays.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const pendingSugsCount = sugs.filter((s) => s.status === "pending").length;
      const openBugsCount = bugs.filter((b) => b.status !== "resolved").length;
      const openFlaggedCount = flaggedList.filter((f) => f.status !== "reviewed").length;
      const activeSurveysCount = surveys.filter((sv) => sv.status === "active").length;
      const pendingPlayerSubsCount = playerSubs.filter((s) => s.status === "pending").length;

      return {
        p,
        site,
        mon,
        settings,
        disabledMap,
        pays,
        sugs,
        bugs,
        surveys,
        playerSubs,
        flaggedList,
        liveMon,
        pendingPays,
        approvedPays,
        totalApprovedSales,
        pendingSugsCount,
        openBugsCount,
        openFlaggedCount,
        activeSurveysCount,
        pendingPlayerSubsCount
      };
    }

    _buildSectionHtml(sectionKey, ctx) {
      const {
        p,
        site,
        mon,
        settings,
        disabledMap,
        pays,
        sugs,
        bugs,
        surveys,
        playerSubs,
        flaggedList,
        liveMon,
        pendingPays,
        approvedPays,
        totalApprovedSales,
        openFlaggedCount,
        pendingPlayerSubsCount
      } = ctx;

      let tabContent = "";

      if (sectionKey === "liveMonitor") {
        const lm = liveMon || {
          activeRooms: 0,
          staleRooms: 0,
          totalRooms: 0,
          connectedPlayers: 0,
          breakdown: [],
          topCategories: [],
          rulesRestricted: false
        };
        tabContent = `
          ${
            lm.rulesRestricted
              ? `<div class="bank-feedback-box is-warning" style="margin-bottom:12px;">⚠️ بعض مسارات الغرف تحتاج تحديث قواعد Firebase Realtime Database (<code>database.rules.json</code>) ليتمكن الأدمن من قراءتها وتنظيفها.</div>`
              : ""
          }
          <div class="admin-kpi-row">
            <div class="admin-kpi-card">
              <span>الغرف النشطة الآن (آخر 24 س)</span>
              <strong style="color:#34d399;">${lm.activeRooms}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>اللاعبون المتصلون حالياً</span>
              <strong style="color:#38bdf8;">${lm.connectedPlayers}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>غرف خاملة (+24 ساعة)</span>
              <strong style="color:#fbbf24;">${lm.staleRooms}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>إجمالي الغرف في القاعدة</span>
              <strong>${lm.totalRooms}</strong>
            </div>
          </div>

          <div class="admin-action-banner">
            <div>
              <strong>🧹 تنظيف الغرف الخاملة والمنتهية</strong>
              <p class="platform-muted-note" style="margin:4px 0 0;">يحذف تلقائياً جميع الغرف القديمة التي مرّ عليها أكثر من 24 ساعة عبر كافة الألعاب في Firebase RTDB.</p>
            </div>
            <button type="button" id="btn-admin-cleanup-rooms" class="btn btn-amber btn-sm">
              🧹 تنظيف الغرف الخاملة (${lm.staleRooms})
            </button>
          </div>

          <h4 class="admin-subhead" style="margin-top:16px;">🎮 توزيع الغرف حسب اللعبة</h4>
          <div class="admin-monitor-grid">
            ${(lm.breakdown || [])
              .map(
                (b) => `
              <div class="admin-monitor-tile">
                <div class="admin-monitor-tile-head">
                  <span>${escapeHtml(b.icon || "🎮")} ${escapeHtml(b.label)}</span>
                  <span class="admin-pill-badge${b.active > 0 ? " is-live" : ""}">${b.active} نشطة</span>
                </div>
                <div class="platform-muted-note">
                  👥 متصلون: <strong>${b.players}</strong> • خاملة (+24س): <strong>${b.stale}</strong>
                </div>
              </div>
            `
              )
              .join("")}
          </div>

          <h4 class="admin-subhead" style="margin-top:18px;">🔥 أكثر 5 فئات يتم اختيارها</h4>
          ${
            !lm.topCategories || lm.topCategories.length === 0
              ? `<div class="platform-empty-box">لم تُسجّل إحصائيات اختيار فئات بعد — ستبدأ بالظهور تلقائياً فور اختيار اللاعبين للفئات.</div>`
              : `<div class="admin-records-list">
                  ${lm.topCategories
                    .map(
                      (c, idx) => `
                    <div class="admin-record-card">
                      <div class="admin-record-main">
                        <strong>#${idx + 1} ${escapeHtml(c.name)}</strong>
                        <span class="platform-muted-note">المعرّف: <code>${escapeHtml(c.id)}</code></span>
                      </div>
                      <span class="admin-pill-badge is-live">${c.count} اختيار</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }
        `;
      } else if (sectionKey === "playerSubmissions") {
        const studio = window.AlMaidanAICategoryStudio;
        const gmMeta = (id) =>
          studio && typeof studio.getGameModeMeta === "function"
            ? studio.getGameModeMeta(id)
            : { icon: "🎮", shortLabel: id || "لعبة", unitLabel: "سؤال" };

        if (this._reviewingSub) {
          const sub = this._reviewingSub;
          const gm = gmMeta(sub.gameMode);
          const qs = Array.isArray(sub.questions) ? sub.questions : [];
          const submitter = sub.submittedBy || {};

          const questionsReviewHtml =
            qs.length === 0
              ? `<div class="platform-empty-box">لا توجد أسئلة متبقية في هذا الطلب.</div>`
              : qs
                  .map((q, idx) => {
                    if (sub.gameMode === "bara_salfa") {
                      return `
                        <div class="admin-sub-q-card">
                          <div class="admin-sub-q-head">
                            <strong>كلمة #${idx + 1}</strong>
                            <button type="button" class="btn btn-danger-outline btn-xs" data-admin-sub-del-q="${idx}">🗑️ حذف</button>
                          </div>
                          <input type="text" class="text-input" data-admin-sub-field="word" data-q-idx="${idx}" value="${escapeHtml(q.word || "")}" />
                        </div>
                      `;
                    }
                    if (sub.gameMode === "feud") {
                      const ans = Array.isArray(q.answers) ? q.answers : [];
                      const sum = ans.reduce((s, a) => s + (Number(a.points) || 0), 0);
                      return `
                        <div class="admin-sub-q-card">
                          <div class="admin-sub-q-head">
                            <strong>سؤال #${idx + 1} <span class="admin-pill-badge${sum === 100 ? " is-live" : ""}">المجموع: ${sum}/100</span></strong>
                            <button type="button" class="btn btn-danger-outline btn-xs" data-admin-sub-del-q="${idx}">🗑️ حذف السؤال</button>
                          </div>
                          <input type="text" class="text-input" data-admin-sub-field="question" data-q-idx="${idx}" value="${escapeHtml(q.question || "")}" style="margin-bottom:8px;" />
                          <div class="admin-sub-feud-answers">
                            ${ans
                              .map(
                                (a, aIdx) => `
                              <div class="admin-sub-feud-ans-row">
                                <input type="text" class="text-input" data-admin-sub-ans-text="${idx}:${aIdx}" value="${escapeHtml(a.text || "")}" />
                                <input type="number" class="text-input" style="max-width:74px;" min="1" max="100" data-admin-sub-ans-pts="${idx}:${aIdx}" value="${Number(a.points) || 0}" />
                              </div>
                            `
                              )
                              .join("")}
                          </div>
                        </div>
                      `;
                    }
                    return `
                      <div class="admin-sub-q-card">
                        <div class="admin-sub-q-head">
                          <strong>سؤال #${idx + 1}</strong>
                          <div style="display:flex;gap:6px;align-items:center;">
                            ${
                              sub.gameMode === "jeopardy"
                                ? `<select class="text-input" style="width:auto;padding:4px 8px;" data-admin-sub-field="points" data-q-idx="${idx}">
                                     <option value="200"${Number(q.points) === 200 ? " selected" : ""}>200</option>
                                     <option value="400"${Number(q.points) === 400 ? " selected" : ""}>400</option>
                                     <option value="600"${Number(q.points) === 600 ? " selected" : ""}>600</option>
                                   </select>`
                                : ""
                            }
                            <button type="button" class="btn btn-danger-outline btn-xs" data-admin-sub-del-q="${idx}">🗑️ حذف السؤال</button>
                          </div>
                        </div>
                        <label class="input-label">السؤال:</label>
                        <input type="text" class="text-input" data-admin-sub-field="question" data-q-idx="${idx}" value="${escapeHtml(q.question || "")}" style="margin-bottom:6px;" />
                        <label class="input-label">الإجابة:</label>
                        <input type="text" class="text-input" data-admin-sub-field="answer" data-q-idx="${idx}" value="${escapeHtml(q.answer || "")}" style="margin-bottom:6px;" />
                        <label class="input-label">تلميح (اختياري):</label>
                        <input type="text" class="text-input" data-admin-sub-field="hint" data-q-idx="${idx}" value="${escapeHtml(q.hint || "")}" />
                      </div>
                    `;
                  })
                  .join("");

          tabContent = `
            <div class="admin-sub-review-head">
              <button type="button" id="btn-admin-sub-back" class="btn btn-secondary btn-xs">⬅️ العودة لقائمة الطلبات</button>
              <span class="admin-pill-badge">${escapeHtml(gm.icon)} ${escapeHtml(gm.shortLabel)} • ${sub.actionType === "expand" ? "توسيع فئة" : "فئة جديدة"}</span>
              <span class="platform-muted-note">مُرسلة من: <strong>${escapeHtml(submitter.name || "لاعب")}</strong> (${escapeHtml(submitter.email || submitter.uid || "")})</span>
            </div>

            <div class="platform-field" style="margin:12px 0;">
              <label class="input-label">🏷️ اسم الفئة (قابل للتعديل قبل النشر):</label>
              <input type="text" id="admin-sub-catname" class="text-input" maxlength="80" value="${escapeHtml(sub.categoryName || "")}" />
              ${sub.targetCategoryId ? `<small class="platform-muted-note">الفئة المستهدفة للتوسيع: <code>${escapeHtml(sub.targetCategoryId)}</code></small>` : ""}
            </div>

            <h4 class="admin-subhead">📝 مراجعة وتعديل العناصر (${qs.length} ${escapeHtml(gm.unitLabel)})</h4>
            <div class="admin-sub-q-list">${questionsReviewHtml}</div>

            <div class="admin-sub-moderation-bar">
              <button type="button" id="btn-admin-sub-approve" class="btn btn-primary btn-sm" ${qs.length === 0 ? "disabled" : ""}>
                ✅ موافقة ونشر للجميع (${qs.length} ${escapeHtml(gm.unitLabel)})
              </button>
              <div class="admin-sub-reject-box">
                <input type="text" id="admin-sub-reject-reason" class="text-input" maxlength="200" placeholder="سبب الرفض المختصر (اختياري)..." value="${escapeHtml(this._rejectReason)}" />
                <button type="button" id="btn-admin-sub-reject" class="btn btn-danger-outline btn-sm">❌ رفض</button>
              </div>
            </div>
          `;
        } else {
          const approvedCount = playerSubs.filter((s) => s.status === "approved").length;
          const rejectedCount = playerSubs.filter((s) => s.status === "rejected").length;
          tabContent = `
            <div class="admin-kpi-row">
              <div class="admin-kpi-card">
                <span>طلبات معلّقة للمراجعة</span>
                <strong style="color:#fb7185;">${pendingPlayerSubsCount}</strong>
              </div>
              <div class="admin-kpi-card">
                <span>معتمدة ومنشورة للجميع</span>
                <strong style="color:#34d399;">${approvedCount}</strong>
              </div>
              <div class="admin-kpi-card">
                <span>مرفوضة</span>
                <strong>${rejectedCount}</strong>
              </div>
            </div>
            ${
              playerSubs.length === 0
                ? `<div class="platform-empty-box">لا توجد طلبات فئات مرسلة من اللاعبين حتى الآن.</div>`
                : `<div class="admin-records-list">
                    ${playerSubs
                      .map((sub) => {
                        const gm = gmMeta(sub.gameMode);
                        const qCount = Array.isArray(sub.questions) ? sub.questions.length : 0;
                        const statusAr =
                          sub.status === "approved"
                            ? "✅ منشورة للجميع"
                            : sub.status === "rejected"
                              ? "❌ مرفوضة"
                              : "⏳ بانتظار المراجعة";
                        const submitter = sub.submittedBy || {};
                        return `
                          <div class="admin-record-card">
                            <div class="admin-record-main">
                              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                                <strong>${escapeHtml(sub.icon || gm.icon)} ${escapeHtml(sub.categoryName || "بدون اسم")}</strong>
                                <span class="admin-pill-badge">${escapeHtml(gm.icon)} ${escapeHtml(gm.shortLabel)}</span>
                                <span class="admin-pill-badge${sub.status === "pending" ? " is-pending-red" : sub.status === "approved" ? " is-live" : ""}">${statusAr}</span>
                              </div>
                              <span class="platform-muted-note">
                                👤 ${escapeHtml(submitter.name || "لاعب")} (${escapeHtml(submitter.email || "")}) •
                                ${sub.actionType === "expand" ? `توسيع (${escapeHtml(sub.targetCategoryId || "")})` : "فئة جديدة"} •
                                <strong>${qCount} ${escapeHtml(gm.unitLabel)}</strong> •
                                ${escapeHtml(formatDateTimeAr(sub.createdAt))}
                              </span>
                              ${sub.rejectReason ? `<span class="platform-muted-note" style="color:#fda4af;">سبب الرفض: ${escapeHtml(sub.rejectReason)}</span>` : ""}
                            </div>
                            <div class="admin-record-actions">
                              <button type="button" class="btn btn-primary btn-xs" data-admin-sub-open="${escapeHtml(sub.id)}">
                                ${sub.status === "pending" ? "👁️ معاينة ومراجعة" : "👁️ عرض التفاصيل"}
                              </button>
                            </div>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>`
            }
          `;
        }
      } else if (sectionKey === "flaggedQueue") {
        const disabledEntries = Object.values(disabledMap || {}).filter((x) => x && x.questionId);
        const reasonMetaFn = (rid) =>
          window.SeenJeemFlaggedStore && typeof window.SeenJeemFlaggedStore.getReasonMeta === "function"
            ? window.SeenJeemFlaggedStore.getReasonMeta(rid)
            : { icon: "🚩", label: rid || "ملاحظة" };

        tabContent = `
          <div class="admin-kpi-row">
            <div class="admin-kpi-card">
              <span>بلاغات مفتوحة</span>
              <strong style="color:#fb7185;">${openFlaggedCount}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>إجمالي البلاغات</span>
              <strong>${flaggedList.length}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>أسئلة مخفية مؤقتاً</span>
              <strong style="color:#fbbf24;">${disabledEntries.length}</strong>
            </div>
          </div>

          <h4 class="admin-subhead">🚩 صندوق بلاغات الأسئلة (${flaggedList.length})</h4>
          ${
            flaggedList.length === 0
              ? `<div class="platform-empty-box">لا توجد بلاغات أسئلة مسجّلة حالياً — كل الأسئلة سليمة!</div>`
              : `<div class="admin-records-list">
                  ${flaggedList
                    .map((item) => {
                      const rm = reasonMetaFn(item.reason);
                      const isDisabled = typeof p.isQuestionDisabled === "function" && p.isQuestionDisabled(item.questionId);
                      const isReviewed = item.status === "reviewed";
                      return `
                        <div class="admin-record-card${isReviewed ? " is-processed" : ""}" style="flex-direction:column;align-items:stretch;gap:8px;">
                          <div class="admin-record-main">
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                              <strong>${escapeHtml(rm.icon)} ${escapeHtml(rm.label)} — ${escapeHtml(item.categoryName || item.categoryId || "فئة")}</strong>
                              <span class="platform-muted-note">
                                <code>${escapeHtml(item.questionId || "")}</code> • ${Number(item.points) || 200} نقطة • ${escapeHtml(formatDateTimeAr(item.createdAt))}
                              </span>
                            </div>
                            ${item.questionText ? `<div class="admin-q-preview"><strong>السؤال:</strong> ${escapeHtml(item.questionText)}</div>` : ""}
                            ${item.answerText ? `<div class="platform-muted-note"><strong>الإجابة:</strong> ${escapeHtml(item.answerText)}</div>` : ""}
                            ${item.note ? `<div class="platform-muted-note" style="color:#fde68a;">📝 ملاحظة اللاعب: ${escapeHtml(item.note)}</div>` : ""}
                          </div>
                          <div class="admin-record-actions" style="justify-content:flex-start;">
                            ${
                              isReviewed
                                ? `<span class="flagged-sync-pill is-sent">✓ تمت المراجعة</span>`
                                : `<button type="button" class="btn btn-primary btn-xs" data-review-qflag="${escapeHtml(item.id)}" data-qflag-source="${escapeHtml(item._source || "firebase")}" data-qflag-qid="${escapeHtml(item.questionId || "")}">
                                     ✓ تمت المراجعة / إغلاق البلاغ
                                   </button>`
                            }
                            <button
                              type="button"
                              class="btn ${isDisabled ? "btn-secondary" : "btn-danger-outline"} btn-xs"
                              data-toggle-disable-q="${escapeHtml(item.questionId || "")}"
                              data-disable-next="${isDisabled ? "0" : "1"}"
                              data-disable-cat="${escapeHtml(item.categoryId || "")}"
                              data-disable-catname="${escapeHtml(item.categoryName || "")}"
                              data-disable-reason="${escapeHtml(rm.label || "")}"
                            >
                              ${isDisabled ? "↩️ إعادة تفعيل السؤال" : "🚫 إخفاء السؤال مؤقتاً"}
                            </button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
          }

          ${
            disabledEntries.length > 0
              ? `
                <h4 class="admin-subhead" style="margin-top:18px;">🚫 الأسئلة المخفية مؤقتاً من اللوحة (${disabledEntries.length})</h4>
                <div class="admin-records-list">
                  ${disabledEntries
                    .map(
                      (dq) => `
                    <div class="admin-record-card">
                      <div class="admin-record-main">
                        <strong><code>${escapeHtml(dq.questionId)}</code> ${dq.categoryName ? `— ${escapeHtml(dq.categoryName)}` : ""}</strong>
                        <span class="platform-muted-note">${escapeHtml(dq.reason || "")} • ${escapeHtml(formatDateTimeAr(dq.disabledAt))}</span>
                      </div>
                      <div class="admin-record-actions">
                        <button type="button" class="btn btn-secondary btn-xs" data-toggle-disable-q="${escapeHtml(dq.questionId)}" data-disable-next="0">
                          ↩️ إعادة التفعيل
                        </button>
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>
              `
              : ""
          }
        `;
      } else if (sectionKey === "controls") {
        const allCats = this._getUnifiedSeenJeemCategories(settings);
        const totalQuestions = allCats.reduce((s, c) => s + (c.questionsCount || 0), 0);
        const publishedCats = allCats.filter((c) => c.effectiveStatus === "published");
        const archivedCats = allCats.filter((c) => c.effectiveStatus === "archived");
        const draftCats = allCats.filter((c) => c.effectiveStatus === "draft");
        const comingSoonCats = allCats.filter((c) => c.effectiveStatus === "coming_soon");
        const nonPublishedCount = archivedCats.length + draftCats.length;
        const allArchivedEmergency = allCats.length > 0 && publishedCats.length === 0 && nonPublishedCount > 0;

        // تنظيف المعرّفات المحددة التي لم تعد موجودة
        const knownIdSet = new Set(allCats.map((c) => c.id));
        Array.from(this._catSelectedIds).forEach((id) => {
          if (!knownIdSet.has(id)) this._catSelectedIds.delete(id);
        });

        const normSearch = (s) =>
          String(s || "")
            .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
            .replace(/[أإآ]/g, "ا")
            .replace(/ة/g, "ه")
            .replace(/ى/g, "ي")
            .toLowerCase()
            .trim();
        const qNorm = normSearch(this._catSearch);
        const filteredAllCats = allCats.filter((c) => {
          if (this._catStatusFilter === "published" && c.effectiveStatus !== "published") return false;
          if (this._catStatusFilter === "archived" && c.effectiveStatus !== "archived") return false;
          if (this._catStatusFilter === "draft" && c.effectiveStatus !== "draft") return false;
          if (this._catStatusFilter === "coming_soon" && c.effectiveStatus !== "coming_soon") return false;
          if (qNorm) {
            const hay = normSearch(`${c.id} ${c.name || ""} ${c.groupLabel || ""} ${c.group || ""}`);
            if (!hay.includes(qNorm)) return false;
          }
          return true;
        });

        const displayedCats = filteredAllCats.slice(0, this._catDisplayLimit);
        const selectedCount = this._catSelectedIds.size;
        const allDisplayedSelected =
          displayedCats.length > 0 && displayedCats.every((c) => this._catSelectedIds.has(c.id));

        const recoveryBannerHtml =
          nonPublishedCount > 0
            ? `
              <div class="admin-action-banner ${allArchivedEmergency ? "is-danger-recovery" : "is-recovery-banner"}" style="margin-bottom:14px;">
                <div>
                  <strong>${
                    allArchivedEmergency
                      ? `🚨 تنبيه عاجل: جميع فئات التحدي الثقافي (${nonPublishedCount} فئة) مخفية/مؤرشفة حالياً (منشورة: 0)!`
                      : `♻️ توجد ${archivedCats.length} فئة مؤرشفة${draftCats.length > 0 ? ` و ${draftCats.length} مسودة` : ""} مخفية عن اللاعبين`
                  }</strong>
                  <p class="platform-muted-note" style="margin:4px 0 0;">
                    جميع الـ <strong>${totalQuestions.toLocaleString("ar-EG")}</strong> سؤالاً سليمة تماماً ولم يُحذف منها أي سؤال. يمكنك استعادة ونشر جميع الفئات فوراً بضغطة واحدة في Firebase والكاش المحلي.
                  </p>
                </div>
                <button type="button" id="btn-admin-restore-all-cats" class="btn ${allArchivedEmergency ? "btn-primary" : "btn-steal-win"} btn-sm"${this._catBulkBusy ? " disabled" : ""}>
                  ♻️ إظهار ونشر جميع الفئات (${nonPublishedCount})
                </button>
              </div>
            `
            : "";

        tabContent = `
          ${recoveryBannerHtml}

          <div class="admin-action-banner is-sync-banner" style="margin-bottom:16px;">
            <div>
              <strong>🔄 فرض تحديث البيانات والكاش للجميع (Force Sync)</strong>
              <p class="platform-muted-note" style="margin:4px 0 0;">
                النسخة الحالية: <strong>v${Number(settings.dataVersion) || 1}</strong>
                ${settings.dataVersionUpdatedAt ? ` • آخر فرض تحديث: ${escapeHtml(formatDateTimeAr(settings.dataVersionUpdatedAt))}` : ""}
              </p>
            </div>
            <button type="button" id="btn-admin-force-sync" class="btn btn-primary btn-sm">
              🚀 فرض تحديث البيانات والكاش الآن
            </button>
          </div>

          <div class="admin-action-banner is-sync-banner" style="margin-bottom:16px;">
            <div>
              <strong>🧪 محاكي اختبار «تعليلة TV» الفردي (أدمن فقط)</strong>
              <p class="platform-muted-note" style="margin:4px 0 0;">
                اختبر المافيا وصوت الراوي والطبيب، مين برا السالفة، الجرس، والتفاعلات الحية بمفردك مع بوتات تلقائية بدون هواتف إضافية.
              </p>
            </div>
            <button type="button" id="btn-admin-open-tv-simulator" class="btn btn-steal-win btn-sm">
              🧪 فتح محاكي اللعب المتكامل
            </button>
          </div>

          <form id="admin-site-settings-form" class="platform-form">
            <h4 class="admin-subhead">🎛️ مفاتيح التحكم الفورية (<code>config/siteSettings</code>)</h4>
            <div class="admin-toggles-grid">
              <label class="admin-toggle-row">
                <div>
                  <strong>🛠️ وضع الصيانة (Maintenance Mode)</strong>
                  <span class="platform-muted-note">يُظهر شاشة صيانة للزوار ويُبقي لوحة الإدارة مفتوحة لك فقط</span>
                </div>
                <input type="checkbox" name="maintenanceMode" class="admin-switch-input" ${settings.maintenanceMode ? "checked" : ""} />
              </label>

              <label class="admin-toggle-row">
                <div>
                  <strong>✨ شاشة الانترو الافتتاحية (Intro Screen)</strong>
                  <span class="platform-muted-note">تفعيل أو إيقاف ظهور شاشة الترحيب عند دخول الموقع</span>
                </div>
                <input type="checkbox" name="introEnabled" class="admin-switch-input" ${settings.introEnabled !== false ? "checked" : ""} />
              </label>

              <label class="admin-toggle-row">
                <div>
                  <strong>📢 الإعلانات (Google AdSense Slots)</strong>
                  <span class="platform-muted-note">إيقاف أو تشغيل عرض الوحدات الإعلانية في الموقع فوراً</span>
                </div>
                <input type="checkbox" name="adsEnabled" class="admin-switch-input" ${settings.adsEnabled !== false ? "checked" : ""} />
              </label>
            </div>

            <div class="platform-field">
              <label class="input-label">رسالة وضع الصيانة المخصصة للزوار:</label>
              <textarea name="maintenanceMessage" class="text-input" rows="2" maxlength="400">${escapeHtml(settings.maintenanceMessage || "")}</textarea>
            </div>

            <button type="submit" class="btn btn-primary btn-sm">💾 حفظ مفاتيح التحكم فوراً</button>
          </form>

          <hr style="border:0;border-top:1px solid rgba(148,163,184,0.16);margin:18px 0;" />

          ${(() => {
            const promo = typeof p.getHeroPromoSlide === "function" ? p.getHeroPromoSlide() : {};
            return `
              <form id="admin-hero-promo-form" class="platform-form">
                <h4 class="admin-subhead">📢 إعلان البنر الرئيسي (الشريحة 6 الديناميكية — <code>config/heroPromoSlide</code>)</h4>
                <label class="admin-toggle-row" style="margin-bottom:10px;">
                  <div>
                    <strong>⚡ تفعيل الشريحة الإعلانية في البنر المتحرك</strong>
                    <span class="platform-muted-note">لا تظهر هذه الشريحة للاعبين إلا عندما يكون هذا المفتاح مفعّلاً</span>
                  </div>
                  <input type="checkbox" name="isActive" class="admin-switch-input" ${promo.isActive ? "checked" : ""} />
                </label>

                <div class="admin-form-grid">
                  <div class="platform-field">
                    <label class="input-label">🏷️ الشارة (Badge):</label>
                    <input type="text" name="badge" class="text-input" maxlength="50" placeholder="مثال: 🔥 تحدي الأسبوع" value="${escapeHtml(promo.badge || "📢 تحدي الأسبوع")}" />
                  </div>
                  <div class="platform-field">
                    <label class="input-label">📝 نص زر الإجراء (CTA):</label>
                    <input type="text" name="ctaText" class="text-input" maxlength="40" placeholder="مثال: العب الآن" value="${escapeHtml(promo.ctaText || "اكتشف الآن")}" />
                  </div>
                  <div class="platform-field" style="grid-column:1 / -1;">
                    <label class="input-label">✨ العنوان الرئيسي للإعلان:</label>
                    <input type="text" name="title" class="text-input" maxlength="120" placeholder="مثال: بطولة تعليلة الرمضانية — شارك الآن!" value="${escapeHtml(promo.title || "")}" />
                  </div>
                  <div class="platform-field" style="grid-column:1 / -1;">
                    <label class="input-label">📄 الوصف المختصر:</label>
                    <textarea name="subtitle" class="text-input" rows="2" maxlength="220" placeholder="تفاصيل مختصرة عن الإعلان أو الفعالية...">${escapeHtml(promo.subtitle || "")}</textarea>
                  </div>
                  <div class="platform-field">
                    <label class="input-label">🎯 الوجهة عند الضغط:</label>
                    <select name="ctaAction" class="text-input">
                      <option value="family_feud"${promo.ctaAction === "family_feud" ? " selected" : ""}>👥 فتح طور تحدي الجمهور</option>
                      <option value="seen_jeem"${promo.ctaAction === "seen_jeem" ? " selected" : ""}>🎯 فتح سين جيم</option>
                      <option value="quick_round"${promo.ctaAction === "quick_round" ? " selected" : ""}>⚡ بدء جولة سريعة</option>
                      <option value="bara_salfa"${promo.ctaAction === "bara_salfa" ? " selected" : ""}>🕵️ فتح برا السالفة</option>
                      <option value="mafia"${promo.ctaAction === "mafia" ? " selected" : ""}>🎭 فتح لعبة المافيا</option>
                      <option value="blitz"${promo.ctaAction === "blitz" ? " selected" : ""}>⚡ فتح البرق السريع</option>
                      <option value="custom_categories_ai"${promo.ctaAction === "custom_categories_ai" ? " selected" : ""}>🤖 فتح نافذة فئاتي الخاصة (AI)</option>
                      <option value="how_to_play"${promo.ctaAction === "how_to_play" ? " selected" : ""}>📖 فتح دليل طريقة اللعب</option>
                      <option value="url"${promo.ctaAction === "url" ? " selected" : ""}>🔗 فتح رابط خارجي</option>
                    </select>
                  </div>
                  <div class="platform-field">
                    <label class="input-label">🔗 رابط خارجي (عند اختيار «رابط خارجي»):</label>
                    <input type="url" name="ctaUrl" class="text-input" dir="ltr" maxlength="320" placeholder="https://..." value="${escapeHtml(promo.ctaUrl || "")}" />
                  </div>
                  <div class="platform-field" style="grid-column:1 / -1;">
                    <label class="input-label">🖼️ صورة الخلفية الاختيارية (رابط أو رفع من جهازك):</label>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <input type="text" id="admin-promo-bg-input" name="bgImage" class="text-input" dir="ltr" style="flex:1 1 240px;" placeholder="https://... أو اتركها فارغة لاستخدام غلاف تعليلة" value="${escapeHtml(promo.bgImage || "")}" />
                      <label for="admin-promo-bg-file" class="btn btn-secondary btn-xs cpb-file-label">📤 رفع صورة خلفية</label>
                      <input type="file" id="admin-promo-bg-file" accept="image/*" hidden />
                    </div>
                  </div>
                </div>

                <button type="submit" class="btn btn-ai-glow btn-sm" style="margin-top:8px;">💾 حفظ الإعلان ونشره للجميع</button>
              </form>
            `;
          })()}

          <hr style="border:0;border-top:1px solid rgba(148,163,184,0.16);margin:18px 0;" />

          <div id="admin-cat-visibility-panel" class="admin-cat-vis-panel">
            <div class="admin-cat-vis-header">
              <div>
                <h4 class="admin-subhead" style="margin:0;">📂 إدارة حالة فئات التحدي الثقافي (إظهار / إخفاء / تعديل)</h4>
                <p class="platform-muted-note" style="margin:4px 0 0;">
                  الإجمالي: <strong>${allCats.length}</strong> فئة •
                  <span style="color:#4ade80;">ظاهرة/منشورة: <strong>${publishedCats.length}</strong></span> •
                  <span style="color:#fbbf24;">مخفية/مؤرشفة: <strong>${archivedCats.length}</strong></span> •
                  <span style="color:#94a3b8;">مسودات: <strong>${draftCats.length}</strong></span>
                  ${comingSoonCats.length > 0 ? ` • <span style="color:#38bdf8;">قريباً: <strong>${comingSoonCats.length}</strong></span>` : ""}
                </p>
              </div>
              <button type="button" id="btn-admin-restore-all-cats-bar" class="btn btn-steal-win btn-xs"${nonPublishedCount === 0 || this._catBulkBusy ? " disabled" : ""}>
                ♻️ إظهار ونشر جميع الفئات (${nonPublishedCount})
              </button>
            </div>

            <div class="admin-cat-filter-pills" role="group" aria-label="فلتر حالة الفئات">
              <button type="button" class="admin-cat-filter-pill${this._catStatusFilter === "all" ? " is-active" : ""}" data-admin-cat-filter="all">الكل (${allCats.length})</button>
              <button type="button" class="admin-cat-filter-pill${this._catStatusFilter === "published" ? " is-active" : ""}" data-admin-cat-filter="published">🟢 ظاهرة/منشورة (${publishedCats.length})</button>
              <button type="button" class="admin-cat-filter-pill${this._catStatusFilter === "archived" ? " is-active" : ""}" data-admin-cat-filter="archived">📦 مخفية/مؤرشفة (${archivedCats.length})</button>
              <button type="button" class="admin-cat-filter-pill${this._catStatusFilter === "draft" ? " is-active" : ""}" data-admin-cat-filter="draft">🔒 مسودات (${draftCats.length})</button>
              ${comingSoonCats.length > 0 ? `<button type="button" class="admin-cat-filter-pill${this._catStatusFilter === "coming_soon" ? " is-active" : ""}" data-admin-cat-filter="coming_soon">⏳ قريباً (${comingSoonCats.length})</button>` : ""}
            </div>

            <div class="admin-cat-ctrl-bar">
              <input type="search" id="admin-cat-ctrl-search" class="text-input" placeholder="🔍 ابحث باسم الفئة أو معرّفها أو المجموعة (مثال: fb-real-madrid أو كرة القدم)..." value="${escapeHtml(this._catSearch)}" />
            </div>

            <div class="admin-cat-bulk-bar">
              <label class="admin-cat-select-all-lbl">
                <input type="checkbox" id="chk-admin-cat-select-all"${allDisplayedSelected ? " checked" : ""}${displayedCats.length === 0 ? " disabled" : ""} />
                <span>تحديد المعروض (${displayedCats.length})</span>
              </label>
              <div class="admin-cat-bulk-actions">
                ${
                  selectedCount > 0
                    ? `<button type="button" id="btn-admin-cat-clear-sel" class="btn btn-ghost btn-xs">✕ إلغاء التحديد (${selectedCount})</button>`
                    : ""
                }
                <button type="button" id="btn-admin-bulk-publish-cats" class="btn btn-steal-win btn-xs"${selectedCount === 0 || this._catBulkBusy ? " disabled" : ""}>
                  ✅ إظهار/نشر المحددة (${selectedCount})
                </button>
                <button type="button" id="btn-admin-bulk-archive-cats" class="btn btn-danger-outline btn-xs"${selectedCount === 0 || this._catBulkBusy ? " disabled" : ""}>
                  📦 إخفاء/أرشفة المحددة (${selectedCount})
                </button>
              </div>
            </div>

            ${
              this._catBulkBusy
                ? `<div class="platform-feedback is-info" style="margin:8px 0;">⏳ ${escapeHtml(this._catBulkProgressLabel || "جاري تحديث الفئات في Firebase والكاش المحلي...")}</div>`
                : ""
            }

            <div class="admin-records-list admin-cat-vis-list">
              ${
                displayedCats.length === 0
                  ? `<div class="platform-empty-box">لا توجد فئات مطابقة للبحث أو الفلتر الحالي.</div>`
                  : displayedCats
                      .map((c) => {
                        const isChecked = this._catSelectedIds.has(c.id);
                        const isPublished = c.effectiveStatus === "published";
                        const isArchived = c.effectiveStatus === "archived";
                        const isDraft = c.effectiveStatus === "draft";
                        const isComingSoon = c.effectiveStatus === "coming_soon";
                        const badgeHtml = isArchived
                          ? `<span class="admin-cat-status-badge is-archived">📦 مؤرشفة</span>`
                          : isDraft
                            ? `<span class="admin-cat-status-badge is-draft">🔒 مسودة</span>`
                            : isComingSoon
                              ? `<span class="admin-cat-status-badge is-soon">⏳ قريباً</span>`
                              : `<span class="admin-cat-status-badge is-pub">🟢 ظاهرة</span>`;
                        return `
                          <div class="admin-record-card admin-cat-vis-row${isArchived ? " is-archived-row" : isDraft ? " is-draft-row" : ""}${isChecked ? " is-selected-row" : ""}">
                            <div class="admin-cat-vis-main">
                              <input type="checkbox" class="admin-cat-row-chk" data-admin-cat-chk="${escapeHtml(c.id)}"${isChecked ? " checked" : ""} aria-label="تحديد ${escapeHtml(c.name)}" />
                              <div class="admin-record-main">
                                <div class="admin-cat-vis-title-line">
                                  <strong>${escapeHtml(c.icon || "🎯")} ${escapeHtml(c.name || c.id)}</strong>
                                  ${badgeHtml}
                                </div>
                                <span class="platform-muted-note">
                                  <code dir="ltr">${escapeHtml(c.id)}</code> • ${escapeHtml(c.groupLabel)} • <strong>${c.questionsCount}</strong> سؤال
                                </span>
                              </div>
                            </div>
                            <div class="admin-record-actions admin-cat-vis-actions">
                              <button
                                type="button"
                                class="admin-vis-toggle-btn ${isPublished || isComingSoon ? "is-on" : "is-off"}"
                                data-admin-cat-toggle="${escapeHtml(c.id)}"
                                data-next-status="${isPublished || isComingSoon ? "archived" : "published"}"
                                title="${isPublished || isComingSoon ? "اضغط لإخفاء وأرشفة الفئة عن اللاعبين" : "اضغط لإظهار ونشر الفئة للاعبين فوراً"}"
                                ${this._catBulkBusy ? "disabled" : ""}
                              >
                                <span class="admin-vis-toggle-dot" aria-hidden="true"></span>
                                <span>${isPublished || isComingSoon ? "ظاهرة" : "مخفية"}</span>
                              </button>
                              <select class="text-input admin-cat-status-select" data-cat-override-id="${escapeHtml(c.id)}" aria-label="تغيير حالة الفئة" ${this._catBulkBusy ? "disabled" : ""}>
                                <option value="published"${isPublished ? " selected" : ""}>🟢 ظاهرة/منشورة</option>
                                <option value="archived"${isArchived ? " selected" : ""}>📦 مخفية/مؤرشفة</option>
                                <option value="draft"${isDraft ? " selected" : ""}>🔒 مسودة</option>
                                <option value="coming_soon"${isComingSoon ? " selected" : ""}>⏳ قريباً</option>
                              </select>
                              <button type="button" class="btn btn-secondary btn-xs" data-admin-cat-edit="${escapeHtml(c.id)}" title="تعديل اسم الفئة والمجموعة والغلاف والأسئلة (حتى لو كانت مؤرشفة)">
                                ✏️ تعديل
                              </button>
                            </div>
                          </div>
                        `;
                      })
                      .join("")
              }
            </div>

            ${
              filteredAllCats.length > displayedCats.length
                ? `<div style="text-align:center;margin-top:10px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
                     <button type="button" id="btn-admin-cat-show-more" class="btn btn-secondary btn-xs">عرض المزيد (${displayedCats.length} من ${filteredAllCats.length})</button>
                     <button type="button" id="btn-admin-cat-show-all" class="btn btn-ghost btn-xs">عرض الكل (${filteredAllCats.length})</button>
                   </div>`
                : ""
            }
          </div>
        `;
      } else if (sectionKey === "playSimulator") {
        tabContent = `
          <div class="admin-action-banner is-sync-banner" style="margin-bottom:14px;">
            <div>
              <strong>🧪 محاكي لعب «تعليلة TV» المتكامل (أدمن فقط — جوال ولابتوب)</strong>
              <p class="platform-muted-note" style="margin:6px 0 0;">
                بيئة محاكاة كاملة تجمع شاشة التلفزيون الحية + ريموت المُقدّم + 6 بوتات تلقائية + 2 جمهور وهمي بضغطة واحدة بدون الحاجة لجهاز ثانٍ أو مسح QR.
              </p>
            </div>
            <button type="button" id="btn-admin-launch-play-sim-workspace" class="btn btn-steal-win btn-sm">
              🚀 تشغيل غرفة محاكاة مع 6 بوتات فوراً
            </button>
          </div>
          <div class="admin-kpi-row">
            <div class="admin-kpi-card">
              <span>إعداد فوري بضغطة واحدة</span>
              <strong style="color:#34d399;">👑 أنت + 6 بوتات + 2 جمهور</strong>
            </div>
            <div class="admin-kpi-card">
              <span>على الجوال</span>
              <strong style="color:#38bdf8;">📺 التلفزيون • 🎮 الريموت • 🤖 البوتات</strong>
            </div>
            <div class="admin-kpi-card">
              <span>على اللابتوب</span>
              <strong style="color:#fbbf24;">عرض منقسم جنباً إلى جنب</strong>
            </div>
          </div>
        `;
      } else if (sectionKey === "visualHealth") {
        const vh = this._computeVisualAssetsHealth();
        this._lastVisualHealthReport = vh;
        tabContent = `
          <div class="admin-kpi-row">
            <div class="admin-kpi-card">
              <span>إجمالي الصور الموثّقة (Manifest)</span>
              <strong style="color:#34d399;"><bdi dir="ltr">${vh.totalVerifiedFilesCount}</bdi></strong>
            </div>
            <div class="admin-kpi-card">
              <span>فئات صالحة للعب (≥6 أسئلة)</span>
              <strong style="color:#38bdf8;"><bdi dir="ltr" class="admin-health-fraction">${vh.playableCatsCount} / ${vh.rows.length}</bdi></strong>
            </div>
            <div class="admin-kpi-card">
              <span>فئات مكتملة 100%</span>
              <strong style="color:#34d399;"><bdi dir="ltr" class="admin-health-fraction">${vh.readyCount} / ${vh.rows.length}</bdi></strong>
            </div>
            <div class="admin-kpi-card">
              <span>ملفات صور ناقصة</span>
              <strong style="color:${vh.totalMissingFiles > 0 ? "#fbbf24" : "#34d399"};"><bdi dir="ltr">${vh.totalMissingFiles}</bdi></strong>
            </div>
          </div>

          <div class="admin-health-header-row">
            <h4 class="admin-subhead" style="margin:0;">🖼️ جدول صحة الأصول والصور البصرية (<code dir="ltr">verifiedAssetsManifest.js</code>)</h4>
            <div class="admin-health-export-actions">
              <button type="button" id="btn-admin-export-missing-csv" class="btn btn-secondary btn-xs"${vh.missingEntries.length === 0 ? " disabled" : ""}>
                📥 تصدير قائمة النواقص (CSV)
              </button>
              <button type="button" id="btn-admin-export-missing-json" class="btn btn-gold-outline btn-xs"${vh.missingEntries.length === 0 ? " disabled" : ""}>
                📦 تصدير قائمة النواقص (JSON)
              </button>
            </div>
          </div>
          ${
            vh.rows.length === 0
              ? `<div class="platform-empty-box">جاري تحميل بيانات الفئات البصرية — اضغط «🔄 تحديث» بعد اكتمال مزامنة الشيت.</div>`
              : `<div class="admin-health-table-wrap">
                  <table class="admin-health-table">
                    <thead>
                      <tr>
                        <th>الفئة</th>
                        <th>أسئلة صالحة</th>
                        <th>الموثّقة</th>
                        <th>الجاهزية</th>
                        <th>النواقص</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${vh.rows
                        .map(
                          (r) => `
                        <tr>
                          <td>
                            <strong>${escapeHtml(r.name)}</strong>
                            <div class="platform-muted-note"><code dir="ltr">${escapeHtml(r.id)}</code></div>
                          </td>
                          <td><span dir="ltr" class="admin-health-fraction">${r.playableQs} / ${r.questionsCount}</span></td>
                          <td><span dir="ltr" class="admin-health-fraction">${r.verifiedImgs} / ${r.expectedImgs}</span></td>
                          <td>
                            <div class="admin-health-pct">
                              <span dir="ltr" style="color:${r.pct === 100 ? "#34d399" : r.pct >= 80 ? "#fbbf24" : "#fb7185"};font-weight:800;">${r.pct}%</span>
                              <div class="admin-health-bar"><span style="width:${r.pct}%;background:${r.pct === 100 ? "#10b981" : r.pct >= 80 ? "#f59e0b" : "#f43f5e"};"></span></div>
                            </div>
                          </td>
                          <td>
                            ${
                              r.missingPaths.length === 0
                                ? `<span class="flagged-sync-pill is-sent">✅ مكتملة</span>`
                                : `<details class="admin-missing-details">
                                     <summary>⚠️ <bdi dir="ltr">${r.missingPaths.length}</bdi> ناقصة</summary>
                                     <ul class="admin-missing-list" dir="ltr">
                                       ${r.missingPaths.slice(0, 30).map((mp) => `<li dir="ltr"><code dir="ltr">${escapeHtml(mp)}</code></li>`).join("")}
                                     </ul>
                                     ${r.missingPaths.length > 30 ? `<div class="platform-muted-note" style="margin-top:4px;">... و ${r.missingPaths.length - 30} ملف آخر (استخدم التصدير للقائمة الكاملة)</div>` : ""}
                                   </details>`
                            }
                          </td>
                        </tr>
                      `
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>`
          }
        `;
      } else if (sectionKey === "siteInfo") {
        tabContent = `
          <form id="admin-siteinfo-form" class="platform-form">
            <div class="admin-form-grid">
              <div class="platform-field">
                <label class="input-label">البريد الإلكتروني الرسمي:</label>
                <input type="email" name="email" class="text-input" dir="ltr" value="${escapeHtml(site.email || "")}" />
              </div>
              <div class="platform-field">
                <label class="input-label">بريد استلام البلاغات:</label>
                <input type="email" name="reportEmail" class="text-input" dir="ltr" value="${escapeHtml(site.reportEmail || "")}" />
              </div>
              <div class="platform-field">
                <label class="input-label">رقم الواتساب / الهاتف:</label>
                <input type="text" name="whatsapp" class="text-input" dir="ltr" value="${escapeHtml(site.whatsapp || site.phone || "")}" placeholder="+9627..." />
              </div>
              <div class="platform-field">
                <label class="input-label">إنستغرام (رابط):</label>
                <input type="text" name="instagram" class="text-input" dir="ltr" value="${escapeHtml(site.instagram || "")}" placeholder="https://instagram.com/..." />
              </div>
              <div class="platform-field">
                <label class="input-label">تيك توك (رابط):</label>
                <input type="text" name="tiktok" class="text-input" dir="ltr" value="${escapeHtml(site.tiktok || "")}" placeholder="https://tiktok.com/..." />
              </div>
              <div class="platform-field">
                <label class="input-label">إكس / تويتر (رابط):</label>
                <input type="text" name="twitter" class="text-input" dir="ltr" value="${escapeHtml(site.twitter || "")}" placeholder="https://x.com/..." />
              </div>
            </div>
            <div class="platform-field">
              <label class="input-label">نص صفحة «اتصل بنا»:</label>
              <textarea name="contactNote" class="text-input" rows="3">${escapeHtml(site.contactNote || "")}</textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">💾 حفظ معلومات الموقع والاتصال</button>
          </form>
        `;
      } else if (sectionKey === "monetization") {
        tabContent = `
          <form id="admin-monetization-form" class="platform-form">
            <div class="admin-form-grid">
              <div class="platform-field">
                <label class="input-label">الاسم المستعار لكليك (CliQ Alias):</label>
                <input type="text" name="cliqAlias" class="text-input" dir="ltr" value="${escapeHtml(mon.cliqAlias || "")}" required />
              </div>
              <div class="platform-field">
                <label class="input-label">اسم البنك:</label>
                <input type="text" name="cliqBank" class="text-input" value="${escapeHtml(mon.cliqBank || "")}" required />
              </div>
              <div class="platform-field">
                <label class="input-label">اسم صاحب الحساب:</label>
                <input type="text" name="cliqHolderName" class="text-input" value="${escapeHtml(mon.cliqHolderName || "")}" required />
              </div>
              <div class="platform-field">
                <label class="input-label">معرّف الإعلانات (AdSense Client):</label>
                <input type="text" name="adsenseClient" class="text-input" dir="ltr" value="${escapeHtml(mon.adsenseClient || "")}" />
              </div>
              <div class="platform-field">
                <label class="input-label">سعر اللعبة الواحدة (د.أ):</label>
                <input type="number" step="0.05" min="0.1" name="singleGamePrice" class="text-input" dir="ltr" value="${escapeHtml(String(mon.singleGamePrice ?? 0.5))}" />
              </div>
              <div class="platform-field">
                <label class="input-label">سعر باقة 5 ألعاب (د.أ):</label>
                <input type="number" step="0.05" min="0.1" name="pack5Price" class="text-input" dir="ltr" value="${escapeHtml(String(mon.pack5Price ?? 2.0))}" />
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">💾 حفظ إعدادات كليك والإعلانات</button>
          </form>
        `;
      } else if (sectionKey === "payments") {
        tabContent = `
          <div class="admin-kpi-row">
            <div class="admin-kpi-card">
              <span>إجمالي المبيعات المعتمدة</span>
              <strong>${totalApprovedSales.toFixed(2)} د.أ</strong>
            </div>
            <div class="admin-kpi-card">
              <span>طلبات معلّقة</span>
              <strong style="color:#fbbf24;">${pendingPays.length}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>طلبات معتمدة</span>
              <strong style="color:#34d399;">${approvedPays.length}</strong>
            </div>
          </div>

          <h4 class="admin-subhead">⏳ حوالات كليك المعلّقة (${pendingPays.length})</h4>
          ${
            pendingPays.length === 0
              ? `<div class="platform-empty-box">لا توجد حوالات كليك معلّقة حالياً.</div>`
              : `<div class="admin-records-list">
                  ${pendingPays
                    .map(
                      (r) => `
                    <div class="admin-record-card">
                      <div class="admin-record-main">
                        <div class="admin-record-title-row">
                          <strong>👤 ${escapeHtml(r.senderName || "غير محدد")}</strong>
                          <span class="admin-pay-status is-pending">⏳ قيد المراجعة</span>
                        </div>
                        <span>💎 ${Number(r.gamesCount) || 1} لعبة • <strong>${Number(r.amount || 0).toFixed(2)} د.أ</strong></span>
                        ${r.referenceNote ? `<span class="platform-muted-note">📝 ${escapeHtml(r.referenceNote)}</span>` : ""}
                        <span class="platform-muted-note">🕒 ${escapeHtml(formatDateTimeAr(r.createdAt))}</span>
                      </div>
                      <div class="admin-record-actions">
                        <button type="button" class="btn btn-primary btn-xs" data-approve-pay="${escapeHtml(r.id)}">✅ موافقة وتفعيل الرصيد</button>
                        <button type="button" class="btn btn-danger-outline btn-xs" data-reject-pay="${escapeHtml(r.id)}">❌ رفض</button>
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }

          ${
            pays.filter((r) => r.status !== "pending").length > 0
              ? `
                <h4 class="admin-subhead" style="margin-top:16px;">📋 سجل الحوالات السابقة</h4>
                <div class="admin-records-list">
                  ${pays
                    .filter((r) => r.status !== "pending")
                    .slice(0, 15)
                    .map(
                      (r) => `
                    <div class="admin-record-card is-processed">
                      <div class="admin-record-main">
                        <div class="admin-record-title-row">
                          <strong>${escapeHtml(r.senderName || "غير محدد")}</strong>
                          <span class="admin-pay-status ${r.status === "approved" ? "is-approved" : "is-rejected"}">
                            ${r.status === "approved" ? "✅ تمت الموافقة" : "❌ مرفوض"}
                          </span>
                        </div>
                        <span>${Number(r.gamesCount) || 1} لعبة • ${Number(r.amount || 0).toFixed(2)} د.أ</span>
                      </div>
                      <span class="platform-muted-note">${escapeHtml(formatDateTimeAr(r.reviewedAt || r.createdAt))}</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>
              `
              : ""
          }
        `;
      } else if (sectionKey === "suggestions") {
        tabContent = `
          <h4 class="admin-subhead">💡 اقتراحات الفئات (${sugs.length})</h4>
          ${
            sugs.length === 0
              ? `<div class="platform-empty-box">لا توجد اقتراحات فئات بعد.</div>`
              : `<div class="admin-records-list">
                  ${sugs
                    .map(
                      (s) => `
                    <div class="admin-record-card${s.status === "added" ? " is-processed" : ""}">
                      <div class="admin-record-main">
                        <strong>✨ ${escapeHtml(s.categoryName || "")}</strong>
                        ${s.description ? `<span>${escapeHtml(s.description)}</span>` : ""}
                        <span class="platform-muted-note">بواسطة: ${escapeHtml(s.playerName || "لاعب")} • ${escapeHtml(formatDateTimeAr(s.createdAt))}</span>
                      </div>
                      <div class="admin-record-actions">
                        ${
                          s.status === "added"
                            ? `<span class="flagged-sync-pill is-sent">✅ تمت الإضافة</span>`
                            : `<button type="button" class="btn btn-primary btn-xs" data-add-sug="${escapeHtml(s.id)}">✅ تمت الإضافة وإرسال إشعار</button>`
                        }
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }
        `;
      } else if (sectionKey === "bugs") {
        tabContent = `
          <h4 class="admin-subhead">🐞 سجل بلاغات المشاكل (${bugs.length})</h4>
          ${
            bugs.length === 0
              ? `<div class="platform-empty-box">لا توجد بلاغات مشاكل مسجّلة حالياً.</div>`
              : `<div class="admin-records-list">
                  ${bugs
                    .map(
                      (b) => `
                    <div class="admin-record-card${b.status === "resolved" ? " is-processed" : ""}">
                      <div class="admin-record-main">
                        <strong>🐞 ${escapeHtml(b.gameName || "عام")}</strong>
                        <span>${escapeHtml(b.description || "")}</span>
                        <span class="platform-muted-note">
                          ${b.playerEmail ? `📧 ${escapeHtml(b.playerEmail)} • ` : ""}
                          ${b.hasScreenshot ? `📎 مرفق صورة (${escapeHtml(b.screenshotName || "صورة")}) • ` : ""}
                          ${escapeHtml(formatDateTimeAr(b.createdAt))}
                        </span>
                      </div>
                      <div class="admin-record-actions">
                        ${
                          b.status === "resolved"
                            ? `<span class="flagged-sync-pill is-sent">✓ تم الحل</span>`
                            : `<button type="button" class="btn btn-secondary btn-xs" data-resolve-bug="${escapeHtml(b.id)}">✓ تم الحل</button>`
                        }
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }
        `;
      } else if (sectionKey === "community") {
        tabContent = `${this._buildSectionHtml("suggestions", ctx)}<div style="margin-top:18px;">${this._buildSectionHtml("bugs", ctx)}</div>`;
      } else if (sectionKey === "feudSurveys") {
        const packs =
          window.SeenJeemFamilyFeudBank && Array.isArray(window.SeenJeemFamilyFeudBank.FEUD_PACKS)
            ? window.SeenJeemFamilyFeudBank.FEUD_PACKS.filter((pk) => pk.id !== "all")
            : [
                { id: "daily_life", label: "حياة يومية ومواقف أردنية وعربية" },
                { id: "food_kitchen", label: "أكل ومطبخ" },
                { id: "habits_awkward", label: "مواقف محرجة وعادات" },
                { id: "family_challenge", label: "تحدي العائلة" },
                { id: "crowd-sports", label: "كرة قدم ورياضة" },
                { id: "crowd-entertainment", label: "دراما وسينما وطرب" }
              ];

        tabContent = `
          <form id="admin-feud-survey-form" class="platform-form" style="margin-bottom:16px;">
            <h4 class="admin-subhead">➕ إضافة سؤال «استطلاع الأسبوع» الجديد (تحدي الجمهور)</h4>
            <div class="admin-form-grid">
              <div class="platform-field" style="grid-column:1 / -1;">
                <label class="input-label">نص سؤال الاستطلاع:</label>
                <input type="text" name="question" class="text-input" maxlength="180" required placeholder="مثال: أشهر أكلة يطلبها الأردنيون يوم الجمعة؟" />
              </div>
              <div class="platform-field">
                <label class="input-label">الحزمة الموضوعية:</label>
                <select name="pack" class="text-input">
                  ${packs.map((pk) => `<option value="${escapeHtml(pk.id)}">${escapeHtml(pk.icon || "🗂️")} ${escapeHtml(pk.label)}</option>`).join("")}
                </select>
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">🗳️ نشر سؤال الاستطلاع للجمهور</button>
          </form>

          <h4 class="admin-subhead">📊 استطلاعات الجمهور وإجاباتها المجمّعة (${surveys.length})</h4>
          ${
            surveys.length === 0
              ? `<div class="platform-empty-box">لا توجد استطلاعات بعد. أضف سؤال استطلاع أعلاه ليشارك الزوار بإجاباتهم!</div>`
              : `<div class="admin-records-list">
                  ${surveys
                    .map((sv) => {
                      const agg = this._aggregateSurveyResponses(sv.responses);
                      const packObj = packs.find((pk) => pk.id === sv.pack);
                      const canPublish = agg.length >= 4 && sv.status !== "published";
                      return `
                        <div class="admin-record-card${sv.status === "published" ? " is-processed" : ""}" style="flex-direction:column;align-items:stretch;gap:10px;">
                          <div class="admin-record-main">
                            <strong>🗳️ ${escapeHtml(sv.question)}</strong>
                            <span class="platform-muted-note">
                              ${packObj ? `${escapeHtml(packObj.icon || "🗂️")} ${escapeHtml(packObj.label)} • ` : ""}
                              عدد الإجابات: <strong>${sv.responseCount}</strong> •
                              الحالة: <strong>${sv.status === "published" ? "✅ منشور في بنك تحدي الجمهور" : sv.status === "closed" ? "🔒 مغلق" : "🟢 نشط للتصويت"}</strong>
                            </span>
                            ${
                              agg.length > 0
                                ? `<div class="admin-survey-agg-list">
                                     ${agg
                                       .map(
                                         (item, i) =>
                                           `<span class="admin-survey-agg-chip">#${i + 1} ${escapeHtml(item.text)} <strong>(${item.count} صوت ≈ ${item.points}%)</strong></span>`
                                       )
                                       .join("")}
                                   </div>`
                                : `<span class="platform-muted-note">لم تصل إجابات من الزوار بعد.</span>`
                            }
                          </div>
                          <div class="admin-record-actions" style="justify-content:flex-start;flex-wrap:wrap;">
                            ${
                              sv.status === "published"
                                ? `<span class="flagged-sync-pill is-sent">✅ تم التحويل لسؤال رسمي</span>`
                                : `<button type="button" class="btn btn-primary btn-xs" data-publish-survey="${escapeHtml(sv.id)}" ${canPublish ? "" : "disabled"} title="${canPublish ? "تحويل مباشر إلى بنك أسئلة تحدي الجمهور" : "يحتاج 4 إجابات مختلفة على الأقل"}">
                                     ✨ تحويل إلى سؤال Family Feud رسمي (${agg.length}/4+)
                                   </button>`
                            }
                            ${
                              sv.status !== "published"
                                ? `<button type="button" class="btn btn-secondary btn-xs" data-toggle-survey="${escapeHtml(sv.id)}" data-next-status="${sv.status === "active" ? "closed" : "active"}">
                                     ${sv.status === "active" ? "🔒 إغلاق التصويت" : "🟢 إعادة الفتح"}
                                   </button>`
                                : ""
                            }
                            <button type="button" class="btn btn-danger-outline btn-xs" data-delete-survey="${escapeHtml(sv.id)}">🗑️ حذف</button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
          }
        `;
      }

      return tabContent;
    }

    _syncWorkspaceBadges(ctx) {
      const finBadge = document.getElementById("admin-tab-finance-badge");
      if (finBadge) {
        const n = ctx.pendingPays.length;
        finBadge.textContent = String(n);
        finBadge.hidden = n === 0;
      }

      const commBadge = document.getElementById("admin-tab-community-badge");
      if (commBadge) {
        const n = ctx.pendingPlayerSubsCount + ctx.pendingSugsCount;
        commBadge.textContent = String(n);
        commBadge.hidden = n === 0;
      }

      const repBadge = document.getElementById("admin-tab-reports-badge");
      const totalReports = ctx.openFlaggedCount + ctx.openBugsCount;
      if (repBadge) {
        repBadge.textContent = String(totalReports);
        repBadge.hidden = totalReports === 0;
      }

      const kpiRep = document.getElementById("admin-kpi-reports");
      const kpiRepCard = document.getElementById("admin-kpi-reports-card");
      if (kpiRep) kpiRep.textContent = String(totalReports);
      if (kpiRepCard) kpiRepCard.classList.toggle("is-alert", totalReports > 0);
    }

    _renderEmbeddedSlots(ctx) {
      const financeSlot = document.getElementById("admin-ws-platform-finance-slot");
      const communitySlot = document.getElementById("admin-ws-platform-community-slot");
      const reportsSlot = document.getElementById("admin-ws-platform-reports-slot");
      const controlsSlot = document.getElementById("admin-ws-platform-controls-slot");
      if (!financeSlot && !communitySlot && !reportsSlot && !controlsSlot) return;

      this._syncWorkspaceBadges(ctx);

      const feedbackBanner = this._feedback
        ? `<div class="bank-feedback-box is-${escapeHtml(this._feedbackKind)}" aria-live="polite">${escapeHtml(this._feedback)}</div>`
        : "";
      const loadingBanner = this._loading
        ? `<div class="platform-empty-box">⏳ جاري تحميل أحدث بيانات المنصة من Firebase...</div>`
        : "";

      const renderRefreshBtn = () =>
        `<button type="button" class="btn btn-secondary btn-xs" data-admin-platform-refresh ${this._loading ? "disabled" : ""}>🔄 تحديث البيانات</button>`;

      if (financeSlot) {
        financeSlot.innerHTML = `
          ${feedbackBanner}
          ${loadingBanner}
          <section id="admin-ws-card-payments" class="bank-section" aria-label="حوالات كليك الواردة">
            <div class="bank-section-header">
              <h3 class="bank-section-title">💳 حوالات كليك الواردة والموافقات</h3>
              ${renderRefreshBtn()}
            </div>
            ${this._buildSectionHtml("payments", ctx)}
          </section>

          <section id="admin-ws-card-monetization" class="bank-section" aria-label="إعدادات بيانات كليك والأسعار والإعلانات">
            <div class="bank-section-header">
              <h3 class="bank-section-title">⚙️ إعدادات بيانات كليك (CliQ) والأسعار والإعلانات</h3>
            </div>
            ${this._buildSectionHtml("monetization", ctx)}
          </section>

          <section id="admin-ws-card-siteinfo" class="bank-section" aria-label="تعديل بيانات الاتصال ومعلومات الموقع">
            <div class="bank-section-header">
              <h3 class="bank-section-title">🌐 تعديل بيانات الاتصال ومعلومات الموقع</h3>
            </div>
            ${this._buildSectionHtml("siteInfo", ctx)}
          </section>
        `;
        this._bindSectionEvents(financeSlot, ctx);
      }

      if (communitySlot) {
        communitySlot.innerHTML = `
          ${feedbackBanner}
          ${loadingBanner}
          <section id="admin-ws-card-submissions" class="bank-section" aria-label="طلبات فئات اللاعبين">
            <div class="bank-section-header">
              <h3 class="bank-section-title">📥 طلبات فئات اللاعبين (${ctx.pendingPlayerSubsCount} معلّق)</h3>
              ${renderRefreshBtn()}
            </div>
            ${this._buildSectionHtml("playerSubmissions", ctx)}
          </section>

          <section id="admin-ws-card-suggestions" class="bank-section" aria-label="اقتراحات الفئات">
            <div class="bank-section-header">
              <h3 class="bank-section-title">💡 اقتراحات الفئات من اللاعبين</h3>
            </div>
            ${this._buildSectionHtml("suggestions", ctx)}
          </section>

          <section id="admin-ws-card-surveys" class="bank-section" aria-label="استطلاعات الجمهور">
            <div class="bank-section-header">
              <h3 class="bank-section-title">🗳️ استطلاعات الجمهور (تحدي الجمهور)</h3>
            </div>
            ${this._buildSectionHtml("feudSurveys", ctx)}
          </section>
        `;
        this._bindSectionEvents(communitySlot, ctx);
      }

      if (reportsSlot) {
        reportsSlot.innerHTML = `
          ${feedbackBanner}
          ${loadingBanner}
          <section id="admin-ws-card-flagged-queue" class="bank-section" aria-label="صندوق بلاغات الأسئلة السحابي">
            <div class="bank-section-header">
              <h3 class="bank-section-title">🚩 صندوق بلاغات الأسئلة السحابي والإخفاء المؤقت</h3>
              ${renderRefreshBtn()}
            </div>
            ${this._buildSectionHtml("flaggedQueue", ctx)}
          </section>

          <section id="admin-ws-card-bugs" class="bank-section" aria-label="سجل بلاغات المشاكل والأعطال">
            <div class="bank-section-header">
              <h3 class="bank-section-title">🐞 بلاغات المشاكل والأعطال (${ctx.openBugsCount} مفتوح)</h3>
            </div>
            ${this._buildSectionHtml("bugs", ctx)}
          </section>
        `;
        this._bindSectionEvents(reportsSlot, ctx);
      }

      if (controlsSlot) {
        controlsSlot.innerHTML = `
          ${feedbackBanner}
          ${loadingBanner}
          <section id="admin-ws-card-livemonitor" class="bank-section" aria-label="المراقب الحي للغرف">
            <div class="bank-section-header">
              <h3 class="bank-section-title">📡 المراقب الحي وتنظيف الغرف الخاملة</h3>
              ${renderRefreshBtn()}
            </div>
            ${this._buildSectionHtml("liveMonitor", ctx)}
          </section>

          <section id="admin-ws-card-controls" class="bank-section" aria-label="مفاتيح التحكم الفورية والبنر وحالة الفئات">
            <div class="bank-section-header">
              <h3 class="bank-section-title">🎛️ مفاتيح التحكم، البنر الإعلاني، وحالة الفئات</h3>
            </div>
            ${this._buildSectionHtml("controls", ctx)}
          </section>

          <section id="admin-ws-card-visualhealth" class="bank-section" aria-label="صحة الأصول والصور البصرية">
            <div class="bank-section-header">
              <h3 class="bank-section-title">🖼️ صحة الأصول والصور البصرية</h3>
            </div>
            ${this._buildSectionHtml("visualHealth", ctx)}
          </section>
        `;
        this._bindSectionEvents(controlsSlot, ctx);
      }
    }

    _render() {
      const ctx = this._buildContext();
      const standaloneOpen = Boolean(this._el && this._el.classList.contains("open"));

      if (this._hasEmbeddedSlots() && !standaloneOpen) {
        this._renderEmbeddedSlots(ctx);
        return;
      }

      if (!this._el) return;
      const {
        pendingPays,
        pendingSugsCount,
        openBugsCount,
        openFlaggedCount,
        activeSurveysCount,
        pendingPlayerSubsCount,
        liveMon
      } = ctx;
      const tabContent = this._buildSectionHtml(this._activeTab, ctx);

      this._el.innerHTML = `
        <div class="modal-card platform-modal-card admin-dash-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>🛡️</span> لوحة تحكم إدارة «تعليلة»</h2>
              <p class="bank-sources-summary">إدارة معلومات الموقع، كليك، طلبات التفعيل، الاقتراحات، والبلاغات</p>
            </div>
            <div class="bara-header-actions">
              <button type="button" id="btn-admin-open-play-sim-top" class="btn btn-steal-win btn-xs">
                🧪 محاكي اللعب
              </button>
              <button type="button" id="btn-open-community-admin-fullpage" class="btn btn-ai-glow btn-xs" style="position:relative;">
                📚 إدارة الأسئلة ${pendingPlayerSubsCount > 0 ? `<span class="admin-tab-red-badge">${pendingPlayerSubsCount}</span>` : ""}
              </button>
              <button type="button" id="btn-admin-dash-refresh" class="btn btn-secondary btn-xs" ${this._loading ? "disabled" : ""}>🔄 تحديث</button>
              <button type="button" id="btn-close-admin-dash" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
            </div>
          </div>

          <div class="admin-qstudio-launch-card" id="admin-qstudio-card">
            <div class="admin-qstudio-launch-main">
              <div class="admin-qstudio-launch-title">
                <span>📚</span>
                <strong>إدارة الأسئلة والفئات (مركز التحكم الكامل)</strong>
                ${pendingPlayerSubsCount > 0 ? `<span class="admin-tab-red-badge">${pendingPlayerSubsCount} طلب معلّق</span>` : ""}
              </div>
              <p class="platform-muted-note" style="margin:4px 0 0;">
                صفحة كاملة بملء الشاشة للتحكم بجميع الفئات الرسمية وفئات اللاعبين، نقل المجموعات، تغيير الأغلفة، تعديل/حذف/إضافة الأسئلة، والاستيراد المباشر بالذكاء الاصطناعي.
              </p>
            </div>
            <div class="admin-qstudio-launch-actions">
              <button type="button" class="btn btn-primary btn-sm" id="btn-launch-smart-q-studio">🎛️ استوديو الأسئلة الذكي</button>
              <button type="button" class="btn btn-ai-glow btn-sm" data-open-qstudio-tab="official">📚 فتح إدارة الأسئلة</button>
              <button type="button" class="btn btn-secondary btn-xs" data-open-qstudio-tab="pending">
                📥 طلبات اللاعبين ${pendingPlayerSubsCount > 0 ? `(${pendingPlayerSubsCount})` : ""}
              </button>
              <button type="button" class="btn btn-gold-outline btn-xs" data-open-qstudio-tab="aiImport">🤖 إضافة بـ AI</button>
            </div>
          </div>

          <div class="admin-dash-tabs" role="tablist">
            <button type="button" class="admin-dash-tab${this._activeTab === "liveMonitor" ? " active" : ""}" data-admin-tab="liveMonitor">
              📡 المراقب الحي ${liveMon && liveMon.activeRooms > 0 ? `(${liveMon.activeRooms})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "playerSubmissions" ? " active" : ""}" data-admin-tab="playerSubmissions">
              📥 طلبات فئات اللاعبين ${pendingPlayerSubsCount > 0 ? `<span class="admin-tab-red-badge">${pendingPlayerSubsCount}</span>` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "flaggedQueue" ? " active" : ""}" data-admin-tab="flaggedQueue">
              🚩 بلاغات الأسئلة ${openFlaggedCount > 0 ? `(${openFlaggedCount})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "controls" ? " active" : ""}" data-admin-tab="controls">
              🎛️ التحكم والفئات
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "playSimulator" ? " active" : ""}" data-admin-tab="playSimulator">
              🧪 محاكي اللعب
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "visualHealth" ? " active" : ""}" data-admin-tab="visualHealth">
              🖼️ صحة الصور
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "payments" ? " active" : ""}" data-admin-tab="payments">
              💳 طلبات كليك ${pendingPays.length > 0 ? `(${pendingPays.length})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "community" ? " active" : ""}" data-admin-tab="community">
              💡 الاقتراحات والبلاغات ${pendingSugsCount + openBugsCount > 0 ? `(${pendingSugsCount + openBugsCount})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "feudSurveys" ? " active" : ""}" data-admin-tab="feudSurveys">
              🗳️ استطلاعات الجمهور ${activeSurveysCount > 0 ? `(${activeSurveysCount})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "monetization" ? " active" : ""}" data-admin-tab="monetization">
              ⚙️ كليك والإعلانات
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "siteInfo" ? " active" : ""}" data-admin-tab="siteInfo">
              🌐 معلومات الموقع
            </button>
          </div>

          <div class="bank-modal-scroll-body platform-modal-body">
            ${this._feedback ? `<div class="bank-feedback-box is-${escapeHtml(this._feedbackKind)}" style="margin-bottom:12px;">${escapeHtml(this._feedback)}</div>` : ""}
            ${this._loading ? `<div class="platform-empty-box">⏳ جاري تحميل البيانات...</div>` : tabContent}
          </div>
        </div>
      `;

      const launchAdminPlaySimulator = async () => {
        if (
          !window.SeenJeemAdminConfig ||
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin !== "function" ||
          !window.SeenJeemAdminConfig.isCurrentUserAdmin()
        ) {
          return;
        }
        try {
          if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
            await window.TaaleelahLazyLoader.ensureBundle("admin:tv-simulator");
          }
          if (window.TaaleelahTvSimulator && typeof window.TaaleelahTvSimulator.openAdminWorkspace === "function") {
            window.TaaleelahTvSimulator.openAdminWorkspace({ autoProvision: true, botCount: 6, audienceCount: 2 });
          }
        } catch (err) {
          showToast("⚠️ تعذّر تحميل محاكي اللعب، يرجى المحاولة مجدداً.", "error");
        }
      };

      const topPlaySimBtn = this._el.querySelector("#btn-admin-open-play-sim-top");
      if (topPlaySimBtn) {
        topPlaySimBtn.addEventListener("click", () => launchAdminPlaySimulator());
      }

      const closeBtn = this._el.querySelector("#btn-close-admin-dash");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      const smartStudioBtn = this._el.querySelector("#btn-launch-smart-q-studio");
      if (smartStudioBtn) {
        smartStudioBtn.addEventListener("click", () => {
          if (
            window.AlMaidanAdminQuestionStudio &&
            typeof window.AlMaidanAdminQuestionStudio.open === "function"
          ) {
            this.close();
            window.AlMaidanAdminQuestionStudio.open();
          }
        });
      }
      const openFullPageBtn = this._el.querySelector("#btn-open-community-admin-fullpage");
      if (openFullPageBtn) {
        openFullPageBtn.addEventListener("click", () => {
          const studioPage = window.AlMaidanQuestionsStudio || window.AlMaidanCommunityAdminPage;
          if (studioPage && typeof studioPage.open === "function") {
            studioPage.open({ tab: pendingPlayerSubsCount > 0 ? "pending" : "official", returnToAdminDash: true });
          }
        });
      }
      this._el.querySelectorAll("[data-open-qstudio-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const studioPage = window.AlMaidanQuestionsStudio || window.AlMaidanCommunityAdminPage;
          if (studioPage && typeof studioPage.open === "function") {
            studioPage.open({ tab: btn.dataset.openQstudioTab || "official", returnToAdminDash: true });
          }
        });
      });

      const refBtn = this._el.querySelector("#btn-admin-dash-refresh");
      if (refBtn) refBtn.addEventListener("click", () => this.refreshData());
      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };

      this._el.querySelectorAll("[data-admin-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._activeTab = btn.dataset.adminTab || "liveMonitor";
          this._reviewingSub = null;
          this._feedback = "";
          this._render();
          if (this._activeTab === "playSimulator") {
            launchAdminPlaySimulator();
          }
        });
      });

      this._bindSectionEvents(this._el, ctx);
    }

    _bindSectionEvents(rootEl, ctx) {
      if (!rootEl) return;
      const { p, pays, sugs, bugs, surveys } = ctx;

      rootEl.querySelectorAll("[data-admin-platform-refresh]").forEach((btn) => {
        btn.addEventListener("click", () => this.refreshData());
      });

      const triggerFileDownload = (filename, content, mimeType) => {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      };

      const exportMissingCsvBtn = rootEl.querySelector("#btn-admin-export-missing-csv");
      if (exportMissingCsvBtn) {
        exportMissingCsvBtn.addEventListener("click", () => {
          const report = this._lastVisualHealthReport || this._computeVisualAssetsHealth();
          const escCsv = (val) => `"${String(val || "").replace(/"/g, '""')}"`;
          const lines = ["categoryId,categoryName,questionId,missingPath"];
          (report.missingEntries || []).forEach((m) => {
            lines.push([escCsv(m.categoryId), escCsv(m.categoryName), escCsv(m.questionId), escCsv(m.path)].join(","));
          });
          const stamp = new Date().toISOString().slice(0, 10);
          triggerFileDownload(`taaleelah-missing-images-${stamp}.csv`, "\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8");
          showToast(`📥 تم تصدير ${report.missingEntries.length} مسار ناقص (CSV)!`, "success");
        });
      }

      const exportMissingJsonBtn = rootEl.querySelector("#btn-admin-export-missing-json");
      if (exportMissingJsonBtn) {
        exportMissingJsonBtn.addEventListener("click", () => {
          const report = this._lastVisualHealthReport || this._computeVisualAssetsHealth();
          const payload = {
            generatedAt: new Date().toISOString(),
            manifestVerifiedCount: report.totalVerifiedFilesCount,
            visualCategoriesScanned: report.rows.length,
            playableCategoriesCount: report.playableCatsCount,
            ready100Count: report.readyCount,
            totalMissingImageRefs: report.totalMissingFiles,
            categories: report.rows,
            missingEntries: report.missingEntries
          };
          const stamp = new Date().toISOString().slice(0, 10);
          triggerFileDownload(`taaleelah-missing-images-${stamp}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
          showToast(`📦 تم تصدير تقرير النواقص الكامل (${report.missingEntries.length} ملف JSON)!`, "success");
        });
      }

      // أحداث تبويب «📥 طلبات فئات اللاعبين» (فتح المعاينة / تعديل / حذف سؤال / موافقة / رفض)
      rootEl.querySelectorAll("[data-admin-sub-open]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = (this._data.playerSubmissions || []).find((s) => s.id === btn.dataset.adminSubOpen);
          if (!found) return;
          this._reviewingSub = JSON.parse(JSON.stringify(found));
          this._rejectReason = found.rejectReason || "";
          this._feedback = "";
          this._render();
        });
      });

      rootEl.querySelector("#btn-admin-sub-back")?.addEventListener("click", () => {
        this._reviewingSub = null;
        this._feedback = "";
        this._render();
      });

      const syncReviewDraftFromDom = () => {
        if (!this._reviewingSub) return;
        const nameInp = rootEl.querySelector("#admin-sub-catname");
        if (nameInp) this._reviewingSub.categoryName = nameInp.value.trim();
        const qs = Array.isArray(this._reviewingSub.questions) ? this._reviewingSub.questions : [];
        rootEl.querySelectorAll("[data-admin-sub-field]").forEach((inp) => {
          const idx = Number(inp.dataset.qIdx);
          const field = inp.dataset.adminSubField;
          if (!qs[idx]) return;
          qs[idx][field] = field === "points" ? Number(inp.value) || 200 : inp.value.trim();
        });
        rootEl.querySelectorAll("[data-admin-sub-ans-text]").forEach((inp) => {
          const [qIdx, aIdx] = String(inp.dataset.adminSubAnsText || "").split(":").map(Number);
          if (qs[qIdx] && Array.isArray(qs[qIdx].answers) && qs[qIdx].answers[aIdx]) {
            qs[qIdx].answers[aIdx].text = inp.value.trim();
          }
        });
        rootEl.querySelectorAll("[data-admin-sub-ans-pts]").forEach((inp) => {
          const [qIdx, aIdx] = String(inp.dataset.adminSubAnsPts || "").split(":").map(Number);
          if (qs[qIdx] && Array.isArray(qs[qIdx].answers) && qs[qIdx].answers[aIdx]) {
            qs[qIdx].answers[aIdx].points = Math.max(1, Math.round(Number(inp.value) || 1));
          }
        });
      };

      rootEl.querySelectorAll("[data-admin-sub-del-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncReviewDraftFromDom();
          const idx = Number(btn.dataset.adminSubDelQ);
          if (this._reviewingSub && Array.isArray(this._reviewingSub.questions) && idx >= 0) {
            this._reviewingSub.questions.splice(idx, 1);
            this._render();
          }
        });
      });

      rootEl.querySelector("#btn-admin-sub-approve")?.addEventListener("click", async (e) => {
        if (!this._reviewingSub) return;
        syncReviewDraftFromDom();
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const res = await p.approvePendingSubmission(this._reviewingSub.id, this._reviewingSub);
          this._reviewingSub = null;
          this._feedbackKind = "success";
          this._feedback = `✅ تمت الموافقة على الفئة «${res.publicRecord.categoryName}» ونشرها فوراً لجميع لاعبي المنصة!`;
          showToast("✅ تم نشر الفئة للجميع بنجاح!", "success");
          await this.refreshData();
        } catch (err) {
          btn.disabled = false;
          this._feedbackKind = "error";
          this._feedback = friendlyErr(err, "تعذّر اعتماد الفئة ونشرها.");
          this._render();
        }
      });

      rootEl.querySelector("#btn-admin-sub-reject")?.addEventListener("click", async (e) => {
        if (!this._reviewingSub) return;
        const reasonInp = rootEl.querySelector("#admin-sub-reject-reason");
        const reason = reasonInp ? reasonInp.value.trim() : "";
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          await p.rejectPendingSubmission(this._reviewingSub.id, reason);
          this._reviewingSub = null;
          this._rejectReason = "";
          this._feedbackKind = "info";
          this._feedback = "❌ تم رفض الطلب وإشعار اللاعب.";
          showToast("تم رفض الطلب.", "info");
          await this.refreshData();
        } catch (err) {
          btn.disabled = false;
          this._feedbackKind = "error";
          this._feedback = friendlyErr(err, "تعذّر رفض الطلب.");
          this._render();
        }
      });

      const cleanupBtn = rootEl.querySelector("#btn-admin-cleanup-rooms");
      const promoBgFile = rootEl.querySelector("#admin-promo-bg-file");
      if (promoBgFile) {
        promoBgFile.addEventListener("change", async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          try {
            const reader = new FileReader();
            const rawUrl = await new Promise((res, rej) => {
              reader.onload = () => res(String(reader.result || ""));
              reader.onerror = () => rej(new Error("تعذّر قراءة الصورة."));
              reader.readAsDataURL(file);
            });
            const img = new Image();
            await new Promise((res, rej) => {
              img.onload = res;
              img.onerror = () => rej(new Error("صورة غير صالحة."));
              img.src = rawUrl;
            });
            const canvas = document.createElement("canvas");
            canvas.width = 900;
            canvas.height = 380;
            const ctx2d = canvas.getContext("2d");
            const sR = img.naturalWidth / img.naturalHeight;
            const dR = 900 / 380;
            let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
            if (sR > dR) {
              sw = Math.round(img.naturalHeight * dR);
              sx = Math.round((img.naturalWidth - sw) / 2);
            } else {
              sh = Math.round(img.naturalWidth / dR);
              sy = Math.round((img.naturalHeight - sh) / 2);
            }
            ctx2d.drawImage(img, sx, sy, sw, sh, 0, 0, 900, 380);
            const webp = canvas.toDataURL("image/webp", 0.72);
            const bgInp = rootEl.querySelector("#admin-promo-bg-input");
            if (bgInp) bgInp.value = webp;
            showToast("✅ تم تجهيز وضغط صورة خلفية الإعلان!", "success");
          } catch (err) {
            showToast(`❌ ${(err && err.message) || "تعذّر معالجة الصورة"}`, "error");
          }
          e.target.value = "";
        });
      }

      const heroPromoForm = rootEl.querySelector("#admin-hero-promo-form");
      if (heroPromoForm) {
        heroPromoForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(heroPromoForm);
          const btn = heroPromoForm.querySelector("button[type='submit']");
          if (btn) btn.disabled = true;
          try {
            await p.saveHeroPromoSlide({
              isActive: heroPromoForm.querySelector("input[name='isActive']").checked,
              badge: String(fd.get("badge") || "").trim(),
              title: String(fd.get("title") || "").trim(),
              subtitle: String(fd.get("subtitle") || "").trim(),
              ctaText: String(fd.get("ctaText") || "").trim(),
              ctaAction: String(fd.get("ctaAction") || "family_feud").trim(),
              ctaUrl: String(fd.get("ctaUrl") || "").trim(),
              bgImage: String(fd.get("bgImage") || "").trim()
            });
            this._feedbackKind = "success";
            this._feedback = "📢 تم حفظ إعلان البنر الرئيسي وتحديثه فوراً لجميع اللاعبين!";
            showToast("📢 تم حفظ إعلان البنر الرئيسي!", "success");
            this._render();
          } catch (err) {
            if (btn) btn.disabled = false;
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر حفظ إعلان البنر.");
            this._render();
          }
        });
      }

      if (cleanupBtn) {
        cleanupBtn.addEventListener("click", async () => {
          cleanupBtn.disabled = true;
          try {
            const res = await p.cleanupStaleRooms(24 * 60 * 60 * 1000);
            this._feedbackKind = "success";
            this._feedback = `🧹 تم فحص ${res.checkedCount} غرفة وحذف ${res.deletedCount} غرفة خاملة (+24 ساعة).`;
            showToast(`🧹 تم تنظيف ${res.deletedCount} غرفة خاملة!`, "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تنظيف الغرف الخاملة.");
            this._render();
          }
        });
      }

      rootEl.querySelectorAll("[data-review-qflag]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const repId = btn.dataset.reviewQflag;
          const src = btn.dataset.qflagSource;
          const qid = btn.dataset.qflagQid;
          btn.disabled = true;
          try {
            if (src === "firebase" && repId) {
              await p.markFlaggedQuestionReviewed(repId);
            }
            if (qid && window.SeenJeemFlaggedStore && typeof window.SeenJeemFlaggedStore.unflagQuestion === "function") {
              window.SeenJeemFlaggedStore.unflagQuestion(qid);
            }
            showToast("✓ تمت مراجعة البلاغ وإغلاقه.", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تحديث حالة البلاغ.");
            this._render();
          }
        });
      });

      rootEl.querySelectorAll("[data-toggle-disable-q]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const qid = btn.dataset.toggleDisableQ;
          const disable = btn.dataset.disableNext === "1";
          btn.disabled = true;
          try {
            await p.toggleDisableQuestion({
              questionId: qid,
              categoryId: btn.dataset.disableCat || "",
              categoryName: btn.dataset.disableCatname || "",
              reason: btn.dataset.disableReason || "",
              disable
            });
            showToast(disable ? "🚫 تم إخفاء السؤال مؤقتاً من اللوحة!" : "↩️ تمت إعادة تفعيل السؤال!", "success");
            this._render();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تحديث حالة السؤال.");
            this._render();
          }
        });
      });

      const forceSyncBtn = rootEl.querySelector("#btn-admin-force-sync");
      if (forceSyncBtn) {
        forceSyncBtn.addEventListener("click", async () => {
          forceSyncBtn.disabled = true;
          try {
            const res = await p.bumpDataVersion();
            if (typeof p.bumpBankVersion === "function") {
              await p.bumpBankVersion().catch(() => {});
            }
            if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
              try { window.SeenJeemCategoryBrowser.clearCoverCache(); } catch (_e) {}
            }
            if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
              window.SeenJeemHostBridge.refreshCustomPacks();
            }
            this._feedbackKind = "success";
            this._feedback = `🚀 تم رفع نسخة البيانات إلى v${res.dataVersion} وتحديث إصدار البنك — سيقوم التطبيق لدى جميع اللاعبين بتحديث الفئات والكاش فوراً!`;
            showToast(`🚀 تم فرض تحديث البيانات والكاش (v${res.dataVersion})!`, "success");
            this._render();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر فرض تحديث البيانات.");
            this._render();
          }
        });
      }

      const openTvSimBtn = rootEl.querySelector("#btn-admin-open-tv-simulator");
      const launchWsBtn = rootEl.querySelector("#btn-admin-launch-play-sim-workspace");
      const handleOpenIntegratedSim = async () => {
        if (
          !window.SeenJeemAdminConfig ||
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin !== "function" ||
          !window.SeenJeemAdminConfig.isCurrentUserAdmin()
        ) {
          return;
        }
        try {
          if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
            await window.TaaleelahLazyLoader.ensureBundle("admin:tv-simulator");
          }
          if (window.TaaleelahTvSimulator && typeof window.TaaleelahTvSimulator.openAdminWorkspace === "function") {
            window.TaaleelahTvSimulator.openAdminWorkspace({ autoProvision: true, botCount: 6, audienceCount: 2 });
          }
        } catch (_err) {
          showToast("⚠️ تعذّر فتح محاكي اللعب.", "error");
        }
      };
      if (openTvSimBtn) openTvSimBtn.addEventListener("click", handleOpenIntegratedSim);
      if (launchWsBtn) launchWsBtn.addEventListener("click", handleOpenIntegratedSim);

      const settingsForm = rootEl.querySelector("#admin-site-settings-form");
      if (settingsForm) {
        settingsForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(settingsForm);
          try {
            await p.saveSiteSettings({
              maintenanceMode: settingsForm.querySelector('input[name="maintenanceMode"]')?.checked === true,
              introEnabled: settingsForm.querySelector('input[name="introEnabled"]')?.checked === true,
              adsEnabled: settingsForm.querySelector('input[name="adsEnabled"]')?.checked === true,
              maintenanceMessage: String(fd.get("maintenanceMessage") || "").trim()
            });
            this._feedbackKind = "success";
            this._feedback = "✅ تم حفظ وتفعيل مفاتيح التحكم الفورية (config/siteSettings) بنجاح!";
            showToast("✅ تم حفظ مفاتيح التحكم الفورية!", "success");
            this._render();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر حفظ مفاتيح التحكم.");
            this._render();
          }
        });
      }

      const catSearchInput = rootEl.querySelector("#admin-cat-ctrl-search");
      if (catSearchInput) {
        catSearchInput.addEventListener("input", () => {
          this._catSearch = catSearchInput.value || "";
          this._catDisplayLimit = 80;
          const pos = catSearchInput.selectionStart;
          this._render();
          const nextEl = document.getElementById("admin-cat-ctrl-search");
          if (nextEl) {
            nextEl.focus();
            try { nextEl.setSelectionRange(pos, pos); } catch (_e) {}
          }
        });
      }

      rootEl.querySelectorAll("[data-admin-cat-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._catStatusFilter = btn.dataset.adminCatFilter || "all";
          this._catDisplayLimit = 80;
          this._render();
        });
      });

      const showMoreBtn = rootEl.querySelector("#btn-admin-cat-show-more");
      if (showMoreBtn) {
        showMoreBtn.addEventListener("click", () => {
          this._catDisplayLimit += 100;
          this._render();
        });
      }

      const showAllBtn = rootEl.querySelector("#btn-admin-cat-show-all");
      if (showAllBtn) {
        showAllBtn.addEventListener("click", () => {
          this._catDisplayLimit = 5000;
          this._render();
        });
      }

      const selectAllChk = rootEl.querySelector("#chk-admin-cat-select-all");
      if (selectAllChk) {
        selectAllChk.addEventListener("change", () => {
          const checked = Boolean(selectAllChk.checked);
          rootEl.querySelectorAll("[data-admin-cat-chk]").forEach((chk) => {
            const cid = chk.dataset.adminCatChk;
            if (!cid) return;
            if (checked) this._catSelectedIds.add(cid);
            else this._catSelectedIds.delete(cid);
          });
          this._render();
        });
      }

      rootEl.querySelectorAll("[data-admin-cat-chk]").forEach((chk) => {
        chk.addEventListener("change", () => {
          const cid = chk.dataset.adminCatChk;
          if (!cid) return;
          if (chk.checked) this._catSelectedIds.add(cid);
          else this._catSelectedIds.delete(cid);
          this._render();
        });
      });

      const clearSelBtn = rootEl.querySelector("#btn-admin-cat-clear-sel");
      if (clearSelBtn) {
        clearSelBtn.addEventListener("click", () => {
          this._catSelectedIds.clear();
          this._render();
        });
      }

      const handleRestoreAllCategories = async () => {
        if (this._catBulkBusy) return;
        const unified = this._getUnifiedSeenJeemCategories();
        const nonPub = unified.filter((c) => c.effectiveStatus === "archived" || c.effectiveStatus === "draft");
        if (nonPub.length === 0) {
          showToast("✅ جميع الفئات منشورة وظاهرة بالفعل!", "info");
          return;
        }
        const ok = window.confirm(
          `هل تريد إظهار ونشر جميع الفئات المؤرشفة/المخفية (${nonPub.length} فئة) وإعادتها إلى حالة «منشورة» في Firebase والكاش المحلي فوراً؟\n(لن يتم حذف أو تعديل أي سؤال على الإطلاق)`
        );
        if (!ok) return;
        this._catBulkBusy = true;
        this._catBulkProgressLabel = `جاري استعادة ونشر ${nonPub.length} فئة في Firebase...`;
        this._render();
        try {
          const res = await p.restoreAllArchivedCategories({
            gameMode: "jeopardy",
            catalog: unified,
            includeDrafts: true,
            onProgress: (prog) => {
              if (prog && prog.label) {
                this._catBulkProgressLabel = prog.label;
              }
            }
          });
          this._catSelectedIds.clear();
          this._feedbackKind = "success";
          this._feedback = `✅ تمت استعادة ونشر ${res.restoredCount} فئة في Firebase والكاش المحلي فوراً بدون المساس بأي سؤال!`;
          showToast(`✅ تم إظهار ونشر ${res.restoredCount} فئة بنجاح!`, "success");
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = friendlyErr(err, "تعذّر استعادة الفئات المؤرشفة.");
        } finally {
          this._catBulkBusy = false;
          this._catBulkProgressLabel = "";
          this._render();
        }
      };

      rootEl.querySelectorAll("#btn-admin-restore-all-cats, #btn-admin-restore-all-cats-bar").forEach((btn) => {
        btn.addEventListener("click", handleRestoreAllCategories);
      });

      const handleBulkChangeStatus = async (targetStatus) => {
        if (this._catBulkBusy || this._catSelectedIds.size === 0) return;
        const unified = this._getUnifiedSeenJeemCategories();
        const byId = new Map(unified.map((c) => [c.id, c]));
        const selectedIds = Array.from(this._catSelectedIds).filter((id) => byId.has(id));
        if (selectedIds.length === 0) return;

        if (targetStatus === "archived") {
          if (!this._confirmMassArchiveGuard(selectedIds, unified)) return;
          const okArch = window.confirm(
            `هل تريد إخفاء وأرشفة ${selectedIds.length} فئة محددة عن شاشة اللاعبين؟\n(ستبقى الفئات وأسئلتها قابلة للتعديل والاستعادة من لوحة الإدارة في أي وقت)`
          );
          if (!okArch) return;
        } else {
          const okPub = window.confirm(`هل تريد إظهار ونشر ${selectedIds.length} فئة محددة للاعبين فوراً؟`);
          if (!okPub) return;
        }

        const entries = selectedIds.map((cid) => {
          const c = byId.get(cid);
          return {
            categoryId: c.id,
            status: targetStatus,
            gameMode: c.gameMode || "jeopardy",
            name: c.name,
            description: c.description || "",
            icon: c.icon || "🎯",
            color: c.color || "#06b6d4",
            groupId: c.group || "general-misc",
            coverPhoto: c.coverPhoto || "",
            visualType: c.visualType,
            sortOrder: c.sortOrder,
            _isNewCategory: c._isBaseCategory === false
          };
        });

        this._catBulkBusy = true;
        this._catBulkProgressLabel =
          targetStatus === "archived"
            ? `جاري إخفاء/أرشفة ${entries.length} فئة...`
            : `جاري إظهار/نشر ${entries.length} فئة...`;
        this._render();
        try {
          const res = await p.batchUpdateCategoryStatuses(entries, { bumpVersion: true });
          this._catSelectedIds.clear();
          this._feedbackKind = "success";
          this._feedback =
            targetStatus === "archived"
              ? `📦 تم إخفاء وأرشفة ${res.updatedCount} فئة وحفظ التغيير في Firebase فوراً.`
              : `✅ تم إظهار ونشر ${res.updatedCount} فئة في Firebase والكاش المحلي فوراً!`;
          showToast(this._feedback, "success");
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = friendlyErr(err, "تعذّر تنفيذ التحديث الجماعي للفئات.");
        } finally {
          this._catBulkBusy = false;
          this._catBulkProgressLabel = "";
          this._render();
        }
      };

      const bulkPubBtn = rootEl.querySelector("#btn-admin-bulk-publish-cats");
      if (bulkPubBtn) {
        bulkPubBtn.addEventListener("click", () => handleBulkChangeStatus("published"));
      }
      const bulkArchBtn = rootEl.querySelector("#btn-admin-bulk-archive-cats");
      if (bulkArchBtn) {
        bulkArchBtn.addEventListener("click", () => handleBulkChangeStatus("archived"));
      }

      const applySingleCategoryStatus = async (catId, nextStatus) => {
        const unified = this._getUnifiedSeenJeemCategories();
        const cat = unified.find((c) => c.id === catId);
        if (!cat) return;
        if ((nextStatus === "archived" || nextStatus === "draft") && !this._confirmMassArchiveGuard([catId], unified)) {
          this._render();
          return;
        }
        try {
          if (nextStatus === "coming_soon") {
            await p.saveAdminCategoryOverride(
              catId,
              {
                gameMode: cat.gameMode || "jeopardy",
                name: cat.name,
                description: cat.description || "",
                icon: cat.icon || "🎯",
                color: cat.color || "#06b6d4",
                groupId: cat.group || "general-misc",
                coverPhoto: cat.coverPhoto || "",
                visualType: cat.visualType,
                sortOrder: cat.sortOrder,
                status: "published",
                isActive: true,
                archived: false
              },
              { bumpVersion: true }
            );
            await p.setCategoryOverride(catId, "coming_soon");
          } else {
            const targetSt = nextStatus === "active" ? "published" : nextStatus === "hidden" ? "archived" : nextStatus;
            await p.saveAdminCategoryOverride(
              catId,
              {
                gameMode: cat.gameMode || "jeopardy",
                name: cat.name,
                description: cat.description || "",
                icon: cat.icon || "🎯",
                color: cat.color || "#06b6d4",
                groupId: cat.group || "general-misc",
                coverPhoto: cat.coverPhoto || "",
                visualType: cat.visualType,
                sortOrder: cat.sortOrder,
                status: targetSt,
                isActive: targetSt === "published",
                archived: targetSt === "archived"
              },
              { bumpVersion: true }
            );
            if (cat.siteStatus && cat.siteStatus !== "active") {
              await p.setCategoryOverride(catId, "active");
            }
          }
          const msgMap = {
            published: `🟢 تم إظهار ونشر فئة «${cat.name}» فوراً!`,
            archived: `📦 تم إخفاء وأرشفة فئة «${cat.name}» عن اللاعبين.`,
            draft: `🔒 تم تحويل فئة «${cat.name}» إلى مسودة.`,
            coming_soon: `⏳ تم تعيين فئة «${cat.name}» كـ «قريباً».`
          };
          showToast(msgMap[nextStatus] || `✅ تم تحديث حالة فئة «${cat.name}» فوراً!`, "success");
          this._render();
        } catch (err) {
          this._feedbackKind = "error";
          this._feedback = friendlyErr(err, "تعذّر تحديث حالة الفئة.");
          this._render();
        }
      };

      rootEl.querySelectorAll("[data-admin-cat-toggle]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          await applySingleCategoryStatus(btn.dataset.adminCatToggle, btn.dataset.nextStatus || "published");
        });
      });

      rootEl.querySelectorAll("[data-cat-override-id]").forEach((sel) => {
        sel.addEventListener("change", async () => {
          sel.disabled = true;
          await applySingleCategoryStatus(sel.dataset.catOverrideId, sel.value || "published");
        });
      });

      rootEl.querySelectorAll("[data-admin-cat-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._openCategoryEditor(btn.dataset.adminCatEdit);
        });
      });

      const siteForm = rootEl.querySelector("#admin-siteinfo-form");
      if (siteForm) {
        siteForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(siteForm);
          try {
            await p.saveSiteInfo({
              email: fd.get("email"),
              reportEmail: fd.get("reportEmail"),
              whatsapp: fd.get("whatsapp"),
              phone: fd.get("whatsapp"),
              instagram: fd.get("instagram"),
              tiktok: fd.get("tiktok"),
              twitter: fd.get("twitter"),
              contactNote: fd.get("contactNote")
            });
            this._feedbackKind = "success";
            this._feedback = "✅ تم حفظ معلومات الموقع والاتصال وتحديث صفحة «اتصل بنا» فوراً.";
            showToast("✅ تم حفظ معلومات الموقع!", "success");
            this._render();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر حفظ الإعدادات.");
            this._render();
          }
        });
      }

      const monForm = rootEl.querySelector("#admin-monetization-form");
      if (monForm) {
        monForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(monForm);
          try {
            await p.saveMonetization({
              cliqAlias: fd.get("cliqAlias"),
              cliqBank: fd.get("cliqBank"),
              cliqHolderName: fd.get("cliqHolderName"),
              adsenseClient: fd.get("adsenseClient"),
              singleGamePrice: fd.get("singleGamePrice"),
              pack5Price: fd.get("pack5Price")
            });
            this._feedbackKind = "success";
            this._feedback = "✅ تم حفظ إعدادات كليك والأسعار بنجاح.";
            showToast("✅ تم تحديث إعدادات كليك والأسعار!", "success");
            this._render();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر حفظ الإعدادات.");
            this._render();
          }
        });
      }

      rootEl.querySelectorAll("[data-approve-pay]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const req = pays.find((x) => x.id === btn.dataset.approvePay);
          if (!req) return;
          btn.disabled = true;
          try {
            await p.approvePaymentRequest(req);
            showToast(`✅ تم تفعيل ${req.gamesCount} لعبة لحساب اللاعب وإرسال الإشعار!`, "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تفعيل الطلب.");
            this._render();
          }
        });
      });

      rootEl.querySelectorAll("[data-reject-pay]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const req = pays.find((x) => x.id === btn.dataset.rejectPay);
          if (!req) return;
          btn.disabled = true;
          try {
            await p.rejectPaymentRequest(req);
            showToast("تم رفض الطلب.", "info");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر رفض الطلب.");
            this._render();
          }
        });
      });

      rootEl.querySelectorAll("[data-add-sug]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const sug = sugs.find((x) => x.id === btn.dataset.addSug);
          if (!sug) return;
          btn.disabled = true;
          try {
            await p.markSuggestionAddedAndNotify(sug);
            showToast(`🎉 تم تحديث الاقتراح وإرسال إشعار فوري للاعب!`, "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تحديث الاقتراح.");
            this._render();
          }
        });
      });

      rootEl.querySelectorAll("[data-resolve-bug]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const bug = bugs.find((x) => x.id === btn.dataset.resolveBug);
          if (!bug) return;
          btn.disabled = true;
          try {
            await p.markBugReportResolved(bug);
            showToast("✓ تم تحديد البلاغ كمحلول.", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تحديث حالة البلاغ.");
            this._render();
          }
        });
      });

      const surveyForm = rootEl.querySelector("#admin-feud-survey-form");
      if (surveyForm && window.SeenJeemFamilyFeudSync) {
        surveyForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(surveyForm);
          try {
            await window.SeenJeemFamilyFeudSync.createSurvey({
              question: fd.get("question"),
              pack: fd.get("pack")
            });
            this._feedbackKind = "success";
            this._feedback = "✅ تم نشر سؤال الاستطلاع الجديد للجمهور!";
            showToast("🗳️ تم نشر سؤال الاستطلاع الجديد!", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر نشر الاستطلاع.");
            this._render();
          }
        });
      }

      rootEl.querySelectorAll("[data-publish-survey]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const sv = surveys.find((x) => x.id === btn.dataset.publishSurvey);
          if (!sv || !window.SeenJeemFamilyFeudSync) return;
          const agg = this._aggregateSurveyResponses(sv.responses);
          if (agg.length < 4) {
            showToast("⚠️ يحتاج الاستطلاع إلى 4 إجابات مختلفة على الأقل قبل التحويل.", "warning");
            return;
          }
          btn.disabled = true;
          try {
            await window.SeenJeemFamilyFeudSync.publishSurveyToFeudBank({
              surveyId: sv.id,
              question: sv.question,
              pack: sv.pack,
              answers: agg
            });
            this._feedbackKind = "success";
            this._feedback = "✅ تم تحويل نتائج الاستطلاع إلى سؤال رسمي داخل بنك «تحدي الجمهور»!";
            showToast("🎉 تم نشر السؤال رسمياً في بنك تحدي الجمهور!", "success");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تحويل الاستطلاع إلى سؤال رسمي.");
            this._render();
          }
        });
      });

      rootEl.querySelectorAll("[data-toggle-survey]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.SeenJeemFamilyFeudSync) return;
          btn.disabled = true;
          try {
            await window.SeenJeemFamilyFeudSync.updateSurveyStatus(btn.dataset.toggleSurvey, btn.dataset.nextStatus);
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر تحديث حالة الاستطلاع.");
            this._render();
          }
        });
      });

      rootEl.querySelectorAll("[data-delete-survey]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.SeenJeemFamilyFeudSync) return;
          btn.disabled = true;
          try {
            await window.SeenJeemFamilyFeudSync.deleteSurvey(btn.dataset.deleteSurvey);
            showToast("🗑️ تم حذف الاستطلاع.", "info");
            await this.refreshData();
          } catch (err) {
            this._feedbackKind = "error";
            this._feedback = friendlyErr(err, "تعذّر حذف الاستطلاع.");
            this._render();
          }
        });
      });
    }
  }

  /* =========================================================
     6) نافذة تصويت الجمهور «شارك في استطلاع تعليلة» (Feud Surveys)
     ========================================================= */
  class FeudSurveyModalController {
    constructor() {
      this._el = null;
      this._loading = false;
      this._surveys = [];
      this._error = "";
      this._savedIds = new Set();
    }

    async open() {
      this._el = ensureModalRoot("al-maidan-feud-survey-modal", "platform-modal-overlay");
      this._el.classList.add("open");
      this._el.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      await this.refresh();
    }

    close() {
      if (this._el) {
        this._el.classList.remove("open");
        this._el.setAttribute("aria-hidden", "true");
      }
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    async refresh() {
      this._loading = true;
      this._error = "";
      this._render();
      try {
        if (window.SeenJeemFamilyFeudBank && typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function") {
          await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded();
        }
        if (!window.SeenJeemFamilyFeudSync || typeof window.SeenJeemFamilyFeudSync.listSurveys !== "function") {
          throw new Error("خدمة الاستطلاعات غير متاحة حالياً.");
        }
        const res = await window.SeenJeemFamilyFeudSync.listSurveys();
        this._surveys = (res.list || []).filter((s) => s.status === "active");
      } catch (err) {
        this._error = friendlyErr(err, "تعذّر تحميل أسئلة استطلاع الأسبوع حالياً.");
      } finally {
        this._loading = false;
        this._render();
      }
    }

    _render() {
      if (!this._el) return;
      const packs =
        window.SeenJeemFamilyFeudBank && Array.isArray(window.SeenJeemFamilyFeudBank.FEUD_PACKS)
          ? window.SeenJeemFamilyFeudBank.FEUD_PACKS
          : [];

      const bodyHtml = this._loading
        ? `<div class="platform-empty-box">⏳ جاري تحميل أسئلة استطلاع الأسبوع...</div>`
        : this._error
          ? `<div class="bank-feedback-box is-error">${escapeHtml(this._error)}</div>`
          : this._surveys.length === 0
            ? `<div class="platform-empty-box">
                 🗳️ لا توجد أسئلة استطلاع مفتوحة هذا الأسبوع حالياً — ترقّب استطلاع الأسبوع القادم لتظهر إجاباتك في «تحدي الجمهور»!
               </div>`
            : `<div class="feud-surveys-list">
                 ${this._surveys
                   .map((sv) => {
                     const pk = packs.find((p) => p.id === sv.pack);
                     const voted = Boolean(sv.myAnswer) || this._savedIds.has(sv.id);
                     return `
                       <form class="feud-survey-card" data-survey-vote-form="${escapeHtml(sv.id)}">
                         <div class="feud-survey-meta">
                           <span class="ff-round-pill">${pk ? `${escapeHtml(pk.icon)} ${escapeHtml(pk.shortLabel || pk.label)}` : "🗳️ استطلاع الأسبوع"}</span>
                           <span class="platform-muted-note">👥 ${sv.responseCount} مشاركة</span>
                         </div>
                         <h4 class="feud-survey-q">${escapeHtml(sv.question)}</h4>
                         <div class="feud-survey-form-row">
                           <input type="text" name="answer" class="text-input" maxlength="60" required placeholder="اكتب أول إجابة تخطر ببالك (كلمة أو كلمتين)..." value="${escapeHtml(sv.myAnswer || "")}" />
                           <button type="submit" class="btn btn-primary btn-sm">${voted ? "✅ تحديث إجابتي" : "🗳️ أرسل إجابتي"}</button>
                         </div>
                         ${voted ? `<div class="platform-muted-note" style="color:#34d399;margin-top:6px;">✓ تم حفظ مشاركتك في هذا الاستطلاع!</div>` : ""}
                       </form>
                     `;
                   })
                   .join("")}
               </div>`;

      this._el.innerHTML = `
        <div class="modal-card platform-modal-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>🗳️</span> شارك في استطلاع تعليلة</h2>
              <p class="bank-sources-summary">أجب على أسئلة استطلاع الأسبوع لتدخل إجابات الجمهور الحقيقية في طور «تحدي الجمهور»!</p>
            </div>
            <button type="button" id="btn-close-feud-survey" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
          </div>
          <div class="bank-modal-scroll-body platform-modal-body">
            ${bodyHtml}
          </div>
        </div>
      `;

      const closeBtn = this._el.querySelector("#btn-close-feud-survey");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };

      this._el.querySelectorAll("[data-survey-vote-form]").forEach((form) => {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const surveyId = form.dataset.surveyVoteForm;
          const answer = (new FormData(form).get("answer") || "").toString().trim();
          const btn = form.querySelector("button[type='submit']");
          if (!answer) return;
          if (btn) btn.disabled = true;
          try {
            const prof =
              window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.getState === "function"
                ? window.SeenJeemCloudSync.getState().user
                : null;
            await window.SeenJeemFamilyFeudSync.submitSurveyResponse(
              surveyId,
              answer,
              (prof && prof.displayName) || "زائر"
            );
            this._savedIds.add(surveyId);
            showToast("🗳️ شكراً لمشاركتك! تم تسجيل إجابتك في استطلاع تعليلة.", "success");
            await this.refresh();
          } catch (err) {
            showToast(friendlyErr(err, "تعذّر حفظ إجابتك حالياً."), "error");
            if (btn) btn.disabled = false;
          }
        });
      });
    }
  }

  window.AlMaidanPaymentModal = new PaymentModalController();
  window.AlMaidanBugReportModal = new BugReportModalController();
  window.AlMaidanSuggestModal = new SuggestCategoryModalController();
  window.AlMaidanNotificationsUI = new NotificationsUIController();
  window.AlMaidanAdminDashboard = new AdminDashboardController();
  window.AlMaidanFeudSurveyModal = new FeudSurveyModalController();
})();
