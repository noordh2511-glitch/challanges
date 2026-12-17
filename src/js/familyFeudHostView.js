/**
 * شاشة التحكم السرية للمقدم عبر الهاتف (?mode=feud-host&room=XXXX&token=YYYY)
 * - محمية بـ Host Token (من QR) أو Host PIN (4 أرقام)
 * - تعرض السؤال وكافة الإجابات ونقاطها مكشوفة للمقدم فقط
 * - ترسل أوامر لحظية عبر Firebase (/feudRooms/{roomCode}/hostCommands/{token}) للشاشة الرئيسية:
 *   كشف الإجابات، خطأ (X)، تفعيل السرقة (Steal)، Play/Pass، إعادة الجرس، الجولة السريعة Fast Money، المؤثرات الصوتية
 */
(function () {
  "use strict";

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeArabicLocal(text) {
    return String(text || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, " ")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function matchHostAnswer(allAnswers, rawInput) {
    if (!Array.isArray(allAnswers) || allAnswers.length === 0) return -1;
    const bank = window.SeenJeemFamilyFeudBank;
    if (bank && typeof bank.matchAnswer === "function") {
      return bank.matchAnswer(allAnswers, rawInput);
    }
    const qNorm = normalizeArabicLocal(rawInput);
    if (!qNorm) return -1;
    for (let i = 0; i < allAnswers.length; i++) {
      const a = allAnswers[i];
      const pool = [a.text, ...(Array.isArray(a.aliases) ? a.aliases : [])];
      for (let j = 0; j < pool.length; j++) {
        const cn = normalizeArabicLocal(pool[j]);
        if (cn && (cn === qNorm || (qNorm.length >= 3 && (cn.includes(qNorm) || qNorm.includes(cn))))) {
          return i;
        }
      }
    }
    return -1;
  }

  class FamilyFeudHostView {
    constructor() {
      this.root = null;
      this.roomCode = "";
      this.token = "";
      this.pin = "";
      this.joined = false;
      this.connecting = false;
      this.connected = false;
      this.errorMessage = "";
      this.publicState = null;
      this.hostPrivate = null;
      this.playersMap = {};
      this.buzzerWinner = null;
      this._matcherQuery = "";
      this._matcherFeedback = null;
      this._lastMatchedIdx = -1;
      this._lastRoundKey = "";
      this._lastStructuralKey = "";
    }

    _computeStructuralKey() {
      const pub = this.publicState || {};
      const priv = this.hostPrivate || {};
      const bw = this.buzzerWinner || pub.buzzWinner || null;
      const fo = pub.faceOff || {};
      const pubAns = Array.isArray(pub.answers) ? pub.answers : [];
      const privAns = Array.isArray(priv.allAnswers) ? priv.allAnswers : [];
      const fm = priv.fastMoneyPrivate || pub.fastMoney || null;

      const pubRevCount = pubAns.reduce((c, a) => c + (a && a.revealed ? 1 : 0), 0);
      const privRevSig = privAns.map((a) => (a && a.revealed ? "1" : "0")).join("");

      let fmSig = "";
      if (fm) {
        const p1Sig = (Array.isArray(fm.p1Answers) ? fm.p1Answers : [])
          .map((a) => `${(a && a.text) || ""}:${a && a.points != null ? a.points : ""}`)
          .join(",");
        const p2Sig = (Array.isArray(fm.p2Answers) ? fm.p2Answers : [])
          .map((a) => `${(a && a.text) || ""}:${a && a.points != null ? a.points : ""}`)
          .join(",");
        fmSig = [
          fm.subPhase || "",
          fm.activeQIdx ?? "",
          fm.timerRunning ? "1" : "0",
          fm.revealStep ?? "",
          p1Sig,
          p2Sig
        ].join("|");
      }

      return JSON.stringify([
        this.joined ? 1 : 0,
        this.connecting ? 1 : 0,
        this.connected ? 1 : 0,
        this.errorMessage || "",
        Object.keys(this.playersMap || {}).length,
        pub.phase || "",
        pub.roundKey || "",
        pub.roundNumber || 0,
        pub.multiplier || 1,
        pub.roundPot || 0,
        pub.strikes || 0,
        pub.activeTeamIdx ?? "",
        pub.stealTeamIdx ?? "",
        pub.awardedToTeam ?? "",
        Array.isArray(pub.scores) ? pub.scores.join(",") : "",
        Array.isArray(pub.teamNames) ? pub.teamNames.join("|") : "",
        bw ? `${bw.uid || ""}:${bw.ts || 0}` : "",
        `${fo.firstTeamIdx ?? ""},${fo.firstPoints ?? ""},${fo.secondTeamIdx ?? ""},${fo.secondPoints ?? ""},${fo.winnerTeamIdx ?? ""},${fo.awaitingCounter ? 1 : 0}`,
        pubRevCount,
        priv.phase || "",
        priv.roundKey || "",
        priv.questionId || "",
        privRevSig,
        fmSig
      ]);
    }

    _updateTimerDomOnly() {
      const fm = (this.hostPrivate && this.hostPrivate.fastMoneyPrivate) || (this.publicState && this.publicState.fastMoney);
      if (!fm) return;
      const timerEl = document.getElementById("fh-fm-timer-val");
      if (timerEl) {
        const t = Number(fm.timeLeft) || 0;
        timerEl.textContent = String(t);
        timerEl.classList.toggle("is-urgent", t > 0 && t <= 5);
      }
    }

    _handleStateUpdate() {
      const nextKey = this._computeStructuralKey();
      if (this.joined && nextKey === this._lastStructuralKey) {
        this._updateTimerDomOnly();
        return;
      }
      this._render();
    }

    init() {
      this.root = document.getElementById("feud-host-root");
      if (!this.root) return;

      document.body.classList.add("is-player-view");
      document.documentElement.classList.remove("auth-gate-locked", "game-lock");
      document.body.classList.remove("game-lock", "is-stage16x9-active");
      const authGate = document.getElementById("auth-gate-screen");
      if (authGate) {
        authGate.hidden = true;
        authGate.setAttribute("data-state", "bypassed");
      }
      const setupScreen = document.getElementById("setup-screen");
      const gameScreen = document.getElementById("game-screen");
      if (setupScreen) setupScreen.classList.remove("active");
      if (gameScreen) gameScreen.classList.remove("active");
      this.root.hidden = false;
      this.root.setAttribute("aria-hidden", "false");

      const searchStr = String(window.location.search || window.__TAALEELAH_INITIAL_SEARCH__ || "");
      const params = new URLSearchParams(searchStr);
      this.roomCode = (params.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
      this.token = (params.get("token") || "").trim();
      this.pin = (params.get("pin") || "").trim().replace(/[^0-9]/g, "").slice(0, 4);

      window.addEventListener("pagehide", () => {
        if (window.SeenJeemFamilyFeudSync) window.SeenJeemFamilyFeudSync.disconnect();
      });

      this._render();

      if (this.roomCode.length === 4 && (this.token || this.pin.length === 4)) {
        this._connect(this.roomCode, this.token, this.pin);
      }
    }

    async _connect(roomCode, token, pin) {
      const sync = window.SeenJeemFamilyFeudSync;
      if (!sync) return;
      this.connecting = true;
      this.errorMessage = "";
      this._render();

      try {
        const res = await sync.joinAsRemoteHost(roomCode, {
          token,
          pin,
          onPublicState: (st) => {
            this.publicState = st;
            this._handleStateUpdate();
          },
          onHostPrivate: (priv) => {
            this.hostPrivate = priv;
            this._handleStateUpdate();
          },
          onPlayers: (map) => {
            this.playersMap = map || {};
            this._handleStateUpdate();
          },
          onBuzzerWinner: (w) => {
            this.buzzerWinner = w;
            this._handleStateUpdate();
          },
          onConnectionState: (isConn) => {
            this.connected = isConn;
            this._handleStateUpdate();
          }
        });
        this.roomCode = res.roomCode;
        this.token = res.token;
        this.joined = true;
        this.connecting = false;
        this._render();
      } catch (err) {
        this.connecting = false;
        this.errorMessage = (err && err.message) || "تعذّر الاتصال بشاشة المقدم، تحقق من الرمز و PIN.";
        this._render();
      }
    }

    async _cmd(type, payload = {}) {
      const sync = window.SeenJeemFamilyFeudSync;
      if (!sync || !this.joined) return;
      if (navigator && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(25);
        } catch (_e) {}
      }
      await sync.sendHostCommand(type, payload);
    }

    _renderHostSmartMatcherHtml(allAnswers, phase, isAwarded) {
      if (isAwarded || (phase !== "faceoff" && phase !== "board" && phase !== "steal")) return "";
      if (!Array.isArray(allAnswers) || allAnswers.length === 0) return "";
      const fb = this._matcherFeedback;
      return `
        <div class="ff-smart-matcher-wrap" style="margin:10px 0;" role="region" aria-label="المطابقة الذكية للإجابات">
          <div class="ff-smart-matcher-bar">
            <input
              type="text"
              id="fh-smart-match-input"
              class="text-input ff-smart-matcher-input"
              placeholder="🔍 اكتب إجابة اللاعب للمطابقة الفورية (يدعم المرادفات)..."
              value="${escapeHtml(this._matcherQuery || "")}"
              autocomplete="off"
              maxlength="60"
            />
            <button type="button" id="fh-smart-match-btn" class="btn btn-primary btn-sm">طابق</button>
          </div>
          ${
            fb && fb.text
              ? `<div class="ff-smart-matcher-feedback is-${escapeHtml(fb.kind || "info")}" aria-live="polite">${escapeHtml(fb.text)}</div>`
              : ""
          }
        </div>
      `;
    }

    async _runHostSmartMatch(allAnswers, mult) {
      const typed = String(this._matcherQuery || "").trim();
      if (!typed) {
        this._matcherFeedback = { kind: "info", text: "⌨️ اكتب إجابة اللاعب للبحث والمطابقة." };
        this._render();
        return;
      }
      const pos = matchHostAnswer(allAnswers, typed);
      if (pos >= 0 && allAnswers[pos]) {
        const matched = allAnswers[pos];
        const targetIdx = matched.idx !== undefined ? Number(matched.idx) : pos;
        this._lastMatchedIdx = targetIdx;
        if (matched.revealed) {
          this._matcherFeedback = {
            kind: "info",
            text: `ℹ️ الإجابة #${matched.rank || pos + 1} «${matched.text}» مكشوفة مسبقاً!`
          };
          this._matcherQuery = "";
          this._render();
          return;
        }
        this._matcherFeedback = {
          kind: "match",
          text: `✅ تطابقت وتم الكشف: #${matched.rank || pos + 1} «${matched.text}» (+${(Number(matched.points) || 0) * mult})`
        };
        this._matcherQuery = "";
        this._render();
        await this._cmd("REVEAL_ANSWER", { idx: targetIdx });
      } else {
        this._lastMatchedIdx = -1;
        this._matcherFeedback = {
          kind: "miss",
          text: `❌ لا يوجد تطابق لـ «${typed}» — يمكنك احتساب خطأ (X).`
        };
        this._render();
      }
    }

    _render() {
      if (!this.root) return;
      this._lastStructuralKey = this._computeStructuralKey();
      const curRk = String((this.hostPrivate && this.hostPrivate.roundKey) || (this.publicState && this.publicState.roundKey) || "");
      if (curRk && curRk !== this._lastRoundKey) {
        this._lastRoundKey = curRk;
        this._matcherQuery = "";
        this._matcherFeedback = null;
        this._lastMatchedIdx = -1;
      }

      if (!this.joined) {
        this.root.innerHTML = `
          <div class="pl-shell pl-join-shell">
            <header class="pl-join-hero">
              <div class="brand-badge"><span class="brand-dot"></span> تحكم المقدم السري</div>
              <h1 class="pl-brand-title"><span class="brand-highlight">مقدم</span> تحدي الجمهور</h1>
            </header>
            <section class="pl-card">
              <label for="fh-room-input" class="pl-label">🔑 رمز الغرفة (4 أحرف):</label>
              <input type="text" id="fh-room-input" class="pl-room-input" maxlength="4" value="${escapeHtml(this.roomCode)}" placeholder="KMRV" autocomplete="off" autocapitalize="characters" />

              <label for="fh-pin-input" class="pl-label">🛡️ رمز حماية المقدم (Host PIN):</label>
              <input type="text" id="fh-pin-input" class="pl-room-input" maxlength="4" value="${escapeHtml(this.pin)}" placeholder="4 أرقام" inputmode="numeric" autocomplete="off" />

              ${this.errorMessage ? `<p class="pl-error-note">⚠️ ${escapeHtml(this.errorMessage)}</p>` : ""}

              <button type="button" id="fh-btn-connect" class="btn btn-primary pl-touch-btn pl-full-btn" ${this.connecting ? "disabled" : ""}>
                ${this.connecting ? "⏳ جاري التحقق والاتصال..." : "🎛️ دخول لوحة المقدم الآن"}
              </button>
            </section>
          </div>
        `;
        const btn = document.getElementById("fh-btn-connect");
        if (btn) {
          btn.addEventListener("click", () => {
            const code = (document.getElementById("fh-room-input")?.value || "").trim().toUpperCase();
            const pin = (document.getElementById("fh-pin-input")?.value || "").trim();
            this._connect(code, "", pin);
          });
        }
        return;
      }

      const pub = this.publicState || {};
      const priv = this.hostPrivate || {};
      const phase = pub.phase || "setup";
      const teamNames = Array.isArray(pub.teamNames) && pub.teamNames.length >= 2 ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(pub.scores) ? pub.scores : [0, 0];
      const allAnswers = Array.isArray(priv.allAnswers) ? priv.allAnswers : [];
      const mult = Number(pub.multiplier) || 1;
      const rosterCount = Object.keys(this.playersMap || {}).length;

      let bodyHtml = "";

      if (phase === "setup") {
        bodyHtml = `
          <section class="pl-card bp-center-card">
            <div class="bp-big-icon">🎛️</div>
            <h2 class="pl-section-title">أنت متصل كمقدم للغرفة ${escapeHtml(this.roomCode)}</h2>
            <p class="pl-sub-note">عدد اللاعبين المتصلين بالجرس: <strong>${rosterCount}</strong></p>
            <button type="button" class="btn btn-primary pl-touch-btn pl-full-btn" data-fh-cmd="START_MATCH">
              🚀 ابدأ المباراة على الشاشة الرئيسية
            </button>
          </section>
        `;
      } else if (phase === "faceoff" || phase === "play_or_pass") {
        const bw = this.buzzerWinner || pub.buzzWinner;
        const fo = pub.faceOff || {};
        const activeFaceTeam = fo.awaitingCounter
          ? fo.secondTeamIdx !== null
            ? fo.secondTeamIdx
            : 1
          : bw
            ? Number(bw.teamIdx ?? bw.team ?? 0)
            : 0;

        bodyHtml = `
          <section class="pl-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div class="ff-phase-tag">⚡ ${phase === "play_or_pass" ? "قرار اللعب أو التمرير" : "المواجهة (Face-Off)"} • جولة ${pub.roundNumber || 1} (×${mult})</div>
              <button type="button" class="qrep-trigger-btn is-compact" data-fh-report-q="round" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
            </div>
            <h3 class="fp-question-title is-sm">${escapeHtml(priv.question || pub.question || "")}</h3>

            ${
              phase === "play_or_pass"
                ? `
                  <div class="fh-btn-grid">
                    <button type="button" class="btn btn-primary pl-touch-btn" data-fh-playpass="play">🎯 العب الجولة (Play)</button>
                    <button type="button" class="btn btn-amber pl-touch-btn" data-fh-playpass="pass">🔄 مرّر للخصم (Pass)</button>
                  </div>
                `
                : `
                  <div class="fh-buzz-banner">
                    ${
                      bw && bw.name
                        ? `🔔 أسرع جرس: <strong>${escapeHtml(bw.name)}</strong> (${escapeHtml(teamNames[Number(bw.teamIdx ?? bw.team ?? 0)])})${bw.reactionMs != null ? ` • ${bw.reactionMs}ms` : ""}`
                        : "🔔 الجرس مفتوح للاعبين الآن..."
                    }
                  </div>
                  <div class="fh-btn-grid" style="margin-bottom:10px;">
                    <button type="button" class="btn btn-danger btn-sm" data-fh-fo-miss="${activeFaceTeam}">❌ إجابة غير موجودة</button>
                    <button type="button" class="btn btn-amber btn-sm" data-fh-cmd="REOPEN_BUZZ">🔄 إعادة فتح الجرس</button>
                  </div>
                  <div class="fh-btn-grid" style="margin-bottom:10px;">
                    <button type="button" class="btn btn-secondary btn-xs" data-fh-begin-team="0">🔵 بدء مباشر: ${escapeHtml(teamNames[0])}</button>
                    <button type="button" class="btn btn-secondary btn-xs" data-fh-begin-team="1">🟠 بدء مباشر: ${escapeHtml(teamNames[1])}</button>
                  </div>
                `
            }

            ${this._renderHostSmartMatcherHtml(allAnswers, phase, false)}

            <div class="fh-answers-secret-list">
              ${allAnswers
                .map(
                  (a) => `
                <button type="button" class="fh-secret-ans-btn${a.revealed ? " is-revealed" : ""}${this._lastMatchedIdx === a.idx ? " is-match-flash" : ""}" data-fh-reveal="${a.idx}" ${a.revealed ? "disabled" : ""}>
                  <span class="fh-rank">${a.rank}</span>
                  <span class="fh-text">${escapeHtml(a.text)}</span>
                  <span class="fh-pts">${a.points * mult}</span>
                </button>
              `
                )
                .join("")}
            </div>
          </section>
        `;
      } else if (phase === "board" || phase === "steal" || phase === "round_end") {
        const isAwarded = pub.awardedToTeam !== null && pub.awardedToTeam !== undefined;
        const isSteal = phase === "steal";
        const isRoundEnd = phase === "round_end";
        const unrevealedCount = allAnswers.filter((a) => !a.revealed).length;

        let contextualControlsHtml = "";
        if (isRoundEnd) {
          contextualControlsHtml = `
            <div class="fh-btn-grid" style="margin-top:12px;">
              ${
                unrevealedCount > 0
                  ? `<button type="button" class="btn btn-secondary pl-touch-btn" data-fh-cmd="REVEAL_ALL">👁️ كشف الإجابات المتبقية (${unrevealedCount})</button>`
                  : ""
              }
              <button type="button" class="btn btn-primary pl-touch-btn${unrevealedCount === 0 ? " pl-full-btn" : ""}" data-fh-cmd="NEXT_ROUND">➡️ الجولة التالية</button>
            </div>
          `;
        } else if (isSteal) {
          contextualControlsHtml = `
            <div style="margin-top:12px;">
              <button type="button" class="btn btn-danger pl-touch-btn pl-full-btn" data-fh-cmd="TRIGGER_STRIKE" ${isAwarded ? "disabled" : ""}>
                ❌ فشلت السرقة (منح النقاط للفريق الأصلي)
              </button>
            </div>
            <details class="ff-more-controls" style="margin-top:10px;">
              <summary>⚙️ خيارات إضافية للمقدم</summary>
              <div class="fh-btn-grid" style="margin-top:8px;">
                <button type="button" class="btn btn-primary btn-sm" data-fh-award="0" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(teamNames[0])}</button>
                <button type="button" class="btn btn-amber btn-sm" data-fh-award="1" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(teamNames[1])}</button>
                <button type="button" class="btn btn-secondary btn-sm" data-fh-cmd="REVEAL_ALL">👁️ كشف الباقي</button>
                <button type="button" class="btn btn-gold-outline btn-sm" data-fh-cmd="NEXT_ROUND">➡️ تخطي للجولة التالية</button>
              </div>
            </details>
          `;
        } else {
          contextualControlsHtml = `
            <div style="margin-top:12px;">
              <button type="button" class="btn btn-danger pl-touch-btn pl-full-btn" data-fh-cmd="TRIGGER_STRIKE" ${isAwarded ? "disabled" : ""}>
                ❌ خطأ (X) (${pub.strikes || 0}/3)
              </button>
            </div>
            <details class="ff-more-controls" style="margin-top:10px;">
              <summary>⚙️ خيارات إضافية للمقدم</summary>
              <div class="fh-btn-grid" style="margin-top:8px;">
                <button type="button" class="btn btn-amber btn-sm" data-fh-cmd="ACTIVATE_STEAL">⚡ تفعيل السرقة يدوياً</button>
                <button type="button" class="btn btn-secondary btn-sm" data-fh-cmd="REVEAL_ALL">👁️ كشف الباقي</button>
                <button type="button" class="btn btn-primary btn-sm" data-fh-award="0" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(teamNames[0])}</button>
                <button type="button" class="btn btn-amber btn-sm" data-fh-award="1" ${isAwarded ? "disabled" : ""}>🏆 منح لـ ${escapeHtml(teamNames[1])}</button>
              </div>
              <button type="button" class="btn btn-gold-outline btn-sm pl-full-btn" style="margin-top:8px;" data-fh-cmd="NEXT_ROUND">➡️ تخطي للجولة التالية</button>
            </details>
          `;
        }

        bodyHtml = `
          <section class="pl-card">
            <div class="fp-mini-scores">
              <div class="fp-mini-team is-team-0${pub.activeTeamIdx === 0 ? " is-active" : ""}"><span>🔵 ${escapeHtml(teamNames[0])}</span><strong>${scores[0]}</strong></div>
              <div class="fp-mini-pot"><span>النقاط (×${mult})</span><strong>${pub.roundPot || 0}</strong></div>
              <div class="fp-mini-team is-team-1${pub.activeTeamIdx === 1 ? " is-active" : ""}"><span>🟠 ${escapeHtml(teamNames[1])}</span><strong>${scores[1]}</strong></div>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px;">
              <h3 class="fp-question-title is-sm" style="margin:0;">${escapeHtml(priv.question || pub.question || "")}</h3>
              <button type="button" class="qrep-trigger-btn is-compact" data-fh-report-q="round" title="تبليغ عن خطأ بالسؤال">🚩 تبليغ عن خطأ</button>
            </div>
            ${isSteal ? `<div class="ff-steal-banner">⚡ حالة السرقة: ${escapeHtml(teamNames[pub.stealTeamIdx] || "")}</div>` : ""}

            ${this._renderHostSmartMatcherHtml(allAnswers, phase, isAwarded)}

            <div class="fh-answers-secret-list">
              ${allAnswers
                .map(
                  (a) => `
                <button type="button" class="fh-secret-ans-btn${a.revealed ? " is-revealed" : ""}${this._lastMatchedIdx === a.idx ? " is-match-flash" : ""}" data-fh-reveal="${a.idx}" ${a.revealed ? "disabled" : ""}>
                  <span class="fh-rank">${a.rank}</span>
                  <span class="fh-text">${escapeHtml(a.text)}</span>
                  <span class="fh-pts">${a.points * mult}</span>
                </button>
              `
                )
                .join("")}
            </div>

            ${contextualControlsHtml}
          </section>
        `;
      } else if (phase === "fast_money" && priv.fastMoneyPrivate) {
        const fm = priv.fastMoneyPrivate;
        const activeQ = fm.questions[fm.activeQIdx] || fm.questions[0];
        const pIdx = fm.subPhase === "p2" ? 1 : 0;
        const fmSecs = Number(fm.durationSeconds) || (fm.subPhase === "p2" ? 25 : 20);
        const curAns = (pIdx === 0 ? fm.p1Answers : fm.p2Answers)[fm.activeQIdx] || { text: "", points: 0 };

        bodyHtml = `
          <section class="pl-card">
            <div class="ff-phase-tag">⚡ الجولة السريعة — ${fm.subPhase === "p1" ? "اللاعب الأول" : fm.subPhase === "p2" ? "اللاعب الثاني" : "الكشف النهائي"} • ⏱️ <span id="fh-fm-timer-val" class="fh-fm-timer-val${fm.timeLeft > 0 && fm.timeLeft <= 5 ? " is-urgent" : ""}">${fm.timeLeft}</span>ث</div>
            ${
              fm.subPhase !== "reveal"
                ? `
                  <div class="fh-q-tabs">
                    ${fm.questions.map((_q, i) => `<button type="button" class="tactical-opt-btn${fm.activeQIdx === i ? " active" : ""}" data-fh-fm-q="${i}">س${i + 1}</button>`).join("")}
                  </div>
                  <h3 class="fp-question-title is-sm">${escapeHtml(activeQ.question)}</h3>
                  ${
                    fm.subPhase === "p2" && fm.p1Answers[fm.activeQIdx]?.text
                      ? `<div class="fh-p1-secret-hint">👁️ إجابة اللاعب الأول (سري لك): <strong>${escapeHtml(fm.p1Answers[fm.activeQIdx].text)}</strong> (${fm.p1Answers[fm.activeQIdx].points})</div>`
                      : ""
                  }
                  <div class="ff-fm-quick-chips" style="margin:10px 0;">
                    ${activeQ.answers
                      .map(
                        (a) =>
                          `<button type="button" class="quick-filter-chip" data-fh-fm-pick-text="${escapeHtml(a.text)}" data-fh-fm-pick-pts="${a.points}">${escapeHtml(a.text)} (${a.points})</button>`
                      )
                      .join("")}
                  </div>
                  <div class="fh-fm-inputs">
                    <input type="text" id="fh-fm-text" class="text-input" placeholder="إجابة مخصصة..." value="${escapeHtml(curAns.text)}" />
                    <input type="number" id="fh-fm-pts" class="text-input" style="max-width:84px;" min="0" max="100" value="${curAns.points}" />
                    <button type="button" id="fh-fm-save" class="btn btn-primary btn-sm">✓ حفظ</button>
                  </div>
                  <div class="fh-btn-grid" style="margin-top:10px;">
                    <button type="button" class="btn ${fm.timerRunning ? "btn-amber" : "btn-primary"} btn-sm" data-fh-cmd="${fm.timerRunning ? "FM_PAUSE_TIMER" : "FM_START_TIMER"}">
                      ${fm.timerRunning ? `⏸️ إيقاف ${fmSecs}ث` : `▶️ بدء ${fmSecs}ث`}
                    </button>
                    <button type="button" class="btn btn-secondary btn-sm" data-fh-cmd="FM_RESET_TIMER">🔄 إعادة ${fmSecs}ث</button>
                  </div>
                  <div style="margin-top:8px;">
                    <button type="button" class="btn btn-secondary btn-sm pl-full-btn" data-fh-cmd="FM_PASS_QUESTION">⏭️ تخطي (Pass)</button>
                  </div>
                  <div class="fh-btn-grid" style="margin-top:8px;">
                    ${
                      fm.subPhase === "p2"
                        ? `<button type="button" class="btn btn-danger pl-touch-btn" data-fh-cmd="FM_DUPLICATE">🔁 مكررة (Duplicate)</button>
                           <button type="button" class="btn btn-gold-outline btn-sm" data-fh-cmd="FM_START_REVEAL">🎉 بدء الكشف</button>`
                        : `<button type="button" class="btn btn-gold-outline pl-touch-btn pl-full-btn" data-fh-cmd="FM_SWITCH_P2">🙈 الانتقال للاعب الثاني</button>`
                    }
                  </div>
                `
                : `
                  <div class="fh-btn-grid">
                    <button type="button" class="btn btn-primary pl-touch-btn" data-fh-cmd="FM_REVEAL_NEXT" ${fm.revealStep >= 10 ? "disabled" : ""}>✨ كشف التالي (${fm.revealStep}/10)</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-fh-cmd="FM_REVEAL_ALL">👁️ كشف الكل</button>
                  </div>
                  <button type="button" class="btn btn-gold-outline pl-full-btn" style="margin-top:10px;" data-fh-cmd="FINISH_GAME">🏆 إنهاء وعرض النتيجة</button>
                `
            }
          </section>
        `;
      } else {
        bodyHtml = `
          <section class="pl-card bp-center-card">
            <div class="bp-big-icon">🏆</div>
            <h2 class="pl-section-title">انتهت المباراة!</h2>
            <div class="fh-btn-grid">
              <button type="button" class="btn btn-amber btn-sm" data-fh-cmd="START_FAST_MONEY">⚡ الجولة السريعة</button>
              <button type="button" class="btn btn-primary btn-sm" data-fh-cmd="START_MATCH">🔄 مباراة جديدة</button>
            </div>
          </section>
        `;
      }

      this.root.innerHTML = `
        <div class="pl-shell">
          <header class="pl-topbar">
            <div class="pl-topbar-team">
              <span class="brand-dot"></span>
              <span>🎛️ مقدم • ${escapeHtml(this.roomCode)}</span>
            </div>
            <span class="pl-conn-pill ${this.connected ? "is-on" : "is-off"}">${this.connected ? "🟢 متصل" : "🟡 يعيد الاتصال"}</span>
          </header>

          ${bodyHtml}

          <section class="pl-card fh-sfx-bar" aria-label="المؤثرات الصوتية">
            <span class="fh-sfx-label">🔊 مؤثرات:</span>
            <button type="button" class="btn btn-ghost btn-xxs" data-fh-sfx="buzzer">🔔 جرس</button>
            <button type="button" class="btn btn-ghost btn-xxs" data-fh-sfx="ding">✨ صحيح</button>
            <button type="button" class="btn btn-ghost btn-xxs" data-fh-sfx="strike">❌ خطأ X</button>
            <button type="button" class="btn btn-ghost btn-xxs" data-fh-sfx="duplicate">🔁 مكررة</button>
            <button type="button" class="btn btn-ghost btn-xxs" data-fh-sfx="applause">👏 تصفيق</button>
          </section>
        </div>
      `;

      this._bindControllerEvents();
    }

    _bindControllerEvents() {
      const matchInput = document.getElementById("fh-smart-match-input");
      const matchBtn = document.getElementById("fh-smart-match-btn");
      const priv = this.hostPrivate || {};
      const pub = this.publicState || {};
      const allAnswers = Array.isArray(priv.allAnswers) ? priv.allAnswers : [];
      const mult = Number(pub.multiplier) || 1;
      if (matchInput) {
        matchInput.addEventListener("input", () => {
          this._matcherQuery = matchInput.value;
        });
        matchInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            this._matcherQuery = matchInput.value;
            this._runHostSmartMatch(allAnswers, mult);
          }
        });
      }
      if (matchBtn) {
        matchBtn.addEventListener("click", () => {
          if (matchInput) this._matcherQuery = matchInput.value;
          this._runHostSmartMatch(allAnswers, mult);
        });
      }

      this.root.querySelectorAll("[data-fh-cmd]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd(btn.dataset.fhCmd));
      });
      this.root.querySelectorAll("[data-fh-reveal]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd("REVEAL_ANSWER", { idx: Number(btn.dataset.fhReveal) }));
      });
      this.root.querySelectorAll("[data-fh-playpass]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd("PLAY_OR_PASS", { action: btn.dataset.fhPlaypass }));
      });
      this.root.querySelectorAll("[data-fh-fo-miss]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd("FACEOFF_MISS", { teamIdx: Number(btn.dataset.fhFoMiss) }));
      });
      this.root.querySelectorAll("[data-fh-begin-team]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd("BEGIN_BOARD_TEAM", { teamIdx: Number(btn.dataset.fhBeginTeam) }));
      });
      this.root.querySelectorAll("[data-fh-award]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd("AWARD_POT", { teamIdx: Number(btn.dataset.fhAward) }));
      });
      this.root.querySelectorAll("[data-fh-sfx]").forEach((btn) => {
        btn.addEventListener("click", () => this._cmd("PLAY_SFX", { sfx: btn.dataset.fhSfx }));
      });
      this.root.querySelectorAll("[data-fh-report-q]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          if (!window.TaaleelahQuestionReporter) return;
          const priv = this.hostPrivate || {};
          const pub = this.publicState || {};
          const qId = String(priv.questionId || pub.questionId || pub.roundKey || "").trim();
          if (!qId) return;
          window.TaaleelahQuestionReporter.open({
            gameId: "audience-challenge",
            gameName: "تحدي الجمهور (ريموت المقدم)",
            categoryId: String(priv.pack || pub.packId || "daily_life"),
            categoryName: String(priv.packName || pub.packName || "تحدي الجمهور"),
            questionId: qId,
            points: 100,
            questionText: String(priv.question || pub.question || ""),
            sourceMode: "tv",
            questionSnapshot: {
              id: qId,
              pack: String(priv.pack || pub.packId || "daily_life"),
              question: String(priv.question || pub.question || ""),
              answers: Array.isArray(priv.answers) ? priv.answers : []
            }
          });
        });
      });

      const fm = this.hostPrivate && this.hostPrivate.fastMoneyPrivate;
      if (fm) {
        const pIdx = fm.subPhase === "p2" ? 1 : 0;
        this.root.querySelectorAll("[data-fh-fm-q]").forEach((btn) => {
          btn.addEventListener("click", () => this._cmd("FM_SET_ACTIVE_Q", { qIdx: Number(btn.dataset.fhFmQ) }));
        });
        this.root.querySelectorAll("[data-fh-fm-pick-text]").forEach((btn) => {
          btn.addEventListener("click", () =>
            this._cmd("FM_SET_ANSWER", {
              playerIdx: pIdx,
              qIdx: fm.activeQIdx,
              text: btn.dataset.fhFmPickText || "",
              points: Number(btn.dataset.fhFmPickPts) || 0
            })
          );
        });
        const saveBtn = document.getElementById("fh-fm-save");
        const fmTextInp = document.getElementById("fh-fm-text");
        const submitFmAnswer = () => {
          const txt = document.getElementById("fh-fm-text")?.value || "";
          const pts = Number(document.getElementById("fh-fm-pts")?.value) || 0;
          this._cmd("FM_SET_ANSWER", { playerIdx: pIdx, qIdx: fm.activeQIdx, text: txt, points: pts });
        };
        if (saveBtn) {
          saveBtn.addEventListener("click", submitFmAnswer);
        }
        if (fmTextInp) {
          fmTextInp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submitFmAnswer();
            }
          });
        }
      }
    }
  }

  window.SeenJeemFamilyFeudHostView = new FamilyFeudHostView();
})();
