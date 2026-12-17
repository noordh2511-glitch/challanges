/**
 * قناة المزامنة الفورية لوضع الشاشتين (Dual-Screen Host & TV Display Live Sync)
 * - تعتمد على BroadcastChannel('seen-jeem-live-sync') بدون أي خادم
 * - تحفظ لقطة منقّاة خفيفة في sessionStorage داخل نافذة العرض للاستعادة الفورية عند التحديث (F5)
 * - تدعم نبض الاتصال الحي (PING / PONG كل 3 ثوانٍ) وتوجيه الصوت (PLAY_SFX) والاحتفالات (TRIGGER_CONFETTI)
 * - تطبق بروتوكول منع تسريب الإجابات قطعياً (Strict Anti-Spoiler Protocol) على مستوى البيانات المرسلة
 */
(function () {
  "use strict";

  const CHANNEL_NAME = "seen-jeem-live-sync";
  const DISPLAY_SNAPSHOT_KEY = "seen_jeem_display_snapshot_v1";
  const AUDIO_ROUTE_KEY = "seen_jeem_dual_audio_route_v1";
  const HEARTBEAT_INTERVAL_MS = 3000;
  const HEARTBEAT_TIMEOUT_MS = 7500;

  function isDisplayModeUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get("mode") || "").trim().toLowerCase() === "display";
    } catch (_err) {
      return false;
    }
  }

  function buildDisplayWindowUrl() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", "display");
      url.hash = "";
      return url.toString();
    } catch (_err) {
      return "?mode=display";
    }
  }

  function loadAudioRoutePreference() {
    try {
      const val = localStorage.getItem(AUDIO_ROUTE_KEY);
      return val === "host" ? "host" : "display";
    } catch (_err) {
      return "display";
    }
  }

  function saveAudioRoutePreference(route) {
    const clean = route === "host" ? "host" : "display";
    try {
      localStorage.setItem(AUDIO_ROUTE_KEY, clean);
    } catch (_err) {
      // تجاهل
    }
    return clean;
  }

  /**
   * حفظ لقطة منقّاة من الإجابات في sessionStorage داخل نافذة العرض للاستعادة الفورية عند التحديث
   */
  function saveDisplaySnapshotToSession(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    try {
      // عدم تخزين DataURL صوتي ضخم داخل sessionStorage لتفادي البطء أو تجاوز الحصة
      let toSave = snapshot;
      if (
        snapshot.questionView &&
        snapshot.questionView.audioChallenge &&
        typeof snapshot.questionView.audioChallenge.audioSrc === "string" &&
        /^data:audio\//i.test(snapshot.questionView.audioChallenge.audioSrc)
      ) {
        toSave = {
          ...snapshot,
          questionView: {
            ...snapshot.questionView,
            audioChallenge: { ...snapshot.questionView.audioChallenge, audioSrc: null }
          }
        };
      }
      sessionStorage.setItem(DISPLAY_SNAPSHOT_KEY, JSON.stringify(toSave));
    } catch (_err) {
      // تجاهل
    }
  }

  function loadDisplaySnapshotFromSession() {
    try {
      const raw = sessionStorage.getItem(DISPLAY_SNAPSHOT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function clearDisplaySnapshotFromSession() {
    try {
      sessionStorage.removeItem(DISPLAY_SNAPSHOT_KEY);
    } catch (_err) {
      // تجاهل
    }
  }

  /**
   * طبقة تنقية إضافية صارمة لمنع تسريب أي إجابة أو شرح أو تلميح غير مصرح به عبر القناة
   */
  function sanitizeSetupInfo(rawSetup) {
    if (!rawSetup || typeof rawSetup !== "object") return null;
    const rawNames = Array.isArray(rawSetup.teamNames)
      ? rawSetup.teamNames.filter((n) => typeof n === "string" && n.trim()).slice(0, 4)
      : [];
    const team1Name =
      typeof rawSetup.team1Name === "string" ? rawSetup.team1Name : rawNames[0] || "الفريق الأول";
    const team2Name =
      typeof rawSetup.team2Name === "string" ? rawSetup.team2Name : rawNames[1] || "الفريق الثاني";
    const teamNames = rawNames.length >= 2 ? rawNames : [team1Name, team2Name];
    return {
      team1Name,
      team2Name,
      teamNames,
      teamCount: teamNames.length,
      selectedCount: Number(rawSetup.selectedCount) || 0,
      message: typeof rawSetup.message === "string" ? rawSetup.message : ""
    };
  }

  function enforceAntiSpoilerOnSnapshot(rawSnapshot) {
    if (!rawSnapshot || typeof rawSnapshot !== "object") return null;

    const clean = {
      version: 1,
      sentAt: Date.now(),
      screen: rawSnapshot.screen || "setup", // "setup" | "board" | "question" | "final" | "winner"
      setupInfo: sanitizeSetupInfo(rawSnapshot.setupInfo),
      teams: Array.isArray(rawSnapshot.teams)
        ? rawSnapshot.teams.map((t) => ({
            id: t.id,
            name: t.name,
            score: Number(t.score) || 0,
            powerups: {
              doubleLeft: Number(t.powerups && t.powerups.doubleLeft) || 0,
              swapLeft: Number(t.powerups && t.powerups.swapLeft) || 0
            }
          }))
        : [],
      activeTurn: Number(rawSnapshot.activeTurn) || 0,
      doubleArmed: Boolean(rawSnapshot.doubleArmed),
      remainingPlayable: Number(rawSnapshot.remainingPlayable) || 0,
      totalSlots: Number(rawSnapshot.totalSlots) || 36,
      matchSettings: rawSnapshot.matchSettings || null,
      board: Array.isArray(rawSnapshot.board)
        ? rawSnapshot.board.map((bc) => ({
            category: {
              id: bc.category.id,
              name: bc.category.name,
              icon: bc.category.icon || "🎯",
              color: bc.category.color || "#06b6d4",
              image: typeof bc.category.image === "string" ? bc.category.image : ""
            },
            remainingInCat: Number(bc.remainingInCat) || 0,
            rightColumn: Array.isArray(bc.rightColumn)
              ? bc.rightColumn.map((s) => ({
                  points: Number(s.points) || 200,
                  played: Boolean(s.played),
                  winnerTeam: Number.isInteger(s.winnerTeam) ? s.winnerTeam : null,
                  recycled: Boolean(s.recycled),
                  hasQuestion: Boolean(s.hasQuestion)
                }))
              : [],
            leftColumn: Array.isArray(bc.leftColumn)
              ? bc.leftColumn.map((s) => ({
                  points: Number(s.points) || 200,
                  played: Boolean(s.played),
                  winnerTeam: Number.isInteger(s.winnerTeam) ? s.winnerTeam : null,
                  recycled: Boolean(s.recycled),
                  hasQuestion: Boolean(s.hasQuestion)
                }))
              : []
          }))
        : [],
      questionView: null,
      finalRoundView: null,
      blitzView: null,
      charadesSoloView: null,
      baraSalfaView: null,
      tournamentView: null,
      allPlay: null,
      winnerView: rawSnapshot.winnerView || null,
      intermission:
        rawSnapshot.intermission && typeof rawSnapshot.intermission === "object"
          ? {
              active: Boolean(rawSnapshot.intermission.active),
              message:
                typeof rawSnapshot.intermission.message === "string" &&
                rawSnapshot.intermission.message.trim()
                  ? rawSnapshot.intermission.message.trim().slice(0, 120)
                  : "استراحة قصيرة — نعود بعد قليل",
              totalSeconds: Math.max(0, Math.floor(Number(rawSnapshot.intermission.totalSeconds) || 0)),
              remainingSeconds: Math.max(
                0,
                Math.floor(Number(rawSnapshot.intermission.remainingSeconds) || 0)
              ),
              timer:
                rawSnapshot.intermission.timer && typeof rawSnapshot.intermission.timer === "object"
                  ? {
                      status: rawSnapshot.intermission.timer.status || "idle",
                      durationMs: Math.max(0, Number(rawSnapshot.intermission.timer.durationMs) || 0),
                      endAtMs: Number.isFinite(rawSnapshot.intermission.timer.endAtMs)
                        ? Number(rawSnapshot.intermission.timer.endAtMs)
                        : null,
                      remainingMs: Math.max(0, Number(rawSnapshot.intermission.timer.remainingMs) || 0)
                    }
                  : null
            }
          : { active: false, message: "استراحة قصيرة — نعود بعد قليل", totalSeconds: 0, remainingSeconds: 0, timer: null },
      displayPrefs:
        rawSnapshot.displayPrefs && typeof rawSnapshot.displayPrefs === "object"
          ? {
              theme:
                rawSnapshot.displayPrefs.theme === "royal-gold" ||
                rawSnapshot.displayPrefs.theme === "high-contrast"
                  ? rawSnapshot.displayPrefs.theme
                  : "dark-glass",
              tvScale: Math.min(
                130,
                Math.max(90, Math.round((Number(rawSnapshot.displayPrefs.tvScale) || 100) / 5) * 5)
              )
            }
          : null,
      audioSettings:
        rawSnapshot.audioSettings && typeof rawSnapshot.audioSettings === "object"
          ? {
              volume: Number(rawSnapshot.audioSettings.volume),
              muted: Boolean(rawSnapshot.audioSettings.muted),
              categoryPrefs: rawSnapshot.audioSettings.categoryPrefs || null
            }
          : null,
      wireless:
        rawSnapshot.wireless && typeof rawSnapshot.wireless === "object"
          ? {
              active: Boolean(rawSnapshot.wireless.active),
              roomCode: typeof rawSnapshot.wireless.roomCode === "string" ? rawSnapshot.wireless.roomCode : "",
              playerUrl: typeof rawSnapshot.wireless.playerUrl === "string" ? rawSnapshot.wireless.playerUrl : "",
              showQrOnTv: Boolean(rawSnapshot.wireless.showQrOnTv),
              joinLocked: Boolean(rawSnapshot.wireless.joinLocked),
              maxDevicesPerTeam: Number(rawSnapshot.wireless.maxDevicesPerTeam) === 1 ? 1 : 0,
              buzzer:
                rawSnapshot.wireless.buzzer && typeof rawSnapshot.wireless.buzzer === "object"
                  ? {
                      state: rawSnapshot.wireless.buzzer.state || "locked",
                      roundId: rawSnapshot.wireless.buzzer.roundId || "",
                      winnerTeamIdx: Number.isInteger(rawSnapshot.wireless.buzzer.winnerTeamIdx)
                        ? rawSnapshot.wireless.buzzer.winnerTeamIdx
                        : null,
                      winnerTeamName: rawSnapshot.wireless.buzzer.winnerTeamName || "",
                      runnerUpDeltaMs:
                        rawSnapshot.wireless.buzzer.runnerUpDeltaMs !== null &&
                        rawSnapshot.wireless.buzzer.runnerUpDeltaMs !== undefined
                          ? Number(rawSnapshot.wireless.buzzer.runnerUpDeltaMs)
                          : null
                    }
                  : null
            }
          : null
    };

    if (rawSnapshot.questionView && typeof rawSnapshot.questionView === "object") {
      const qv = rawSnapshot.questionView;
      const isDailyDouble = Boolean(qv.isDailyDouble);
      const dailyDoublePhase = isDailyDouble && qv.dailyDoublePhase === "wager" ? "wager" : "question";
      const isDailyDoubleWagerLocked = isDailyDouble && dailyDoublePhase === "wager";
      const allowAnswer = !isDailyDoubleWagerLocked && Boolean(qv.answerRevealed);
      const allowHint = !isDailyDoubleWagerLocked && Boolean(qv.hintRevealed);
      const isMemoryLocked =
        qv.visualType === "memory" &&
        (qv.memoryPhase === "ready" || qv.memoryPhase === "loading" || qv.memoryPhase === "viewing");

      clean.questionView = {
        questionId: typeof qv.questionId === "string" ? qv.questionId : "",
        categoryId: qv.categoryId || "",
        categoryName: qv.categoryName || "",
        categoryIcon: qv.categoryIcon || "🎯",
        categoryColor: qv.categoryColor || "#06b6d4",
        basePoints: Number(qv.basePoints) || 200,
        discountedBasePoints: Number(qv.discountedBasePoints) || Number(qv.basePoints) || 200,
        effectivePoints: Number(qv.effectivePoints) || Number(qv.basePoints) || 200,
        stealPoints: Number(qv.stealPoints) || 0,
        hintPenaltyPct: Number(qv.hintPenaltyPct) || 0,
        isDailyDouble,
        dailyDoublePhase,
        dailyDoubleWager: isDailyDouble ? Math.max(0, Number(qv.dailyDoubleWager) || 0) : 0,
        dailyDoubleMaxWager: isDailyDouble ? Math.max(0, Number(qv.dailyDoubleMaxWager) || 0) : 0,
        visualType: qv.visualType || "normal",
        isCharades: Boolean(qv.isCharades),
        charadesHeader:
          !isDailyDoubleWagerLocked && qv.isCharades && qv.charadesHeader ? qv.charadesHeader : null,
        phase: qv.phase || "answering", // "answering" | "steal-offer" | "steal-active" | "revealed" | "closing-preview"
        activeTeamAtOpen: Number(qv.activeTeamAtOpen) || 0,
        stealingTeamIdx: Number.isInteger(qv.stealingTeamIdx) ? qv.stealingTeamIdx : 0,
        doubleActive: Boolean(qv.doubleActive),
        hintRevealed: allowHint,
        answerRevealed: allowAnswer,

        // منع التسريب القطعي: لا يُمرَّر نص السؤال في مرحلة رهان المربع الذهبي ولا في وضع الذاكرة قبل انتهاء المعاينة ولا نص من غير كلام الخام
        questionText:
          isDailyDoubleWagerLocked || qv.isCharades || isMemoryLocked
            ? null
            : typeof qv.questionText === "string"
              ? qv.questionText
              : "",
        questionImage:
          isDailyDoubleWagerLocked ||
          (qv.visualType === "memory" && (qv.memoryPhase === "ready" || qv.memoryPhase === "question"))
            ? null
            : qv.questionImage || null,
        images: isDailyDoubleWagerLocked ? null : Array.isArray(qv.images) ? qv.images.slice() : null,
        showPlus: Boolean(qv.showPlus),
        differencesCount: qv.differencesCount || null,
        differencesFound: Math.max(0, Math.floor(Number(qv.differencesFound) || 0)),
        audioChallenge:
          !isDailyDoubleWagerLocked && qv.audioChallenge && typeof qv.audioChallenge === "object"
            ? {
                hasAudio: Boolean(qv.audioChallenge.hasAudio),
                audioSrc: typeof qv.audioChallenge.audioSrc === "string" ? qv.audioChallenge.audioSrc : null,
                clipStart: Math.max(0, Number(qv.audioChallenge.clipStart) || 0),
                clipEnd:
                  Number.isFinite(Number(qv.audioChallenge.clipEnd)) && Number(qv.audioChallenge.clipEnd) > 0
                    ? Number(qv.audioChallenge.clipEnd)
                    : null,
                playing: Boolean(qv.audioChallenge.playing),
                teaserActive: Boolean(qv.audioChallenge.teaserActive),
                currentTime: Math.max(0, Number(qv.audioChallenge.currentTime) || 0),
                duration: Math.max(0, Number(qv.audioChallenge.duration) || 0),
                volume: Number.isFinite(Number(qv.audioChallenge.volume)) ? Number(qv.audioChallenge.volume) : 0.85,
                route: qv.audioChallenge.route === "host" ? "host" : "display"
              }
            : null,
        videoScene:
          !isDailyDoubleWagerLocked && qv.videoScene && typeof qv.videoScene === "object"
            ? {
                videoType: qv.videoScene.videoType === "youtube" ? "youtube" : "mp4",
                videoUrl: typeof qv.videoScene.videoUrl === "string" ? qv.videoScene.videoUrl : "",
                videoId: typeof qv.videoScene.videoId === "string" ? qv.videoScene.videoId : "",
                videoMode: qv.videoScene.videoMode === "complete-scene" ? "complete-scene" : "scene-question",
                startTime: Math.max(0, Number(qv.videoScene.startTime) || 0),
                questionEndTime:
                  qv.videoScene.questionEndTime !== null &&
                  qv.videoScene.questionEndTime !== undefined &&
                  Number.isFinite(Number(qv.videoScene.questionEndTime)) &&
                  Number(qv.videoScene.questionEndTime) > 0
                    ? Number(qv.videoScene.questionEndTime)
                    : null,
                endTime:
                  qv.videoScene.endTime !== null &&
                  qv.videoScene.endTime !== undefined &&
                  Number.isFinite(Number(qv.videoScene.endTime)) &&
                  Number(qv.videoScene.endTime) > 0
                    ? Number(qv.videoScene.endTime)
                    : null,
                answerEndTime:
                  allowAnswer &&
                  qv.videoScene.answerEndTime !== null &&
                  qv.videoScene.answerEndTime !== undefined &&
                  Number.isFinite(Number(qv.videoScene.answerEndTime)) &&
                  Number(qv.videoScene.answerEndTime) > 0
                    ? Number(qv.videoScene.answerEndTime)
                    : null,
                revealEndTime:
                  allowAnswer &&
                  qv.videoScene.revealEndTime !== null &&
                  qv.videoScene.revealEndTime !== undefined &&
                  Number.isFinite(Number(qv.videoScene.revealEndTime)) &&
                  Number(qv.videoScene.revealEndTime) > 0
                    ? Number(qv.videoScene.revealEndTime)
                    : null,
                hasRevealSegment: Boolean(allowAnswer && qv.videoScene.hasRevealSegment)
              }
            : null,
        answerImageMode: qv.answerImageMode === "question" || qv.answerImageMode === "compare" ? qv.answerImageMode : "answer",
        blurLevel: qv.blurLevel || 18,
        halfBlur: qv.halfBlur || 9,
        blurReduced: Boolean(qv.blurReduced),
        zoomLevel: qv.zoomLevel || 3.8,
        halfZoom: qv.halfZoom || 2,
        zoomOrigin: qv.zoomOrigin || "center",
        zoomReduced: Boolean(qv.zoomReduced),

        // حالة المؤقت الحي (متطابقة لحظياً مع المقدّم + واصف الطابع الزمني لـ Firebase)
        timerRemaining: Math.max(0, Number(qv.timerRemaining) || 0),
        timerMax: Math.max(1, Number(qv.timerMax) || 60),
        timerMode: qv.timerMode || "main",
        timerRunning: Boolean(qv.timerRunning),
        timer:
          qv.timer && typeof qv.timer === "object"
            ? {
                status: qv.timer.status || "idle",
                durationMs: Math.max(0, Number(qv.timer.durationMs) || 0),
                endAtMs: Number.isFinite(qv.timer.endAtMs) ? Number(qv.timer.endAtMs) : null,
                remainingMs: Math.max(0, Number(qv.timer.remainingMs) || 0)
              }
            : null,
        charadesDuration: Number(qv.charadesDuration) || 60,
        charadesTimerStarted: Boolean(qv.charadesTimerStarted),
        memoryPhase: qv.memoryPhase || null,
        memoryRemaining: Math.max(0, Number(qv.memoryRemaining) || 0),
        memoryTotal: Math.max(1, Number(qv.memoryTotal) || 10),
        memoryTimer:
          qv.memoryTimer && typeof qv.memoryTimer === "object"
            ? {
                status: qv.memoryTimer.status || "idle",
                durationMs: Math.max(0, Number(qv.memoryTimer.durationMs) || 0),
                endAtMs: Number.isFinite(qv.memoryTimer.endAtMs) ? Number(qv.memoryTimer.endAtMs) : null,
                remainingMs: Math.max(0, Number(qv.memoryTimer.remainingMs) || 0)
              }
            : null,

        // لا يُمرَّر hint إلا بعد كشفه صراحةً من المقدّم
        hintText: allowHint && typeof qv.hintText === "string" ? qv.hintText : null,
        whoAmIRevealedClues:
          !isDailyDoubleWagerLocked && Array.isArray(qv.whoAmIRevealedClues) && qv.whoAmIRevealedClues.length > 0
            ? qv.whoAmIRevealedClues.map((c) => String(c || "").trim()).filter(Boolean)
            : null,
        whoAmICluePenalty: Number(qv.whoAmICluePenalty) > 0 ? Math.round(Number(qv.whoAmICluePenalty)) : 0,

        // لا تُمرَّر الإجابة أو الشرح أو صورة الإجابة أبداً إلا بعد كشفها صراحةً على الشاشة
        answerText: allowAnswer && typeof qv.answerText === "string" ? qv.answerText : null,
        explanationText:
          allowAnswer && typeof qv.explanationText === "string" ? qv.explanationText : null,
        answerImage: allowAnswer && typeof qv.answerImage === "string" ? qv.answerImage : null
      };
    }

    if (rawSnapshot.finalRoundView && typeof rawSnapshot.finalRoundView === "object") {
      const fv = rawSnapshot.finalRoundView;
      const phase =
        fv.phase === "question" || fv.phase === "reveal" ? fv.phase : "wager";
      const allowQuestion = phase === "question" || phase === "reveal";
      const allowReveal = phase === "reveal";

      clean.finalRoundView = {
        phase,
        triggerReason: fv.triggerReason || "tie-breaker",
        roundNumber: Number(fv.roundNumber) || 1,
        category: fv.category || { id: "", name: "", icon: "🏆", color: "#f59e0b" },
        timerRemaining: Number(fv.timerRemaining) || 0,
        timerMax: Number(fv.timerMax) || 60,
        timerRunning: Boolean(fv.timerRunning),
        timer:
          fv.timer && typeof fv.timer === "object"
            ? {
                status: fv.timer.status || "idle",
                durationMs: Math.max(0, Number(fv.timer.durationMs) || 0),
                endAtMs: Number.isFinite(fv.timer.endAtMs) ? Number(fv.timer.endAtMs) : null,
                remainingMs: Math.max(0, Number(fv.timer.remainingMs) || 0)
              }
            : null,
        stillTiedAfterReveal: allowReveal ? Boolean(fv.stillTiedAfterReveal) : false,
        participants: Array.isArray(fv.participants)
          ? fv.participants.map((p) => ({
              teamIdx: Number(p.teamIdx) || 0,
              teamId: p.teamId || "",
              name: p.name || "",
              score: Number(p.score) || 0,
              locked: Boolean(p.locked),
              wager: allowReveal && p.wager !== null ? Number(p.wager) || 0 : null,
              correct: allowReveal && p.correct !== null ? Boolean(p.correct) : null,
              rawDelta: allowReveal && p.rawDelta !== null ? Number(p.rawDelta) || 0 : null,
              effectiveDelta:
                allowReveal && p.effectiveDelta !== null ? Number(p.effectiveDelta) || 0 : null,
              prevScore: allowReveal && p.prevScore !== null ? Number(p.prevScore) || 0 : null,
              nextScore: allowReveal && p.nextScore !== null ? Number(p.nextScore) || 0 : null
            }))
          : [],
        questionText: allowQuestion && typeof fv.questionText === "string" ? fv.questionText : null,
        answerText: allowReveal && typeof fv.answerText === "string" ? fv.answerText : null,
        explanationText:
          allowReveal && typeof fv.explanationText === "string" ? fv.explanationText : null
      };
    }

    if (rawSnapshot.blitzView && typeof rawSnapshot.blitzView === "object") {
      const bv = rawSnapshot.blitzView;
      clean.blitzView = {
        mode: "blitz",
        phase: bv.phase || "ready",
        durationSeconds: Number(bv.durationSeconds) || 60,
        roundsPerTeam: Number(bv.roundsPerTeam) || 1,
        currentRoundForTeam: Number(bv.currentRoundForTeam) || 1,
        activeTeamIdx: Number(bv.activeTeamIdx) || 0,
        activeTeamName: bv.activeTeamName || "",
        activeTeamScore: Number(bv.activeTeamScore) || 0,
        teams: Array.isArray(bv.teams) ? bv.teams : [],
        timerRemaining: Number(bv.timerRemaining) || 0,
        timerMax: Number(bv.timerMax) || 60,
        timerRunning: Boolean(bv.timerRunning),
        timer:
          bv.timer && typeof bv.timer === "object"
            ? {
                status: bv.timer.status || "idle",
                durationMs: Math.max(0, Number(bv.timer.durationMs) || 0),
                endAtMs: Number.isFinite(bv.timer.endAtMs) ? Number(bv.timer.endAtMs) : null,
                remainingMs: Math.max(0, Number(bv.timer.remainingMs) || 0)
              }
            : null,
        currentStreak: Number(bv.currentStreak) || 0,
        lastFeedback: bv.lastFeedback || null,
        questionText: bv.phase === "playing" && typeof bv.questionText === "string" ? bv.questionText : null,
        categoryName: bv.phase === "playing" && typeof bv.categoryName === "string" ? bv.categoryName : null,
        categoryIcon: bv.categoryIcon || "⚡",
        turnSummary: bv.phase === "turn-summary" && Array.isArray(bv.turnSummary) ? bv.turnSummary : []
      };
    }

    if (rawSnapshot.charadesSoloView && typeof rawSnapshot.charadesSoloView === "object") {
      const cv = rawSnapshot.charadesSoloView;
      clean.charadesSoloView = {
        mode: "charades",
        phase: cv.phase || "ready",
        durationSeconds: Number(cv.durationSeconds) || 90,
        roundsPerTeam: Number(cv.roundsPerTeam) || 3,
        currentRoundForTeam: Number(cv.currentRoundForTeam) || 1,
        activeTeamIdx: Number(cv.activeTeamIdx) || 0,
        activeTeamName: cv.activeTeamName || "",
        activeTeamScore: Number(cv.activeTeamScore) || 0,
        teams: Array.isArray(cv.teams) ? cv.teams : [],
        timerRemaining: Number(cv.timerRemaining) || 0,
        timerMax: Number(cv.timerMax) || 90,
        timerRunning: Boolean(cv.timerRunning),
        timer:
          cv.timer && typeof cv.timer === "object"
            ? {
                status: cv.timer.status || "idle",
                durationMs: Math.max(0, Number(cv.timer.durationMs) || 0),
                endAtMs: Number.isFinite(cv.timer.endAtMs) ? Number(cv.timer.endAtMs) : null,
                remainingMs: Math.max(0, Number(cv.timer.remainingMs) || 0)
              }
            : null,
        lastFeedback: cv.lastFeedback || null,
        header: cv.phase === "playing" && cv.header ? cv.header : null,
        categoryName: cv.phase === "playing" && typeof cv.categoryName === "string" ? cv.categoryName : null,
        // منع تسريب الكلمة أو explanation نهائياً؛ التلميح فقط عند كشفه صراحةً
        hintText: cv.phase === "playing" && typeof cv.hintText === "string" ? cv.hintText : null,
        turnSummary: cv.phase === "turn-summary" && Array.isArray(cv.turnSummary) ? cv.turnSummary : []
      };
    }

    if (rawSnapshot.baraSalfaView && typeof rawSnapshot.baraSalfaView === "object") {
      const bsv = rawSnapshot.baraSalfaView;
      const ph = String(bsv.phase || "setup");
      const allowReveal = ph === "outsider_reveal" || ph === "outsider_guess" || ph === "round_results";
      const allowSecret = ph === "round_results";
      const allowChoices = ph === "outsider_guess" || ph === "round_results";

      clean.baraSalfaView = {
        phase: ph,
        playMode: bsv.playMode === "wireless" ? "wireless" : "local",
        roundNumber: Number(bsv.roundNumber) || 0,
        roomCode: typeof bsv.roomCode === "string" ? bsv.roomCode : "",
        playerUrl: typeof bsv.playerUrl === "string" ? bsv.playerUrl : "",
        showQrOnTv: Boolean(bsv.showQrOnTv),
        joinLocked: Boolean(bsv.joinLocked),
        categoryName: typeof bsv.categoryName === "string" ? bsv.categoryName : "",
        categoryIcon: typeof bsv.categoryIcon === "string" ? bsv.categoryIcon : "🕵️",
        outsiderCount: Number(bsv.outsiderCount) === 2 ? 2 : 1,
        playersRoster: Array.isArray(bsv.playersRoster) ? bsv.playersRoster : [],
        readyIds: ph === "role_reveal" && Array.isArray(bsv.readyIds) ? bsv.readyIds : [],
        votedIds: ph === "voting" && Array.isArray(bsv.votedIds) ? bsv.votedIds : [],
        localRevealPlayerName: ph === "role_reveal" ? String(bsv.localRevealPlayerName || "") : "",
        localRevealIndex: Number(bsv.localRevealIndex) || 0,
        localVoterName: ph === "voting" ? String(bsv.localVoterName || "") : "",
        localVoterIndex: Number(bsv.localVoterIndex) || 0,
        currentPair: ph === "questions" && bsv.currentPair ? bsv.currentPair : null,
        pairIndex: Number(bsv.pairIndex) || 0,
        totalPairs: Number(bsv.totalPairs) || 0,
        questionCycle: Number(bsv.questionCycle) || 1,
        discussionRemainingSeconds: Math.max(0, Number(bsv.discussionRemainingSeconds) || 0),
        discussionTotalSeconds: Math.max(0, Number(bsv.discussionTotalSeconds) || 0),
        discussionTimerRunning: Boolean(bsv.discussionTimerRunning),
        guessChoices: allowChoices && Array.isArray(bsv.guessChoices) ? bsv.guessChoices.slice() : null,
        outsiderGuessedIds: ph === "outsider_guess" && Array.isArray(bsv.outsiderGuessedIds) ? bsv.outsiderGuessedIds : [],
        revealData: allowReveal && bsv.revealData
          ? {
              outsiderIds: Array.isArray(bsv.revealData.outsiderIds) ? bsv.revealData.outsiderIds : [],
              outsiderNames: Array.isArray(bsv.revealData.outsiderNames) ? bsv.revealData.outsiderNames : [],
              voteBreakdown: Array.isArray(bsv.revealData.voteBreakdown) ? bsv.revealData.voteBreakdown : [],
              topVotedIds: Array.isArray(bsv.revealData.topVotedIds) ? bsv.revealData.topVotedIds : [],
              secretWord: allowSecret ? bsv.revealData.secretWord || null : null,
              outsiderGuesses: allowSecret ? bsv.revealData.outsiderGuesses || null : null,
              roundScores: allowSecret && Array.isArray(bsv.revealData.roundScores) ? bsv.revealData.roundScores : null,
              standings: allowSecret && Array.isArray(bsv.revealData.standings) ? bsv.revealData.standings : null
            }
          : null
      };
    }

    // وضع «الكل يجاوب» (منع تسريب نصوص إجابات الفرق قبل الإغلاق والكشف الصريح!)
    if (rawSnapshot.allPlay && typeof rawSnapshot.allPlay === "object") {
      const ap = rawSnapshot.allPlay;
      const apPhase = ap.phase === "revealed" ? "revealed" : ap.phase === "open" ? "open" : "idle";
      clean.allPlay = {
        active: Boolean(ap.active),
        phase: apPhase,
        questionId: typeof ap.questionId === "string" ? ap.questionId : "",
        submittedTeamIndices: Array.isArray(ap.submittedTeamIndices)
          ? ap.submittedTeamIndices.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0)
          : [],
        // نصوص الإجابات والتقييمات لا تُمرَّر مطلقاً إلا بعد phase === "revealed"
        revealedAnswers:
          apPhase === "revealed" && Array.isArray(ap.revealedAnswers)
            ? ap.revealedAnswers.map((a) => ({
                teamIdx: Number(a.teamIdx) || 0,
                teamName: String(a.teamName || ""),
                text: String(a.text || ""),
                correct: a.correct === true ? true : a.correct === false ? false : null
              }))
            : null
      };
    }

    if (rawSnapshot.tournamentView && typeof rawSnapshot.tournamentView === "object") {
      clean.tournamentView = rawSnapshot.tournamentView;
    }

    return clean;
  }

  class LiveSyncManager {
    constructor() {
      /** @type {BroadcastChannel | null} */
      this._channel = null;
      this._role = isDisplayModeUrl() ? "display" : "host";
      this._instanceId = `${this._role}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      this._listeners = new Set();
      this._connected = false;
      this._lastPongAt = 0;
      this._heartbeatInterval = null;
      this._watchdogInterval = null;
      this._displayWindowRef = null;
      this._connectionCallbacks = new Set();
      this._audioRoute = loadAudioRoutePreference();
      this._supported = typeof window.BroadcastChannel === "function";
    }

    isSupported() {
      return this._supported;
    }

    isDisplayMode() {
      return this._role === "display";
    }

    isHostMode() {
      return this._role === "host";
    }

    isConnected() {
      return this._connected;
    }

    getAudioRoute() {
      return this._audioRoute;
    }

    setAudioRoute(route) {
      this._audioRoute = saveAudioRoutePreference(route);
      return this._audioRoute;
    }

    _setConnected(nextState) {
      const clean = Boolean(nextState);
      if (this._connected === clean) return;
      this._connected = clean;
      this._connectionCallbacks.forEach((cb) => {
        try {
          cb(clean);
        } catch (_err) {
          // تجاهل
        }
      });
    }

    onConnectionChange(cb) {
      if (typeof cb === "function") {
        this._connectionCallbacks.add(cb);
      }
      return () => this._connectionCallbacks.delete(cb);
    }

    onMessage(cb) {
      if (typeof cb === "function") {
        this._listeners.add(cb);
      }
      return () => this._listeners.delete(cb);
    }

    connect() {
      if (!this._supported) return false;
      if (this._channel) return true;

      try {
        this._channel = new BroadcastChannel(CHANNEL_NAME);
        this._channel.onmessage = (event) => {
          const msg = event && event.data;
          if (!msg || typeof msg !== "object" || msg.senderId === this._instanceId) {
            return;
          }

          if (this._role === "host") {
            if (msg.type === "PONG" || msg.type === "SYNC_REQUEST") {
              this._lastPongAt = Date.now();
              this._setConnected(true);
            } else if (msg.type === "DISPLAY_CLOSED") {
              this._lastPongAt = 0;
              this._setConnected(false);
            }
          } else if (this._role === "display") {
            if (msg.type === "PING") {
              this._lastPongAt = Date.now();
              this._setConnected(true);
              this.post("PONG", { ts: Date.now() });
            } else if (msg.type === "STATE_SYNC") {
              this._lastPongAt = Date.now();
              this._setConnected(true);
              if (msg.payload) {
                saveDisplaySnapshotToSession(msg.payload);
              }
            }
          }

          this._listeners.forEach((cb) => {
            try {
              cb(msg);
            } catch (_err) {
              // تجاهل
            }
          });
        };

        if (this._role === "host") {
          this._startHostHeartbeat();
        }
        return true;
      } catch (_err) {
        this._supported = false;
        return false;
      }
    }

    _startHostHeartbeat() {
      this._stopTimers();
      this.post("PING", { ts: Date.now() });

      this._heartbeatInterval = setInterval(() => {
        this.post("PING", { ts: Date.now() });
        if (this._connected && Date.now() - this._lastPongAt > HEARTBEAT_TIMEOUT_MS) {
          this._setConnected(false);
        }
      }, HEARTBEAT_INTERVAL_MS);

      this._watchdogInterval = setInterval(() => {
        if (this._connected && Date.now() - this._lastPongAt > HEARTBEAT_TIMEOUT_MS) {
          this._setConnected(false);
        }
      }, 2000);
    }

    _stopTimers() {
      if (this._heartbeatInterval) {
        clearInterval(this._heartbeatInterval);
        this._heartbeatInterval = null;
      }
      if (this._watchdogInterval) {
        clearInterval(this._watchdogInterval);
        this._watchdogInterval = null;
      }
    }

    post(type, payload = null) {
      if (!this._channel) return false;
      try {
        this._channel.postMessage({
          type,
          senderId: this._instanceId,
          role: this._role,
          ts: Date.now(),
          payload
        });
        return true;
      } catch (_err) {
        return false;
      }
    }

    /**
     * فتح نافذة شاشة العرض التلفزيوني (?mode=display) أو التركيز عليها إن كانت مفتوحة
     */
    openDisplayWindow() {
      const url = buildDisplayWindowUrl();
      if (this._displayWindowRef && !this._displayWindowRef.closed) {
        try {
          this._displayWindowRef.focus();
          this.post("PING", { ts: Date.now() });
          return { ok: true, reused: true };
        } catch (_err) {
          // إعادة الفتح
        }
      }

      const win = window.open(
        url,
        "seen_jeem_tv_display",
        "width=1280,height=760,menubar=no,toolbar=no,location=no,status=no"
      );
      if (!win) {
        return { ok: false, blocked: true };
      }
      this._displayWindowRef = win;
      return { ok: true, reused: false };
    }

    closeDisplayWindow() {
      this.post("CLOSE_DISPLAY", { ts: Date.now() });
      if (this._displayWindowRef && !this._displayWindowRef.closed) {
        try {
          this._displayWindowRef.close();
        } catch (_err) {
          // تجاهل
        }
      }
      this._displayWindowRef = null;
      this._lastPongAt = 0;
      this._setConnected(false);
    }

    /**
     * إرسال لقطة الحالة المنقّاة من الإجابات (Strict Anti-Spoiler) من المقدّم إلى شاشة العرض
     */
    broadcastState(rawSnapshot) {
      if (this._role !== "host" || !this._channel) return null;
      const safeSnapshot = enforceAntiSpoilerOnSnapshot(rawSnapshot);
      if (!safeSnapshot) return null;
      this.post("STATE_SYNC", safeSnapshot);
      return safeSnapshot;
    }

    broadcastSfx(method, args = []) {
      if (this._role !== "host" || !this._channel) return false;
      return this.post("PLAY_SFX", { method, args });
    }

    broadcastAudioSettings(settings) {
      if (this._role !== "host" || !this._channel) return false;
      return this.post("SYNC_AUDIO_SETTINGS", settings);
    }

    broadcastDisplayPrefs(prefs) {
      if (this._role !== "host" || !this._channel) return false;
      return this.post("SYNC_DISPLAY_PREFS", prefs);
    }

    broadcastConfetti(kind = "victory", theme = "default") {
      if (this._role !== "host" || !this._channel) return false;
      return this.post("TRIGGER_CONFETTI", { kind, theme });
    }

    broadcastAudioControl(action, payload = {}) {
      if (this._role !== "host" || !this._channel) return false;
      return this.post("AUDIO_CHALLENGE_CMD", { action, payload });
    }

    broadcastVideoControl(action, payload = {}) {
      if (this._role !== "host" || !this._channel) return false;
      return this.post("VIDEO_SCENE_CMD", { action, payload });
    }

    reportDisplayAudioStatus(statusPayload) {
      if (this._role !== "display" || !this._channel) return false;
      return this.post("AUDIO_CHALLENGE_STATUS", statusPayload);
    }

    requestSyncFromHost() {
      if (this._role !== "display" || !this._channel) return false;
      this.post("PONG", { ts: Date.now() });
      return this.post("SYNC_REQUEST", { ts: Date.now() });
    }

    notifyDisplayClosing() {
      if (this._role !== "display" || !this._channel) return;
      this.post("DISPLAY_CLOSED", { ts: Date.now() });
    }

    getCachedDisplaySnapshot() {
      return loadDisplaySnapshotFromSession();
    }

    clearCachedDisplaySnapshot() {
      clearDisplaySnapshotFromSession();
    }

    enforceAntiSpoiler(rawSnapshot) {
      return enforceAntiSpoilerOnSnapshot(rawSnapshot);
    }

    sanitizeSnapshot(rawSnapshot) {
      return enforceAntiSpoilerOnSnapshot(rawSnapshot);
    }

    destroy() {
      this._stopTimers();
      if (this._role === "display") {
        this.notifyDisplayClosing();
      }
      if (this._channel) {
        try {
          this._channel.close();
        } catch (_err) {
          // تجاهل
        }
        this._channel = null;
      }
    }
  }

  window.SeenJeemLiveSync = new LiveSyncManager();
})();
