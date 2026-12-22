/**
 * واجهة هاتف اللاعب لطور «تحدي الجمهور» (?mode=feud-player&room=XXXX)
 * - انضمام فوري عبر رمز الغرفة (4 أحرف) + الاسم + اختيار الفريق (الفريق 1 أو الفريق 2)
 * - في مرحلة المواجهة (Face-Off): يتحول الموبايل إلى زر جرس ضخم (BUZZ!) يعمل عبر Firebase runTransaction
 * - في لوحة اللعب: عرض لحظي للنقاط ونقاط الجولة والـ Spotlight والإجابات المكشوفة فقط (بدون تسريب!)
 * - تنظيف تلقائي لمستمعي Firebase عند مغادرة الصفحة أو الخروج من الغرفة
 */
(function () {
  "use strict";

  const NAME_KEY = "feud-player-name-v1";
  const TEAM_KEY = "feud-player-team-v1";

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  class FamilyFeudPlayerView {
    constructor() {
      this.root = null;
      this.roomCode = "";
      this.playerName = this._loadPref(NAME_KEY, "");
      this.teamIdx = Number(this._loadPref(TEAM_KEY, "0")) === 1 ? 1 : 0;
      this.joined = false;
      this.connecting = false;
      this.connected = false;
      this.kicked = false;
      this.errorMessage = "";
      this.buzzPending = false;

      this.publicState = null;
      this.playersMap = {};
      this.buzzerWinner = null;
    }

    _loadPref(k, fallback) {
      try {
        const v = localStorage.getItem(k);
        return v !== null ? v : fallback;
      } catch (_err) {
        return fallback;
      }
    }

    _savePref(k, v) {
      try {
        localStorage.setItem(k, String(v));
      } catch (_err) {}
    }

    _safeVibrate(pattern) {
      if (window.TaaleelahHaptics && typeof window.TaaleelahHaptics.vibrate === "function") {
        window.TaaleelahHaptics.vibrate(pattern);
        return;
      }
      try {
        if (navigator && typeof navigator.vibrate === "function") navigator.vibrate(pattern);
      } catch (_err) {}
    }

    init() {
      this.root = document.getElementById("feud-player-root");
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
      const urlRoom = (params.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
      const urlName = (params.get("name") || "").trim().slice(0, 28);
      const urlTeam = params.get("team");
      if (urlRoom) this.roomCode = urlRoom;
      if (urlName) {
        this.playerName = urlName;
        this._savePref(NAME_KEY, urlName);
      }
      if (urlTeam === "0" || urlTeam === "1") {
        this.teamIdx = Number(urlTeam);
        this._savePref(TEAM_KEY, this.teamIdx);
      }

      window.addEventListener("pagehide", () => {
        if (window.SeenJeemFamilyFeudSync) window.SeenJeemFamilyFeudSync.disconnect();
      });

      this._render();

      // إذا فُتح الرابط برمز غرفة واسم جاهزين ننضم تلقائياً، وإلا نعرض شاشة اختيار الاسم والفريق مع قراءة أسماء الفريقين
      if (urlRoom.length === 4 && urlName) {
        this._connectAndJoin(urlRoom, urlName, this.teamIdx);
      }
    }

    async _connectAndJoin(roomCode, name, teamIdx) {
      const sync = window.SeenJeemFamilyFeudSync;
      if (!sync) return;
      const cleanCode = String(roomCode || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      const cleanName = String(name || "").trim().slice(0, 28);
      if (cleanCode.length !== 4) {
        this.errorMessage = "يرجى إدخال رمز الغرفة المكوّن من 4 أحرف إنجليزية.";
        this._render();
        return;
      }
      if (!cleanName) {
        this.errorMessage = "يرجى كتابة اسمك أولاً.";
        this._render();
        return;
      }

      this.roomCode = cleanCode;
      this.playerName = cleanName;
      this.teamIdx = Number(teamIdx) === 1 ? 1 : 0;
      this._savePref(NAME_KEY, cleanName);
      this._savePref(TEAM_KEY, this.teamIdx);
      this.connecting = true;
      this.errorMessage = "";
      this._render();

      try {
        await sync.joinRoom(cleanCode, {
          onPublicState: (st) => {
            this.publicState = st;
            this._render();
          },
          onPlayers: (map) => {
            this.playersMap = map || {};
            this._render();
          },
          onBuzzerWinner: (winner) => {
            this.buzzerWinner = winner;
            this.buzzPending = false;
            this._render();
          },
          onKicked: () => {
            this.kicked = true;
            sync.disconnect();
            this._render();
          },
          onConnectionState: (isConn) => {
            this.connected = isConn;
            this._render();
          }
        });

        const regRes = await sync.registerPlayer({ name: cleanName, team: this.teamIdx, teamIdx: this.teamIdx });
        if (!regRes.ok) {
          throw new Error(regRes.error || "تعذّر الانضمام للغرفة.");
        }
        this.joined = true;
        this.connecting = false;
        this._safeVibrate(35);
        this._render();
      } catch (err) {
        this.connecting = false;
        this.errorMessage = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر الاتصال بالغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر الاتصال بالغرفة حالياً، يرجى المحاولة مرة أخرى.";
        this._render();
      }
    }

    async _handleBuzzTap() {
      const sync = window.SeenJeemFamilyFeudSync;
      if (!sync || this.buzzPending || !this.publicState || this.publicState.phase !== "faceoff") return;
      if (this.publicState.buzzOpen === false) return;
      if (this.buzzerWinner && this.buzzerWinner.uid) return;

      this.buzzPending = true;
      if (window.TaaleelahHaptics) {
        window.TaaleelahHaptics.buzzer();
      } else {
        this._safeVibrate([25]);
      }
      this._render();

      const res = await sync.triggerBuzz({
        name: this.playerName,
        team: this.teamIdx,
        teamIdx: this.teamIdx,
        roundKey: this.publicState.roundKey || "",
        openedAt: Number(this.publicState.buzzOpenedAt) || 0
      });

      this.buzzPending = false;
      if (res && res.won) {
        if (window.TaaleelahHaptics) {
          window.TaaleelahHaptics.correct();
        } else {
          this._safeVibrate([20, 40, 35]);
        }
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playFeudBuzzer === "function") {
          window.SeenJeemAudio.playFeudBuzzer();
        } else if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playBuzzerWin === "function") {
          window.SeenJeemAudio.playBuzzerWin();
        }
      }
      this._render();
    }

    _leaveRoom() {
      if (window.SeenJeemFamilyFeudSync) {
        window.SeenJeemFamilyFeudSync.disconnect();
      }
      this.joined = false;
      this.publicState = null;
      this.buzzerWinner = null;
      this.playersMap = {};
      this._render();
    }

    _render() {
      if (!this.root) return;

      if (this.kicked) {
        this.root.innerHTML = `
          <div class="pl-shell pl-join-shell">
            <section class="pl-card pl-kicked-card">
              <div class="pl-kicked-icon">🚫</div>
              <h2 class="pl-kicked-title">تم إخراجك من الغرفة بواسطة المقدم</h2>
              <p class="pl-sub-note">يمكنك العودة للرئيسية أو الانضمام لغرفة جديدة.</p>
            </section>
          </div>
        `;
        return;
      }

      const pub = this.publicState;
      const teamNames = (pub && Array.isArray(pub.teamNames) && pub.teamNames.length >= 2)
        ? pub.teamNames
        : ["الفريق الأول", "الفريق الثاني"];

      if (!this.joined) {
        this.root.innerHTML = `
          <div class="pl-shell pl-join-shell">
            <header class="pl-join-hero">
              <div class="brand-badge"><span class="brand-dot"></span> تحدي الجمهور</div>
              <h1 class="pl-brand-title"><span class="brand-highlight">تحدي</span> الجمهور</h1>
            </header>
            <section class="pl-card">
              <label for="fp-room-input" class="pl-label">🔑 رمز الغرفة (4 أحرف):</label>
              <input type="text" id="fp-room-input" class="pl-room-input" maxlength="4" value="${escapeHtml(this.roomCode)}" placeholder="KMRV" autocomplete="off" autocapitalize="characters" />

              <label for="fp-name-input" class="pl-label">👤 اسمك:</label>
              <input type="text" id="fp-name-input" class="pl-room-input pl-label-input" maxlength="28" value="${escapeHtml(this.playerName)}" placeholder="اكتب اسمك..." autocomplete="off" />

              <div class="pl-label">👥 اختر فريقك:</div>
              <div class="fp-team-picker">
                <button type="button" class="btn btn-secondary fp-team-opt${this.teamIdx === 0 ? " active is-team-0" : ""}" data-fp-team="0">
                  🔵 ${escapeHtml(teamNames[0])}
                </button>
                <button type="button" class="btn btn-secondary fp-team-opt${this.teamIdx === 1 ? " active is-team-1" : ""}" data-fp-team="1">
                  🟠 ${escapeHtml(teamNames[1])}
                </button>
              </div>

              ${this.errorMessage ? `<p class="pl-error-note">⚠️ ${escapeHtml(this.errorMessage)}</p>` : ""}

              <button type="button" id="fp-btn-join" class="btn btn-primary pl-touch-btn pl-full-btn" ${this.connecting ? "disabled" : ""}>
                ${this.connecting ? "⏳ جاري الاتصال..." : "🔔 انضم إلى الغرفة الآن"}
              </button>
            </section>
          </div>
        `;

        this.root.querySelectorAll("[data-fp-team]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.teamIdx = Number(btn.dataset.fpTeam) === 1 ? 1 : 0;
            this._render();
          });
        });
        const joinBtn = document.getElementById("fp-btn-join");
        const roomInp = document.getElementById("fp-room-input");
        const nameInp = document.getElementById("fp-name-input");
        const doJoin = () => {
          const code = (roomInp ? roomInp.value : this.roomCode).trim().toUpperCase();
          const name = (nameInp ? nameInp.value : this.playerName).trim();
          this._connectAndJoin(code, name, this.teamIdx);
        };
        if (joinBtn) joinBtn.addEventListener("click", doJoin);
        if (nameInp) {
          nameInp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") doJoin();
          });
        }
        return;
      }

      const sync = window.SeenJeemFamilyFeudSync;
      const myUid = sync ? sync.getUid() : "";
      const phase = (pub && pub.phase) || "setup";
      const myTeamName = teamNames[this.teamIdx];
      let mainBody = "";

      if (phase === "setup") {
        const roster = Object.values(this.playersMap || {}).filter((p) => p && p.name);
        mainBody = `
          <section class="pl-card bp-center-card">
            <div class="bp-big-icon">🎤</div>
            <h2 class="pl-section-title">أهلاً يا ${escapeHtml(this.playerName)}!</h2>
            <p class="pl-sub-note">أنت في <strong>${this.teamIdx === 0 ? "🔵" : "🟠"} ${escapeHtml(myTeamName)}</strong> • الغرفة <strong>${escapeHtml(this.roomCode)}</strong></p>
            <p class="pl-sub-note">بانتظار المقدم لبدء الجولة الأولى...</p>
            <div class="bs-status-chips">
              ${roster
                .map((p) => {
                  const pTeam = p.teamIdx !== undefined ? Number(p.teamIdx) : Number(p.team);
                  return `<span class="bs-status-chip is-done">${pTeam === 0 ? "🔵" : "🟠"} ${escapeHtml(p.name)}</span>`;
                })
                .join("")}
            </div>
          </section>
        `;
      } else if (phase === "faceoff" || phase === "play_or_pass") {
        const winner = this.buzzerWinner || pub.buzzWinner;
        const hasWinner = Boolean(winner && winner.uid);
        const isLocked = hasWinner || pub.buzzOpen === false || phase === "play_or_pass";
        const iWon = Boolean(hasWinner && winner.uid === myUid);
        const winnerName = (winner && winner.name) || (pub.buzzWinner && pub.buzzWinner.name) || "";
        const rawWinnerTeam =
          winner && (winner.teamIdx !== undefined ? winner.teamIdx : winner.team);
        const winnerTeamIdx = rawWinnerTeam !== null && rawWinnerTeam !== undefined ? Number(rawWinnerTeam) : 0;
        const msStr = winner && winner.reactionMs != null ? ` (${winner.reactionMs}ms)` : "";

        mainBody = `
          <section class="pl-card fp-faceoff-card">
            <div class="ff-phase-tag">⚡ ${phase === "play_or_pass" ? "قرار اللعب أو التمرير" : "المواجهة"} — الجولة ${pub.roundNumber || 1} / ${pub.totalRounds || 4}${pub.multiplier > 1 ? ` (×${pub.multiplier}!)` : ""}</div>
            <h2 class="fp-question-title">${escapeHtml(pub.question || "")}</h2>
            ${
              !isLocked
                ? `
                  <button type="button" id="fp-big-buzz-btn" class="fp-big-buzz-btn${this.buzzPending ? " is-pending" : ""}" ${this.buzzPending ? "disabled" : ""}>
                    <span class="fp-buzz-emoji">🔔</span>
                    <strong>BUZZ!</strong>
                    <span>اضغط بأقصى سرعة!</span>
                  </button>
                `
                : iWon
                  ? `
                    <div class="fp-buzz-result is-win">
                      <div class="fp-buzz-res-ico">🎉</div>
                      <strong>أنت الأسرع!${escapeHtml(msStr)}</strong>
                      <span>قدّم إجابتك للمقدم الآن!</span>
                    </div>
                  `
                  : `
                    <div class="fp-buzz-result is-locked">
                      <div class="fp-buzz-res-ico">🔒</div>
                      <strong>تم قفل الجرس!</strong>
                      <span>${winnerName ? `سبقك ${escapeHtml(winnerName)} (${escapeHtml(teamNames[winnerTeamIdx])})${escapeHtml(msStr)}` : "الجرس مقفل حالياً"}</span>
                    </div>
                  `
            }
          </section>
        `;
      } else if (phase === "fast_money" && pub.fastMoney) {
        const fm = pub.fastMoney;
        const isReveal = fm.subPhase === "reveal";
        mainBody = `
          <section class="pl-card fp-board-mirror">
            <div class="ff-phase-tag">⚡ الجولة السريعة (Fast Money) • ⏱️ ${fm.timeLeft || 0}ث</div>
            <div class="fp-mini-scores">
              <div class="fp-mini-team is-team-0"><span>الفريق</span><strong>${escapeHtml(fm.teamName || "")}</strong></div>
              <div class="fp-mini-pot"><span>المجموع / ${fm.target || 200}</span><strong>${isReveal ? fm.visibleTotal || 0 : "—"}</strong></div>
            </div>
            ${fm.duplicateFlash ? `<div class="ff-steal-banner">🔁 إجابة مكررة! غيّر الإجابة فوراً!</div>` : ""}
            <div class="fp-answers-list">
              ${(fm.questions || [])
                .map((_q, idx) => {
                  const a1 = (fm.p1Answers || [])[idx] || {};
                  const a2 = (fm.p2Answers || [])[idx] || {};
                  const a1Str = a1.revealed
                    ? `${escapeHtml(a1.text || "—")} (${a1.points})`
                    : fm.subPhase === "p2"
                      ? "🙈 مخفية"
                      : a1.filled
                        ? escapeHtml(a1.text || "✓ مسجّلة")
                        : "••••";
                  const a2Str = a2.revealed
                    ? `${escapeHtml(a2.text || "—")} (${a2.points})`
                    : fm.subPhase === "p2" && a2.filled
                      ? escapeHtml(a2.text || "✓ مسجّلة")
                      : "••••";
                  return `
                    <div class="fp-ans-row${a1.revealed || a2.revealed ? " is-revealed" : ""}">
                      <span class="fp-ans-rank">${idx + 1}</span>
                      <span class="fp-ans-text">${a1Str} | ${a2Str}</span>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </section>
        `;
      } else if (phase === "board" || phase === "steal" || phase === "round_end") {
        const answers = Array.isArray(pub.answers) ? pub.answers : [];
        const scores = Array.isArray(pub.scores) ? pub.scores : [0, 0];
        const spotTeam = phase === "steal" ? pub.stealTeamIdx : pub.activeTeamIdx;
        let turnBannerHtml = "";
        if (phase === "board" && spotTeam === this.teamIdx) {
          turnBannerHtml = `<div class="fp-turn-banner is-my-turn" role="status">🔦 الدور على فريقك الآن — تشاوروا وجاوبوا!</div>`;
        } else if (phase === "steal" && pub.stealTeamIdx === this.teamIdx) {
          turnBannerHtml = `<div class="fp-turn-banner is-steal-turn" role="status">⚡ فرصة السرقة لفريقك الآن!</div>`;
        } else if (phase === "board" || phase === "steal") {
          turnBannerHtml = `<div class="fp-turn-banner is-opponent-turn" role="status">👀 دور الفريق الخصم — استعدوا للسرقة</div>`;
        } else if (phase === "round_end" && pub.awardedToTeam !== null && pub.awardedToTeam !== undefined) {
          turnBannerHtml = `<div class="fp-turn-banner is-round-end" role="status">🏆 ذهبت نقاط الجولة إلى «${escapeHtml(teamNames[pub.awardedToTeam] || "")}»!</div>`;
        }
        mainBody = `
          <section class="pl-card fp-board-mirror">
            ${turnBannerHtml}
            <div class="fp-mini-scores">
              <div class="fp-mini-team is-team-0${spotTeam === 0 ? " is-active" : ""}"><span>🔵 ${escapeHtml(teamNames[0])}</span><strong>${scores[0]}</strong></div>
              <div class="fp-mini-pot"><span>النقاط</span><strong>${pub.roundPot || 0}</strong></div>
              <div class="fp-mini-team is-team-1${spotTeam === 1 ? " is-active" : ""}"><span>🟠 ${escapeHtml(teamNames[1])}</span><strong>${scores[1]}</strong></div>
            </div>
            <h3 class="fp-question-title is-sm">${escapeHtml(pub.question || "")}</h3>
            ${phase === "steal" ? `<div class="ff-steal-banner">⚡ فرصة السرقة لـ «${escapeHtml(teamNames[pub.stealTeamIdx] || "")}»!</div>` : ""}
            <div class="ff-strikes-strip is-compact">
              ${[0, 1, 2].map((i) => `<span class="ff-strike-slot${i < (pub.strikes || 0) ? " is-hit" : ""}">✕</span>`).join("")}
            </div>
            <div class="fp-answers-list">
              ${answers
                .map(
                  (a) => `
                <div class="fp-ans-row${a.revealed ? " is-revealed" : ""}">
                  <span class="fp-ans-rank">${a.rank}</span>
                  <span class="fp-ans-text">${a.revealed ? escapeHtml(a.text || "") : "••••••••••"}</span>
                  <span class="fp-ans-pts">${a.revealed ? a.points * (pub.multiplier || 1) : "?"}</span>
                </div>
              `
                )
                .join("")}
            </div>
          </section>
        `;
      } else if (phase === "game_over") {
        const scores = Array.isArray(pub.scores) ? pub.scores : [0, 0];
        const isDraw = scores[0] === scores[1];
        const winIdx = scores[0] >= scores[1] ? 0 : 1;
        mainBody = `
          <section class="pl-card bp-center-card">
            <div class="bp-big-icon">🏆</div>
            <h2 class="pl-section-title">${isDraw ? "تعادل مثير!" : `الفائز: ${escapeHtml(teamNames[winIdx])}!`}</h2>
            <div class="fp-mini-scores">
              <div class="fp-mini-team is-team-0"><span>🔵 ${escapeHtml(teamNames[0])}</span><strong>${scores[0]}</strong></div>
              <div class="fp-mini-team is-team-1"><span>🟠 ${escapeHtml(teamNames[1])}</span><strong>${scores[1]}</strong></div>
            </div>
          </section>
        `;
      }

      this.root.innerHTML = `
        <div class="pl-shell">
          <header class="pl-topbar">
            <div class="pl-topbar-team">
              <span class="brand-dot"></span>
              <strong class="pl-team-title">${this.teamIdx === 0 ? "🔵" : "🟠"} ${escapeHtml(this.playerName)}</strong>
              <span class="pl-team-score">${escapeHtml(this.roomCode)}</span>
            </div>
            <div class="pl-topbar-right">
              <span class="rh-conn-pill ${this.connected ? "is-online" : "is-reconnecting"}">
                ${this.connected ? "🟢 متصل" : "🟡 يعيد الاتصال"}
              </span>
              <button type="button" id="fp-btn-leave" class="btn btn-ghost btn-xxs">خروج</button>
            </div>
          </header>
          <main class="pl-main">${mainBody}</main>
        </div>
      `;

      const buzzBtn = document.getElementById("fp-big-buzz-btn");
      if (buzzBtn) {
        buzzBtn.addEventListener("click", () => this._handleBuzzTap());
      }
      const leaveBtn = document.getElementById("fp-btn-leave");
      if (leaveBtn) {
        leaveBtn.addEventListener("click", () => this._leaveRoom());
      }
    }
  }

  window.SeenJeemFamilyFeudPlayerView = new FamilyFeudPlayerView();
})();
