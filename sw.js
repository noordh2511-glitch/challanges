/**
 * Service Worker لتطبيق «تعليلة» (Real PWA + Offline App Shell)
 * - يخزّن كامل هيكل التطبيق (App Shell) للعمل 100% دون إنترنت
 * - NetworkFirst لبيانات Google Sheets مع استعادة فورية من الكاش عند انقطاع الشبكة
 * - CacheFirst لخطوط Google Fonts (Cairo) والملفات الثابتة والصور المحلية
 * - navigateFallback يحافظ على معاملات الاستعلام مثل ?mode=display في وضع الأوفلاين
 */
const CACHE_VERSION = "seen-jeem-v6.0.95";
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const SHEETS_CACHE = `${CACHE_VERSION}-sheets`;
const FONTS_CACHE = `${CACHE_VERSION}-fonts`;
const IMAGES_CACHE = `${CACHE_VERSION}-images`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const OFFLINE_PACK_CACHE = "taaleelah-offline-pack-v1";

const MAX_CACHED_IMAGES = 250;
const IMAGES_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 يوماً

// الهيكل الأساسي فقط (App Shell) — الأطوار الفرعية وملفات الأدمن والاستوديو والتلفزيون وcrowd-packs تُخزَّن تلقائياً عند أول استخدام
const APP_SHELL_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./sheets-config.js",
  "./firebaseConfig.js",
  "./adminConfig.js",
  "./src/css/styles.css",
  "./src/utils/safariCompat.js",
  "./src/utils/icons.js",
  "./src/utils/lazyLoader.js",
  "./src/utils/introSplash.js",
  "./src/utils/analytics.js",
  "./src/data/questions.js",
  "./src/data/extra-questions.js",
  "./src/data/verifiedAssetsManifest.js",
  "./src/utils/historyStore.js",
  "./src/utils/sheetSanitizer.js",
  "./src/utils/localBankStore.js",
  "./src/utils/matchStore.js",
  "./src/utils/sessionPersistence.js",
  "./src/utils/finalRound.js",
  "./src/utils/smartImage.js",
  "./src/utils/imagePreloader.js",
  "./src/utils/liveSync.js",
  "./src/utils/wakeLock.js",
  "./src/utils/haptics.js",
  "./src/utils/flaggedQuestionsStore.js",
  "./src/utils/matchArchiveStore.js",
  "./src/utils/blitzMode.js",
  "./src/utils/charadesMode.js",
  "./src/utils/qrGenerator.js",
  "./src/utils/realtimeSync.js",
  "./src/utils/categoryThemes.js",
  "./src/utils/categoryBrowser.js",
  "./src/utils/audioChallengePlayer.js",
  "./src/utils/customPacksStore.js",
  "./src/utils/cloudSyncManager.js",
  "./src/utils/playerProfileManager.js",
  "./src/utils/sheetReportSync.js",
  "./src/utils/pwaManager.js",
  "./src/utils/offlinePackManager.js",
  "./src/utils/platformService.js",
  "./src/js/adInterstitialModal.js",
  "./src/js/adBlockDetector.js",
  "./src/js/audio.js",
  "./src/js/confetti.js",
  "./src/js/heroCarousel.js",
  "./src/utils/gameStageGuard.js",
  "./src/utils/gameFeel.js",
  "./src/utils/voiceHost.js",
  "./src/utils/ttsPlayer.js",
  "./src/utils/varJudgeClient.js",
  "./src/utils/dnaCardGenerator.js",
  "./src/js/dailyChallengeMode.js",
  "./src/js/olympiadMode.js",
  "./src/utils/moodMatcher.js",
  "./src/js/app.js",
  "./apple-touch-icon.png",
  "./src/assets/icons/favicon-64.png",
  "./src/assets/icons/icon.svg",
  "./src/assets/icons/icon-192.png",
  "./src/assets/icons/icon-512.png",
  "./src/assets/brand/logo-comprehensive.webp",
  "./src/assets/brand/main-cover-bg.webp",
  "./src/assets/brand/default-card-cover.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then(async (cache) => {
        // استخدام allSettled لضمان نجاح التثبيت حتى لو تعذّر ملف ثانوي (دون precache لصور /images/ الـ 220 لسرعة التثبيت)
        await Promise.allSettled(
          APP_SHELL_URLS.map(async (url) => {
            try {
              const resp = await fetch(new Request(url, { cache: "reload" }));
              if (!resp || !resp.ok) return null;
              const cleanResp = resp.redirected ? await cloneAsNonRedirectedResponse(resp) : resp;
              await cache.put(url, cleanResp);
            } catch (_err) {
              return null;
            }
          })
        );
      })
  );
});

