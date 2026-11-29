/**
 * حارس الوضع الأفقي (LandscapeGuard) + مسرح اللعب الثابت 16:9 (Stage16x9) — منصة الميدان
 * - يغطي جميع شاشات اللعب النشطة في كل الأطوار (سين جيم، Family Feud، برا السالفة، مافيا، تحدي الصوت، البرق السريع، من غير كلام، تحدي الكل، البطولة)
 * - يستثني تلقائياً الصفحات غير المخصصة للعب (الرئيسية، اختيار الفئات، تسجيل الدخول، الدفع عبر كليك، السياسات، لوحة الأدمن، وشاشات التحكم عن بُعد مثل الجرس والمقدم)
 * - يكشف الوضع العمودي على الهواتف عبر matchMedia('(orientation: portrait)') مع innerWidth <= 950 بدون استخدام screen.orientation.lock
 * - يضبط مسرح اللعب الداخلي على أبعاد منطقية 1280×720 مع تحجيم تلقائي transform: scale(Math.min(vw/1280, vh/720))
 * - يستجيب لحظياً لـ resize و orientationchange و visualViewport دون إعادة تحميل الصفحة أو فقدان حالة اللعبة
 */
(function () {
  "use strict";

  var STAGE_WIDTH = 1280;
  var STAGE_HEIGHT = 720;
  var MOBILE_MAX_WIDTH = 950;

  var ACTIVE_GAME_MODAL_IDS = [
    "question-modal",
    "final-round-modal",
    "family-feud-modal",
    "bara-salfa-modal",
    "mafia-modal",
    "audio-challenge-modal",
    "blitz-modal",
    "charades-solo-modal",
    "quiz-race-modal",
    "tournament-modal"
  ];

  var AUTOFIT_CLASSES = ["autofit-q-lg", "autofit-q-md", "autofit-q-sm", "autofit-q-xs"];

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
          return Boolean(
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
        if (hostEl) hostEl.classList.toggle("has-question-media", hasMedia);
      }
      nodes.forEach(function (el) {
        var nextClass = computeAutoFitClass(el.textContent || "", hasMedia);
        AUTOFIT_CLASSES.forEach(function (cls) {
          el.classList.toggle(cls, cls === nextClass);
        });
      });
    });
  }

  function isZeroScrollQuestionActive(modalId, modalEl) {
    if (!modalEl || !modalEl.classList.contains("open")) return false;
    if (modalId === "question-modal" || modalId === "final-round-modal") return true;
    if (modalId === "family-feud-modal") {
      return Boolean(modalEl.querySelector(".ff-studio-stage"));
    }
    if (modalId === "blitz-modal") {
      var playView = modalEl.querySelector("#blitz-play-view");
      return Boolean(playView && !playView.hidden);
    }
    if (modalId === "quiz-race-modal") {
      return Boolean(modalEl.querySelector(".qr-question-text, .qr-options-board"));
    }
    return false;
  }

  // أوضاع التحكم عن بُعد بالهاتف التي يجب أن تبقى قابلة للاستخدام بالوضع العمودي والتمرير الحر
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
    "feud-host"
  ]);

  var guardOverlayEl = null;
  var observer = null;
  var initialized = false;
  var lastState = {
    activeGame: false,
    portraitBlocked: false,
    scale: 1,
    activeSurfaceId: ""
  };

  function getUrlMode() {
    try {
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
      "al-maidan-notifications-modal"
    ];
    for (var i = 0; i < excludedModalIds.length; i++) {
      var el = document.getElementById(excludedModalIds[i]);
      if (el && el.classList.contains("open")) return true;
    }
    return false;
  }

  function detectActiveGameSurface() {
    if (isRemoteControllerMode()) {
      return { active: false, surfaceId: "", type: "none" };
    }
    if (isNonGameOverlayOpen()) {
      return { active: false, surfaceId: "", type: "excluded-modal" };
    }

    // 1) أي طور لعب مفتوح داخل نافذته (Family Feud, برا السالفة، مافيا، تحدي الصوت، البرق السريع، من غير كلام، تحدي الكل، البطولة)
    for (var i = 0; i < ACTIVE_GAME_MODAL_IDS.length; i++) {
      var modalId = ACTIVE_GAME_MODAL_IDS[i];
      var modalEl = document.getElementById(modalId);
      if (modalEl && modalEl.classList.contains("open")) {
        return { active: true, surfaceId: modalId, type: "modal", el: modalEl };
      }
    }

    // 2) شاشة لوحة اللعب النشطة في «سين جيم» (التحدي الثقافي)
    var gameScreen = document.getElementById("game-screen");
    if (gameScreen && gameScreen.classList.contains("active")) {
      return { active: true, surfaceId: "game-screen", type: "screen", el: gameScreen };
    }

    return { active: false, surfaceId: "", type: "none" };
  }

  function getViewportMetrics() {
    var vw = window.innerWidth || document.documentElement.clientWidth || STAGE_WIDTH;
    var vh = window.innerHeight || document.documentElement.clientHeight || STAGE_HEIGHT;
    try {
      if (window.visualViewport) {
        if (window.visualViewport.width > 0) vw = window.visualViewport.width;
        if (window.visualViewport.height > 0) vh = window.visualViewport.height;
      }
    } catch (_err) {}
    return { vw: Math.max(240, vw), vh: Math.max(240, vh) };
  }

  function isMobilePortrait() {
    var metrics = getViewportMetrics();
    var isPortrait =
      window.AlMaidanSafari && typeof window.AlMaidanSafari.isPortraitViewport === "function"
        ? window.AlMaidanSafari.isPortraitViewport()
        : metrics.vh > metrics.vw;
    return Boolean(isPortrait && window.innerWidth <= MOBILE_MAX_WIDTH);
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
      '  <div class="landscape-guard-badge">منصة الميدان • عرض 16:9</div>' +
      '  <h2 class="landscape-guard-title">يرجى تدوير الهاتف إلى الوضع الأفقي (Landscape) لبدء اللعب</h2>' +
      '  <p class="landscape-guard-desc">صُمّمت لوحات اللعب بنسبة 16:9 لتظهر جميع الأسئلة والإجابات والفرق بوضوح كامل. سيختفي هذا التنبيه تلقائياً فور تدوير الهاتف دون فقدان تقدمك.</p>' +
      '  <button type="button" id="btn-landscape-guard-exit" class="btn btn-secondary btn-sm landscape-guard-exit-btn">⬅️ العودة إلى القائمة الرئيسية</button>' +
      "</div>";

    document.body.appendChild(el);
    var exitBtn = el.querySelector("#btn-landscape-guard-exit");
    if (exitBtn) {
      exitBtn.addEventListener("click", function () {
        exitActiveGameToHub();
      });
    }
    guardOverlayEl = el;
    return el;
  }

  function exitActiveGameToHub() {
    try {
      var surface = detectActiveGameSurface();
      if (surface.type === "modal" && surface.el) {
        var closeBtn =
          surface.el.querySelector(
            "[id^='btn-close-'], .q-modal-close-btn, [aria-label='العودة للقائمة الرئيسية'], [aria-label='إغلاق']"
          );
        if (closeBtn && typeof closeBtn.click === "function") {
          closeBtn.click();
        } else {
          surface.el.classList.remove("open");
          surface.el.setAttribute("aria-hidden", "true");
        }
      } else if (surface.type === "screen") {
        var backBtn = document.getElementById("btn-return-setup") || document.getElementById("btn-back-setup");
        if (backBtn && typeof backBtn.click === "function") {
          backBtn.click();
        } else {
          var gs = document.getElementById("game-screen");
          var ss = document.getElementById("setup-screen");
          if (gs) gs.classList.remove("active");
          if (ss) ss.classList.add("active");
        }
      }
    } catch (_err) {}
    syncStageAndGuard();
  }

  function computeStageScale() {
    var metrics = getViewportMetrics();
    // احتساب هوامش آمنة خفيفة على الهواتف الأفقية مع احترام safe-area
    var padX = metrics.vw <= 950 ? 8 : 16;
    var padY = metrics.vh <= 520 ? 6 : 14;
    var availW = Math.max(200, metrics.vw - padX);
    var availH = Math.max(200, metrics.vh - padY);
    var s = Math.min(availW / STAGE_WIDTH, availH / STAGE_HEIGHT);
    if (!Number.isFinite(s) || s <= 0) s = 1;
    return Math.round(s * 10000) / 10000;
  }

  function syncStageAndGuard() {
    if (!document.body) return;
    var surface = detectActiveGameSurface();
    var isActiveGame = Boolean(surface.active);
    var portraitBlocked = Boolean(isActiveGame && isMobilePortrait());
    var scale = isActiveGame ? computeStageScale() : 1;

    document.documentElement.style.setProperty("--stage-scale", String(scale));
    document.body.classList.toggle("is-stage16x9-active", isActiveGame);
    document.body.classList.toggle("is-landscape-guard-blocked", portraitBlocked);

    // تمييز نافذة الطور النشط ليُطبّق عليها حاوية Stage16x9 + تخطيط Zero-Scroll للأسئلة
    ACTIVE_GAME_MODAL_IDS.forEach(function (id) {
      var m = document.getElementById(id);
      if (m) {
        var isHost = Boolean(isActiveGame && m.classList.contains("open") && (surface.surfaceId === id || id === "question-modal" || id === "final-round-modal"));
        m.classList.toggle("stage16x9-modal-host", isHost);
        m.classList.toggle("is-zero-scroll-question-stage", Boolean(isHost && isZeroScrollQuestionActive(id, m)));
      }
    });

    if (isActiveGame) {
      applyAutoFitText();
    }

    if (isActiveGame && surface.surfaceId === "game-screen") {
      ensureGameScreenStageWrapper();
    }

    var guardEl = ensureGuardOverlay();
    if (guardEl) {
      guardEl.hidden = !portraitBlocked;
      guardEl.classList.toggle("is-visible", portraitBlocked);
    }

    lastState = {
      activeGame: isActiveGame,
      portraitBlocked: portraitBlocked,
      scale: scale,
      activeSurfaceId: surface.surfaceId || ""
    };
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
      // إعادة القياس بعد استقرار أبعاد Safari iOS بعد التدوير
      setTimeout(syncStageAndGuard, 120);
      setTimeout(syncStageAndGuard, 320);
    });

    try {
      if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
        window.visualViewport.addEventListener("resize", scheduleSync);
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
          attributeFilter: ["class", "hidden", "aria-hidden"]
        });
      }
    } catch (_err) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.AlMaidanLandscapeGuard = {
    refresh: syncStageAndGuard,
    isPortraitBlocked: function () {
      return lastState.portraitBlocked;
    },
    isMobilePortrait: isMobilePortrait
  };

  window.AlMaidanStage16x9 = {
    STAGE_WIDTH: STAGE_WIDTH,
    STAGE_HEIGHT: STAGE_HEIGHT,
    refresh: syncStageAndGuard,
    computeScale: computeStageScale,
    computeAutoFitClass: computeAutoFitClass,
    applyAutoFitText: applyAutoFitText,
    getState: function () {
      return {
        activeGame: lastState.activeGame,
        portraitBlocked: lastState.portraitBlocked,
        scale: lastState.scale,
        activeSurfaceId: lastState.activeSurfaceId
      };
    }
  };
})();
