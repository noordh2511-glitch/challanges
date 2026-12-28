/**
 * البنر الدعائي المتحرك والتفاعلي في الصفحة الرئيسية (Hero Carousel — منصة تعليلة)
 * - 6 شرائح تفاعلية (5 شرائح أساسية + شريحة سادسة إعلانية ديناميكية من config/heroPromoSlide):
 *   1) الهوية والبدء السريع («جولة سريعة» + «انضم برمز غرفة»)
 *   2) «الفئات الأكثر لعباً الآن» (Trending حي من Firebase مع قائمة افتراضية ذكية)
 *   3) «جديد تعليلة» (تحدي الجمهور — 14 فئة و420 سؤالاً جديداً)
 *   4) «اصنع فئتك بالذكاء الاصطناعي» (يفتح «فئاتي الخاصة» مباشرة)
 *   5) «العب على التلفزيون أو عن بُعد» (QR Code + Buzzer -> «كيف تلعب؟»)
 *   6) الشريحة الإعلانية من لوحة الإدارة (تظهر فقط عند isActive: true)
 * - تبديل تلقائي كل 4.8 ثانية + شريط تقدّم رفيع + Pause on Hover/Touch + Touch Swipe + Dots + Arrows
 */
(function () {
  "use strict";

  const AUTO_MS = 4800;
  const DEFAULT_BG = "src/assets/brand/main-cover-bg.webp?v=6.0.60";
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const WEEKLY_REELS_SPOTLIGHTS = Object.freeze([
    {
      categoryId: "sh17-ucl",
      title: "تحدي دوري أبطال أوروبا",
      subtitle: "نفس أسئلة ريلز الأسبوع — اختبر معلوماتك الكروية مع ربعك الآن!",
      badge: "تحدي الأسبوع • @taaleelahplay",
      icon: "trophy",
      bg: "images/games/seen-jeem.webp?v=6.0.60"
    },
    {
      categoryId: "sh2-jo",
      title: "تحدي الأردن ومعالمه",
      subtitle: "أسئلة سريعة عن الأردن والمدن والتراث — هل تجيب 5 من 5؟",
      badge: "تحدي الأسبوع • @taaleelahplay",
      icon: "flag",
      bg: "images/games/seen-jeem.webp?v=6.0.60"
    },
    {
      categoryId: "sh20-eg-classics",
      title: "تحدي المسلسلات المصرية الخالدة",
      subtitle: "مشاهد وشخصيات لا تُنسى من كلاسيكيات الدراما — تحدّى العائلة الآن!",
      badge: "تحدي الأسبوع • @taaleelahplay",
      icon: "sparkles",
      bg: "images/games/seen-jeem.webp?v=6.0.60"
    },
    {
      categoryId: "sh13-detective",
      title: "تحدي الألغاز البوليسية والاستنتاج",
      subtitle: "قضايا ذكاء واستنتاج خلال 60 ثانية — من أذكى واحد بالجمعة؟",
      badge: "تحدي الأسبوع • @taaleelahplay",
      icon: "flame",
      bg: "images/games/seen-jeem.webp?v=6.0.60"
    },
    {
      categoryId: "sh18-sahaba",
      title: "تحدي سير الصحابة والتابعين",
      subtitle: "أسئلة تاريخية وثقافية قيّمة مناسبة لكل أفراد العائلة",
      badge: "تحدي الأسبوع • @taaleelahplay",
      icon: "book-open",
      bg: "images/games/seen-jeem.webp?v=6.0.60"
    },
    {
      categoryId: "sh17-fb-rec",
      title: "تحدي أرقام وانتقالات كرة القدم",
      subtitle: "أرقام قياسية وصفقات تاريخية — أثبت إنك موسوعة كورة!",
      badge: "تحدي الأسبوع • @taaleelahplay",
      icon: "trophy",
      bg: "images/games/seen-jeem.webp?v=6.0.60"
    }
  ]);

  const DEFAULT_TRENDING = [
    { id: "sh3-fb", name: "كرة القدم العالمية", icon: "trophy", gameMode: "jeopardy" },
    { id: "sh2-jo", name: "الأردن والنشامى", icon: "flag", gameMode: "jeopardy" },
    { id: "crowd-sports", name: "تحدي الجمهور", icon: "users", gameMode: "feud" }
  ];

  const FALLBACK_ICON_PATHS = Object.freeze({
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path>',
    bot: '<path d="M12 8V4H8"></path><rect width="16" height="12" x="4" y="8" rx="2"></rect><path d="M2 14h2"></path><path d="M20 14h2"></path><path d="M15 13v2"></path><path d="M9 13v2"></path>',
    tv: '<rect width="20" height="15" x="2" y="7" rx="2" ry="2"></rect><polyline points="17 2 12 7 7 2"></polyline>',
    "book-open": '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3z"></path><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"></path>',
    "external-link": '<path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>'
  });

  function getActiveWeeklySpotlight() {
    try {
      const p = window.AlMaidanPlatform;
      const live = p && typeof p.getWeeklySpotlight === "function" ? p.getWeeklySpotlight() : null;
      if (live && live.isActive !== false && live.categoryId && live.title) {
        return {
          categoryId: String(live.categoryId).trim(),
          title: String(live.title).trim(),
          subtitle: String(
            live.subtitle || "نفس أسئلة ريلز الأسبوع — اختبر معلوماتك الآن مع ربعك!"
          ).trim(),
          badge: String(live.badge || "تحدي الأسبوع • @taaleelahplay").trim(),
          icon: String(live.icon || "flame").trim(),
          bg: String(live.bg || "images/games/seen-jeem.webp?v=6.0.60").trim()
        };
      }
    } catch (_err) {}
    const weekIdx = Math.floor(Date.now() / WEEK_MS) % WEEKLY_REELS_SPOTLIGHTS.length;
    return WEEKLY_REELS_SPOTLIGHTS[weekIdx] || WEEKLY_REELS_SPOTLIGHTS[0];
  }

  function renderIcon(name, className) {
    const cls = className ? `ui-icon ${className}` : "ui-icon";
    if (window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function") {
      const svg = window.TaaleelahIcons.getIcon(name, cls);
      if (svg) return svg;
    }
    const inner = FALLBACK_ICON_PATHS[name] || FALLBACK_ICON_PATHS.sparkles;
    return (
      `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
      `stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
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

  function formatHandleBdi(str) {
    return escapeHtml(str).replace(/@([A-Za-z0-9._]+)/g, '<bdi dir="ltr">@$1</bdi>');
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

  function inferTrendingIcon(id, gameMode) {
    const key = String(id || "").toLowerCase();
    if (gameMode === "feud" || key.includes("crowd")) return "users";
    if (key.includes("fb") || key.includes("foot") || key.includes("sport")) return "trophy";
    if (key.includes("jo") || key.includes("arab") || key.includes("flag")) return "flag";
    return "flame";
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
        p.on("weeklySpotlight", () => this._rebuildSlides(true));
      }
    }

    getActiveWeeklySpotlight() {
      return getActiveWeeklySpotlight();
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
          const rawName = (cat && cat.name) || item.name || item.id;
          return {
            id: item.id,
            name: String(rawName || "").trim(),
            icon: inferTrendingIcon(item.id, "jeopardy"),
            count: item.count,
            gameMode: "jeopardy"
          };
        });
      }
      return DEFAULT_TRENDING;
    }

    _buildSlidesData() {
      const trending = this._getTop3Trending();
      const spotlight = getActiveWeeklySpotlight();
      const slides = [
        {
          id: "brand-quick",
          bg: DEFAULT_BG,
          accent: "is-brand",
          html: `
            <div class="hc-slide-inner hc-slide-brand">
              <div class="hc-brand-head">
                <img src="src/assets/brand/logo-comprehensive.webp" alt="شعار منصة تعليلة" class="hub-hero-emblem" width="52" height="52" decoding="async" />
                <div class="hc-brand-heading">
                  <div class="brand-badge">
                    <span class="brand-dot"></span>
                    منصة ألعاب الجمعات والتحدي
                  </div>
                  <h1 class="brand-title"><span class="brand-highlight">تعليلة</span></h1>
                </div>
              </div>
              <p class="brand-subtitle">اختر لعبتك المفضّلة للبدء فوراً — بالهواتف، على التلفزيون، أو على جهاز واحد</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-primary btn-sm hc-cta-btn hc-quick-shimmer" data-hc-action="quick_round">
                  ${renderIcon("zap", "hc-btn-icon")}
                  <span>جولة سريعة</span>
                </button>
                <button type="button" class="btn btn-gold-outline btn-sm hc-cta-btn hc-join-room-btn" data-hc-action="join_tv_room">
                  ${renderIcon("tv", "hc-btn-icon")}
                  <span>انضم برمز غرفة</span>
                </button>
              </div>
            </div>
          `
        },
        {
          id: "weekly-reels-spotlight",
          bg: spotlight.bg || "images/games/seen-jeem.webp?v=6.0.60",
          accent: "is-spotlight",
          html: `
            <div class="hc-slide-inner hc-slide-spotlight">
              <span class="hc-pill is-spotlight">${renderIcon("flame", "hc-pill-icon")}<span>${formatHandleBdi(spotlight.badge || "تحدي الأسبوع • @taaleelahplay")}</span></span>
              <h2 class="hc-title">${escapeHtml(spotlight.title)}</h2>
              <p class="hc-subtitle">${escapeHtml(spotlight.subtitle)}</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-primary btn-sm hc-cta-btn hc-spotlight-primary-btn" data-hc-action="weekly_spotlight" data-hc-category-id="${escapeHtml(spotlight.categoryId)}">
                  ${renderIcon("zap", "hc-btn-icon")}
                  <span>العب تحدي الأسبوع الآن</span>
                </button>
                <button type="button" class="btn btn-gold-outline btn-sm hc-cta-btn hc-spotlight-follow-btn" data-hc-action="url" data-hc-url="https://www.instagram.com/taaleelahplay">
                  ${renderIcon("external-link", "hc-btn-icon")}
                  <span>تابع <bdi dir="ltr">@taaleelahplay</bdi></span>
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
              <span class="hc-pill is-fire">${renderIcon("flame", "hc-pill-icon")}<span>الفئات الأكثر لعباً الآن</span></span>
              <h2 class="hc-title">جرّب أكثر التحديات اشتعالاً في تعليلة</h2>
              <p class="hc-subtitle">اضغط على أي فئة رائجة للدخول والبدء فوراً مع عائلتك وأصحابك</p>
              <div class="hc-trending-chips">
                ${trending
                  .map(
                    (t) => `
                  <button type="button" class="hc-trend-chip" data-hc-trend-id="${escapeHtml(t.id)}" data-hc-trend-mode="${escapeHtml(t.gameMode || "jeopardy")}">
                    ${renderIcon(t.icon || "flame", "hc-chip-icon")}
                    <span>${escapeHtml(t.name)}</span>
                    ${t.count ? `<small>${formatRoundsAr(t.count)}</small>` : `<small>رائج</small>`}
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
          bg: "images/games/family-feud.webp?v=6.0.60",
          accent: "is-new",
          html: `
            <div class="hc-slide-inner">
              <span class="hc-pill is-cyan">${renderIcon("sparkles", "hc-pill-icon")}<span>جديد تعليلة</span></span>
              <h2 class="hc-title">تحدي الجمهور — <bdi>14</bdi> فئة و<bdi>420</bdi> سؤالاً جديداً!</h2>
              <p class="hc-subtitle">سألنا <bdi>100</bdi> شخص في الشغل، الكافيهات، الأعراس، الطفولة، الكرة والدراما — خمّن إجابات الجمهور الآن!</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-primary btn-sm hc-cta-btn" data-hc-action="family_feud">
                  ${renderIcon("users", "hc-btn-icon")}
                  <span>العب تحدي الجمهور الآن</span>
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
              <span class="hc-pill is-purple">${renderIcon("bot", "hc-pill-icon")}<span>اصنع فئتك بالذكاء الاصطناعي</span></span>
              <h2 class="hc-title">أنشئ فئة كاملة في ثوانٍ وشاركها مع الجميع</h2>
              <p class="hc-subtitle">انسخ البرومبت الجاهز، الصق رد الذكاء الاصطناعي، العب بفئتك فوراً واقترحها للنشر العام على المنصة</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-ai-glow btn-sm hc-cta-btn" data-hc-action="custom_categories_ai">
                  ${renderIcon("sparkles", "hc-btn-icon")}
                  <span>اصنع فئتك الآن</span>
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
              <span class="hc-pill is-emerald">${renderIcon("tv", "hc-pill-icon")}<span>العب على التلفزيون أو عن بُعد</span></span>
              <h2 class="hc-title">اربط هواتف اللاعبين بـ QR Code وجرس السرعة</h2>
              <p class="hc-subtitle">حوّل شاشة التلفزيون أو اللابتوب إلى استوديو مسابقات حي في جمعات العائلة والأصدقاء</p>
              <div class="hc-cta-row">
                <button type="button" class="btn btn-gold-outline btn-sm hc-cta-btn" data-hc-action="how_to_play">
                  ${renderIcon("book-open", "hc-btn-icon")}
                  <span>كيف تلعب؟</span>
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
              <span class="hc-pill is-gold">${renderIcon("megaphone", "hc-pill-icon")}<span>${escapeHtml(promo.badge || "إعلان خاص")}</span></span>
              <h2 class="hc-title">${escapeHtml(promo.title)}</h2>
              ${promo.subtitle ? `<p class="hc-subtitle">${escapeHtml(promo.subtitle)}</p>` : ""}
              ${
                promo.ctaText
                  ? `<div class="hc-cta-row">
                       <button type="button" class="btn btn-primary btn-sm hc-cta-btn" data-hc-action="${escapeHtml(promo.ctaAction || "family_feud")}" data-hc-url="${escapeHtml(promoUrl)}">
                         <span>${escapeHtml(promo.ctaText)}</span>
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
          <div class="hc-slide ${escapeHtml(s.accent || "")}${idx === this.currentIndex ? " is-active" : ""}" data-hc-slide="${idx}" data-hc-slide-id="${escapeHtml(s.id || "")}" aria-hidden="${idx === this.currentIndex ? "false" : "true"}">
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
          this._handleAction(btn.dataset.hcAction, btn.dataset.hcUrl || "", {
            categoryId: btn.dataset.hcCategoryId || ""
          });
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

    _handleAction(action, externalUrl, extraData = null) {
      if (action === "url" && externalUrl) {
        window.open(externalUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (action === "weekly_spotlight") {
        const catId =
          (extraData && extraData.categoryId) ||
          (getActiveWeeklySpotlight() && getActiveWeeklySpotlight().categoryId) ||
          "";
        if (
          catId &&
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.openCategoryQuick === "function"
        ) {
          window.SeenJeemHostBridge.openCategoryQuick(catId, {
            allowGuest: true,
            source: "weekly_spotlight"
          });
        } else if (
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.openTriviaSetup === "function"
        ) {
          window.SeenJeemHostBridge.openTriviaSetup();
        } else {
          document.getElementById("btn-launch-seen-jeem")?.click();
        }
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
      if (action === "join_tv_room") {
        document.getElementById("btn-join-tv-room")?.click();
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