self.addEventListener("activate", (event) => {
  const activeCaches = new Set([
    APP_SHELL_CACHE,
    SHEETS_CACHE,
    FONTS_CACHE,
    IMAGES_CACHE,
    RUNTIME_CACHE,
    OFFLINE_PACK_CACHE
  ]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!activeCaches.has(key)) {
              return caches.delete(key);
            }
            return null;
          })
        )
      )
      .then(() => self.clients.claim())
      .then(async () => {
        try {
          const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
          for (const client of allClients) {
            client.postMessage({ type: "SW_UPDATED", version: CACHE_VERSION });
          }
        } catch (_err) {}
      })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (event.data && event.data.type === "CLEAR_BANK_CACHE") {
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(SHEETS_CACHE);
          const keys = await cache.keys();
          await Promise.all(
            keys.map((req) => {
              const p = new URL(req.url).pathname;
              if (/\/data\/seen-jeem\//i.test(p)) {
                return cache.delete(req);
              }
              return null;
            })
          );
        } catch (_err) {}
      })()
    );
  }
});

function isImageRequest(request, url) {
  if (request && request.destination === "image") return true;
  return /\.(webp|png|jpe?g|gif|svg|avif|bmp|ico)$/i.test(url.pathname);
}

function isGoogleImageHost(url) {
  return (
    /^lh[0-9]+\.googleusercontent\.com$/i.test(url.hostname) ||
    url.hostname === "drive.usercontent.google.com" ||
    (url.hostname.includes("googleusercontent.com") && /\/(d|img|a|p|ogw)\//i.test(url.pathname))
  );
}

function isGoogleSheetsRequest(url, request) {
  if (isImageRequest(request, url) || isGoogleImageHost(url)) return false;
  return (
    url.hostname.includes("docs.google.com") ||
    url.hostname.includes("googleusercontent.com") ||
    url.hostname.includes("sheets.googleapis.com")
  );
}

function isBankManifestRequest(url) {
  return /\/data\/seen-jeem\/manifest\.json$/i.test(url.pathname);
}

function isBankCategoriesMetaRequest(url) {
  return /\/data\/seen-jeem\/categories-meta\.json$/i.test(url.pathname);
}

function isBankCategoryFileRequest(url) {
  return /\/data\/seen-jeem\/categories\/[^/]+\.json$/i.test(url.pathname);
}

function isBankChunkRequest(url) {
  return /\/data\/seen-jeem\/chunks\/[^/]+\.json$/i.test(url.pathname);
}

function isOfflinePackCompanionAssetRequest(url) {
  return (
    /\/src\/js\/olympiadMode\.js$/i.test(url.pathname) ||
    /\/src\/js\/dailyChallengeMode\.js$/i.test(url.pathname) ||
    /\/src\/data\/familyFeudQuestions\.js$/i.test(url.pathname)
  );
}

async function matchFromCacheNames(request, cacheNames) {
  for (const name of cacheNames) {
    try {
      const cache = await caches.open(name);
      const exact = await cache.match(request);
      if (exact) return exact;
      const loose = await cache.match(request, { ignoreSearch: true });
      if (loose) return loose;
    } catch (_err) {}
  }
  return null;
}

async function networkFirstWithFallbacks(request, primaryCacheName, fallbackCacheNames, timeoutMs = 6000) {
  const primaryCache = await caches.open(primaryCacheName);
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const fetchOpts = {};
    if (controller) fetchOpts.signal = controller.signal;
    if (new URL(request.url).origin === self.location.origin) {
      fetchOpts.cache = "no-cache";
    }
    const response = await fetch(request, Object.keys(fetchOpts).length ? fetchOpts : undefined);
    if (timerId) clearTimeout(timerId);
    if (response && (response.ok || response.type === "opaque")) {
      primaryCache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (_err) {
    if (timerId) clearTimeout(timerId);
    const cached = await matchFromCacheNames(request, fallbackCacheNames);
    if (cached) return cached;
    throw _err;
  }
}

function isGoogleFontsRequest(url) {
  return (
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  );
}

async function networkFirst(request, cacheName, timeoutMs = 6000) {
  const cache = await caches.open(cacheName);
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const fetchOpts = {};
    if (controller) fetchOpts.signal = controller.signal;
    if (new URL(request.url).origin === self.location.origin) {
      fetchOpts.cache = "no-cache";
    }
    const response = await fetch(request, Object.keys(fetchOpts).length ? fetchOpts : undefined);
    if (timerId) clearTimeout(timerId);
    if (response && (response.ok || response.type === "opaque")) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (_err) {
    if (timerId) clearTimeout(timerId);
    const cached = await cache.match(request);
    if (cached) return cached;
    throw _err;
  }
}

async function trimCacheEntries(cache, maxEntries) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch (_err) {}
}

function isValidImageResponse(response) {
  if (!response) return false;
  if (response.type === "opaque") return true;
  if (!response.ok) return false;
  const ct = String(response.headers.get("content-type") || "").toLowerCase();
  // منع تخزين صفحة HTML (مثل SPA fallback) كصورة في الكاش
  if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) return false;
  return true;
}

