/**
 * محاكي الاختبار الفردي الخاص بالأدمن فقط — «تعليلة TV» (Admin-Only Solo Simulator)
 * ----------------------------------------------------------------------------------
 * - محمي 100% بصلاحية الأدمن (`window.SeenJeemAdminConfig.isCurrentUserAdmin()`)
 * - يُحمّل بالتحميل الكسول (`admin:tv-simulator`) عند طلب الأدمن فقط، ولا يُحمّل أبداً للمستخدمين العاديين
 * - يتيح اختبار جميع ألعاب وميزات تعليلة TV بمفردك (المافيا، مين برا السالفة، سين جيم، تحدي الجمهور،
 *   من غير كلام، الجرس، التفاعلات الحية، وبطاقة التتويج 9:16) بدون أي هواتف إضافية
 * - يحافظ على عزل الأسرار 100% (Zero-Leak): شاشة التلفزيون (#ttv-stage-mount) لا تتسرب لها أي أسرار أبداً،
 *   بينما تظهر معاينة شاشة البوت حصراً داخل لوحة المحاكي العائمة (#tv-sim-drawer) الخاصة بالأدمن.
 */
(function () {
  "use strict";

  const BOT_PLAYER_NAMES = [
    "أحمد",
    "سارة",
    "عمر",
    "ليان",
    "زيد",
    "ريم",
    "طارق",
    "ندى",
    "خالد",
    "دانا",
    "فيصل",
    "مريم",
    "يوسف",
    "نور"
  ];

  const BOT_AUDIENCE_NAMES = ["ماجد", "شهد", "باسل", "لمى", "حمزة", "جود", "راكان", "سلمى"];

  const WAVE_REACTIONS = [
    { content: "🔥", type: "emoji" },
    { content: "😂", type: "emoji" },
    { content: "كفو!", type: "phrase" },
    { content: "👏", type: "emoji" },
    { content: "يا ساتر!", type: "phrase" }
  ];

  const SIM_GAMES = [
    { id: "mafia", label: "🕶️ المافيا" },
    { id: "out_of_loop", label: "🕵️ مين برا السالفة" },
    { id: "trivia", label: "🧠 سين جيم" },
    { id: "audience", label: "🔥 تحدي الجمهور" },
    { id: "charades", label: "🎭 من غير كلام" }
  ];

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function randomId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function pickRandom(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function isAdminAuthorized() {
    try {
      if (typeof window === "undefined") return false;
      if (
        window.SeenJeemAdminConfig &&
        typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.SeenJeemAdminConfig.isCurrentUserAdmin()
      ) {
        return true;
      }
      if (
        window.parent &&
        window.parent !== window &&
        window.parent.SeenJeemAdminConfig &&
        typeof window.parent.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
        window.parent.SeenJeemAdminConfig.isCurrentUserAdmin()
      ) {
        return true;
      }
      return false;
    } catch (_err) {
      return false;
    }
  }

  class TaaleelahTvAdminSimulator {
    constructor() {
      this._open = false;
      this._headless = false;
      this._headlessListeners = new Set();
      this._collapsed = false;
      this._rootEl = null;
      this._roomUnsub = null;
      this._room = null;
      this._busy = false;
      this._statusMsg = "";
      this._statusKind = "info";

      // إعدادات المحاكي
      this._autoPlay = false;
      this._selectedGame = "mafia";
      this._mafiaSilencer = true;
      this._mafiaDoctor = true;
      this._mafiaDetective = true;
      this._previewPlayerId = "__host__";
      this._previewPeeking = false;
      this._secretsCache = {};
      this._secretsRoundId = "";
      this._secretsLoading = false;

      // مؤقتات البوتات التلقائية (منع التكرار)
      this._botTimers = new Map();
      this._scheduledBotKeys = new Set();
      this._lastRenderedSig = "";
      this._autoBotTimingMs = { min: 1500, max: 2300 };
    }

    isOpen() {
      return Boolean(this._open && isAdminAuthorized());
    }

    /** للتحكم بسرعة استجابة البوتات عند الحاجة (مع الإبقاء على التوقيت الواقعي افتراضياً) */
    setBotDelayRange(minMs, maxMs) {
      if (!isAdminAuthorized()) return;
      const mn = Math.max(150, Number(minMs) || 1500);
      const mx = Math.max(mn, Number(maxMs) || 2300);
      this._autoBotTimingMs = { min: mn, max: mx };
    }

    _getBotDelayMs() {
      const { min, max } = this._autoBotTimingMs;
      return Math.round(min + Math.random() * Math.max(0, max - min));
    }

    _setStatus(msg, kind = "info") {
      this._statusMsg = String(msg || "");
      this._statusKind = kind || "info";
      this._render(true);
    }

    async attachHeadless({ onChange = null } = {}) {
      if (!isAdminAuthorized()) return false;
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return false;
      this._open = true;
      this._headless = true;
      if (typeof onChange === "function") this._headlessListeners.add(onChange);
      if (typeof sync.enableAdminSimulatorHostMode === "function") {
        await sync.enableAdminSimulatorHostMode({ claimHostUid: sync._role === "tv" });
      }
      this._room = sync._lastRoomData || null;
      if (!this._roomUnsub && typeof sync.onSimRoomUpdate === "function") {
        this._roomUnsub = sync.onSimRoomUpdate((snapshot) => {
          if (!isAdminAuthorized()) {
            this.close();
            return;
          }
          this._room = snapshot;
          this._onRoomSnapshotChanged(snapshot);
        });
      }
      this._syncSecretsIfNeeded(this._room).catch(() => {});
      this._scheduleAutoBotsIfNeeded(this._room);
      this._emitHeadlessChange();
      return true;
    }

    _emitHeadlessChange() {
      if (this._headlessListeners.size === 0) return;
      this._headlessListeners.forEach((cb) => {
        try {
          cb();
        } catch (_e) {}
      });
    }

    async open() {
      if (!isAdminAuthorized()) {
        this.close();
        return false;
      }
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return false;

      this._open = true;
      this._headless = false;
      this._collapsed = false;

      if (typeof sync.enableAdminSimulatorHostMode === "function") {
        await sync.enableAdminSimulatorHostMode({ claimHostUid: sync._role === "tv" });
      }

      this._room = sync._lastRoomData || null;
      if (!this._roomUnsub && typeof sync.onSimRoomUpdate === "function") {
        this._roomUnsub = sync.onSimRoomUpdate((snapshot) => {
          if (!isAdminAuthorized()) {
            this.close();
            return;
          }
          this._room = snapshot;
          this._onRoomSnapshotChanged(snapshot);
        });
      }

      this._ensureDrawerEl();
      this._syncSecretsIfNeeded(this._room).catch(() => {});
      this._render(true);
      this._scheduleAutoBotsIfNeeded(this._room);
      return true;
    }

    toggle() {
      if (!isAdminAuthorized()) {
        this.close();
        return false;
      }
      if (this._open) {
        this.close();
        return false;
      }
      return this.open();
    }

    close() {
      this._open = false;
      this._headless = false;
      this._headlessListeners.clear();
      this._autoPlay = false;
      this._clearAllBotTimers();
      if (this._roomUnsub) {
        try {
          this._roomUnsub();
        } catch (_e) {}
        this._roomUnsub = null;
      }
      if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.disableAdminSimulatorHostMode === "function") {
        window.TaaleelahTvRoomSync.disableAdminSimulatorHostMode();
      }
      if (this._rootEl && this._rootEl.parentNode) {
        this._rootEl.parentNode.removeChild(this._rootEl);
      }
      this._rootEl = null;
      this._lastRenderedSig = "";
    }

    _clearAllBotTimers() {
      this._botTimers.forEach((t) => clearTimeout(t));
      this._botTimers.clear();
      this._scheduledBotKeys.clear();
    }

    _scheduleBotTask(key, delayMs, fn) {
      if (!this._open || !this._autoPlay || !isAdminAuthorized()) return;
      if (this._scheduledBotKeys.has(key)) return;
      this._scheduledBotKeys.add(key);
      const timer = setTimeout(() => {
        this._botTimers.delete(key);
        if (!this._open || !this._autoPlay || !isAdminAuthorized()) return;
        Promise.resolve()
          .then(fn)
          .catch((err) => {
            try {
              console.warn("[TaaleelahTvAdminSimulator] bot task failed:", key, err);
            } catch (_e) {}
          });
      }, Math.max(120, Number(delayMs) || 1500));
      this._botTimers.set(key, timer);
    }

    _getPlayersList(room) {
      const r = room || this._room;
      const map = (r && r.players) || {};
      const hostId = (r && r.meta && r.meta.hostId) || "";
      return Object.keys(map)
        .map((id) => ({
          id,
          ...map[id],
          isHost: id === hostId || Boolean(map[id] && map[id].isHost)
        }))
        .filter((p) => p && p.name)
        .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0));
    }

    _getBotPlayers(room) {
      return this._getPlayersList(room).filter((p) => Boolean(p.isBot) && p.role !== "audience" && p.online !== false);
    }

    _getActivePlayers(room) {
      return this._getPlayersList(room).filter((p) => p.role !== "audience" && p.online !== false);
    }

    async _ensureHostClaimed() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode() || !isAdminAuthorized()) return false;
      if (typeof sync.enableAdminSimulatorHostMode === "function") {
        await sync.enableAdminSimulatorHostMode({ claimHostUid: sync._role === "tv" });
      }
      return true;
    }

    async _syncSecretsIfNeeded(room, { force = false } = {}) {
      if (!isAdminAuthorized()) return {};
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode()) return {};
      const pub = room && room.partyGame && room.partyGame.public;
      if (!pub || !pub.roundId) {
        this._secretsCache = {};
        this._secretsRoundId = "";
        return {};
      }
      if (!force && this._secretsRoundId === pub.roundId && Object.keys(this._secretsCache).length > 0) {
        return this._secretsCache;
      }
      if (this._secretsLoading && !force) return this._secretsCache;
      this._secretsLoading = true;
      try {
        const code = sync.getRoomCode();
        const val = await sync._withFallback(
          async ({ sdk, db }) => {
            const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, `tvRooms/${code}/partyGame/secrets`));
            return snap.exists() ? snap.val() || {} : {};
          },
          async (driver) => {
            return (await driver.get(`tvRooms/${code}/partyGame/secrets`)) || {};
          }
        );
        this._secretsCache = val || {};
        this._secretsRoundId = pub.roundId;
        this._render(true);
        return this._secretsCache;
      } catch (_err) {
        return this._secretsCache;
      } finally {
        this._secretsLoading = false;
      }
    }

    _onRoomSnapshotChanged(snapshot) {
      if (!this._open || !isAdminAuthorized()) return;
      const pub = snapshot && snapshot.partyGame && snapshot.partyGame.public;
      if (pub && pub.roundId) {
        const needRefresh =
          this._secretsRoundId !== pub.roundId ||
          (pub.gameType === "mafia" && pub.nightStep === "detective_turn") ||
          pub.gameType === "charades";
        if (needRefresh) {
          this._syncSecretsIfNeeded(snapshot, { force: pub.gameType === "charades" || pub.nightStep === "detective_turn" })
            .then(() => this._scheduleAutoBotsIfNeeded(snapshot))
            .catch(() => {});
        }
      } else {
        this._secretsCache = {};
        this._secretsRoundId = "";
      }
      this._render(false);
      this._scheduleAutoBotsIfNeeded(snapshot);
    }

    /* =========================================================================
       1) إضافة بوتات + انضمام الأدمن + مسح البوتات
       ========================================================================= */
    async addBots({ count = 4, role = "player" } = {}) {
      if (!isAdminAuthorized() || this._busy) return false;
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode()) {
        this._setStatus("بانتظار إنشاء الغرفة أولاً...", "warn");
        return false;
      }
      this._busy = true;
      this._render(true);
      try {
        await this._ensureHostClaimed();
        const code = sync.getRoomCode();
        const existing = this._getPlayersList(sync._lastRoomData);
        const usedNames = new Set(existing.map((p) => String(p.name || "").trim()));
        const isAud = role === "audience";
        const pool = isAud ? BOT_AUDIENCE_NAMES : BOT_PLAYER_NAMES;
        const existingA = existing.filter((p) => p.role !== "audience" && p.team === "A").length;
        const existingB = existing.filter((p) => p.role !== "audience" && p.team === "B").length;
        let countA = existingA;
        let countB = existingB;

        const now = sync.getServerNow();
        const uid = sync._uid || "tv_sim_admin";
        const patch = {};
        let added = 0;

        for (let i = 0; i < count; i++) {
          let chosenName = pool.find((n) => !usedNames.has(n));
          if (!chosenName) {
            const base = pool[i % pool.length];
            let suffix = 2;
            while (usedNames.has(`${base} ${suffix}`)) suffix += 1;
            chosenName = `${base} ${suffix}`;
          }
          usedNames.add(chosenName);

          let team = "audience";
          if (!isAud) {
            if (countA <= countB) {
              team = "A";
              countA += 1;
            } else {
              team = "B";
              countB += 1;
            }
          }

          const botId = randomId(isAud ? "bot_aud" : "bot_p");
          patch[`tvRooms/${code}/players/${botId}`] = {
            id: botId,
            uid,
            name: chosenName,
            team,
            role: isAud ? "audience" : "player",
            isHost: false,
            isBot: true,
            online: true,
            joinedAt: now + i * 15,
            lastSeen: now + i * 15,
            lastReactionAt: 0,
            stats: {
              buzzWins: 0,
              fastestReactionMs: null,
              reactionsCount: 0,
              correctAnswers: 0
            }
          };
          added += 1;
        }

        // إذا لم يكن هناك hostId بعد على شاشة التلفزيون، نثبت hostUid للأدمن حتى يظل التحكم كاملاً
        const curMeta = (sync._lastRoomData && sync._lastRoomData.meta) || {};
        if (!curMeta.hostUid) {
          patch[`tvRooms/${code}/meta/hostUid`] = uid;
        }
        patch[`tvRooms/${code}/meta/updatedAt`] = now;

        await sync._withFallback(
          async ({ sdk, db }) => {
            await sdk.dbMod.update(sdk.dbMod.ref(db), patch);
          },
          async (driver) => {
            for (const fullPath of Object.keys(patch)) {
              await driver.set(fullPath, patch[fullPath]);
            }
          }
        );

        this._setStatus(
          isAud ? `✅ تمت إضافة ${added} من الجمهور الوهمي!` : `✅ تمت إضافة ${added} لاعبين وهميين بنجاح!`,
          "success"
        );
        return true;
      } catch (err) {
        this._setStatus(`⚠️ تعذّرت إضافة البوتات: ${(err && err.message) || ""}`, "error");
        return false;
      } finally {
        this._busy = false;
        this._render(true);
      }
    }

    async joinAdminParticipant({ asPlayer = false } = {}) {
      if (!isAdminAuthorized() || this._busy) return false;
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode()) return false;
      this._busy = true;
      this._render(true);
      try {
        await this._ensureHostClaimed();
        const code = sync.getRoomCode();
        const now = sync.getServerNow();
        const uid = sync._uid || "tv_sim_admin";
        const existing = this._getPlayersList(sync._lastRoomData);
        const alreadyAdminPlayer = existing.find((p) => p.isAdminSimPlayer);

        if (!asPlayer) {
          // وضع المُقدّم فقط (تحكم كامل بدون حجز مقعد لاعب في المافيا)
          const updates = {};
          updates[`tvRooms/${code}/meta/hostId`] = alreadyAdminPlayer ? alreadyAdminPlayer.id : "sim_host_admin";
          updates[`tvRooms/${code}/meta/hostUid`] = uid;
          updates[`tvRooms/${code}/meta/updatedAt`] = now;
          await sync._withFallback(
            async ({ sdk, db }) => {
              await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
            },
            async (driver) => {
              await driver.update(`tvRooms/${code}/meta`, {
                hostId: alreadyAdminPlayer ? alreadyAdminPlayer.id : "sim_host_admin",
                hostUid: uid,
                updatedAt: now
              });
            }
          );
          this._previewPlayerId = "__host__";
          this._setStatus("👑 تم تفعيل دورك كمُقدّم (Host) للغرفة!", "success");
          return true;
        }

        const adminId = alreadyAdminPlayer ? alreadyAdminPlayer.id : "sim_admin_player";
        const adminName =
          (window.SeenJeemCloudSync &&
            window.SeenJeemCloudSync.getState &&
            window.SeenJeemCloudSync.getState().user &&
            window.SeenJeemCloudSync.getState().user.displayName) ||
          "الأدمن";
        const cleanName = String(adminName || "الأدمن").trim().slice(0, 20);
        const rec = {
          id: adminId,
          uid,
          name: cleanName,
          team: "A",
          role: "player",
          isHost: true,
          isBot: false,
          isAdminSimPlayer: true,
          online: true,
          joinedAt: now,
          lastSeen: now,
          lastReactionAt: 0,
          stats: {
            buzzWins: 0,
            fastestReactionMs: null,
            reactionsCount: 0,
            correctAnswers: 0
          }
        };

        await sync._withFallback(
          async ({ sdk, db }) => {
            const updates = {};
            updates[`tvRooms/${code}/players/${adminId}`] = rec;
            updates[`tvRooms/${code}/meta/hostId`] = adminId;
            updates[`tvRooms/${code}/meta/hostUid`] = uid;
            updates[`tvRooms/${code}/meta/updatedAt`] = now;
            await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
          },
          async (driver) => {
            await driver.set(`tvRooms/${code}/players/${adminId}`, rec);
            await driver.update(`tvRooms/${code}/meta`, { hostId: adminId, hostUid: uid, updatedAt: now });
          }
        );
        this._previewPlayerId = adminId;
        this._setStatus(`🎮 انضممت كلاعب ومُقدّم باسم «${cleanName}»!`, "success");
        return true;
      } catch (err) {
        this._setStatus(`⚠️ ${(err && err.message) || "تعذّر الانضمام"}`, "error");
        return false;
      } finally {
        this._busy = false;
        this._render(true);
      }
    }

    async clearBotsAndReset() {
      if (!isAdminAuthorized() || this._busy) return false;
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode()) return false;
      this._busy = true;
      this._autoPlay = false;
      this._clearAllBotTimers();
      this._render(true);
      try {
        await this._ensureHostClaimed();
        const code = sync.getRoomCode();
        const players = this._getPlayersList(sync._lastRoomData);
        const toRemove = players.filter((p) => p.isBot || p.isAdminSimPlayer);
        const now = sync.getServerNow();
        const remainingHumans = players.filter((p) => !p.isBot && !p.isAdminSimPlayer && p.role !== "audience");
        const nextHost = remainingHumans[0] || null;

        await sync._withFallback(
          async ({ sdk, db }) => {
            const updates = {};
            toRemove.forEach((p) => {
              updates[`tvRooms/${code}/players/${p.id}`] = null;
            });
            updates[`tvRooms/${code}/partyGame`] = null;
            updates[`tvRooms/${code}/reactions`] = null;
            updates[`tvRooms/${code}/buzzer`] = {
              roundId: null,
              open: false,
              locked: false,
              winnerId: null,
              winnerName: null,
              winnerTeam: null,
              pressedAtServer: null,
              openedAtServer: null,
              blockedPlayerIds: {}
            };
            updates[`tvRooms/${code}/meta/status`] = "lobby";
            updates[`tvRooms/${code}/meta/updatedAt`] = now;
            if (nextHost) {
              updates[`tvRooms/${code}/meta/hostId`] = nextHost.id;
              updates[`tvRooms/${code}/meta/hostUid`] = nextHost.uid || nextHost.id;
            } else {
              updates[`tvRooms/${code}/meta/hostId`] = null;
              updates[`tvRooms/${code}/meta/hostUid`] = sync._uid || null;
            }
            await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
          },
          async (driver) => {
            for (const p of toRemove) {
              await driver.set(`tvRooms/${code}/players/${p.id}`, null);
            }
            await driver.set(`tvRooms/${code}/partyGame`, null);
            await driver.set(`tvRooms/${code}/reactions`, {});
            await driver.set(`tvRooms/${code}/buzzer`, {
              roundId: null,
              open: false,
              locked: false,
              winnerId: null,
              winnerName: null,
              winnerTeam: null,
              pressedAtServer: null,
              openedAtServer: null,
              blockedPlayerIds: {}
            });
            await driver.update(`tvRooms/${code}/meta`, {
              status: "lobby",
              hostId: nextHost ? nextHost.id : null,
              hostUid: nextHost ? nextHost.uid || nextHost.id : sync._uid || null,
              updatedAt: now
            });
          }
        );

        this._secretsCache = {};
        this._secretsRoundId = "";
        this._previewPlayerId = "__host__";
        this._previewPeeking = false;
        this._setStatus(`🧹 تم مسح ${toRemove.length} بوت وتصفير الغرفة بنجاح!`, "success");
        return true;
      } catch (err) {
        this._setStatus(`⚠️ ${(err && err.message) || "تعذّر تصفير الغرفة"}`, "error");
        return false;
      } finally {
        this._busy = false;
        this._render(true);
      }
    }

    /* =========================================================================
       2) أزرار الاختبار اللحظية: الجرس + موجة التفاعلات الحية
       ========================================================================= */
    async triggerBotBuzz() {
      if (!isAdminAuthorized()) return { won: false, reason: "unauthorized" };
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode()) return { won: false, reason: "no_room" };
      await this._ensureHostClaimed();

      const room = sync._lastRoomData || {};
      const buzzer = room.buzzer || {};
      const blocked = buzzer.blockedPlayerIds || {};
      const bots = this._getBotPlayers(room).filter((b) => !blocked[b.id]);
      const candidates = bots.length > 0 ? bots : this._getActivePlayers(room).filter((p) => !blocked[p.id]);
      if (candidates.length === 0) {
        this._setStatus("⚠️ أضف لاعبين وهميين أولاً لتجربة الجرس!", "warn");
        return { won: false, reason: "no_bots" };
      }

      // إذا لم يكن الجرس مفتوحاً بعد (مثلاً قبل فتحه يدوياً)، نفتحه أولاً ثم نكبس فوراً عبر runTransaction
      if (!buzzer.open || buzzer.locked) {
        await sync.setBuzzerOpen(true);
      }

      const chosen = pickRandom(candidates);
      const latestRoundId =
        (sync._lastRoomData && sync._lastRoomData.state && sync._lastRoomData.state.roundId) ||
        (sync._lastRoomData && sync._lastRoomData.buzzer && sync._lastRoomData.buzzer.roundId) ||
        null;

      const res = await sync.pressBuzzer({
        playerId: chosen.id,
        playerName: chosen.name,
        playerTeam: chosen.team === "B" ? "B" : "A",
        roundId: latestRoundId
      });

      if (res && res.won) {
        this._setStatus(`⚡ كبس «${chosen.name}» الجرس بنجاح عبر runTransaction!`, "success");
      } else {
        this._setStatus(`🔔 نتيجة الجرس: ${(res && res.reason) || "مغلق"}`, "warn");
      }
      return res;
    }

    async triggerReactionWave() {
      if (!isAdminAuthorized()) return false;
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode()) return false;
      await this._ensureHostClaimed();

      const code = sync.getRoomCode();
      const all = this._getPlayersList(sync._lastRoomData);
      const bots = all.filter((p) => p.isBot);
      const senders =
        bots.length > 0
          ? bots
          : all.length > 0
            ? all
            : [{ id: "sim_aud_wave", name: "جمهور تجريبي", role: "audience" }];

      const uid = sync._uid || "tv_sim_admin";
      this._setStatus("🔥 جاري إرسال موجة تفاعلات حية إلى شاشة التلفزيون...", "info");

      for (let i = 0; i < WAVE_REACTIONS.length; i++) {
        const item = WAVE_REACTIONS[i];
        const sender = senders[i % senders.length];
        const rxId = randomId("rx_sim");
        const nowServer = sync.getServerNow();
        const rxObj = {
          id: rxId,
          senderId: sender.id,
          uid,
          senderName: String(sender.name || "لاعب").slice(0, 28),
          senderRole: sender.role === "audience" ? "audience" : "player",
          type: item.type,
          content: item.content,
          ts: nowServer
        };

        setTimeout(() => {
          if (!isAdminAuthorized() || !sync.getRoomCode()) return;
          sync
            ._withFallback(
              async ({ sdk, db }) => {
                await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${code}/reactions/${rxId}`), {
                  ...rxObj,
                  ts: sdk.dbMod.serverTimestamp()
                });
              },
              async (driver) => {
                await driver.set(`tvRooms/${code}/reactions/${rxId}`, rxObj);
              }
            )
            .catch(() => {});
        }, i * 240);
      }
      return true;
    }

    /* =========================================================================
       3) إرسال إجراءات البوتات (جاهز / ليل المافيا / التصويت / التخمين / من غير كلام)
       ========================================================================= */
    async _submitBotReady(botId) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode() || !botId || !isAdminAuthorized()) return;
      const code = sync.getRoomCode();
      await sync._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${code}/partyGame/public/readyPlayerIds/${botId}`), true);
        },
        async (driver) => {
          await driver.set(`tvRooms/${code}/partyGame/public/readyPlayerIds/${botId}`, true);
        }
      );
    }

    async _submitBotAction({ botId, roundId, phase, actionPayload = {}, markVoted = false, markActed = false }) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync.getRoomCode() || !botId || !roundId || !phase || !isAdminAuthorized()) return false;
      const code = sync.getRoomCode();
      const now = sync.getServerNow();
      const rec = {
        ...actionPayload,
        playerId: botId,
        uid: sync._uid || "tv_sim_admin",
        ts: now
      };

      await sync._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${code}/partyGame/actions/${roundId}/${phase}/${botId}`), rec);
          if (markVoted) {
            await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${code}/partyGame/public/votedPlayerIds/${botId}`), true);
          }
          if (markActed) {
            await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${code}/partyGame/public/actedPlayerIds/${botId}`), true);
          }
        },
        async (driver) => {
          await driver.set(`tvRooms/${code}/partyGame/actions/${roundId}/${phase}/${botId}`, rec);
          if (markVoted) {
            await driver.set(`tvRooms/${code}/partyGame/public/votedPlayerIds/${botId}`, true);
          }
          if (markActed) {
            await driver.set(`tvRooms/${code}/partyGame/public/actedPlayerIds/${botId}`, true);
          }
        }
      );
      return true;
    }

    /* =========================================================================
       4) محرك البوتات التلقائي الذكي (Auto-Play Bots)
       ========================================================================= */
    setAutoPlay(enabled) {
      if (!isAdminAuthorized()) return false;
      this._autoPlay = Boolean(enabled);
      if (!this._autoPlay) {
        this._clearAllBotTimers();
        this._setStatus("⏸️ تم إيقاف التشغيل التلقائي للبوتات.", "info");
      } else {
        this._setStatus("🤖 البوتات التلقائية مفعّلة — ستتفاعل وتلعب الأدوار تلقائياً!", "success");
        this._scheduleAutoBotsIfNeeded(this._room);
      }
      return this._autoPlay;
    }

    _scheduleAutoBotsIfNeeded(room) {
      if (!this._open || !this._autoPlay || !isAdminAuthorized() || !room) return;
      const pub = room.partyGame && room.partyGame.public;
      if (!pub || !pub.roundId || !pub.gameType) return;

      const bots = this._getBotPlayers(room);
      if (bots.length === 0) return;
      const botIdSet = new Set(bots.map((b) => b.id));
      // في محاكي لوحة الإدارة المتكامل: نضمّ معرّف المُقدّم للعب التلقائي الاحتياطي أيضاً حتى لا تتوقف جولة الليل إذا كان الأدمن يراقب شاشة التلفزيون
      const sync = window.TaaleelahTvRoomSync;
      const selfHostId = this._headless && sync && typeof sync.getPlayerId === "function" ? sync.getPlayerId() : "";
      if (selfHostId) botIdSet.add(selfHostId);
      const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
      const aliveBotIds = aliveIds.filter((id) => botIdSet.has(id));
      const roundId = pub.roundId;

      // أ) شاشات كشف الأدوار / الكلمات -> الضغط على «جاهز ✅» تلقائياً
      if (pub.phase === "role_reveal" || pub.phase === "reveal") {
        const readyMap = pub.readyPlayerIds || {};
        aliveBotIds.forEach((botId, idx) => {
          if (readyMap[botId]) return;
          const key = `${roundId}:ready:${botId}`;
          const delay = Math.round(700 + idx * 280 + Math.random() * 450);
          this._scheduleBotTask(key, delay, () => this._submitBotReady(botId));
        });
        return;
      }

      // ب) لعبة المافيا: الأدوار الليلية المتسلسلة
      if (pub.gameType === "mafia" && pub.phase === "night" && pub.nightStepStage === "active") {
        const step = pub.nightStep;
        if (!step || step === "night_intro" || step === "night_awaiting_host") return;
        const nightNum = Number(pub.nightNumber) || 1;
        const isRoundOne = nightNum === 1;
        const actionPhase = pub.nightStepActionPhase || `night_${nightNum}_${step.replace("_turn", "")}`;
        const stepSeq = Number(pub.nightStepSeq) || 0;

        this._syncSecretsIfNeeded(room).then((secrets) => {
          if (!this._open || !this._autoPlay) return;
          const roleOf = (id) => (secrets[id] && secrets[id].role) || "citizen";
          const isMafiaSide = (id) => roleOf(id) === "mafia" || roleOf(id) === "silencer";

          if (step === "mafia_turn") {
            let actors = [];
            if (isRoundOne) {
              actors = aliveBotIds.filter((id) => isMafiaSide(id));
            } else {
              const regMafia = aliveBotIds.filter((id) => roleOf(id) === "mafia");
              actors = regMafia.length > 0 ? regMafia : aliveBotIds.filter((id) => roleOf(id) === "silencer");
            }
            const nonMafiaTargets = aliveIds.filter((id) => !isMafiaSide(id));
            const sharedVictim = nonMafiaTargets[0] || aliveIds[0];
            actors.forEach((botId, idx) => {
              const key = `${roundId}:n${nightNum}:s${stepSeq}:mafia:${botId}`;
              this._scheduleBotTask(key, this._getBotDelayMs() + idx * 250, () =>
                this._submitBotAction({
                  botId,
                  roundId,
                  phase: actionPhase,
                  actionPayload: isRoundOne
                    ? { actionType: "intro_ok", targetId: "none" }
                    : { actionType: "kill", targetId: sharedVictim },
                  markActed: false
                })
              );
            });
            return;
          }

          if (step === "silencer_turn") {
            const silBots = aliveBotIds.filter((id) => roleOf(id) === "silencer");
            silBots.forEach((botId) => {
              const lastSil = (secrets[botId] && secrets[botId].lastSilencedPlayerId) || null;
              const nonMafia = aliveIds.filter((id) => !isMafiaSide(id) && id !== lastSil);
              const fallback = aliveIds.filter((id) => !isMafiaSide(id));
              const targetId = pickRandom(nonMafia.length > 0 ? nonMafia : fallback);
              if (!targetId) return;
              const key = `${roundId}:n${nightNum}:s${stepSeq}:silencer:${botId}`;
              this._scheduleBotTask(key, this._getBotDelayMs(), () =>
                this._submitBotAction({
                  botId,
                  roundId,
                  phase: actionPhase,
                  actionPayload: { actionType: "silence", targetId },
                  markActed: false
                })
              );
            });
            return;
          }

          if (step === "doctor_turn") {
            const docBots = aliveBotIds.filter((id) => roleOf(id) === "doctor");
            docBots.forEach((botId) => {
              const targetId = pickRandom(aliveIds);
              if (!targetId) return;
              const key = `${roundId}:n${nightNum}:s${stepSeq}:doctor:${botId}`;
              this._scheduleBotTask(key, this._getBotDelayMs(), () =>
                this._submitBotAction({
                  botId,
                  roundId,
                  phase: actionPhase,
                  actionPayload: { actionType: "protect", targetId },
                  markActed: false
                })
              );
            });
            return;
          }

          if (step === "detective_turn") {
            const detBots = aliveBotIds.filter((id) => roleOf(id) === "detective");
            detBots.forEach((botId) => {
              const candidates = aliveIds.filter((id) => id !== botId);
              const targetId = pickRandom(candidates);
              if (!targetId) return;
              const key = `${roundId}:n${nightNum}:s${stepSeq}:detective:${botId}`;
              this._scheduleBotTask(key, this._getBotDelayMs(), async () => {
                await this._submitBotAction({
                  botId,
                  roundId,
                  phase: actionPhase,
                  actionPayload: { actionType: "inspect", targetId },
                  markActed: false
                });
                // انتظار قصير لقراءة نتيجة الفحص ثم إرسال التأكيد
                const ackKey = `${roundId}:n${nightNum}:s${stepSeq}:detective_ack:${botId}`;
                this._scheduleBotTask(ackKey, 1200, () =>
                  this._submitBotAction({
                    botId,
                    roundId,
                    phase: actionPhase,
                    actionPayload: { actionType: "inspect_ack", targetId, ack: true },
                    markActed: false
                  })
                );
              });
            });
          }
        });
        return;
      }

      // ج) لعبة المافيا: التصويت النهاري (بما في ذلك تصويت الإعادة)
      if (pub.gameType === "mafia" && pub.phase === "day_voting") {
        const nightNum = Number(pub.nightNumber) || 1;
        const revoteCount = Number(pub.revoteCount) || 0;
        const votePhase = `day_voting_${nightNum}_r${revoteCount}`;
        const votedMap = pub.votedPlayerIds || {};
        // نختار مرشحاً واضحاً لثلثي البوتات حتى يتشكل متّهم حقيقي لتجربة شاشة الدفاع (day_defense)
        const primarySuspect = aliveIds[aliveIds.length - 1] || aliveIds[0];

        aliveBotIds.forEach((botId, idx) => {
          if (votedMap[botId]) return;
          const others = aliveIds.filter((id) => id !== botId);
          if (others.length === 0) return;
          const chosenTarget =
            idx < Math.ceil(aliveBotIds.length * 0.7) && primarySuspect !== botId
              ? primarySuspect
              : pickRandom(others);
          const key = `${roundId}:${votePhase}:${botId}`;
          const delay = Math.round(900 + idx * 320 + Math.random() * 500);
          this._scheduleBotTask(key, delay, () =>
            this._submitBotAction({
              botId,
              roundId,
              phase: votePhase,
              actionPayload: { targetId: chosenTarget },
              markVoted: true
            })
          );
        });
        return;
      }

      // د) لعبة «مين برا السالفة»: التصويت السري + التخمين الأخير
      if (pub.gameType === "out_of_loop" && pub.phase === "voting") {
        const votedMap = pub.votedPlayerIds || {};
        aliveBotIds.forEach((botId, idx) => {
          if (votedMap[botId]) return;
          const others = aliveIds.filter((id) => id !== botId);
          const targetId = pickRandom(others);
          if (!targetId) return;
          const key = `${roundId}:ool_vote:${botId}`;
          this._scheduleBotTask(key, 900 + idx * 300, () =>
            this._submitBotAction({
              botId,
              roundId,
              phase: "voting",
              actionPayload: { targetId },
              markVoted: true
            })
          );
        });
        return;
      }

      if (pub.gameType === "out_of_loop" && pub.phase === "final_guess") {
        const exposedIds = Array.isArray(pub.exposedOutOfLoopIds) ? pub.exposedOutOfLoopIds : [];
        const oolBotId = exposedIds.find((id) => botIdSet.has(id));
        if (!oolBotId) return;
        this._syncSecretsIfNeeded(room).then((secrets) => {
          const sec = secrets[oolBotId];
          const opts = sec && Array.isArray(sec.guessOptions) ? sec.guessOptions : [];
          const pickedWord = pickRandom(opts);
          if (!pickedWord) return;
          const key = `${roundId}:ool_guess:${oolBotId}`;
          this._scheduleBotTask(key, this._getBotDelayMs(), () =>
            this._submitBotAction({
              botId: oolBotId,
              roundId,
              phase: "final_guess",
              actionPayload: { guessedWord: pickedWord },
              markActed: true
            })
          );
        });
      }
    }

    /* =========================================================================
       5) تشغيل الألعاب والتحكم السريع من داخل لوحة المحاكي (Solo Host Controls)
       ========================================================================= */
    async startSelectedGame() {
      if (!isAdminAuthorized() || this._busy) return false;
      const sync = window.TaaleelahTvRoomSync;
      const party = window.TaaleelahTvPartyGames;
      if (!sync || !sync.getRoomCode()) return false;
      this._busy = true;
      this._render(true);
      try {
        await this._ensureHostClaimed();
        const activePlayers = this._getActivePlayers(sync._lastRoomData);

        if (this._selectedGame === "mafia") {
          if (!party) return false;
          if (activePlayers.length < 4) {
            this._setStatus("⚠️ أضف 4 لاعبين على الأقل (اضغط +4 أو +6 لاعبين) لبدء المافيا!", "warn");
            return false;
          }
          const res = await party.startMafia({
            silencerEnabled: this._mafiaSilencer,
            doctorEnabled: this._mafiaDoctor,
            detectiveEnabled: this._mafiaDetective
          });
          if (!res || !res.ok) {
            this._setStatus(`⚠️ ${(res && res.error) || "تعذّر بدء المافيا"}`, "error");
            return false;
          }
          this._setStatus("🕶️ بدأت لعبة المافيا بنجاح!", "success");
          await this._syncSecretsIfNeeded(sync._lastRoomData, { force: true });
          this._scheduleAutoBotsIfNeeded(sync._lastRoomData);
          return true;
        }

        if (this._selectedGame === "out_of_loop") {
          if (!party) return false;
          if (activePlayers.length < 3) {
            this._setStatus("⚠️ أضف 3 لاعبين على الأقل لبدء «مين برا السالفة»!", "warn");
            return false;
          }
          const res = await party.startOutOfLoop({ categoryId: "random", outOfLoopCount: 1, discussionSec: 90 });
          if (!res || !res.ok) {
            this._setStatus(`⚠️ ${(res && res.error) || "تعذّر بدء مين برا السالفة"}`, "error");
            return false;
          }
          this._setStatus("🕵️ بدأت لعبة «مين برا السالفة» بنجاح!", "success");
          await this._syncSecretsIfNeeded(sync._lastRoomData, { force: true });
          this._scheduleAutoBotsIfNeeded(sync._lastRoomData);
          return true;
        }

        if (this._selectedGame === "charades") {
          if (!party) return false;
          const firstActor = activePlayers[0] ? activePlayers[0].id : null;
          const res = await party.startCharades({ actorPlayerId: firstActor, durationSec: 90 });
          if (!res || !res.ok) {
            this._setStatus(`⚠️ ${(res && res.error) || "تعذّر بدء من غير كلام"}`, "error");
            return false;
          }
          this._setStatus("🎭 بدأت «من غير كلام» (Zero-Leak) بنجاح!", "success");
          await this._syncSecretsIfNeeded(sync._lastRoomData, { force: true });
          return true;
        }

        // ألعاب المسرح الكلاسيكية (سين جيم / تحدي الجمهور)
        await sync.startGame({
          gameId: this._selectedGame === "audience" ? "audience" : "trivia",
          categoryId: "all",
          durationSec: 30
        });
        this._setStatus(
          this._selectedGame === "audience" ? "🔥 بدأت جولة تحدي الجمهور!" : "🧠 بدأت جولة سين جيم!",
          "success"
        );
        return true;
      } catch (err) {
        this._setStatus(`⚠️ ${(err && err.message) || "تعذّر بدء اللعبة"}`, "error");
        return false;
      } finally {
        this._busy = false;
        this._render(true);
      }
    }

    async _runHostAction(actionName, extraArg = null) {
      if (!isAdminAuthorized()) return;
      const sync = window.TaaleelahTvRoomSync;
      const party = window.TaaleelahTvPartyGames;
      if (!sync || !sync.getRoomCode()) return;
      await this._ensureHostClaimed();

      try {
        switch (actionName) {
          case "mafia_start_night":
            if (party) await party.startMafiaNight();
            break;
          case "mafia_skip_step":
            if (party) await party.skipCurrentMafiaNightStep();
            break;
          case "mafia_confirm_morning":
            if (party) await party.confirmMafiaMorning();
            break;
          case "mafia_discussion":
            if (party) await party.startMafiaDiscussion();
            break;
          case "mafia_voting":
            if (party) await party.startMafiaDayVoting({ isRevote: false });
            break;
          case "mafia_resolve_voting":
            if (party) await party.resolveMafiaDayVoting();
            break;
          case "mafia_revote":
            if (party) await party.revoteMafiaDayVoting();
            break;
          case "mafia_confirm_elim":
            if (party) await party.confirmMafiaDefenseElimination(extraArg || null);
            break;
          case "mafia_acquit":
            if (party) await party.acquitMafiaDefenseToNight();
            break;
          case "mafia_next_night":
            if (party) {
              const curNight = Number(this._room && this._room.partyGame && this._room.partyGame.public && this._room.partyGame.public.nightNumber) || 1;
              await party.startMafiaNight(curNight + 1);
            }
            break;
          case "ool_discussion":
            if (party) await party.advanceOutOfLoopToDiscussion();
            break;
          case "ool_next_pair":
            if (party) await party.nextOutOfLoopTurnPair();
            break;
          case "ool_voting":
            if (party) await party.startOutOfLoopVoting();
            break;
          case "ool_resolve_voting":
            if (party) await party.resolveOutOfLoopVoting();
            break;
          case "ool_resolve_guess":
            if (party) await party.resolveOutOfLoopFinalGuess();
            break;
          case "charades_correct":
            if (party) await party.markCharadesOutcome("correct");
            break;
          case "charades_skip":
            if (party) await party.markCharadesOutcome("skip");
            break;
          case "charades_next":
            if (party) await party.nextCharadesCard({ resetTimer: false });
            break;
          case "charades_switch":
            if (party) await party.switchCharadesActor();
            break;
          case "trivia_hint":
            await sync.toggleHint();
            break;
          case "trivia_answer":
            await sync.toggleAnswer();
            break;
          case "trivia_next":
            await sync.goToNextQuestion();
            break;
          case "buzzer_toggle": {
            const isOpen = Boolean(this._room && this._room.buzzer && this._room.buzzer.open);
            await sync.setBuzzerOpen(!isOpen);
            break;
          }
          case "buzzer_correct":
            await sync.judgeBuzzerCorrect();
            break;
          case "buzzer_wrong":
            await sync.judgeBuzzerWrongReopen();
            break;
          case "end_recap":
            if (this._room && this._room.partyGame && this._room.partyGame.public) {
              await sync.exitPartyGame({ endSession: true });
            } else {
              await sync.endRound({ backToLobby: false });
            }
            break;
          case "back_lobby":
            if (this._room && this._room.partyGame && this._room.partyGame.public) {
              await sync.exitPartyGame({ endSession: false });
            } else {
              await sync.endRound({ backToLobby: true });
            }
            break;
          default:
            break;
        }
      } catch (err) {
        this._setStatus(`⚠️ ${(err && err.message) || "خطأ في تنفيذ الأمر"}`, "error");
      }
    }

    /* =========================================================================
       6) بناء واجهة اللوحة العائمة القابلة للطي ومعاينة شاشة البوت
       ========================================================================= */
    _ensureDrawerEl() {
      if (!isAdminAuthorized()) return null;
      if (this._rootEl && document.body.contains(this._rootEl)) return this._rootEl;
      const el = document.createElement("aside");
      el.id = "tv-sim-drawer";
      el.className = "tv-sim-drawer";
      el.setAttribute("dir", "rtl");
      el.setAttribute("aria-label", "محاكي الاختبار الخاص بالأدمن");
      document.body.appendChild(el);
      this._rootEl = el;
      return el;
    }

    _renderPhaseControlsHtml(room) {
      const meta = (room && room.meta) || {};
      const st = (room && room.state) || {};
      const buzzer = (room && room.buzzer) || {};
      const pub = room && room.partyGame && room.partyGame.public;
      const isPlaying = meta.status === "playing";

      if (!isPlaying) {
        return `
          <div class="tv-sim-section">
            <div class="tv-sim-sec-title">🎮 تشغيل لعبة للاختبار</div>
            <div class="tv-sim-game-pills">
              ${SIM_GAMES.map(
                (g) => `
                <button type="button" class="tv-sim-pill-btn${this._selectedGame === g.id ? " is-active" : ""}" data-sim-game="${g.id}">
                  ${g.label}
                </button>
              `
              ).join("")}
            </div>
            ${
              this._selectedGame === "mafia"
                ? `
                  <div class="tv-sim-mini-toggles">
                    <button type="button" class="tv-sim-chip-btn${this._mafiaSilencer ? " is-on" : ""}" data-sim-toggle="silencer">🤐 المُسكّت</button>
                    <button type="button" class="tv-sim-chip-btn${this._mafiaDoctor ? " is-on" : ""}" data-sim-toggle="doctor">🩺 الطبيب</button>
                    <button type="button" class="tv-sim-chip-btn${this._mafiaDetective ? " is-on" : ""}" data-sim-toggle="detective">🔍 المحقق</button>
                  </div>
                `
                : ""
            }
            <button type="button" id="tv-sim-btn-start-game" class="tv-sim-btn tv-sim-btn-primary"${this._busy ? " disabled" : ""}>
              ▶️ ابدأ الجولة الآن
            </button>
          </div>
        `;
      }

      if (pub && pub.gameType === "mafia") {
        const phase = pub.phase;
        const step = pub.nightStep || "";
        const nightNum = Number(pub.nightNumber) || 1;
        let btns = "";
        if (phase === "role_reveal") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="mafia_start_night">🌙 بدء الليلة الأولى</button>`;
        } else if (phase === "night") {
          btns =
            step === "night_awaiting_host"
              ? `<button type="button" id="tv-sim-btn-confirm-morning" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="mafia_confirm_morning">🌅 تأكيد انتهاء الليل وبدء الصباح</button>`
              : `<div class="tv-sim-phase-note">🌙 الليلة ${nightNum} • ${escapeHtml(pub.nightStepLabel || step)}</div>
                 <button type="button" class="tv-sim-btn tv-sim-btn-warn" data-sim-host-act="mafia_skip_step">⏭️ تخطي الدور الحالي</button>`;
        } else if (phase === "day_reveal") {
          btns = `
            <button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="mafia_discussion">💬 بدء النقاش</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-secondary" data-sim-host-act="mafia_voting">🗳️ التصويت فوراً</button>
          `;
        } else if (phase === "day_discussion") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="mafia_voting">🗳️ بدء التصويت النهاري</button>`;
        } else if (phase === "day_voting") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="mafia_resolve_voting">🔍 إغلاق التصويت والانتقال للدفاع</button>`;
        } else if (phase === "day_defense") {
          btns = `
            <button type="button" class="tv-sim-btn tv-sim-btn-warn" data-sim-host-act="mafia_revote">🔄 إعادة التصويت</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-danger" data-sim-host-act="mafia_confirm_elim">🔨 تأكيد الإقصاء</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="mafia_acquit">🛡️ تبرئة والانتقال لليل</button>
          `;
        } else if (phase === "day_result") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="mafia_next_night">🌙 الانتقال لليلة ${nightNum + 1}</button>`;
        } else if (phase === "summary") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="end_recap">📸 بطاقة الستوري 9:16</button>`;
        }

        return `
          <div class="tv-sim-section">
            <div class="tv-sim-sec-title">👑 تحكم المافيا (${escapeHtml(phase)})</div>
            <div class="tv-sim-stack">${btns}</div>
            <button type="button" class="tv-sim-btn tv-sim-btn-ghost" data-sim-host-act="back_lobby">🏠 العودة للوبي</button>
          </div>
        `;
      }

      if (pub && pub.gameType === "out_of_loop") {
        const phase = pub.phase;
        let btns = "";
        if (phase === "reveal") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="ool_discussion">💬 بدء النقاش</button>`;
        } else if (phase === "discussion") {
          btns = `
            <button type="button" class="tv-sim-btn tv-sim-btn-secondary" data-sim-host-act="ool_next_pair">🔄 الزوج التالي</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="ool_voting">🗳️ بدء التصويت</button>
          `;
        } else if (phase === "voting") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="ool_resolve_voting">🔍 كشف التصويت</button>`;
        } else if (phase === "final_guess") {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="ool_resolve_guess">🎯 حسم التخمين</button>`;
        } else {
          btns = `<button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="end_recap">📸 بطاقة 9:16</button>`;
        }
        return `
          <div class="tv-sim-section">
            <div class="tv-sim-sec-title">🕵️ تحكم مين برا السالفة</div>
            <div class="tv-sim-stack">${btns}</div>
            <button type="button" class="tv-sim-btn tv-sim-btn-ghost" data-sim-host-act="back_lobby">🏠 العودة للوبي</button>
          </div>
        `;
      }

      if (pub && pub.gameType === "charades") {
        return `
          <div class="tv-sim-section">
            <div class="tv-sim-sec-title">🎭 تحكم من غير كلام</div>
            <div class="tv-sim-grid-2">
              <button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="charades_correct">✅ صح</button>
              <button type="button" class="tv-sim-btn tv-sim-btn-warn" data-sim-host-act="charades_skip">⏭️ تخطي</button>
              <button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="charades_next">🔄 الكلمة التالية</button>
              <button type="button" class="tv-sim-btn tv-sim-btn-secondary" data-sim-host-act="charades_switch">🎭 تبديل الممثّل</button>
            </div>
            <button type="button" class="tv-sim-btn tv-sim-btn-ghost" data-sim-host-act="back_lobby">🏠 العودة للوبي</button>
          </div>
        `;
      }

      // ألعاب سين جيم وتحدي الجمهور
      const hasWinner = Boolean(buzzer.locked && buzzer.winnerId);
      return `
        <div class="tv-sim-section">
          <div class="tv-sim-sec-title">🎮 تحكم ${escapeHtml(st.activeGameName || "الجولة")}</div>
          <div class="tv-sim-grid-2">
            <button type="button" class="tv-sim-btn tv-sim-btn-secondary" data-sim-host-act="trivia_hint">💡 تلميح</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-secondary" data-sim-host-act="trivia_answer">✅ الإجابة</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-primary" data-sim-host-act="trivia_next">⏭️ التالي</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-warn" data-sim-host-act="buzzer_toggle">${buzzer.open ? "🔒 إغلاق الجرس" : "🔔 فتح الجرس"}</button>
          </div>
          ${
            hasWinner
              ? `
                <div class="tv-sim-grid-2" style="margin-top:6px;">
                  <button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="buzzer_correct">✅ صح (+نقاط)</button>
                  <button type="button" class="tv-sim-btn tv-sim-btn-danger" data-sim-host-act="buzzer_wrong">❌ خطأ (إعادة فتح)</button>
                </div>
              `
              : ""
          }
          <div class="tv-sim-grid-2" style="margin-top:6px;">
            <button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-host-act="end_recap">🏁 النتائج 9:16</button>
            <button type="button" class="tv-sim-btn tv-sim-btn-ghost" data-sim-host-act="back_lobby">🏠 اللوبي</button>
          </div>
        </div>
      `;
    }

    _renderBotPreviewHtml(room) {
      const players = this._getPlayersList(room);
      const selectedPlayer = players.find((p) => p.id === this._previewPlayerId);
      if (!selectedPlayer) return "";

      const pub = room && room.partyGame && room.partyGame.public;
      const sec = this._secretsCache && this._secretsCache[selectedPlayer.id];
      const isAud = selectedPlayer.role === "audience";

      let secretInner = "";
      let actionHtml = "";

      if (isAud) {
        secretInner = `<div class="tv-sim-prev-note">👀 هذا البوت في وضع <strong>الجمهور</strong> — لا يرى الأسرار ولا الجرس، ويتفاعل فقط.</div>`;
      } else if (!pub || !pub.gameType) {
        secretInner = `<div class="tv-sim-prev-note">⏳ بانتظار بدء جولة لرؤية شاشة «${escapeHtml(selectedPlayer.name)}» السرية.</div>`;
      } else {
        const isPeeking = Boolean(this._previewPeeking);
        if (pub.gameType === "mafia") {
          const roleLabel = (sec && sec.roleLabel) || "مواطن";
          const roleIcon = (sec && sec.roleIcon) || "🧑";
          const allies = sec && Array.isArray(sec.mafiaAllies) ? sec.mafiaAllies : [];
          const detRes = sec && sec.detectiveResult;
          const isSilenced = pub.silencedPlayerId === selectedPlayer.id;

          secretInner = `
            <div class="tv-sim-shield-box${isPeeking ? " is-open" : ""}" id="tv-sim-preview-shield">
              ${
                isPeeking
                  ? `
                    <div class="tv-sim-secret-revealed">
                      <div class="tv-sim-secret-role">${escapeHtml(roleIcon)} ${escapeHtml(roleLabel)}</div>
                      ${allies.length > 0 ? `<div class="tv-sim-secret-sub">🤝 الفريق: ${escapeHtml(allies.join("، "))}</div>` : ""}
                      ${detRes ? `<div class="tv-sim-secret-sub">🔍 فحص ${escapeHtml(detRes.targetName)}: <strong>${detRes.isMafia ? "مافيا!" : "بريء"}</strong></div>` : ""}
                    </div>
                  `
                  : `<div class="tv-sim-shield-cover">👁️ اضغط مطولاً (أو انقر) لكشف دور «${escapeHtml(selectedPlayer.name)}»</div>`
              }
            </div>
            ${isSilenced ? `<div class="tv-sim-prev-alert">🤐 هذا اللاعب مُسكّت هذه الجولة!</div>` : ""}
          `;

          if (pub.phase === "role_reveal" && !(pub.readyPlayerIds && pub.readyPlayerIds[selectedPlayer.id])) {
            actionHtml = `<button type="button" class="tv-sim-btn tv-sim-btn-success" data-sim-bot-ready="${escapeHtml(selectedPlayer.id)}">✅ جاهز نيابةً عن ${escapeHtml(selectedPlayer.name)}</button>`;
          }
        } else if (pub.gameType === "out_of_loop") {
          const isOut = Boolean(sec && sec.isOutOfLoop);
          secretInner = `
            <div class="tv-sim-shield-box${isPeeking ? " is-open" : ""}" id="tv-sim-preview-shield">
              ${
                isPeeking
                  ? `
                    <div class="tv-sim-secret-revealed">
                      <div class="tv-sim-secret-role">${isOut ? "🕵️ أنت برا السالفة!" : `🔑 ${escapeHtml((sec && sec.word) || "...")}`}</div>
                      <div class="tv-sim-secret-sub">الفئة: ${escapeHtml((sec && sec.categoryName) || pub.categoryName || "")}</div>
                    </div>
                  `
                  : `<div class="tv-sim-shield-cover">👁️ اضغط لكشف كلمة «${escapeHtml(selectedPlayer.name)}»</div>`
              }
            </div>
          `;
        } else if (pub.gameType === "charades") {
          const isActor = pub.actorPlayerId === selectedPlayer.id;
          secretInner = isActor
            ? `
              <div class="tv-sim-shield-box${isPeeking ? " is-open" : ""}" id="tv-sim-preview-shield">
                ${
                  isPeeking
                    ? `
                      <div class="tv-sim-secret-revealed">
                        <div class="tv-sim-secret-role">🎭 ${escapeHtml((sec && sec.secretWord) || "...")}</div>
                        ${sec && sec.hint ? `<div class="tv-sim-secret-sub">💡 ${escapeHtml(sec.hint)}</div>` : ""}
                      </div>
                    `
                    : `<div class="tv-sim-shield-cover">👁️ اضغط لكشف كلمة التمثيل (للممثّل فقط)</div>`
                }
              </div>
            `
            : `<div class="tv-sim-prev-note">🎬 الممثّل الحالي هو <strong>${escapeHtml(pub.actorPlayerName || "لاعب")}</strong> — «${escapeHtml(selectedPlayer.name)}» يخمّن من التلفزيون.</div>`;
        }
      }

      return `
        <div id="tv-sim-bot-preview" class="tv-sim-bot-preview">
          <div class="tv-sim-prev-head">
            <strong>📱 معاينة: ${escapeHtml(selectedPlayer.name)}</strong>
            <button type="button" id="tv-sim-btn-back-host" class="tv-sim-mini-link">👑 العودة للمُقدّم</button>
          </div>
          ${secretInner}
          ${actionHtml}
        </div>
      `;
    }

    _render(force = false) {
      if (!this._open || !isAdminAuthorized()) return;
      if (this._headless) {
        this._emitHeadlessChange();
        return;
      }
      const el = this._ensureDrawerEl();
      if (!el) return;

      const room = this._room || (window.TaaleelahTvRoomSync && window.TaaleelahTvRoomSync._lastRoomData) || {};
      const players = this._getPlayersList(room);
      const activePlayers = players.filter((p) => p.role !== "audience");
      const audCount = players.filter((p) => p.role === "audience").length;
      const botCount = players.filter((p) => p.isBot).length;
      const pub = room && room.partyGame && room.partyGame.public;
      const roomCode = (window.TaaleelahTvRoomSync && window.TaaleelahTvRoomSync.getRoomCode()) || "----";

      const sig = JSON.stringify({
        collapsed: this._collapsed,
        busy: this._busy,
        autoPlay: this._autoPlay,
        selectedGame: this._selectedGame,
        mafiaOpts: [this._mafiaSilencer, this._mafiaDoctor, this._mafiaDetective],
        previewId: this._previewPlayerId,
        peeking: this._previewPeeking,
        statusMsg: this._statusMsg,
        roomCode,
        roomStatus: room && room.meta && room.meta.status,
        pCount: players.length,
        botCount,
        audCount,
        pubPhase: pub && pub.phase,
        pubStep: pub && pub.nightStep,
        pubStage: pub && pub.nightStepStage,
        pubSeq: pub && pub.nightStepSeq,
        buzzOpen: room && room.buzzer && room.buzzer.open,
        buzzWin: room && room.buzzer && room.buzzer.winnerId,
        secKeys: Object.keys(this._secretsCache || {}).length
      });

      if (!force && sig === this._lastRenderedSig) return;
      this._lastRenderedSig = sig;

      if (this._collapsed) {
        el.classList.add("is-collapsed");
        el.innerHTML = `
          <button type="button" id="tv-sim-expand-btn" class="tv-sim-collapsed-pill">
            <span>🧪 محاكي الأدمن</span>
            <span class="tv-sim-pill-badge">${activePlayers.length}👤${this._autoPlay ? " • 🤖" : ""}</span>
          </button>
        `;
        const expandBtn = el.querySelector("#tv-sim-expand-btn");
        if (expandBtn) {
          expandBtn.addEventListener("click", () => {
            this._collapsed = false;
            this._render(true);
          });
        }
        return;
      }

      el.classList.remove("is-collapsed");
      el.innerHTML = `
        <header class="tv-sim-header">
          <div class="tv-sim-title-wrap">
            <strong>🧪 محاكي الاختبار الفردي</strong>
            <span class="tv-sim-admin-tag">أدمن فقط • ${escapeHtml(roomCode)}</span>
          </div>
          <div class="tv-sim-head-actions">
            <button type="button" id="tv-sim-btn-collapse" class="tv-sim-icon-btn" title="طي اللوحة">➖</button>
            <button type="button" id="tv-sim-btn-close" class="tv-sim-icon-btn" title="إغلاق المحاكي">✕</button>
          </div>
        </header>

        <div class="tv-sim-body">
          <div class="tv-sim-stats-strip">
            <span>👥 اللاعبون: <strong>${activePlayers.length}</strong></span>
            <span>🤖 بوتات: <strong>${botCount}</strong></span>
            <span>👀 جمهور: <strong>${audCount}</strong></span>
          </div>

          ${
            this._statusMsg
              ? `<div class="tv-sim-toast is-${escapeHtml(this._statusKind)}" role="status">${escapeHtml(this._statusMsg)}</div>`
              : ""
          }

          <div class="tv-sim-section">
            <div class="tv-sim-sec-title">👥 إضافة لاعبين وهميين (Bots)</div>
            <div class="tv-sim-grid-3">
              <button type="button" id="tv-sim-add-4" class="tv-sim-btn tv-sim-btn-secondary"${this._busy ? " disabled" : ""}>+4 لاعبين</button>
              <button type="button" id="tv-sim-add-6" class="tv-sim-btn tv-sim-btn-secondary"${this._busy ? " disabled" : ""}>+6 لاعبين</button>
              <button type="button" id="tv-sim-add-aud" class="tv-sim-btn tv-sim-btn-secondary"${this._busy ? " disabled" : ""}>+2 جمهور</button>
            </div>
            <div class="tv-sim-grid-2" style="margin-top:6px;">
              <button type="button" id="tv-sim-join-host" class="tv-sim-btn tv-sim-btn-ghost"${this._busy ? " disabled" : ""}>👑 انضم كمُقدّم</button>
              <button type="button" id="tv-sim-join-player" class="tv-sim-btn tv-sim-btn-ghost"${this._busy ? " disabled" : ""}>🎮 انضم كلاعب</button>
            </div>
          </div>

          <div class="tv-sim-section">
            <label class="tv-sim-autoplay-row">
              <div>
                <strong>🤖 تشغيل البوتات تلقائياً</strong>
                <small>جاهز + أدوار المافيا الليلية + التصويت والتخمين تلقائياً</small>
              </div>
              <input type="checkbox" id="tv-sim-toggle-autoplay" class="tv-sim-switch" ${this._autoPlay ? "checked" : ""} />
            </label>
          </div>

          <div class="tv-sim-section">
            <div class="tv-sim-sec-title">⚡ اختبارات لحظية سريعة</div>
            <div class="tv-sim-grid-2">
              <button type="button" id="tv-sim-btn-buzz" class="tv-sim-btn tv-sim-btn-amber">⚡ بوت يكبس الجرس</button>
              <button type="button" id="tv-sim-btn-wave" class="tv-sim-btn tv-sim-btn-purple">🔥 موجة تفاعلات</button>
            </div>
          </div>

          ${this._renderPhaseControlsHtml(room)}

          <div class="tv-sim-section">
            <label class="tv-sim-sec-title" for="tv-sim-preview-select">👤 عرض شاشة لاعب (معاينة معزولة)</label>
            <select id="tv-sim-preview-select" class="tv-sim-select">
              <option value="__host__"${this._previewPlayerId === "__host__" ? " selected" : ""}>👑 عرض لوحة المُقدّم</option>
              ${players
                .map(
                  (p) =>
                    `<option value="${escapeHtml(p.id)}"${this._previewPlayerId === p.id ? " selected" : ""}>${p.role === "audience" ? "👀" : p.isBot ? "🤖" : "👤"} ${escapeHtml(p.name)}${p.team === "A" ? " (ف1)" : p.team === "B" ? " (ف2)" : " (جمهور)"}</option>`
                )
                .join("")}
            </select>
            ${this._previewPlayerId !== "__host__" ? this._renderBotPreviewHtml(room) : ""}
          </div>

          <button type="button" id="tv-sim-btn-clear" class="tv-sim-btn tv-sim-btn-danger-outline"${this._busy ? " disabled" : ""}>
            🧹 مسح البوتات وتصفير الغرفة
          </button>
        </div>
      `;

      this._bindDrawerEvents(el);
    }

    _bindDrawerEvents(el) {
      const bindClick = (sel, fn) => {
        const node = el.querySelector(sel);
        if (node) node.addEventListener("click", fn);
      };

      bindClick("#tv-sim-btn-collapse", () => {
        this._collapsed = true;
        this._render(true);
      });
      bindClick("#tv-sim-btn-close", () => this.close());
      bindClick("#tv-sim-add-4", () => this.addBots({ count: 4, role: "player" }));
      bindClick("#tv-sim-add-6", () => this.addBots({ count: 6, role: "player" }));
      bindClick("#tv-sim-add-aud", () => this.addBots({ count: 2, role: "audience" }));
      bindClick("#tv-sim-join-host", () => this.joinAdminParticipant({ asPlayer: false }));
      bindClick("#tv-sim-join-player", () => this.joinAdminParticipant({ asPlayer: true }));
      bindClick("#tv-sim-btn-buzz", () => this.triggerBotBuzz());
      bindClick("#tv-sim-btn-wave", () => this.triggerReactionWave());
      bindClick("#tv-sim-btn-start-game", () => this.startSelectedGame());
      bindClick("#tv-sim-btn-clear", () => this.clearBotsAndReset());
      bindClick("#tv-sim-btn-back-host", () => {
        this._previewPlayerId = "__host__";
        this._previewPeeking = false;
        this._render(true);
      });

      const autoChk = el.querySelector("#tv-sim-toggle-autoplay");
      if (autoChk) {
        autoChk.addEventListener("change", () => this.setAutoPlay(Boolean(autoChk.checked)));
      }

      el.querySelectorAll("[data-sim-game]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._selectedGame = btn.dataset.simGame || "mafia";
          this._render(true);
        });
      });

      el.querySelectorAll("[data-sim-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.simToggle;
          if (k === "silencer") this._mafiaSilencer = !this._mafiaSilencer;
          if (k === "doctor") this._mafiaDoctor = !this._mafiaDoctor;
          if (k === "detective") this._mafiaDetective = !this._mafiaDetective;
          this._render(true);
        });
      });

      el.querySelectorAll("[data-sim-host-act]").forEach((btn) => {
        btn.addEventListener("click", () => this._runHostAction(btn.dataset.simHostAct));
      });

      el.querySelectorAll("[data-sim-bot-ready]").forEach((btn) => {
        btn.addEventListener("click", () => this._submitBotReady(btn.dataset.simBotReady));
      });

      const prevSel = el.querySelector("#tv-sim-preview-select");
      if (prevSel) {
        prevSel.addEventListener("change", () => {
          this._previewPlayerId = prevSel.value || "__host__";
          this._previewPeeking = false;
          if (this._previewPlayerId !== "__host__") {
            this._syncSecretsIfNeeded(this._room, { force: true }).catch(() => {});
          }
          this._render(true);
        });
      }

      const shield = el.querySelector("#tv-sim-preview-shield");
      if (shield) {
        shield.addEventListener("click", () => {
          this._previewPeeking = !this._previewPeeking;
          this._render(true);
        });
      }
    }

    /* =========================================================================
       7) بيئة «محاكي تعليلة TV المتكامل» مباشرة داخل لوحة الإدارة (Desktop + Mobile)
       ========================================================================= */
    _ensureWorkspaceStyles() {
      if (document.getElementById("tv-admin-sim-workspace-style")) return;
      const style = document.createElement("style");
      style.id = "tv-admin-sim-workspace-style";
      style.textContent = `
        .tv-ws-overlay {
          position: fixed;
          inset: 0;
          z-index: 2147483000;
          display: flex;
          flex-direction: column;
          background: linear-gradient(165deg, #040817 0%, #0b132b 55%, #050a18 100%);
          color: #f8fafc;
          font-family: "Cairo", system-ui, -apple-system, sans-serif;
          direction: rtl;
          overflow: hidden;
          box-sizing: border-box;
        }
        .tv-ws-overlay *, .tv-ws-overlay *::before, .tv-ws-overlay *::after {
          box-sizing: border-box;
        }
        .tv-ws-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: max(8px, env(safe-area-inset-top)) 12px 8px;
          background: rgba(9, 14, 30, 0.96);
          border-bottom: 1.5px solid rgba(56, 189, 248, 0.36);
          flex-shrink: 0;
          flex-wrap: wrap;
        }
        .tv-ws-brand {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
          flex-wrap: wrap;
        }
        .tv-ws-brand strong {
          font-size: 0.96rem;
          font-weight: 900;
          color: #fef08a;
          white-space: nowrap;
        }
        .tv-ws-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.88);
          border: 1px solid rgba(148, 163, 184, 0.32);
          color: #e2e8f0;
          font-size: 0.76rem;
          font-weight: 800;
          white-space: nowrap;
        }
        .tv-ws-pill.is-gold {
          border-color: rgba(251, 191, 36, 0.6);
          color: #fde68a;
        }
        .tv-ws-pill.is-live {
          border-color: rgba(52, 211, 153, 0.6);
          color: #a7f3d0;
        }
        .tv-ws-actions {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .tv-ws-hbtn {
          min-height: 36px;
          padding: 5px 10px;
          border-radius: 10px;
          border: 1px solid rgba(148, 163, 184, 0.34);
          background: rgba(30, 41, 59, 0.9);
          color: #f8fafc;
          font-family: inherit;
          font-size: 0.78rem;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
        }
        .tv-ws-hbtn.is-audio {
          background: rgba(217, 119, 6, 0.28);
          border-color: rgba(251, 191, 36, 0.65);
          color: #fef08a;
        }
        .tv-ws-hbtn.is-primary {
          background: linear-gradient(135deg, #059669, #10b981);
          border-color: rgba(52, 211, 153, 0.7);
        }
        .tv-ws-hbtn.is-close {
          background: rgba(127, 29, 29, 0.45);
          border-color: rgba(248, 113, 113, 0.55);
          color: #fecaca;
        }
        .tv-ws-tabs {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 6px;
          padding: 8px 10px;
          background: rgba(10, 17, 36, 0.94);
          border-bottom: 1px solid rgba(148, 163, 184, 0.2);
          flex-shrink: 0;
        }
        .tv-ws-tab {
          min-height: 44px;
          padding: 6px 8px;
          border-radius: 12px;
          border: 1.5px solid rgba(148, 163, 184, 0.26);
          background: rgba(15, 23, 42, 0.75);
          color: #cbd5e1;
          font-family: inherit;
          font-size: 0.84rem;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
        }
        .tv-ws-tab.is-active {
          background: linear-gradient(135deg, rgba(14, 116, 144, 0.48), rgba(109, 40, 217, 0.48));
          border-color: rgba(56, 189, 248, 0.85);
          color: #ffffff;
          box-shadow: 0 4px 16px rgba(14, 165, 233, 0.25);
        }
        .tv-ws-stage {
          position: relative;
          flex: 1 1 auto;
          min-height: 0;
          width: 100%;
          overflow: hidden;
        }
        .tv-ws-pane {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          display: flex;
          flex-direction: column;
          background: #040817;
          visibility: hidden;
          pointer-events: none;
          z-index: 1;
        }
        .tv-ws-pane.is-active {
          visibility: visible;
          pointer-events: auto;
          z-index: 3;
        }
        .tv-ws-iframe {
          width: 100%;
          height: 100%;
          border: 0;
          display: block;
          background: #040817;
        }
        .tv-ws-loading-box {
          margin: auto;
          padding: 20px;
          text-align: center;
          color: #cbd5e1;
          font-weight: 800;
          font-size: 0.95rem;
        }
        .tv-ws-bots-scroll {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          max-width: 640px;
          width: 100%;
          margin: 0 auto;
        }
        .tv-ws-side-tabs-desktop {
          display: none;
        }
        @media (min-width: 1024px) {
          .tv-ws-tabs {
            display: none;
          }
          .tv-ws-stage {
            display: grid;
            grid-template-columns: minmax(0, 1.3fr) minmax(360px, 0.9fr);
            gap: 10px;
            padding: 10px;
          }
          .tv-ws-pane-tv {
            position: relative;
            inset: auto;
            visibility: visible !important;
            pointer-events: auto !important;
            z-index: 2 !important;
            border-radius: 16px;
            border: 1.5px solid rgba(251, 191, 36, 0.35);
            overflow: hidden;
          }
          .tv-ws-right-dock {
            position: relative;
            display: flex;
            flex-direction: column;
            min-height: 0;
            border-radius: 16px;
            border: 1.5px solid rgba(56, 189, 248, 0.38);
            background: rgba(9, 14, 30, 0.92);
            overflow: hidden;
          }
          .tv-ws-side-tabs-desktop {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
            padding: 8px;
            background: rgba(15, 23, 42, 0.9);
            border-bottom: 1px solid rgba(148, 163, 184, 0.2);
            flex-shrink: 0;
          }
          .tv-ws-dock-stack {
            position: relative;
            flex: 1 1 auto;
            min-height: 0;
          }
        }
        @media (max-width: 1023px) {
          .tv-ws-right-dock {
            position: absolute;
            inset: 0;
            display: block;
          }
          .tv-ws-dock-stack {
            position: absolute;
            inset: 0;
          }
        }
        .tv-ws-card {
          padding: 11px 12px;
          border-radius: 14px;
          background: rgba(15, 23, 42, 0.78);
          border: 1px solid rgba(148, 163, 184, 0.22);
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .tv-ws-card-title {
          font-size: 0.86rem;
          font-weight: 900;
          color: #fde68a;
        }
        .tv-ws-g2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        .tv-ws-g3 {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        .tv-ws-btn {
          min-height: 44px;
          padding: 8px 10px;
          border-radius: 12px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: rgba(30, 41, 59, 0.92);
          color: #f8fafc;
          font-family: inherit;
          font-size: 0.84rem;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
        }
        .tv-ws-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .tv-ws-btn.is-primary { background: linear-gradient(135deg, #2563eb, #4f46e5); border-color: rgba(129, 140, 248, 0.75); }
        .tv-ws-btn.is-success { background: linear-gradient(135deg, #059669, #10b981); border-color: rgba(52, 211, 153, 0.75); }
        .tv-ws-btn.is-amber { background: linear-gradient(135deg, #b45309, #d97706); border-color: rgba(251, 191, 36, 0.75); }
        .tv-ws-btn.is-purple { background: linear-gradient(135deg, #7e22ce, #a855f7); border-color: rgba(216, 180, 254, 0.7); }
        .tv-ws-btn.is-danger { background: rgba(127, 29, 29, 0.38); border-color: rgba(248, 113, 113, 0.6); color: #fecaca; }
        .tv-ws-select {
          width: 100%;
          min-height: 44px;
          padding: 8px 12px;
          border-radius: 12px;
          border: 1px solid rgba(148, 163, 184, 0.36);
          background: rgba(2, 6, 23, 0.88);
          color: #f8fafc;
          font-family: inherit;
          font-size: 0.88rem;
          font-weight: 700;
        }
        .tv-ws-shield {
          padding: 14px 12px;
          border-radius: 14px;
          border: 1.5px solid rgba(251, 191, 36, 0.52);
          background: linear-gradient(145deg, rgba(30, 41, 59, 0.92), rgba(15, 23, 42, 0.96));
          text-align: center;
          cursor: pointer;
          user-select: none;
        }
        .tv-ws-shield.is-open {
          border-color: rgba(52, 211, 153, 0.75);
          background: linear-gradient(145deg, rgba(6, 78, 59, 0.6), rgba(15, 23, 42, 0.96));
        }
        .tv-ws-toast {
          padding: 9px 12px;
          border-radius: 12px;
          font-size: 0.82rem;
          font-weight: 800;
          background: rgba(6, 78, 59, 0.65);
          border: 1px solid rgba(52, 211, 153, 0.55);
          color: #d1fae5;
        }
      `;
      document.head.appendChild(style);
    }

    openAdminWorkspace({ autoProvision = true, botCount = 6, audienceCount = 2 } = {}) {
      if (!isAdminAuthorized()) return false;
      this.closeAdminWorkspace();
      this._ensureWorkspaceStyles();

      const parentSp = new URLSearchParams(window.location.search || "");
      const localSuffix = parentSp.get("tvLocal") === "1" ? "&tvLocal=1" : "";

      this._ws = {
        open: true,
        roomCode: "",
        mobileTab: "remote", // "tv" | "remote" | "bots"
        desktopSideTab: "remote", // "remote" | "bots"
        autoProvision: Boolean(autoProvision),
        provisioned: false,
        botCount: Math.max(4, Math.min(8, Number(botCount) || 6)),
        audienceCount: Math.max(0, Math.min(4, Number(audienceCount) || 2)),
        localSuffix,
        statusText: "⏳ جاري إنشاء غرفة المحاكاة وتجهيز البوتات...",
        previewPlayerId: "__none__",
        previewPeeking: false,
        remoteSim: null,
        tvIframe: null,
        remoteIframe: null,
        el: null,
        msgHandler: null,
        pollTimer: null
      };

      const root = document.createElement("div");
      root.id = "tv-admin-sim-workspace";
      root.className = "tv-ws-overlay";
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-modal", "true");
      root.setAttribute("aria-label", "محاكي تعليلة TV المتكامل للأدمن");

      root.innerHTML = `
        <header class="tv-ws-header">
          <div class="tv-ws-brand">
            <strong>🧪 محاكي تعليلة TV</strong>
            <span id="tv-ws-code-pill" class="tv-ws-pill is-gold">📺 جاري الإنشاء...</span>
            <span id="tv-ws-count-pill" class="tv-ws-pill is-live">👥 0 لاعبين</span>
          </div>
          <div class="tv-ws-actions">
            <button type="button" id="tv-ws-btn-unlock-audio" class="tv-ws-hbtn is-audio">🔊 تفعيل الصوت</button>
            <button type="button" id="tv-ws-btn-fresh-room" class="tv-ws-hbtn is-primary">🚀 غرفة جديدة (6 بوتات)</button>
            <button type="button" id="tv-ws-btn-close" class="tv-ws-hbtn is-close">✕ إغلاق</button>
          </div>
        </header>

        <nav class="tv-ws-tabs" role="tablist" aria-label="أقسام محاكي الجوال">
          <button type="button" id="tv-ws-tab-tv" class="tv-ws-tab" data-ws-mobile-tab="tv">📺 التلفزيون</button>
          <button type="button" id="tv-ws-tab-remote" class="tv-ws-tab is-active" data-ws-mobile-tab="remote">🎮 الريموت</button>
          <button type="button" id="tv-ws-tab-bots" class="tv-ws-tab" data-ws-mobile-tab="bots">🤖 البوتات</button>
        </nav>

        <div class="tv-ws-stage">
          <section id="tv-ws-pane-tv" class="tv-ws-pane tv-ws-pane-tv">
            <iframe
              id="tv-ws-iframe-tv"
              class="tv-ws-iframe"
              title="شاشة تعليلة TV الحية"
              allow="autoplay"
              src="${window.location.origin}/?mode=tv&simEmbed=1${localSuffix}"
            ></iframe>
          </section>

          <div class="tv-ws-right-dock">
            <div class="tv-ws-side-tabs-desktop" role="tablist" aria-label="أقسام التحكم">
              <button type="button" id="tv-ws-dtab-remote" class="tv-ws-tab is-active" data-ws-desktop-tab="remote">🎮 ريموت المُقدّم</button>
              <button type="button" id="tv-ws-dtab-bots" class="tv-ws-tab" data-ws-desktop-tab="bots">🤖 البوتات والمعاينة</button>
            </div>
            <div class="tv-ws-dock-stack">
              <section id="tv-ws-pane-remote" class="tv-ws-pane is-active">
                <div id="tv-ws-remote-loading" class="tv-ws-loading-box">⏳ جاري تجهيز ريموت المُقدّم وربطه بالغرفة...</div>
              </section>
              <section id="tv-ws-pane-bots" class="tv-ws-pane">
                <div id="tv-ws-bots-mount" class="tv-ws-bots-scroll"></div>
              </section>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(root);
      this._ws.el = root;
      this._ws.tvIframe = root.querySelector("#tv-ws-iframe-tv");

      this._bindWorkspaceChromeEvents();
      this._applyWorkspaceTabClasses();
      this._renderWorkspaceBotsPanel();

      this._ws.msgHandler = (ev) => {
        if (!this._ws || !this._ws.open) return;
        if (ev.origin !== window.location.origin) return;
        const data = ev.data;
        if (!data || typeof data !== "object") return;

        if (data.type === "TAALEELAH_TV_SIM_ROOM_READY" && data.roomCode) {
          this._onWorkspaceTvRoomReady(String(data.roomCode));
        } else if (data.type === "TAALEELAH_REMOTE_SIM_READY" && data.roomCode) {
          this._onWorkspaceRemoteReady(String(data.roomCode));
        }
      };
      window.addEventListener("message", this._ws.msgHandler);
      this._ws.resizeHandler = () => this._applyWorkspaceTabClasses();
      window.addEventListener("resize", this._ws.resizeHandler);

      // تحديث دوري خفيف لعداد الغرفة وحالة البوتات في الهيدر
      this._ws.pollTimer = setInterval(() => {
        if (!this._ws || !this._ws.open) return;
        this._updateWorkspaceHeaderBadges();
      }, 900);

      return true;
    }

    closeAdminWorkspace() {
      if (!this._ws) return;
      this._ws.open = false;
      if (this._ws.msgHandler) {
        window.removeEventListener("message", this._ws.msgHandler);
      }
      if (this._ws.resizeHandler) {
        window.removeEventListener("resize", this._ws.resizeHandler);
      }
      if (this._ws.pollTimer) {
        clearInterval(this._ws.pollTimer);
      }
      try {
        if (this._ws.remoteSim && typeof this._ws.remoteSim.close === "function") {
          this._ws.remoteSim.close();
        }
      } catch (_e) {}
      if (this._ws.el && this._ws.el.parentNode) {
        this._ws.el.parentNode.removeChild(this._ws.el);
      }
      this._ws = null;
    }

    _onWorkspaceTvRoomReady(roomCode) {
      if (!this._ws || !this._ws.open || !roomCode) return;
      if (this._ws.roomCode === roomCode && this._ws.remoteIframe) return;
      this._ws.roomCode = roomCode;
      this._ws.statusText = `📺 الغرفة ${roomCode} جاهزة — جاري انضمام المُقدّم والبوتات...`;

      const codePill = this._ws.el && this._ws.el.querySelector("#tv-ws-code-pill");
      if (codePill) codePill.textContent = `📺 الغرفة: ${roomCode}`;

      const remotePane = this._ws.el && this._ws.el.querySelector("#tv-ws-pane-remote");
      if (remotePane) {
        remotePane.innerHTML = `
          <iframe
            id="tv-ws-iframe-remote"
            class="tv-ws-iframe"
            title="ريموت المُقدّم الحي"
            src="${window.location.origin}/?join=${encodeURIComponent(roomCode)}&simEmbed=1&simAutoHost=1${this._ws.localSuffix}"
          ></iframe>
        `;
        this._ws.remoteIframe = remotePane.querySelector("#tv-ws-iframe-remote");
      }
      this._renderWorkspaceBotsPanel();
    }

    async _onWorkspaceRemoteReady(roomCode) {
      if (!this._ws || !this._ws.open) return;
      if (this._ws.roomCode && roomCode !== this._ws.roomCode) return;
      const remoteWin = this._ws.remoteIframe && this._ws.remoteIframe.contentWindow;
      if (!remoteWin) return;

      try {
        if (remoteWin.TaaleelahLazyLoader && typeof remoteWin.TaaleelahLazyLoader.ensureBundle === "function") {
          await remoteWin.TaaleelahLazyLoader.ensureBundle("admin:tv-simulator");
        }
        const remoteSim = remoteWin.TaaleelahTvSimulator;
        if (!remoteSim) return;
        this._ws.remoteSim = remoteSim;

        await remoteSim.attachHeadless({
          onChange: () => {
            if (!this._ws || !this._ws.open) return;
            this._updateWorkspaceHeaderBadges();
            this._renderWorkspaceBotsPanel();
          }
        });

        if (this._ws.autoProvision && !this._ws.provisioned) {
          this._ws.provisioned = true;
          await remoteSim.addBots({ count: this._ws.botCount, role: "player" });
          if (this._ws.audienceCount > 0) {
            await remoteSim.addBots({ count: this._ws.audienceCount, role: "audience" });
          }
          remoteSim.setAutoPlay(true);
          this._ws.statusText = `✅ الغرفة ${roomCode} جاهزة فوراً مع ${this._ws.botCount} بوتات + ${this._ws.audienceCount} جمهور (اللعب التلقائي مفعّل)!`;
        }

        this._updateWorkspaceHeaderBadges();
        this._renderWorkspaceBotsPanel();
      } catch (err) {
        this._ws.statusText = `⚠️ تعذّر تجهيز البوتات تلقائياً: ${(err && err.message) || ""}`;
        this._renderWorkspaceBotsPanel();
      }
    }

    _updateWorkspaceHeaderBadges() {
      if (!this._ws || !this._ws.el) return;
      const remoteSim = this._ws.remoteSim;
      const room = remoteSim && remoteSim._room;
      const players = remoteSim && room ? remoteSim._getPlayersList(room) : [];
      const activeCount = players.filter((p) => p.role !== "audience" && p.online !== false).length;
      const audCount = players.filter((p) => p.role === "audience" && p.online !== false).length;

      const countPill = this._ws.el.querySelector("#tv-ws-count-pill");
      if (countPill) {
        countPill.textContent = `👥 ${activeCount} لاعبين${audCount > 0 ? ` • 👀 ${audCount}` : ""}${remoteSim && remoteSim._autoPlay ? " • 🤖" : ""}`;
      }
    }

    _applyWorkspaceTabClasses() {
      if (!this._ws || !this._ws.el) return;
      const el = this._ws.el;
      const isDesktop = window.innerWidth >= 1024;
      const tvPane = el.querySelector("#tv-ws-pane-tv");
      const remotePane = el.querySelector("#tv-ws-pane-remote");
      const botsPane = el.querySelector("#tv-ws-pane-bots");

      if (isDesktop) {
        if (tvPane) tvPane.classList.add("is-active");
        if (remotePane) remotePane.classList.toggle("is-active", this._ws.desktopSideTab === "remote");
        if (botsPane) botsPane.classList.toggle("is-active", this._ws.desktopSideTab === "bots");
      } else {
        if (tvPane) tvPane.classList.toggle("is-active", this._ws.mobileTab === "tv");
        if (remotePane) remotePane.classList.toggle("is-active", this._ws.mobileTab === "remote");
        if (botsPane) botsPane.classList.toggle("is-active", this._ws.mobileTab === "bots");
      }

      el.querySelectorAll("[data-ws-mobile-tab]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.wsMobileTab === this._ws.mobileTab);
      });
      el.querySelectorAll("[data-ws-desktop-tab]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.wsDesktopTab === this._ws.desktopSideTab);
      });
    }

    _bindWorkspaceChromeEvents() {
      if (!this._ws || !this._ws.el) return;
      const el = this._ws.el;

      const closeBtn = el.querySelector("#tv-ws-btn-close");
      if (closeBtn) closeBtn.addEventListener("click", () => this.closeAdminWorkspace());

      const freshBtn = el.querySelector("#tv-ws-btn-fresh-room");
      if (freshBtn) {
        freshBtn.addEventListener("click", () => {
          this.openAdminWorkspace({ autoProvision: true, botCount: 6, audienceCount: 2 });
        });
      }

      const audioBtn = el.querySelector("#tv-ws-btn-unlock-audio");
      if (audioBtn) {
        audioBtn.addEventListener("click", () => {
          try {
            const tvWin = this._ws && this._ws.tvIframe && this._ws.tvIframe.contentWindow;
            if (tvWin && tvWin.TaaleelahTvAudio) {
              tvWin.TaaleelahTvAudio.setMuted(false);
              tvWin.TaaleelahTvAudio.unlock({ silent: true });
              if (typeof tvWin.TaaleelahTvAudio.unlockSpeech === "function") {
                tvWin.TaaleelahTvAudio.unlockSpeech({ playTestClip: true });
              }
            }
            if (tvWin && tvWin.TaaleelahTvView) {
              tvWin.TaaleelahTvView.soundEnabled = true;
              tvWin.TaaleelahTvView._render();
            }
            audioBtn.textContent = "🔊 الصوت مفعّل";
          } catch (_e) {}
        });
      }

      el.querySelectorAll("[data-ws-mobile-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this._ws) return;
          this._ws.mobileTab = btn.dataset.wsMobileTab || "remote";
          this._applyWorkspaceTabClasses();
          if (this._ws.mobileTab === "bots") this._renderWorkspaceBotsPanel();
        });
      });

      el.querySelectorAll("[data-ws-desktop-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this._ws) return;
          this._ws.desktopSideTab = btn.dataset.wsDesktopTab || "remote";
          this._applyWorkspaceTabClasses();
          if (this._ws.desktopSideTab === "bots") this._renderWorkspaceBotsPanel();
        });
      });
    }

    _renderWorkspaceBotsPanel() {
      if (!this._ws || !this._ws.el) return;
      const mount = this._ws.el.querySelector("#tv-ws-bots-mount");
      if (!mount) return;

      const remoteSim = this._ws.remoteSim;
      if (!remoteSim) {
        mount.innerHTML = `<div class="tv-ws-loading-box">${escapeHtml(this._ws.statusText || "⏳ جاري تجهيز محاكي البوتات...")}</div>`;
        return;
      }

      const room = remoteSim._room || {};
      const players = remoteSim._getPlayersList(room);
      const activePlayers = players.filter((p) => p.role !== "audience" && p.online !== false);
      const botPlayers = players.filter((p) => p.isBot);
      const audCount = players.filter((p) => p.role === "audience" && p.online !== false).length;
      const pub = room && room.partyGame && room.partyGame.public;
      const selPlayer = players.find((p) => p.id === this._ws.previewPlayerId) || null;
      const sec = selPlayer && remoteSim._secretsCache ? remoteSim._secretsCache[selPlayer.id] : null;

      let previewHtml = "";
      if (selPlayer) {
        let inner = `<div style="font-size:0.82rem;color:#cbd5e1;">⏳ ابدأ جولة (مافيا / مين برا السالفة / من غير كلام) لمعاينة بطاقة «${escapeHtml(selPlayer.name)}» السرية.</div>`;
        if (selPlayer.role === "audience") {
          inner = `<div style="font-size:0.82rem;color:#cbd5e1;">👀 «${escapeHtml(selPlayer.name)}» في وضع الجمهور (تفاعل فقط — بدون أسرار).</div>`;
        } else if (pub && pub.gameType) {
          const isPeeking = Boolean(this._ws.previewPeeking);
          let secretContent = "";
          if (pub.gameType === "mafia") {
            const roleLabel = (sec && sec.roleLabel) || "مواطن";
            const roleIcon = (sec && sec.roleIcon) || "🧑";
            const allies = sec && Array.isArray(sec.mafiaAllies) ? sec.mafiaAllies : [];
            const detRes = sec && sec.detectiveResult;
            secretContent = `
              <div style="font-size:1.05rem;font-weight:900;color:#fff;">${escapeHtml(roleIcon)} ${escapeHtml(roleLabel)}</div>
              ${allies.length > 0 ? `<div style="font-size:0.8rem;color:#cbd5e1;margin-top:4px;">🤝 فريق المافيا: ${escapeHtml(allies.join("، "))}</div>` : ""}
              ${detRes ? `<div style="font-size:0.8rem;color:#fde68a;margin-top:4px;">🔍 فحص ${escapeHtml(detRes.targetName)}: ${detRes.isMafia ? "مافيا!" : "بريء"}</div>` : ""}
            `;
          } else if (pub.gameType === "out_of_loop") {
            const isOut = Boolean(sec && sec.isOutOfLoop);
            secretContent = `<div style="font-size:1.05rem;font-weight:900;color:#fff;">${isOut ? "🕵️ أنت برا السالفة!" : `🔑 ${escapeHtml((sec && sec.word) || "...")}`}</div>`;
          } else if (pub.gameType === "charades") {
            secretContent =
              pub.actorPlayerId === selPlayer.id
                ? `<div style="font-size:1.05rem;font-weight:900;color:#fff;">🎭 ${escapeHtml((sec && sec.secretWord) || "...")}</div>`
                : `<div style="font-size:0.84rem;color:#cbd5e1;">🎬 الممثّل الحالي هو ${escapeHtml(pub.actorPlayerName || "لاعب")}</div>`;
          }
          inner = `
            <div id="tv-ws-preview-shield" class="tv-ws-shield${isPeeking ? " is-open" : ""}">
              ${isPeeking ? secretContent : `<div style="font-weight:800;color:#fde68a;">👁️ اضغط لكشف بطاقة «${escapeHtml(selPlayer.name)}» السرية</div>`}
            </div>
          `;
        }
        previewHtml = `<div id="tv-ws-preview-card" class="tv-ws-card">${inner}</div>`;
      }

      mount.innerHTML = `
        <div class="tv-ws-toast">${escapeHtml(remoteSim._statusMsg || this._ws.statusText)}</div>

        <div class="tv-ws-card">
          <div class="tv-ws-card-title">📊 حالة الغرفة (${escapeHtml(this._ws.roomCode || "----")})</div>
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:0.84rem;color:#e2e8f0;">
            <span>👥 اللاعبون: <strong style="color:#fde68a;">${activePlayers.length}</strong></span>
            <span>🤖 بوتات: <strong style="color:#7dd3fc;">${botPlayers.length}</strong></span>
            <span>👀 جمهور: <strong style="color:#a7f3d0;">${audCount}</strong></span>
          </div>
        </div>

        <div class="tv-ws-card">
          <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;">
            <div>
              <strong style="display:block;font-size:0.88rem;color:#fff;">🤖 تشغيل البوتات تلقائياً</strong>
              <small style="font-size:0.76rem;color:#94a3b8;">جاهز + أدوار المافيا الليلية + التصويت والتخمين تلقائياً</small>
            </div>
            <input type="checkbox" id="tv-ws-chk-autoplay" style="width:22px;height:22px;accent-color:#38bdf8;cursor:pointer;" ${remoteSim._autoPlay ? "checked" : ""} />
          </label>
        </div>

        <div class="tv-ws-card">
          <div class="tv-ws-card-title">👥 إضافة لاعبين وجمهور وهمي</div>
          <div class="tv-ws-g3">
            <button type="button" id="tv-ws-add-4" class="tv-ws-btn">+4 لاعبين</button>
            <button type="button" id="tv-ws-add-6" class="tv-ws-btn">+6 لاعبين</button>
            <button type="button" id="tv-ws-add-aud" class="tv-ws-btn">+2 جمهور</button>
          </div>
        </div>

        <div class="tv-ws-card">
          <div class="tv-ws-card-title">⚡ اختبارات لحظية</div>
          <div class="tv-ws-g2">
            <button type="button" id="tv-ws-btn-buzz" class="tv-ws-btn is-amber">⚡ بوت يكبس الجرس</button>
            <button type="button" id="tv-ws-btn-wave" class="tv-ws-btn is-purple">🔥 موجة تفاعلات</button>
          </div>
        </div>

        <div class="tv-ws-card">
          <label class="tv-ws-card-title" for="tv-ws-preview-sel">👤 معاينة شاشة أي بوت (معزولة عن التلفزيون)</label>
          <select id="tv-ws-preview-sel" class="tv-ws-select">
            <option value="__none__"${this._ws.previewPlayerId === "__none__" ? " selected" : ""}>— اختر لاعباً لمعاينة بطاقته السرية —</option>
            ${players
              .map(
                (p) =>
                  `<option value="${escapeHtml(p.id)}"${this._ws.previewPlayerId === p.id ? " selected" : ""}>${p.role === "audience" ? "👀" : p.isBot ? "🤖" : "👑"} ${escapeHtml(p.name)}</option>`
              )
              .join("")}
          </select>
          ${previewHtml}
        </div>

        <button type="button" id="tv-ws-btn-clear" class="tv-ws-btn is-danger">🧹 مسح البوتات وتصفير الغرفة</button>
      `;

      const bind = (sel, fn) => {
        const n = mount.querySelector(sel);
        if (n) n.addEventListener("click", fn);
      };
      bind("#tv-ws-add-4", () => remoteSim.addBots({ count: 4, role: "player" }));
      bind("#tv-ws-add-6", () => remoteSim.addBots({ count: 6, role: "player" }));
      bind("#tv-ws-add-aud", () => remoteSim.addBots({ count: 2, role: "audience" }));
      bind("#tv-ws-btn-buzz", () => remoteSim.triggerBotBuzz());
      bind("#tv-ws-btn-wave", () => remoteSim.triggerReactionWave());
      bind("#tv-ws-btn-clear", () => remoteSim.clearBotsAndReset());

      const autoChk = mount.querySelector("#tv-ws-chk-autoplay");
      if (autoChk) {
        autoChk.addEventListener("change", () => remoteSim.setAutoPlay(Boolean(autoChk.checked)));
      }
      const prevSel = mount.querySelector("#tv-ws-preview-sel");
      if (prevSel) {
        prevSel.addEventListener("change", () => {
          this._ws.previewPlayerId = prevSel.value || "__none__";
          this._ws.previewPeeking = false;
          if (this._ws.previewPlayerId !== "__none__") {
            remoteSim._syncSecretsIfNeeded(remoteSim._room, { force: true }).catch(() => {});
          }
          this._renderWorkspaceBotsPanel();
        });
      }
      const shield = mount.querySelector("#tv-ws-preview-shield");
      if (shield) {
        shield.addEventListener("click", () => {
          this._ws.previewPeeking = !this._ws.previewPeeking;
          this._renderWorkspaceBotsPanel();
        });
      }
    }
  }

  window.TaaleelahTvSimulator = new TaaleelahTvAdminSimulator();
})();
