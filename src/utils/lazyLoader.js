/**
 * محمّل الوحدات عند الطلب (On-Demand Lazy Loader — منصة تعليلة)
 * - يؤجّل تحميل سكربتات الشاشات المرافقة (TV/Player/Remote)، لوحة الأدمن والاستوديو، وأطوار اللعب الفرعية
 *   حتى لحظة احتياجها الفعلي لتسريع الفتح الأولي وتحسين Core Web Vitals على الموبايل.
 * - يوفّر وكلاء شفافين (Transparent Proxy Stubs) على window.* لضمان توافق 100% مع كل الاستدعاءات الحالية
 *   دون كسر أي ميزة أو زر.
 */
(function () {
  "use strict";

  var scriptPromises = Object.create(null);
  var stylePromises = Object.create(null);
  var bundlePromises = Object.create(null);

  function resolveAssetUrl(rawPath) {
    var str = String(rawPath || "").trim();
    if (!str) return "";
    if (/^(?:https?:|\/|\.)/i.test(str)) return str;
    try {
      if (window.location && /^https?:$/i.test(window.location.protocol)) {
        return "/" + str;
      }
    } catch (_err) {}
    return str;
  }

  function loadScript(src) {
    if (!src) return Promise.resolve();
    var resolvedSrc = resolveAssetUrl(src);
    if (scriptPromises[src]) return scriptPromises[src];
    scriptPromises[src] = new Promise(function (resolve, reject) {
      var existing =
        document.querySelector('script[src="' + resolvedSrc + '"]') ||
        document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.lazyLoaded === "1") {
        resolve();
        return;
      }
      var el = document.createElement("script");
      el.src = resolvedSrc;
      el.async = false;
      el.onload = function () {
        el.dataset.lazyLoaded = "1";
        var cleanSrc = String(src || "").split("?")[0].replace(/^\/+/, "");
        if (cleanSrc === "src/utils/aiCategoryStudio.js") {
          hydrateDeferredAiStudio();
        } else if (cleanSrc === "src/utils/tvSessionSync.js") {
          hydrateDeferredTvSync();
        } else if (cleanSrc === "src/js/platformModals.js") {
          hydrateDeferredPlatformModals();
        }
        resolve();
      };
      el.onerror = function () {
        delete scriptPromises[src];
        reject(new Error("Failed to load script: " + resolvedSrc));
      };
      document.body.appendChild(el);
    });
    return scriptPromises[src];
  }

  function loadScriptsSequential(list) {
    var arr = Array.isArray(list) ? list : [];
    var chain = Promise.resolve();
    arr.forEach(function (src) {
      chain = chain.then(function () {
        return loadScript(src);
      });
    });
    return chain;
  }

  function loadStylesheet(href) {
    if (!href) return Promise.resolve();
    var resolvedHref = resolveAssetUrl(href);
    var cleanHref = String(href).split("?")[0];
    var cleanResolvedHref = String(resolvedHref).split("?")[0];
    if (stylePromises[cleanHref]) return stylePromises[cleanHref];
    stylePromises[cleanHref] = new Promise(function (resolve) {
      var existing =
        document.querySelector('link[rel="stylesheet"][href="' + resolvedHref + '"]') ||
        document.querySelector('link[rel="stylesheet"][href="' + href + '"]') ||
        document.querySelector('link[rel="stylesheet"][href^="' + cleanResolvedHref + '"]') ||
        document.querySelector('link[rel="stylesheet"][href^="' + cleanHref + '"]');
      if (existing) {
        resolve();
        return;
      }
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = resolvedHref;
      link.onload = function () {
        resolve();
      };
      link.onerror = function () {
        delete stylePromises[cleanHref];
        resolve();
      };
      document.head.appendChild(link);
    });
    return stylePromises[cleanHref];
  }

  var PARTY_MODES_CSS = "src/css/modes-party.css?v=6.0.90";

  var BUNDLES = {
    "companion:tv": {
      styles: ["src/css/tvRoom.css?v=6.0.95"],
      scripts: [
        "src/utils/tvSessionSync.js?v=6.0.90",
        "src/utils/tvAudioEngine.js?v=6.0.92",
        "src/utils/tvRecapCardGenerator.js",
        "src/utils/tvRoomSync.js?v=6.0.90",
        "src/utils/tvPartyGames.js",
        "src/js/taaleelahTvView.js?v=6.0.95"
      ]
    },
    "companion:tv-join": {
      styles: ["src/css/tvRoom.css?v=6.0.90"],
      scripts: [
        "src/utils/tvSessionSync.js?v=6.0.90",
        "src/utils/baraSalfaBank.js",
        "src/utils/tvRecapCardGenerator.js",
        "src/utils/tvRoomSync.js?v=6.0.90",
        "src/utils/tvPartyGames.js",
        "src/js/tvRoomJoinView.js?v=6.0.90"
      ]
    },
    "companion:display": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/js/displayView.js"]
    },
    "companion:remote": { scripts: ["src/js/remoteHostView.js"] },
    "companion:player": { scripts: ["src/js/playerView.js"] },
    "companion:bara-player": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/baraSalfaBank.js", "src/utils/baraSalfaSync.js", "src/js/baraSalfaPlayerView.js"]
    },
    "companion:mafia-player": {
      styles: [PARTY_MODES_CSS, "src/css/tvRoom.css?v=6.0.90"],
      scripts: [
        "src/utils/tvSessionSync.js?v=6.0.90",
        "src/utils/baraSalfaBank.js",
        "src/utils/tvRecapCardGenerator.js",
        "src/utils/tvRoomSync.js?v=6.0.90",
        "src/utils/tvPartyGames.js",
        "src/js/tvRoomJoinView.js?v=6.0.90"
      ]
    },
    "companion:quick-player": {
      scripts: ["src/utils/quickGamesSync.js", "src/js/quickGamePlayerView.js"]
    },
    "companion:quiz-race-player": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/quizRaceSync.js", "src/js/quizRacePlayerView.js"]
    },
    "companion:feud-player": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/familyFeudSync.js", "src/data/familyFeudQuestions.js", "src/js/familyFeudPlayerView.js"]
    },
    "companion:feud-host": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/familyFeudSync.js", "src/data/familyFeudQuestions.js", "src/js/familyFeudHostView.js"]
    },
    "mode:bara-salfa": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/baraSalfaBank.js", "src/utils/baraSalfaSync.js", "src/js/baraSalfaMode.js"]
    },
    "mode:mafia": {
      styles: [PARTY_MODES_CSS, "src/css/tvRoom.css?v=6.0.92"],
      scripts: [
        "src/utils/tvSessionSync.js?v=6.0.90",
        "src/utils/tvAudioEngine.js?v=6.0.92",
        "src/utils/tvRecapCardGenerator.js",
        "src/utils/tvRoomSync.js?v=6.0.90",
        "src/utils/tvPartyGames.js",
        "src/js/mafiaHubMode.js"
      ]
    },
    "mode:quiz-race": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/quizRaceSync.js", "src/js/quizRaceMode.js"]
    },
    "mode:family-feud": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/familyFeudSync.js", "src/data/familyFeudQuestions.js", "src/js/familyFeudMode.js"]
    },
    "mode:audio-challenge": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/utils/quickGamesSync.js", "src/js/audioChallengeMode.js"]
    },
    "mode:tournament": {
      styles: [PARTY_MODES_CSS],
      scripts: ["src/js/tournamentMode.js"]
    },
    "mode:custom-pack": {
      scripts: ["src/utils/aiCategoryStudio.js", "src/utils/mediaLibraryService.js", "src/js/customPackBuilder.js"]
    },
    "feature:ai-studio": {
      scripts: ["src/utils/aiCategoryStudio.js"]
    },
    "feature:result-card": {
      scripts: ["src/utils/resultCardGenerator.js"]
    },
    "feature:backup-manager": {
      scripts: ["src/utils/backupManager.js"]
    },
    "feature:video-player": {
      scripts: ["src/utils/videoScenePlayer.js"]
    },
    "feature:tv-sync": {
      scripts: ["src/utils/tvSessionSync.js?v=6.0.90"]
    },
    "sync:family-feud": {
      scripts: ["src/utils/familyFeudSync.js"]
    },
    "sync:quick-games": {
      scripts: ["src/utils/quickGamesSync.js"]
    },
    "feature:question-reports": {
      scripts: ["src/utils/questionReportsService.js"]
    },
    "modal:platform": {
      scripts: ["src/js/platformModals.js"]
    },
    "modal:player-profile": {
      scripts: ["src/js/playerProfileModal.js"]
    },
    "modal:question-report": {
      scripts: ["src/utils/questionReportsService.js", "src/js/questionReportModal.js"]
    },
    "page:how-to-play": {
      scripts: ["src/js/howToPlayPage.js"]
    },
    "admin:local-bank": {
      scripts: ["src/utils/mediaLibraryService.js", "src/js/localBankEditor.js"]
    },
    "admin:community": {
      scripts: ["src/utils/aiCategoryStudio.js", "src/utils/mediaLibraryService.js", "src/js/communityAdminPage.js"]
    },
    "admin:question-reports": {
      scripts: ["src/utils/questionReportsService.js", "src/js/questionReportsAdminTab.js"]
    },
    "admin:studio": {
      styles: ["src/css/adminStudio.css"],
      scripts: [
        "src/utils/mediaLibraryService.js",
        "src/data/familyFeudQuestions.js",
        "src/utils/baraSalfaBank.js",
        "src/utils/studioGameAdapters.js",
        "src/js/adminQuestionStudio.js"
      ]
    },
    "admin:tv-simulator": {
      scripts: ["src/utils/baraSalfaBank.js", "src/utils/tvSimulator.js"]
    },
    "admin:live-analytics": {
      styles: ["src/css/adminTools.css"],
      scripts: ["src/js/liveAnalyticsAdminTab.js"]
    },
    "admin:video-timing-studio": {
      styles: ["src/css/adminTools.css"],
      scripts: ["src/js/videoTimingStudioTab.js"]
    }
  };

  function ensureBundle(name) {
    var def = BUNDLES[name];
    if (!def) return Promise.resolve();
    if (bundlePromises[name]) return bundlePromises[name];
    var p = Promise.all((def.styles || []).map(loadStylesheet)).then(function () {
      return loadScriptsSequential(def.scripts || []);
    });
    bundlePromises[name] = p.catch(function (err) {
      delete bundlePromises[name];
      throw err;
    });
    return bundlePromises[name];
  }

  /**
   * وكيل شفاف لاستوديو الفئات بالذكاء الاصطناعي (AlMaidanAICategoryStudio):
   * - يؤجّل تحميل src/utils/aiCategoryStudio.js (~33KB) حتى فتح صانع الفئات بالذكاء الاصطناعي أو لوحة المجتمع
   * - يحافظ على قراءة الكاش المحلي ومزامنة Firebase (publicCommunityCategories / cloudPrivateCategories)
   *   ويعيد تشغيلها تلقائياً داخل الكائن الحقيقي لحظة تحميل السكربت.
   */
  var aiStudioDeferredState = {
    pendingPublic: null,
    pendingCloudPrivate: null,
    queuedListeners: []
  };

  function safeReadLazyJson(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(function (x) { return x && x.id && Array.isArray(x.questions); }) : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function safeWriteLazyJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {}
  }

  function hydrateDeferredAiStudio() {
    var real = window.AlMaidanAICategoryStudio;
    if (!real || real.__isLazyStub || !real.manager) return;
    if (Array.isArray(aiStudioDeferredState.queuedListeners) && aiStudioDeferredState.queuedListeners.length > 0) {
      aiStudioDeferredState.queuedListeners.forEach(function (cb) {
        if (typeof real.manager.onChange === "function") {
          real.manager.onChange(cb);
        }
      });
      aiStudioDeferredState.queuedListeners = [];
    }
    if (aiStudioDeferredState.pendingPublic !== null && typeof real.manager.setPublicCommunityCategories === "function") {
      var pub = aiStudioDeferredState.pendingPublic;
      aiStudioDeferredState.pendingPublic = null;
      real.manager.setPublicCommunityCategories(pub);
    }
    if (aiStudioDeferredState.pendingCloudPrivate !== null && typeof real.manager.setCloudPrivateCategories === "function") {
      var priv = aiStudioDeferredState.pendingCloudPrivate;
      aiStudioDeferredState.pendingCloudPrivate = null;
      real.manager.setCloudPrivateCategories(priv);
    }
  }

  function registerAiCategoryStudioProxy() {
    if (window.AlMaidanAICategoryStudio && !window.AlMaidanAICategoryStudio.__isLazyStub) return;

    var LOCAL_AI_CATS_KEY = "almaidan_ai_private_cats_v1";
    var PUBLIC_CACHE_KEY = "almaidan_public_community_cats_v1";
    var FALLBACK_GAME_MODES = Object.freeze([
      { id: "jeopardy", label: "التحدي الثقافي — لوحة الأسئلة", shortLabel: "التحدي الثقافي", icon: "🎯", color: "#06b6d4", defaultCount: 18, unitLabel: "سؤال" },
      { id: "feud", label: "تحدي الجمهور — سألنا 100 شخص", shortLabel: "تحدي الجمهور", icon: "👥", color: "#f59e0b", defaultCount: 15, unitLabel: "سؤال" },
      { id: "bara_salfa", label: "برا السالفة", shortLabel: "برا السالفة", icon: "🕵️", color: "#a855f7", defaultCount: 24, unitLabel: "كلمة" },
      { id: "blitz", label: "البرق السريع (60 ثانية)", shortLabel: "البرق السريع", icon: "⚡", color: "#10b981", defaultCount: 20, unitLabel: "سؤال" }
    ]);

    function notifyStubChange() {
      aiStudioDeferredState.queuedListeners.forEach(function (cb) {
        try { cb(); } catch (_err) {}
      });
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        try { window.SeenJeemHostBridge.refreshCustomPacks(); } catch (_err) {}
      }
    }

    function ensureAiStudioLoaded() {
      return ensureBundle("feature:ai-studio").then(function () {
        hydrateDeferredAiStudio();
        return window.AlMaidanAICategoryStudio;
      });
    }

    var stubManager = {
      __isLazyStub: true,
      onChange: function (cb) {
        if (typeof cb !== "function") return function () {};
        aiStudioDeferredState.queuedListeners.push(cb);
        return function () {
          aiStudioDeferredState.queuedListeners = aiStudioDeferredState.queuedListeners.filter(function (fn) {
            return fn !== cb;
          });
        };
      },
      setCloudPrivateCategories: function (list) {
        aiStudioDeferredState.pendingCloudPrivate = Array.isArray(list)
          ? list.filter(function (x) { return x && x.id && Array.isArray(x.questions); })
          : [];
        notifyStubChange();
      },
      setPublicCommunityCategories: function (list) {
        var clean = Array.isArray(list)
          ? list.filter(function (x) { return x && x.id && Array.isArray(x.questions); })
          : [];
        aiStudioDeferredState.pendingPublic = clean;
        safeWriteLazyJson(PUBLIC_CACHE_KEY, clean);
        notifyStubChange();
      },
      getPrivateCategories: function (gameMode) {
        var localList = safeReadLazyJson(LOCAL_AI_CATS_KEY, []);
        var cloudList = Array.isArray(aiStudioDeferredState.pendingCloudPrivate) ? aiStudioDeferredState.pendingCloudPrivate : [];
        var byId = Object.create(null);
        localList.forEach(function (c) {
          byId[c.id] = Object.assign({}, c, { visibility: "private" });
        });
        cloudList.forEach(function (c) {
          byId[c.id] = Object.assign({}, c, { visibility: "private", syncedCloud: true });
        });
        var out = Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (a, b) {
          return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
        });
        return gameMode ? out.filter(function (c) { return c.gameMode === gameMode; }) : out;
      },
      getPublicCategories: function (gameMode) {
        var source = aiStudioDeferredState.pendingPublic !== null
          ? aiStudioDeferredState.pendingPublic
          : safeReadLazyJson(PUBLIC_CACHE_KEY, []);
        var out = source.map(function (c) {
          return Object.assign({}, c, { visibility: "public" });
        });
        return gameMode ? out.filter(function (c) { return c.gameMode === gameMode; }) : out;
      },
      savePrivateAndOptionallySubmit: function () {
        var args = Array.prototype.slice.call(arguments);
        return ensureAiStudioLoaded().then(function (real) {
          if (real && real.manager && typeof real.manager.savePrivateAndOptionallySubmit === "function") {
            return real.manager.savePrivateAndOptionallySubmit.apply(real.manager, args);
          }
          return { ok: false };
        });
      },
      deletePrivateCategory: function () {
        var args = Array.prototype.slice.call(arguments);
        return ensureAiStudioLoaded().then(function (real) {
          if (real && real.manager && typeof real.manager.deletePrivateCategory === "function") {
            return real.manager.deletePrivateCategory.apply(real.manager, args);
          }
        });
      }
    };

    window.AlMaidanAICategoryStudio = {
      __isLazyStub: true,
      GAME_MODES: FALLBACK_GAME_MODES,
      getGameModeMeta: function (modeId) {
        return FALLBACK_GAME_MODES.find(function (g) { return g.id === modeId; }) || FALLBACK_GAME_MODES[0];
      },
      ensureLoaded: ensureAiStudioLoaded,
      open: function () {
        var args = Array.prototype.slice.call(arguments);
        return ensureAiStudioLoaded().then(function () {
          if (window.SeenJeemCustomPackBuilder && typeof window.SeenJeemCustomPackBuilder.open === "function") {
            return window.SeenJeemCustomPackBuilder.open.apply(window.SeenJeemCustomPackBuilder, args);
          }
        });
      },
      manager: stubManager
    };
  }

  /**
   * إنشاء وكيل شفاف لوضع لعب أو لوحة إدارة أو نافذة منبثقة:
   * - isOpen() تُعيد false فوراً قبل التحميل
   * - close() و onBankUpdated() لا تفعلان شيئاً قبل التحميل
   * - init() و configure() تُحفظان وتُنفَّذان تلقائياً عند أول فتح فعلي
   * - open() وغيرها تحمّل الحزمة ثم تستدعي الكائن الحقيقي
   */
  function registerLazyProxy(globalName, bundleName, opts) {
    var o = opts || {};
    if (window[globalName] && !window[globalName].__isLazyStub) return;

    var queuedInit = false;
    var queuedInitArgs = null;
    var queuedConfigArgs = null;

    function loadAndHydrate() {
      var bankPromise =
        o.ensureFullBank &&
        window.SeenJeemHostBridge &&
        typeof window.SeenJeemHostBridge.ensureFullBankLoaded === "function"
          ? Promise.resolve(window.SeenJeemHostBridge.ensureFullBankLoaded()).catch(function () {})
          : Promise.resolve();

      return Promise.all([ensureBundle(bundleName), bankPromise]).then(function () {
        var real = window[globalName];
        if (!real || real.__isLazyStub) return null;
        if (queuedConfigArgs && typeof real.configure === "function") {
          var cfgArgs = queuedConfigArgs;
          queuedConfigArgs = null;
          real.configure.apply(real, cfgArgs);
        }
        if (queuedInit && typeof real.init === "function") {
          var initArgs = queuedInitArgs || [];
          queuedInit = false;
          queuedInitArgs = null;
          real.init.apply(real, initArgs);
        }
        return real;
      });
    }

    var stub = {
      __isLazyStub: true,
      init: function () {
        queuedInit = true;
        queuedInitArgs = Array.prototype.slice.call(arguments);
      },
      configure: function () {
        queuedConfigArgs = Array.prototype.slice.call(arguments);
      },
      isOpen: function () {
        return false;
      },
      close: function () {},
      onBankUpdated: function () {},
      buildSanitizedDisplayPayload: function () {
        return null;
      },
      buildHostPrivatePayload: function () {
        return null;
      },
      handleRemoteCommand: function () {},
      onWirelessBuzz: function () {},
      open: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.open === "function") {
            return real.open.apply(real, args);
          }
        });
      },
      openAIView: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.openAIView === "function") {
            return real.openAIView.apply(real, args);
          }
          if (real && typeof real.open === "function") {
            return real.open.apply(real, args);
          }
        });
      },
      render: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.render === "function") {
            return real.render.apply(real, args);
          }
        });
      },
      refresh: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.refresh === "function") {
            return real.refresh.apply(real, args);
          }
        });
      },
      refreshBadge: function () {
        if (o.adminOnlyRefreshBadge) {
          var isAdmin =
            window.AlMaidanPlatform &&
            typeof window.AlMaidanPlatform.isAdmin === "function" &&
            window.AlMaidanPlatform.isAdmin();
          var adminModal = document.getElementById("bank-manager-modal");
          var isAdminModalOpen = Boolean(adminModal && adminModal.classList.contains("open"));
          if (!isAdmin && !isAdminModalOpen) {
            return Promise.resolve();
          }
        }
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.refreshBadge === "function") {
            return real.refreshBadge.apply(real, args);
          }
        });
      },
      openAddQuestionForm: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.openAddQuestionForm === "function") {
            return real.openAddQuestionForm.apply(real, args);
          }
        });
      },
      recordMatchResult: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.recordMatchResult === "function") {
            return real.recordMatchResult.apply(real, args);
          }
        });
      },
      selectGame: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.selectGame === "function") {
            return real.selectGame.apply(real, args);
          }
        });
      }
    };

    if (o.extraMethods && typeof o.extraMethods === "object") {
      Object.keys(o.extraMethods).forEach(function (k) {
        stub[k] = o.extraMethods[k];
      });
    }

    window[globalName] = stub;
    if (Array.isArray(o.aliases)) {
      o.aliases.forEach(function (alias) {
        window[alias] = stub;
      });
    }
  }

  var tvSyncDeferredState = {
    pairingListeners: []
  };

  function hydrateDeferredTvSync() {
    var real = window.TaaleelahTvSync;
    if (!real || real.__isLazyStub) return;
    if (tvSyncDeferredState.pairingListeners.length > 0 && typeof real.onPairingChange === "function") {
      tvSyncDeferredState.pairingListeners.forEach(function (fn) {
        try { real.onPairingChange(fn); } catch (_e) {}
      });
      tvSyncDeferredState.pairingListeners = [];
    }
    if (typeof real._updateCastTriggerButtons === "function") {
      try { real._updateCastTriggerButtons(); } catch (_e) {}
    }
  }

  var platformModalsHydrated = false;
  function hydrateDeferredPlatformModals() {
    if (platformModalsHydrated) return;
    var realNotif = window.AlMaidanNotificationsUI;
    if (!realNotif || realNotif.__isLazyStub) return;
    platformModalsHydrated = true;
    var p = window.AlMaidanPlatform;
    if (p && typeof p.on === "function") {
      p.on("notifications", function () {
        if (window.AlMaidanNotificationsUI && window.AlMaidanNotificationsUI._isOpen && typeof window.AlMaidanNotificationsUI._render === "function") {
          window.AlMaidanNotificationsUI._render();
        }
      });
    }
  }

  function registerResultCardProxy() {
    if (window.SeenJeemResultCard && !window.SeenJeemResultCard.__isLazyStub) return;

    function loadReal() {
      return ensureBundle("feature:result-card").then(function () {
        return window.SeenJeemResultCard && !window.SeenJeemResultCard.__isLazyStub
          ? window.SeenJeemResultCard
          : null;
      });
    }

    function asyncForward(methodName) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        return loadReal().then(function (real) {
          if (real && typeof real[methodName] === "function") {
            return real[methodName].apply(real, args);
          }
          return null;
        });
      };
    }

    window.SeenJeemResultCard = {
      __isLazyStub: true,
      WIDTH: 1080,
      HEIGHT: 1350,
      ensureLoaded: loadReal,
      canNativeShareFiles: function () {
        var real = window.SeenJeemResultCard;
        if (real && !real.__isLazyStub && typeof real.canNativeShareFiles === "function") {
          return real.canNativeShareFiles();
        }
        try {
          if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
          if (typeof File === "undefined") return false;
          if (typeof navigator.canShare === "function") {
            var dummy = new File([new Uint8Array([0])], "test.png", { type: "image/png" });
            return Boolean(navigator.canShare({ files: [dummy] }));
          }
          return true;
        } catch (_err) {
          return false;
        }
      },
      getDefaultFilename: function (prefix) {
        var real = window.SeenJeemResultCard;
        if (real && !real.__isLazyStub && typeof real.getDefaultFilename === "function") {
          return real.getDefaultFilename(prefix);
        }
        var dateStr = new Date().toISOString().slice(0, 10);
        return (prefix || "seen-jeem-result") + "-" + dateStr + ".png";
      },
      downloadBlobAsPNG: function (blob, filename) {
        var real = window.SeenJeemResultCard;
        if (real && !real.__isLazyStub && typeof real.downloadBlobAsPNG === "function") {
          return real.downloadBlobAsPNG(blob, filename);
        }
        return loadReal().then(function (loaded) {
          if (loaded && typeof loaded.downloadBlobAsPNG === "function") {
            return loaded.downloadBlobAsPNG(blob, filename);
          }
        });
      },
      generateCanvas: asyncForward("generateCanvas"),
      generateBaraSalfaResultCard: asyncForward("generateBaraSalfaResultCard"),
      generateTournamentResultCard: asyncForward("generateTournamentResultCard"),
      generateMafiaResultCard: asyncForward("generateMafiaResultCard"),
      generateAudioChallengeResultCard: asyncForward("generateAudioChallengeResultCard"),
      generateQuizRaceResultCard: asyncForward("generateQuizRaceResultCard"),
      canvasToBlob: asyncForward("canvasToBlob"),
      shareResultBlob: asyncForward("shareResultBlob"),
      copyResultBlobToClipboard: asyncForward("copyResultBlobToClipboard")
    };
  }

  function registerBackupManagerProxy() {
    if (window.SeenJeemBackup && !window.SeenJeemBackup.__isLazyStub) return;

    function loadReal() {
      return ensureBundle("feature:backup-manager").then(function () {
        return window.SeenJeemBackup && !window.SeenJeemBackup.__isLazyStub
          ? window.SeenJeemBackup
          : null;
      });
    }

    function forward(methodName) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var real = window.SeenJeemBackup;
        if (real && !real.__isLazyStub && typeof real[methodName] === "function") {
          return real[methodName].apply(real, args);
        }
        return loadReal().then(function (loaded) {
          if (loaded && typeof loaded[methodName] === "function") {
            return loaded[methodName].apply(loaded, args);
          }
          return null;
        });
      };
    }

    window.SeenJeemBackup = {
      __isLazyStub: true,
      ensureLoaded: loadReal,
      buildBackupPayload: forward("buildBackupPayload"),
      validateBackupObject: forward("validateBackupObject"),
      restoreBackupObject: forward("restoreBackupObject"),
      downloadBackupFile: forward("downloadBackupFile")
    };
  }

  function registerVideoScenePlayerProxy() {
    if (window.AlMaidanVideoScenePlayer && !window.AlMaidanVideoScenePlayer.__isLazyStub) return;

    function extractYouTubeId(rawVal) {
      var real = window.AlMaidanVideoScenePlayer;
      if (real && !real.__isLazyStub && typeof real.extractYouTubeId === "function") {
        return real.extractYouTubeId(rawVal);
      }
      if (
        window.SeenJeemSheetSanitizer &&
        typeof window.SeenJeemSheetSanitizer.extractYouTubeVideoId === "function"
      ) {
        return window.SeenJeemSheetSanitizer.extractYouTubeVideoId(rawVal);
      }
      if (rawVal === undefined || rawVal === null) return "";
      var str = String(rawVal).trim();
      if (!str) return "";
      if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
      var patterns = [
        /(?:youtube\.com\/watch\?[^#\s]*[?&]v=|youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/i,
        /youtu\.be\/([a-zA-Z0-9_-]{11})/i,
        /youtube\.com\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/i,
        /youtube-nocookie\.com\/embed\/([a-zA-Z0-9_-]{11})/i
      ];
      for (var i = 0; i < patterns.length; i++) {
        var m = str.match(patterns[i]);
        if (m && m[1]) return m[1];
      }
      return "";
    }

    function parseOptionalFiniteNumber(raw) {
      if (raw === undefined || raw === null || raw === "") return null;
      var n = Number(raw);
      return Number.isFinite(n) ? n : null;
    }

    function resolveVideoConfig(q) {
      var real = window.AlMaidanVideoScenePlayer;
      if (real && !real.__isLazyStub && typeof real.resolveVideoConfig === "function") {
        return real.resolveVideoConfig(q);
      }
      var src = q && typeof q === "object" ? q : {};
      var rawUrl = String(src.videoUrl || "").trim();
      var rawId = String(src.videoId || "").trim();
      var extractedId = extractYouTubeId(rawId) || extractYouTubeId(rawUrl);
      var rawType = String(src.videoType || "").trim().toLowerCase();
      var videoType =
        rawType === "youtube" || rawType === "mp4"
          ? rawType
          : extractedId && (!rawUrl || Boolean(extractYouTubeId(rawUrl)))
            ? "youtube"
            : "mp4";
      var videoMode =
        String(src.videoMode || "").trim().toLowerCase() === "complete-scene"
          ? "complete-scene"
          : "scene-question";
      var parsedStart = parseOptionalFiniteNumber(src.startTime);
      var startTime = parsedStart !== null && parsedStart >= 0 ? parsedStart : 0;
      var rawQuestionEnd = parseOptionalFiniteNumber(src.questionEndTime);
      var rawStopBefore = parseOptionalFiniteNumber(src.stopBeforeAnswer);
      var rawLegacyEnd = parseOptionalFiniteNumber(src.endTime);
      var explicitQuestionEnd =
        rawQuestionEnd !== null && rawQuestionEnd > startTime
          ? rawQuestionEnd
          : rawStopBefore !== null && rawStopBefore > startTime
            ? rawStopBefore
            : null;
      var legacyEnd = rawLegacyEnd !== null && rawLegacyEnd > startTime ? rawLegacyEnd : null;
      var questionEndTime = explicitQuestionEnd !== null ? explicitQuestionEnd : legacyEnd;
      var endTime = questionEndTime;
      var rawAnswerEnd = parseOptionalFiniteNumber(src.answerEndTime);
      var rawRevealEnd = parseOptionalFiniteNumber(src.revealEndTime);
      var answerEndTime = null;
      if (questionEndTime !== null) {
        if (rawAnswerEnd !== null && rawAnswerEnd > questionEndTime) {
          answerEndTime = rawAnswerEnd;
        } else if (rawRevealEnd !== null && rawRevealEnd > questionEndTime) {
          answerEndTime = rawRevealEnd;
        } else if (explicitQuestionEnd !== null && legacyEnd !== null && legacyEnd > explicitQuestionEnd) {
          answerEndTime = legacyEnd;
        }
      }
      return {
        videoType: videoType,
        videoUrl: rawUrl,
        videoId: extractedId,
        videoMode: videoMode,
        startTime: startTime,
        questionEndTime: questionEndTime,
        stopBeforeAnswer: questionEndTime,
        endTime: endTime,
        answerEndTime: answerEndTime,
        revealEndTime: answerEndTime,
        hasExplicitQuestionEnd: explicitQuestionEnd !== null,
        hasRevealSegment: questionEndTime !== null,
        badgeIcon: videoMode === "complete-scene" ? "🎬" : "🎥",
        badgeLabel: videoMode === "complete-scene" ? "أكمل المشهد" : "سؤال على المشهد"
      };
    }

    function formatSeconds(sec) {
      var s = Math.max(0, Math.floor(Number(sec) || 0));
      var m = Math.floor(s / 60);
      var r = s % 60;
      return m + ":" + (r < 10 ? "0" : "") + r;
    }

    function formatPreciseSeconds(sec) {
      var num = Math.max(0, Number(sec) || 0);
      var m = Math.floor(num / 60);
      var r = num - m * 60;
      var whole = Math.floor(r);
      var tenth = Math.floor((r - whole) * 10);
      return m + ":" + (whole < 10 ? "0" : "") + whole + "." + tenth;
    }

    function preconnectYouTube() {
      var real = window.AlMaidanVideoScenePlayer;
      if (real && !real.__isLazyStub && typeof real.preconnectYouTube === "function") {
        return real.preconnectYouTube();
      }
      if (typeof document === "undefined" || !document.head) return;
      ["https://www.youtube.com", "https://www.youtube-nocookie.com", "https://i.ytimg.com"].forEach(function (href) {
        try {
          if (document.head.querySelector('link[rel="preconnect"][href="' + href + '"]')) return;
          var link = document.createElement("link");
          link.rel = "preconnect";
          link.href = href;
          link.crossOrigin = "anonymous";
          document.head.appendChild(link);
        } catch (_e) {}
      });
    }

    function loadReal() {
      return ensureBundle("feature:video-player").then(function () {
        return window.AlMaidanVideoScenePlayer && !window.AlMaidanVideoScenePlayer.__isLazyStub
          ? window.AlMaidanVideoScenePlayer
          : null;
      });
    }

    window.AlMaidanVideoScenePlayer = {
      __isLazyStub: true,
      DEFAULT_MAX_REPLAYS: 2,
      extractYouTubeId: extractYouTubeId,
      resolveVideoConfig: resolveVideoConfig,
      formatSeconds: formatSeconds,
      formatPreciseSeconds: formatPreciseSeconds,
      preconnectYouTube: preconnectYouTube,
      preloadYouTubeAPI: function () {
        return loadReal().then(function (real) {
          if (real && typeof real.preloadYouTubeAPI === "function") {
            return real.preloadYouTubeAPI();
          }
          return null;
        });
      },
      mount: function (containerEl, options) {
        if (!containerEl) return null;
        var existingReal = window.AlMaidanVideoScenePlayer;
        if (existingReal && !existingReal.__isLazyStub && typeof existingReal.mount === "function") {
          return existingReal.mount(containerEl, options);
        }

        var opts = options && typeof options === "object" ? Object.assign({}, options) : {};
        var cfg = resolveVideoConfig(opts);
        var realCtrl = null;
        var destroyed = false;
        var queuedCalls = [];

        containerEl.innerHTML =
          '<div class="vsp-shell" style="display:flex;align-items:center;justify-content:center;min-height:180px;color:#e2e8f0;font-weight:700;">⏳ جاري تحميل مشغّل المشهد...</div>';

        loadReal()
          .then(function (real) {
            if (destroyed || !real || typeof real.mount !== "function") return;
            realCtrl = real.mount(containerEl, opts);
            if (realCtrl && queuedCalls.length > 0) {
              queuedCalls.forEach(function (item) {
                if (typeof realCtrl[item.m] === "function") {
                  try { realCtrl[item.m].apply(realCtrl, item.a); } catch (_e) {}
                }
              });
              queuedCalls = [];
            }
          })
          .catch(function () {
            if (!destroyed && containerEl) {
              containerEl.innerHTML =
                '<div class="vsp-shell" style="display:flex;align-items:center;justify-content:center;min-height:140px;color:#fca5a5;font-weight:700;">⚠️ تعذّر تحميل مشغّل الفيديو حالياً.</div>';
            }
          });

        function callOrQueue(methodName) {
          return function () {
            var args = Array.prototype.slice.call(arguments);
            if (destroyed) return;
            if (realCtrl && typeof realCtrl[methodName] === "function") {
              return realCtrl[methodName].apply(realCtrl, args);
            }
            if (methodName === "setAnswerRevealed") {
              opts.answerRevealed = Boolean(args[0]);
            } else if (methodName === "setMuted") {
              opts.muted = Boolean(args[0]);
            } else if (methodName === "pause") {
              opts.autoplay = false;
            }
            queuedCalls.push({ m: methodName, a: args });
          };
        }

        return {
          config: cfg,
          play: callOrQueue("play"),
          playMain: callOrQueue("playMain"),
          replay: callOrQueue("replay"),
          playReveal: callOrQueue("playReveal"),
          pause: callOrQueue("pause"),
          seekTo: callOrQueue("seekTo"),
          getCurrentTime: function () {
            return realCtrl && typeof realCtrl.getCurrentTime === "function" ? realCtrl.getCurrentTime() : cfg.startTime || 0;
          },
          getDuration: function () {
            if (realCtrl && typeof realCtrl.getDuration === "function") return realCtrl.getDuration();
            return cfg.questionEndTime !== null ? Math.max(0, cfg.questionEndTime - cfg.startTime) : 0;
          },
          isLocked: function () {
            if (realCtrl && typeof realCtrl.isLocked === "function") return realCtrl.isLocked();
            return Boolean(cfg.questionEndTime !== null && !opts.answerRevealed);
          },
          setMuted: callOrQueue("setMuted"),
          toggleMute: callOrQueue("toggleMute"),
          setAnswerRevealed: callOrQueue("setAnswerRevealed"),
          getState: function () {
            if (realCtrl && typeof realCtrl.getState === "function") return realCtrl.getState();
            return {
              ready: false,
              playing: false,
              answerRevealed: Boolean(opts.answerRevealed),
              destroyed: destroyed,
              locked: Boolean(cfg.questionEndTime !== null && !opts.answerRevealed)
            };
          },
          destroy: function () {
            destroyed = true;
            queuedCalls = [];
            if (realCtrl && typeof realCtrl.destroy === "function") {
              realCtrl.destroy();
              realCtrl = null;
            } else if (containerEl) {
              containerEl.innerHTML = "";
            }
          }
        };
      }
    };
  }

  function registerTvSessionSyncProxy() {
    if (window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub) return;

    var PENDING_PAIR_KEY = "taaleelah_pending_pair_tv_v1";
    var ACTIVE_PAIR_KEY = "taaleelah_active_pair_tv_v1";

    function normalizeSessionCode(raw) {
      return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    }

    function readActivePairFromSession() {
      try {
        var raw = sessionStorage.getItem(ACTIVE_PAIR_KEY);
        if (!raw) return null;
        var parsed = JSON.parse(raw);
        if (parsed && parsed.code) {
          return {
            paired: true,
            code: normalizeSessionCode(parsed.code),
            hostName: String(parsed.hostName || "").trim(),
            gameId: parsed.gameId || null
          };
        }
      } catch (_e) {}
      return null;
    }

    function loadReal() {
      return ensureBundle("feature:tv-sync").then(function () {
        hydrateDeferredTvSync();
        return window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub
          ? window.TaaleelahTvSync
          : null;
      });
    }

    function asyncForward(methodName, fallbackVal) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        return loadReal().then(function (real) {
          if (real && typeof real[methodName] === "function") {
            return real[methodName].apply(real, args);
          }
          return fallbackVal;
        });
      };
    }

    function closeGameToolsPopover() {
      if (window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub && typeof window.closeGameToolsPopover === "function" && window.closeGameToolsPopover !== closeGameToolsPopover) {
        return window.closeGameToolsPopover();
      }
      var popover = document.getElementById("game-tools-popover");
      var trigger = document.getElementById("btn-game-tools-menu");
      if (popover) {
        popover.hidden = true;
        popover.style.display = "none";
        popover.classList.remove("is-open");
      }
      if (trigger) {
        trigger.setAttribute("aria-expanded", "false");
      }
    }

    function toggleGameToolsPopover(triggerEl) {
      if (window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub && typeof window.toggleGameToolsPopover === "function" && window.toggleGameToolsPopover !== toggleGameToolsPopover) {
        return window.toggleGameToolsPopover(triggerEl);
      }
      var popover = document.getElementById("game-tools-popover");
      var trigger = triggerEl || document.getElementById("btn-game-tools-menu");
      if (!popover || !trigger) return;

      var currentlyOpen = !popover.hidden && popover.style.display !== "none";
      if (currentlyOpen) {
        closeGameToolsPopover();
        return;
      }

      if (popover.parentElement !== document.body) {
        document.body.appendChild(popover);
      }

      var rect = trigger.getBoundingClientRect();
      var popWidth = Math.min(336, Math.max(260, window.innerWidth - 20));
      var leftPos = Math.max(10, Math.min(rect.left, window.innerWidth - popWidth - 10));
      var topPos = Math.max(10, Math.min(rect.bottom + 8, window.innerHeight - 260));

      popover.style.position = "fixed";
      popover.style.zIndex = "2147483640";
      popover.style.top = Math.round(topPos) + "px";
      popover.style.left = Math.round(leftPos) + "px";
      popover.style.right = "auto";
      popover.style.width = Math.round(popWidth) + "px";
      popover.style.maxHeight = Math.max(200, window.innerHeight - Math.round(topPos) - 14) + "px";
      popover.style.overflowY = "auto";
      popover.style.display = "flex";
      popover.style.pointerEvents = "auto";
      popover.hidden = false;
      popover.classList.add("is-open");
      trigger.setAttribute("aria-expanded", "true");
    }

    var stub = {
      __isLazyStub: true,
      normalizeSessionCode: normalizeSessionCode,
      isConfigured: function () {
        return Boolean(
          window.SeenJeemFirebaseConfig &&
            typeof window.SeenJeemFirebaseConfig.isConfigured === "function" &&
            window.SeenJeemFirebaseConfig.isConfigured()
        );
      },
      isPaired: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.isPaired === "function") {
          return real.isPaired();
        }
        return Boolean(readActivePairFromSession());
      },
      getPairedState: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.getPairedState === "function") {
          return real.getPairedState();
        }
        return readActivePairFromSession() || { paired: false, code: "", hostName: "", gameId: null };
      },
      getPendingPairCode: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.getPendingPairCode === "function") {
          return real.getPendingPairCode();
        }
        try {
          if (window.__TAALEELAH_INITIAL_PAIR_TV__) {
            return normalizeSessionCode(window.__TAALEELAH_INITIAL_PAIR_TV__);
          }
          var sp = new URLSearchParams(window.location.search || "");
          var fromUrl = normalizeSessionCode(sp.get("pairTV") || sp.get("pairtv") || "");
          if (fromUrl) return fromUrl;
          return normalizeSessionCode(sessionStorage.getItem(PENDING_PAIR_KEY) || "");
        } catch (_err) {
          return "";
        }
      },
      clearPendingPairCode: function () {
        try {
          window.__TAALEELAH_INITIAL_PAIR_TV__ = "";
          sessionStorage.removeItem(PENDING_PAIR_KEY);
        } catch (_e) {}
      },
      getServerTimeOffsetMs: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.getServerTimeOffsetMs === "function") {
          return real.getServerTimeOffsetMs();
        }
        return 0;
      },
      onPairingChange: function (fn) {
        if (typeof fn !== "function") return;
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.onPairingChange === "function") {
          real.onPairingChange(fn);
          return;
        }
        tvSyncDeferredState.pairingListeners.push(fn);
      },
      _updateCastTriggerButtons: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real._updateCastTriggerButtons === "function") {
          return real._updateCastTriggerButtons();
        }
        if (readActivePairFromSession()) {
          loadReal().catch(function () {});
        }
      },
      setSessionTheme: function (theme) {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.setSessionTheme === "function") {
          return real.setSessionTheme(theme);
        }
        if (!readActivePairFromSession()) {
          return Promise.resolve();
        }
        return loadReal().then(function (loaded) {
          if (loaded && typeof loaded.setSessionTheme === "function") {
            return loaded.setSessionTheme(theme);
          }
        });
      },
      closePairModal: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.closePairModal === "function") {
          return real.closePairModal();
        }
      },
      disconnectTv: function () {
        var real = window.TaaleelahTvSync;
        if (real && !real.__isLazyStub && typeof real.disconnectTv === "function") {
          return real.disconnectTv();
        }
      },
      openPairModal: asyncForward("openPairModal"),
      pairWithCode: asyncForward("pairWithCode"),
      unpairPhone: asyncForward("unpairPhone"),
      createTvSession: asyncForward("createTvSession"),
      joinTvSession: asyncForward("joinTvSession"),
      publishDisplayState: asyncForward("publishDisplayState"),
      triggerSfx: asyncForward("triggerSfx")
    };

    window.TaaleelahTvSync = stub;
    window.closeGameToolsPopover = closeGameToolsPopover;
    window.toggleGameToolsPopover = toggleGameToolsPopover;
    window.openTvPairingModal = function (opts) {
      return window.TaaleelahTvSync.openPairModal(opts && typeof opts === "object" ? opts : {});
    };

    // إن كان هناك ربط تلفزيون نشط من جلسة سابقة في نفس التبويب، نحمّل المحرك في الخلفية فوراً
    if (readActivePairFromSession()) {
      loadReal().catch(function () {});
    }

    if (typeof document !== "undefined" && !window.__TAALEELAH_LAZY_TV_ACTIONS_BOUND__) {
      window.__TAALEELAH_LAZY_TV_ACTIONS_BOUND__ = true;

      document.addEventListener("click", function (ev) {
        if (window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub) return;
        var target = ev.target;
        if (!target || typeof target.closest !== "function") return;

        var tvTrigger = target.closest('[data-action="open-tv-pair"], [data-tv-cast-trigger]');
        if (tvTrigger) {
          ev.preventDefault();
          ev.stopPropagation();
          closeGameToolsPopover();
          var defaultGameId = tvTrigger.getAttribute("data-tv-cast-trigger") || null;
          window.openTvPairingModal({ defaultGameId: defaultGameId });
          return;
        }

        var toolsTrigger = target.closest('[data-action="toggle-game-tools"]');
        if (toolsTrigger) {
          ev.preventDefault();
          ev.stopPropagation();
          toggleGameToolsPopover(toolsTrigger);
          return;
        }

        var diagTrigger = target.closest("#btn-game-diagnostics");
        if (diagTrigger) {
          ev.preventDefault();
          closeGameToolsPopover();
          var tvSt = stub.getPairedState();
          var remEl = document.getElementById("board-remaining-pill");
          var remTxt = remEl ? remEl.textContent.trim() : "";
          var netTxt = typeof navigator !== "undefined" && navigator.onLine === false ? "أوفلاين" : "متصل بالإنترنت";
          var msg = "🩺 التشخيص: " + netTxt + " • التلفزيون: " + (tvSt.paired ? "متصل (" + tvSt.code + ")" : "غير مربوط") + (remTxt ? " • " + remTxt : "");
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
            window.SeenJeemHostBridge.showToast(msg, "info");
          }
          return;
        }

        var popover = document.getElementById("game-tools-popover");
        if (popover && !popover.hidden && popover.style.display !== "none") {
          if (popover.contains(target)) {
            if (target.closest("button")) {
              setTimeout(function () { closeGameToolsPopover(); }, 0);
            }
          } else {
            closeGameToolsPopover();
          }
        }
      });

      document.addEventListener("keydown", function (ev) {
        if (window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub) return;
        if (ev.key === "Escape") {
          closeGameToolsPopover();
        }
      });

      window.addEventListener("resize", function () {
        if (window.TaaleelahTvSync && !window.TaaleelahTvSync.__isLazyStub) return;
        closeGameToolsPopover();
      });
    }
  }

  function registerFamilyFeudSyncProxy() {
    if (window.SeenJeemFamilyFeudSync && !window.SeenJeemFamilyFeudSync.__isLazyStub) return;

    function loadReal() {
      return ensureBundle("sync:family-feud").then(function () {
        return window.SeenJeemFamilyFeudSync && !window.SeenJeemFamilyFeudSync.__isLazyStub
          ? window.SeenJeemFamilyFeudSync
          : null;
      });
    }

    function asyncForward(methodName) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        return loadReal().then(function (real) {
          if (real && typeof real[methodName] === "function") {
            return real[methodName].apply(real, args);
          }
          return null;
        });
      };
    }

    var stub = {
      __isLazyStub: true,
      ensureLoaded: loadReal,
      isConfigured: function () {
        return Boolean(
          window.SeenJeemFirebaseConfig &&
            typeof window.SeenJeemFirebaseConfig.isConfigured === "function" &&
            window.SeenJeemFirebaseConfig.isConfigured()
        );
      },
      disconnect: function () {
        var real = window.SeenJeemFamilyFeudSync;
        if (real && !real.__isLazyStub && typeof real.disconnect === "function") {
          real.disconnect();
        }
      },
      listSurveys: asyncForward("listSurveys"),
      createSurvey: asyncForward("createSurvey"),
      publishSurveyToFeudBank: asyncForward("publishSurveyToFeudBank"),
      updateSurveyStatus: asyncForward("updateSurveyStatus"),
      deleteSurvey: asyncForward("deleteSurvey"),
      submitSurveyResponse: asyncForward("submitSurveyResponse"),
      fetchPublishedBankQuestions: asyncForward("fetchPublishedBankQuestions"),
      createRoom: asyncForward("createRoom"),
      joinRoom: asyncForward("joinRoom"),
      joinHostRoom: asyncForward("joinHostRoom"),
      kickPlayer: asyncForward("kickPlayer"),
      clearBuzzerWinner: asyncForward("clearBuzzerWinner"),
      publishPublicState: asyncForward("publishPublicState"),
      publishHostPrivate: asyncForward("publishHostPrivate")
    };

    ["roomCode", "connected", "hostToken", "hostPin"].forEach(function (prop) {
      Object.defineProperty(stub, prop, {
        configurable: true,
        enumerable: true,
        get: function () {
          var real = window.SeenJeemFamilyFeudSync;
          if (real && !real.__isLazyStub) return real[prop];
          return prop === "connected" ? false : "";
        }
      });
    });

    window.SeenJeemFamilyFeudSync = stub;
  }

  function registerQuickGamesSyncProxy() {
    if (window.SeenJeemQuickGamesSync && !window.SeenJeemQuickGamesSync.__isLazyStub) return;

    function loadReal() {
      return ensureBundle("sync:quick-games").then(function () {
        return window.SeenJeemQuickGamesSync && !window.SeenJeemQuickGamesSync.__isLazyStub
          ? window.SeenJeemQuickGamesSync
          : null;
      });
    }

    function asyncForward(methodName) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var real = window.SeenJeemQuickGamesSync;
        if (real && !real.__isLazyStub && typeof real[methodName] === "function") {
          return real[methodName].apply(real, args);
        }
        return loadReal().then(function (loaded) {
          if (loaded && typeof loaded[methodName] === "function") {
            return loaded[methodName].apply(loaded, args);
          }
          return null;
        });
      };
    }

    var stub = {
      __isLazyStub: true,
      ensureLoaded: loadReal,
      isConfigured: function () {
        return Boolean(
          window.SeenJeemFirebaseConfig &&
            typeof window.SeenJeemFirebaseConfig.isConfigured === "function" &&
            window.SeenJeemFirebaseConfig.isConfigured()
        );
      },
      getUid: function () {
        var real = window.SeenJeemQuickGamesSync;
        if (real && !real.__isLazyStub && typeof real.getUid === "function") {
          return real.getUid();
        }
        return "";
      },
      closeRoom: function () {
        var real = window.SeenJeemQuickGamesSync;
        if (real && !real.__isLazyStub && typeof real.closeRoom === "function") {
          return real.closeRoom.apply(real, arguments);
        }
        return Promise.resolve();
      },
      disconnect: function () {
        var real = window.SeenJeemQuickGamesSync;
        if (real && !real.__isLazyStub && typeof real.disconnect === "function") {
          return real.disconnect();
        }
      },
      createRoom: asyncForward("createRoom"),
      joinRoom: asyncForward("joinRoom"),
      publishPublicState: asyncForward("publishPublicState"),
      setPrivateJudgePayload: asyncForward("setPrivateJudgePayload"),
      setJudgeUid: asyncForward("setJudgeUid"),
      setActiveActorUid: asyncForward("setActiveActorUid"),
      setJoinLocked: asyncForward("setJoinLocked"),
      kickPlayer: asyncForward("kickPlayer"),
      clearBuzzes: asyncForward("clearBuzzes"),
      sendBuzz: asyncForward("sendBuzz"),
      sendCommand: asyncForward("sendCommand")
    };

    ["gameType", "roomCode", "connected"].forEach(function (prop) {
      Object.defineProperty(stub, prop, {
        configurable: true,
        enumerable: true,
        get: function () {
          var real = window.SeenJeemQuickGamesSync;
          if (real && !real.__isLazyStub) return real[prop];
          if (prop === "connected") return false;
          return prop === "gameType" ? null : "";
        }
      });
    });

    window.SeenJeemQuickGamesSync = stub;
  }

  function registerQuestionReportsServiceProxy() {
    if (window.TaaleelahQuestionReports && !window.TaaleelahQuestionReports.__isLazyStub) return;

    function loadReal() {
      return ensureBundle("feature:question-reports").then(function () {
        return window.TaaleelahQuestionReports && !window.TaaleelahQuestionReports.__isLazyStub
          ? window.TaaleelahQuestionReports
          : null;
      });
    }

    function asyncForward(methodName) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var real = window.TaaleelahQuestionReports;
        if (real && !real.__isLazyStub && typeof real[methodName] === "function") {
          return real[methodName].apply(real, args);
        }
        return loadReal().then(function (loaded) {
          if (loaded && typeof loaded[methodName] === "function") {
            return loaded[methodName].apply(loaded, args);
          }
          return null;
        });
      };
    }

    window.TaaleelahQuestionReports = {
      __isLazyStub: true,
      ensureLoaded: loadReal,
      hasSubmittedInSession: function () {
        var real = window.TaaleelahQuestionReports;
        if (real && !real.__isLazyStub && typeof real.hasSubmittedInSession === "function") {
          return real.hasSubmittedInSession.apply(real, arguments);
        }
        return false;
      },
      hasAnyReportInSessionForQuestion: function () {
        var real = window.TaaleelahQuestionReports;
        if (real && !real.__isLazyStub && typeof real.hasAnyReportInSessionForQuestion === "function") {
          return real.hasAnyReportInSessionForQuestion.apply(real, arguments);
        }
        return false;
      },
      submitReport: asyncForward("submitReport"),
      loadAllReports: asyncForward("loadAllReports"),
      updateReportsStatus: asyncForward("updateReportsStatus"),
      deleteReports: asyncForward("deleteReports"),
      groupReportsByQuestion: asyncForward("groupReportsByQuestion"),
      findLiveQuestion: asyncForward("findLiveQuestion"),
      buildFixBatchExport: asyncForward("buildFixBatchExport"),
      downloadFixBatchJson: asyncForward("downloadFixBatchJson"),
      previewFixBatchImport: asyncForward("previewFixBatchImport"),
      applySingleQuestionEdit: asyncForward("applySingleQuestionEdit"),
      applyFixBatch: asyncForward("applyFixBatch"),
      downloadUpdatedCategoryJson: asyncForward("downloadUpdatedCategoryJson")
    };
  }

  function registerPlatformModalsProxy() {
    function loadRealModal(globalName) {
      return ensureBundle("modal:platform").then(function () {
        hydrateDeferredPlatformModals();
        var real = window[globalName];
        return real && !real.__isLazyStub ? real : null;
      });
    }

    function makeModalStub(globalName, extra) {
      if (window[globalName] && !window[globalName].__isLazyStub) return;
      var stub = {
        __isLazyStub: true,
        isOpen: function () {
          var real = window[globalName];
          return Boolean(real && !real.__isLazyStub && real._isOpen);
        },
        open: function () {
          var args = Array.prototype.slice.call(arguments);
          return loadRealModal(globalName).then(function (real) {
            if (real && typeof real.open === "function") {
              return real.open.apply(real, args);
            }
          });
        },
        close: function () {
          var real = window[globalName];
          if (real && !real.__isLazyStub && typeof real.close === "function") {
            real.close();
          }
        },
        refresh: function () {
          var args = Array.prototype.slice.call(arguments);
          return loadRealModal(globalName).then(function (real) {
            if (real && typeof real.refresh === "function") {
              return real.refresh.apply(real, args);
            }
          });
        }
      };
      if (extra && typeof extra === "object") {
        Object.keys(extra).forEach(function (k) {
          stub[k] = extra[k];
        });
      }
      window[globalName] = stub;
    }

    makeModalStub("AlMaidanPaymentModal");
    makeModalStub("AlMaidanBugReportModal");
    makeModalStub("AlMaidanSuggestModal");
    makeModalStub("AlMaidanFeudSurveyModal");
    makeModalStub("AlMaidanAdminDashboard", {
      _render: function () {
        var real = window.AlMaidanAdminDashboard;
        if (real && !real.__isLazyStub && typeof real._render === "function") {
          real._render();
        }
      },
      refreshEmbedded: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadRealModal("AlMaidanAdminDashboard").then(function (real) {
          if (real && typeof real.refreshEmbedded === "function") {
            return real.refreshEmbedded.apply(real, args);
          }
        });
      },
      refreshData: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadRealModal("AlMaidanAdminDashboard").then(function (real) {
          if (real && typeof real.refreshData === "function") {
            return real.refreshData.apply(real, args);
          }
        });
      }
    });

    // جرس الإشعارات وشارة الرصيد في الهيدر يعملان بخفة عند الإقلاع دون تحميل platformModals.js (174KB)
    var notifInitDone = false;
    makeModalStub("AlMaidanNotificationsUI", {
      init: function () {
        if (notifInitDone) return;
        notifInitDone = true;
        var p = window.AlMaidanPlatform;
        if (!p) return;

        var updateHeaderBadges = function () {
          var unread = typeof p.getUnreadNotificationsCount === "function" ? p.getUnreadNotificationsCount() : 0;
          var badge = document.getElementById("notif-unread-badge");
          if (badge) {
            badge.textContent = unread > 9 ? "9+" : String(unread);
            badge.hidden = unread === 0;
          }
          var credits = typeof p.getUnlockedGames === "function" ? p.getUnlockedGames() : 0;
          var creditsPill = document.getElementById("btn-unlocked-games-pill");
          var creditsCount = document.getElementById("unlocked-games-count");
          if (creditsCount) creditsCount.textContent = String(credits);
          if (creditsPill) {
            var totalSessions = 0;
            try {
              if (window.SeenJeemProfile && typeof window.SeenJeemProfile.computePlayerStats === "function") {
                totalSessions = Number(window.SeenJeemProfile.computePlayerStats().totalSessions) || 0;
              }
            } catch (_e) {}
            creditsPill.hidden = credits <= 0 && totalSessions === 0;
          }
          if (window.AlMaidanNotificationsUI && !window.AlMaidanNotificationsUI.__isLazyStub && window.AlMaidanNotificationsUI._isOpen) {
            if (typeof window.AlMaidanNotificationsUI._render === "function") {
              window.AlMaidanNotificationsUI._render();
            }
          }
        };

        if (typeof p.on === "function") {
          p.on("notifications", updateHeaderBadges);
          p.on("credits", updateHeaderBadges);
        }
        updateHeaderBadges();

        var bellBtn = document.getElementById("btn-open-notifications");
        if (bellBtn && !bellBtn.dataset.notifLazyBound) {
          bellBtn.dataset.notifLazyBound = "1";
          bellBtn.addEventListener("click", function () {
            if (window.AlMaidanNotificationsUI && typeof window.AlMaidanNotificationsUI.open === "function") {
              window.AlMaidanNotificationsUI.open();
            }
          });
        }

        var creditsPillEl = document.getElementById("btn-unlocked-games-pill");
        if (creditsPillEl && !creditsPillEl.dataset.creditsLazyBound) {
          creditsPillEl.dataset.creditsLazyBound = "1";
          creditsPillEl.addEventListener("click", function () {
            if (window.AlMaidanPaymentModal && typeof window.AlMaidanPaymentModal.open === "function") {
              window.AlMaidanPaymentModal.open();
            }
          });
        }
      }
    });
  }

  registerAiCategoryStudioProxy();
  registerResultCardProxy();
  registerBackupManagerProxy();
  registerVideoScenePlayerProxy();
  registerTvSessionSyncProxy();
  registerFamilyFeudSyncProxy();
  registerQuickGamesSyncProxy();
  registerQuestionReportsServiceProxy();
  registerPlatformModalsProxy();
  registerLazyProxy("SeenJeemBaraSalfa", "mode:bara-salfa");
  registerLazyProxy("SeenJeemMafia", "mode:mafia");
  registerLazyProxy("SeenJeemQuizRace", "mode:quiz-race", { ensureFullBank: true });
  registerLazyProxy("SeenJeemFamilyFeud", "mode:family-feud");
  registerLazyProxy("SeenJeemAudioChallengeMode", "mode:audio-challenge", { ensureFullBank: true });
  registerLazyProxy("SeenJeemTournament", "mode:tournament", { ensureFullBank: true });
  registerLazyProxy("SeenJeemCustomPackBuilder", "mode:custom-pack");
  registerLazyProxy("AlMaidanProfileModal", "modal:player-profile");
  registerLazyProxy("TaaleelahQuestionReporter", "modal:question-report", {
    extraMethods: {
      renderReportButtonHtml: function (attrs) {
        var extra = attrs || "";
        return '<button type="button" class="qrep-trigger-btn" ' + extra + ' title="تبليغ عن خطأ بالسؤال" aria-label="تبليغ عن خطأ بالسؤال"><span aria-hidden="true">🚩</span><span>تبليغ عن خطأ</span></button>';
      }
    }
  });
  registerLazyProxy("TaaleelahQuestionReportsAdmin", "admin:question-reports", {
    adminOnlyRefreshBadge: true
  });
  registerLazyProxy("HowToPlayPage", "page:how-to-play", { aliases: ["AlMaidanHowToPlay"] });
  registerLazyProxy("AlMaidanLocalBankEditor", "admin:local-bank", { ensureFullBank: true });
  registerLazyProxy("AlMaidanCommunityAdminPage", "admin:community", {
    aliases: ["AlMaidanQuestionsStudio"],
    ensureFullBank: true
  });
  registerLazyProxy("AlMaidanAdminQuestionStudio", "admin:studio", { ensureFullBank: true });

  // ربط أزرار «كيف تلعب؟» والمسار المباشر /how-to-play لتحميل howToPlayPage.js عند الطلب فقط
  function bindDeferredHowToPlayTriggers() {
    ["btn-header-how-to-play", "btn-open-how-to-play", "btn-footer-how-to-play"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.dataset.htpLazyBound) return;
      el.dataset.htpLazyBound = "1";
      el.addEventListener("click", function (ev) {
        if (window.HowToPlayPage && !window.HowToPlayPage.__isLazyStub) return;
        if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
        window.HowToPlayPage.open();
      });
    });

    var p = String(window.location.pathname || "").replace(/\/+$/, "");
    if (p === "/how-to-play" || window.location.hash === "#how-to-play") {
      window.HowToPlayPage.open({ updateHistory: false, scrollTop: false });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindDeferredHowToPlayTriggers, { once: true });
  } else {
    bindDeferredHowToPlayTriggers();
  }

  window.TaaleelahLazyLoader = {
    loadScript: loadScript,
    loadScripts: loadScriptsSequential,
    loadStylesheet: loadStylesheet,
    ensureBundle: ensureBundle
  };
})();

