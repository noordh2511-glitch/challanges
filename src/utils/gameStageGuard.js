/**
 * حارس الوضع الأفقي الانتقائي (LandscapeGuard) + مسرح اللعب الثابت 16:9 (Stage16x9) + قفل التمرير (game-lock) — منصة تعليلة
 * - LandscapeGuard يدعم الخاصية enabled: boolean — إذا كان false يعرض المحتوى مباشرة دون إجبار التدوير
 * - يُفعَّل LandscapeGuard فقط للألعاب ذات اللوحة العرضية (سين جيم، فاميلي فيود)، ويُوقَف للألعاب العمودية/الهاتفية (المافيا، برا السالفة، من غير كلام، تحدي الصوت، البرق، تحدي الكل، البطولة) ولشاشات القوائم
 * - يفعّل كلاس game-lock على html و body فقط أثناء وجود المستخدم داخل شاشة اللعب، ويزيله تلقائياً عند العودة للقوائم واختيار الفئات
 * - يحسب معامل تحجيم Stage16x9 اعتماداً على window.visualViewport?.width و window.visualViewport?.height باستخدام Math.min(vw / baseWidth, vh / baseHeight)
 * - يستمع لأحداث visualViewport.resize و orientationchange و resize دون إعادة تحميل الصفحة أو فقدان حالة اللعبة
 */
