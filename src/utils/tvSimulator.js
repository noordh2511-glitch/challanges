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
      return Boolean(
        typeof window !== "undefined" &&
          window.SeenJeemAdminConfig &&
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.SeenJeemAdminConfig.isCurrentUserAdmin()
      );
    } catch (_err) {
      return false;
    }
  }

  class TaaleelahTvAdminSimulator {
    constructor() {
      this._open = false;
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

    async open() {
      if (!isAdminAuthorized()) {
        this.close();
        return false;
      }
      const sync = window.TaaleelahTvRoomSync;
      if (!sync) return false;

      this._open = true;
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
  }

  window.TaaleelahTvSimulator = new TaaleelahTvAdminSimulator();
})();
