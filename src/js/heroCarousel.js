/**
 * البنر الدعائي المتحرك والتفاعلي في الصفحة الرئيسية (Hero Carousel — منصة تعليلة)
 * - 6 شرائح تفاعلية (5 شرائح أساسية + شريحة سادسة إعلانية ديناميكية من config/heroPromoSlide):
 *   1) الهوية والبدء السريع («⚡ جولة سريعة»)
 *   2) «🔥 الفئات الأكثر لعباً الآن» (Trending حي من Firebase مع قائمة افتراضية ذكية)
 *   3) «🆕 جديد تعليلة» (تحدي الجمهور — 14 فئة و420 سؤالاً جديداً!)
 *   4) «🤖 اصنع فئتك بالذكاء الاصطناعي» (يفتح «فئاتي الخاصة» مباشرة)
 *   5) «📺 العب على التلفزيون أو عن بُعد» (QR Code + Buzzer -> «📖 كيف تلعب؟»)
 *   6) الشريحة الإعلانية من لوحة الإدارة (تظهر فقط عند isActive: true)
 * - تبديل تلقائي كل 4.8 ثانية + شريط تقدّم رفيع + Pause on Hover/Touch + Touch Swipe + Dots + Arrows
 */
(function () {
  "use strict";

  const AUTO_MS = 4800;
  const DEFAULT_BG = "src/assets/brand/main-cover-bg.webp";
  const DEFAULT_TRENDING = [
    { id: "sh3-fb", name: "⚽ كرة القدم العالمية", gameMode: "jeopardy" },
    { id: "sh2-jo", name: "🇯🇴 الأردن والنشامى", gameMode: "jeopardy" },
    { id: "crowd-sports", name: "👥 تحدي الجمهور", gameMode: "feud" }
  ];

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeExternalUrl(raw) {
    const u = String(raw || "").trim();
    if (/^https?:\/\//i.test(u)) return u;
    return "";
  }

  function formatRoundsAr(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n === 1) return "جولة واحدة";
    if (n === 2) return "جولتان";
    if (n >= 3 && n <= 10) return `<bdi>${n}</bdi> جولات`;
    return `<bdi>${n}</bdi> جولة`;
  }

  class AlMaidanHeroCarousel {
    constructor() {
      this.root = null;
      this.slides = [];
      this.currentIndex = 0;
      this.paused = false;
      this.elapsedMs = 0;
      this._rafId = null;
      this._lastTs = 0;
      this._touchStartX = 0;
      this._touchStartY = 0;
      this._touchTracking = false;
      this._bound = false;
    }

    init() {
      this.root = document.getElementById("hub-hero-carousel");
      if (!this.root) return;
      this._rebuildSlides(false);
      this._bindContainerEvents();
      this._subscribeLiveUpdates();
      this._startLoop();
    }

    _subscribeLiveUpdates() {
      const p = window.AlMaidanPlatform;
      if (p && typeof p.on === "function") {
        p.on("heroPromo", () => this._rebuildSlides(true));
        p.on("trending", () => this._rebuildSlides(true));
      }
    }

    _getTop3Trending() {
      const p = window.AlMaidanPlatform;
      const live = p && typeof p.getTrendingCategories === "function" ? p.getTrendingCategories() : [];
      if (Array.isArray(live) && live.length > 0) {
        const allCats =
          window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function"
            ? window.SeenJeemHostBridge.getAllCategories()
            : [];
        const byId = new Map(allCats.map((c) => [c.id, c]));
        return live.slice(0, 3).map((item) => {
          const cat = byId.get(item.id);
          const icon = (cat && cat.icon) || "🔥";
          const rawName = (cat && cat.name) || item.name || item.id;
          return {
            id: item.id,
            name: `${icon} ${rawName}`,
            count: item.count,
            gameMode: "jeopardy"
          };
        });
      }
      return DEFAULT_TRENDING;
    }

    _buildSlidesData() {
      const trending = this._getTop3Trending();
      const slides = [
        {
          id: "brand-quick",
          bg: DEFAULT_BG,
          accent: "is-brand",
          html: `
            <div class="hc-slide-inner hc-slide-brand">
              <img src="src/assets/brand/logo-comprehensive.webp" alt="شعار منصة تعليلة" class="hub-hero-emblem" width="76" height="76" decoding="async" />
              <div class="brand-badge">
                <span class="brand-dot"></span>
                منصة ألعاب الجمعات والتحدي
              </div>
              <h1 class="brand-title"><span class="brand-highlight">تعليلة</span></h1>
              <p class="brand-subtitle">اختر لعبتك المفضّلة للبدء فوراً — بالهواتف، على التلفزيون، أو على جهاز واحد</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-primary btn-sm hc-cta-btn hc-quick-shimmer" data-hc-action="quick_round">
                  ⚡ جولة سريعة
                </button>
              </div>
            </div>
          `
        },
        {
          id: "trending-now",
          bg: DEFAULT_BG,
          accent: "is-trending",
          html: `
            <div class="hc-slide-inner">
              <span class="hc-pill is-fire">🔥 الفئات الأكثر لعباً الآن</span>
              <h2 class="hc-title">جرّب أكثر التحديات اشتعالاً في تعليلة</h2>
              <p class="hc-subtitle">اضغط على أي فئة رائجة للدخول والبدء فوراً مع عائلتك وأصحابك</p>
              <div class="hc-trending-chips">
                ${trending
                  .map(
                    (t) => `
                  <button type="button" class="hc-trend-chip" data-hc-trend-id="${escapeHtml(t.id)}" data-hc-trend-mode="${escapeHtml(t.gameMode || "jeopardy")}">
                    <span>${escapeHtml(t.name)}</span>
                    ${t.count ? `<small>${formatRoundsAr(t.count)}</small>` : `<small>رائج 🔥</small>`}
                  </button>
                `
                  )
                  .join("")}
              </div>
            </div>
          `
        },
        {
          id: "new-crowd-420",
          bg: "images/games/family-feud.webp",
          accent: "is-new",
          html: `
            <div class="hc-slide-inner">
              <span class="hc-pill is-cyan">🆕 جديد تعليلة</span>
              <h2 class="hc-title">تحدي الجمهور — <bdi>14</bdi> فئة و<bdi>420</bdi> سؤالاً جديداً!</h2>
              <p class="hc-subtitle">سألنا <bdi>100</bdi> شخص في الشغل، الكافيهات، الأعراس، الطفولة، الكرة والدراما — خمّن إجابات الجمهور الآن!</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-primary btn-sm hc-cta-btn" data-hc-action="family_feud">
                  👥 العب تحدي الجمهور الآن
                </button>
              </div>
            </div>
          `
        },
        {
          id: "ai-custom-studio",
          bg: DEFAULT_BG,
          accent: "is-ai",
          html: `
            <div class="hc-slide-inner">
              <span class="hc-pill is-purple">🤖 اصنع فئتك بالذكاء الاصطناعي</span>
              <h2 class="hc-title">أنشئ فئة كاملة في ثوانٍ وشاركها مع الجميع</h2>
              <p class="hc-subtitle">انسخ البرومبت الجاهز، الصق رد الذكاء الاصطناعي، العب بفئتك فوراً واقترحها للنشر العام على المنصة</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-ai-glow btn-sm hc-cta-btn" data-hc-action="custom_categories_ai">
                  ✨ اصنع فئتك الآن
                </button>
              </div>
            </div>
          `
        },
        {
          id: "tv-qr-buzzer",
          bg: DEFAULT_BG,
          accent: "is-tv",
          html: `
            <div class="hc-slide-inner">
              <span class="hc-pill is-emerald">📺 العب على التلفزيون أو عن بُعد</span>
              <h2 class="hc-title">اربط هواتف اللاعبين بـ QR Code وجرس السرعة</h2>
              <p class="hc-subtitle">حول شاشة التلفزيون أو اللابتوب إلى استوديو مسابقات حي في جمعات العائلة والأصدقاء</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-gold-outline btn-sm hc-cta-btn" data-hc-action="how_to_play">
                  📖 كيف تلعب؟
                </button>
              </div>
            </div>
          `
        }
      ];

      // الشريحة السادسة الديناميكية من لوحة الإدارة (تظهر فقط إذا كانت isActive: true)
      const p = window.AlMaidanPlatform;
      const promo = p && typeof p.getHeroPromoSlide === "function" ? p.getHeroPromoSlide() : null;
      if (promo && promo.isActive === true && promo.title) {
        const promoUrl = safeExternalUrl(promo.ctaUrl);
        slides.push({
          id: "admin-promo",
          bg: promo.bgImage || DEFAULT_BG,
          accent: "is-promo",
          html: `
            <div class="hc-slide-inner">
              <span class="hc-pill is-gold">${escapeHtml(promo.badge || "📢 إعلان خاص")}</span>
              <h2 class="hc-title">${escapeHtml(promo.title)}</h2>
              ${promo.subtitle ? `<p class="hc-subtitle">${escapeHtml(promo.subtitle)}</p>` : ""}
              ${
                promo.ctaText
                  ? `<div class="hc-cta-row">
                       <button type="button" class="btn btn-primary btn-sm hc-cta-btn" data-hc-action="${escapeHtml(promo.ctaAction || "family_feud")}" data-hc-url="${escapeHtml(promoUrl)}">
                         ${escapeHtml(promo.ctaText)}
                       </button>
                     </div>`
                  : ""
              }
            </div>
          `
        });
      }

      return slides;
    }

    _rebuildSlides(preserveIndex = true) {
      if (!this.root) return;
      this.slides = this._buildSlidesData();
      if (!preserveIndex || this.currentIndex >= this.slides.length) {
        this.currentIndex = 0;
      }

      const existingStaticImg = this.root.querySelector(":scope > img.hub-hero-cover-img");
      if (existingStaticImg) {
        existingStaticImg.classList.add("hc-static-lcp-bg");
      }
      const preserveStaticSlide0 = Boolean(existingStaticImg);

      const slidesHtml = this.slides
        .map(
          (s, idx) => `
          <div class="hc-slide ${escapeHtml(s.accent || "")}${idx === this.currentIndex ? " is-active" : ""}" data-hc-slide="${idx}" aria-hidden="${idx === this.currentIndex ? "false" : "true"}">
            ${
              preserveStaticSlide0 && idx === 0
                ? ""
                : `<img src="${escapeHtml(s.bg || DEFAULT_BG)}" alt="" class="hub-hero-cover-img hc-slide-bg" width="1280" height="720" fetchpriority="low" loading="lazy" decoding="async" aria-hidden="true" onerror="this.onerror=null;this.src='${DEFAULT_BG}'" />`
            }
            <div class="hub-hero-cover-overlay hc-slide-overlay" aria-hidden="true"></div>
            <div class="hub-hero-cover-content hc-slide-content">${s.html}</div>
          </div>
        `
        )
        .join("");

      const dotsHtml = this.slides
        .map(
          (s, idx) => `
          <button type="button" class="hc-dot${idx === this.currentIndex ? " is-active" : ""}" data-hc-dot="${idx}" aria-label="الانتقال إلى الشريحة ${idx + 1}" aria-current="${idx === this.currentIndex ? "true" : "false"}"></button>
        `
        )
        .join("");

      // الحفاظ على عنصر <img> الافتتاحي في DOM دون حذفه لمنع إعادة احتساب LCP بعد التحميل
      Array.from(this.root.children).forEach((child) => {
        if (child !== existingStaticImg) {
          this.root.removeChild(child);
        }
      });

      const frag = document.createRange().createContextualFragment(`
        <div class="hc-track">${slidesHtml}</div>
        <button type="button" class="hc-arrow hc-arrow-prev" data-hc-dir="-1" aria-label="الشريحة السابقة" title="السابق">‹</button>
        <button type="button" class="hc-arrow hc-arrow-next" data-hc-dir="1" aria-label="الشريحة التالية" title="التالي">›</button>
        <div class="hc-dots" role="tablist" aria-label="شرائح البنر الدعائي">${dotsHtml}</div>
        <div class="hc-progress-track" aria-hidden="true">
          <div class="hc-progress-fill" id="hc-progress-fill"></div>
        </div>
      `);
      this.root.appendChild(frag);

      this._bindSlideInteractiveClicks();
      this._updateActiveDom();
    }

    _bindContainerEvents() {
      if (this._bound || !this.root) return;
      this._bound = true;

      this.root.addEventListener("mouseenter", () => {
        this.paused = true;
      });
      this.root.addEventListener("mouseleave", () => {
        this.paused = false;
      });
      this.root.addEventListener("focusin", () => {
        this.paused = true;
      });
      this.root.addEventListener("focusout", () => {
        this.paused = false;
      });

      this.root.addEventListener(
        "touchstart",
        (e) => {
          this.paused = true;
          const t = e.touches && e.touches[0];
          if (!t) return;
          this._touchStartX = t.clientX;
          this._touchStartY = t.clientY;
          this._touchTracking = true;
        },
        { passive: true }
      );

      this.root.addEventListener(
        "touchend",
        (e) => {
          this.paused = false;
          if (!this._touchTracking) return;
          this._touchTracking = false;
          const t = e.changedTouches && e.changedTouches[0];
          if (!t) return;
          const dx = t.clientX - this._touchStartX;
          const dy = t.clientY - this._touchStartY;
          if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
            // في واجهة RTL السحب لليمين أو اليسار ينقل الشريحة بسلاسة
            if (dx > 0) this.goTo(this.currentIndex - 1);
            else this.goTo(this.currentIndex + 1);
          }
        },
        { passive: true }
      );
    }

    _bindSlideInteractiveClicks() {
      if (!this.root) return;
      this.root.querySelectorAll("[data-hc-dir]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const dir = Number(btn.dataset.hcDir) || 1;
          this.goTo(this.currentIndex + dir);
        });
      });

      this.root.querySelectorAll("[data-hc-dot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.goTo(Number(btn.dataset.hcDot) || 0);
        });
      });

      this.root.querySelectorAll("[data-hc-action]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._handleAction(btn.dataset.hcAction, btn.dataset.hcUrl || "");
        });
      });

      this.root.querySelectorAll("[data-hc-trend-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cid = btn.dataset.hcTrendId;
          const mode = btn.dataset.hcTrendMode || "jeopardy";
          if (mode === "feud") {
            document.getElementById("btn-launch-family-feud")?.click();
            return;
          }
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openCategoryQuick === "function") {
            window.SeenJeemHostBridge.openCategoryQuick(cid);
          } else {
            document.getElementById("btn-launch-seen-jeem")?.click();
          }
        });
      });
    }

    _handleAction(action, externalUrl) {
      if (action === "url" && externalUrl) {
        window.open(externalUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (action === "quick_round") {
        if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.launchQuickRound === "function") {
          window.SeenJeemHostBridge.launchQuickRound();
        } else {
          document.getElementById("btn-launch-seen-jeem")?.click();
        }
        return;
      }
      if (action === "seen_jeem") {
        document.getElementById("btn-launch-seen-jeem")?.click();
        return;
      }
      if (action === "family_feud") {
        document.getElementById("btn-launch-family-feud")?.click();
        return;
      }
      if (action === "bara_salfa") {
        document.getElementById("btn-launch-bara-salfa")?.click();
        return;
      }
      if (action === "mafia") {
        document.getElementById("btn-launch-mafia")?.click();
        return;
      }
      if (action === "blitz") {
        document.getElementById("btn-launch-blitz-mode")?.click();
        return;
      }
      if (action === "custom_categories_ai" || action === "custom_categories") {
        const openBuilder = () => {
          const builder = window.SeenJeemCustomPackBuilder;
          if (builder && typeof builder.open === "function") {
            Promise.resolve(builder.open()).then(() => {
              const realBuilder = window.SeenJeemCustomPackBuilder;
              if (action === "custom_categories_ai" && realBuilder) {
                realBuilder.view = "ai";
                if (typeof realBuilder._render === "function") realBuilder._render();
              }
            });
          }
        };
        if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.requireAuth === "function") {
          window.SeenJeemHostBridge.requireAuth(openBuilder, {
            reasonText: "سجّل دخولك لصنع فئتك بالذكاء الاصطناعي وحفظها في حسابك."
          });
        } else {
          openBuilder();
        }
        return;
      }
      if (action === "how_to_play") {
        document.getElementById("btn-header-how-to-play")?.click();
        return;
      }
      document.getElementById("btn-launch-seen-jeem")?.click();
    }

    goTo(nextIndex) {
      if (!this.slides.length) return;
      const len = this.slides.length;
      this.currentIndex = ((nextIndex % len) + len) % len;
      this.elapsedMs = 0;
      this._updateActiveDom();
    }

    _updateActiveDom() {
      if (!this.root) return;
      const staticBg = this.root.querySelector(":scope > img.hc-static-lcp-bg");
      if (staticBg) {
        staticBg.style.opacity = this.currentIndex === 0 ? "1" : "0";
      }
      this.root.querySelectorAll(".hc-slide").forEach((el, idx) => {
        const active = idx === this.currentIndex;
        el.classList.toggle("is-active", active);
        el.setAttribute("aria-hidden", active ? "false" : "true");
      });
      this.root.querySelectorAll(".hc-dot").forEach((dot, idx) => {
        const active = idx === this.currentIndex;
        dot.classList.toggle("is-active", active);
        dot.setAttribute("aria-current", active ? "true" : "false");
      });
      const fill = this.root.querySelector("#hc-progress-fill");
      if (fill) {
        fill.style.width = `${Math.min(100, (this.elapsedMs / AUTO_MS) * 100)}%`;
      }
    }

    _startLoop() {
      if (this._rafId) cancelAnimationFrame(this._rafId);
      this._lastTs = performance.now();
      const step = (now) => {
        const dt = Math.min(100, Math.max(0, now - this._lastTs));
        this._lastTs = now;
        const isHubVisible = this.root && this.root.offsetParent !== null;
        if (!this.paused && isHubVisible && this.slides.length > 1) {
          this.elapsedMs += dt;
          if (this.elapsedMs >= AUTO_MS) {
            this.goTo(this.currentIndex + 1);
          } else {
            const fill = this.root.querySelector("#hc-progress-fill");
            if (fill) fill.style.width = `${(this.elapsedMs / AUTO_MS) * 100}%`;
          }
        }
        this._rafId = requestAnimationFrame(step);
      };
      this._rafId = requestAnimationFrame(step);
    }
  }

  const carousel = new AlMaidanHeroCarousel();
  window.AlMaidanHeroCarousel = carousel;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => carousel.init());
  } else {
    carousel.init();
  }
})();
