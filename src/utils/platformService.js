/**
 * خدمة المنصة الموحّدة لمنصة «الميدان» (meedanplay.app)
 * - إدارة إعدادات الموقع والاتصال (appConfig/siteInfo) والربح/كليك (appConfig/monetization)
 * - إدارة رصيد الألعاب الخالية من الإعلانات (userCredits/{uid}/unlockedGames)
 * - طلبات الدفع عبر كليك (paymentRequests/{id})
 * - التبليغ عن المشاكل مع إرفاق صورة للبريد الإلكتروني (FormSubmit) + حفظ في (bugReports/{id})
 * - اقتراحات الفئات (categorySuggestions/{id}) وإشعارات اللاعبين اللحظية (userNotifications/{uid})
 * - عمليات لوحة تحكم الأدمن (محمية بالتحقق من بريد الأدمن المعتمد في adminConfig.js)
 */
(function () {
  "use strict";

  const FIREBASE_SDK_VER = "10.14.1";
  const CONFIG_CACHE_KEY = "al_maidan_config_cache_v1";
  const CREDITS_LOCAL_KEY = "al_maidan_unlocked_games_v1";
  const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5MB

  const DEFAULT_SITE_INFO = Object.freeze({
    email: "noor.dh2511@gmail.com",
    reportEmail: "noor.dh2511@gmail.com",
    phone: "",
    whatsapp: "",
    instagram: "",
    twitter: "",
    tiktok: "",
    facebook: "",
    contactNote: "نسعد بتواصلك معنا لأي استفسار، ملاحظة، أو اقتراح لتطوير منصة «الميدان»."
  });

  const DEFAULT_MONETIZATION = Object.freeze({
    cliqAlias: "MEEDANPLAY",
    cliqBank: "البنك العربي",
    cliqHolderName: "منصة الميدان",
    adsenseClient: "ca-pub-8453095755766051",
    singleGamePrice: 0.5,
    pack5Price: 2.0,
    pack5Count: 5
  });

  function sanitizeKey(raw) {
    return (
      String(raw || "")
        .trim()
        .replace(/[.#$\[\]\/\s]+/g, "_")
        .slice(0, 48) || "default"
    );
  }

  function makeId(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getDefaultAdminEmail() {
    try {
      const list = window.SeenJeemAdminConfig && window.SeenJeemAdminConfig.getConfiguredAdminEmails();
      if (Array.isArray(list) && list.length > 0) return list[0];
    } catch (_err) {}
    return DEFAULT_SITE_INFO.reportEmail;
  }

  function formatJod(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n < 0) return "0.50";
    return n.toFixed(2);
  }

  class AlMaidanPlatformService {
    constructor() {
      this._sdk = null;
      this._app = null;
      this._auth = null;
      this._db = null;
      this._uid = null;
      this._unsubs = [];
      this._initialized = false;

      this.siteInfo = { ...DEFAULT_SITE_INFO, email: getDefaultAdminEmail(), reportEmail: getDefaultAdminEmail() };
      this.monetization = { ...DEFAULT_MONETIZATION };
      this.unlockedGames = this._loadLocalCredits();
      this.notifications = [];
      this._seenNotifIds = new Set();
      this._notifInitialLoaded = false;

      this._listeners = {
        config: new Set(),
        credits: new Set(),
        notifications: new Set()
      };

      this._loadCachedConfig();
    }

    _loadCachedConfig() {
      try {
        const raw = localStorage.getItem(CONFIG_CACHE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.siteInfo) {
          this.siteInfo = { ...this.siteInfo, ...parsed.siteInfo };
        }
        if (parsed && parsed.monetization) {
          this.monetization = { ...this.monetization, ...parsed.monetization };
        }
      } catch (_err) {}
    }

    _saveCachedConfig() {
      try {
        localStorage.setItem(
          CONFIG_CACHE_KEY,
          JSON.stringify({
            siteInfo: this.siteInfo,
            monetization: this.monetization,
            updatedAt: Date.now()
          })
        );
      } catch (_err) {}
    }

    _loadLocalCredits() {
      try {
        const n = Number(localStorage.getItem(CREDITS_LOCAL_KEY));
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      } catch (_err) {
        return 0;
      }
    }

    _saveLocalCredits(val) {
      const clean = Math.max(0, Math.floor(Number(val) || 0));
      this.unlockedGames = clean;
      try {
        localStorage.setItem(CREDITS_LOCAL_KEY, String(clean));
      } catch (_err) {}
      this._emit("credits", clean);
    }

    on(event, fn) {
      if (this._listeners[event] && typeof fn === "function") {
        this._listeners[event].add(fn);
        return () => this._listeners[event].delete(fn);
      }
      return () => {};
    }

    _emit(event, payload) {
      const set = this._listeners[event];
      if (!set) return;
      set.forEach((fn) => {
        try {
          fn(payload);
        } catch (_err) {}
      });
    }

    getSiteInfo() {
      return { ...this.siteInfo };
    }

    getMonetization() {
      return { ...this.monetization };
    }

    getUnlockedGames() {
      return Math.max(0, Math.floor(Number(this.unlockedGames) || 0));
    }

    getNotifications() {
      return this.notifications.slice();
    }

    getUnreadNotificationsCount() {
      return this.notifications.filter((n) => n && n.read !== true).length;
    }

    isAdmin() {
      return Boolean(
        window.SeenJeemAdminConfig &&
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.SeenJeemAdminConfig.isCurrentUserAdmin()
      );
    }

    async _loadSdk() {
      if (this._sdk) return this._sdk;
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
      const [appMod, authMod, dbMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-database.js`)
      ]);
      this._sdk = { appMod, authMod, dbMod };
      return this._sdk;
    }

    async ensureReady({ requireAuth = true } = {}) {
      const cfg = window.SeenJeemFirebaseConfig ? window.SeenJeemFirebaseConfig.getConfig() : null;
      if (!window.SeenJeemFirebaseConfig || !window.SeenJeemFirebaseConfig.isValidConfig(cfg)) {
        throw new Error("خدمة المنصة غير متوفرة حالياً، يرجى المحاولة لاحقاً.");
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new Error("لا يوجد اتصال بالإنترنت حالياً.");
      }

      const sdk = await this._loadSdk();
      this._sdk = sdk;

      if (!this._app) {
        // مشاركة تطبيق المضيف لحماية جلسة تسجيل الدخول بحساب Google
        const appName = `seen-jeem-host-${sanitizeKey(cfg.projectId)}`;
        const existingApp = sdk.appMod.getApps().find((a) => a.name === appName);
        this._app = existingApp || sdk.appMod.initializeApp(cfg, appName);
        this._auth = sdk.authMod.getAuth(this._app);
        this._db = sdk.dbMod.getDatabase(this._app);
      }

      if (typeof this._auth.authStateReady === "function") {
        await this._auth.authStateReady();
      }

      if (requireAuth && this._auth.currentUser === null) {
        await sdk.authMod.signInAnonymously(this._auth);
      }

      const uid = this._auth.currentUser ? this._auth.currentUser.uid : null;
      if (requireAuth && !uid) {
        throw new Error("تعذّر التحقق من الجلسة حالياً، يرجى المحاولة مرة أخرى.");
      }
      if (uid) this._uid = uid;

      return { sdk, db: this._db, auth: this._auth, uid };
    }

    _clearUserListeners() {
      this._unsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_err) {}
      });
      this._unsubs = [];
    }

    /**
     * بدء المراقبة اللحظية لإعدادات المنصة ورصيد اللاعب والإشعارات
     */
    async startRealtimeSync() {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      try {
        const { sdk, db, auth } = await this.ensureReady({ requireAuth: true });
        const { ref, onValue } = sdk.dbMod;

        if (!this._initialized) {
          this._initialized = true;

          // 1) مراقبة appConfig/siteInfo
          onValue(
            ref(db, "appConfig/siteInfo"),
            (snap) => {
              const val = snap.val();
              if (val && typeof val === "object") {
                this.siteInfo = { ...this.siteInfo, ...val };
                this._saveCachedConfig();
                this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
              }
            },
            () => {}
          );

          // 2) مراقبة appConfig/monetization
          onValue(
            ref(db, "appConfig/monetization"),
            (snap) => {
              const val = snap.val();
              if (val && typeof val === "object") {
                this.monetization = {
                  ...this.monetization,
                  ...val,
                  singleGamePrice: Number(val.singleGamePrice) > 0 ? Number(val.singleGamePrice) : DEFAULT_MONETIZATION.singleGamePrice,
                  pack5Price: Number(val.pack5Price) > 0 ? Number(val.pack5Price) : DEFAULT_MONETIZATION.pack5Price,
                  pack5Count: Number(val.pack5Count) > 0 ? Math.floor(Number(val.pack5Count)) : DEFAULT_MONETIZATION.pack5Count
                };
                this._saveCachedConfig();
                this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
              }
            },
            () => {}
          );

          // 3) إعادة ربط مستمعي المستخدم عند تبديل الحساب (زائر <-> Google)
          if (sdk.authMod && typeof sdk.authMod.onAuthStateChanged === "function") {
            sdk.authMod.onAuthStateChanged(auth, (user) => {
              if (user && user.uid) {
                this._bindUserStreams(sdk, db, user.uid);
              }
            });
          }
        }

        if (auth.currentUser && auth.currentUser.uid) {
          this._bindUserStreams(sdk, db, auth.currentUser.uid);
        }
      } catch (_err) {
        // يعمل التطبيق بسلاسة بالقيم الافتراضية والمحفوظة عند ضعف الاتصال
      }
    }

    _bindUserStreams(sdk, db, uid) {
      if (!uid) return;
      if (this._boundUid === uid && this._unsubs.length > 0) return;
      this._clearUserListeners();
      this._boundUid = uid;
      this._uid = uid;
      this._notifInitialLoaded = false;
      this._seenNotifIds = new Set();

      const { ref, onValue } = sdk.dbMod;

      // رصيد الألعاب المدفوعة بدون إعلانات
      this._unsubs.push(
        onValue(
          ref(db, `userCredits/${uid}/unlockedGames`),
          (snap) => {
            const val = snap.val();
            if (typeof val === "number" && Number.isFinite(val)) {
              this._saveLocalCredits(val);
            }
          },
          () => {}
        )
      );

      // الإشعارات اللحظية للاعب
      this._unsubs.push(
        onValue(
          ref(db, `userNotifications/${uid}`),
          (snap) => {
            const raw = snap.val() || {};
            const list = Object.keys(raw)
              .map((k) => ({ id: k, ...(raw[k] || {}) }))
              .filter((item) => item && typeof item.message === "string")
              .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

            if (this._notifInitialLoaded) {
              list.forEach((n) => {
                if (!this._seenNotifIds.has(n.id) && n.read !== true) {
                  if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
                    window.SeenJeemHostBridge.showToast(`🔔 ${n.message}`, "success");
                  }
                }
              });
            }

            list.forEach((n) => this._seenNotifIds.add(n.id));
            this._notifInitialLoaded = true;
            this.notifications = list;
            this._emit("notifications", list);
          },
          () => {}
        )
      );
    }

    /**
     * خصم لعبة واحدة تلقائياً عند وجود رصيد unlockedGames > 0
     */
    async consumeOneUnlockedGame() {
      const currentLocal = this.getUnlockedGames();
      if (currentLocal <= 0) return { ok: false, remaining: 0 };

      const nextLocal = Math.max(0, currentLocal - 1);
      this._saveLocalCredits(nextLocal);

      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        const creditRef = sdk.dbMod.ref(db, `userCredits/${uid}/unlockedGames`);
        const tx = await sdk.dbMod.runTransaction(creditRef, (cur) => {
          const n = Math.floor(Number(cur) || 0);
          if (n <= 0) return 0;
          return n - 1;
        });
        const finalVal = tx && tx.snapshot ? Math.max(0, Math.floor(Number(tx.snapshot.val()) || 0)) : nextLocal;
        this._saveLocalCredits(finalVal);
        return { ok: true, remaining: finalVal };
      } catch (_err) {
        return { ok: true, remaining: nextLocal };
      }
    }

    /**
     * إرسال طلب دفع عبر كليك (CliQ) -> paymentRequests/{id}
     */
    async submitPaymentRequest({ packageKey = "single", gamesCount = 1, amount = 0.5, senderName = "", referenceNote = "" }) {
      const cleanSender = String(senderName || "").trim().slice(0, 80);
      if (cleanSender.length < 2) {
        throw new Error("يرجى كتابة اسم المحوّل كما يظهر في تطبيق البنك.");
      }

      const { sdk, db, auth, uid } = await this.ensureReady({ requireAuth: true });
      const id = makeId("pay");
      const user = auth.currentUser || {};
      const profileName =
        (window.SeenJeemProfile && window.SeenJeemProfile.getProfile().displayName) ||
        user.displayName ||
        "لاعب";

      const payload = {
        id,
        uid,
        playerName: String(profileName).slice(0, 60),
        playerEmail: String(user.email || "").slice(0, 120),
        packageKey: packageKey === "pack5" ? "pack5" : "single",
        gamesCount: Math.max(1, Math.floor(Number(gamesCount) || 1)),
        amount: Number(Number(amount).toFixed(2)) || 0.5,
        senderName: cleanSender,
        referenceNote: String(referenceNote || "").trim().slice(0, 180),
        status: "pending",
        createdAt: Date.now()
      };

      await sdk.dbMod.set(sdk.dbMod.ref(db, `paymentRequests/${id}`), payload);
      return { ok: true, id, payload };
    }

    /**
     * إرسال بلاغ عن مشكلة:
     * 1) إرسال البلاغ + الصورة المرفقة (<= 5MB) عبر FormSubmit إلى بريد الأدمن
     * 2) حفظ سجل البلاغ في bugReports/{id}
     */
    async submitBugReport({ gameName = "عام", description = "", playerEmail = "", screenshotFile = null }) {
      const cleanDesc = String(description || "").trim().slice(0, 1500);
      if (cleanDesc.length < 5) {
        throw new Error("يرجى كتابة وصف واضح للمشكلة (5 أحرف على الأقل).");
      }
      if (screenshotFile) {
        if (screenshotFile.size > MAX_SCREENSHOT_BYTES) {
          throw new Error("حجم الصورة المرفقة يتجاوز الحد المسموح (5 ميجابايت).");
        }
        if (screenshotFile.type && !screenshotFile.type.startsWith("image/")) {
          throw new Error("يرجى اختيار ملف صورة صالح فقط.");
        }
      }

      const cleanGame = String(gameName || "عام").trim().slice(0, 80);
      const cleanEmail = String(playerEmail || "").trim().slice(0, 120);
      const adminEmail =
        String(this.siteInfo.reportEmail || this.siteInfo.email || getDefaultAdminEmail()).trim() ||
        DEFAULT_SITE_INFO.reportEmail;

      // 1) الإرسال إلى البريد عبر FormSubmit بصيغة multipart/form-data (يدعم المرفقات)
      let emailDispatched = false;
      try {
        const fd = new FormData();
        fd.append("_subject", `[الميدان] بلاغ مشكلة — ${cleanGame}`);
        fd.append("_captcha", "false");
        fd.append("_template", "table");
        fd.append("اللعبة", cleanGame);
        fd.append("وصف_المشكلة", cleanDesc);
        if (cleanEmail) fd.append("بريد_اللاعب", cleanEmail);
        fd.append("الرابط", typeof window !== "undefined" ? window.location.href : "https://meedanplay.app");
        if (screenshotFile) {
          fd.append("attachment", screenshotFile, screenshotFile.name || "screenshot.png");
        }

        await fetch(`https://formsubmit.co/${encodeURIComponent(adminEmail)}`, {
          method: "POST",
          mode: "no-cors",
          body: fd
        });
        emailDispatched = true;
      } catch (_emailErr) {
        emailDispatched = false;
      }

      // 2) حفظ سجل البلاغ في قاعدة البيانات ليظهر في لوحة الأدمن
      let savedInDb = false;
      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        const id = makeId("bug");
        await sdk.dbMod.set(sdk.dbMod.ref(db, `bugReports/${id}`), {
          id,
          uid,
          gameName: cleanGame,
          description: cleanDesc,
          playerEmail: cleanEmail,
          hasScreenshot: Boolean(screenshotFile),
          screenshotName: screenshotFile ? String(screenshotFile.name || "image").slice(0, 100) : "",
          status: "open",
          createdAt: Date.now()
        });
        savedInDb = true;
      } catch (_dbErr) {
        savedInDb = false;
      }

      if (!emailDispatched && !savedInDb) {
        throw new Error("تعذّر إرسال البلاغ حالياً، يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.");
      }

      return { ok: true, emailDispatched, savedInDb };
    }

    /**
     * اقتراح فئة جديدة -> categorySuggestions/{id}
     */
    async submitCategorySuggestion({ categoryName = "", description = "" }) {
      const cleanName = String(categoryName || "").trim().slice(0, 60);
      const cleanDesc = String(description || "").trim().slice(0, 600);
      if (cleanName.length < 2) {
        throw new Error("يرجى كتابة اسم الفئة المقترحة.");
      }

      const { sdk, db, auth, uid } = await this.ensureReady({ requireAuth: true });
      const id = makeId("sug");
      const user = auth.currentUser || {};
      const profileName =
        (window.SeenJeemProfile && window.SeenJeemProfile.getProfile().displayName) ||
        user.displayName ||
        "لاعب";

      await sdk.dbMod.set(sdk.dbMod.ref(db, `categorySuggestions/${id}`), {
        id,
        uid,
        playerName: String(profileName).slice(0, 60),
        categoryName: cleanName,
        description: cleanDesc,
        status: "pending",
        createdAt: Date.now()
      });

      return { ok: true, id };
    }

    async markAllNotificationsRead() {
      const unread = this.notifications.filter((n) => n && n.read !== true);
      if (unread.length === 0) return;

      this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
      this._emit("notifications", this.notifications);

      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        await Promise.all(
          unread.map((n) =>
            sdk.dbMod.update(sdk.dbMod.ref(db, `userNotifications/${uid}/${n.id}`), {
              read: true,
              readAt: Date.now()
            })
          )
        );
      } catch (_err) {}
    }

    /* =========================================================
       عمليات لوحة تحكم الأدمن (للمالك فقط)
       ========================================================= */
    _assertAdmin() {
      if (!this.isAdmin()) {
        throw new Error("هذه العملية متاحة لإدارة المنصة فقط.");
      }
    }

    async saveSiteInfo(nextInfo = {}) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const clean = {
        email: String(nextInfo.email || "").trim().slice(0, 120),
        reportEmail: String(nextInfo.reportEmail || nextInfo.email || "").trim().slice(0, 120),
        phone: String(nextInfo.phone || "").trim().slice(0, 40),
        whatsapp: String(nextInfo.whatsapp || "").trim().slice(0, 40),
        instagram: String(nextInfo.instagram || "").trim().slice(0, 180),
        twitter: String(nextInfo.twitter || "").trim().slice(0, 180),
        tiktok: String(nextInfo.tiktok || "").trim().slice(0, 180),
        facebook: String(nextInfo.facebook || "").trim().slice(0, 180),
        contactNote: String(nextInfo.contactNote || "").trim().slice(0, 600),
        updatedAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, "appConfig/siteInfo"), clean);
      this.siteInfo = { ...this.siteInfo, ...clean };
      this._saveCachedConfig();
      this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
      return { ok: true, siteInfo: clean };
    }

    async saveMonetization(nextCfg = {}) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const singlePrice = Math.max(0.1, Number(nextCfg.singleGamePrice) || DEFAULT_MONETIZATION.singleGamePrice);
      const pack5Price = Math.max(0.1, Number(nextCfg.pack5Price) || DEFAULT_MONETIZATION.pack5Price);
      const clean = {
        cliqAlias: String(nextCfg.cliqAlias || "").trim().slice(0, 60),
        cliqBank: String(nextCfg.cliqBank || "").trim().slice(0, 80),
        cliqHolderName: String(nextCfg.cliqHolderName || "").trim().slice(0, 100),
        adsenseClient: String(nextCfg.adsenseClient || DEFAULT_MONETIZATION.adsenseClient).trim().slice(0, 60),
        singleGamePrice: Number(singlePrice.toFixed(2)),
        pack5Price: Number(pack5Price.toFixed(2)),
        pack5Count: Math.max(2, Math.floor(Number(nextCfg.pack5Count) || 5)),
        updatedAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, "appConfig/monetization"), clean);
      this.monetization = { ...this.monetization, ...clean };
      this._saveCachedConfig();
      this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
      return { ok: true, monetization: clean };
    }

    async loadAdminData() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, get } = sdk.dbMod;

      const safeGet = async (path) => {
        try {
          const snap = await get(ref(db, path));
          return snap.exists() ? snap.val() : {};
        } catch (_err) {
          return {};
        }
      };

      const [payObj, sugObj, bugObj] = await Promise.all([
        safeGet("paymentRequests"),
        safeGet("categorySuggestions"),
        safeGet("bugReports")
      ]);

      const toSortedList = (obj) =>
        Object.keys(obj || {})
          .map((k) => ({ id: k, ...(obj[k] || {}) }))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

      return {
        paymentRequests: toSortedList(payObj),
        categorySuggestions: toSortedList(sugObj),
        bugReports: toSortedList(bugObj)
      };
    }

    async approvePaymentRequest(request) {
      this._assertAdmin();
      if (!request || !request.id || !request.uid) {
        throw new Error("بيانات طلب الدفع غير مكتملة.");
      }
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, update, set, runTransaction } = sdk.dbMod;
      const gamesCount = Math.max(1, Math.floor(Number(request.gamesCount) || 1));

      // 1) تحديث حالة الطلب إلى approved
      await update(ref(db, `paymentRequests/${request.id}`), {
        status: "approved",
        reviewedAt: Date.now()
      });

      // 2) زيادة رصيد اللاعب unlockedGames تلقائياً
      await runTransaction(ref(db, `userCredits/${request.uid}/unlockedGames`), (cur) => {
        const currentNum = Math.max(0, Math.floor(Number(cur) || 0));
        return currentNum + gamesCount;
      });

      // 3) إرسال إشعار فوري للاعب
      const notifId = makeId("ntf");
      await set(ref(db, `userNotifications/${request.uid}/${notifId}`), {
        id: notifId,
        type: "payment_approved",
        message: `تم تأكيد تحويلك عبر كليك وتفعيل (${gamesCount}) لعبة بدون إعلانات في حسابك!`,
        read: false,
        createdAt: Date.now()
      });

      return { ok: true };
    }

    async rejectPaymentRequest(request) {
      this._assertAdmin();
      if (!request || !request.id) throw new Error("بيانات الطلب غير مكتملة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `paymentRequests/${request.id}`), {
        status: "rejected",
        reviewedAt: Date.now()
      });
      return { ok: true };
    }

    async markSuggestionAddedAndNotify(suggestion) {
      this._assertAdmin();
      if (!suggestion || !suggestion.id) throw new Error("بيانات الاقتراح غير مكتملة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, update, set } = sdk.dbMod;

      await update(ref(db, `categorySuggestions/${suggestion.id}`), {
        status: "added",
        reviewedAt: Date.now()
      });

      if (suggestion.uid) {
        const notifId = makeId("ntf");
        const catName = String(suggestion.categoryName || "").trim();
        await set(ref(db, `userNotifications/${suggestion.uid}/${notifId}`), {
          id: notifId,
          type: "category_added",
          message: `تمت إضافة الفئة التي اقترحتها (${catName}) بنجاح! يمكنك لعبها الآن.`,
          read: false,
          createdAt: Date.now()
        });
      }

      return { ok: true };
    }

    async markBugReportResolved(bug) {
      this._assertAdmin();
      if (!bug || !bug.id) throw new Error("بيانات البلاغ غير مكتملة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `bugReports/${bug.id}`), {
        status: "resolved",
        resolvedAt: Date.now()
      });
      return { ok: true };
    }
  }

  window.AlMaidanPlatform = new AlMaidanPlatformService();
  window.AlMaidanPlatformUtils = {
    DEFAULT_SITE_INFO,
    DEFAULT_MONETIZATION,
    MAX_SCREENSHOT_BYTES,
    formatJod
  };
})();
