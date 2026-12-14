/**
 * محرك ألعاب الحفلات بالشاشات غير المتماثلة (Asymmetric Screens) لغرف «تعليلة TV»
 * -------------------------------------------------------------------------------
 * يدعم لعبتين متكاملتين مع عزل صارم للأسرار (Zero-Leak Architecture):
 * 1) مين برا السالفة (Out of the Loop) — يستخدم بنك كلمات وفئات window.SeenJeemBaraSalfaBank.
 * 2) المافيا (Mafia) — توزيع أدوار ذكي (مافيا، طبيب، محقق، مواطن)، ليل سري، فحص فوري للمحقق،
 *    كشف صباحي درامي، تصويت نهاري، وتحقق تلقائي من شروط الفوز.
 *
 * البنية في Firebase:
 * - tvRooms/{roomCode}/partyGame/public            (للتلفزيون واللاعبين والجمهور — خالٍ من الأسرار 100%)
 * - tvRooms/{roomCode}/partyGame/secrets/{playerId} (للاعب صاحب الـ playerId فقط)
 * - tvRooms/{roomCode}/partyGame/actions/{roundId}/{phase}/{playerId} (تصويت وإجراءات سرية)
 * - tvRooms/{roomCode}/partyGame/hostPrivate       (بيانات إدارة الجولة على هاتف المُقدّم فقط)
 */
