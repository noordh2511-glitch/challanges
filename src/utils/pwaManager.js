/**
 * مدير تطبيق الويب التقدمي والعمل دون إنترنت (PWA Manager)
 * - يسجّل Service Worker (sw.js) ويعالج التحديثات عبر إشعار «تحديث الآن»
 * - يلتقط حدث beforeinstallprompt لعرض زر «تثبيت التطبيق» ويخفيه عند التثبيت
 * - يراقب حالة الاتصال (navigator.onLine + online/offline) لتحديث شارة وضع عدم الاتصال
 */
(function () {
  "use strict";

  const IOS_HINT_DISMISSED_KEY = "seen-jeem-ios-install-dismissed-v1";
  const SW_RELOAD_AT_KEY = "seen-jeem-sw-reload-at-v1";
  const SW_RELOAD_VER_KEY = "seen-jeem-sw-reload-ver-v1";
  const SW_RELOAD_COOLDOWN_MS = 15000;

  class PWAManager {
    constructor() {
      /** @type {BeforeInstallPromptEvent | null} */
      this._deferredPrompt = null;
      /** @type {ServiceWorkerRegistration | null} */
      this._registration = null;
      /** @type {ServiceWorker | null} */
      this._waitingWorker = null;
      this._online = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
      this._isStandalone = this._detectStandalone();
      this._isInstalled = this._isStandalone;
      this._isIosSafari = this._detectIosSafari();
      this._iosHintDismissed = this._loadIosHintDismissed();
      this._initialized = false;
      this._reloadingForUpdate = false;
      this._userRequestedReload = false;
      this._pendingSwVersion = "";
      this._hadControllerOnInit =
        typeof navigator !== "undefined" &&
        "serviceWorker" in navigator &&
        Boolean(navigator.serviceWorker.controller);

      /** @type {Set<Function>} */
      this._installListeners = new Set();
      /** @type {Set<Function>} */
      this._onlineListeners = new Set();
      /** @type {Set<Function>} */
      this._updateListeners = new Set();
    }

    _detectStandalone() {
      try {
        if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) {
          return true;
        }
        if (typeof navigator !== "undefined" && navigator.standalone === true) {
          return true;
        }
      } catch (_err) {
        // تجاهل
      }
      return false;
    }

    _syncStandaloneRootClass() {
      try {
        if (typeof document !== "undefined" && document.documentElement) {
          document.documentElement.classList.toggle("is-pwa-standalone", Boolean(this._isStandalone));
        }
      } catch (_err) {}
    }

    isStandalone() {
      this._isStandalone = this._detectStandalone();
      return Boolean(this._isStandalone);
    }

    getInstallPlatform() {
      try {
        if (typeof navigator === "undefined") return "desktop";
        const ua = navigator.userAgent || "";
        const isIosDevice =
          /iPad|iPhone|iPod/i.test(ua) ||
          (navigator.platform === "MacIntel" && Number(navigator.maxTouchPoints) > 1);
        if (isIosDevice) {
          return this._isIosSafari ? "ios-safari" : "ios-other";
        }
        if (/Android/i.test(ua)) {
          return "android";
        }
      } catch (_err) {}
      return "desktop";
    }

    _detectIosSafari() {
      try {
        if (typeof navigator === "undefined") return false;
        const ua = navigator.userAgent || "";
        const isIosDevice =
          /iPad|iPhone|iPod/i.test(ua) ||
          (navigator.platform === "MacIntel" && Number(navigator.maxTouchPoints) > 1);
        if (!isIosDevice) return false;
        const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
        return !isOtherIosBrowser;
      } catch (_err) {
        return false;
      }
    }

    _loadIosHintDismissed() {
      try {
        return localStorage.getItem(IOS_HINT_DISMISSED_KEY) === "1";
      } catch (_err) {
        return false;
      }
    }

    isIosSafari() {
      return Boolean(this._isIosSafari);
    }

    shouldShowIosInstallHint() {
      return Boolean(this._isIosSafari && !this._isInstalled && !this._iosHintDismissed);
    }

    dismissIosInstallHint() {
      this._iosHintDismissed = true;
      try {
        localStorage.setItem(IOS_HINT_DISMISSED_KEY, "1");
      } catch (_err) {}
      this._emitInstallState();
    }

    init() {
      if (this._initialized) return;
      this._initialized = true;

      this._isStandalone = this._detectStandalone();
      this._isInstalled = this._isStandalone;
      this._syncStandaloneRootClass();

      // التقاط أي حدث beforeinstallprompt مبكر قبل تحميل السكربتات المؤجلة
      try {
        if (!this._deferredPrompt && window.__TAALEELAH_DEFERRED_INSTALL_PROMPT__) {
          this._deferredPrompt = window.__TAALEELAH_DEFERRED_INSTALL_PROMPT__;
          window.__TAALEELAH_DEFERRED_INSTALL_PROMPT__ = null;
        }
      } catch (_err) {}

      // مراقبة تغيّر وضع العرض (display-mode: standalone)
      try {
        if (window.matchMedia) {
          const mq = window.matchMedia("(display-mode: standalone)");
          const onDisplayModeChange = (ev) => {
            const isStandalone = Boolean((ev && ev.matches) || this._detectStandalone());
            this._isStandalone = isStandalone;
            if (isStandalone) {
              this._isInstalled = true;
              this._deferredPrompt = null;
            } else {
              this._isInstalled = false;
            }
            this._syncStandaloneRootClass();
            this._emitInstallState();
          };
          if (typeof mq.addEventListener === "function") {
            mq.addEventListener("change", onDisplayModeChange);
          } else if (typeof mq.addListener === "function") {
            mq.addListener(onDisplayModeChange);
          }
        }
      } catch (_err) {}

      // 1) مراقبة التثبيت (beforeinstallprompt / appinstalled)
      window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        this._deferredPrompt = event;
        try {
          window.__TAALEELAH_DEFERRED_INSTALL_PROMPT__ = null;
        } catch (_err) {}
        this._emitInstallState();
      });

      window.addEventListener("appinstalled", () => {
        this._deferredPrompt = null;
        this._isInstalled = true;
        this._emitInstallState();
      });

      // 2) مراقبة حالة الاتصال بالإنترنت
      window.addEventListener("online", () => {
        if (!this._online) {
          this._online = true;
          this._emitOnlineState(true);
        }
      });

      window.addEventListener("offline", () => {
        if (this._online) {
          this._online = false;
          this._emitOnlineState(true);
        }
      });

      // 3) تسجيل Service Worker فقط على HTTP/HTTPS الآمن (بما يشمل localhost)
      this._registerServiceWorker();
    }

    _canRegisterSW() {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
      const proto = window.location && window.location.protocol;
      return proto === "https:" || proto === "http:";
    }

    _isActiveMatchRunning() {
      try {
        const gameScreen = document.getElementById("game-screen");
        if (gameScreen && gameScreen.classList.contains("active")) return true;

        const protectedModalIds = [
          "question-modal",
          "final-round-modal",
          "family-feud-modal",
          "bara-salfa-modal",
          "mafia-modal",
          "audio-challenge-modal",
          "charades-solo-modal",
          "blitz-modal",
          "quiz-race-modal",
          "tournament-modal",
          "custom-pack-builder-modal",
          "bank-manager-modal",
          "resume-match-modal"
        ];
        for (let i = 0; i < protectedModalIds.length; i++) {
          const modalEl = document.getElementById(protectedModalIds[i]);
          if (modalEl && modalEl.classList.contains("open")) {
            return true;
          }
        }

        const sjSetupView = document.getElementById("seen-jeem-setup-view");
        if (sjSetupView && !sjSetupView.hidden) {
          const selectedCountEl = document.getElementById("selected-count");
          const selectedCount = selectedCountEl ? Number(selectedCountEl.textContent) || 0 : 0;
          const hasSelectedCard = Boolean(
            sjSetupView.querySelector(".setup-cat-card.selected, .main-cat-card.has-selections, .category-card.selected, .cat-card.selected, [aria-pressed='true'][data-cat-id]")
          );
          const activeStepEl = sjSetupView.querySelector(".setup-step-panel.active, .wizard-step-panel.active, [data-setup-step].active");
          const stepNum = activeStepEl
            ? Number(activeStepEl.getAttribute("data-setup-step") || activeStepEl.getAttribute("data-step") || 1)
            : 1;
          let hasSetupDraft = false;
          try {
            hasSetupDraft = Boolean(localStorage.getItem("taaleelah_sj_setup_draft_v1"));
          } catch (_e) {}
          if (selectedCount > 0 || hasSelectedCard || stepNum > 1 || hasSetupDraft) {
            return true;
          }
        }

        if (
          window.TaaleelahTvView &&
          typeof window.TaaleelahTvView.isMatchInProgress === "function" &&
          window.TaaleelahTvView.isMatchInProgress()
        ) {
          return true;
        }
        if (
          window.TaaleelahTvJoinView &&
          typeof window.TaaleelahTvJoinView.isMatchInProgress === "function" &&
          window.TaaleelahTvJoinView.isMatchInProgress()
        ) {
          return true;
        }
      } catch (_err) {}
      return false;
    }

    _isOnEmptyHomeScreen() {
      try {
        if (this._isActiveMatchRunning()) return false;

        // عدم إعادة التحميل تلقائياً في أي وضع مرافق أو هاتف لاعب أو شاشة تلفزيون
        const loc = window.location;
        if (loc) {
          const pathStr = String(loc.pathname || "").trim().toLowerCase();
          if (pathStr === "/tv" || pathStr === "/tv/") return false;
          const sp = new URLSearchParams(String(loc.search || ""));
          const modeParam = String(sp.get("mode") || "").trim().toLowerCase();
          if ((modeParam && modeParam !== "host") || sp.has("join")) {
            return false;
          }
        }

        if (document.querySelector(".modal-overlay.open")) return false;

        const gameScreen = document.getElementById("game-screen");
        if (gameScreen && gameScreen.classList.contains("active")) return false;

        const sjSetupView = document.getElementById("seen-jeem-setup-view");
        if (sjSetupView && !sjSetupView.hidden) return false;

        const htpView = document.getElementById("how-to-play-view");
        if (htpView && !htpView.hidden) return false;

        const setupScreen = document.getElementById("setup-screen");
        const hubView = document.getElementById("game-hub-view");
        if (setupScreen && !setupScreen.classList.contains("active")) return false;
        if (hubView && hubView.hidden) return false;

        return true;
      } catch (_err) {
        return false;
      }
    }

    _canSafelyReloadForSw(versionTag = "") {
      if (this._reloadingForUpdate) return false;
      try {
        const now = Date.now();
        const lastAt = Number(sessionStorage.getItem(SW_RELOAD_AT_KEY) || 0);
        const lastVer = String(sessionStorage.getItem(SW_RELOAD_VER_KEY) || "");
        if (versionTag && lastVer === versionTag) {
          return false;
        }
        if (lastAt > 0 && now - lastAt < SW_RELOAD_COOLDOWN_MS) {
          return false;
        }
      } catch (_err) {}
      return true;
    }

    _triggerSafeSwReload(versionTag = "", options = null) {
      const userInitiated = Boolean((options && options.userInitiated) || this._userRequestedReload);
      if (!userInitiated && !this._isOnEmptyHomeScreen()) {
        this._pendingSwVersion = versionTag || this._pendingSwVersion || "pending";
        this._emitUpdateAvailable();
        return false;
      }
      if (!userInitiated && !this._canSafelyReloadForSw(versionTag)) {
        return false;
      }
      if (this._reloadingForUpdate) return false;
      this._reloadingForUpdate = true;
      this._userRequestedReload = false;
      this._pendingSwVersion = "";
      try {
        sessionStorage.setItem(SW_RELOAD_AT_KEY, String(Date.now()));
        if (versionTag && versionTag !== "pending") {
          sessionStorage.setItem(SW_RELOAD_VER_KEY, String(versionTag));
        }
      } catch (_err) {}
      window.location.reload();
      return true;
    }

    _activateWaitingWorkerIfSafe(worker) {
      if (!worker) return false;
      if (!this._isActiveMatchRunning()) {
        try {
          this._waitingWorker = null;
          worker.postMessage({ type: "SKIP_WAITING" });
          return true;
        } catch (_err) {
          this._waitingWorker = worker;
          this._emitUpdateAvailable();
          return false;
        }
      }
      this._waitingWorker = worker;
      this._emitUpdateAvailable();
      return false;
    }

    flushPendingSwReloadIfSafe() {
      if (this._waitingWorker && this._isOnEmptyHomeScreen()) {
        const worker = this._waitingWorker;
        this._waitingWorker = null;
        if (worker.state !== "redundant" && worker.state !== "activated") {
          try {
            worker.postMessage({ type: "SKIP_WAITING" });
            return true;
          } catch (_err) {
            this._waitingWorker = worker;
            return false;
          }
        }
      }
      if (!this._pendingSwVersion) return false;
      return this._triggerSafeSwReload(this._pendingSwVersion);
    }

    async _registerServiceWorker() {
      if (!this._canRegisterSW()) return;
      try {
        const reg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
        this._registration = reg;
        reg.update().catch(() => {});

        if (reg.waiting && navigator.serviceWorker.controller) {
          this._activateWaitingWorkerIfSafe(reg.waiting);
        }

        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              this._activateWaitingWorkerIfSafe(installing);
            }
          });
        });

        navigator.serviceWorker.addEventListener("message", (event) => {
          const data = event && event.data;
          if (!data || typeof data !== "object") return;
          if (data.type === "SW_UPDATED") {
            const ver = String(data.version || "").trim();
            if (!this._hadControllerOnInit) {
              this._hadControllerOnInit = true;
              try {
                if (ver) sessionStorage.setItem(SW_RELOAD_VER_KEY, ver);
              } catch (_e) {}
              return;
            }
            if (this._userRequestedReload) {
              this._triggerSafeSwReload(ver, { userInitiated: true });
              return;
            }
            if (!this._isOnEmptyHomeScreen()) {
              this._pendingSwVersion = ver || this._pendingSwVersion || "pending";
              this._emitUpdateAvailable();
              return;
            }
            this._triggerSafeSwReload(ver);
          }
        });

        navigator.serviceWorker.addEventListener("controllerchange", () => {
          this._waitingWorker = null;
          if (!this._hadControllerOnInit || this._reloadingForUpdate) return;
          if (this._userRequestedReload) {
            this._triggerSafeSwReload(this._pendingSwVersion || "", { userInitiated: true });
            return;
          }
          if (!this._isOnEmptyHomeScreen()) {
            this._pendingSwVersion = this._pendingSwVersion || "pending";
            this._emitUpdateAvailable();
            return;
          }
          this._triggerSafeSwReload(this._pendingSwVersion || "");
        });

        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && this._registration) {
            this._registration.update().catch(() => {});
          }
        });
      } catch (_err) {
        // فشل التسجيل في بيئة غير مدعومة يتم التعامل معه بصمت دون كسر التطبيق
      }
    }

    canInstall() {
      return Boolean(this._deferredPrompt && !this._isStandalone);
    }

    shouldShowInstallButton() {
      return Boolean(!this.isStandalone());
    }

    isInstalled() {
      return Boolean(this._isInstalled);
    }

    isOnline() {
      return Boolean(this._online);
    }

    hasPendingUpdate() {
      return Boolean(this._waitingWorker || this._pendingSwVersion);
    }

    async promptInstall() {
      if (!this._deferredPrompt) {
        return { ok: false, outcome: "unavailable" };
      }
      try {
        const promptEvent = this._deferredPrompt;
        this._deferredPrompt = null;
        this._emitInstallState();
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        const accepted = Boolean(choice && choice.outcome === "accepted");
        if (accepted) {
          this._isInstalled = true;
          this._emitInstallState();
        }
        return { ok: accepted, outcome: choice ? choice.outcome : "dismissed" };
      } catch (_err) {
        return { ok: false, outcome: "error" };
      }
    }

    applyPendingUpdate() {
      if (this._waitingWorker) {
        this._userRequestedReload = true;
        try {
          this._waitingWorker.postMessage({ type: "SKIP_WAITING" });
          return true;
        } catch (_err) {
          this._userRequestedReload = false;
          return false;
        }
      }
      if (this._pendingSwVersion) {
        return this._triggerSafeSwReload(this._pendingSwVersion, { userInitiated: true });
      }
      return false;
    }

    onInstallStateChange(cb) {
      if (typeof cb !== "function") return () => {};
      this._installListeners.add(cb);
      return () => this._installListeners.delete(cb);
    }

    onOnlineChange(cb) {
      if (typeof cb !== "function") return () => {};
      this._onlineListeners.add(cb);
      return () => this._onlineListeners.delete(cb);
    }

    onUpdateAvailable(cb) {
      if (typeof cb !== "function") return () => {};
      this._updateListeners.add(cb);
      return () => this._updateListeners.delete(cb);
    }

    _emitInstallState() {
      const payload = {
        canInstall: this.canInstall(),
        isInstalled: this._isInstalled,
        isStandalone: this.isStandalone(),
        shouldShowInstallButton: this.shouldShowInstallButton()
      };
      this._installListeners.forEach((cb) => {
        try {
          cb(payload);
        } catch (_err) {}
      });
    }

    _emitOnlineState(isTransition = false) {
      const payload = { online: this._online, isTransition };
      this._onlineListeners.forEach((cb) => {
        try {
          cb(payload);
        } catch (_err) {}
      });
    }

    _emitUpdateAvailable() {
      this._updateListeners.forEach((cb) => {
        try {
          cb();
        } catch (_err) {}
      });
    }
  }

  window.SeenJeemPWA = new PWAManager();
})();
