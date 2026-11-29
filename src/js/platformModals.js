/**
 * نوافذ المنصة التجارية والتفاعلية لمنصة «الميدان» (meedanplay.app):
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
      const cliqHolder = String(cfg.cliqHolderName || "منصة الميدان");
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
              <p class="bank-sources-summary">ساعدنا في تحسين «الميدان» بإرسال تفاصيل المشكلة مع لقطة شاشة اختيارية</p>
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
                    <p>سيقوم فريق «الميدان» بمراجعة المشكلة ومعالجتها في أقرب وقت ممكن.</p>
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
              <p class="bank-sources-summary">اقترح فئة أسئلة تود رؤيتها في «الميدان» وسنُشعرك فور إضافتها!</p>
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
        if (creditsPill) creditsPill.hidden = false;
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
      this._activeTab = "payments"; // siteInfo | monetization | payments | community
      this._loading = false;
      this._data = { paymentRequests: [], categorySuggestions: [], bugReports: [] };
      this._feedback = "";
      this._feedbackKind = "info";
    }

    async open(initialTab = "payments") {
      if (!window.AlMaidanPlatform || !window.AlMaidanPlatform.isAdmin()) {
        showToast("🔒 لوحة التحكم متاحة لإدارة المنصة فقط.", "warning");
        return;
      }
      this._activeTab = initialTab;
      this._feedback = "";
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
      if (!document.querySelector(".modal-overlay.open")) {
        document.body.style.overflow = "";
      }
    }

    async refreshData() {
      this._loading = true;
      this._render();
      try {
        this._data = await window.AlMaidanPlatform.loadAdminData();
      } catch (err) {
        this._feedbackKind = "error";
        this._feedback = friendlyErr(err, "تعذّر تحميل بيانات لوحة التحكم حالياً.");
      } finally {
        this._loading = false;
        this._render();
      }
    }

    _render() {
      if (!this._el) return;
      const p = window.AlMaidanPlatform;
      const site = p.getSiteInfo();
      const mon = p.getMonetization();
      const pays = this._data.paymentRequests || [];
      const sugs = this._data.categorySuggestions || [];
      const bugs = this._data.bugReports || [];

      const pendingPays = pays.filter((r) => r.status === "pending");
      const approvedPays = pays.filter((r) => r.status === "approved");
      const totalApprovedSales = approvedPays.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const pendingSugsCount = sugs.filter((s) => s.status === "pending").length;
      const openBugsCount = bugs.filter((b) => b.status !== "resolved").length;

      let tabContent = "";

      if (this._activeTab === "siteInfo") {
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
      } else if (this._activeTab === "monetization") {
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
      } else if (this._activeTab === "payments") {
        tabContent = `
          <div class="admin-kpi-row">
            <div class="admin-kpi-card">
              <span>إجمالي المبيعات المعتمدة</span>
              <strong>${totalApprovedSales.toFixed(2)} د.أ</strong>
            </div>
            <div class="admin-kpi-card">
              <span>طلبات معلّقة</span>
              <strong>${pendingPays.length}</strong>
            </div>
            <div class="admin-kpi-card">
              <span>طلبات معتمدة</span>
              <strong>${approvedPays.length}</strong>
            </div>
          </div>

          <h4 class="admin-subhead">⏳ طلبات كليك المعلّقة (${pendingPays.length})</h4>
          ${
            pendingPays.length === 0
              ? `<div class="platform-empty-box">لا توجد طلبات دفع معلّقة حالياً.</div>`
              : `<div class="admin-records-list">
                  ${pendingPays
                    .map(
                      (r) => `
                    <div class="admin-record-card">
                      <div class="admin-record-main">
                        <strong>👤 ${escapeHtml(r.senderName || "غير محدد")}</strong>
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
                <h4 class="admin-subhead" style="margin-top:16px;">📋 سجل الطلبات السابقة</h4>
                <div class="admin-records-list">
                  ${pays
                    .filter((r) => r.status !== "pending")
                    .slice(0, 15)
                    .map(
                      (r) => `
                    <div class="admin-record-card is-processed">
                      <div class="admin-record-main">
                        <strong>${r.status === "approved" ? "✅" : "❌"} ${escapeHtml(r.senderName || "")}</strong>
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
      } else {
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

          <h4 class="admin-subhead" style="margin-top:18px;">🐞 سجل البلاغات (${bugs.length})</h4>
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
      }

      this._el.innerHTML = `
        <div class="modal-card platform-modal-card admin-dash-card">
          <div class="bank-modal-header">
            <div class="bank-modal-title-group">
              <h2 class="bank-modal-title"><span>🛡️</span> لوحة تحكم إدارة «الميدان»</h2>
              <p class="bank-sources-summary">إدارة معلومات الموقع، كليك، طلبات التفعيل، الاقتراحات، والبلاغات</p>
            </div>
            <div class="bara-header-actions">
              <button type="button" id="btn-admin-dash-refresh" class="btn btn-secondary btn-xs" ${this._loading ? "disabled" : ""}>🔄 تحديث</button>
              <button type="button" id="btn-close-admin-dash" class="q-modal-close-btn" aria-label="إغلاق">✕</button>
            </div>
          </div>

          <div class="admin-dash-tabs" role="tablist">
            <button type="button" class="admin-dash-tab${this._activeTab === "payments" ? " active" : ""}" data-admin-tab="payments">
              💳 طلبات كليك ${pendingPays.length > 0 ? `(${pendingPays.length})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "community" ? " active" : ""}" data-admin-tab="community">
              💡 الاقتراحات والبلاغات ${pendingSugsCount + openBugsCount > 0 ? `(${pendingSugsCount + openBugsCount})` : ""}
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "monetization" ? " active" : ""}" data-admin-tab="monetization">
              ⚙️ كليك والإعلانات
            </button>
            <button type="button" class="admin-dash-tab${this._activeTab === "siteInfo" ? " active" : ""}" data-admin-tab="siteInfo">
              🌐 معلومات الموقع والاتصال
            </button>
          </div>

          <div class="bank-modal-scroll-body platform-modal-body">
            ${this._feedback ? `<div class="bank-feedback-box is-${escapeHtml(this._feedbackKind)}" style="margin-bottom:12px;">${escapeHtml(this._feedback)}</div>` : ""}
            ${this._loading ? `<div class="platform-empty-box">⏳ جاري تحميل البيانات...</div>` : tabContent}
          </div>
        </div>
      `;

      const closeBtn = this._el.querySelector("#btn-close-admin-dash");
      if (closeBtn) closeBtn.addEventListener("click", () => this.close());
      const refBtn = this._el.querySelector("#btn-admin-dash-refresh");
      if (refBtn) refBtn.addEventListener("click", () => this.refreshData());
      this._el.onclick = (e) => {
        if (e.target === this._el) this.close();
      };

      this._el.querySelectorAll("[data-admin-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._activeTab = btn.dataset.adminTab || "payments";
          this._feedback = "";
          this._render();
        });
      });

      const siteForm = this._el.querySelector("#admin-siteinfo-form");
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

      const monForm = this._el.querySelector("#admin-monetization-form");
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

      this._el.querySelectorAll("[data-approve-pay]").forEach((btn) => {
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

      this._el.querySelectorAll("[data-reject-pay]").forEach((btn) => {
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

      this._el.querySelectorAll("[data-add-sug]").forEach((btn) => {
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

      this._el.querySelectorAll("[data-resolve-bug]").forEach((btn) => {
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
    }
  }

  window.AlMaidanPaymentModal = new PaymentModalController();
  window.AlMaidanBugReportModal = new BugReportModalController();
  window.AlMaidanSuggestModal = new SuggestCategoryModalController();
  window.AlMaidanNotificationsUI = new NotificationsUIController();
  window.AlMaidanAdminDashboard = new AdminDashboardController();
})();
