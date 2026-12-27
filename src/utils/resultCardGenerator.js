/**
 * مولّد بطاقة نتيجة المباراة كصورة احترافية للمشاركة
 * - يدعم المقاس العمودي 9:16 للستوري (1080×1920) ومقاس المنشور 4:5 (1080×1350)
 * - يرسم بالكامل عبر HTML5 Canvas بدون أي مكتبات خارجية بهوية Editorial Dark Studio
 * - ينتظر اكتمال خط Cairo عبر document.fonts.ready مع ctx.direction = 'rtl'
 * - يتكيّف تلقائياً مع 2 إلى 6 فرق ومع الثيم النشط (dark-glass | royal-gold | high-contrast)
 */
(function () {
  "use strict";

  const WIDTH = 1080;
  const HEIGHT = 1350;
  const STORY_WIDTH = 1080;
  const STORY_HEIGHT = 1920;
  const FONT_FAMILY = '"Cairo", "Segoe UI", Tahoma, Arial, sans-serif';

  const TEAM_COLORS = [
    { main: "#F59E0B", soft: "rgba(245, 158, 11, 0.13)", border: "rgba(245, 158, 11, 0.48)" },
    { main: "#38BDF8", soft: "rgba(56, 189, 248, 0.12)", border: "rgba(56, 189, 248, 0.44)" },
    { main: "#34D399", soft: "rgba(52, 211, 153, 0.12)", border: "rgba(52, 211, 153, 0.44)" },
    { main: "#A78BFA", soft: "rgba(167, 139, 250, 0.12)", border: "rgba(167, 139, 250, 0.44)" },
    { main: "#FB7185", soft: "rgba(251, 113, 133, 0.12)", border: "rgba(251, 113, 133, 0.44)" },
    { main: "#FB923C", soft: "rgba(251, 146, 60, 0.12)", border: "rgba(251, 146, 60, 0.44)" }
  ];

  const THEME_PALETTES = {
    "dark-glass": {
      bgTop: "#0B0F1A",
      bgMid: "#0E1422",
      bgBot: "#131929",
      orb1: "rgba(245, 158, 11, 0.09)",
      orb2: "rgba(252, 211, 77, 0.05)",
      cardBg: "#131929",
      cardElevated: "#1B2338",
      cardBorder: "rgba(255, 255, 255, 0.09)",
      heroBg: "#131929",
      heroBorder: "rgba(245, 158, 11, 0.42)",
      accent1: "#FCD34D",
      accent2: "#F59E0B",
      textPrimary: "#F8FAFC",
      textSecondary: "#CBD5E1",
      textMuted: "#94A3B8",
      pillBg: "rgba(245, 158, 11, 0.12)",
      pillBorder: "rgba(252, 211, 77, 0.34)"
    },
    "royal-gold": {
      bgTop: "#121526",
      bgMid: "#0F1322",
      bgBot: "#0B0E1A",
      orb1: "rgba(245, 158, 11, 0.16)",
      orb2: "rgba(217, 119, 6, 0.1)",
      cardBg: "#161B2E",
      cardElevated: "#1F2640",
      cardBorder: "rgba(252, 211, 77, 0.22)",
      heroBg: "#1A2036",
      heroBorder: "rgba(252, 211, 77, 0.56)",
      accent1: "#FCD34D",
      accent2: "#F59E0B",
      textPrimary: "#F8FAFC",
      textSecondary: "#CBD5E1",
      textMuted: "#94A3B8",
      pillBg: "rgba(245, 158, 11, 0.16)",
      pillBorder: "rgba(252, 211, 77, 0.48)"
    },
    "high-contrast": {
      bgTop: "#000000",
      bgMid: "#0a0e18",
      bgBot: "#000000",
      orb1: "rgba(56, 189, 248, 0.1)",
      orb2: "rgba(250, 204, 21, 0.08)",
      cardBg: "#111827",
      cardElevated: "#1e293b",
      cardBorder: "rgba(255, 255, 255, 0.52)",
      heroBg: "#0f172a",
      heroBorder: "#facc15",
      accent1: "#38bdf8",
      accent2: "#facc15",
      textPrimary: "#ffffff",
      textSecondary: "#f1f5f9",
      textMuted: "#cbd5e1",
      pillBg: "#1e293b",
      pillBorder: "#38bdf8"
    }
  };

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

  function truncateToWidth(ctx, text, maxWidth) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let out = raw;
    while (out.length > 2 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  /** رسم كأس التتويج بمتجهات نظيفة بدون اعتماد على خطوط إيموجي النظام */
  function drawTrophyIcon(ctx, cx, cy, isDraw, accentColor) {
    ctx.save();
    ctx.translate(cx, cy);

    // هالة مضيئة خلف الأيقونة
    const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 56);
    glow.addColorStop(0, "rgba(251, 191, 36, 0.4)");
    glow.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    if (isDraw) {
      // نجمة تعادل مزدوجة نظيفة
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 5;
      ctx.fillStyle = "rgba(251, 191, 36, 0.2)";
      ctx.beginPath();
      ctx.arc(-14, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(14, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    // جسم الكأس الذهبي
    const cupGrad = ctx.createLinearGradient(0, -34, 0, 28);
    cupGrad.addColorStop(0, "#fde68a");
    cupGrad.addColorStop(0.5, "#f59e0b");
    cupGrad.addColorStop(1, "#b45309");

    // مقابض الكأس
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-26, -12, 12, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(26, -12, 12, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();

    // الكأس نفسه
    ctx.fillStyle = cupGrad;
    ctx.beginPath();
    ctx.moveTo(-26, -32);
    ctx.lineTo(26, -32);
    ctx.quadraticCurveTo(24, 6, 0, 12);
    ctx.quadraticCurveTo(-24, 6, -26, -32);
    ctx.closePath();
    ctx.fill();

    // الساق والقاعدة
    ctx.fillRect(-5, 11, 10, 14);
    drawRoundedRect(ctx, -20, 24, 40, 9, 4);
    ctx.fill();

    ctx.restore();
  }

  let _brandLogoPromise = null;
  let _cachedBrandLogoImg = null;
  function loadBrandLogoImage() {
    if (_brandLogoPromise) return _brandLogoPromise;
    _brandLogoPromise = new Promise((resolve) => {
      const candidates = [
        "src/assets/brand/logo-comprehensive.webp",
        "src/assets/brand/logo-comprehensive.png"
      ];
      let idx = 0;
      function tryNext() {
        if (idx >= candidates.length) {
          resolve(null);
          return;
        }
        const img = new Image();
        img.crossOrigin = "anonymous";
        let settled = false;
        const done = (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (res) _cachedBrandLogoImg = res;
          resolve(res);
        };
        const timer = setTimeout(() => {
          idx += 1;
          tryNext();
        }, 2500);
        img.onload = () => done(img);
        img.onerror = () => {
          clearTimeout(timer);
          if (settled) return;
          idx += 1;
          tryNext();
        };
        img.src = candidates[idx];
      }
      tryNext();
    });
    return _brandLogoPromise;
  }

  function drawBrandLogoCircle(ctx, img, cx, cy, radius) {
    ctx.save();
    // هالة ذهبية دافئة هادئة خلف الشعار
    const aura = ctx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, radius * 1.4);
    aura.addColorStop(0, "rgba(245, 158, 11, 0.24)");
    aura.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = "#0B0F1A";
    ctx.fill();

    if (img && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();
    } else {
      // هلال متجهي ذهبي نظيف كبديل بدون إيموجي
      ctx.save();
      ctx.translate(cx, cy);
      const r = radius * 0.48;
      ctx.fillStyle = "#FCD34D";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0.35 * Math.PI, 1.65 * Math.PI, false);
      ctx.arc(r * 0.36, -r * 0.1, r * 0.78, 1.52 * Math.PI, 0.48 * Math.PI, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = "rgba(252, 211, 77, 0.72)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  async function ensureArabicFontReady() {
    try {
      const tasks = [];
      if (document.fonts && document.fonts.ready) {
        tasks.push(document.fonts.ready);
      }
      if (document.fonts && typeof document.fonts.load === "function") {
        tasks.push(
          Promise.allSettled([
            document.fonts.load(`700 40px ${FONT_FAMILY}`, "تعليلة"),
            document.fonts.load(`900 56px ${FONT_FAMILY}`, "الفائز 1234567890")
          ])
        );
      }
      if (tasks.length > 0) {
        await Promise.race([
          Promise.allSettled(tasks),
          new Promise((resolve) => setTimeout(resolve, 1500))
        ]);
      }
    } catch (_err) {
      // متابعة آمنة بالخطوط الاحتياطية
    }
  }

  function formatArabicDate(ts) {
    try {
      return new Intl.DateTimeFormat("ar", {
        year: "numeric",
        month: "long",
        day: "numeric"
      }).format(new Date(ts || Date.now()));
    } catch (_err) {
      return new Date(ts || Date.now()).toISOString().slice(0, 10);
    }
  }

  function computeHighlights(matchEvents, analytics, rankedTeams = []) {
    const events = Array.isArray(matchEvents) ? matchEvents : [];

    // 1) أقوى فئة (أكثر فئة شهدت إجابات صحيحة)
    let strongestCat = "—";
    if (analytics && Array.isArray(analytics.categories) && analytics.categories.length > 0) {
      const sortedCats = analytics.categories
        .map((c) => ({
          name: c.categoryName,
          correct: (c.teamWins || []).reduce((s, n) => s + (Number(n) || 0), 0)
        }))
        .sort((a, b) => b.correct - a.correct);
      if (sortedCats[0] && sortedCats[0].name) {
        strongestCat = sortedCats[0].name;
      }
    }

    // 2) أعلى ضربة في المباراة
    let topStrike = 0;
    events.forEach((ev) => {
      if (!ev.isFinalRound && ev.awardedTeamId && Number(ev.effectivePoints) > topStrike) {
        topStrike = Number(ev.effectivePoints);
      }
    });

    // 3) إجمالي النقاط
    const totalPoints = Array.isArray(rankedTeams)
      ? rankedTeams.reduce((sum, t) => sum + (Number(t.score) || 0), 0)
      : 0;

    // 4) السرقات الناجحة / أكثر فريق سرقات (أو دقة الإجابة إن لم توجد سرقات)
    const stealsCount = analytics ? Number(analytics.totalSteals) || 0 : 0;
    const accuracy = analytics ? Number(analytics.overallAccuracy) || 0 : 0;
    let topStealer = null;
    if (analytics && Array.isArray(analytics.teamStats)) {
      analytics.teamStats.forEach((ts) => {
        const sw = Number(ts && ts.stealsWon) || 0;
        if (sw > 0 && (!topStealer || sw > topStealer.stealsWon)) {
          topStealer = { name: ts.name || "فريق", stealsWon: sw };
        }
      });
    }

    return {
      strongestCat,
      totalPoints,
      stealsCount,
      topStealer,
      accuracy,
      topStrikeText: topStrike > 0 ? `+${topStrike} نقطة` : `${analytics ? analytics.totalQuestions : 0} سؤال`,
      thirdLabel: stealsCount > 0 ? "السرقات الناجحة" : "دقة الإجابات",
      thirdValue: stealsCount > 0 ? `${stealsCount} سرقة` : `${accuracy}%`,
      storyThirdLabel: topStealer ? "أكثر سرقات" : stealsCount > 0 ? "السرقات الناجحة" : "دقة الإجابات",
      storyThirdValue: topStealer
        ? `${topStealer.name} (${topStealer.stealsWon})`
        : stealsCount > 0
          ? `${stealsCount} سرقة`
          : `${accuracy}%`
    };
  }

  /**
   * رسم البطاقة العمودية 9:16 الجاهزة للستوري (1080×1920) بهوية Editorial Dark Studio
   * مع احترام مناطق الأمان للستوري (فراغ علوي ~190px وسفلي ~210px)
   */
  function renderClassicStoryCanvas({
    ranked,
    topScore,
    leaders,
    isDraw,
    margin,
    analytics,
    matchEvents,
    profileName,
    palette,
    timestamp,
    logoImg
  }) {
    const canvas = document.createElement("canvas");
    canvas.width = STORY_WIDTH;
    canvas.height = STORY_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // 1) خلفية Editorial Dark Studio الهادئة (كحلي ليلي متدرج بدون توهجات نيون صاخبة)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, STORY_HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.52, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

    // لمسة إضاءة استوديو دافئة وخافتة جداً
    const softTopGlow = ctx.createRadialGradient(STORY_WIDTH * 0.5, 290, 20, STORY_WIDTH * 0.5, 290, 520);
    softTopGlow.addColorStop(0, palette.orb1);
    softTopGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = softTopGlow;
    ctx.fillRect(0, 0, STORY_WIDTH, 920);

    const softBotGlow = ctx.createRadialGradient(STORY_WIDTH * 0.5, 1620, 20, STORY_WIDTH * 0.5, 1620, 440);
    softBotGlow.addColorStop(0, palette.orb2);
    softBotGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = softBotGlow;
    ctx.fillRect(0, 1180, STORY_WIDTH, 740);

    // إطار شعري ناعم يحيط بالمحتوى داخل مناطق الأمان
    drawRoundedRect(ctx, 40, 178, STORY_WIDTH - 80, STORY_HEIGHT - 178 - 202, 36);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 2) الترويسة داخل منطقة الأمان (y = 200..294)
    const headerY = 244;
    drawBrandLogoCircle(ctx, logoImg, STORY_WIDTH - 114, headerY, 36);

    ctx.textAlign = "right";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 36px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة", STORY_WIDTH - 168, headerY - 14);

    ctx.fillStyle = palette.accent1;
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText("نتيجة المباراة", STORY_WIDTH - 168, headerY + 20);

    // اسم المجموعة والتاريخ يسار الترويسة
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 24px ${FONT_FAMILY}`;
    ctx.fillText(truncateToWidth(ctx, `المجموعة: ${profileName}`, 460), 80, headerY - 14);

    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 21px ${FONT_FAMILY}`;
    ctx.fillText(formatArabicDate(timestamp), 80, headerY + 20);

    // فاصل شعري أنيق
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(76, 306);
    ctx.lineTo(STORY_WIDTH - 76, 306);
    ctx.stroke();

    // 3) بطاقة بطل الجولة (y = 330..642)
    const heroX = 76;
    const heroY = 330;
    const heroW = STORY_WIDTH - 152;
    const heroH = 312;

    drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 28);
    ctx.fillStyle = palette.heroBg;
    ctx.fill();
    ctx.strokeStyle = isDraw ? palette.cardBorder : palette.heroBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // شريط ذهبي نحيف أعلى بطاقة البطل
    drawRoundedRect(ctx, heroX + heroW * 0.32, heroY, heroW * 0.36, 4, 2);
    ctx.fillStyle = palette.accent2;
    ctx.fill();

    drawTrophyIcon(ctx, STORY_WIDTH / 2, heroY + 78, isDraw, palette.accent2);

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent1;
    ctx.font = `800 25px ${FONT_FAMILY}`;
    ctx.fillText(isDraw ? "منافسة متكافئة ومثيرة" : "بطل الجولة", STORY_WIDTH / 2, heroY + 148);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 54px ${FONT_FAMILY}`;
    const mainHeadline = isDraw
      ? leaders.length === 2
        ? `تعادل: ${leaders[0].name} و${leaders[1].name}`
        : `تعادل ${leaders.length} فرق في الصدارة`
      : (leaders[0] && leaders[0].name) || "—";
    ctx.fillText(truncateToWidth(ctx, mainHeadline, heroW - 72), STORY_WIDTH / 2, heroY + 208);

    const marginLabel = isDraw
      ? `الرصيد المتعادل: ${topScore} نقطة`
      : `برصيد ${topScore} نقطة  •  بفارق +${margin} نقطة`;
    drawRoundedRect(ctx, STORY_WIDTH / 2 - 270, heroY + 252, 540, 42, 999);
    ctx.fillStyle = palette.pillBg;
    ctx.fill();
    ctx.strokeStyle = palette.pillBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = palette.accent1;
    ctx.font = `800 22px ${FONT_FAMILY}`;
    ctx.fillText(truncateToWidth(ctx, marginLabel, 500), STORY_WIDTH / 2, heroY + 274);

    // 4) بطاقات ترتيب الفرق (تدعم 2 إلى 6 فرق بوضوح تام — y = 676..1352)
    const displayTeams = ranked.slice(0, 6);
    const count = Math.max(2, displayTeams.length);

    ctx.textAlign = "right";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText("الترتيب النهائي للفرق", STORY_WIDTH - 80, 686);

    ctx.textAlign = "left";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 21px ${FONT_FAMILY}`;
    ctx.fillText(`${displayTeams.length} فرق`, 80, 686);

    const listStartY = 724;
    const listAvailH = 616;
    const rowGap = count >= 5 ? 14 : 18;
    const rowH = Math.min(138, Math.floor((listAvailH - rowGap * (count - 1)) / count));
    const totalListH = displayTeams.length * rowH + Math.max(0, displayTeams.length - 1) * rowGap;
    const offsetY = displayTeams.length <= 3 ? Math.round((listAvailH - totalListH) * 0.25) : 0;

    displayTeams.forEach((team, idx) => {
      const y = listStartY + offsetY + idx * (rowH + rowGap);
      const isLeader = team.score === topScore && topScore > 0;
      const compact = count >= 5;

      drawRoundedRect(ctx, 76, y, STORY_WIDTH - 152, rowH, 22);
      ctx.fillStyle = isLeader ? "rgba(245, 158, 11, 0.11)" : palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = isLeader ? "rgba(245, 158, 11, 0.48)" : palette.cardBorder;
      ctx.lineWidth = isLeader ? 2 : 1.5;
      ctx.stroke();

      // شريط لون الفريق على الحافة اليمنى (RTL)
      drawRoundedRect(ctx, STORY_WIDTH - 92, y + 14, 8, rowH - 28, 4);
      ctx.fillStyle = isLeader ? palette.accent2 : team.color.main;
      ctx.fill();

      // شارة الترتيب (#1..#6)
      const rankR = compact ? 22 : 26;
      const rankCx = STORY_WIDTH - 134;
      const rankCy = y + rowH / 2;
      ctx.beginPath();
      ctx.arc(rankCx, rankCy, rankR, 0, Math.PI * 2);
      ctx.fillStyle = isLeader ? palette.accent2 : (palette.cardElevated || "#1B2338");
      ctx.fill();
      if (!isLeader) {
        ctx.strokeStyle = palette.cardBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.textAlign = "center";
      ctx.fillStyle = isLeader ? "#0B0F1A" : palette.textPrimary;
      ctx.font = `900 ${compact ? 22 : 25}px ${FONT_FAMILY}`;
      ctx.fillText(`#${idx + 1}`, rankCx, rankCy + 1);

      // اسم الفريق وتفاصيل الدقة
      ctx.textAlign = "right";
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `900 ${compact ? 28 : count === 4 ? 31 : 35}px ${FONT_FAMILY}`;
      ctx.fillText(
        truncateToWidth(ctx, team.name, 480),
        STORY_WIDTH - 178,
        rankCy - (compact ? 12 : 15)
      );

      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 ${compact ? 18 : 21}px ${FONT_FAMILY}`;
      ctx.fillText(
        `الدقة: ${team.accuracy}%  •  إجابات صحيحة: ${team.correct}`,
        STORY_WIDTH - 178,
        rankCy + (compact ? 17 : 21)
      );

      // النقاط في اليسار
      ctx.textAlign = "left";
      ctx.fillStyle = isLeader ? palette.accent1 : palette.textPrimary;
      ctx.font = `900 ${compact ? 38 : count === 4 ? 44 : 50}px ${FONT_FAMILY}`;
      ctx.fillText(String(team.score), 108, rankCy - (compact ? 8 : 10));

      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 ${compact ? 16 : 18}px ${FONT_FAMILY}`;
      ctx.fillText("نقطة", 110, rankCy + (compact ? 20 : 24));
    });

    // 5) شريط أبرز الإحصائيات (إجمالي النقاط / أقوى فئة / أكثر سرقات إن وُجدت) — y = 1368..1524
    const hi = computeHighlights(matchEvents, analytics, ranked);
    const hiY = 1370;
    const hiGap = 18;
    const hiW = Math.floor((STORY_WIDTH - 152 - hiGap * 2) / 3);
    const hiH = 154;

    const hiCards = [
      { label: "إجمالي النقاط", value: `${hi.totalPoints}`, color: palette.accent1 },
      { label: "أقوى فئة", value: hi.strongestCat, color: palette.textPrimary },
      { label: hi.storyThirdLabel, value: hi.storyThirdValue, color: "#34D399" }
    ];

    hiCards.forEach((item, idx) => {
      const x = STORY_WIDTH - 76 - (idx + 1) * hiW - idx * hiGap;
      drawRoundedRect(ctx, x, hiY, hiW, hiH, 22);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 21px ${FONT_FAMILY}`;
      ctx.fillText(item.label, x + hiW / 2, hiY + 46);

      ctx.fillStyle = item.color;
      ctx.font = `900 30px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, item.value, hiW - 28), x + hiW / 2, hiY + 102);
    });

    // 6) التذييل الأنيق داخل منطقة الأمان السفلية (أعلى من خط 1710px بوضوح)
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, 1564);
    ctx.lineTo(STORY_WIDTH - 96, 1564);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent1;
    ctx.font = `900 30px ${FONT_FAMILY}`;
    ctx.fillText("meedanplay.app   •   @taaleelahplay", STORY_WIDTH / 2, 1618);

    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة  •  منصة ألعاب الجمعات والتحدي", STORY_WIDTH / 2, 1666);

    return canvas;
  }

  /**
   * تغليف أي بطاقة 1080×1350 (4:5) ناتجة من الأطوار الجانبية داخل إطار 1080×1920 (9:16) للستوري
   * بهوية Editorial Dark Studio ومناطق أمان للستوري
   */
  function wrapIntoStoryCanvas(baseCanvas, { theme = "dark-glass", badgeLabel = "" } = {}) {
    const palette = THEME_PALETTES[theme] || THEME_PALETTES["dark-glass"];
    const canvas = document.createElement("canvas");
    canvas.width = STORY_WIDTH;
    canvas.height = STORY_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // خلفية Editorial Dark Studio هادئة
    const bgGrad = ctx.createLinearGradient(0, 0, 0, STORY_HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.52, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

    const softGlow = ctx.createRadialGradient(STORY_WIDTH * 0.5, 260, 20, STORY_WIDTH * 0.5, 260, 480);
    softGlow.addColorStop(0, palette.orb1);
    softGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = softGlow;
    ctx.fillRect(0, 0, STORY_WIDTH, 820);

    // ترويسة علوية ضمن منطقة الأمان (y = 192..282)
    const headerY = 236;
    drawBrandLogoCircle(ctx, _cachedBrandLogoImg, STORY_WIDTH - 102, headerY, 34);

    ctx.textAlign = "right";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 34px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة", STORY_WIDTH - 152, headerY - 12);

    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText("بطاقة النتيجة للستوري", STORY_WIDTH - 152, headerY + 20);

    if (badgeLabel) {
      ctx.font = `800 22px ${FONT_FAMILY}`;
      const pillText = truncateToWidth(ctx, badgeLabel, 320);
      const pillW = Math.min(360, Math.max(150, ctx.measureText(pillText).width + 52));
      const pillX = 68;
      drawRoundedRect(ctx, pillX, headerY - 24, pillW, 48, 999);
      ctx.fillStyle = palette.pillBg;
      ctx.fill();
      ctx.strokeStyle = palette.pillBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = palette.accent1;
      ctx.fillText(pillText, pillX + pillW / 2, headerY + 1);
    }

    // تضمين البطاقة الأصلية 4:5 بنسبة أبعاد نقية (960×1200) داخل إطار أنيق
    const destW = 960;
    const destH = 1200;
    const destX = Math.round((STORY_WIDTH - destW) / 2);
    const destY = 312;

    if (baseCanvas && baseCanvas.width > 0 && baseCanvas.height > 0) {
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 16;
      drawRoundedRect(ctx, destX, destY, destW, destH, 32);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, destX, destY, destW, destH, 32);
      ctx.clip();
      ctx.drawImage(baseCanvas, destX, destY, destW, destH);
      ctx.restore();

      drawRoundedRect(ctx, destX, destY, destW, destH, 32);
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // تذييل Editorial Dark Studio ضمن منطقة الأمان السفلية (y = 1554..1696)
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, 1556);
    ctx.lineTo(STORY_WIDTH - 96, 1556);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent1;
    ctx.font = `900 30px ${FONT_FAMILY}`;
    ctx.fillText("meedanplay.app   •   @taaleelahplay", STORY_WIDTH / 2, 1612);

    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("شاركها ستوري وتحدّ شلتك في تعليلة", STORY_WIDTH / 2, 1662);

    return canvas;
  }

  /**
   * رسم بطاقة النتيجة على عنصر Canvas (1080×1350 للمنشور أو 1080×1920 للستوري)
   */
  async function generateCanvas({
    teams = [],
    analytics = null,
    matchEvents = [],
    profileName = "عام",
    theme = "dark-glass",
    timestamp = Date.now(),
    format = "post"
  }) {
    await ensureArabicFontReady();
    const logoImg = await loadBrandLogoImage();

    const palette = THEME_PALETTES[theme] || THEME_PALETTES["dark-glass"];

    // ترتيب الفرق تنازلياً مع الاحتفاظ بفهرس اللون الأصلي (يدعم 2 إلى 6 فرق)
    const ranked = teams
      .map((t, origIdx) => {
        const ts =
          analytics && Array.isArray(analytics.teamStats) && analytics.teamStats[origIdx]
            ? analytics.teamStats[origIdx]
            : { accuracy: 0, correct: 0 };
        return {
          origIdx,
          name: t.name || `الفريق ${origIdx + 1}`,
          score: Math.max(0, Math.round(Number(t.score) || 0)),
          accuracy: Number(ts.accuracy) || 0,
          correct: Number(ts.correct) || 0,
          color: TEAM_COLORS[origIdx % TEAM_COLORS.length]
        };
      })
      .sort((a, b) => b.score - a.score);

    const topScore = ranked[0] ? ranked[0].score : 0;
    const leaders = ranked.filter((r) => r.score === topScore);
    const isDraw = leaders.length !== 1;
    const runnerUpScore = ranked.find((r) => r.score < topScore)?.score ?? topScore;
    const margin = Math.max(0, topScore - runnerUpScore);

    if (format === "story") {
      return renderClassicStoryCanvas({
        ranked,
        topScore,
        leaders,
        isDraw,
        margin,
        analytics,
        matchEvents,
        profileName,
        palette,
        timestamp,
        logoImg
      });
    }

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // 1) الخلفية المتدرجة وهالات الأستوديو الهادئة
    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.5, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb1 = ctx.createRadialGradient(WIDTH * 0.82, HEIGHT * 0.14, 10, WIDTH * 0.82, HEIGHT * 0.14, 420);
    orb1.addColorStop(0, palette.orb1);
    orb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb2 = ctx.createRadialGradient(WIDTH * 0.18, HEIGHT * 0.84, 10, WIDTH * 0.18, HEIGHT * 0.84, 420);
    orb2.addColorStop(0, palette.orb2);
    orb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // إطار خارجي أنيق
    drawRoundedRect(ctx, 32, 32, WIDTH - 64, HEIGHT - 64, 38);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 2) الترويسة: شعار واسم «تعليلة» + اسم المجموعة + التاريخ
    const headerY = 104;
    // الشعار الدائري الذهبي في أقصى اليمين (RTL)
    drawBrandLogoCircle(ctx, logoImg, WIDTH - 106, headerY, 38);
    // شارة اسم «تعليلة» بجانب الشعار
    drawRoundedRect(ctx, WIDTH - 352, headerY - 34, 196, 68, 20);
    const brandGrad = ctx.createLinearGradient(WIDTH - 352, headerY - 34, WIDTH - 156, headerY + 34);
    brandGrad.addColorStop(0, "#F59E0B");
    brandGrad.addColorStop(1, "#D97706");
    ctx.fillStyle = brandGrad;
    ctx.fill();

    ctx.fillStyle = "#0B0F1A";
    ctx.font = `900 34px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.fillText("تعليلة", WIDTH - 254, headerY + 2);

    // اسم المجموعة والتاريخ في اليسار
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText(truncateToWidth(ctx, `المجموعة: ${profileName}`, 460), 74, headerY - 14);

    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillText(formatArabicDate(timestamp), 74, headerY + 20);

    // 3) القسم الرئيسي: لافتة الفائز أو التعادل
    const heroX = 68;
    const heroY = 186;
    const heroW = WIDTH - 136;
    const heroH = 278;

    drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 30);
    ctx.fillStyle = palette.heroBg;
    ctx.fill();
    ctx.strokeStyle = isDraw ? palette.accent1 : palette.heroBorder;
    ctx.lineWidth = 3;
    ctx.stroke();

    drawTrophyIcon(ctx, WIDTH / 2, heroY + 72, isDraw, palette.accent2);

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent2;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText(isDraw ? "منافسة متكافئة ومثيرة!" : "بطل الجولة", WIDTH / 2, heroY + 136);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 50px ${FONT_FAMILY}`;
    const mainHeadline = isDraw
      ? leaders.length === 2
        ? `تعادل: ${leaders[0].name} و${leaders[1].name}`
        : `تعادل ${leaders.length} فرق في الصدارة!`
      : leaders[0].name;
    ctx.fillText(truncateToWidth(ctx, mainHeadline, heroW - 80), WIDTH / 2, heroY + 194);

    // شارة فارق النقاط
    const marginLabel = isDraw
      ? `الرصيد المتعادل: ${topScore} نقطة`
      : `تتويج برصيد ${topScore} نقطة  •  بفارق +${margin} نقطة`;
    drawRoundedRect(ctx, WIDTH / 2 - 260, heroY + 228, 520, 40, 999);
    ctx.fillStyle = palette.pillBg;
    ctx.fill();
    ctx.strokeStyle = palette.pillBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText(truncateToWidth(ctx, marginLabel, 490), WIDTH / 2, heroY + 249);

    // 4) جدول الترتيب النهائي لجميع الفرق (يتكيّف لـ 2 أو 3 أو 4 فرق)
    const tableTitleY = 516;
    ctx.textAlign = "right";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 28px ${FONT_FAMILY}`;
    ctx.fillText("الترتيب النهائي للفرق", WIDTH - 74, tableTitleY);

    const listStartY = 556;
    const listAvailH = 445;
    const count = Math.max(2, ranked.length);
    const rowGap = count >= 4 ? 16 : 22;
    const rowH = Math.min(130, Math.floor((listAvailH - rowGap * (count - 1)) / count));

    ranked.forEach((team, idx) => {
      const y = listStartY + idx * (rowH + rowGap);
      const isLeader = team.score === topScore;

      drawRoundedRect(ctx, 68, y, WIDTH - 136, rowH, 24);
      ctx.fillStyle = isLeader ? team.color.soft : palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = isLeader ? team.color.border : palette.cardBorder;
      ctx.lineWidth = isLeader ? 2.5 : 1.5;
      ctx.stroke();

      // شريط لون الفريق على الحافة اليمنى (RTL)
      drawRoundedRect(ctx, WIDTH - 84, y + 14, 10, rowH - 28, 6);
      ctx.fillStyle = team.color.main;
      ctx.fill();

      // شارة الترتيب (#1..#4)
      const rankCx = WIDTH - 130;
      const rankCy = y + rowH / 2;
      ctx.beginPath();
      ctx.arc(rankCx, rankCy, 26, 0, Math.PI * 2);
      ctx.fillStyle = isLeader ? team.color.main : "rgba(255,255,255,0.1)";
      ctx.fill();

      ctx.textAlign = "center";
      ctx.fillStyle = isLeader ? "#060b19" : palette.textPrimary;
      ctx.font = `900 26px ${FONT_FAMILY}`;
      ctx.fillText(`#${idx + 1}`, rankCx, rankCy + 2);

      // اسم الفريق ونسبة الدقة
      ctx.textAlign = "right";
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `900 ${count >= 4 ? 30 : 34}px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, team.name, 480), WIDTH - 178, rankCy - 14);

      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 21px ${FONT_FAMILY}`;
      ctx.fillText(`الدقة: ${team.accuracy}%   •   إجابات صحيحة: ${team.correct}`, WIDTH - 178, rankCy + 22);

      // النقاط في اليسار
      ctx.textAlign = "left";
      ctx.fillStyle = team.color.main;
      ctx.font = `900 ${count >= 4 ? 44 : 50}px ${FONT_FAMILY}`;
      ctx.fillText(String(team.score), 102, rankCy - 6);

      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 18px ${FONT_FAMILY}`;
      ctx.fillText("نقطة", 106, rankCy + 28);
    });

    // 5) شريط أبرز الإحصائيات (Highlights)
    const hi = computeHighlights(matchEvents, analytics);
    const hiY = 1044;
    const hiGap = 20;
    const hiW = Math.floor((WIDTH - 136 - hiGap * 2) / 3);
    const hiH = 158;

    const hiCards = [
      { label: "الفئة الأقوى", value: hi.strongestCat, color: palette.accent1 },
      { label: "أعلى ضربة", value: hi.topStrikeText, color: palette.accent2 },
      { label: hi.thirdLabel, value: hi.thirdValue, color: "#34d399" }
    ];

    hiCards.forEach((item, idx) => {
      // الترتيب من اليمين لليسار
      const x = WIDTH - 68 - (idx + 1) * hiW - idx * hiGap;
      drawRoundedRect(ctx, x, hiY, hiW, hiH, 22);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 22px ${FONT_FAMILY}`;
      ctx.fillText(item.label, x + hiW / 2, hiY + 46);

      ctx.fillStyle = item.color;
      ctx.font = `900 30px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, item.value, hiW - 28), x + hiW / 2, hiY + 104);
    });

    // 6) التذييل الأنيق
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, HEIGHT - 102);
    ctx.lineTo(WIDTH - 96, HEIGHT - 102);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة  •  منصة ألعاب الجمعات والتحدي  •  meedanplay.app", WIDTH / 2, HEIGHT - 76);
    ctx.fillStyle = "#FCD34D";
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillText("@taaleelahplay", WIDTH / 2, HEIGHT - 48);

    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) => {
      if (!canvas || typeof canvas.toBlob !== "function") {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  }

  function getDefaultFilename(prefix = "seen-jeem-result") {
    const dateStr = new Date().toISOString().slice(0, 10);
    return `${prefix}-${dateStr}.png`;
  }

  /**
   * توليد بطاقة نتيجة جلسة «برا السالفة» بدقة 1080×1350 (4:5) — تدعم حتى 12 لاعباً
   */
  async function generateBaraSalfaResultCard(sessionData = {}, theme = "dark-glass") {
    await ensureArabicFontReady();
    const logoImg = await loadBrandLogoImage();
    const palette = THEME_PALETTES[theme] || THEME_PALETTES["dark-glass"];
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // الخلفية والهالات
    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.5, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb1 = ctx.createRadialGradient(WIDTH * 0.8, HEIGHT * 0.14, 10, WIDTH * 0.8, HEIGHT * 0.14, 420);
    orb1.addColorStop(0, "rgba(168, 85, 247, 0.28)");
    orb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb2 = ctx.createRadialGradient(WIDTH * 0.18, HEIGHT * 0.85, 10, WIDTH * 0.18, HEIGHT * 0.85, 420);
    orb2.addColorStop(0, palette.orb2);
    orb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawRoundedRect(ctx, 32, 32, WIDTH - 64, HEIGHT - 64, 38);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 1) الترويسة
    const headerY = 104;
    drawBrandLogoCircle(ctx, logoImg, WIDTH - 106, headerY, 38);
    drawRoundedRect(ctx, WIDTH - 404, headerY - 34, 248, 68, 20);
    const brandGrad = ctx.createLinearGradient(WIDTH - 404, headerY - 34, WIDTH - 156, headerY + 34);
    brandGrad.addColorStop(0, "#F59E0B");
    brandGrad.addColorStop(1, "#D97706");
    ctx.fillStyle = brandGrad;
    ctx.fill();

    ctx.fillStyle = "#111322";
    ctx.font = `900 32px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.fillText("برا السالفة", WIDTH - 280, headerY + 2);

    const roundsCount = Math.max(1, Number(sessionData.roundsCount) || 1);
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText(`عدد الجولات: ${roundsCount}`, 74, headerY - 14);
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillText(formatArabicDate(sessionData.timestamp || Date.now()), 74, headerY + 20);

    // ترتيب اللاعبين
    const players = (Array.isArray(sessionData.players) ? sessionData.players : [])
      .map((p) => ({
        name: String(p.name || "لاعب").slice(0, 26),
        score: Math.max(0, Math.round(Number(p.score) || 0)),
        insiderRounds: Math.max(0, Number(p.insiderRounds) || 0),
        correctVotes: Math.max(0, Number(p.correctVotes) || 0),
        outsiderRounds: Math.max(0, Number(p.outsiderRounds) || 0),
        correctGuesses: Math.max(0, Number(p.correctGuesses) || 0)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    const topScore = players[0] ? players[0].score : 0;
    const leaders = players.filter((p) => p.score === topScore);
    const isDraw = leaders.length !== 1;

    // 2) لافتة بطل الجلسة
    const heroX = 68;
    const heroY = 180;
    const heroW = WIDTH - 136;
    const heroH = 250;
    drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 30);
    ctx.fillStyle = palette.heroBg;
    ctx.fill();
    ctx.strokeStyle = isDraw ? palette.accent1 : palette.heroBorder;
    ctx.lineWidth = 3;
    ctx.stroke();

    drawTrophyIcon(ctx, WIDTH / 2, heroY + 66, isDraw, palette.accent2);

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent2;
    ctx.font = `800 25px ${FONT_FAMILY}`;
    ctx.fillText(isDraw ? "تعادل مثير في الصدارة!" : "بطل جلسة برا السالفة", WIDTH / 2, heroY + 128);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 46px ${FONT_FAMILY}`;
    const heroHeadline = isDraw
      ? leaders.slice(0, 2).map((l) => l.name).join(" و ") + (leaders.length > 2 ? ` (+${leaders.length - 2})` : "")
      : (leaders[0] && leaders[0].name) || "—";
    ctx.fillText(truncateToWidth(ctx, heroHeadline, heroW - 80), WIDTH / 2, heroY + 184);

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText(`أعلى رصيد: ${topScore} نقطة  •  ${players.length} لاعبين`, WIDTH / 2, heroY + 224);

    // 3) جدول الترتيب (عمود واحد <= 5، شبكي 2 عمود لـ 6–12 لاعباً)
    ctx.textAlign = "right";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText("الترتيب النهائي للاعبين", WIDTH - 74, 474);

    const listY = 508;
    const listH = 492;
    const twoCols = players.length >= 6;

    if (twoCols) {
      const colGap = 18;
      const colW = Math.floor((WIDTH - 136 - colGap) / 2);
      const rows = Math.ceil(players.length / 2);
      const rowGap = 12;
      const rowH = Math.min(82, Math.floor((listH - rowGap * (rows - 1)) / rows));

      players.forEach((p, idx) => {
        const col = idx % 2; // 0 يمين، 1 يسار (RTL)
        const row = Math.floor(idx / 2);
        const x = col === 0 ? WIDTH - 68 - colW : 68;
        const y = listY + row * (rowH + rowGap);
        const isLead = p.score === topScore && topScore > 0;

        drawRoundedRect(ctx, x, y, colW, rowH, 16);
        ctx.fillStyle = isLead ? "rgba(245, 158, 11, 0.16)" : palette.cardBg;
        ctx.fill();
        ctx.strokeStyle = isLead ? "rgba(251, 191, 36, 0.65)" : palette.cardBorder;
        ctx.lineWidth = isLead ? 2 : 1.2;
        ctx.stroke();

        const cy = y + rowH / 2;
        ctx.textAlign = "right";
        ctx.fillStyle = isLead ? "#fde68a" : palette.accent1;
        ctx.font = `900 24px ${FONT_FAMILY}`;
        ctx.fillText(`#${idx + 1}`, x + colW - 16, cy);

        ctx.fillStyle = palette.textPrimary;
        ctx.font = `800 24px ${FONT_FAMILY}`;
        ctx.fillText(truncateToWidth(ctx, p.name, colW - 175), x + colW - 64, cy);

        ctx.textAlign = "left";
        ctx.fillStyle = isLead ? "#fbbf24" : "#38bdf8";
        ctx.font = `900 28px ${FONT_FAMILY}`;
        ctx.fillText(`${p.score}`, x + 18, cy);
      });
    } else {
      const count = Math.max(1, players.length);
      const rowGap = 16;
      const rowH = Math.min(92, Math.floor((listH - rowGap * (count - 1)) / count));
      players.forEach((p, idx) => {
        const y = listY + idx * (rowH + rowGap);
        const isLead = p.score === topScore && topScore > 0;
        drawRoundedRect(ctx, 68, y, WIDTH - 136, rowH, 20);
        ctx.fillStyle = isLead ? "rgba(245, 158, 11, 0.16)" : palette.cardBg;
        ctx.fill();
        ctx.strokeStyle = isLead ? "rgba(251, 191, 36, 0.65)" : palette.cardBorder;
        ctx.lineWidth = isLead ? 2.2 : 1.5;
        ctx.stroke();

        const cy = y + rowH / 2;
        ctx.textAlign = "right";
        ctx.fillStyle = isLead ? "#fde68a" : palette.accent1;
        ctx.font = `900 28px ${FONT_FAMILY}`;
        ctx.fillText(`#${idx + 1}`, WIDTH - 94, cy);

        ctx.fillStyle = palette.textPrimary;
        ctx.font = `900 32px ${FONT_FAMILY}`;
        ctx.fillText(truncateToWidth(ctx, p.name, 520), WIDTH - 156, cy);

        ctx.textAlign = "left";
        ctx.fillStyle = isLead ? "#fbbf24" : "#38bdf8";
        ctx.font = `900 40px ${FONT_FAMILY}`;
        ctx.fillText(`${p.score} نقطة`, 96, cy);
      });
    }

    // 4) شريط ألقاب الجلسة: أفضل محقق + أخطر متسلّل
    let bestDetective = null;
    let bestInfiltrator = null;
    players.forEach((p) => {
      if (p.correctVotes > 0) {
        const rate = p.insiderRounds > 0 ? Math.round((p.correctVotes / p.insiderRounds) * 100) : 100;
        if (
          !bestDetective ||
          p.correctVotes > bestDetective.correctVotes ||
          (p.correctVotes === bestDetective.correctVotes && rate > bestDetective.rate)
        ) {
          bestDetective = { name: p.name, correctVotes: p.correctVotes, rate };
        }
      }
      if (p.correctGuesses > 0) {
        const rate = p.outsiderRounds > 0 ? Math.round((p.correctGuesses / p.outsiderRounds) * 100) : 100;
        if (
          !bestInfiltrator ||
          p.correctGuesses > bestInfiltrator.correctGuesses ||
          (p.correctGuesses === bestInfiltrator.correctGuesses && rate > bestInfiltrator.rate)
        ) {
          bestInfiltrator = { name: p.name, correctGuesses: p.correctGuesses, rate };
        }
      }
    });

    const awardY = 1036;
    const awardGap = 22;
    const awardW = Math.floor((WIDTH - 136 - awardGap) / 2);
    const awardH = 166;
    const awardCards = [
      {
        title: "أفضل محقق (كشف المتسلّل)",
        name: bestDetective ? bestDetective.name : "—",
        sub: bestDetective ? `${bestDetective.correctVotes} تصويت صحيح (${bestDetective.rate}%)` : "لا يوجد تصويت صحيح بعد",
        color: "#34d399"
      },
      {
        title: "أخطر متسلّل (تخمين الكلمة)",
        name: bestInfiltrator ? bestInfiltrator.name : "—",
        sub: bestInfiltrator ? `${bestInfiltrator.correctGuesses} تخمين ناجح (${bestInfiltrator.rate}%)` : "لم ينجح متسلّل في التخمين",
        color: "#fbbf24"
      }
    ];

    awardCards.forEach((card, idx) => {
      const x = idx === 0 ? WIDTH - 68 - awardW : 68;
      drawRoundedRect(ctx, x, awardY, awardW, awardH, 22);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 22px ${FONT_FAMILY}`;
      ctx.fillText(card.title, x + awardW / 2, awardY + 40);

      ctx.fillStyle = card.color;
      ctx.font = `900 34px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, card.name, awardW - 36), x + awardW / 2, awardY + 92);

      ctx.fillStyle = palette.textSecondary;
      ctx.font = `700 20px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, card.sub, awardW - 36), x + awardW / 2, awardY + 136);
    });

    // 5) التذييل
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, HEIGHT - 102);
    ctx.lineTo(WIDTH - 96, HEIGHT - 102);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة  •  لعبة «برا السالفة» الجماعية  •  meedanplay.app", WIDTH / 2, HEIGHT - 76);
    ctx.fillStyle = "#FCD34D";
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillText("@taaleelahplay", WIDTH / 2, HEIGHT - 48);

    return canvas;
  }

  /**
   * توليد بطاقة تتويج بطل البطولة (1080×1350)
   */
  async function generateTournamentResultCard(tData = {}, theme = "dark-glass") {
    const teams = Array.isArray(tData.standings) ? tData.standings : [];
    return generateCanvas({
      teams: teams.slice(0, 4).map((t, i) => ({
        id: `t-${i}`,
        name: t.name,
        score: Number(t.points !== undefined ? t.points : t.score) || 0
      })),
      analytics: {
        totalQuestions: Number(tData.completedMatches) || 0,
        overallAccuracy: 100,
        totalSteals: 0,
        teamStats: teams.slice(0, 4).map((t) => ({
          name: t.name,
          accuracy: 100,
          correct: Number(t.wins) || 0
        }))
      },
      matchEvents: [],
      profileName: `🏆 ${tData.name || "بطولة تعليلة"}`,
      theme,
      timestamp: tData.timestamp || Date.now()
    });
  }

  function downloadBlobAsPNG(blob, filename = getDefaultFilename()) {
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1800);
    return true;
  }

  function canNativeShareFiles() {
    try {
      if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
      if (typeof File === "undefined") return false;
      if (typeof navigator.canShare === "function") {
        const dummy = new File([new Uint8Array([0])], "test.png", { type: "image/png" });
        return Boolean(navigator.canShare({ files: [dummy] }));
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  async function shareResultBlob(blob, title = "نتيجة مباراة تعليلة") {
    if (!blob || !canNativeShareFiles()) return { ok: false, reason: "unsupported" };
    try {
      const file = new File([blob], getDefaultFilename(), { type: "image/png" });
      await navigator.share({
        title,
        text: "نتائج جولتنا في منصة تعليلة 🌙🏆",
        files: [file]
      });
      return { ok: true };
    } catch (err) {
      if (err && err.name === "AbortError") {
        return { ok: false, reason: "aborted" };
      }
      return { ok: false, reason: "error" };
    }
  }

  async function copyResultBlobToClipboard(blob) {
    if (!blob) return { ok: false, reason: "no-blob" };
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function" &&
        typeof window.ClipboardItem === "function"
      ) {
        const item = new window.ClipboardItem({ "image/png": blob });
        await navigator.clipboard.write([item]);
        return { ok: true };
      }
      return { ok: false, reason: "unsupported" };
    } catch (_err) {
      return { ok: false, reason: "error" };
    }
  }

  /**
   * توليد بطاقة نتيجة جلسة «المافيا» بدقة 1080×1350 (4:5) — تدعم حتى 16 لاعباً
   */
  async function generateMafiaResultCard(sessionData = {}, theme = "dark-glass") {
    await ensureArabicFontReady();
    const logoImg = await loadBrandLogoImage();
    const palette = THEME_PALETTES[theme] || THEME_PALETTES["dark-glass"];
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    // الخلفية الداكنة السينمائية
    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.5, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const faction = sessionData.winnerFaction || "citizens";
    const factionAccent =
      faction === "mafia"
        ? "#f43f5e"
        : faction === "jester"
          ? "#c084fc"
          : faction === "serial_killer"
            ? "#f97316"
            : "#22d3ee";

    const orb1 = ctx.createRadialGradient(WIDTH * 0.8, HEIGHT * 0.14, 10, WIDTH * 0.8, HEIGHT * 0.14, 440);
    orb1.addColorStop(
      0,
      faction === "mafia"
        ? "rgba(244, 63, 94, 0.3)"
        : faction === "jester"
          ? "rgba(192, 132, 252, 0.3)"
          : faction === "serial_killer"
            ? "rgba(249, 115, 22, 0.3)"
            : "rgba(34, 211, 238, 0.28)"
    );
    orb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawRoundedRect(ctx, 32, 32, WIDTH - 64, HEIGHT - 64, 38);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 1) الترويسة
    const headerY = 104;
    drawBrandLogoCircle(ctx, logoImg, WIDTH - 106, headerY, 38);
    drawRoundedRect(ctx, WIDTH - 404, headerY - 34, 248, 68, 20);
    const brandGrad = ctx.createLinearGradient(WIDTH - 404, headerY - 34, WIDTH - 156, headerY + 34);
    brandGrad.addColorStop(0, "#F59E0B");
    brandGrad.addColorStop(1, "#D97706");
    ctx.fillStyle = brandGrad;
    ctx.fill();

    ctx.fillStyle = "#111322";
    ctx.font = `900 32px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.fillText("🎭 المافيا", WIDTH - 280, headerY + 2);

    const nights = Math.max(1, Number(sessionData.nightsPlayed) || 1);
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText(`عدد الليالي: ${nights}`, 74, headerY - 14);
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillText(formatArabicDate(sessionData.timestamp || Date.now()), 74, headerY + 20);

    // 2) لافتة الفصيل الفائز
    const heroX = 68;
    const heroY = 176;
    const heroW = WIDTH - 136;
    const heroH = 224;
    drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 30);
    ctx.fillStyle = palette.heroBg;
    ctx.fill();
    ctx.strokeStyle = factionAccent;
    ctx.lineWidth = 3;
    ctx.stroke();

    drawTrophyIcon(ctx, WIDTH / 2, heroY + 60, false, factionAccent);

    ctx.textAlign = "center";
    ctx.fillStyle = factionAccent;
    ctx.font = `800 24px ${FONT_FAMILY}`;
    ctx.fillText("نتيجة جلسة الراوي الآلي", WIDTH / 2, heroY + 116);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 46px ${FONT_FAMILY}`;
    ctx.fillText(truncateToWidth(ctx, sessionData.title || "انتهت الجولة!", heroW - 60), WIDTH / 2, heroY + 168);

    const players = (Array.isArray(sessionData.players) ? sessionData.players : []).slice(0, 16);
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `700 21px ${FONT_FAMILY}`;
    ctx.fillText(`${players.length} لاعبين  •  ${nights} ${nights === 1 ? "ليلة" : "ليالٍ"}`, WIDTH / 2, heroY + 204);

    // 3) جدول اللاعبين وأدوارهم الحقيقية (عمودان حتى 16 لاعباً)
    ctx.textAlign = "right";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText("كشف الأدوار الحقيقية لجميع اللاعبين", WIDTH - 74, 444);

    const listY = 474;
    const listH = 540;
    const twoCols = players.length > 6;
    const colGap = 16;
    const colW = twoCols ? Math.floor((WIDTH - 136 - colGap) / 2) : WIDTH - 136;
    const rows = twoCols ? Math.ceil(players.length / 2) : Math.max(1, players.length);
    const rowGap = 10;
    const rowH = Math.min(76, Math.floor((listH - rowGap * (rows - 1)) / rows));

    players.forEach((p, idx) => {
      const col = twoCols ? idx % 2 : 0;
      const row = twoCols ? Math.floor(idx / 2) : idx;
      const x = twoCols ? (col === 0 ? WIDTH - 68 - colW : 68) : 68;
      const y = listY + row * (rowH + rowGap);
      const isMafia = p.role === "mafia";
      const isJester = p.role === "jester";
      const roleColor = isMafia ? "#fb7185" : isJester ? "#d8b4fe" : p.role === "doctor" ? "#34d399" : p.role === "detective" ? "#38bdf8" : palette.textSecondary;

      drawRoundedRect(ctx, x, y, colW, rowH, 16);
      ctx.fillStyle = isMafia ? "rgba(244, 63, 94, 0.14)" : palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = isMafia ? "rgba(251, 113, 133, 0.55)" : palette.cardBorder;
      ctx.lineWidth = isMafia ? 2 : 1.2;
      ctx.stroke();

      const cy = y + rowH / 2;
      ctx.textAlign = "right";
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 ${rowH < 60 ? 21 : 24}px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, p.name || "لاعب", colW - 210), x + colW - 18, cy);

      ctx.textAlign = "left";
      ctx.fillStyle = roleColor;
      ctx.font = `800 ${rowH < 60 ? 19 : 22}px ${FONT_FAMILY}`;
      const badgeText = `${p.roleIcon || ""} ${p.roleLabel || "مواطن"}  ${p.alive ? "🟢" : "💀"}`;
      ctx.fillText(truncateToWidth(ctx, badgeText, 195), x + 16, cy);
    });

    // 4) أبرز لقطات الجلسة (إنقاذات الطبيب + كشوفات المحقق)
    const hi = sessionData.highlights || {};
    const hiY = 1044;
    const hiGap = 22;
    const hiW = Math.floor((WIDTH - 136 - hiGap) / 2);
    const hiH = 158;
    const hiCards = [
      {
        title: "🩺 إنقاذات الطبيب الناجحة",
        value: `${Number(hi.doctorSaves) || 0} إنقاذ`,
        color: "#34d399"
      },
      {
        title: "🔍 كشوفات المحقق للمافيا",
        value: `${Number(hi.detectiveHits) || 0} من ${Number(hi.detectiveChecks) || 0} فحص`,
        color: "#38bdf8"
      }
    ];

    hiCards.forEach((card, idx) => {
      const x = idx === 0 ? WIDTH - 68 - hiW : 68;
      drawRoundedRect(ctx, x, hiY, hiW, hiH, 22);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 22px ${FONT_FAMILY}`;
      ctx.fillText(card.title, x + hiW / 2, hiY + 46);

      ctx.fillStyle = card.color;
      ctx.font = `900 36px ${FONT_FAMILY}`;
      ctx.fillText(card.value, x + hiW / 2, hiY + 106);
    });

    // 5) التذييل
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, HEIGHT - 102);
    ctx.lineTo(WIDTH - 96, HEIGHT - 102);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة  •  لعبة «المافيا» الجماعية  •  meedanplay.app", WIDTH / 2, HEIGHT - 76);
    ctx.fillStyle = "#FCD34D";
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillText("@taaleelahplay", WIDTH / 2, HEIGHT - 48);

    return canvas;
  }

  /**
   * توليد بطاقة نتيجة طور «تحدي الصوت» المستقل بدقة 1080×1350 (4:5) — تدعم حتى 6 فرق
   */
  async function generateAudioChallengeResultCard(sessionData = {}, theme = "dark-glass") {
    await ensureArabicFontReady();
    const logoImg = await loadBrandLogoImage();
    const palette = THEME_PALETTES[theme] || THEME_PALETTES["dark-glass"];
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.5, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb1 = ctx.createRadialGradient(WIDTH * 0.8, HEIGHT * 0.14, 10, WIDTH * 0.8, HEIGHT * 0.14, 420);
    orb1.addColorStop(0, "rgba(34, 211, 238, 0.28)");
    orb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawRoundedRect(ctx, 32, 32, WIDTH - 64, HEIGHT - 64, 38);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 1) الترويسة
    const headerY = 104;
    drawBrandLogoCircle(ctx, logoImg, WIDTH - 106, headerY, 38);
    drawRoundedRect(ctx, WIDTH - 434, headerY - 34, 278, 68, 20);
    const brandGrad = ctx.createLinearGradient(WIDTH - 434, headerY - 34, WIDTH - 156, headerY + 34);
    brandGrad.addColorStop(0, "#F59E0B");
    brandGrad.addColorStop(1, "#D97706");
    ctx.fillStyle = brandGrad;
    ctx.fill();

    ctx.fillStyle = "#111322";
    ctx.font = `900 30px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.fillText("🎵 تحدي الصوت", WIDTH - 295, headerY + 2);

    const totalRounds = Math.max(1, Number(sessionData.totalRounds) || 1);
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText(`عدد المقاطع: ${totalRounds}`, 74, headerY - 14);
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillText(formatArabicDate(sessionData.timestamp || Date.now()), 74, headerY + 20);

    const teams = (Array.isArray(sessionData.teams) ? sessionData.teams : [])
      .map((t, idx) => ({
        name: String(t.name || `الفريق ${idx + 1}`).slice(0, 24),
        score: Math.max(0, Math.round(Number(t.score) || 0)),
        correctCount: Math.max(0, Math.floor(Number(t.correctCount) || 0)),
        color: t.color || "#22d3ee"
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const topScore = teams[0] ? teams[0].score : 0;
    const leaders = teams.filter((t) => t.score === topScore);
    const isDraw = leaders.length !== 1;

    // 2) لافتة البطل
    const heroX = 68;
    const heroY = 180;
    const heroW = WIDTH - 136;
    const heroH = 240;
    drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 30);
    ctx.fillStyle = palette.heroBg;
    ctx.fill();
    ctx.strokeStyle = isDraw ? palette.accent1 : palette.heroBorder;
    ctx.lineWidth = 3;
    ctx.stroke();

    drawTrophyIcon(ctx, WIDTH / 2, heroY + 62, isDraw, palette.accent2);

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent2;
    ctx.font = `800 24px ${FONT_FAMILY}`;
    ctx.fillText(isDraw ? "تعادل في قمة تحدي الصوت!" : "بطل تحدي الصوت المستقل", WIDTH / 2, heroY + 122);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 46px ${FONT_FAMILY}`;
    const heroName = isDraw
      ? leaders.slice(0, 2).map((l) => l.name).join(" و ")
      : (leaders[0] && leaders[0].name) || "—";
    ctx.fillText(truncateToWidth(ctx, heroName, heroW - 80), WIDTH / 2, heroY + 178);

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    const modeLabel = sessionData.playbackMode === "progressive" ? "نمط التدرّج الزمني (3ث ← 7ث ← كامل)" : "النمط القياسي";
    ctx.fillText(`${modeLabel}  •  ${totalRounds} مقطع`, WIDTH / 2, heroY + 216);

    // 3) ترتيب الفرق (حتى 6 فرق)
    ctx.textAlign = "right";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText("الترتيب النهائي للفرق", WIDTH - 74, 466);

    const listY = 500;
    const listH = 660;
    const count = Math.max(1, teams.length);
    const rowGap = 14;
    const rowH = Math.min(102, Math.floor((listH - rowGap * (count - 1)) / count));

    teams.forEach((t, idx) => {
      const y = listY + idx * (rowH + rowGap);
      const isLead = t.score === topScore && topScore > 0;
      drawRoundedRect(ctx, 68, y, WIDTH - 136, rowH, 20);
      ctx.fillStyle = isLead ? "rgba(245, 158, 11, 0.16)" : palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = isLead ? "#fbbf24" : t.color;
      ctx.lineWidth = isLead ? 2.5 : 1.5;
      ctx.stroke();

      const cy = y + rowH / 2;
      ctx.textAlign = "right";
      ctx.fillStyle = isLead ? "#fde68a" : t.color;
      ctx.font = `900 28px ${FONT_FAMILY}`;
      ctx.fillText(`#${idx + 1}`, WIDTH - 96, cy);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `900 32px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, t.name, 480), WIDTH - 156, cy - 12);

      ctx.fillStyle = palette.textMuted;
      ctx.font = `700 20px ${FONT_FAMILY}`;
      ctx.fillText(`إجابات صحيحة: ${t.correctCount}`, WIDTH - 156, cy + 20);

      ctx.textAlign = "left";
      ctx.fillStyle = isLead ? "#fbbf24" : t.color;
      ctx.font = `900 42px ${FONT_FAMILY}`;
      ctx.fillText(`${t.score} نقطة`, 96, cy);
    });

    // 4) التذييل
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, HEIGHT - 102);
    ctx.lineTo(WIDTH - 96, HEIGHT - 102);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة  •  طور «تحدي الصوت»  •  meedanplay.app", WIDTH / 2, HEIGHT - 76);
    ctx.fillStyle = "#FCD34D";
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillText("@taaleelahplay", WIDTH / 2, HEIGHT - 48);

    return canvas;
  }

  /**
   * توليد بطاقة نتيجة سباق «تحدي الكل» بدقة 1080×1350 (4:5) — منصة تتويج 1/2/3 + الترتيب الكامل
   */
  async function generateQuizRaceResultCard(sessionData = {}, theme = "dark-glass") {
    await ensureArabicFontReady();
    const logoImg = await loadBrandLogoImage();
    const palette = THEME_PALETTES[theme] || THEME_PALETTES["dark-glass"];
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    ctx.direction = "rtl";
    ctx.textBaseline = "middle";

    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.5, palette.bgMid);
    bgGrad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb1 = ctx.createRadialGradient(WIDTH * 0.82, HEIGHT * 0.14, 10, WIDTH * 0.82, HEIGHT * 0.14, 440);
    orb1.addColorStop(0, "rgba(245, 158, 11, 0.28)");
    orb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const orb2 = ctx.createRadialGradient(WIDTH * 0.18, HEIGHT * 0.86, 10, WIDTH * 0.18, HEIGHT * 0.86, 420);
    orb2.addColorStop(0, "rgba(16, 185, 129, 0.22)");
    orb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawRoundedRect(ctx, 32, 32, WIDTH - 64, HEIGHT - 64, 38);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 1) الترويسة
    const headerY = 104;
    drawBrandLogoCircle(ctx, logoImg, WIDTH - 106, headerY, 38);
    drawRoundedRect(ctx, WIDTH - 434, headerY - 34, 278, 68, 20);
    const brandGrad = ctx.createLinearGradient(WIDTH - 434, headerY - 34, WIDTH - 156, headerY + 34);
    brandGrad.addColorStop(0, "#F59E0B");
    brandGrad.addColorStop(1, "#D97706");
    ctx.fillStyle = brandGrad;
    ctx.fill();

    ctx.fillStyle = "#111322";
    ctx.font = `900 32px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.fillText("🏁 تحدي الكل", WIDTH - 295, headerY + 2);

    const qCount = Math.max(1, Number(sessionData.questionCount) || 1);
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 25px ${FONT_FAMILY}`;
    ctx.fillText(`${qCount} سؤال  •  ${truncateToWidth(ctx, sessionData.categoryLabel || "منوّعات", 340)}`, 74, headerY - 14);
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillText(formatArabicDate(sessionData.timestamp || Date.now()), 74, headerY + 20);

    const players = (Array.isArray(sessionData.standings) ? sessionData.standings : [])
      .map((p, idx) => ({
        name: String(p.name || `لاعب ${idx + 1}`).slice(0, 24),
        avatar: String(p.avatar || "👤").slice(0, 4),
        score: Math.max(0, Math.round(Number(p.score) || 0)),
        correctCount: Math.max(0, Math.floor(Number(p.correctCount) || 0)),
        accuracy: Math.max(0, Math.min(100, Math.round(Number(p.accuracy) || 0))),
        fastestMs: Number.isFinite(Number(p.fastestMs)) && Number(p.fastestMs) > 0 ? Number(p.fastestMs) : null
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    // 2) منصة التتويج للمراكز الثلاثة الأولى
    const podiumY = 176;
    const podiumH = 290;
    const slotW = 290;
    const slotGap = 24;
    const podiumCenterX = WIDTH / 2;
    const slots = [
      { rank: 1, player: players[0] || null, x: podiumCenterX - slotW / 2, h: 224, medal: "🥇", color: "#fbbf24", bg: "rgba(245, 158, 11, 0.2)" },
      { rank: 2, player: players[1] || null, x: podiumCenterX + slotW / 2 + slotGap, h: 186, medal: "🥈", color: "#cbd5e1", bg: "rgba(148, 163, 184, 0.16)" },
      { rank: 3, player: players[2] || null, x: podiumCenterX - slotW / 2 - slotGap - slotW, h: 162, medal: "🥉", color: "#f97316", bg: "rgba(249, 115, 22, 0.16)" }
    ];

    slots.forEach((slot) => {
      if (!slot.player) return;
      const topY = podiumY + (podiumH - slot.h);
      drawRoundedRect(ctx, slot.x, topY, slotW, slot.h, 24);
      ctx.fillStyle = slot.bg;
      ctx.fill();
      ctx.strokeStyle = slot.color;
      ctx.lineWidth = slot.rank === 1 ? 3 : 2;
      ctx.stroke();

      const cx = slot.x + slotW / 2;
      ctx.textAlign = "center";
      ctx.font = `900 42px ${FONT_FAMILY}`;
      ctx.fillStyle = slot.color;
      ctx.fillText(slot.medal, cx, topY + 42);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `900 28px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, slot.player.name, slotW - 28), cx, topY + 96);

      ctx.fillStyle = slot.color;
      ctx.font = `900 34px ${FONT_FAMILY}`;
      ctx.fillText(`${slot.player.score}`, cx, topY + 142);

      if (slot.h >= 180) {
        ctx.fillStyle = palette.textSecondary;
        ctx.font = `700 18px ${FONT_FAMILY}`;
        ctx.fillText(`دقة ${slot.player.accuracy}%`, cx, topY + slot.h - 24);
      }
    });

    // 3) جدول الترتيب الكامل
    ctx.textAlign = "right";
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 26px ${FONT_FAMILY}`;
    ctx.fillText(`جدول الترتيب الكامل (${players.length} لاعبين)`, WIDTH - 74, 504);

    const listY = 536;
    const listH = 510;
    const twoCols = players.length > 6;
    const colGap = 16;
    const colW = twoCols ? Math.floor((WIDTH - 136 - colGap) / 2) : WIDTH - 136;
    const rows = twoCols ? Math.ceil(players.length / 2) : Math.max(1, players.length);
    const rowGap = 10;
    const rowH = Math.min(78, Math.floor((listH - rowGap * (rows - 1)) / rows));

    players.forEach((p, idx) => {
      const col = twoCols ? idx % 2 : 0;
      const row = twoCols ? Math.floor(idx / 2) : idx;
      const x = twoCols ? (col === 0 ? WIDTH - 68 - colW : 68) : 68;
      const y = listY + row * (rowH + rowGap);
      const isTop = idx === 0;

      drawRoundedRect(ctx, x, y, colW, rowH, 16);
      ctx.fillStyle = isTop ? "rgba(245, 158, 11, 0.16)" : palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = isTop ? "#fbbf24" : palette.cardBorder;
      ctx.lineWidth = isTop ? 2 : 1.2;
      ctx.stroke();

      const cy = y + rowH / 2;
      ctx.textAlign = "right";
      ctx.fillStyle = isTop ? "#fde68a" : palette.accent1;
      ctx.font = `900 23px ${FONT_FAMILY}`;
      ctx.fillText(`#${idx + 1}`, x + colW - 18, cy);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 24px ${FONT_FAMILY}`;
      ctx.fillText(truncateToWidth(ctx, p.name, colW - 210), x + colW - 64, cy);

      ctx.textAlign = "left";
      ctx.fillStyle = isTop ? "#fbbf24" : "#38bdf8";
      ctx.font = `900 27px ${FONT_FAMILY}`;
      ctx.fillText(`${p.score}`, x + 18, cy);
    });

    // 4) بطاقة أسرع إجابة وأعلى دقة
    let fastest = null;
    players.forEach((p) => {
      if (p.fastestMs && (!fastest || p.fastestMs < fastest.fastestMs)) fastest = p;
    });
    const statY = 1072;
    const statH = 128;
    drawRoundedRect(ctx, 68, statY, WIDTH - 136, statH, 22);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("⚡ أسرع إجابة صحيحة في السباق", WIDTH / 2, statY + 42);
    ctx.fillStyle = "#34d399";
    ctx.font = `900 32px ${FONT_FAMILY}`;
    const fastLabel = fastest ? `${fastest.name} (${(fastest.fastestMs / 1000).toFixed(2)} ثانية)` : "—";
    ctx.fillText(truncateToWidth(ctx, fastLabel, WIDTH - 180), WIDTH / 2, statY + 88);

    // 5) التذييل
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, HEIGHT - 102);
    ctx.lineTo(WIDTH - 96, HEIGHT - 102);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText("تعليلة  •  طور «تحدي الكل» الجماعي  •  meedanplay.app", WIDTH / 2, HEIGHT - 76);
    ctx.fillStyle = "#FCD34D";
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillText("@taaleelahplay", WIDTH / 2, HEIGHT - 48);

    return canvas;
  }

  window.SeenJeemResultCard = {
    WIDTH,
    HEIGHT,
    STORY_WIDTH,
    STORY_HEIGHT,
    generateCanvas,
    wrapIntoStoryCanvas,
    generateBaraSalfaResultCard,
    generateTournamentResultCard,
    generateMafiaResultCard,
    generateAudioChallengeResultCard,
    generateQuizRaceResultCard,
    canvasToBlob,
    getDefaultFilename,
    downloadBlobAsPNG,
    canNativeShareFiles,
    shareResultBlob,
    copyResultBlobToClipboard
  };
})();