async function cacheImageWithTimestamp(cache, request, response) {
  try {
    if (!isValidImageResponse(response)) return;
    if (response.type === "opaque") {
      await cache.put(request, response.clone());
    } else {
      const headers = new Headers(response.headers);
      headers.set("x-sw-cached-at", String(Date.now()));
      const body = await response.clone().arrayBuffer();
      if (!body || body.byteLength === 0) return;
      const stamped = new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
      await cache.put(request, stamped);
    }
    await trimCacheEntries(cache, MAX_CACHED_IMAGES);
  } catch (_err) {}
}

async function cacheFirstImages(request, cacheName, maxAgeMs) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    if (!isValidImageResponse(cached)) {
      cache.delete(request).catch(() => {});
    } else {
      const cachedAt = Number(cached.headers.get("x-sw-cached-at")) || 0;
      const isExpired = cachedAt > 0 && Date.now() - cachedAt > maxAgeMs;
      if (!isExpired) {
        return cached;
      }
    }
  }

  try {
    const response = await fetch(request);
    if (isValidImageResponse(response)) {
      cacheImageWithTimestamp(cache, request, response);
    }
    return response;
  } catch (_err) {
    if (cached && isValidImageResponse(cached)) return cached;
    throw _err;
  }
}

function isLocalImagesRequest(url, request) {
  if (url.origin !== self.location.origin) return false;
  if (isImageRequest(request, url)) return true;
  return (
    url.pathname.startsWith("/images/") ||
    url.pathname.includes("/images/") ||
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/src/assets/")
  );
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && (response.ok || response.type === "opaque")) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  return cached || (await networkPromise);
}

