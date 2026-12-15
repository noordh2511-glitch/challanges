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

  function loadScript(src) {
    if (!src) return Promise.resolve();
    if (scriptPromises[src]) return scriptPromises[src];
    scriptPromises[src] = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.lazyLoaded === "1") {
        resolve();
        return;
      }
      var el = document.createElement("script");
      el.src = src;
      el.async = false;
      el.onload = function () {
        el.dataset.lazyLoaded = "1";
        resolve();
      };
      el.onerror = function () {
        delete scriptPromises[src];
        reject(new Error("Failed to load script: " + src));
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
    if (stylePromises[href]) return stylePromises[href];
    stylePromises[href] = new Promise(function (resolve) {
      var existing = document.querySelector('link[rel="stylesheet"][href="' + href + '"]');
      if (existing) {
        resolve();
        return;
      }
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.onload = function () {
        resolve();
      };
      link.onerror = function () {
        resolve();
      };
      document.head.appendChild(link);
    });
    return stylePromises[href];
  }

  var BUNDLES = {
    "companion:tv": {
      styles: ["src/css/tvRoom.css"],
      scripts: [
        "src/utils/tvAudioEngine.js",
        "src/utils/tvRecapCardGenerator.js",
        "src/utils/tvRoomSync.js",
        "src/utils/tvPartyGames.js",
        "src/js/taaleelahTvView.js"
      ]
    },
    "companion:tv-join": {
      styles: ["src/css/tvRoom.css"],
      scripts: [
        "src/utils/baraSalfaBank.js",
        "src/utils/tvRecapCardGenerator.js",
        "src/utils/tvRoomSync.js",
        "src/utils/tvPartyGames.js",
        "src/js/tvRoomJoinView.js"
      ]
    },
    "companion:display": { scripts: ["src/js/displayView.js"] },
    "companion:remote": { scripts: ["src/js/remoteHostView.js"] },
    "companion:player": { scripts: ["src/js/playerView.js"] },
    "companion:bara-player": {
      scripts: ["src/utils/baraSalfaBank.js", "src/utils/baraSalfaSync.js", "src/js/baraSalfaPlayerView.js"]
    },
    "companion:mafia-player": {
      scripts: ["src/utils/mafiaSync.js", "src/js/mafiaPlayerView.js"]
    },
    "companion:quick-player": { scripts: ["src/js/quickGamePlayerView.js"] },
    "companion:quiz-race-player": {
      scripts: ["src/utils/quizRaceSync.js", "src/js/quizRacePlayerView.js"]
    },
    "companion:feud-player": {
      scripts: ["src/data/familyFeudQuestions.js", "src/js/familyFeudPlayerView.js"]
    },
    "companion:feud-host": {
      scripts: ["src/data/familyFeudQuestions.js", "src/js/familyFeudHostView.js"]
    },
    "mode:bara-salfa": {
      scripts: ["src/utils/baraSalfaBank.js", "src/utils/baraSalfaSync.js", "src/js/baraSalfaMode.js"]
    },
    "mode:mafia": {
      scripts: ["src/utils/mafiaSync.js", "src/js/mafiaMode.js"]
    },
    "mode:quiz-race": {
      scripts: ["src/utils/quizRaceSync.js", "src/js/quizRaceMode.js"]
    },
    "mode:family-feud": {
      scripts: ["src/data/familyFeudQuestions.js", "src/js/familyFeudMode.js"]
    },
    "mode:audio-challenge": {
      scripts: ["src/js/audioChallengeMode.js"]
    },
    "mode:tournament": {
      scripts: ["src/js/tournamentMode.js"]
    },
    "mode:custom-pack": {
      scripts: ["src/utils/mediaLibraryService.js", "src/js/customPackBuilder.js"]
    },
    "page:how-to-play": {
      scripts: ["src/js/howToPlayPage.js"]
    },
    "admin:local-bank": {
      scripts: ["src/utils/mediaLibraryService.js", "src/js/localBankEditor.js"]
    },
    "admin:community": {
      scripts: ["src/utils/mediaLibraryService.js", "src/js/communityAdminPage.js"]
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
   * إنشاء وكيل شفاف لوضع لعب أو لوحة إدارة:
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
      render: function () {
        var args = Array.prototype.slice.call(arguments);
        return loadAndHydrate().then(function (real) {
          if (real && typeof real.render === "function") {
            return real.render.apply(real, args);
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

    window[globalName] = stub;
    if (Array.isArray(o.aliases)) {
      o.aliases.forEach(function (alias) {
        window[alias] = stub;
      });
    }
  }

  registerLazyProxy("SeenJeemBaraSalfa", "mode:bara-salfa");
  registerLazyProxy("SeenJeemMafia", "mode:mafia");
  registerLazyProxy("SeenJeemQuizRace", "mode:quiz-race", { ensureFullBank: true });
  registerLazyProxy("SeenJeemFamilyFeud", "mode:family-feud");
  registerLazyProxy("SeenJeemAudioChallengeMode", "mode:audio-challenge", { ensureFullBank: true });
  registerLazyProxy("SeenJeemTournament", "mode:tournament", { ensureFullBank: true });
  registerLazyProxy("SeenJeemCustomPackBuilder", "mode:custom-pack");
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