(function () {
  "use strict";

  var STAGE_WIDTH = 1280;
  var STAGE_HEIGHT = 720;
  var MOBILE_MAX_WIDTH = 950;

  // الألعاب التي تعتمد على لوحة عرضية 16:9 (LandscapeGuard enabled = true)
  var LANDSCAPE_BOARD_GAME_IDS = new Set([
    "game-screen",
    "final-round-modal"
  ]);

  // الألعاب العمودية / الهاتفية (LandscapeGuard enabled = false)
  var VERTICAL_GAME_MODAL_IDS = [
    "family-feud-modal",
    "bara-salfa-modal",
    "mafia-modal",
    "audio-challenge-modal",
    "charades-solo-modal",
    "blitz-modal",
    "quiz-race-modal",
    "tournament-modal"
  ];

  var ACTIVE_GAME_MODAL_IDS = [
    "question-modal",
    "final-round-modal"
  ].concat(VERTICAL_GAME_MODAL_IDS);

  var AUTOFIT_CLASSES = ["autofit-q-lg", "autofit-q-md", "autofit-q-sm", "autofit-q-xs"];

  // أوضاع التحكم عن بُعد بالهاتف التي تبقى قابلة للاستخدام بالوضع العمودي والتمرير الحر
  var REMOTE_PORTRAIT_ALLOWED_MODES = new Set([
    "player",
    "host",
    "bara-player",
    "mafia-player",
    "quiz-race-player",
    "blitz-player",
    "mgk-player",
    "audio-player",
    "feud-player",
    "feud-host",
    "ff-buzzer",
    "ff-host",
    "tv"
  ]);

  var guardOverlayEl = null;
  var observer = null;
  var initialized = false;
  var manualEnabledOverride = null; // null = تحديد تلقائي حسب اللعبة، أو boolean صريح
  var lastState = {
    activeGame: false,
    stage16x9Active: false,
    landscapeGuardEnabled: false,
    portraitBlocked: false,
    scale: 1,
    vw: STAGE_WIDTH,
    vh: STAGE_HEIGHT,
    activeSurfaceId: ""
  };

  function toggleClassSafe(el, className, force) {
    if (!el || !el.classList) return;
    var next = Boolean(force);
    if (el.classList.contains(className) !== next) {
      el.classList.toggle(className, next);
    }
  }

  function computeAutoFitClass(text, hasMedia) {
    var len = String(text || "").trim().length;
    var tier = 0; // 0 = lg (text-3xl), 1 = md (text-2xl), 2 = sm (text-xl), 3 = xs
    if (len > 150) tier = 2;
    else if (len >= 80) tier = 1;
    else tier = 0;

    if (hasMedia) {
      tier = Math.min(3, tier + 1);
    }
    return AUTOFIT_CLASSES[tier];
  }

  function applyAutoFitText() {
    var targets = [
      {
        selector: "#modal-question-text",
        hasMedia: function () {
          var qWrap = document.getElementById("modal-question-image-wrap");
          var mWrap = document.getElementById("modal-multi-images-wrap");
          var aWrap = document.getElementById("modal-answer-image-wrap");
          var vWrap = document.getElementById("video-scene-stage");
          var hasVideo = Boolean(vWrap && !vWrap.hidden);
          var qModal = document.getElementById("question-modal");
          if (qModal) toggleClassSafe(qModal, "has-video-question", hasVideo);
          return Boolean(
            hasVideo ||
              (qWrap && !qWrap.hidden) ||
              (mWrap && !mWrap.hidden) ||
              (aWrap && !aWrap.hidden)
          );
        },
        hostSelector: "#question-modal"
      },
      {
        selector: "#blitz-q-text",
        hasMedia: function () { return false; },
        hostSelector: "#blitz-modal"
      },
      {
        selector: "#final-question-text",
        hasMedia: function () { return false; },
        hostSelector: "#final-round-modal"
      },
      {
        selector: "#family-feud-modal .ff-question-text, #family-feud-modal .ff-question-banner",
        hasMedia: function () { return false; },
        hostSelector: "#family-feud-modal"
      },
      {
        selector: "#quiz-race-modal .qr-question-text",
        hasMedia: function () {
          var imgStage = document.querySelector("#quiz-race-modal .qr-img-stage");
          return Boolean(imgStage && !imgStage.hidden && imgStage.querySelector("img"));
        },
        hostSelector: "#quiz-race-modal"
      }
    ];

    targets.forEach(function (item) {
      var nodes = document.querySelectorAll(item.selector);
      if (!nodes || nodes.length === 0) return;
      var hasMedia = Boolean(item.hasMedia());
      if (item.hostSelector) {
        var hostEl = document.querySelector(item.hostSelector);
        if (hostEl) toggleClassSafe(hostEl, "has-question-media", hasMedia);
      }
      nodes.forEach(function (el) {
        var nextClass = computeAutoFitClass(el.textContent || "", hasMedia);
        AUTOFIT_CLASSES.forEach(function (cls) {
          toggleClassSafe(el, cls, cls === nextClass);
        });
      });
    });
  }

  function isZeroScrollQuestionActive(modalId, modalEl) {
    if (!modalEl || !modalEl.classList.contains("open")) return false;
    if (modalId === "final-round-modal") return true;
    return false;
  }

  function getUrlMode() {
    try {
      var pathname = String((window.location && window.location.pathname) || "").trim().toLowerCase();
      if (pathname === "/tv" || pathname === "/tv/") return "tv";
      var params = new URLSearchParams(window.location.search || "");
      return String(params.get("mode") || "").trim().toLowerCase();
    } catch (_err) {
      return "";
    }
  }

  function isRemoteControllerMode() {
    var m = getUrlMode();
    return Boolean(m && REMOTE_PORTRAIT_ALLOWED_MODES.has(m));
  }

  function isNonGameOverlayOpen() {
    var excludedModalIds = [
      "auth-login-modal",
      "al-maidan-payment-modal",
      "al-maidan-admin-dashboard-modal",
      "al-maidan-bug-report-modal",
      "al-maidan-suggest-modal",
      "al-maidan-feud-survey-modal",
      "al-maidan-notifications-modal",
      "profile-modal",
      "hall-of-fame-modal",
      "bank-manager-modal",
      "custom-pack-builder-modal",
      "taaleelah-tv-pair-modal"
    ];
    for (var i = 0; i < excludedModalIds.length; i++) {
      var el = document.getElementById(excludedModalIds[i]);
      if (el && el.classList.contains("open")) return true;
    }
    return false;
  }

  function isLandscapeBoardSurface(surfaceId, el) {
    if (!surfaceId) return false;
    if (el && typeof el.getAttribute === "function") {
      var attr = el.getAttribute("data-landscape-guard");
      if (attr === "true") return true;
      if (attr === "false") return false;
    }
    return LANDSCAPE_BOARD_GAME_IDS.has(surfaceId);
  }

  function detectActiveGameSurface() {
    if (isRemoteControllerMode()) {
      return { active: false, landscapeRequired: false, surfaceId: "", type: "none", el: null };
    }
    if (isNonGameOverlayOpen()) {
      return { active: false, landscapeRequired: false, surfaceId: "", type: "excluded-modal", el: null };
    }

    // 1) أي طور لعب مفتوح داخل نافذته (الألعاب العرضية أولاً ثم العمودية/الهاتفية)
    for (var i = 0; i < ACTIVE_GAME_MODAL_IDS.length; i++) {
      var modalId = ACTIVE_GAME_MODAL_IDS[i];
      var modalEl = document.getElementById(modalId);
      if (modalEl && modalEl.classList.contains("open")) {
        return {
          active: true,
          landscapeRequired: isLandscapeBoardSurface(modalId, modalEl),
          surfaceId: modalId,
          type: "modal",
          el: modalEl
        };
      }
    }

    // 2) شاشة لوحة اللعب النشطة في «سين جيم» (التحدي الثقافي — لوحة عرضية 16:9)
    var gameScreen = document.getElementById("game-screen");
    if (gameScreen && gameScreen.classList.contains("active")) {
      return {
        active: true,
        landscapeRequired: isLandscapeBoardSurface("game-screen", gameScreen),
        surfaceId: "game-screen",
        type: "screen",
        el: gameScreen
      };
    }

    return { active: false, landscapeRequired: false, surfaceId: "", type: "none", el: null };
  }

  function resolveLandscapeGuardEnabled(surface) {
    if (typeof manualEnabledOverride === "boolean") {
      return manualEnabledOverride;
    }
    return Boolean(surface && surface.active && surface.landscapeRequired);
  }

  function getViewportMetrics() {
    var vv = null;
    try {
      vv = window.visualViewport || null;
    } catch (_err) {}

    var vw =
      (vv && typeof vv.width === "number" && vv.width > 0 ? vv.width : 0) ||
      window.innerWidth ||
      document.documentElement.clientWidth ||
      STAGE_WIDTH;

    var vh =
      (vv && typeof vv.height === "number" && vv.height > 0 ? vv.height : 0) ||
      window.innerHeight ||
      document.documentElement.clientHeight ||
      STAGE_HEIGHT;

    return {
      vw: Math.max(1, vw),
      vh: Math.max(1, vh)
    };
  }

  function isMobilePortrait() {
    var metrics = getViewportMetrics();
    var isPortrait =
      window.AlMaidanSafari && typeof window.AlMaidanSafari.isPortraitViewport === "function"
        ? window.AlMaidanSafari.isPortraitViewport()
        : metrics.vh > metrics.vw;
    var effectiveWidth = Math.min(window.innerWidth || metrics.vw, metrics.vw);
    return Boolean(isPortrait && effectiveWidth <= MOBILE_MAX_WIDTH);
  }

  function ensureGameScreenStageWrapper() {
    var gameScreen = document.getElementById("game-screen");
    if (!gameScreen) return null;
    var existing = gameScreen.querySelector(":scope > .stage16x9-canvas");
    if (existing) return existing;

    var canvas = document.createElement("div");
    canvas.className = "stage16x9-canvas stage16x9-seenjeem-canvas";
    while (gameScreen.firstChild) {
      canvas.appendChild(gameScreen.firstChild);
    }
    gameScreen.appendChild(canvas);
    return canvas;
  }

  function ensureGuardOverlay() {
    if (guardOverlayEl && document.body.contains(guardOverlayEl)) return guardOverlayEl;

    var el = document.createElement("div");
    el.id = "al-maidan-landscape-guard";
    el.className = "landscape-guard-overlay";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-live", "assertive");
    el.hidden = true;
    el.innerHTML =
      '<div class="landscape-guard-card">' +
      '  <div class="landscape-guard-phone-anim" aria-hidden="true">' +
      '    <div class="lg-phone-frame"><span class="lg-phone-screen"></span></div>' +
      '    <span class="lg-rotate-arrow">↻</span>' +
      "  </div>" +
      '  <div class="landscape-guard-badge">منصة تعليلة • عرض 16:9</div>' +
      '  <h2 class="landscape-guard-title">يرجى تدوير الهاتف إلى الوضع الأفقي (Landscape) لبدء اللعب</h2>' +
      '  <p class="landscape-guard-desc">صُمّمت لوحات اللعب بنسبة 16:9 لتظهر جميع الأسئلة والإجابات والفرق بوضوح كامل. سيختفي هذا التنبيه تلقائياً فور تدوير الهاتف دون فقدان تقدمك.</p>' +
      '  <button type="button" id="btn-landscape-guard-exit" class="btn btn-secondary btn-sm landscape-guard-exit-btn">⬅️ العودة إلى القائمة الرئيسية</button>' +
      "</div>";

    document.body.appendChild(el);
    var exitBtn = el.querySelector("#btn-landscape-guard-exit");
    if (exitBtn) {
      exitBtn.addEventListener("click", function (ev) {
        if (ev) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        exitActiveGameToHub();
      });
    }
    guardOverlayEl = el;
    return el;
  }

  /**
   * مكوّن/دالة LandscapeGuard مع الخاصية enabled: boolean
   * - إذا كان enabled === false: يعرض الـ children مباشرة دون إجبار المستخدم على تدوير الشاشة
   * - إذا كان enabled === true: يتحقق من اتجاه الشاشة ويعرض تنبيه التدوير على الهواتف العمودية
   */
  function LandscapeGuard(props) {
    var options = props && typeof props === "object" ? props : {};
    var enabled = Boolean(options.enabled);
    var children = options.children !== undefined ? options.children : null;

    if (!enabled) {
      return children;
    }

    if (isMobilePortrait()) {
      var overlay = ensureGuardOverlay();
      if (overlay) {
        overlay.hidden = false;
        toggleClassSafe(overlay, "is-visible", true);
      }
      return overlay;
    }

    return children;
  }

  function releaseFullscreenAndOrientationLock() {
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
        document.exitFullscreen().catch(function () {});
      } else if (document.webkitFullscreenElement && typeof document.webkitExitFullscreen === "function") {
        document.webkitExitFullscreen();
      }
    } catch (_err) {}
    try {
      if (window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === "function") {
        window.screen.orientation.unlock();
      }
    } catch (_err) {}
  }

  function exitActiveGameToHub() {
    manualEnabledOverride = null;

    // 1) إغلاق رسمي ونظيف عبر جسر التطبيق الرئيسي (يوقف كل المؤقتات والأسئلة ويعود للشاشة الرئيسية)
    try {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.exitToHomeScreen === "function") {
        window.SeenJeemHostBridge.exitToHomeScreen();
      }
    } catch (_err) {}

    // 2) إغلاق فاميلي فيود إن كان مفتوحاً
    try {
      if (window.SeenJeemFamilyFeud && typeof window.SeenJeemFamilyFeud.close === "function") {
        window.SeenJeemFamilyFeud.close();
      }
    } catch (_err) {}

    // 3) ضمان إغلاق جميع النوافذ النشطة وشاشة اللعب وإظهار القائمة الرئيسية (Home Screen) مباشرةً
    try {
      ACTIVE_GAME_MODAL_IDS.concat(["confirm-modal", "winner-modal"]).forEach(function (mid) {
        var m = document.getElementById(mid);
        if (m) {
          m.classList.remove("open", "stage16x9-modal-host", "is-zero-scroll-question-stage");
          m.setAttribute("aria-hidden", "true");
        }
      });

      var gs = document.getElementById("game-screen");
      var ss = document.getElementById("setup-screen");
      if (gs) {
        gs.classList.remove("active");
        gs.setAttribute("aria-hidden", "true");
      }
      if (ss) {
        ss.classList.add("active");
        ss.setAttribute("aria-hidden", "false");
      }

      var hub = document.getElementById("game-hub-view");
      var sj = document.getElementById("seen-jeem-setup-view");
      var htp = document.getElementById("how-to-play-view");
      var dock = document.getElementById("setup-action-dock");
      if (hub) hub.hidden = false;
      if (sj) sj.hidden = true;
      if (htp) htp.hidden = true;
      if (dock) dock.hidden = true;
    } catch (_err) {}

    // 4) فك ملء الشاشة وقفل اتجاه الشاشة بأمان وإخفاء شاشة التدوير فوراً
    releaseFullscreenAndOrientationLock();

    if (guardOverlayEl) {
      guardOverlayEl.hidden = true;
      toggleClassSafe(guardOverlayEl, "is-visible", false);
    }
    toggleClassSafe(document.documentElement, "game-lock", false);
    toggleClassSafe(document.body, "game-lock", false);
    toggleClassSafe(document.body, "is-stage16x9-active", false);
    toggleClassSafe(document.body, "is-landscape-guard-blocked", false);

    syncStageAndGuard();
    try {
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (_err) {}
  }

  function computeStageScale(baseWidth, baseHeight) {
    var bw = typeof baseWidth === "number" && baseWidth > 0 ? baseWidth : STAGE_WIDTH;
    var bh = typeof baseHeight === "number" && baseHeight > 0 ? baseHeight : STAGE_HEIGHT;
    var metrics = getViewportMetrics();
    var s = Math.min(metrics.vw / bw, metrics.vh / bh);
    if (!Number.isFinite(s) || s <= 0) s = 1;
    // تقريب للأسفل لأربعة منازل عشرية لضمان عدم تجاوز أبعاد الـ visualViewport بأي sub-pixel
    return Math.floor(s * 10000) / 10000;
  }

  function syncStageAndGuard() {
    if (!document.body) return;

    var surface = detectActiveGameSurface();
    var isActiveGame = Boolean(surface.active);
    var landscapeGuardEnabled = resolveLandscapeGuardEnabled(surface);
    var isStage16x9 = Boolean(isActiveGame && surface.landscapeRequired);
    var portraitBlocked = Boolean(landscapeGuardEnabled && isMobilePortrait());
    var metrics = getViewportMetrics();
    var scale = isStage16x9 ? computeStageScale(STAGE_WIDTH, STAGE_HEIGHT) : 1;

    // تحديث أبعاد visualViewport ومعامل التحجيم لـ Stage16x9
    var rootStyle = document.documentElement.style;
    rootStyle.setProperty("--stage-scale", String(scale));
    rootStyle.setProperty("--stage-vw", metrics.vw + "px");
    rootStyle.setProperty("--stage-vh", metrics.vh + "px");

    // تفعيل game-lock على html و body فقط أثناء وجود المستخدم داخل شاشة اللعب (مع استثناء تحدي الجمهور ونافذة السؤال ليظلا قابلين للتمرير السلس باللمس)
    var shouldApplyGameLock = Boolean(
      isActiveGame && surface.surfaceId !== "family-feud-modal" && surface.surfaceId !== "question-modal"
    );
    toggleClassSafe(document.documentElement, "game-lock", shouldApplyGameLock);
    toggleClassSafe(document.body, "game-lock", shouldApplyGameLock);
    toggleClassSafe(document.body, "is-in-game", isActiveGame);

    toggleClassSafe(document.body, "is-stage16x9-active", isStage16x9);
    toggleClassSafe(document.body, "is-landscape-guard-blocked", portraitBlocked);

    // تفعيل حاوية Stage16x9 + تخطيط Zero-Scroll فقط لنوافذ الألعاب العرضية (دون قفل تمرير نافذة السؤال)
    ACTIVE_GAME_MODAL_IDS.forEach(function (id) {
      var m = document.getElementById(id);
      if (!m) return;
      if (id === "question-modal") {
        toggleClassSafe(m, "stage16x9-modal-host", false);
        toggleClassSafe(m, "is-zero-scroll-question-stage", false);
        return;
      }
      var isLandscapeModal = isLandscapeBoardSurface(id, m);
      var isHost = Boolean(
        isStage16x9 &&
          isLandscapeModal &&
          m.classList.contains("open") &&
          (surface.surfaceId === id || id === "final-round-modal")
      );
      toggleClassSafe(m, "stage16x9-modal-host", isHost);
      toggleClassSafe(m, "is-zero-scroll-question-stage", Boolean(isHost && isZeroScrollQuestionActive(id, m)));
    });

    if (isActiveGame) {
      applyAutoFitText();
    }

    if (isStage16x9 && surface.surfaceId === "game-screen") {
      ensureGameScreenStageWrapper();
    }

    // تطبيق LandscapeGuard الانتقائي (عند enabled = false لا يظهر تنبيه التدوير إطلاقاً)
    var guardEl = ensureGuardOverlay();
    if (guardEl) {
      if (guardEl.hidden !== !portraitBlocked) {
        guardEl.hidden = !portraitBlocked;
      }
      toggleClassSafe(guardEl, "is-visible", portraitBlocked);
    }

    lastState = {
      activeGame: isActiveGame,
      stage16x9Active: isStage16x9,
      landscapeGuardEnabled: landscapeGuardEnabled,
      portraitBlocked: portraitBlocked,
      scale: scale,
      vw: metrics.vw,
      vh: metrics.vh,
      activeSurfaceId: surface.surfaceId || ""
    };

    // تفريغ أي طفرات داخلية ناتجة عن syncStageAndGuard لمنع تكرار MutationObserver
    if (observer && typeof observer.takeRecords === "function") {
      try {
        observer.takeRecords();
      } catch (_err) {}
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;

    ensureGameScreenStageWrapper();
    ensureGuardOverlay();
    syncStageAndGuard();

    var rafPending = false;
    var scheduleSync = function () {
      if (rafPending) return;
      rafPending = true;
      var run = function () {
        rafPending = false;
        syncStageAndGuard();
      };
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(run);
      } else {
        setTimeout(run, 16);
      }
    };

    window.addEventListener("resize", scheduleSync, { passive: true });
    window.addEventListener("orientationchange", function () {
      scheduleSync();
      // إعادة القياس بعد استقرار أبعاد Safari iOS و Android Chrome بعد التدوير
      setTimeout(syncStageAndGuard, 120);
      setTimeout(syncStageAndGuard, 320);
    });

    try {
      if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
        window.visualViewport.addEventListener("resize", scheduleSync);
        window.visualViewport.addEventListener("scroll", scheduleSync);
      }
    } catch (_err) {}

    if (window.AlMaidanSafari && typeof window.AlMaidanSafari.subscribeMediaQuery === "function") {
      window.AlMaidanSafari.subscribeMediaQuery("(orientation: portrait)", scheduleSync);
    }

    try {
      if (typeof MutationObserver === "function") {
        observer = new MutationObserver(scheduleSync);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["class", "hidden", "aria-hidden", "data-landscape-guard"]
        });
      }
    } catch (_err) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.LandscapeGuard = LandscapeGuard;

  window.AlMaidanLandscapeGuard = {
    render: LandscapeGuard,
    refresh: syncStageAndGuard,
    setEnabled: function (enabled) {
      manualEnabledOverride = typeof enabled === "boolean" ? enabled : null;
      syncStageAndGuard();
    },
    isEnabled: function () {
      return lastState.landscapeGuardEnabled;
    },
    isPortraitBlocked: function () {
      return lastState.portraitBlocked;
    },
    isMobilePortrait: isMobilePortrait,
    isLandscapeBoardSurface: isLandscapeBoardSurface
  };

  window.AlMaidanStage16x9 = {
    STAGE_WIDTH: STAGE_WIDTH,
    STAGE_HEIGHT: STAGE_HEIGHT,
    refresh: syncStageAndGuard,
    getViewportMetrics: getViewportMetrics,
    computeScale: computeStageScale,
    computeAutoFitClass: computeAutoFitClass,
    applyAutoFitText: applyAutoFitText,
    getState: function () {
      return {
        activeGame: lastState.activeGame,
        stage16x9Active: lastState.stage16x9Active,
        landscapeGuardEnabled: lastState.landscapeGuardEnabled,
        portraitBlocked: lastState.portraitBlocked,
        scale: lastState.scale,
        vw: lastState.vw,
        vh: lastState.vh,
        activeSurfaceId: lastState.activeSurfaceId
      };
    }
  };
})();