function isFirebaseRealtimeOrAuthRequest(url) {
  return (
    url.hostname.endsWith(".firebaseio.com") ||
    url.hostname.endsWith(".firebasedatabase.app") ||
    url.hostname === "identitytoolkit.googleapis.com" ||
    url.hostname === "securetoken.googleapis.com" ||
    url.hostname === "firebase.googleapis.com" ||
    url.hostname === "firebaseinstallations.googleapis.com" ||
    url.hostname === "accounts.google.com" ||
    url.hostname === "script.google.com" ||
    url.hostname === "script.googleusercontent.com" ||
    url.pathname.startsWith("/__/auth/") ||
    (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/"))
  );
}

function isAudioOrRangeRequest(request, url) {
  if (request.headers && request.headers.has("range")) return true;
  if (request.destination === "audio" || request.destination === "video") return true;
  return /\.(mp3|wav|ogg|m4a|aac|opus|webm)$/i.test(url.pathname);
}

function isTvNavigatePath(pathname) {
  const clean = String(pathname || "").trim().toLowerCase();
  return clean === "/tv" || clean === "/tv/";
}

async function cloneAsNonRedirectedResponse(response) {
  if (!response) return response;
  if (!response.redirected) return response;
  const headers = new Headers(response.headers);
  const body = await response.clone().arrayBuffer();
  return new Response(body, {
    status: response.status || 200,
    statusText: response.statusText || "OK",
    headers
  });
}

async function getCleanCachedAppShell(shellCache, request) {
  const candidates = [
    await shellCache.match("./"),
    await shellCache.match("./index.html"),
    request ? await shellCache.match(request) : null,
    await caches.match("./"),
    await caches.match("./index.html")
  ];
  for (const cand of candidates) {
    if (cand && cand.ok) {
      return cand.redirected ? cloneAsNonRedirectedResponse(cand) : cand;
    }
  }
  return null;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // 0) تمرير مباشر لطلبات Firebase RTDB وAuth وطلبات الصوت / Range، وكذلك جميع الصور الخارجية وطلبات الصور في وضع TV (?mode=tv أو /tv)
  if (isFirebaseRealtimeOrAuthRequest(url) || isAudioOrRangeRequest(request, url)) {
    return;
  }
  if (isImageRequest(request, url) && url.origin !== self.location.origin) {
    return;
  }
  if (
    isImageRequest(request, url) &&
    request.referrer &&
    (/(?:[?&]mode=tv(?:&|$)|\/tv(?:\/|\?|#|$))/i.test(request.referrer))
  ) {
    return;
  }

  // 1) تنقلات الصفحات (مع الحفاظ التام على مسار /tv ومعاملات الاستعلام مثل ?mode=display و?mode=remote و?mode=player في الأونلاين والأوفلاين)
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const isSameOriginTv = url.origin === self.location.origin && isTvNavigatePath(url.pathname);
        const shellCache = await caches.open(APP_SHELL_CACHE);

        if (isSameOriginTv) {
          // توحيد /tv/ إلى /tv فورياً قبل تحليل HTML حتى لا يطلب Preload Scanner الأصول النسبية تحت /tv/src/...
          if (url.pathname.toLowerCase() === "/tv/") {
            return Response.redirect(new URL(`/tv${url.search || ""}`, self.location.origin).href, 301);
          }
          try {
            const networkResp = await fetch(request, { cache: "no-cache" });
            if (networkResp && networkResp.ok && !networkResp.redirected && networkResp.type !== "opaqueredirect") {
              shellCache.put("./", networkResp.clone()).catch(() => {});
              shellCache.put(request, networkResp.clone()).catch(() => {});
              return networkResp;
            }
            // حماية قاطعة: إذا أعاد الخادم أو كاش المتصفح تحويلاً (مثل 308 قديم) أو 404 لمسار /tv
            // نجلب الجذر "/" داخلياً ونعيده بـ 200 OK مع إبقاء المتصفح على مسار /tv دون الارتداد للرئيسية
            const rootResp = await fetch(new Request("/", { cache: "no-cache" }));
            if (rootResp && rootResp.ok) {
              const cleanRoot = await cloneAsNonRedirectedResponse(rootResp);
              shellCache.put("./", cleanRoot.clone()).catch(() => {});
              return cleanRoot;
            }
          } catch (_tvNetErr) {}

          const tvFallback = await getCleanCachedAppShell(shellCache, request);
          if (tvFallback) return tvFallback;
          return new Response(
            "<!DOCTYPE html><html lang='ar' dir='rtl'><body style='background:#060b19;color:#fff;font-family:sans-serif;text-align:center;padding:3rem'><h1>تعليلة TV</h1><p>أنت غير متصل بالإنترنت حالياً.</p></body></html>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }

        try {
          const networkResp = await fetch(request, { cache: "no-cache" });
          if (networkResp && networkResp.ok && !networkResp.redirected) {
            if (url.pathname === "/" || url.pathname === "/index.html") {
              shellCache.put("./", networkResp.clone()).catch(() => {});
              shellCache.put("./index.html", networkResp.clone()).catch(() => {});
            } else {
              shellCache.put(request, networkResp.clone()).catch(() => {});
            }
          }
          return networkResp;
        } catch (_offlineErr) {
          const fallback = await getCleanCachedAppShell(shellCache, request);
          if (fallback) return fallback;
          return new Response(
            "<!DOCTYPE html><html lang='ar' dir='rtl'><body style='background:#060b19;color:#fff;font-family:sans-serif;text-align:center;padding:3rem'><h1>سين جيم</h1><p>أنت غير متصل بالإنترنت حالياً.</p></body></html>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
    return;
  }

  // 2) طلبات بنك الأسئلة المجمّع وحزمة الأوفلاين:
  //    - manifest.json و categories-meta.json: Network-First (أونلاين دائماً تجلب أحدث نسخة من السيرفر دون كاش،
  //      وعند فشل الشبكة فقط تسقط تلقائياً على OFFLINE_PACK_CACHE حتى يعمل التطبيق فعلياً بدون إنترنت)
  //    - categories/*.json: Network-First بمهلة 15 ثانية مع fallback بالترتيب SHEETS_CACHE -> OFFLINE_PACK_CACHE -> APP_SHELL_CACHE
  //    - chunks/*: Network-First بمهلة 60 ثانية حتى لا تفشل على Wi-Fi التلفزيون
  if (isBankManifestRequest(url) || isBankCategoriesMetaRequest(url)) {
    event.respondWith(
      (async () => {
        try {
          const networkResp = await fetch(
            new Request(request.url, { method: "GET", cache: "no-store", credentials: request.credentials })
          );
          if (networkResp && networkResp.ok) {
            return networkResp;
          }
          const offlineFallback = await matchFromCacheNames(request, [OFFLINE_PACK_CACHE]);
          if (offlineFallback) return offlineFallback;
          return networkResp;
        } catch (_netErr) {
          const offlineFallback = await matchFromCacheNames(request, [OFFLINE_PACK_CACHE]);
          if (offlineFallback) return offlineFallback;
          throw _netErr;
        }
      })()
    );
    return;
  }
  if (isBankCategoryFileRequest(url)) {
    event.respondWith(
      networkFirstWithFallbacks(
        request,
        SHEETS_CACHE,
        [SHEETS_CACHE, OFFLINE_PACK_CACHE, APP_SHELL_CACHE],
        15000
      )
    );
    return;
  }
  if (isBankChunkRequest(url)) {
    event.respondWith(networkFirst(request, SHEETS_CACHE, 60000));
    return;
  }
  if (isGoogleSheetsRequest(url, request)) {
    event.respondWith(networkFirst(request, SHEETS_CACHE, 15000));
    return;
  }

  // 3) خطوط Google Fonts (Cairo): CacheFirst
  if (isGoogleFontsRequest(url)) {
    event.respondWith(cacheFirst(request, FONTS_CACHE));
    return;
  }

  // 4) صور الفئات والمجموعات (/images/ و /assets/): CacheFirst آمن يتحقق من content-type
  if (isLocalImagesRequest(url, request)) {
    event.respondWith(cacheFirstImages(request, IMAGES_CACHE, IMAGES_MAX_AGE_MS));
    return;
  }

  // 5) ملفات JS و CSS من نفس الأصل: NetworkFirst لضمان تطابق السكربتات مع index.html دائماً (مع fallback فوري للكاش عند انقطاع الإنترنت)
  if (url.origin === self.location.origin) {
    if (isOfflinePackCompanionAssetRequest(url)) {
      event.respondWith(
        networkFirstWithFallbacks(
          request,
          APP_SHELL_CACHE,
          [SHEETS_CACHE, OFFLINE_PACK_CACHE, APP_SHELL_CACHE],
          5000
        )
      );
      return;
    }
    if (/\.(js|css)$/i.test(url.pathname)) {
      event.respondWith(networkFirst(request, APP_SHELL_CACHE, 5000));
      return;
    }
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(APP_SHELL_CACHE);
        const exactCached = await shellCache.match(request, { ignoreSearch: true });
        if (exactCached) {
          fetch(request)
            .then((fresh) => {
              if (fresh && fresh.ok) {
                shellCache.put(request, fresh.clone()).catch(() => {});
              }
            })
            .catch(() => {});
          return exactCached;
        }
        return staleWhileRevalidate(request, RUNTIME_CACHE);
      })()
    );
  }
});
