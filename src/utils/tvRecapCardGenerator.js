/**
 * مولّد بطاقة التتويج والانتشار 9:16 لستوري إنستغرام وتيك توك (1080×1920 — منصة تعليلة TV)
 * -----------------------------------------------------------------------------------------
 * - يحسب الألقاب الطريفة التلقائية من إحصائيات الجلسة:
 *   ⚡ أسرع جرس | 👑 نجم السهرة | 🔥 ملك الحماس
 * - يرسم صورة PNG نقية بدقة 1080×1920 عبر HTML5 Canvas مع ctx.direction = "rtl"
 *   وانتظار تحميل خط Cairo لضمان عدم تقطع الحروف العربية أو خروجها عن الإطار.
 * - يدعم المشاركة المباشرة (Web Share API مع ملف الصورة) أو التنزيل الفوري كـ PNG.
 */
(function () {
  "use strict";

  const WIDTH = 1080;
  const HEIGHT = 1920;
  const FONT = '"Cairo", "Segoe UI", Tahoma, Arial, sans-serif';

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function truncateArabic(ctx, text, maxWidth) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (ctx.measureText(clean).width <= maxWidth) return clean;
    let out = clean;
    while (out.length > 2 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  function drawWrappedCenteredText(ctx, text, cx, startY, maxWidth, lineHeight, maxLines = 2) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (words.length === 0) return startY;
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);

    const clipped = lines.slice(0, maxLines).map((ln, idx) =>
      idx === maxLines - 1 && lines.length > maxLines ? truncateArabic(ctx, `${ln}…`, maxWidth) : truncateArabic(ctx, ln, maxWidth)
    );

    clipped.forEach((line, idx) => {
      ctx.fillText(line, cx, startY + idx * lineHeight);
    });
    return startY + clipped.length * lineHeight;
  }

  function drawGoldenCrescent(ctx, cx, cy, scale = 1) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // هالة ذهبية
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 74);
    glow.addColorStop(0, "rgba(251, 191, 36, 0.36)");
    glow.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();

    // هلال تعليلة الذهبي (بدون أخطاء خطوط إيموجي)
    const grad = ctx.createLinearGradient(-34, -34, 34, 34);
    grad.addColorStop(0, "#fef08a");
    grad.addColorStop(0.5, "#fbbf24");
    grad.addColorStop(1, "#d97706");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0.35 * Math.PI, 1.65 * Math.PI, false);
    ctx.arc(14, -4, 30, 1.52 * Math.PI, 0.48 * Math.PI, true);
    ctx.closePath();
    ctx.fill();

    // نجوم صغيرة بجانب الهلال
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(20, -14, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(30, 0, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawTrophyVector(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 76);
    glow.addColorStop(0, "rgba(251, 191, 36, 0.45)");
    glow.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 76, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createLinearGradient(0, -44, 0, 44);
    grad.addColorStop(0, "#fef08a");
    grad.addColorStop(0.5, "#fbbf24");
    grad.addColorStop(1, "#b45309");

    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(-34, -14, 15, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(34, -14, 15, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-34, -40);
    ctx.lineTo(34, -40);
    ctx.quadraticCurveTo(30, 10, 0, 16);
    ctx.quadraticCurveTo(-30, 10, -34, -40);
    ctx.closePath();
    ctx.fill();

    ctx.fillRect(-7, 15, 14, 18);
    drawRoundedRect(ctx, -28, 32, 56, 12, 6);
    ctx.fill();
    ctx.restore();
  }

  /**
   * حساب ملخص الجلسة والألقاب التلقائية من بيانات الغرفة
   */
  function computeRecapSummary(room, roomCode = "") {
    const safeRoom = room && typeof room === "object" ? room : {};
    const st = safeRoom.state || {};
    const playersMap = safeRoom.players || {};
    const sessionStats = st.sessionStats || {};
    const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
    const teamScores = st.teamScores || { A: 0, B: 0 };

    const scoreA = Number(teamScores.A) || 0;
    const scoreB = Number(teamScores.B) || 0;
    const isDraw = scoreA === scoreB;
    const winnerTeamKey = scoreA > scoreB ? "A" : "B";
    const winnerTeamName = isDraw ? "تعادل مثير!" : winnerTeamKey === "A" ? teamNames.A : teamNames.B;

    const allParticipants = Object.keys(playersMap)
      .map((id) => ({ id, ...playersMap[id] }))
      .filter((p) => p && p.name);

    const activePlayers = allParticipants.filter((p) => p.role !== "audience");
    const audienceList = allParticipants.filter((p) => p.role === "audience");

    // 1) أسرع جرس
    let fastestPlayer = null;
    activePlayers.forEach((p) => {
      const ms = Number(p.stats && p.stats.fastestReactionMs);
      if (Number.isFinite(ms) && ms > 0) {
        if (!fastestPlayer || ms < fastestPlayer.ms) {
          fastestPlayer = { name: p.name, team: p.team, ms: Math.round(ms) };
        }
      }
    });
    if (!fastestPlayer && sessionStats.fastestBuzz && sessionStats.fastestBuzz.playerName) {
      fastestPlayer = {
        name: sessionStats.fastestBuzz.playerName,
        team: sessionStats.fastestBuzz.team || "A",
        ms: Math.round(Number(sessionStats.fastestBuzz.reactionMs) || 0)
      };
    }

    // 2) نجم السهرة (أكثر إجابات صحيحة، أو أكثر فوز بالجرس)
    let mvpPlayer = null;
    activePlayers.forEach((p) => {
      const correct = Number(p.stats && p.stats.correctAnswers) || 0;
      const buzzes = Number(p.stats && p.stats.buzzWins) || 0;
      const scoreWeight = correct * 10 + buzzes;
      if (scoreWeight > 0 && (!mvpPlayer || scoreWeight > mvpPlayer.weight)) {
        mvpPlayer = { name: p.name, correct, buzzes, weight: scoreWeight };
      }
    });
    if (!mvpPlayer && activePlayers.length > 0) {
      const hostP = activePlayers.find((p) => p.isHost) || activePlayers[0];
      mvpPlayer = { name: hostP.name, correct: 0, buzzes: 0, weight: 0 };
    }

    // 3) ملك الحماس (أكثر تفاعلات حية بين اللاعبين والجمهور)
    let hypeLeader = null;
    allParticipants.forEach((p) => {
      const count = Number(p.stats && p.stats.reactionsCount) || 0;
      if (count > 0 && (!hypeLeader || count > hypeLeader.count)) {
        hypeLeader = { name: p.name, count, isAudience: p.role === "audience" };
      }
    });

    const totalReactions =
      Number(sessionStats.totalReactions) ||
      allParticipants.reduce((acc, p) => acc + (Number(p.stats && p.stats.reactionsCount) || 0), 0);

    const totalQuestions = Math.max(
      Number(sessionStats.totalQuestionsPlayed) || 0,
      Number(st.questionIndex) ? Number(st.questionIndex) + 1 : 0
    );

    const pgPub = safeRoom.partyGame && safeRoom.partyGame.public && safeRoom.partyGame.public.gameType
      ? safeRoom.partyGame.public
      : null;

    let finalGameName = String(st.activeGameName || "سهرة تعليلة TV");
    let finalWinnerName = winnerTeamName;
    let finalIsDraw = isDraw;
    let partyHeadline = "";
    let awards = [
      {
        icon: "⚡",
        title: "أسرع جرس",
        winner: fastestPlayer ? fastestPlayer.name : "تحدي مفتوح",
        detail:
          fastestPlayer && fastestPlayer.ms > 0
            ? `استجابة خاطفة خلال ${fastestPlayer.ms}ms`
            : "لم تُسجّل سرعة جرس بعد",
        accent: "#38bdf8"
      },
      {
        icon: "👑",
        title: "نجم السهرة",
        winner: mvpPlayer ? mvpPlayer.name : winnerTeamName,
        detail:
          mvpPlayer && mvpPlayer.correct > 0
            ? `${mvpPlayer.correct} إجابة صحيحة • ${mvpPlayer.buzzes} جرس`
            : mvpPlayer && mvpPlayer.buzzes > 0
              ? `فاز بالجرس ${mvpPlayer.buzzes} مرات`
              : "حضور وتألق طوال الجولة",
        accent: "#fbbf24"
      },
      {
        icon: "🔥",
        title: "ملك الحماس",
        winner: hypeLeader ? hypeLeader.name : audienceList.length > 0 ? audienceList[0].name : "جمهور تعليلة",
        detail:
          hypeLeader && hypeLeader.count > 0
            ? `${hypeLeader.count} تفاعل حي على الشاشة${hypeLeader.isAudience ? " (جمهور)" : ""}`
            : totalReactions > 0
              ? `${totalReactions} تفاعل حي في السهرة`
              : "أجواء حماسية رائعة",
        accent: "#fb923c"
      }
    ];

    if (pgPub) {
      const rb = pgPub.revealBanner || {};
      if (pgPub.gameType === "charades") {
        finalGameName = "من غير كلام • تعليلة TV";
        partyHeadline = isDraw ? "🤝 تعادل رائع في من غير كلام!" : `🏆 بطل التمثيل: ${winnerTeamName}`;
        awards = [
          {
            icon: "🎭",
            title: "كلمات مُخمَّنة",
            winner: `${Number(pgPub.guessedCount) || 0} كلمة ناجحة`,
            detail: `من أصل ${Number(pgPub.cardNumber) || 1} بطاقة تمثيل`,
            accent: "#34d399"
          },
          {
            icon: "🎬",
            title: "آخر ممثّل متألق",
            winner: pgPub.actorName || "أبطال التمثيل",
            detail: `فئة: ${pgPub.categoryName || "من غير كلام"}`,
            accent: "#fbbf24"
          },
          awards[2]
        ];
      } else if (pgPub.gameType === "out_of_loop") {
        finalGameName = "مين برا السالفة • تعليلة TV";
        const scoresObj = pgPub.playerScores || pgPub.scores || st.playerScores || {};
        const rankedPlayers = activePlayers
          .map((p) => ({ id: p.id, name: p.name, score: Number(scoresObj[p.id]) || 0 }))
          .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ar"));
        const topScore = rankedPlayers.length > 0 ? rankedPlayers[0].score : 0;
        const topWinners = rankedPlayers.filter((p) => p.score === topScore && topScore > 0);
        const topPlayer = rankedPlayers[0] || null;
        finalIsDraw = topWinners.length > 1;
        finalWinnerName =
          topWinners.length > 1
            ? `تعادل: ${topWinners.map((w) => w.name).join(" و ")}`
            : topPlayer && topPlayer.score > 0
              ? `${topPlayer.name} (${topPlayer.score} نقطة)`
              : topPlayer
                ? topPlayer.name
                : "أبطال مين برا السالفة";
        partyHeadline =
          topWinners.length > 1
            ? `🤝 تعادل في الصدارة (${topScore} نقطة)`
            : topPlayer && topPlayer.score > 0
              ? `👑 متصدر السهرة: ${topPlayer.name} (${topPlayer.score} نقطة)`
              : rb.title || finalWinnerName;
        awards = [
          {
            icon: "🥇",
            title: "متصدر النقاط الفردية",
            winner: topPlayer ? topPlayer.name : "لاعب",
            detail: topPlayer ? `${topPlayer.score} نقطة في مين برا السالفة` : "جولة ممتعة ومثيرة",
            accent: "#fbbf24"
          },
          {
            icon: "🕵️",
            title: "خارج السالفة",
            winner: (pgPub.exposedOutOfLoopNames || []).join(" و ") || "لاعب",
            detail: rb.revealedWord ? `الكلمة السرية: «${rb.revealedWord}»` : `الفئة: ${pgPub.categoryName || ""}`,
            accent: "#f43f5e"
          },
          awards[2]
        ];
        // حفظ بيانات الترتيب الفردي لبطاقة 9:16 ومنصة التتويج
        safeRoom._oolIndividualRanking = rankedPlayers;
      } else if (pgPub.gameType === "mafia") {
        finalGameName = "لعبة المافيا • تعليلة TV";
        finalIsDraw = false;
        const mafiaWon = pgPub.winnerTeam === "mafia";
        finalWinnerName = mafiaWon ? "فازت المافيا بالمدينة!" : "فاز المواطنون!";
        partyHeadline = rb.title || finalWinnerName;
        const finalRoles = Array.isArray(pgPub.finalRoles) ? pgPub.finalRoles : [];
        const mafiaNames = finalRoles
          .filter((r) => r.role === "mafia" || r.role === "silencer" || r.team === "mafia")
          .map((r) => (r.role === "silencer" ? `${r.name} (🤐)` : r.name));
        const survivorNames = finalRoles.filter((r) => r.alive).map((r) => r.name);
        awards = [
          {
            icon: "🕶️",
            title: "أفراد المافيا",
            winner: mafiaNames.join(" و ") || "سرّ المدينة",
            detail: mafiaWon ? "سيطروا على المدينة بذكاء!" : "تم كشفهم وإقصاؤهم!",
            accent: "#f43f5e"
          },
          {
            icon: "🛡️",
            title: "الناجون في المدينة",
            winner: survivorNames.slice(0, 3).join("، ") || "أبطال المدينة",
            detail: `${survivorNames.length} ناجين بعد ${Number(pgPub.nightNumber) || 1} ليالٍ`,
            accent: "#38bdf8"
          },
          awards[2]
        ];
      }
    }

    const isIndividualMode = Boolean(pgPub && pgPub.gameType === "out_of_loop");
    const individualRanking = isIndividualMode
      ? Array.isArray(safeRoom._oolIndividualRanking)
        ? safeRoom._oolIndividualRanking
        : []
      : [];
    if (safeRoom._oolIndividualRanking) delete safeRoom._oolIndividualRanking;

    return {
      roomCode: String(roomCode || "").toUpperCase(),
      gameName: finalGameName,
      isIndividualMode,
      individualRanking,
      teamNames,
      scoreA,
      scoreB,
      isDraw: finalIsDraw,
      winnerTeamKey,
      winnerTeamName: finalWinnerName,
      partyHeadline,
      playersCount: activePlayers.length,
      audienceCount: audienceList.length,
      totalQuestions,
      totalReactions,
      awards
    };
  }

  /**
   * توليد صورة 1080×1920 (9:16) لستوري إنستغرام وتيك توك عبر HTML5 Canvas
   */
  async function generateStoryCanvas(room, roomCode = "") {
    try {
      if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    } catch (_e) {}

    const summary = computeRecapSummary(room, roomCode);
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");

    // ضبط اتجاه النص العربي RTL
    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // 1) خلفية داكنة فاخرة مع هالات ذهبية وزرقاء
    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, "#050918");
    bgGrad.addColorStop(0.5, "#0d1633");
    bgGrad.addColorStop(1, "#040713");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orbTop = ctx.createRadialGradient(WIDTH * 0.5, 190, 20, WIDTH * 0.5, 190, 560);
    orbTop.addColorStop(0, "rgba(251, 191, 36, 0.25)");
    orbTop.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = orbTop;
    ctx.fillRect(0, 0, WIDTH, 900);

    const orbBot = ctx.createRadialGradient(WIDTH * 0.2, HEIGHT - 280, 20, WIDTH * 0.2, HEIGHT - 280, 480);
    orbBot.addColorStop(0, "rgba(56, 189, 248, 0.18)");
    orbBot.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = orbBot;
    ctx.fillRect(0, HEIGHT - 900, WIDTH, 900);

    // إطار ذهبي أنيق حول البطاقة
    ctx.strokeStyle = "rgba(251, 191, 36, 0.34)";
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 36, 36, WIDTH - 72, HEIGHT - 72, 48);
    ctx.stroke();

    // 2) ترويسة تعليلة TV
    drawGoldenCrescent(ctx, WIDTH / 2, 134, 1.15);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 58px ${FONT}`;
    ctx.fillText("تعليلة TV", WIDTH / 2, 232);

    // شارة السهرة وكود الغرفة
    const pillText = summary.roomCode
      ? `${summary.gameName}  •  غرفة ${summary.roomCode}`
      : summary.gameName;
    ctx.font = `800 30px ${FONT}`;
    const pillW = Math.min(820, ctx.measureText(pillText).width + 90);
    drawRoundedRect(ctx, (WIDTH - pillW) / 2, 282, pillW, 60, 30);
    ctx.fillStyle = "rgba(251, 191, 36, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#fef08a";
    ctx.fillText(truncateArabic(ctx, pillText, pillW - 40), WIDTH / 2, 313);

    // 3) بطاقة بطل السهرة (Hero Winner Card)
    const heroX = 72;
    const heroY = 382;
    const heroW = WIDTH - 144;
    const heroH = 380;
    drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 38);
    const heroGrad = ctx.createLinearGradient(heroX, heroY, heroX, heroY + heroH);
    heroGrad.addColorStop(0, "rgba(24, 34, 68, 0.96)");
    heroGrad.addColorStop(1, "rgba(10, 16, 36, 0.98)");
    ctx.fillStyle = heroGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
    ctx.lineWidth = 4;
    ctx.stroke();

    drawTrophyVector(ctx, WIDTH / 2, heroY + 86);

    ctx.fillStyle = "#fde68a";
    ctx.font = `800 32px ${FONT}`;
    ctx.fillText(summary.isDraw ? "نتيجة السهرة" : "بطل السهرة الليلة", WIDTH / 2, heroY + 178);

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 62px ${FONT}`;
    drawWrappedCenteredText(ctx, summary.winnerTeamName, WIDTH / 2, heroY + 252, heroW - 80, 74, 2);

    // 4) لوحة النقاط: فردية في «مين برا السالفة» أو فريقين لباقي الألعاب
    const sbY = 796;
    const boxH = 224;
    if (summary.isIndividualMode && Array.isArray(summary.individualRanking) && summary.individualRanking.length > 0) {
      const topList = summary.individualRanking.slice(0, 6);
      const cols = topList.length <= 3 ? topList.length : 3;
      const rows = Math.ceil(topList.length / cols);
      const colGap = 18;
      const rowGap = 14;
      const cellW = (WIDTH - 144 - colGap * (cols - 1)) / cols;
      const cellH = rows === 1 ? boxH : Math.floor((boxH - rowGap) / 2);
      const medals = ["🥇", "🥈", "🥉"];

      topList.forEach((pl, idx) => {
        const rIdx = Math.floor(idx / cols);
        const cIdx = idx % cols;
        // ترتيب RTL: المركز الأول يمين الصف
        const x = WIDTH - 72 - cellW * (cIdx + 1) - colGap * cIdx;
        const y = sbY + rIdx * (cellH + rowGap);
        const isFirst = idx === 0;
        drawRoundedRect(ctx, x, y, cellW, cellH, 24);
        ctx.fillStyle = isFirst ? "rgba(251, 191, 36, 0.2)" : "rgba(15, 23, 42, 0.88)";
        ctx.fill();
        ctx.strokeStyle = isFirst ? "#fbbf24" : idx === 1 ? "#cbd5e1" : idx === 2 ? "#fb923c" : "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = isFirst ? 4 : 2.5;
        ctx.stroke();

        const cx = x + cellW / 2;
        const badge = medals[idx] || `#${idx + 1}`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#f8fafc";
        ctx.font = `800 ${rows === 1 ? 30 : 25}px ${FONT}`;
        ctx.fillText(truncateArabic(ctx, `${badge} ${pl.name}`, cellW - 24), cx, y + (rows === 1 ? 74 : 36));

        ctx.fillStyle = "#fde047";
        ctx.font = `900 ${rows === 1 ? 66 : 40}px ${FONT}`;
        ctx.fillText(String(pl.score), cx, y + (rows === 1 ? 154 : 78));
      });
    } else {
      const gap = 26;
      const boxW = (WIDTH - 144 - gap) / 2;

      const teamsToDraw = [
        {
          x: 72 + boxW + gap, // الفريق الأول (يمين في RTL)
          name: summary.teamNames.A || "الفريق الأول",
          score: summary.scoreA,
          accent: "#38bdf8",
          bg: "rgba(14, 165, 233, 0.14)",
          isChamp: !summary.isDraw && summary.winnerTeamKey === "A"
        },
        {
          x: 72, // الفريق الثاني (يسار في RTL)
          name: summary.teamNames.B || "الفريق الثاني",
          score: summary.scoreB,
          accent: "#fb923c",
          bg: "rgba(249, 115, 22, 0.14)",
          isChamp: !summary.isDraw && summary.winnerTeamKey === "B"
        }
      ];

      teamsToDraw.forEach((t) => {
        drawRoundedRect(ctx, t.x, sbY, boxW, boxH, 30);
        ctx.fillStyle = t.bg;
        ctx.fill();
        ctx.strokeStyle = t.isChamp ? "#fbbf24" : t.accent;
        ctx.lineWidth = t.isChamp ? 4.5 : 2.5;
        ctx.stroke();

        const cx = t.x + boxW / 2;
        ctx.textAlign = "center";
        ctx.fillStyle = "#e2e8f0";
        ctx.font = `800 34px ${FONT}`;
        const label = t.isChamp ? `👑 ${t.name}` : t.name;
        ctx.fillText(truncateArabic(ctx, label, boxW - 44), cx, sbY + 66);

        ctx.fillStyle = "#fde047";
        ctx.font = `900 84px ${FONT}`;
        ctx.fillText(String(t.score), cx, sbY + 150);
      });
    }

    // 5) قسم الألقاب التلقائية (3 بطاقات)
    ctx.textAlign = "center";
    ctx.fillStyle = "#94a3b8";
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText("✨ ألقاب وجوائز السهرة ✨", WIDTH / 2, 1074);

    let awardY = 1118;
    const awardH = 148;
    const awardGap = 22;
    summary.awards.forEach((aw) => {
      drawRoundedRect(ctx, 72, awardY, WIDTH - 144, awardH, 28);
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.fill();
      ctx.strokeStyle = aw.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // شارة العنوان يمين البطاقة
      const rightX = WIDTH - 110;
      ctx.textAlign = "right";
      ctx.fillStyle = aw.accent;
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText(`${aw.icon}  ${aw.title}`, rightX, awardY + 48);

      ctx.fillStyle = "#ffffff";
      ctx.font = `900 40px ${FONT}`;
      ctx.fillText(truncateArabic(ctx, aw.winner, 480), rightX, awardY + 102);

      // التفاصيل يسار البطاقة
      ctx.textAlign = "left";
      ctx.fillStyle = "#cbd5e1";
      ctx.font = `700 26px ${FONT}`;
      ctx.fillText(truncateArabic(ctx, aw.detail, 390), 110, awardY + 80);

      awardY += awardH + awardGap;
    });

    // 6) شريط إحصائيات السهرة السريع
    const statsY = 1636;
    const statsItems = [
      { label: "الأسئلة", val: String(summary.totalQuestions) },
      { label: "اللاعبون", val: String(summary.playersCount) },
      { label: "الجمهور", val: String(summary.audienceCount) },
      { label: "التفاعلات", val: String(summary.totalReactions) }
    ];
    const statW = (WIDTH - 144 - 36) / 4;
    statsItems.forEach((item, idx) => {
      const sx = WIDTH - 72 - statW * (idx + 1) - 12 * idx;
      drawRoundedRect(ctx, sx, statsY, statW, 114, 22);
      ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = "#38bdf8";
      ctx.font = `900 42px ${FONT}`;
      ctx.fillText(item.val, sx + statW / 2, statsY + 44);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText(item.label, sx + statW / 2, statsY + 86);
    });

    // 7) تذييل الانتشار (meedanplay.app)
    ctx.textAlign = "center";
    ctx.fillStyle = "#fbbf24";
    ctx.font = `900 40px ${FONT}`;
    ctx.fillText("meedanplay.app", WIDTH / 2, 1808);

    ctx.fillStyle = "#94a3b8";
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText("العب مع شلتك على التلفزيون والهواتف مجاناً بدون تحميل", WIDTH / 2, 1854);

    return { canvas, summary };
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) => {
      if (!canvas || typeof canvas.toBlob !== "function") {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob || null), "image/png", 0.96);
    });
  }

  function downloadBlob(blob, filename = "taaleelah-tv-story.png") {
    if (!blob) return false;
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch (_e) {
      return false;
    }
  }

  async function shareOrDownloadRecap(room, roomCode = "", { preferDownload = false } = {}) {
    const { canvas, summary } = await generateStoryCanvas(room, roomCode);
    const blob = await canvasToBlob(canvas);
    const filename = `taaleelah-tv-story-${summary.roomCode || "recap"}.png`;
    if (!blob) return { ok: false, mode: "error", summary };

    if (!preferDownload && typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof File === "function") {
      try {
        const file = new File([blob], filename, { type: "image/png" });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "نتائج سهرتنا في تعليلة TV",
            text: `بطل سهرتنا في تعليلة TV: ${summary.winnerTeamName} 🏆 — جربها مع شلتك على meedanplay.app`
          });
          return { ok: true, mode: "share", summary, filename };
        }
      } catch (err) {
        if (err && err.name === "AbortError") {
          return { ok: false, mode: "aborted", summary, filename };
        }
      }
    }

    const saved = downloadBlob(blob, filename);
    return { ok: saved, mode: "download", summary, filename };
  }

  window.TaaleelahTvRecapCard = {
    WIDTH,
    HEIGHT,
    computeRecapSummary,
    generateStoryCanvas,
    canvasToBlob,
    downloadBlob,
    shareOrDownloadRecap
  };
})();
