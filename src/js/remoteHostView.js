/**
 * واجهة «ريموت المقدّم» على الهاتف (Mobile-First Remote Host UI — ?mode=remote)
 * - مصممة للاستخدام السريع بيد واحدة (RTL، أزرار >= 48px، بدون تمرير أفقي)
 * - تعرض الإجابة والتلميح والشرح ومواقع المربعات الذهبية والرهانات السرية من hostPrivate/{hostToken} فقط
 * - ترسل جميع الأوامر إلى الجهاز الرئيسي (Master) عبر طابور hostCommands/{hostToken}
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

  function formatTime(secs) {
    const s = Math.max(0, Math.floor(Number(secs) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  class RemoteHostController {
    constructor() {
      this.root = null;
      this.roomCode = "";
      this.hostToken = "";
      this.connected = false;
      this.activeTab = "control"; // "control" | "tools"
      this.publicState = null;
      this.hostPrivate = null;
      this.playersMap = {};
      this.errorMessage = "";
      this.wagerDraft = "";
      this._localTimerInterval = null;
    }

    init() {
      this.root = document.getElementById("remote-host-root");
      if (!this.root) return;

      document.title = "الميدان | ريموت المقدّم";
      document.body.classList.add("remote-host-mode");
      this._hideHostShell();

      this.root.hidden = false;
      this.root.setAttribute("aria-hidden", "false");

      const utils = window.SeenJeemRealtimeUtils;
      const params = utils ? utils.getUrlParams() : { room: "", token: "" };
      this.roomCode = params.room || "";
      this.hostToken = params.token || "";

      this._renderShell();
      this._bindShellEvents();
      this._attemptConnect();
    }

    _hideHostShell() {
      document.querySelectorAll("body > .screen, body > .modal-overlay, #tv-display-root, #player-view-root").forEach((el) => {
        el.hidden = true;
        el.classList.remove("active", "open");
      });
    }

    async _attemptConnect() {
      const rt = window.SeenJeemRealtimeSync;
      if (!this.roomCode || !this.hostToken) {
        this.errorMessage = "الرابط ينقصه رمز الغرفة أو رمز الدخول السري. امسح رمز QR من نافذة «📡 اللعب عبر الهواتف» على الشاشة الرئيسية.";
        this._renderBody();
        return;
      }
      if (!rt || !rt.isConfigured()) {
        this.errorMessage = "خدمة الربط بالهواتف غير متوفرة حالياً — تأكد من الاتصال بالإنترنت ثم أعد المحاولة.";
        this._renderBody();
        return;
      }

      this.errorMessage = "";
      this._updateConnPill("connecting");
      try {
        await rt.connectAsRemoteHost({
          roomCode: this.roomCode,
          hostToken: this.hostToken,
          onPublicState: (pub) => {
            this.publicState = pub;
            this._renderTopScores();
            this._renderBody();
            this._syncLocalTimerLoop();
          },
          onHostPrivate: (priv) => {
            this.hostPrivate = priv;
            this._renderBody();
          },
          onPlayers: (playersMap) => {
            this.playersMap = playersMap && typeof playersMap === "object" ? playersMap : {};
            if (this.activeTab === "tools") {
              this._renderBody();
            }
          },
          onConnectionState: (isConn) => {
            this.connected = isConn;
            this._updateConnPill(isConn ? "online" : "reconnecting");
          },
          onError: (err) => {
            this.errorMessage = window.AlMaidanFriendlyError
              ? window.AlMaidanFriendlyError(err, "تعذّرت قراءة بيانات الغرفة — تحقّق من صلاحية الرابط أو أن الغرفة ما زالت مفتوحة.")
              : "تعذّرت قراءة بيانات الغرفة — تحقّق من صلاحية الرابط أو أن الغرفة ما زالت مفتوحة.";
            this._renderBody();
          }
        });
      } catch (err) {
        this.errorMessage = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر الاتصال بالغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر الاتصال بالغرفة حالياً، يرجى المحاولة مرة أخرى.";
        this._updateConnPill("offline");
        this._renderBody();
      }
    }

    async _sendCmd(type, payload = {}) {
      const rt = window.SeenJeemRealtimeSync;
      if (!rt || !this.connected) {
        this._toast("غير متصل بالجهاز الرئيسي حالياً");
        return;
      }
      if (navigator.vibrate) {
        try { navigator.vibrate(20); } catch (_e) {}
      }
      const res = await rt.sendHostCommand(type, payload);
      if (!res.ok) {
        this._toast(res.error || "تعذّر إرسال الأمر");
      }
    }

    _stopLocalTimerLoop() {
      if (this._localTimerInterval) {
        clearInterval(this._localTimerInterval);
        this._localTimerInterval = null;
      }
    }

    _getActiveTimerInfo(pub) {
      if (!pub || typeof pub !== "object") return null;
      if (pub.screen === "question" && pub.questionView) {
        const qv = pub.questionView;
        if (qv.timerMode === "unlimited") return { unlimited: true, timer: qv.timer, fallback: 0 };
        return { unlimited: false, timer: qv.timer, fallback: qv.timerRemaining };
      }
      if (pub.screen === "blitz" && pub.blitzView) {
        return { unlimited: false, timer: pub.blitzView.timer, fallback: pub.blitzView.timerRemaining };
      }
      if (pub.screen === "charades-solo" && pub.charadesSoloView) {
        return { unlimited: false, timer: pub.charadesSoloView.timer, fallback: pub.charadesSoloView.timerRemaining };
      }
      if (pub.screen === "final" && pub.finalRoundView) {
        return { unlimited: false, timer: pub.finalRoundView.timer, fallback: pub.finalRoundView.timerRemaining };
      }
      return null;
    }

    _formatLiveTimerFromDescriptor(timerObj, fallbackRemaining, isUnlimited = false) {
      if (isUnlimited || (timerObj && timerObj.status === "unlimited")) return "∞";
      const utils = window.SeenJeemRealtimeUtils;
      const rt = window.SeenJeemRealtimeSync;
      const offsetMs = rt && typeof rt.getServerTimeOffsetMs === "function" ? rt.getServerTimeOffsetMs() : 0;
      const secs =
        utils && typeof utils.computeTimerRemainingSeconds === "function"
          ? utils.computeTimerRemainingSeconds(timerObj, fallbackRemaining, offsetMs)
          : Math.max(0, Math.floor(Number(fallbackRemaining) || 0));
      return secs === null ? "∞" : formatTime(secs);
    }

    _syncLocalTimerLoop() {
      const info = this._getActiveTimerInfo(this.publicState);
      const isRunning = Boolean(info && !info.unlimited && info.timer && info.timer.status === "running" && Number.isFinite(info.timer.endAtMs));
      if (!isRunning) {
        this._stopLocalTimerLoop();
        return;
      }
      if (this._localTimerInterval) return;
      this._localTimerInterval = setInterval(() => {
        const cur = this._getActiveTimerInfo(this.publicState);
        if (!cur || cur.unlimited || !cur.timer || cur.timer.status !== "running") {
          this._stopLocalTimerLoop();
          return;
        }
        const el = document.getElementById("rh-live-timer");
        if (el) {
          el.textContent = this._formatLiveTimerFromDescriptor(cur.timer, cur.fallback, false);
        }
      }, 250);
    }

    _toast(msg) {
      const el = document.getElementById("rh-toast");
      if (!el) return;
      el.textContent = msg;
      el.hidden = false;
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        el.hidden = true;
      }, 2400);
    }

    _renderShell() {
      this.root.innerHTML = `
        <div class="rh-shell">
          <header class="rh-topbar">
            <div class="rh-topbar-row">
              <div class="rh-brand">
                <span class="rh-room-badge" id="rh-room-code">${escapeHtml(this.roomCode || "------")}</span>
                <span class="rh-conn-pill is-offline" id="rh-conn-pill">⚪ غير متصل</span>
              </div>
              <button type="button" id="rh-btn-undo" class="btn btn-secondary rh-undo-btn" aria-label="تراجع">
                ↶ تراجع
              </button>
            </div>
            <div class="rh-scores-strip" id="rh-scores-strip">
              <span class="rh-scores-placeholder">بانتظار مزامنة لوحة النقاط...</span>
            </div>
          </header>

          <nav class="rh-tabs" role="tablist" aria-label="تبويبات ريموت المقدّم">
            <button type="button" class="rh-tab-btn active" data-rh-tab="control" role="tab" aria-selected="true">
              🎮 التحكم الحالي
            </button>
            <button type="button" class="rh-tab-btn" data-rh-tab="tools" role="tab" aria-selected="false">
              🎛️ أدوات المقدّم
            </button>
          </nav>

          <main class="rh-main" id="rh-main-body"></main>
          <div id="rh-toast" class="rh-toast" hidden aria-live="polite"></div>
        </div>
      `;
      this._renderBody();
    }

    _bindShellEvents() {
      const undoBtn = document.getElementById("rh-btn-undo");
      if (undoBtn) {
        undoBtn.addEventListener("click", () => this._sendCmd("UNDO"));
      }
      this.root.querySelectorAll("[data-rh-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeTab = btn.dataset.rhTab === "tools" ? "tools" : "control";
          this.root.querySelectorAll("[data-rh-tab]").forEach((b) => {
            const act = b.dataset.rhTab === this.activeTab;
            b.classList.toggle("active", act);
            b.setAttribute("aria-selected", String(act));
          });
          this._renderBody();
        });
      });
    }

    _updateConnPill(status) {
      const pill = document.getElementById("rh-conn-pill");
      if (!pill) return;
      pill.className = "rh-conn-pill";
      if (status === "online") {
        pill.classList.add("is-online");
        pill.textContent = "🟢 متصل";
      } else if (status === "reconnecting" || status === "connecting") {
        pill.classList.add("is-reconnecting");
        pill.textContent = "🟡 يعيد الاتصال";
      } else {
        pill.classList.add("is-offline");
        pill.textContent = "⚪ غير متصل";
      }
    }

    _renderTopScores() {
      const strip = document.getElementById("rh-scores-strip");
      if (!strip) return;
      const teams = (this.publicState && Array.isArray(this.publicState.teams) && this.publicState.teams) || [];
      const activeTurn = Number(this.publicState && this.publicState.activeTurn) || 0;
      if (teams.length === 0) {
        strip.innerHTML = `<span class="rh-scores-placeholder">بانتظار بدء الجولة على الشاشة الرئيسية...</span>`;
        return;
      }
      strip.innerHTML = teams
        .map(
          (t, idx) => `
          <div class="rh-score-chip team-${idx + 1}${idx === activeTurn ? " is-turn" : ""}">
            <span class="team-badge-dot team-${idx + 1}-dot"></span>
            <span class="rh-score-name">${escapeHtml(t.name)}</span>
            <strong class="rh-score-val">${Number(t.score) || 0}</strong>
          </div>
        `
        )
        .join("");
    }

    _renderBuzzerBar() {
      const bz =
        (this.publicState && (this.publicState.buzzer || (this.publicState.wireless && this.publicState.wireless.buzzer))) || {
          state: "locked"
        };
      const statusHtml =
        bz.state === "buzzed"
          ? `<div class="rh-buzzer-winner">🏆 الأسرع: <strong>${escapeHtml(bz.winnerTeamName || "")}</strong>${
              bz.runnerUpDeltaMs !== null && bz.runnerUpDeltaMs !== undefined
                ? ` <span class="rh-delta-badge">+${bz.runnerUpDeltaMs}ms</span>`
                : ""
            }</div>`
          : bz.state === "open"
            ? `<div class="rh-buzzer-open-note">🔔 الجرس مفتوح الآن للفرق!</div>`
            : `<div class="rh-buzzer-locked-note">🔒 الجرس مقفل</div>`;

      return `
        <section class="rh-card rh-buzzer-card">
          <div class="rh-card-head">
            <span>🔔 جرس السرعة</span>
            ${statusHtml}
          </div>
          <div class="rh-btn-row rh-cols-3">
            <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="BUZZER_OPEN">🔔 فتح الجرس</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="BUZZER_LOCK">🔒 إقفال</button>
            <button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="BUZZER_RESET">🔄 تصفير</button>
          </div>
        </section>
      `;
    }

    _renderBody() {
      const main = document.getElementById("rh-main-body");
      if (!main) return;

      if (this.activeTab === "tools") {
        main.innerHTML = this._renderToolsTab();
        this._bindDynamicButtons(main);
        return;
      }

      if (this.errorMessage && !this.publicState) {
        main.innerHTML = `
          <section class="rh-card rh-alert-card">
            <div class="rh-alert-icon">📡</div>
            <h2 class="rh-alert-title">ريموت المقدّم اللاسلكي</h2>
            <p class="rh-alert-desc">${escapeHtml(this.errorMessage)}</p>
            <button type="button" id="rh-btn-retry" class="btn btn-primary rh-touch-btn">🔄 إعادة المحاولة</button>
          </section>
          ${this._renderBuzzerBar()}
        `;
        const retry = document.getElementById("rh-btn-retry");
        if (retry) retry.addEventListener("click", () => this._attemptConnect());
        this._bindDynamicButtons(main);
        return;
      }

      const pub = this.publicState;
      const priv = this.hostPrivate || {};
      if (!pub) {
        main.innerHTML = `
          <section class="rh-card rh-alert-card">
            <div class="rh-alert-icon">⏳</div>
            <h2 class="rh-alert-title">جاري المزامنة مع الشاشة الرئيسية...</h2>
            <p class="rh-alert-desc">رمز الغرفة: <strong>${escapeHtml(this.roomCode || "—")}</strong></p>
          </section>
        `;
        return;
      }

      let stageHtml = "";
      if (pub.screen === "board") {
        stageHtml = this._renderBoardControl(pub, priv);
      } else if (pub.screen === "question" && pub.questionView) {
        stageHtml = this._renderQuestionControl(pub, priv);
      } else if (pub.screen === "blitz" && pub.blitzView) {
        stageHtml = this._renderBlitzControl(pub, priv);
      } else if (pub.screen === "charades-solo" && pub.charadesSoloView) {
        stageHtml = this._renderCharadesSoloControl(pub, priv);
      } else if (pub.screen === "audio-challenge" && pub.audioChallengeView) {
        stageHtml = this._renderAudioChallengeControl(pub, priv);
      } else if (pub.screen === "final" && pub.finalRoundView) {
        stageHtml = this._renderFinalControl(pub, priv);
      } else if (pub.screen === "winner") {
        stageHtml = `
          <section class="rh-card rh-alert-card">
            <div class="rh-alert-icon">🏆</div>
            <h2 class="rh-alert-title">${escapeHtml((pub.winnerView && pub.winnerView.title) || "نهاية المباراة!")}</h2>
            <p class="rh-alert-desc">يمكنك تشغيل تصفيق أو افتتاحية من تبويب «أدوات المقدّم».</p>
          </section>
        `;
      } else {
        stageHtml = `
          <section class="rh-card rh-alert-card">
            <div class="rh-alert-icon">🎯</div>
            <h2 class="rh-alert-title">شاشة الإعداد مفتوحة</h2>
            <p class="rh-alert-desc">اختر الفئات وابدأ الجولة من الجهاز الرئيسي لتظهر لوحة التحكم هنا فوراً.</p>
          </section>
        `;
      }

      main.innerHTML = `${this._renderBuzzerBar()}${stageHtml}`;
      this._bindDynamicButtons(main);
    }

    _renderBoardControl(pub, priv) {
      const teams = pub.teams || [];
      const activeTeam = teams[pub.activeTurn] || teams[0] || { name: "الفريق", powerups: { doubleLeft: 0 } };
      const doubleLeft = Number(activeTeam.powerups && activeTeam.powerups.doubleLeft) || 0;
      const ddSet = new Set(Array.isArray(priv.dailyDoubleKeys) ? priv.dailyDoubleKeys : []);
      const board = Array.isArray(pub.board) ? pub.board : [];

      const catsHtml = board
        .map((bc, catIdx) => {
          const buildBtn = (colKey, slot, slotIdx) => {
            if (!slot) return "";
            const key = `${catIdx}:${colKey}:${slotIdx}`;
            const isDd = ddSet.has(key);
            return `
              <button
                type="button"
                class="rh-cell-btn pts-${slot.points}${slot.played ? " is-played" : ""}${isDd && !slot.played ? " is-secret-dd" : ""}"
                data-open-cell="${catIdx}:${colKey}:${slotIdx}"
                ${slot.played || !slot.hasQuestion ? "disabled" : ""}
              >
                ${slot.points}${isDd && !slot.played ? " 🌟" : ""}
              </button>
            `;
          };
          const rows = Math.max((bc.rightColumn || []).length, (bc.leftColumn || []).length);
          let grid = "";
          for (let i = 0; i < rows; i++) {
            grid += buildBtn("rightColumn", bc.rightColumn && bc.rightColumn[i], i);
            grid += buildBtn("leftColumn", bc.leftColumn && bc.leftColumn[i], i);
          }
          return `
            <div class="rh-board-cat">
              <div class="rh-board-cat-title">${escapeHtml(bc.category.icon || "🎯")} ${escapeHtml(bc.category.name)}</div>
              <div class="rh-board-tiles">${grid}</div>
            </div>
          `;
        })
        .join("");

      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>🎯 لوحة اللعب (دور: ${escapeHtml(activeTeam.name)})</span>
            <button
              type="button"
              class="btn ${pub.doubleArmed ? "btn-amber" : "btn-gold-outline"} rh-mini-btn"
              data-rh-cmd="TOGGLE_DOUBLE_ARM"
              ${doubleLeft <= 0 && !pub.doubleArmed ? "disabled" : ""}
            >
              ⚡ 2x ${pub.doubleArmed ? "(مفعّلة)" : `(${doubleLeft})`}
            </button>
          </div>
          <div class="rh-board-grid">${catsHtml}</div>
        </section>
      `;
    }

    _renderQuestionControl(pub, priv) {
      const qv = pub.questionView;
      const teams = pub.teams || [];
      const inDdWager = Boolean(qv.isDailyDouble && qv.dailyDoublePhase === "wager");
      const qText = priv.questionText || qv.questionText || (qv.isCharades ? "🎭 سؤال من غير كلام" : "");

      const secretCard = inDdWager
        ? `
          <div class="rh-secret-box is-dd">
            <div class="rh-secret-label">🌟 مربع ذهبي مخفي — مرحلة تحديد الرهان</div>
            <div class="rh-dd-wager-row">
              <input type="number" id="rh-dd-wager-input" class="rh-input" min="100" max="${qv.dailyDoubleMaxWager || 800}" step="50" value="${escapeHtml(this.wagerDraft || String(qv.dailyDoubleWager || qv.basePoints || 400))}" />
              <button type="button" id="rh-btn-dd-lock" class="btn btn-amber rh-touch-btn">🔒 تثبيت الرهان</button>
            </div>
          </div>
        `
        : `
          <div class="rh-secret-box">
            <div class="rh-secret-label">🔒 سري للمقدّم فقط (مخفي عن التلفزيون واللاعبين)</div>
            <div class="rh-secret-answer">✅ ${escapeHtml(priv.answerText || "—")}</div>
            ${priv.hintText ? `<div class="rh-secret-meta">💡 التلميح: ${escapeHtml(priv.hintText)}</div>` : ""}
            ${priv.explanationText ? `<div class="rh-secret-meta">${qv.isCharades ? "🎬 فكرة التمثيل" : "📌 الشرح"}: ${escapeHtml(priv.explanationText)}</div>` : ""}
          </div>
        `;

      let actionsHtml = "";
      if (inDdWager) {
        actionsHtml = "";
      } else if (qv.revealed && qv.isDailyDouble) {
        actionsHtml = `
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="AWARD_TEAM" data-payload='{"dailyDoubleSuccess":true}'>✅ صح (+${qv.dailyDoubleWager})</button>
            <button type="button" class="btn btn-danger-outline rh-touch-btn" data-rh-cmd="AWARD_TEAM" data-payload='{"dailyDoubleSuccess":false}'>❌ خطأ (-${qv.dailyDoubleWager})</button>
          </div>
        `;
      } else if (qv.revealed) {
        actionsHtml = `
          <div class="rh-btn-row rh-cols-2">
            ${teams
              .map(
                (t, idx) =>
                  `<button type="button" class="btn btn-award-team${idx + 1} rh-touch-btn" data-rh-cmd="AWARD_TEAM" data-payload='{"teamIdx":${idx}}'>✅ ${escapeHtml(t.name)}</button>`
              )
              .join("")}
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="AWARD_TEAM" data-payload='{"teamIdx":null}'>لا أحد (0)</button>
          </div>
        `;
      } else if (qv.phase === "steal-offer") {
        actionsHtml = `
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn btn-amber rh-touch-btn" data-rh-cmd="OPEN_STEAL">🔥 فتح السرقة (+${qv.stealPoints})</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="STEAL_RESULT" data-payload='{"skip":true}'>👁️ إغلاق دون نقاط</button>
          </div>
        `;
      } else if (qv.phase === "steal-active") {
        actionsHtml = `
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="STEAL_RESULT" data-payload='{"success":true}'>✅ نجحت السرقة (+${qv.stealPoints})</button>
            <button type="button" class="btn btn-danger-outline rh-touch-btn" data-rh-cmd="STEAL_RESULT" data-payload='{"success":false}'>❌ فشلت السرقة</button>
          </div>
        `;
      } else {
        actionsHtml = `
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn btn-primary rh-touch-btn" data-rh-cmd="REVEAL_ANSWER">👁️ إظهار الإجابة</button>
            <button type="button" class="btn btn-danger-outline rh-touch-btn" data-rh-cmd="WRONG_ANSWER">❌ خطأ / سرقة</button>
          </div>
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="REVEAL_HINT" ${!priv.hintText || qv.hintRevealed ? "disabled" : ""}>💡 إظهار التلميح</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="SWAP_QUESTION">🔄 تبديل السؤال</button>
          </div>
        `;
      }

      const ap = pub.allPlay && pub.allPlay.active ? pub.allPlay : null;
      const privAnswers = (priv && priv.allPlayAnswers) || {};
      const privJudgments = (priv && priv.allPlayJudgments) || {};
      let allPlaySection = "";

      // أدوات تحكم نمط «أوجد الفروقات» (Pack 12)
      let diffSection = "";
      if ((qv.visualType === "differences" || qv.visualType === "spot-diff") && Number(qv.differencesCount) > 0 && !inDdWager) {
        const totalDiff = Number(qv.differencesCount) || 5;
        const foundDiff = Math.min(totalDiff, Math.max(0, Number(qv.differencesFound) || 0));
        const dots = Array.from({ length: totalDiff }, (_, i) => (i < foundDiff ? "●" : "○")).join(" ");
        diffSection = `
          <div class="rh-diff-box">
            <div class="rh-card-head">
              <span>🔍 أوجد الفروقات: <strong>${foundDiff} / ${totalDiff}</strong></span>
              <span class="rh-diff-dots">${dots}</span>
            </div>
            <div class="rh-btn-row rh-cols-3">
              <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="DIFF_INCREMENT" ${foundDiff >= totalDiff ? "disabled" : ""}>➕ فرق (+1)</button>
              <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="DIFF_DECREMENT" ${foundDiff <= 0 ? "disabled" : ""}>➖ تراجع (-1)</button>
              <button type="button" class="btn btn-ghost rh-touch-btn" data-rh-cmd="DIFF_RESET" ${foundDiff <= 0 ? "disabled" : ""}>🔄 تصفير</button>
            </div>
          </div>
        `;
      }

      // أدوات تحكم التحدي الصوتي المتزامن (Pack 12)
      let audioSection = "";
      const ac = qv.audioChallenge;
      if (qv.visualType === "audio" && ac && ac.hasAudio && !inDdWager) {
        const fmtSec = (s) => {
          const n = Math.max(0, Math.floor(Number(s) || 0));
          return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
        };
        audioSection = `
          <div class="rh-audio-box">
            <div class="rh-card-head">
              <span>🎵 تحدي صوتي ${ac.playing ? "(قيد التشغيل 🔊)" : "(متوقف ⏸️)"}</span>
              <span class="rh-timer-pill">${fmtSec(ac.currentTime)} / ${fmtSec(ac.duration)}</span>
            </div>
            <div class="rh-btn-row rh-cols-2">
              <button type="button" class="btn ${ac.playing ? "btn-amber" : "btn-steal-win"} rh-touch-btn" data-rh-cmd="${ac.playing ? "AUDIO_PAUSE" : "AUDIO_PLAY"}">
                ${ac.playing ? "⏸️ إيقاف مؤقت" : "▶️ تشغيل الصوت"}
              </button>
              <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="AUDIO_REPLAY">🔄 إعادة من البداية</button>
            </div>
            <div class="rh-btn-row rh-cols-2">
              <button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="AUDIO_TEASER_5S">⚡ مقطع سريع 5ث</button>
              <button type="button" class="btn btn-ghost rh-touch-btn" data-rh-cmd="AUDIO_SEEK" data-payload='{"seconds":0}'>⏮️ بداية المقطع</button>
            </div>
          </div>
        `;
      }

      if (!qv.isCharades && !inDdWager) {
        if (!ap || ap.phase === "idle") {
          allPlaySection = `
            <div class="rh-allplay-box">
              <button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="ALLPLAY_OPEN" style="width:100%">
                📝 فتح إجابة جماعية للفرق (الكل يجاوب)
              </button>
            </div>
          `;
        } else if (ap.phase === "open") {
          const rows = teams
            .map((t, idx) => {
              const ans = privAnswers[idx];
              return `
                <div class="rh-allplay-row">
                  <strong>${escapeHtml(t.name)}</strong>
                  <span>${ans && ans.text ? `✅ ${escapeHtml(ans.text)}` : "⏳ بانتظار الإجابة..."}</span>
                </div>
              `;
            })
            .join("");
          allPlaySection = `
            <div class="rh-allplay-box is-open">
              <div class="rh-secret-label">📝 الكل يجاوب — الإجابات الواردة (سري للمقدّم قبل الكشف)</div>
              ${rows}
              <button type="button" class="btn btn-amber rh-touch-btn" data-rh-cmd="ALLPLAY_REVEAL" style="width:100%">
                🔒 إغلاق وكشف الإجابات على التلفزيون
              </button>
            </div>
          `;
        } else if (ap.phase === "revealed") {
          const rows = teams
            .map((t, idx) => {
              const ans = privAnswers[idx];
              const isOk = privJudgments[idx] === true;
              const isNo = privJudgments[idx] === false;
              return `
                <div class="rh-allplay-judge-row">
                  <div>
                    <strong>${escapeHtml(t.name)}</strong>
                    <div class="rh-secret-meta">${ans && ans.text ? escapeHtml(ans.text) : "— بدون إجابة —"}</div>
                  </div>
                  <div class="rh-btn-row rh-cols-2">
                    <button type="button" class="btn ${isOk ? "btn-steal-win" : "btn-secondary"} rh-mini-btn" data-rh-cmd="ALLPLAY_TOGGLE_JUDGE" data-payload='{"teamIdx":${idx},"correct":true}'>✅ صح</button>
                    <button type="button" class="btn ${isNo ? "btn-danger-outline" : "btn-ghost"} rh-mini-btn" data-rh-cmd="ALLPLAY_TOGGLE_JUDGE" data-payload='{"teamIdx":${idx},"correct":false}'>❌ خطأ</button>
                  </div>
                </div>
              `;
            })
            .join("");
          allPlaySection = `
            <div class="rh-allplay-box is-revealed">
              <div class="rh-secret-label">📝 تحكيم إجابات «الكل يجاوب»</div>
              ${rows}
              <button type="button" class="btn btn-primary rh-touch-btn" data-rh-cmd="ALLPLAY_COMMIT" style="width:100%">
                ✔️ اعتماد النقاط للفرق الصحيحة
              </button>
            </div>
          `;
        }
      }

      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>${escapeHtml(qv.categoryIcon || "🎯")} ${escapeHtml(qv.categoryName)} (${qv.basePoints})</span>
            <span id="rh-live-timer" class="rh-timer-pill">${this._formatLiveTimerFromDescriptor(qv.timer, qv.timerRemaining, qv.timerMode === "unlimited")}</span>
          </div>
          ${!inDdWager ? `<p class="rh-question-text">${escapeHtml(qText)}</p>` : ""}
          ${secretCard}
          ${diffSection}
          ${audioSection}
          ${allPlaySection}
          ${actionsHtml}
          ${
            !inDdWager
              ? `<div class="rh-btn-row rh-cols-2 rh-timer-controls">
                  <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="TOGGLE_TIMER">${qv.timerRunning ? "⏸️ إيقاف المؤقت" : "▶️ تشغيل المؤقت"}</button>
                  <button type="button" class="btn btn-ghost rh-touch-btn" data-rh-cmd="RESET_TIMER">🔄 إعادة المؤقت</button>
                </div>`
              : ""
          }
        </section>
      `;
    }

    _renderBlitzControl(pub, priv) {
      const bv = pub.blitzView;
      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>⚡ جولة البرق — ${escapeHtml(bv.activeTeamName)}</span>
            <span id="rh-live-timer" class="rh-timer-pill">${this._formatLiveTimerFromDescriptor(bv.timer, bv.timerRemaining, false)}</span>
          </div>
          ${
            bv.phase === "playing"
              ? `
                <p class="rh-question-text">${escapeHtml(bv.questionText || "")}</p>
                <div class="rh-secret-box">
                  <div class="rh-secret-label">🔒 الإجابة (للمقدّم فقط)</div>
                  <div class="rh-secret-answer">✅ ${escapeHtml(priv.blitzAnswer || "—")}</div>
                </div>
                <div class="rh-btn-row rh-cols-3">
                  <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="BLITZ_ACTION" data-payload='{"action":"correct"}'>✅ صح</button>
                  <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="BLITZ_ACTION" data-payload='{"action":"skip"}'>⏭️ تخطي</button>
                  <button type="button" class="btn btn-danger-outline rh-touch-btn" data-rh-cmd="BLITZ_ACTION" data-payload='{"action":"wrong"}'>❌ خطأ</button>
                </div>
                <button type="button" class="btn btn-ghost rh-touch-btn" data-rh-cmd="BLITZ_ACTION" data-payload='{"action":"pause"}'>${bv.timerRunning ? "⏸️ إيقاف مؤقت" : "▶️ استئناف"}</button>
              `
              : `<button type="button" class="btn btn-amber rh-touch-btn" data-rh-cmd="BLITZ_ACTION" data-payload='{"action":"${bv.phase === "ready" ? "begin" : "next"}"}'>${bv.phase === "ready" ? "🚀 ابدأ الدور" : "الدور التالي ←"}</button>`
          }
        </section>
      `;
    }

    _renderCharadesSoloControl(pub, priv) {
      const cv = pub.charadesSoloView;
      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>🎭 من غير كلام — ${escapeHtml(cv.activeTeamName)}</span>
            <span id="rh-live-timer" class="rh-timer-pill">${this._formatLiveTimerFromDescriptor(cv.timer, cv.timerRemaining, false)}</span>
          </div>
          ${
            cv.phase === "playing"
              ? `
                <div class="rh-secret-box">
                  <div class="rh-secret-label">🔒 الكلمة السرية (للمقدّم والممثّل فقط)</div>
                  <div class="rh-secret-answer">🎭 ${escapeHtml(priv.csoloWord || "—")}</div>
                  ${priv.csoloExp ? `<div class="rh-secret-meta">🎬 فكرة التمثيل: ${escapeHtml(priv.csoloExp)}</div>` : ""}
                </div>
                <div class="rh-btn-row rh-cols-3">
                  <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="CHARADES_ACTION" data-payload='{"action":"guessed"}'>✅ خُمّنت</button>
                  <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="CHARADES_ACTION" data-payload='{"action":"skip"}'>⏭️ تخطي</button>
                  <button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="CHARADES_ACTION" data-payload='{"action":"hint"}'>💡 تلميح</button>
                </div>
              `
              : `<button type="button" class="btn btn-amber rh-touch-btn" data-rh-cmd="CHARADES_ACTION" data-payload='{"action":"${cv.phase === "ready" ? "begin" : "next"}"}'>${cv.phase === "ready" ? "🎬 ابدأ الدور" : "الدور التالي ←"}</button>`
          }
        </section>
      `;
    }

    _renderAudioChallengeControl(pub, priv) {
      const ac = pub.audioChallengeView || {};
      const acPriv = (priv && priv.audioChallenge) || {};
      const teams = Array.isArray(ac.teams) ? ac.teams : [];
      const st = ac.audioState || {};
      const pts = Number(ac.currentPoints) || 100;
      const bz = (pub.wireless && pub.wireless.buzzer) || pub.buzzer || {};
      const isBuzzed = bz.state === "buzzed" && bz.winnerTeamName;

      if (ac.phase === "setup" || ac.phase === "summary") {
        return `
          <section class="rh-card rh-alert-card">
            <div class="rh-alert-icon">🎵</div>
            <h2 class="rh-alert-title">${ac.phase === "summary" ? "نهاية تحدي الصوت!" : "طور تحدي الصوت المستقل"}</h2>
            <p class="rh-alert-desc">${ac.phase === "summary" ? "شاهد النتائج النهائية على الشاشة الرئيسية." : "ابدأ الجلسة الصوتية من الجهاز الرئيسي لتظهر أزرار التحكم هنا فوراً."}</p>
          </section>
        `;
      }

      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>🎵 تحدي الصوت (${ac.roundNumber || 1}/${ac.totalRounds || 1})</span>
            <span class="rh-timer-pill">+${pts} نقطة</span>
          </div>

          <div class="rh-secret-box">
            <div class="rh-secret-label">🔒 الإجابة السرية (للمقدّم فقط)</div>
            <div class="rh-secret-answer">✅ ${escapeHtml(acPriv.answer || ac.revealedAnswer || "—")}</div>
            ${acPriv.explanation ? `<div class="rh-secret-meta">${escapeHtml(acPriv.explanation)}</div>` : ""}
          </div>

          <div class="rh-btn-row rh-cols-3">
            <button type="button" class="btn btn-primary rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"${st.playing ? "pause" : "play"}"}'>${st.playing ? "⏸️ إيقاف" : "▶️ تشغيل"}</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"replay"}'>🔁 إعادة</button>
            ${
              ac.playbackMode === "standard"
                ? `<button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"teaser","seconds":5}'>⚡ 5ث</button>`
                : `<button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"reveal"}'>👁️ كشف</button>`
            }
          </div>

          ${
            ac.playbackMode === "progressive"
              ? `
                <div class="rh-btn-row rh-cols-3">
                  <button type="button" class="btn ${ac.progressiveStage === 0 ? "btn-amber" : "btn-secondary"} rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"stage","level":0}'>3ث (+300)</button>
                  <button type="button" class="btn ${ac.progressiveStage === 1 ? "btn-amber" : "btn-secondary"} rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"stage","level":1}'>7ث (+200)</button>
                  <button type="button" class="btn ${ac.progressiveStage === 2 ? "btn-amber" : "btn-secondary"} rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"stage","level":2}'>كامل (+100)</button>
                </div>
              `
              : ""
          }

          ${
            isBuzzed
              ? `<button type="button" class="btn btn-danger-outline rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"buzzer-wrong"}'>❌ خطأ — متابعة المقطع وفتح الجرس</button>`
              : ""
          }

          ${
            !ac.freePlay && teams.length > 0
              ? `
                <div class="rh-btn-row rh-cols-2">
                  ${teams
                    .map(
                      (t, idx) => `
                    <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"award","teamIdx":${idx}}'>
                      ✅ ${escapeHtml(t.name)} (+${pts})
                    </button>
                  `
                    )
                    .join("")}
                </div>
              `
              : ""
          }

          <div class="rh-btn-row rh-cols-3">
            <button type="button" class="btn btn-gold-outline rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"reveal"}'>👁️ كشف</button>
            <button type="button" class="btn btn-ghost rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"skip"}'>⏭️ تخطي</button>
            <button type="button" class="btn btn-primary rh-touch-btn" data-rh-cmd="AUDIO_CHALLENGE_MODE_ACTION" data-payload='{"action":"next"}'>⬅️ التالي</button>
          </div>
        </section>
      `;
    }

    _renderFinalControl(pub, priv) {
      const fv = pub.finalRoundView;
      const received = priv.receivedWagers || {};
      const participants = Array.isArray(fv.participants) ? fv.participants : [];

      const cards = participants
        .map((p) => {
          const w = received[`team-${p.teamIdx}`] || {};
          return `
            <div class="rh-final-row">
              <div>
                <strong>${escapeHtml(p.name)}</strong>
                <div class="rh-secret-meta">الرهان الوارد: <strong>${w.amount !== undefined ? w.amount : "—"}</strong> ${p.locked ? "🔒" : "⏳"}</div>
                ${w.answerText ? `<div class="rh-secret-meta">📝 الإجابة الواردة: <strong>${escapeHtml(w.answerText)}</strong></div>` : ""}
              </div>
              ${
                fv.phase === "question"
                  ? `<div class="rh-btn-row rh-cols-2">
                      <button type="button" class="btn btn-steal-win rh-mini-btn" data-rh-cmd="FINAL_ROUND_ACTION" data-payload='{"action":"judge","teamIdx":${p.teamIdx},"correct":true}'>✅ صح</button>
                      <button type="button" class="btn btn-danger-outline rh-mini-btn" data-rh-cmd="FINAL_ROUND_ACTION" data-payload='{"action":"judge","teamIdx":${p.teamIdx},"correct":false}'>❌ خطأ</button>
                    </div>`
                  : ""
              }
            </div>
          `;
        })
        .join("");

      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>⚔️ جولة الرهان النهائي (${escapeHtml(fv.phase)})</span>
            <span id="rh-live-timer" class="rh-timer-pill">${this._formatLiveTimerFromDescriptor(fv.timer, fv.timerRemaining, false)}</span>
          </div>
          ${priv.finalAnswer ? `<div class="rh-secret-box"><div class="rh-secret-label">🔒 إجابة سؤال الحسم</div><div class="rh-secret-answer">✅ ${escapeHtml(priv.finalAnswer)}</div></div>` : ""}
          <div class="rh-final-list">${cards}</div>
          ${
            fv.phase === "wager"
              ? `<button type="button" class="btn btn-amber rh-touch-btn" data-rh-cmd="FINAL_ROUND_ACTION" data-payload='{"action":"start-question"}'>🔒 إغلاق الرهانات وعرض السؤال</button>`
              : fv.phase === "question"
                ? `<button type="button" class="btn btn-primary rh-touch-btn" data-rh-cmd="FINAL_ROUND_ACTION" data-payload='{"action":"reveal"}'>🏆 كشف الإجابة والنتائج</button>`
                : ""
          }
        </section>
      `;
    }

    _renderToolsTab() {
      const teams = (this.publicState && Array.isArray(this.publicState.teams) && this.publicState.teams) || [];
      const intermissionOn = Boolean(this.publicState && this.publicState.intermission && this.publicState.intermission.active);
      const wl = (this.publicState && this.publicState.wireless) || {};
      const joinLocked = Boolean(wl.joinLocked);
      const maxPerTeam = Number(wl.maxDevicesPerTeam) === 1 ? 1 : 0;

      const deviceEntries = Object.entries(this.playersMap || {})
        .map(([devId, info]) => ({
          deviceId: (info && info.deviceId) || devId,
          teamIdx: Number.isInteger(Number(info && info.teamIdx)) ? Number(info.teamIdx) : 0,
          label: (info && info.label) || "جهاز متصل"
        }))
        .filter((d) => Boolean(d.deviceId));

      const displayTeams =
        teams.length >= 2
          ? teams
          : [
              { name: "الفريق الأول" },
              { name: "الفريق الثاني" }
            ];

      const devicesHtml = displayTeams
        .map((t, idx) => {
          const teamDevices = deviceEntries.filter((d) => d.teamIdx === idx);
          const hasDup = teamDevices.length > 1;
          const rows =
            teamDevices.length === 0
              ? `<div class="rh-device-empty">لا توجد أجهزة متصلة</div>`
              : teamDevices
                  .map(
                    (d) => `
                  <div class="rh-device-row">
                    <span class="rh-device-name">📱 ${escapeHtml(d.label)}</span>
                    <button
                      type="button"
                      class="btn btn-danger-outline rh-mini-btn"
                      data-rh-cmd="KICK_PLAYER"
                      data-payload='${escapeHtml(JSON.stringify({ deviceId: d.deviceId }))}'
                    >
                      🚫 طرد
                    </button>
                  </div>
                `
                  )
                  .join("");
          return `
            <div class="rh-device-group team-${idx + 1}${hasDup ? " has-dup" : ""}">
              <div class="rh-device-group-head">
                <div class="rh-ref-team-name">
                  <span class="team-badge-dot team-${idx + 1}-dot"></span>
                  <strong>${escapeHtml(t.name)}</strong>
                  <span class="rh-device-count">${teamDevices.length} 📱</span>
                </div>
                ${hasDup ? `<span class="rh-dup-badge">⚠️ أكثر من جهاز</span>` : ""}
              </div>
              ${rows}
            </div>
          `;
        })
        .join("");

      return `
        <section class="rh-card">
          <div class="rh-card-head">
            <span>🔒 قفل الغرفة وإدارة الأجهزة (${deviceEntries.length} 📱)</span>
          </div>
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn ${joinLocked ? "btn-amber" : "btn-secondary"} rh-touch-btn" data-rh-cmd="TOGGLE_JOIN_LOCK">
              ${joinLocked ? "🔒 مقفلة (افتح)" : "🔓 قفل الانضمام"}
            </button>
            <button
              type="button"
              class="btn ${maxPerTeam === 1 ? "btn-primary" : "btn-gold-outline"} rh-touch-btn"
              data-rh-cmd="SET_MAX_DEVICES_PER_TEAM"
              data-payload='{"maxDevicesPerTeam":${maxPerTeam === 1 ? 0 : 1}}'
            >
              ${maxPerTeam === 1 ? "👤 جهاز واحد/فريق" : "👥 غير محدود"}
            </button>
          </div>
          <div class="rh-devices-list">${devicesHtml}</div>
        </section>

        <section class="rh-card">
          <div class="rh-card-head"><span>🎛️ لوحة المؤثرات الصوتية (على التلفزيون)</span></div>
          <div class="rh-btn-row rh-cols-2">
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="PLAY_SFX" data-payload='{"sfx":"drumroll"}'>🥁 قرع طبول</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="PLAY_SFX" data-payload='{"sfx":"applause"}'>👏 تصفيق</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="PLAY_SFX" data-payload='{"sfx":"sad_trombone"}'>🎺 خطأ درامي</button>
            <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="PLAY_SFX" data-payload='{"sfx":"attention_chime"}'>🔔 تنبيه هدوء</button>
            <button type="button" class="btn btn-gold-outline rh-touch-btn rh-span-2" data-rh-cmd="PLAY_SFX" data-payload='{"sfx":"fanfare"}'>🎉 افتتاحية حماسية</button>
          </div>
        </section>

        <section class="rh-card">
          <div class="rh-card-head"><span>☕ شاشة الاستراحة التلفزيونية</span></div>
          <button type="button" class="btn ${intermissionOn ? "btn-primary" : "btn-amber"} rh-touch-btn" data-rh-cmd="TOGGLE_INTERMISSION">
            ${intermissionOn ? "▶️ استئناف اللعب وإغلاق الاستراحة" : "☕ تفعيل شاشة الاستراحة الآن"}
          </button>
        </section>

        <section class="rh-card">
          <div class="rh-card-head"><span>⚖️ التحكم التحكيمي السريع</span></div>
          ${
            teams.length === 0
              ? `<p class="rh-alert-desc">ستظهر أزرار تحكيم الفرق فور بدء الجولة.</p>`
              : teams
                  .map(
                    (t, idx) => `
                  <div class="rh-ref-team">
                    <div class="rh-ref-team-name">
                      <span class="team-badge-dot team-${idx + 1}-dot"></span>
                      <strong>${escapeHtml(t.name)}</strong>
                      <span>(${Number(t.score) || 0})</span>
                    </div>
                    <div class="rh-btn-row rh-cols-3">
                      <button type="button" class="btn btn-steal-win rh-touch-btn" data-rh-cmd="REFEREE_ACTION" data-payload='{"teamIdx":${idx},"delta":100}'>+100</button>
                      <button type="button" class="btn btn-danger-outline rh-touch-btn" data-rh-cmd="REFEREE_ACTION" data-payload='{"teamIdx":${idx},"delta":-100}'>-100</button>
                      <button type="button" class="btn btn-secondary rh-touch-btn" data-rh-cmd="REFEREE_ACTION" data-payload='{"teamIdx":${idx},"setTurn":true}'>🎯 الدور</button>
                    </div>
                  </div>
                `
                  )
                  .join("")
          }
        </section>
      `;
    }

    _bindDynamicButtons(container) {
      container.querySelectorAll("[data-rh-cmd]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cmd = btn.dataset.rhCmd;
          let payload = {};
          if (btn.dataset.payload) {
            try { payload = JSON.parse(btn.dataset.payload); } catch (_e) {}
          }
          this._sendCmd(cmd, payload);
        });
      });

      container.querySelectorAll("[data-open-cell]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const [catIdx, colKey, slotIdx] = btn.dataset.openCell.split(":");
          this._sendCmd("OPEN_CELL", {
            catIdx: Number(catIdx),
            colKey,
            slotIdx: Number(slotIdx)
          });
        });
      });

      const ddInput = document.getElementById("rh-dd-wager-input");
      const ddLock = document.getElementById("rh-btn-dd-lock");
      if (ddInput) {
        ddInput.addEventListener("input", () => {
          this.wagerDraft = ddInput.value;
        });
      }
      if (ddLock) {
        ddLock.addEventListener("click", () => {
          const val = Number(ddInput ? ddInput.value : 400);
          this._sendCmd("SET_DAILY_DOUBLE_WAGER", { wager: val });
        });
      }
    }
  }

  window.SeenJeemRemoteHostView = new RemoteHostController();
})();