(function () {
  "use strict";

  const MAFIA_ROLES = Object.freeze({
    mafia: {
      id: "mafia",
      label: "مافيا",
      icon: "🕵️",
      team: "mafia",
      description: "تعاون سراً مع زملائك لاختيار ضحية كل ليلة دون أن يكشفك المواطنون."
    },
    doctor: {
      id: "doctor",
      label: "الطبيب",
      icon: "🩺",
      team: "citizens",
      description: "اختر كل ليلة لاعباً لحمايته سراً من محاولة إقصاء المافيا."
    },
    detective: {
      id: "detective",
      label: "المحقق",
      icon: "🔍",
      team: "citizens",
      description: "افحص لاعباً واحداً كل ليلة لتصلك الحقيقة فوراً على جوالك فقط (مافيا أو بريء)."
    },
    citizen: {
      id: "citizen",
      label: "مواطن",
      icon: "🏘️",
      team: "citizens",
      description: "راقب النقاشات، اكتشف أفراد المافيا، وصوّت لإقصائهم لحماية المدينة."
    }
  });

  function shuffle(arr) {
    const out = Array.isArray(arr) ? arr.slice() : [];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function generateRoundId(prefix = "pg") {
    const rand =
      typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues
        ? Array.from(window.crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("")
        : Math.random().toString(36).slice(2, 10);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  function getActiveRoomPlayers(room) {
    const map = (room && room.players) || {};
    return Object.keys(map)
      .map((id) => ({ id, ...map[id] }))
      .filter((p) => p && p.name && p.role !== "audience" && p.online !== false)
      .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0));
  }

  function getOutOfLoopCategories() {
    if (window.SeenJeemBaraSalfaBank && typeof window.SeenJeemBaraSalfaBank.getAllCategories === "function") {
      return window.SeenJeemBaraSalfaBank.getAllCategories().map((c) => ({
        id: c.id,
        name: c.name,
        icon: c.icon || "🕵️",
        wordsCount: Array.isArray(c.words) ? c.words.length : 0
      }));
    }
    return [
      { id: "fallback_food", name: "أكلات شعبية", icon: "🍽️", wordsCount: 8 }
    ];
  }

  function drawOutOfLoopWord(categoryId = "random", selectedSubcategoryIds = []) {
    const bank = window.SeenJeemBaraSalfaBank;
    if (bank && typeof bank.drawWordAndChoices === "function") {
      const cleanSubs = Array.isArray(selectedSubcategoryIds)
        ? selectedSubcategoryIds.map((x) => String(x || "").trim()).filter(Boolean)
        : [];
      let targetCatId = categoryId;
      if (cleanSubs.length > 0) {
        targetCatId = cleanSubs[Math.floor(Math.random() * cleanSubs.length)];
      } else if (!targetCatId || targetCatId === "random" || targetCatId === "all") {
        const picked = typeof bank.pickRandomCategory === "function" ? bank.pickRandomCategory() : null;
        targetCatId = (picked && picked.id) || "bs_food";
      }
      const drawn = bank.drawWordAndChoices(targetCatId);
      if (drawn && drawn.secretWord) {
        const distractors = (drawn.guessChoices || []).filter((w) => w !== drawn.secretWord).slice(0, 5);
        return {
          categoryId: drawn.category.id,
          categoryName: drawn.category.name,
          categoryIcon: drawn.category.icon || "🕵️",
          secretWord: drawn.secretWord,
          guessOptions: shuffle([drawn.secretWord, ...distractors])
        };
      }
    }

    const fallbackWords = ["منسف", "شاورما", "فلافل", "مقلوبة", "كنافة", "مسخن", "كبسة", "بيتزا"];
    const secretWord = fallbackWords[Math.floor(Math.random() * fallbackWords.length)];
    const distractors = shuffle(fallbackWords.filter((w) => w !== secretWord)).slice(0, 5);
    return {
      categoryId: "fallback_food",
      categoryName: "أكلات شعبية",
      categoryIcon: "🍽️",
      secretWord,
      guessOptions: shuffle([secretWord, ...distractors])
    };
  }

  function formatWordCountHint(wordText) {
    const words = String(wordText || "").trim().split(/\s+/).filter(Boolean);
    const n = words.length;
    if (n <= 1) return "كلمة واحدة";
    if (n === 2) return "كلمتان";
    if (n <= 10) return `${n} كلمات`;
    return `${n} كلمة`;
  }

  function getCharadesSubcategories() {
    if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.getCharadesCategories === "function") {
      const list = window.TaaleelahTvRoomSync.getCharadesCategories();
      if (Array.isArray(list) && list.length > 0) {
        return list.map((c) => ({
          id: c.id,
          name: c.name,
          icon: c.icon || "🎭",
          questionsCount: Array.isArray(c.questions) ? c.questions.length : 0,
          questions: c.questions || []
        }));
      }
    }
    return [
      {
        id: "mgk-fallback",
        name: "تمثيل منوّع",
        icon: "🎭",
        questionsCount: 6,
        questions: [
          { id: "mgk_fb_1", answer: "طبيب أسنان", hint: "مهنة طبية" },
          { id: "mgk_fb_2", answer: "سباق سيارات", hint: "رياضة سريعة" },
          { id: "mgk_fb_3", answer: "تحضير القهوة", hint: "عادة صباحية" },
          { id: "mgk_fb_4", answer: "غواص بحري", hint: "تحت الماء" },
          { id: "mgk_fb_5", answer: "حارس مرمى", hint: "كرة قدم" },
          { id: "mgk_fb_6", answer: "عازف كمان", hint: "موسيقى" }
        ]
      }
    ];
  }

  function buildCharadesDeck(selectedSubcategoryIds = []) {
    const allCats = getCharadesSubcategories();
    const cleanSubs = Array.isArray(selectedSubcategoryIds)
      ? Array.from(new Set(selectedSubcategoryIds.map((x) => String(x || "").trim()).filter(Boolean)))
      : [];
    const subSet = new Set(cleanSubs);
    const chosenCats = cleanSubs.length > 0 ? allCats.filter((c) => subSet.has(c.id)) : allCats;
    const activeCats = chosenCats.length > 0 ? chosenCats : allCats;

    const cards = [];
    activeCats.forEach((cat) => {
      (cat.questions || []).forEach((q, idx) => {
        const word = String((q && q.answer) || "").trim();
        if (!word) return;
        cards.push({
          id: String((q && q.id) || `${cat.id}_${idx}`),
          categoryId: cat.id,
          categoryName: cat.name,
          categoryIcon: cat.icon || "🎭",
          secretWord: word,
          explanation: String((q && q.explanation) || "").trim(),
          hint: String((q && q.hint) || "").trim(),
          wordCountHint: formatWordCountHint(word)
        });
      });
    });

    return shuffle(cards);
  }

  function buildDiscussionPairs(players) {
    const ordered = shuffle(players);
    const pairs = [];
    for (let i = 0; i < ordered.length; i++) {
      const asker = ordered[i];
      const target = ordered[(i + 1) % ordered.length];
      pairs.push({
        askerId: asker.id,
        askerName: asker.name,
        targetId: target.id,
        targetName: target.name,
        index: i,
        total: ordered.length
      });
    }
    return pairs;
  }

  function getRecommendedMafiaCounts(playerCount) {
    const n = Math.max(4, Number(playerCount) || 4);
    const mafiaCount = n >= 9 ? 3 : n >= 6 ? 2 : 1;
    return {
      mafiaCount,
      doctorCount: 1,
      detectiveCount: 1,
      citizenCount: Math.max(1, n - mafiaCount - 2)
    };
  }

  class TaaleelahTvPartyGamesController {
    constructor() {
      this._autoResolveTimer = null;
      this._lastResolvedKey = "";
    }

    getMafiaRolesMeta() {
      return MAFIA_ROLES;
    }

    getOutOfLoopCategories() {
      return getOutOfLoopCategories();
    }

    getCharadesCategories() {
      return getCharadesSubcategories();
    }

    getRecommendedMafiaCounts(playerCount) {
      return getRecommendedMafiaCounts(playerCount);
    }

    /* =========================================================================
       1) لعبة «مين برا السالفة» (Out of the Loop)
       ========================================================================= */
    async startOutOfLoop({ categoryId = "random", selectedSubcategoryIds = [], outOfLoopCount = 1, discussionSec = 120 } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) {
        return { ok: false, error: "المُقدّم فقط يمكنه بدء اللعبة." };
      }

      const players = getActiveRoomPlayers(sync._lastRoomData);
      if (players.length < 3) {
        return { ok: false, error: "تحتاج لعبة «مين برا السالفة» إلى 3 لاعبين متصلين على الأقل (غير الجمهور)." };
      }

      const safeOolCount = players.length >= 6 && Number(outOfLoopCount) === 2 ? 2 : 1;
      const safeDiscSec = Math.max(30, Math.min(300, Number(discussionSec) || 120));
      const drawn = drawOutOfLoopWord(categoryId, selectedSubcategoryIds);
      const shuffledIds = shuffle(players.map((p) => p.id));
      const outOfLoopIds = shuffledIds.slice(0, safeOolCount);
      const oolSet = new Set(outOfLoopIds);
      const turnPairs = buildDiscussionPairs(players);
      const now = sync.getServerNow();
      const roundId = generateRoundId("ool");

      const prevPublic = (sync._lastRoomData.partyGame && sync._lastRoomData.partyGame.public) || {};
      const prevScores = (prevPublic.scores && typeof prevPublic.scores === "object") ? { ...prevPublic.scores } : {};
      players.forEach((p) => {
        if (!Number.isFinite(Number(prevScores[p.id]))) prevScores[p.id] = 0;
      });

      const secretsMap = {};
      players.forEach((p) => {
        const isOut = oolSet.has(p.id);
        secretsMap[p.id] = {
          gameType: "out_of_loop",
          roundId,
          isOutOfLoop: isOut,
          word: isOut ? null : drawn.secretWord,
          categoryName: drawn.categoryName,
          categoryIcon: drawn.categoryIcon,
          guessOptions: isOut ? drawn.guessOptions : null
        };
      });

      const publicState = {
        gameType: "out_of_loop",
        roundId,
        roundNumber: (Number(prevPublic.roundNumber) || 0) + 1,
        phase: "reveal",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        discussionSec: safeDiscSec,
        categoryName: drawn.categoryName,
        categoryIcon: drawn.categoryIcon,
        outOfLoopCount: safeOolCount,
        alivePlayerIds: players.map((p) => p.id),
        eliminatedPlayerIds: [],
        readyPlayerIds: {},
        votedPlayerIds: {},
        actedPlayerIds: {},
        turnPair: turnPairs[0] || null,
        revealBanner: null,
        exposedOutOfLoopIds: null,
        exposedOutOfLoopNames: null,
        winnerTeam: null,
        scores: prevScores,
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const hostPrivate = {
        gameType: "out_of_loop",
        roundId,
        secretWord: drawn.secretWord,
        outOfLoopIds,
        guessOptions: drawn.guessOptions,
        turnPairs,
        turnIndex: 0
      };

      this._lastResolvedKey = "";
      await sync.writePartyGameStart({
        publicState,
        secretsMap,
        hostPrivate,
        activeGame: "out_of_loop",
        activeGameName: "مين برا السالفة"
      });

      return { ok: true, roundId };
    }

    async advanceOutOfLoopToDiscussion() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "out_of_loop") return false;
      const now = sync.getServerNow();
      const dur = Math.max(30, Math.min(300, Number(pg.public.discussionSec) || 120));
      const pairs = (pg.hostPrivate && Array.isArray(pg.hostPrivate.turnPairs)) ? pg.hostPrivate.turnPairs : [];
      const firstPair = pairs[0] || pg.public.turnPair || null;

      await sync.updatePartyPublic({
        phase: "discussion",
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        turnPair: firstPair,
        revealBanner: null,
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      });
      return true;
    }

    async nextOutOfLoopTurnPair() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "out_of_loop" || !pg.hostPrivate) return false;
      const pairs = Array.isArray(pg.hostPrivate.turnPairs) ? pg.hostPrivate.turnPairs : [];
      if (pairs.length === 0) return false;
      const nextIdx = ((Number(pg.hostPrivate.turnIndex) || 0) + 1) % pairs.length;
      const now = sync.getServerNow();

      await sync.updatePartyHostPrivate({ turnIndex: nextIdx });
      await sync.updatePartyPublic({
        turnPair: pairs[nextIdx],
        sfx: { type: "tick", ts: now },
        updatedAt: now
      });
      return true;
    }

    async startOutOfLoopVoting() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "out_of_loop") return false;
      const now = sync.getServerNow();
      const dur = 45;

      await sync.updatePartyPublic({
        phase: "voting",
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        votedPlayerIds: {},
        revealBanner: null,
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      });
      return true;
    }

    async resolveOutOfLoopVoting() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "out_of_loop" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "voting") return false;

      const resolveKey = `${pg.public.roundId}:voting`;
      if (this._lastResolvedKey === resolveKey) return false;
      this._lastResolvedKey = resolveKey;

      const roomPlayers = (sync._lastRoomData && sync._lastRoomData.players) || {};
      const actions = await sync.readPartyPhaseActions(pg.public.roundId, "voting");
      const outOfLoopIds = Array.isArray(pg.hostPrivate.outOfLoopIds) ? pg.hostPrivate.outOfLoopIds : [];
      const oolSet = new Set(outOfLoopIds);

      const counts = Object.create(null);
      const scores = { ...(pg.public.scores || {}) };
      Object.keys(actions || {}).forEach((voterId) => {
        const act = actions[voterId];
        if (!act || !act.targetId) return;
        counts[act.targetId] = (counts[act.targetId] || 0) + 1;
        // كل لاعب يصوّت بشكل صحيح على الخارج عن السالفة يكسب +100 نقطة
        if (!oolSet.has(voterId) && oolSet.has(act.targetId)) {
          scores[voterId] = (Number(scores[voterId]) || 0) + 100;
        }
      });

      const voteTally = Object.keys(counts)
        .map((targetId) => ({
          targetId,
          targetName: (roomPlayers[targetId] && roomPlayers[targetId].name) || "لاعب",
          votes: counts[targetId]
        }))
        .sort((a, b) => b.votes - a.votes);

      const exposedNames = outOfLoopIds.map((id) => (roomPlayers[id] && roomPlayers[id].name) || "لاعب");
      const now = sync.getServerNow();
      const guessDur = 25;

      await sync.updatePartyPublic({
        phase: "final_guess",
        phaseDurationSec: guessDur,
        phaseEndsAtServer: now + guessDur * 1000,
        exposedOutOfLoopIds: outOfLoopIds,
        exposedOutOfLoopNames: exposedNames,
        scores,
        revealBanner: {
          icon: "🕵️",
          title: `اللي برا السالفة: ${exposedNames.join(" و ")}!`,
          subtitle: "الفرصة الأخيرة الآن — هل سيخمّن الكلمة السرية الصحيحة؟",
          outcome: "exposed",
          voteTally
        },
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      });

      return true;
    }

    async resolveOutOfLoopFinalGuess(forcedWord = null) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "out_of_loop" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "final_guess") return false;

      const resolveKey = `${pg.public.roundId}:final_guess`;
      if (this._lastResolvedKey === resolveKey) return false;
      this._lastResolvedKey = resolveKey;

      const actions = await sync.readPartyPhaseActions(pg.public.roundId, "final_guess");
      const outOfLoopIds = Array.isArray(pg.hostPrivate.outOfLoopIds) ? pg.hostPrivate.outOfLoopIds : [];
      const secretWord = String(pg.hostPrivate.secretWord || "");
      const roomPlayers = (sync._lastRoomData && sync._lastRoomData.players) || {};

      let guessedWord = forcedWord ? String(forcedWord) : "";
      let guesserId = outOfLoopIds[0] || "";
      Object.keys(actions || {}).forEach((pid) => {
        if (outOfLoopIds.includes(pid) && actions[pid] && actions[pid].guessedWord) {
          guessedWord = String(actions[pid].guessedWord);
          guesserId = pid;
        }
      });

      const guessCorrect = Boolean(guessedWord && secretWord && guessedWord === secretWord);
      const scores = { ...(pg.public.scores || {}) };
      if (guessCorrect) {
        outOfLoopIds.forEach((id) => {
          scores[id] = (Number(scores[id]) || 0) + 150;
        });
      }

      const exposedNames = outOfLoopIds.map((id) => (roomPlayers[id] && roomPlayers[id].name) || "لاعب");
      const winnerTeam = guessCorrect ? "out_of_loop" : "group";
      const now = sync.getServerNow();

      await sync.updatePartyPublic({
        phase: "summary",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        winnerTeam,
        scores,
        revealBanner: {
          icon: guessCorrect ? "🔥" : "🏆",
          title: guessCorrect
            ? `نجا ${exposedNames.join(" و ")} وخمّن الكلمة بنجاح!`
            : "فازت المجموعة! لم ينجح التخمين",
          subtitle: guessedWord
            ? `التخمين: «${guessedWord}» • الكلمة السرية كانت: «${secretWord}»`
            : `انتهى وقت التخمين • الكلمة السرية كانت: «${secretWord}»`,
          outcome: guessCorrect ? "out_of_loop_win" : "group_win",
          revealedWord: secretWord,
          guessedWord: guessedWord || null,
          guessCorrect,
          guesserName: (roomPlayers[guesserId] && roomPlayers[guesserId].name) || exposedNames[0] || "",
          voteTally: (pg.public.revealBanner && pg.public.revealBanner.voteTally) || []
        },
        sfx: { type: guessCorrect ? "win" : "correct", ts: now },
        updatedAt: now
      });

      // تحديث نقاط الفرق العامة أيضاً لبطاقة 9:16
      const teamTotals = { A: 0, B: 0 };
      Object.keys(scores).forEach((pid) => {
        const p = roomPlayers[pid];
        if (!p || p.role === "audience") return;
        const t = p.team === "B" ? "B" : "A";
        teamTotals[t] += Number(scores[pid]) || 0;
      });
      await sync._updateStatePatch({
        teamScores: teamTotals,
        updatedAt: now
      });

      return true;
    }

    /* =========================================================================
       2) لعبة «المافيا» (Mafia)
       ========================================================================= */
    async startMafia({ mafiaCount = null, doctorEnabled = true, detectiveEnabled = true, nightSec = 35, discussionSec = 90 } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) {
        return { ok: false, error: "المُقدّم فقط يمكنه بدء لعبة المافيا." };
      }

      const players = getActiveRoomPlayers(sync._lastRoomData);
      if (players.length < 4) {
        return { ok: false, error: "تحتاج لعبة «المافيا» إلى 4 لاعبين متصلين على الأقل (غير الجمهور)." };
      }

      const rec = getRecommendedMafiaCounts(players.length);
      const maxMafia = Math.max(1, Math.floor((players.length - 1) / 2));
      const mCount = Math.max(1, Math.min(maxMafia, Number(mafiaCount) || rec.mafiaCount));
      const hasDoc = Boolean(doctorEnabled) && players.length - mCount >= 2;
      const hasDet = Boolean(detectiveEnabled) && players.length - mCount - (hasDoc ? 1 : 0) >= 2;

      const roleBag = [];
      for (let i = 0; i < mCount; i++) roleBag.push("mafia");
      if (hasDoc) roleBag.push("doctor");
      if (hasDet) roleBag.push("detective");
      while (roleBag.length < players.length) roleBag.push("citizen");

      const shuffledRoles = shuffle(roleBag);
      const roleMap = {};
      players.forEach((p, idx) => {
        roleMap[p.id] = shuffledRoles[idx];
      });

      const mafiaIds = players.filter((p) => roleMap[p.id] === "mafia").map((p) => p.id);
      const roundId = generateRoundId("maf");
      const now = sync.getServerNow();

      const secretsMap = {};
      players.forEach((p) => {
        const rId = roleMap[p.id];
        const meta = MAFIA_ROLES[rId] || MAFIA_ROLES.citizen;
        const allies =
          rId === "mafia"
            ? mafiaIds
                .filter((id) => id !== p.id)
                .map((id) => (players.find((x) => x.id === id) || {}).name)
                .filter(Boolean)
            : null;
        secretsMap[p.id] = {
          gameType: "mafia",
          roundId,
          role: meta.id,
          roleLabel: meta.label,
          roleIcon: meta.icon,
          roleDescription: meta.description,
          mafiaAllies: allies && allies.length > 0 ? allies : null,
          detectiveResult: null
        };
      });

      const publicState = {
        gameType: "mafia",
        roundId,
        roundNumber: 1,
        nightNumber: 1,
        phase: "role_reveal",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        nightSec: Math.max(15, Math.min(120, Number(nightSec) || 35)),
        discussionSec: Math.max(30, Math.min(240, Number(discussionSec) || 90)),
        categoryName: `المافيا (${mCount} مافيا${hasDoc ? " • طبيب" : ""}${hasDet ? " • محقق" : ""})`,
        categoryIcon: "🕶️",
        alivePlayerIds: players.map((p) => p.id),
        eliminatedPlayerIds: [],
        readyPlayerIds: {},
        votedPlayerIds: {},
        actedPlayerIds: {},
        turnPair: null,
        revealBanner: null,
        winnerTeam: null,
        scores: {},
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const hostPrivate = {
        gameType: "mafia",
        roundId,
        roleMap,
        nightNumber: 1,
        detectiveAnsweredNights: {}
      };

      this._lastResolvedKey = "";
      await sync.writePartyGameStart({
        publicState,
        secretsMap,
        hostPrivate,
        activeGame: "mafia",
        activeGameName: "لعبة المافيا"
      });

      return { ok: true, roundId };
    }

    async startMafiaNight(nextNightNum = null) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia") return false;
      const nightNumber = Number(nextNightNum) || Number(pg.public.nightNumber) || 1;
      const dur = Math.max(15, Math.min(120, Number(pg.public.nightSec) || 35));
      const now = sync.getServerNow();

      await sync.updatePartyHostPrivate({ nightNumber });
      await sync.updatePartyPublic({
        nightNumber,
        phase: "night",
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        actedPlayerIds: {},
        votedPlayerIds: {},
        revealBanner: null,
        sfx: { type: "night", ts: now },
        updatedAt: now
      });
      return true;
    }

    _checkMafiaWin(aliveIds, roleMap) {
      const aliveMafia = aliveIds.filter((id) => roleMap[id] === "mafia").length;
      const aliveCitizens = aliveIds.length - aliveMafia;
      if (aliveMafia === 0) return "citizens";
      if (aliveMafia >= aliveCitizens) return "mafia";
      return null;
    }

    async resolveMafiaNight() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "night") return false;

      const nightNumber = Number(pg.public.nightNumber) || 1;
      const resolveKey = `${pg.public.roundId}:night_${nightNumber}`;
      if (this._lastResolvedKey === resolveKey) return false;
      this._lastResolvedKey = resolveKey;

      const phaseKey = `night_${nightNumber}`;
      const actions = await sync.readPartyPhaseActions(pg.public.roundId, phaseKey);
      const roleMap = pg.hostPrivate.roleMap || {};
      const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds.slice() : [];
      const eliminatedIds = Array.isArray(pg.public.eliminatedPlayerIds) ? pg.public.eliminatedPlayerIds.slice() : [];
      const roomPlayers = (sync._lastRoomData && sync._lastRoomData.players) || {};

      // حساب هدف المافيا بالأغلبية
      const mafiaVotes = Object.create(null);
      let doctorProtectedId = null;

      Object.keys(actions || {}).forEach((pid) => {
        if (!aliveIds.includes(pid)) return;
        const act = actions[pid];
        if (!act) return;
        if (roleMap[pid] === "mafia" && act.actionType === "kill" && act.targetId && aliveIds.includes(act.targetId)) {
          mafiaVotes[act.targetId] = (mafiaVotes[act.targetId] || 0) + 1;
        } else if (roleMap[pid] === "doctor" && act.actionType === "protect" && act.targetId && aliveIds.includes(act.targetId)) {
          doctorProtectedId = act.targetId;
        }
      });

      const sortedKills = Object.keys(mafiaVotes).sort((a, b) => mafiaVotes[b] - mafiaVotes[a]);
      const chosenVictimId = sortedKills[0] || null;
      const savedByDoctor = Boolean(chosenVictimId && doctorProtectedId && chosenVictimId === doctorProtectedId);
      const victimId = chosenVictimId && !savedByDoctor ? chosenVictimId : null;

      let nextAlive = aliveIds;
      let nextElim = eliminatedIds;
      let eliminatedInfo = null;
      if (victimId) {
        nextAlive = aliveIds.filter((id) => id !== victimId);
        nextElim = [...eliminatedIds, victimId];
        const vRole = MAFIA_ROLES[roleMap[victimId]] || MAFIA_ROLES.citizen;
        eliminatedInfo = {
          id: victimId,
          name: (roomPlayers[victimId] && roomPlayers[victimId].name) || "لاعب",
          roleLabel: vRole.label,
          roleIcon: vRole.icon
        };
      }

      const winnerTeam = this._checkMafiaWin(nextAlive, roleMap);
      const now = sync.getServerNow();

      if (winnerTeam) {
        return this._finalizeMafiaWinner(winnerTeam, nextAlive, nextElim, roleMap, roomPlayers, {
          icon: winnerTeam === "mafia" ? "🕵️" : "🏆",
          title: winnerTeam === "mafia" ? "فازت المافيا بالمدينة!" : "فاز المواطنون! تم تطهير المدينة",
          subtitle: eliminatedInfo
            ? `أُقصي ${eliminatedInfo.name} ليلاً وحُسمت المعركة!`
            : "انتهت المواجهة بنجاح!",
          eliminatedPlayer: eliminatedInfo,
          savedByDoctor
        });
      }

      await sync.updatePartyPublic({
        phase: "day_reveal",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        alivePlayerIds: nextAlive,
        eliminatedPlayerIds: nextElim,
        revealBanner: savedByDoctor
          ? {
              icon: "🩺✨",
              title: "نجح الطبيب في إنقاذ الضحية! لم يُقصَ أحد الليلة",
              subtitle: "أشرق الصباح بسلام على جميع سكان المدينة — استعدوا للنقاش!",
              outcome: "saved",
              savedByDoctor: true,
              eliminatedPlayer: null
            }
          : eliminatedInfo
            ? {
                icon: "🌅💀",
                title: `تم إقصاء ${eliminatedInfo.name} هذه الليلة`,
                subtitle: `كان دوره: ${eliminatedInfo.roleIcon} ${eliminatedInfo.roleLabel}`,
                outcome: "eliminated",
                savedByDoctor: false,
                eliminatedPlayer: eliminatedInfo
              }
            : {
                icon: "☀️🕊️",
                title: "ليلة هادئة! لم يُقصَ أحد الليلة",
                subtitle: "نجا جميع سكان المدينة — حان وقت النقاش الصباحي!",
                outcome: "peaceful",
                savedByDoctor: false,
                eliminatedPlayer: null
              },
        sfx: { type: "morning", ts: now },
        updatedAt: now
      });

      return true;
    }

    async startMafiaDiscussion() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia") return false;
      const dur = Math.max(30, Math.min(240, Number(pg.public.discussionSec) || 90));
      const now = sync.getServerNow();

      await sync.updatePartyPublic({
        phase: "day_discussion",
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      });
      return true;
    }

    async startMafiaDayVoting() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia") return false;
      const dur = 45;
      const now = sync.getServerNow();

      await sync.updatePartyPublic({
        phase: "day_voting",
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        votedPlayerIds: {},
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      });
      return true;
    }

    async resolveMafiaDayVoting() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "day_voting") return false;

      const nightNumber = Number(pg.public.nightNumber) || 1;
      const resolveKey = `${pg.public.roundId}:day_voting_${nightNumber}`;
      if (this._lastResolvedKey === resolveKey) return false;
      this._lastResolvedKey = resolveKey;

      const phaseKey = `day_voting_${nightNumber}`;
      const actions = await sync.readPartyPhaseActions(pg.public.roundId, phaseKey);
      const roleMap = pg.hostPrivate.roleMap || {};
      const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds.slice() : [];
      const eliminatedIds = Array.isArray(pg.public.eliminatedPlayerIds) ? pg.public.eliminatedPlayerIds.slice() : [];
      const roomPlayers = (sync._lastRoomData && sync._lastRoomData.players) || {};

      const counts = Object.create(null);
      let skipVotes = 0;

      Object.keys(actions || {}).forEach((voterId) => {
        if (!aliveIds.includes(voterId)) return;
        const act = actions[voterId];
        if (!act || !act.targetId) return;
        if (act.targetId === "skip") {
          skipVotes += 1;
        } else if (aliveIds.includes(act.targetId)) {
          counts[act.targetId] = (counts[act.targetId] || 0) + 1;
        }
      });

      const voteTally = Object.keys(counts)
        .map((targetId) => ({
          targetId,
          targetName: (roomPlayers[targetId] && roomPlayers[targetId].name) || "لاعب",
          votes: counts[targetId]
        }))
        .sort((a, b) => b.votes - a.votes);

      if (skipVotes > 0) {
        voteTally.push({ targetId: "skip", targetName: "تخطي التصويت", votes: skipVotes });
      }

      const topCandidate = voteTally.find((x) => x.targetId !== "skip");
      const secondCandidate = voteTally.filter((x) => x.targetId !== "skip")[1];
      const isTie = Boolean(topCandidate && secondCandidate && topCandidate.votes === secondCandidate.votes);
      const beatSkip = Boolean(topCandidate && topCandidate.votes > skipVotes);
      const eliminatedId = topCandidate && !isTie && beatSkip ? topCandidate.targetId : null;

      let nextAlive = aliveIds;
      let nextElim = eliminatedIds;
      let eliminatedInfo = null;
      if (eliminatedId) {
        nextAlive = aliveIds.filter((id) => id !== eliminatedId);
        nextElim = [...eliminatedIds, eliminatedId];
        const rMeta = MAFIA_ROLES[roleMap[eliminatedId]] || MAFIA_ROLES.citizen;
        eliminatedInfo = {
          id: eliminatedId,
          name: (roomPlayers[eliminatedId] && roomPlayers[eliminatedId].name) || "لاعب",
          roleLabel: rMeta.label,
          roleIcon: rMeta.icon
        };
      }

      const winnerTeam = this._checkMafiaWin(nextAlive, roleMap);
      const now = sync.getServerNow();

      if (winnerTeam) {
        return this._finalizeMafiaWinner(winnerTeam, nextAlive, nextElim, roleMap, roomPlayers, {
          icon: winnerTeam === "mafia" ? "🕵️👑" : "🏘️🏆",
          title: winnerTeam === "mafia" ? "فازت المافيا!" : "فاز المواطنون!",
          subtitle: eliminatedInfo
            ? `تم إقصاء ${eliminatedInfo.name} (${eliminatedInfo.roleIcon} ${eliminatedInfo.roleLabel}) وحُسمت الجولة!`
            : "انتهت اللعبة!",
          voteTally,
          eliminatedPlayer: eliminatedInfo
        });
      }

      await sync.updatePartyPublic({
        phase: "day_result",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        alivePlayerIds: nextAlive,
        eliminatedPlayerIds: nextElim,
        revealBanner: eliminatedInfo
          ? {
              icon: "⚖️",
              title: `قررت المدينة إقصاء ${eliminatedInfo.name}`,
              subtitle: `الكشف الرسمي للدور: ${eliminatedInfo.roleIcon} ${eliminatedInfo.roleLabel}`,
              outcome: "voted_out",
              voteTally,
              eliminatedPlayer: eliminatedInfo
            }
          : {
              icon: "🕊️",
              title: isTie ? "تعادل في الأصوات — لم يُقصَ أحد اليوم!" : "قررت المدينة تخطي الإقصاء اليوم",
              subtitle: "تستعد المدينة الآن لليلة جديدة...",
              outcome: "skipped",
              voteTally,
              eliminatedPlayer: null
            },
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      });

      return true;
    }

    async _finalizeMafiaWinner(winnerTeam, aliveIds, eliminatedIds, roleMap, roomPlayers, bannerBase) {
      const sync = window.TaaleelahTvRoomSync;
      const now = sync.getServerNow();
      const revealedPlayers = Object.keys(roleMap).map((pid) => {
        const meta = MAFIA_ROLES[roleMap[pid]] || MAFIA_ROLES.citizen;
        return {
          id: pid,
          name: (roomPlayers[pid] && roomPlayers[pid].name) || "لاعب",
          role: meta.id,
          roleLabel: meta.label,
          roleIcon: meta.icon,
          team: meta.team,
          alive: aliveIds.includes(pid)
        };
      });

      const scores = {};
      revealedPlayers.forEach((rp) => {
        const won = (winnerTeam === "mafia" && rp.role === "mafia") || (winnerTeam === "citizens" && rp.role !== "mafia");
        scores[rp.id] = won ? 300 : 50;
      });

      await sync.updatePartyPublic({
        phase: "summary",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        alivePlayerIds: aliveIds,
        eliminatedPlayerIds: eliminatedIds,
        winnerTeam,
        scores,
        finalRoles: revealedPlayers,
        revealBanner: {
          ...bannerBase,
          outcome: winnerTeam === "mafia" ? "mafia_win" : "citizens_win",
          revealedPlayers
        },
        sfx: { type: "win", ts: now },
        updatedAt: now
      });

      return true;
    }

    /* =========================================================================
       2ب) لعبة «من غير كلام» (Charades — Zero-Leak Asymmetric Screens)
       - الكلمة السرية تُرسل فقط في partyGame/secrets/{actorPlayerId} و hostPrivate
       - شاشة التلفزيون والجمهور لا تستلمان الكلمة مطلقاً أثناء phase === "acting"
       - لا تُكشف الكلمة على التلفزيون إلا بعد ضغط «صح» أو «تخطي» أو انتهاء الوقت
       ========================================================================= */
    async startCharades({
      selectedSubcategoryIds = [],
      durationSec = 90,
      actorPlayerId = null,
      teamNames = null
    } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) {
        return { ok: false, error: "المُقدّم فقط يمكنه بدء «من غير كلام»." };
      }

      const players = getActiveRoomPlayers(sync._lastRoomData);
      if (players.length < 1) {
        return { ok: false, error: "يلزم وجود لاعب واحد على الأقل لبدء لعبة «من غير كلام»." };
      }

      const cleanSubIds = Array.isArray(selectedSubcategoryIds)
        ? Array.from(new Set(selectedSubcategoryIds.map((x) => String(x || "").trim()).filter(Boolean)))
        : [];
      const deck = buildCharadesDeck(cleanSubIds);
      if (deck.length === 0) {
        return { ok: false, error: "لا توجد كلمات متاحة في الفئات المختارة." };
      }

      const chosenActor =
        (actorPlayerId && players.find((p) => p.id === actorPlayerId)) ||
        players.find((p) => p.id !== sync.getPlayerId()) ||
        players[0];

      const card = deck[0];
      const dur = Math.max(30, Math.min(180, Number(durationSec) || 90));
      const now = sync.getServerNow();
      const roundId = generateRoundId("chr");

      const prevState = (sync._lastRoomData && sync._lastRoomData.state) || {};
      const resolvedTeamNames = {
        A:
          (teamNames && teamNames.A && String(teamNames.A).trim().slice(0, 24)) ||
          (prevState.teamNames && prevState.teamNames.A) ||
          "الفريق الأول",
        B:
          (teamNames && teamNames.B && String(teamNames.B).trim().slice(0, 24)) ||
          (prevState.teamNames && prevState.teamNames.B) ||
          "الفريق الثاني"
      };
      const prevScores = (prevState.teamScores && typeof prevState.teamScores === "object")
        ? { A: Number(prevState.teamScores.A) || 0, B: Number(prevState.teamScores.B) || 0 }
        : { A: 0, B: 0 };

      const secretsMap = {};
      players.forEach((p) => {
        if (p.id === chosenActor.id) {
          secretsMap[p.id] = {
            gameType: "charades",
            roundId,
            isActor: true,
            cardNumber: 1,
            cardId: card.id,
            secretWord: card.secretWord,
            explanation: card.explanation,
            hint: card.hint,
            categoryName: card.categoryName,
            categoryIcon: card.categoryIcon,
            wordCountHint: card.wordCountHint
          };
        } else {
          secretsMap[p.id] = {
            gameType: "charades",
            roundId,
            isActor: false,
            actorId: chosenActor.id,
            actorName: chosenActor.name
          };
        }
      });

      const publicState = {
        gameType: "charades",
        roundId,
        roundNumber: 1,
        phase: "acting", // "acting" | "revealed" | "summary"
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        actorPlayerId: chosenActor.id,
        actorName: chosenActor.name,
        actorTeam: chosenActor.team === "B" ? "B" : "A",
        categoryId: card.categoryId,
        categoryName: card.categoryName,
        categoryIcon: card.categoryIcon || "🎭",
        wordCountHint: card.wordCountHint,
        selectedSubcategoryIds: cleanSubIds,
        cardNumber: 1,
        guessedCount: 0,
        skippedCount: 0,
        alivePlayerIds: players.map((p) => p.id),
        eliminatedPlayerIds: [],
        readyPlayerIds: {},
        votedPlayerIds: {},
        actedPlayerIds: {},
        teamNames: resolvedTeamNames,
        teamScores: prevScores,
        lastRevealedWord: null,
        revealBanner: null,
        winnerTeam: null,
        scores: {},
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const hostPrivate = {
        gameType: "charades",
        roundId,
        deck,
        deckIndex: 0,
        currentCard: card,
        actorPlayerId: chosenActor.id,
        selectedSubcategoryIds: cleanSubIds,
        durationSec: dur,
        processedActionKeys: {}
      };

      this._lastResolvedKey = "";
      await sync.writePartyGameStart({
        publicState,
        secretsMap,
        hostPrivate,
        activeGame: "charades",
        activeGameName: "من غير كلام"
      });
      await sync._updateStatePatch({
        selectedSubcategoryIds: cleanSubIds,
        teamNames: resolvedTeamNames,
        teamScores: prevScores,
        updatedAt: now
      });

      return { ok: true, roundId, actorPlayerId: chosenActor.id };
    }

    async markCharadesOutcome(outcome = "correct") {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "charades" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "acting") return false;

      const card = pg.hostPrivate.currentCard;
      if (!card || !card.secretWord) return false;

      const isCorrect = outcome === "correct";
      const isTimeout = outcome === "timeout";
      const actorTeam = pg.public.actorTeam === "B" ? "B" : "A";
      const teamScores = {
        A: Number(pg.public.teamScores && pg.public.teamScores.A) || 0,
        B: Number(pg.public.teamScores && pg.public.teamScores.B) || 0
      };
      if (isCorrect) {
        teamScores[actorTeam] += 100;
      }

      const nextGuessed = (Number(pg.public.guessedCount) || 0) + (isCorrect ? 1 : 0);
      const nextSkipped = (Number(pg.public.skippedCount) || 0) + (!isCorrect ? 1 : 0);
      const now = sync.getServerNow();
      const remMs = Number(pg.public.phaseEndsAtServer) > 0 ? Math.max(0, Number(pg.public.phaseEndsAtServer) - now) : 0;

      await sync.updatePartyHostPrivate({
        pausedRemainingMs: remMs
      });

      await sync.updatePartyPublic({
        phase: "revealed",
        phaseEndsAtServer: null,
        guessedCount: nextGuessed,
        skippedCount: nextSkipped,
        teamScores,
        lastRevealedWord: card.secretWord,
        revealBanner: {
          icon: isCorrect ? "✅🎉" : isTimeout ? "⏰" : "⏭️",
          title: isCorrect
            ? `أحسنت! +100 نقطة لـ «${(pg.public.teamNames && pg.public.teamNames[actorTeam]) || "الفريق"}»`
            : isTimeout
              ? "انتهى وقت الدور!"
              : "تم تخطي الكلمة",
          subtitle: `الكلمة كانت: «${card.secretWord}»`,
          outcome: isCorrect ? "correct" : isTimeout ? "timeout" : "skip",
          revealedWord: card.secretWord
        },
        sfx: { type: isCorrect ? "correct" : "wrong", ts: now },
        updatedAt: now
      });

      await sync._updateStatePatch({
        teamScores,
        updatedAt: now
      });

      return true;
    }

    async nextCharadesCard({ actorPlayerId = null, resetTimer = false } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "charades" || !pg.hostPrivate) return false;

      const players = getActiveRoomPlayers(sync._lastRoomData);
      if (players.length === 0) return false;

      const currentActorId = pg.public.actorPlayerId;
      let nextActor = players.find((p) => p.id === (actorPlayerId || currentActorId)) || players[0];
      const actorChanged = Boolean(actorPlayerId && actorPlayerId !== currentActorId);

      let deck = Array.isArray(pg.hostPrivate.deck) ? pg.hostPrivate.deck : [];
      let nextIdx = (Number(pg.hostPrivate.deckIndex) || 0) + 1;
      if (deck.length === 0 || nextIdx >= deck.length) {
        deck = buildCharadesDeck(pg.hostPrivate.selectedSubcategoryIds || []);
        nextIdx = 0;
      }
      const nextCard = deck[nextIdx];
      if (!nextCard) return false;

      const now = sync.getServerNow();
      const baseDurSec = Math.max(30, Math.min(180, Number(pg.hostPrivate.durationSec || pg.public.phaseDurationSec) || 90));
      const useFullTimer = resetTimer || actorChanged || !(Number(pg.hostPrivate.pausedRemainingMs) > 3000);
      const nextRemMs = useFullTimer ? baseDurSec * 1000 : Number(pg.hostPrivate.pausedRemainingMs);
      const nextCardNum = (Number(pg.public.cardNumber) || 1) + 1;

      // تحديث أسرار الممثّل الجديد فقط (وبقية اللاعبين بدون كلمة سرية)
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (p.id === nextActor.id) {
          await sync.writePlayerSecretPatch(p.id, {
            gameType: "charades",
            roundId: pg.public.roundId,
            isActor: true,
            cardNumber: nextCardNum,
            cardId: nextCard.id,
            secretWord: nextCard.secretWord,
            explanation: nextCard.explanation,
            hint: nextCard.hint,
            categoryName: nextCard.categoryName,
            categoryIcon: nextCard.categoryIcon,
            wordCountHint: nextCard.wordCountHint
          });
        } else {
          await sync.writePlayerSecretPatch(p.id, {
            gameType: "charades",
            roundId: pg.public.roundId,
            isActor: false,
            secretWord: null,
            explanation: null,
            hint: null,
            actorId: nextActor.id,
            actorName: nextActor.name
          });
        }
      }

      await sync.updatePartyHostPrivate({
        deck,
        deckIndex: nextIdx,
        currentCard: nextCard,
        actorPlayerId: nextActor.id,
        pausedRemainingMs: null
      });

      await sync.updatePartyPublic({
        phase: "acting",
        phaseDurationSec: baseDurSec,
        phaseEndsAtServer: now + nextRemMs,
        actorPlayerId: nextActor.id,
        actorName: nextActor.name,
        actorTeam: nextActor.team === "B" ? "B" : "A",
        categoryId: nextCard.categoryId,
        categoryName: nextCard.categoryName,
        categoryIcon: nextCard.categoryIcon || "🎭",
        wordCountHint: nextCard.wordCountHint,
        cardNumber: nextCardNum,
        lastRevealedWord: null,
        revealBanner: null,
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      });

      return true;
    }

    async switchCharadesActor(targetPlayerId = null) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "charades") return false;
      const players = getActiveRoomPlayers(sync._lastRoomData);
      if (players.length === 0) return false;

      let nextId = targetPlayerId;
      if (!nextId) {
        const curIdx = players.findIndex((p) => p.id === pg.public.actorPlayerId);
        nextId = players[(curIdx + 1) % players.length].id;
      }
      return this.nextCharadesCard({ actorPlayerId: nextId, resetTimer: true });
    }

    /* =========================================================================
       3) معالجة ردود المحقق الفورية والانتقال التلقائي (يعمل على هاتف المُقدّم فقط)
       ========================================================================= */
    handleHostActionsUpdate(roomData, hostPrivate, actionsByPhase) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !roomData || !hostPrivate) return;
      const pub = roomData.partyGame && roomData.partyGame.public;
      if (!pub || pub.roundId !== hostPrivate.roundId) return;

      const roomPlayers = roomData.players || {};

      // أ) في المافيا أثناء الليل: إرسال نتيجة الفحص الفورية للمحقق فور اختياره هدفاً!
      if (pub.gameType === "mafia" && pub.phase === "night") {
        const nightNum = Number(pub.nightNumber) || 1;
        const nightKey = `night_${nightNum}`;
        const nightActs = (actionsByPhase && actionsByPhase[nightKey]) || {};
        const roleMap = hostPrivate.roleMap || {};
        const answered = hostPrivate.detectiveAnsweredNights || {};

        Object.keys(nightActs).forEach((pid) => {
          if (roleMap[pid] === "detective" && !answered[nightKey]) {
            const act = nightActs[pid];
            if (act && act.actionType === "inspect" && act.targetId) {
              const targetRole = roleMap[act.targetId] || "citizen";
              const isMafia = targetRole === "mafia";
              const targetName = (roomPlayers[act.targetId] && roomPlayers[act.targetId].name) || "لاعب";
              answered[nightKey] = true;
              sync.updatePartyHostPrivate({ detectiveAnsweredNights: answered }).catch(() => {});
              sync
                .writePlayerSecretPatch(pid, {
                  detectiveResult: {
                    targetId: act.targetId,
                    targetName,
                    isMafia,
                    nightNumber: nightNum
                  }
                })
                .catch(() => {});
            }
          }
        });

        // انتقال تلقائي للصباح إذا أكمل جميع الأحياء ذوي الأدوار الفعالة إجراءاتهم (بعد مهلة قصيرة للمحقق)
        const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
        const requiredIds = aliveIds.filter((id) => roleMap[id] === "mafia" || roleMap[id] === "doctor" || roleMap[id] === "detective");
        const allSpecialsDone = requiredIds.length > 0 && requiredIds.every((id) => Boolean(nightActs[id]));
        if (allSpecialsDone && !this._autoResolveTimer) {
          this._autoResolveTimer = setTimeout(() => {
            this._autoResolveTimer = null;
            this.resolveMafiaNight().catch(() => {});
          }, 900);
        }
      }

      // ب) انتقال تلقائي في التصويت (مين برا السالفة أو المافيا) عند تصويت جميع المؤهلين
      if (pub.gameType === "out_of_loop" && pub.phase === "voting") {
        const votes = (actionsByPhase && actionsByPhase.voting) || {};
        const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
        if (aliveIds.length > 0 && aliveIds.every((id) => Boolean(votes[id])) && !this._autoResolveTimer) {
          this._autoResolveTimer = setTimeout(() => {
            this._autoResolveTimer = null;
            this.resolveOutOfLoopVoting().catch(() => {});
          }, 600);
        }
      }

      if (pub.gameType === "out_of_loop" && pub.phase === "final_guess") {
        const guesses = (actionsByPhase && actionsByPhase.final_guess) || {};
        const oolIds = Array.isArray(hostPrivate.outOfLoopIds) ? hostPrivate.outOfLoopIds : [];
        if (oolIds.some((id) => guesses[id] && guesses[id].guessedWord) && !this._autoResolveTimer) {
          this._autoResolveTimer = setTimeout(() => {
            this._autoResolveTimer = null;
            this.resolveOutOfLoopFinalGuess().catch(() => {});
          }, 450);
        }
      }

      if (pub.gameType === "mafia" && pub.phase === "day_voting") {
        const nightNum = Number(pub.nightNumber) || 1;
        const voteKey = `day_voting_${nightNum}`;
        const votes = (actionsByPhase && actionsByPhase[voteKey]) || {};
        const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
        if (aliveIds.length > 0 && aliveIds.every((id) => Boolean(votes[id])) && !this._autoResolveTimer) {
          this._autoResolveTimer = setTimeout(() => {
            this._autoResolveTimer = null;
            this.resolveMafiaDayVoting().catch(() => {});
          }, 600);
        }
      }

      // ج) معالجة أوامر الممثّل في لعبة «من غير كلام» (صح / تخطي / الكلمة التالية من جوال الممثّل)
      if (pub.gameType === "charades" && pub.actorPlayerId) {
        const cardNum = Number(pub.cardNumber) || 1;
        const phaseKey = `charades_card_${cardNum}`;
        const cardActs = (actionsByPhase && actionsByPhase[phaseKey]) || {};
        const actorAct = cardActs[pub.actorPlayerId];
        const processed = hostPrivate.processedActionKeys || {};
        if (actorAct && actorAct.actionType && actorAct.ts) {
          const actKey = `${phaseKey}:${actorAct.actionType}:${actorAct.ts}`;
          if (!processed[actKey]) {
            processed[actKey] = true;
            sync.updatePartyHostPrivate({ processedActionKeys: processed }).catch(() => {});
            if ((actorAct.actionType === "correct" || actorAct.actionType === "skip" || actorAct.actionType === "timeout") && pub.phase === "acting") {
              this.markCharadesOutcome(actorAct.actionType).catch(() => {});
            } else if (actorAct.actionType === "next_card" && pub.phase === "revealed") {
              this.nextCharadesCard({ resetTimer: false }).catch(() => {});
            }
          }
        }
      }
    }
  }

  window.TaaleelahTvPartyGames = new TaaleelahTvPartyGamesController();
})();
