/**
 * العميل المشترك الخفيف لميزة «حكم الـ VAR الذكي» (سين جيم + تعليلة TV)
 * ----------------------------------------------------------------------
 * - يستدعي دالة السحابة judgeVarAnswer عبر POST مع توثيق Firebase Auth ID Token
 *   (مع fallback تلقائي للتسجيل المجهول تماماً مثل ttsPlayer.js).
 * - يمنع الطلبات المزدوجة المتزامنة ويدعم الإلغاء النظيف عبر AbortController عند تبديل/إغلاق السؤال.
 * - يعالج حالات 401 و429 وأخطاء الشبكة برسائل عربية واضحة.
 */
(function (global) {
  "use strict";

  const VAR_JUDGE_ENDPOINT = "https://europe-west1-seen-jeem-ad984.cloudfunctions.net/judgeVarAnswer";
  const FETCH_TIMEOUT_MS = 22000;
  const MIN_QUESTION_LENGTH = 2;
  const MAX_QUESTION_LENGTH = 400;
  const MIN_ANSWER_LENGTH = 1;
  const MAX_ANSWER_LENGTH = 250;
  const MAX_TEAM_NAME_LENGTH = 40;
  const MAX_CATEGORY_NAME_LENGTH = 80;
  const VALID_VERDICTS = new Set(["ACCEPTED", "REJECTED", "PARTIAL"]);

  function sanitizeField(rawText, maxLen) {
    const cleaned = String(rawText || "")
      .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\uFEFF]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return typeof maxLen === "number" && maxLen > 0 ? cleaned.slice(0, maxLen).trim() : cleaned;
  }

  function pickLoadedAuthUser() {
    if (!global) return null;
    const pick = (u) => (u && u.uid && typeof u.getIdToken === "function" ? u : null);
    const cloud = global.SeenJeemCloudSync;
    const platform = global.AlMaidanPlatform;
    const rtSync = global.SeenJeemRealtime;
    const users = [
      cloud && cloud._user,
      cloud && cloud._auth && cloud._auth.currentUser,
      platform && platform._auth && platform._auth.currentUser,
      rtSync && rtSync._auth && rtSync._auth.currentUser
    ]
      .map(pick)
      .filter(Boolean);
    return users.find((u) => !u.isAnonymous) || users[0] || null;
  }

  async function resolveAuthUser({ allowAnonymous = true } = {}) {
    let chosen = pickLoadedAuthUser();
    if (chosen) return chosen;

    const pick = (u) => (u && u.uid && typeof u.getIdToken === "function" ? u : null);

    const waitServiceAuth = async (svc, fnName, arg) => {
      if (!svc || typeof svc[fnName] !== "function") return null;
      try {
        const res = arg !== undefined ? await svc[fnName](arg) : await svc[fnName]();
        if (res && res.auth && typeof res.auth.authStateReady === "function") {
          try {
            await res.auth.authStateReady();
          } catch (_e0) {}
        }
        return (
          pick(res && res.auth && res.auth.currentUser) ||
          pick(svc._auth && svc._auth.currentUser) ||
          pick(svc._user)
        );
      } catch (_err) {
        return null;
      }
    };

    // 1) التحقق أولاً من أي جلسة مسجّلة حالياً دون إجبار تسجيل مجهول
    chosen =
      (await waitServiceAuth(global.SeenJeemCloudSync, "_ensureFirebase")) ||
      (await waitServiceAuth(global.AlMaidanPlatform, "ensureReady", { requireAuth: false }));

    // 2) إذا لم يوجد مستخدم مسجّل، محاولة التسجيل المجهول عبر AlMaidanPlatform عند توفره
    if (!chosen && allowAnonymous && global.AlMaidanPlatform) {
      chosen = await waitServiceAuth(global.AlMaidanPlatform, "ensureReady", { requireAuth: true });
    }

    return chosen || null;
  }

  async function getIdToken({ allowAnonymous = true, forceRefresh = false } = {}) {
    const user = await resolveAuthUser({ allowAnonymous });
    if (!user) return "";
    try {
      const token = await user.getIdToken(Boolean(forceRefresh));
      return typeof token === "string" ? token.trim() : "";
    } catch (_err) {
      return "";
    }
  }

  class TaaleelahVarJudgeClient {
    constructor() {
      this._inFlight = false;
      this._abortCtrl = null;
      this._timeoutId = null;
      this._timedOut = false;
      this._seq = 0;
    }

    isPending() {
      return Boolean(this._inFlight);
    }

    cancelPending() {
      this._seq += 1;
      if (this._timeoutId) {
        clearTimeout(this._timeoutId);
        this._timeoutId = null;
      }
      this._timedOut = false;
      if (this._abortCtrl) {
        try {
          this._abortCtrl.abort();
        } catch (_e) {}
        this._abortCtrl = null;
      }
      this._inFlight = false;
    }

    async _postJudgment(payload, idToken) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      this._abortCtrl = controller;
      this._timedOut = false;

      if (controller) {
        this._timeoutId = setTimeout(() => {
          this._timedOut = true;
          try {
            controller.abort();
          } catch (_e) {}
        }, FETCH_TIMEOUT_MS);
      }

      try {
        return await fetch(VAR_JUDGE_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify(payload),
          signal: controller ? controller.signal : undefined
        });
      } finally {
        if (this._timeoutId) {
          clearTimeout(this._timeoutId);
          this._timeoutId = null;
        }
        if (this._abortCtrl === controller) {
          this._abortCtrl = null;
        }
      }
    }

    async requestAiVarJudgment(params) {
      if (this._inFlight) {
        return {
          ok: false,
          code: "IN_FLIGHT",
          error: "جاري التحكيم بالـ VAR حالياً، انتظر لحظة..."
        };
      }

      const raw = params && typeof params === "object" ? params : {};
      const question = sanitizeField(raw.question, MAX_QUESTION_LENGTH);
      const officialAnswer = sanitizeField(raw.officialAnswer, MAX_ANSWER_LENGTH);
      const playerAnswer = sanitizeField(raw.playerAnswer, MAX_ANSWER_LENGTH);
      const teamName = sanitizeField(raw.teamName, MAX_TEAM_NAME_LENGTH);
      const categoryName = sanitizeField(raw.categoryName, MAX_CATEGORY_NAME_LENGTH);

      if (playerAnswer.length < MIN_ANSWER_LENGTH) {
        return {
          ok: false,
          code: "INVALID_PLAYER_ANSWER",
          status: 400,
          error: "اكتب إجابة اللاعب أولاً قبل الضغط على فحص بالـ VAR."
        };
      }

      if (question.length < MIN_QUESTION_LENGTH || officialAnswer.length < MIN_ANSWER_LENGTH) {
        return {
          ok: false,
          code: "INVALID_QUESTION_CONTEXT",
          status: 400,
          error: "بيانات السؤال أو الإجابة الرسمية غير مكتملة لتشغيل حكم الـ VAR."
        };
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return {
          ok: false,
          code: "OFFLINE",
          error: "حكم الـ VAR الذكي يحتاج اتصالاً بالإنترنت."
        };
      }

      if (typeof fetch !== "function") {
        return {
          ok: false,
          code: "UNSUPPORTED",
          error: "المتصفح الحالي لا يدعم الاتصال بخدمة حكم الـ VAR."
        };
      }

      this._inFlight = true;
      const mySeq = ++this._seq;

      try {
        let idToken = await getIdToken({ allowAnonymous: true, forceRefresh: false });
        if (mySeq !== this._seq) {
          return { ok: false, code: "ABORTED", aborted: true, error: "" };
        }

        if (!idToken) {
          return {
            ok: false,
            code: "AUTH_REQUIRED",
            status: 401,
            error: "يرجى تسجيل الدخول أو إعادة المحاولة بعد لحظة لتشغيل حكم الـ VAR الذكي."
          };
        }

        const payload = {
          question,
          officialAnswer,
          playerAnswer,
          teamName,
          categoryName
        };

        let response = await this._postJudgment(payload, idToken);
        if (mySeq !== this._seq) {
          return { ok: false, code: "ABORTED", aborted: true, error: "" };
        }

        // محاولة تحديث التوكن مرة واحدة عند 401
        if (response.status === 401) {
          const refreshed = await getIdToken({ allowAnonymous: false, forceRefresh: true });
          if (mySeq !== this._seq) {
            return { ok: false, code: "ABORTED", aborted: true, error: "" };
          }
          if (refreshed && refreshed !== idToken) {
            idToken = refreshed;
            response = await this._postJudgment(payload, idToken);
            if (mySeq !== this._seq) {
              return { ok: false, code: "ABORTED", aborted: true, error: "" };
            }
          }
        }

        let data = null;
        try {
          data = await response.json();
        } catch (_jsonErr) {
          data = null;
        }

        if (mySeq !== this._seq) {
          return { ok: false, code: "ABORTED", aborted: true, error: "" };
        }

        if (response.status === 401) {
          return {
            ok: false,
            code: "AUTH_REQUIRED",
            status: 401,
            error:
              (data && typeof data.error === "string" && data.error.trim()) ||
              "انتهت صلاحية جلسة الدخول. حدّث الصفحة أو سجّل الدخول مجدداً لتشغيل حكم الـ VAR."
          };
        }

        if (response.status === 429) {
          return {
            ok: false,
            code: (data && data.code) || "VAR_DAILY_LIMIT_EXCEEDED",
            status: 429,
            remaining: 0,
            usage: (data && data.usage) || { used: 30, limit: 30, remaining: 0 },
            error:
              (data && typeof data.error === "string" && data.error.trim()) ||
              "تم الوصول إلى الحد اليومي لتحكيم الـ VAR (30 تحكيماً يومياً). يرجى المحاولة غداً."
          };
        }

        if (!response.ok) {
          return {
            ok: false,
            code: (data && data.code) || `HTTP_${response.status}`,
            status: response.status,
            error:
              (data && typeof data.error === "string" && data.error.trim()) ||
              "تعذّر تشغيل حكم الـ VAR الذكي حالياً. يرجى المحاولة مرة أخرى."
          };
        }

        const verdict = String((data && data.verdict) || "").trim().toUpperCase();
        if (!data || !data.ok || !VALID_VERDICTS.has(verdict)) {
          return {
            ok: false,
            code: "INVALID_RESPONSE",
            status: response.status,
            error: "استجابة غير متوقعة من حكم الـ VAR. حاول مرة أخرى."
          };
        }

        const rawConf = Number(data.confidence);
        const confidence = Number.isFinite(rawConf)
          ? Math.max(0, Math.min(100, Math.round(rawConf)))
          : 75;

        const headline = sanitizeField(data.headline, 120) || "قرار حكم الـ VAR الذكي";
        const reason = sanitizeField(data.reason, 400);
        const hostLine = sanitizeField(data.hostLine, 240) || headline;
        const remaining =
          typeof data.remaining === "number" && Number.isFinite(data.remaining)
            ? Math.max(0, Math.round(data.remaining))
            : data.usage && typeof data.usage.remaining === "number" && Number.isFinite(data.usage.remaining)
              ? Math.max(0, Math.round(data.usage.remaining))
              : null;

        return {
          ok: true,
          verdict,
          confidence,
          headline,
          reason,
          hostLine,
          remaining,
          usage: data.usage || null
        };
      } catch (err) {
        if (this._timedOut) {
          return {
            ok: false,
            code: "TIMEOUT",
            error: "استغرق حكم الـ VAR وقتاً أطول من المعتاد. حاول مرة أخرى."
          };
        }
        if (mySeq !== this._seq || (err && err.name === "AbortError")) {
          return { ok: false, code: "ABORTED", aborted: true, error: "" };
        }
        return {
          ok: false,
          code: "NETWORK_ERROR",
          error: "تعذّر الاتصال بخدمة حكم الـ VAR. تحقق من اتصالك بالإنترنت وحاول مجدداً."
        };
      } finally {
        if (mySeq === this._seq) {
          this._inFlight = false;
        }
      }
    }
  }

  const client = new TaaleelahVarJudgeClient();
  const requestAiVarJudgment = (params) => client.requestAiVarJudgment(params);

  const api = {
    ENDPOINT: VAR_JUDGE_ENDPOINT,
    requestAiVarJudgment,
    cancelPending: () => client.cancelPending(),
    isPending: () => client.isPending()
  };

  global.TaaleelahVarJudge = api;
  global.requestAiVarJudgment = requestAiVarJudgment;
})(typeof window !== "undefined" ? window : globalThis);
