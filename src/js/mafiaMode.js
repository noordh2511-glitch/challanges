/**
 * محرك لعبة «المافيا» اللاسلكية بالهواتف والتلفزيون — الراوي الآلي (Pack 14)
 * - يدعم 4 إلى 16 لاعباً (العدد المثالي 5+ مع السماح بـ 4 لاعبين للتجربة والجلسات الصغيرة)
 * - الأدوار: المافيا، الطبيب، المحقق، المهرج (اختياري لـ 6+ لاعبين)، والمواطن
 * - آلة حالات كاملة من 8 مراحل: setup -> role_reveal -> night -> dawn_report -> day_discussion -> day_voting -> vote_result -> game_over
 * - منع تسريب مطلق: لا تُعرض الأدوار السرية ولا قرارات الليل في DOM الشاشة الرئيسية أو التلفزيون أو publicState إطلاقاً
 * - التمويه الذكي الليلي: جميع الأحياء يتفاعلون في وقت واحد لمنع كشف الأدوار بصوت النقر
 * - تحكم اللاعب الأول (VIP) + وضع العرض الكامل النظيف + بطاقة نتيجة 1080×1350 + قاعة المشاهير
 */
(function () {
  "use strict";

  const ROLE_META = Object.freeze({
    mafia: {
      id: "mafia",
      label: "مافيا",
      icon: "🕵️",
      team: "mafia",
      description: "تعاون سراً مع شركائك لاختيار هدف كل ليلة وإقصائه دون أن يكشفك المواطنون."
    },
    doctor: {
      id: "doctor",
      label: "الطبيب",
      icon: "🩺",
      team: "citizens",
      description: "اختر كل ليلة لاعباً واحداً لحمايته سراً من محاولة إقصاء المافيا أو القاتل المتسلسل."
    },
    detective: {
      id: "detective",
      label: "المحقق",
      icon: "🔍",
      team: "citizens",
      description: "اختر كل ليلة لاعباً حياً لفحصه، وستصلك الحقيقة سراً على هاتفك مع بزوغ الفجر."
    },
    jester: {
      id: "jester",
      label: "المهرج",
      icon: "🃏",
      team: "jester",
      description: "هدفك الوحيد إقناع المدينة بإقصائك عبر التصويت النهاري لتفوز وحدك فوراً!"
    },
    bodyguard: {
      id: "bodyguard",
      label: "الحارس",
      icon: "🛡️",
      team: "citizens",
      description: "اختر كل ليلة لاعباً آخر لحراسته — إن استهدفته المافيا أو القاتل ينجو اللاعب وتُقصى أنت بدلاً عنه."
    },
    mayor: {
      id: "mayor",
      label: "العمدة",
      icon: "🎖️",
      team: "citizens",
      description: "يمكنك إعلان صفتك كعمدة علناً مرة واحدة في النهار ليُحسب صوتك بصوتين (×2) بقية الجلسة."
    },
    citizen: {
      id: "citizen",
      label: "مواطن",
      icon: "🏘️",
      team: "citizens",
      description: "راقب النقاشات، اكتشف أفراد المافيا، وصوّت لإقصائهم لحماية المدينة."
    },
    godfather: {
      id: "godfather",
      label: "العرّاب",
      icon: "🎩",
      team: "mafia",
      description: "زعيم المافيا — يشارك في اختيار هدف المافيا ليلاً، وإذا فحصه المحقق يظهر له كمواطن بريء!"
    },
    silencer: {
      id: "silencer",
      label: "الكاتم",
      icon: "🤐",
      team: "mafia",
      description: "عضو في المافيا — يختار لاعباً واحداً ليلاً ليُكمّم طوال النهار التالي (ممنوع من الكلام، مسموح له بالتصويت فقط)."
    },
    framer: {
      id: "framer",
      label: "المزوّر",
      icon: "🎭",
      team: "mafia",
      description: "عضو في المافيا — يختار لاعباً بريئاً ليلاً، فإذا فحصه المحقق في نفس الليلة يظهر له كـ«مافيا»!"
    },
    hunter: {
      id: "hunter",
      label: "الصياد",
      icon: "🏹",
      team: "citizens",
      description: "لحظة إقصائك (ليلاً أو نهاراً) تُفتح لك شاشة سريعة لمدة 15 ثانية لاختيار لاعب واحد تأخذه معك خارج اللعبة فوراً!"
    },
    lookout: {
      id: "lookout",
      label: "المراقب",
      icon: "👁️",
      team: "citizens",
      description: "اختر لاعباً كل ليلة لمراقبته، وعند الفجر تصلك سراً قائمة بأسماء من زاروا ذلك اللاعب ليلاً دون كشف أدوارهم."
    },
    medium: {
      id: "medium",
      label: "الشاهد الخفي",
      icon: "🔮",
      team: "citizens",
      description: "تمتلك قدرة لمرة واحدة في الجلسة لكشف الدور الحقيقي لأي لاعب مُقصى سابقاً سراً على هاتفك."
    },
    serial_killer: {
      id: "serial_killer",
      label: "القاتل المتسلسل",
      icon: "🔪",
      team: "neutral",
      description: "لاعب مستقل خطير — يختار هدفاً مستقلاً كل ليلة لإقصائه، ويفوز وحده إذا بقي آخر لاعب حي أو في مواجهة 1 ضد 1!"
    }
  });

  const MAFIA_TEAM_ROLES = new Set(["mafia", "godfather", "silencer", "framer"]);
  const MAFIA_PRIMARY_KILLER_ROLES = new Set(["mafia", "godfather"]);
  const HUNTER_REVENGE_SECONDS = 15;

  function isMafiaTeamRole(roleId) {
    return MAFIA_TEAM_ROLES.has(roleId);
  }

  function getResolvedRoleMap() {
    const list = getResolvedRoles();
    const map = { ...ROLE_META };
    list.forEach((r) => {
      if (r && r.id) {
        map[r.id] = { ...(ROLE_META[r.id] || {}), ...r, id: r.id };
      }
    });
    return map;
  }

  function getRoleMeta(roleId) {
    const map = getResolvedRoleMap();
    return map[roleId] || map.citizen || ROLE_META.citizen;
  }

  function getActiveRolesForGuide(rules = {}, playerCount = 6) {
    const n = Math.max(4, Number(playerCount) || 6);
    const meta = getResolvedRoleMap();
    const list = [meta.mafia];
    if (rules.godfatherEnabled === true) list.push(meta.godfather);
    if (rules.silencerEnabled === true) list.push(meta.silencer);
    if (rules.framerEnabled === true) list.push(meta.framer);
    if (rules.doctorEnabled !== false) list.push(meta.doctor);
    if (rules.detectiveEnabled !== false) list.push(meta.detective);
    if (rules.jesterEnabled === true && n >= 6) list.push(meta.jester);
    if (rules.bodyguardEnabled === true && n >= 6) list.push(meta.bodyguard);
    if (rules.mayorEnabled === true && n >= 6) list.push(meta.mayor);
    if (rules.hunterEnabled === true) list.push(meta.hunter);
    if (rules.lookoutEnabled === true) list.push(meta.lookout);
    if (rules.mediumEnabled === true) list.push(meta.medium);
    if (rules.serialKillerEnabled === true) list.push(meta.serial_killer);
    list.push(meta.citizen);
    return list;
  }

  function classifyDawnScenario(sc) {
    if (!sc || typeof sc !== "object") return "generic";
    const explicit = String(sc.eventType || sc.event || sc.outcome || sc.subtype || "")
      .trim()
      .toLowerCase();
    if (explicit) {
      if (explicit.includes("bodyguard") || explicit.includes("guard") || explicit.includes("sacrif")) return "bodyguard";
      if (explicit.includes("save") || explicit.includes("doctor") || explicit.includes("quiet") || explicit.includes("peace")) return "saved";
      if (explicit.includes("elim") || explicit.includes("kill") || explicit.includes("death") || explicit.includes("victim")) return "eliminated";
    }
    const blob = `${sc.id || ""} ${sc.title || ""} ${sc.text || ""}`.toLowerCase();
    if (/(bodyguard|الحارس|تضحية|اعترض|ضحّى|ضحى|فدى|درع)/.test(blob)) return "bodyguard";
    if (/(saved|save|الطبيب|أنقذ|انقذ|نجاة|نجت|بأعجوبة|سلام|لم يُقصَ|لم يقص|دون إقصاء|دون خسائر|هدوء)/.test(blob)) return "saved";
    if (/(elim|eliminated|إقصاء|اقصاء|ضحية|مقتل|خارج اللعبة|صادم|جريمة|فقدت|ودّعت|ودعت|سقط|اختفاء|جثة|رحيل|غياب)/.test(blob)) return "eliminated";
    return "generic";
  }

  function pickNarratorScenario(phase, { eventType = null, lastScenarioIds = null } = {}, rng = Math.random) {
    const cleanPhase = String(phase || "night").trim().toLowerCase();
    const all = getResolvedScenarios();
    const phasePool = all.filter((s) => s && String(s.phase || "").trim().toLowerCase() === cleanPhase && (s.title || s.text));
    if (phasePool.length === 0) return null;

    let candidates = phasePool;
    if (cleanPhase === "dawn" && eventType) {
      const targetEv = eventType === "quiet" ? "saved" : eventType;
      const exact = phasePool.filter((s) => classifyDawnScenario(s) === targetEv);
      if (exact.length > 0) {
        candidates = exact;
      } else {
        const generic = phasePool.filter((s) => classifyDawnScenario(s) === "generic");
        if (generic.length > 0) candidates = generic;
      }
    }

    const prevMap = lastScenarioIds && typeof lastScenarioIds === "object" ? lastScenarioIds : {};
    const key = cleanPhase === "dawn" && eventType ? `dawn:${eventType}` : cleanPhase;
    const prevId = prevMap[key] || prevMap[cleanPhase] || "";

    let filtered = candidates;
    if (prevId && candidates.length > 1) {
      const withoutPrev = candidates.filter((s) => s.id !== prevId);
      if (withoutPrev.length > 0) filtered = withoutPrev;
    }

    const picked = filtered[Math.floor(rng() * filtered.length)] || filtered[0];
    if (!picked) return null;
    if (lastScenarioIds && typeof lastScenarioIds === "object") {
      lastScenarioIds[key] = picked.id;
      lastScenarioIds[cleanPhase] = picked.id;
    }
    return {
      id: picked.id,
      phase: cleanPhase,
      title: String(picked.title || "").trim(),
      text: String(picked.text || "").trim()
    };
  }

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

  function shuffleArray(list, rng = Math.random) {
    const arr = Array.isArray(list) ? list.slice() : [];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function getDefaultMafiaCount(playerCount) {
    const n = Math.max(0, Math.floor(Number(playerCount) || 0));
    if (n >= 11) return 3;
    if (n >= 7) return 2;
    return 1;
  }

  function getMaxAllowedMafia(playerCount) {
    const n = Math.max(4, Math.floor(Number(playerCount) || 4));
    return Math.max(1, Math.min(4, Math.floor(n / 3)));
  }

  const PLAYER_COLORS = Object.freeze([
    "#38bdf8",
    "#f59e0b",
    "#a855f7",
    "#10b981",
    "#f43f5e",
    "#06b6d4",
    "#fb923c",
    "#818cf8",
    "#22c55e",
    "#ec4899",
    "#eab308",
    "#14b8a6",
    "#c084fc",
    "#60a5fa",
    "#fb7185",
    "#34d399"
  ]);

  function getPlayerColor(uid, index = 0) {
    if (Number.isInteger(index) && index >= 0) {
      return PLAYER_COLORS[index % PLAYER_COLORS.length];
    }
    const str = String(uid || "");
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return PLAYER_COLORS[hash % PLAYER_COLORS.length];
  }

  /**
   * ملخص الأدوار النشطة في هذه الجلسة بدون إسناد أسماء اللاعبين (آمن 100% لشاشة اللوبي على التلفزيون)
   */
  function buildActiveRolesSummary(config = {}, playerCount = 4) {
    const n = Math.max(4, Math.floor(Number(playerCount) || 4));
    const maxMafia = getMaxAllowedMafia(n);
    const desiredMafia =
      config.mafiaCountMode === "manual" && Number.isFinite(Number(config.mafiaCount))
        ? Math.min(maxMafia, Math.max(1, Math.floor(Number(config.mafiaCount))))
        : getDefaultMafiaCount(n);

    const maxSafeMafia = Math.max(1, Math.min(4, Math.floor((n - 1) / 2)));
    const hasGodfather = config.godfatherEnabled === true;
    const hasSilencer = config.silencerEnabled === true;
    const hasFramer = config.framerEnabled === true;
    const supportMafia = [];
    if (hasSilencer) supportMafia.push("silencer");
    if (hasFramer) supportMafia.push("framer");

    const minNeededForSpecials = 1 + supportMafia.length;
    const totalMafiaSlots = Math.min(
      maxSafeMafia,
      Math.max(desiredMafia, supportMafia.length > 0 ? minNeededForSpecials : desiredMafia)
    );

    const pool = [];
    pool.push(hasGodfather ? "godfather" : "mafia");
    for (let i = 0; i < supportMafia.length && pool.length < totalMafiaSlots; i++) {
      pool.push(supportMafia[i]);
    }
    while (pool.length < totalMafiaSlots) {
      pool.push("mafia");
    }

    if (config.doctorEnabled !== false && pool.length < n) pool.push("doctor");
    if (config.detectiveEnabled !== false && pool.length < n) pool.push("detective");
    if (config.serialKillerEnabled === true && pool.length < n) pool.push("serial_killer");
    if (config.hunterEnabled === true && pool.length < n) pool.push("hunter");
    if (config.lookoutEnabled === true && pool.length < n) pool.push("lookout");
    if (config.mediumEnabled === true && pool.length < n) pool.push("medium");
    if (config.jesterEnabled === true && n >= 6 && pool.length < n) pool.push("jester");
    if (config.bodyguardEnabled === true && n >= 6 && pool.length < n) pool.push("bodyguard");
    if (config.mayorEnabled === true && n >= 6 && pool.length < n) pool.push("mayor");
    while (pool.length < n) pool.push("citizen");

    const resolvedRoles = getResolvedRoleMap();
    const order = [];
    const counts = new Map();
    pool.forEach((roleId) => {
      if (!counts.has(roleId)) {
        counts.set(roleId, 0);
        order.push(roleId);
      }
      counts.set(roleId, counts.get(roleId) + 1);
    });

    const items = order.map((roleId) => {
      const meta = resolvedRoles[roleId] || ROLE_META[roleId] || ROLE_META.citizen;
      return {
        id: meta.id,
        label: meta.label,
        icon: meta.icon,
        team: meta.team,
        count: counts.get(roleId) || 1
      };
    });

    const summaryText = items.map((it) => `${it.icon} ${it.label} ×${it.count}`).join(" • ");
    return { items, summaryText, plannedPlayerCount: n };
  }

  /**
   * قائمة نداءات الراوي الليلية مبنية فقط على القواعد المعلنة للجلسة (لا تكشف أبداً من حي أو ميت)
   */
  function buildNightNarratorCues(config = {}, playerCount = 6) {
    const n = Math.max(4, Number(playerCount) || 6);
    const cues = [
      {
        id: "sleep",
        icon: "🌙",
        title: "المدينة تنام... أغلقوا أعينكم",
        subtitle: "يخيّم الصمت على أرجاء المدينة وتبدأ التحركات السرية في الظلام"
      },
      {
        id: "mafia",
        icon: "🕵️",
        title: "المافيا تستيقظ لاختيار الهدف",
        subtitle: "تتشاور المافيا سراً عبر هواتفها لتحديد ضحية هذه الليلة"
      }
    ];
    if (config.doctorEnabled !== false) {
      cues.push({
        id: "doctor",
        icon: "🩺",
        title: "الطبيب يستيقظ",
        subtitle: "يختار الطبيب لاعباً واحداً لحمايته سراً من محاولة الإقصاء"
      });
    }
    if (config.detectiveEnabled !== false) {
      cues.push({
        id: "detective",
        icon: "🔍",
        title: "المحقق يستيقظ",
        subtitle: "يختار المحقق مشتبهاً به لفحص هويته سراً قبل بزوغ الفجر"
      });
    }
    if (config.bodyguardEnabled === true && n >= 6) {
      cues.push({
        id: "bodyguard",
        icon: "🛡️",
        title: "الحارس يستيقظ",
        subtitle: "يختار الحارس لاعباً لحراسته والتصدي لأي هجوم يطاله"
      });
    }
    if (config.lookoutEnabled === true) {
      cues.push({
        id: "lookout",
        icon: "👁️",
        title: "المراقب يستيقظ",
        subtitle: "يرصد المراقب حركة الزوّار حول أحد سكان المدينة في الظلام"
      });
    }
    if (config.serialKillerEnabled === true) {
      cues.push({
        id: "serial_killer",
        icon: "🔪",
        title: "القاتل المتسلسل يتحرّك في الظلام",
        subtitle: "يختار هدفاً مستقلاً هذه الليلة بعيداً عن المافيا"
      });
    }
    cues.push({
      id: "waiting",
      icon: "⏳",
      title: "الجميع يُرسل قراره بهدوء...",
      subtitle: "يتفاعل الجميع عبر هواتفهم في وقت واحد للحفاظ على سرية الأدوار"
    });
    return cues;
  }

  /**
   * دوال منطقية نقية وقابلة للاختبار البرمجي (Pure Engine Functions)
   */
  function assignRoles(players, config = {}, rng = Math.random) {
    const roster = Array.isArray(players) ? players.filter((p) => p && p.uid) : [];
    const n = roster.length;
    if (n < 4) throw new Error("تحتاج لعبة المافيا إلى 4 لاعبين على الأقل.");

    const maxMafia = getMaxAllowedMafia(n);
    const desiredMafia =
      config.mafiaCountMode === "manual" && Number.isFinite(Number(config.mafiaCount))
        ? Math.min(maxMafia, Math.max(1, Math.floor(Number(config.mafiaCount))))
        : getDefaultMafiaCount(n);

    // بناء فريق المافيا مع ضمان بقاء عدد المافيا دائماً أقل من نصف اللاعبين ووجود قاتل واحد على الأقل
    const maxSafeMafia = Math.max(1, Math.min(4, Math.floor((n - 1) / 2)));
    const hasGodfather = config.godfatherEnabled === true;
    const hasSilencer = config.silencerEnabled === true;
    const hasFramer = config.framerEnabled === true;
    const supportMafia = [];
    if (hasSilencer) supportMafia.push("silencer");
    if (hasFramer) supportMafia.push("framer");

    const minNeededForSpecials = 1 + supportMafia.length;
    const totalMafiaSlots = Math.min(maxSafeMafia, Math.max(desiredMafia, supportMafia.length > 0 ? minNeededForSpecials : desiredMafia));

    const pool = [];
    // المقعد الأول في فريق المافيا: العرّاب إن كان مفعّلاً، وإلا مافيا عادي
    pool.push(hasGodfather ? "godfather" : "mafia");
    // المقاعد الإضافية لفريق المافيا: الكاتم ثم المزوّر ثم مافيا عاديين
    for (let i = 0; i < supportMafia.length && pool.length < totalMafiaSlots; i++) {
      pool.push(supportMafia[i]);
    }
    while (pool.length < totalMafiaSlots) {
      pool.push("mafia");
    }

    // الأدوار الخاصة للمواطنين والمستقلين (مع الحفاظ التام على الأدوار الـ 7 الأساسية)
    if (config.doctorEnabled !== false && pool.length < n) pool.push("doctor");
    if (config.detectiveEnabled !== false && pool.length < n) pool.push("detective");
    if (config.serialKillerEnabled === true && pool.length < n) pool.push("serial_killer");
    if (config.hunterEnabled === true && pool.length < n) pool.push("hunter");
    if (config.lookoutEnabled === true && pool.length < n) pool.push("lookout");
    if (config.mediumEnabled === true && pool.length < n) pool.push("medium");
    if (config.jesterEnabled === true && n >= 6 && pool.length < n) pool.push("jester");
    if (config.bodyguardEnabled === true && n >= 6 && pool.length < n) pool.push("bodyguard");
    if (config.mayorEnabled === true && n >= 6 && pool.length < n) pool.push("mayor");
    while (pool.length < n) pool.push("citizen");

    const shuffledRoles = shuffleArray(pool, rng);
    const roleMap = {};
    const mafiaMembers = [];
    const resolvedRoles = getResolvedRoleMap();

    roster.forEach((p, idx) => {
      const roleId = shuffledRoles[idx] || "citizen";
      roleMap[p.uid] = roleId;
      if (isMafiaTeamRole(roleId)) {
        const rm = resolvedRoles[roleId] || ROLE_META.mafia;
        mafiaMembers.push({ uid: p.uid, name: p.name, role: roleId, roleLabel: rm.label, roleIcon: rm.icon });
      }
    });

    const gameId = `mafia_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const privateRolesByUid = {};
    roster.forEach((p) => {
      const roleId = roleMap[p.uid];
      const meta = resolvedRoles[roleId] || ROLE_META[roleId] || ROLE_META.citizen;
      privateRolesByUid[p.uid] = {
        gameId,
        role: meta.id,
        roleLabel: meta.label,
        roleIcon: meta.icon,
        roleDescription: meta.description,
        team: meta.team,
        teammates: isMafiaTeamRole(roleId)
          ? mafiaMembers.filter((m) => m.uid !== p.uid).map((m) => ({
              uid: m.uid,
              name: m.name,
              role: m.role,
              roleLabel: m.roleLabel,
              roleIcon: m.roleIcon
            }))
          : []
      };
    });

    return { gameId, roleMap, privateRolesByUid };
  }

  /**
   * فحص شروط الفوز بالترتيب الصارم:
   * 1) إقصاء المهرج بالتصويت النهاري -> فوز المهرج فوراً
   * 2) القاتل المتسلسل حي وبقي وحده أو في مواجهة 1 ضد 1 (<= 2 أحياء) -> فوز القاتل المتسلسل وحده فوراً
   * 3) عدد المافيا الأحياء === 0 والقاتل المتسلسل مُقصى -> فوز المواطنين فوراً
   * 4) القاتل المتسلسل مُقصى وعدد المافيا الأحياء >= عدد بقية الأحياء غير المافيا -> فوز المافيا فوراً
   */
  function evaluateWinCondition(players, roleMap, { dayEliminatedUid = null } = {}) {
    if (dayEliminatedUid && roleMap[dayEliminatedUid] === "jester") {
      const jesterPlayer = players.find((p) => p.uid === dayEliminatedUid);
      return {
        winnerFaction: "jester",
        title: "🃏 فوز المهرج!",
        subtitle: `نجح ${jesterPlayer ? jesterPlayer.name : "المهرج"} في خداع المدينة وإقناعها بإقصائه بالتصويت!`,
        winnerUids: [dayEliminatedUid]
      };
    }

    const alive = players.filter((p) => p.alive);
    const aliveMafia = alive.filter((p) => isMafiaTeamRole(roleMap[p.uid]));
    const aliveSK = alive.filter((p) => roleMap[p.uid] === "serial_killer");
    const aliveNonMafia = alive.filter((p) => !isMafiaTeamRole(roleMap[p.uid]));

    if (aliveSK.length > 0 && alive.length <= 2) {
      const skPlayer = aliveSK[0];
      return {
        winnerFaction: "serial_killer",
        title: "🔪 فوز القاتل المتسلسل!",
        subtitle: `نجح ${skPlayer ? skPlayer.name : "القاتل المتسلسل"} في التخلّص من الجميع والبقاء حتى النهاية وحده!`,
        winnerUids: aliveSK.map((p) => p.uid)
      };
    }

    if (aliveMafia.length === 0 && aliveSK.length === 0) {
      return {
        winnerFaction: "citizens",
        title: "🏘️ فوز المواطنين!",
        subtitle: "نجحت المدينة في كشف وإقصاء جميع الأعداء واستعادة الأمان!",
        winnerUids: players
          .filter((p) => !isMafiaTeamRole(roleMap[p.uid]) && roleMap[p.uid] !== "jester" && roleMap[p.uid] !== "serial_killer")
          .map((p) => p.uid)
      };
    }

    if (aliveSK.length === 0 && aliveMafia.length >= aliveNonMafia.length) {
      return {
        winnerFaction: "mafia",
        title: "🕵️ فوز المافيا!",
        subtitle: "سيطرت المافيا على المدينة بعد تساوي أو تفوّق عددها على البقية!",
        winnerUids: players.filter((p) => isMafiaTeamRole(roleMap[p.uid])).map((p) => p.uid)
      };
    }

    return null;
  }

  /**
   * معالجة أحداث الليل بدقة لجميع الأدوار الـ 14:
   * - المافيا والعرّاب (أو الكاتم/المزوّر عند غياب القاتل الأساسي) -> هدف المافيا
   * - القاتل المتسلسل -> هدف مستقل
   * - الكاتم -> تكميم لاعب طوال النهار التالي
   * - المزوّر -> توريط لاعب ليظهر للمحقق كمافيا نفس الليلة
   * - الطبيب -> حماية كاملة ضد المافيا والقاتل المتسلسل
   * - الحارس -> اعتراض هجوم المافيا أو القاتل المتسلسل والتضحية بنفسه
   * - المحقق -> فحص لاعب (العرّاب يظهر بريئاً، والمزوّر عليه يظهر مافيا)
   * - المراقب -> تسجيل أسماء جميع الزوار الحقيقيين للاعب المراقَب دون أدوارهم
   */
  function resolveNightActions({
    players,
    roleMap,
    nightActions,
    roundNumber,
    lastProtectedUid = null,
    lastGuardedUid = null,
    noConsecutiveProtect = true,
    rng = Math.random
  }) {
    const aliveSet = new Set(players.filter((p) => p.alive).map((p) => p.uid));
    const byUid = new Map(players.map((p) => [p.uid, p]));
    const visitorsByTarget = new Map();
    const recordVisit = (visitorUid, targetUid) => {
      if (!visitorUid || !targetUid || visitorUid === targetUid) return;
      if (!visitorsByTarget.has(targetUid)) visitorsByTarget.set(targetUid, new Set());
      visitorsByTarget.get(targetUid).add(visitorUid);
    };

    const hasAlivePrimaryMafiaKiller = players.some(
      (p) => p.alive && MAFIA_PRIMARY_KILLER_ROLES.has(roleMap[p.uid])
    );

    // 1) جمع تصويتات المافيا والعرّاب الأحياء (والكاتم/المزوّر فقط إذا أُقصي القاتل الأساسي)
    const mafiaVoteCounts = new Map();
    players.forEach((p) => {
      if (!p.alive) return;
      const r = roleMap[p.uid];
      const canKillForMafia = MAFIA_PRIMARY_KILLER_ROLES.has(r) || (!hasAlivePrimaryMafiaKiller && isMafiaTeamRole(r));
      if (!canKillForMafia) return;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "kill" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || isMafiaTeamRole(roleMap[act.targetUid])) return;
      mafiaVoteCounts.set(act.targetUid, (mafiaVoteCounts.get(act.targetUid) || 0) + 1);
      recordVisit(p.uid, act.targetUid);
    });

    let mafiaTargetUid = null;
    if (mafiaVoteCounts.size > 0) {
      let maxVotes = 0;
      mafiaVoteCounts.forEach((cnt) => {
        if (cnt > maxVotes) maxVotes = cnt;
      });
      const topTargets = [];
      mafiaVoteCounts.forEach((cnt, uid) => {
        if (cnt === maxVotes) topTargets.push(uid);
      });
      mafiaTargetUid = topTargets[Math.floor(rng() * topTargets.length)] || topTargets[0];
    }

    // 2) قرار الكاتم الحي (تكميم لاعب للنهار التالي)
    let silencerUid = null;
    let silencedUid = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "silencer") return;
      silencerUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "silence" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || act.targetUid === p.uid || isMafiaTeamRole(roleMap[act.targetUid])) return;
      silencedUid = act.targetUid;
      recordVisit(p.uid, act.targetUid);
    });

    // 3) قرار المزوّر الحي (توريط لاعب أمام المحقق في نفس الليلة)
    let framerUid = null;
    let framedUid = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "framer") return;
      framerUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "frame" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || act.targetUid === p.uid || isMafiaTeamRole(roleMap[act.targetUid])) return;
      framedUid = act.targetUid;
      recordVisit(p.uid, act.targetUid);
    });

    // 4) قرار القاتل المتسلسل الحي (هدف مستقل كل ليلة)
    let serialKillerUid = null;
    let serialKillerTargetUid = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "serial_killer") return;
      serialKillerUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "sk_kill" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || act.targetUid === p.uid) return;
      serialKillerTargetUid = act.targetUid;
      recordVisit(p.uid, act.targetUid);
    });

    // 5) قرار الطبيب الحي
    let doctorUid = null;
    let doctorTargetUid = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "doctor") return;
      doctorUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "protect" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid)) return;
      if (noConsecutiveProtect && lastProtectedUid && act.targetUid === lastProtectedUid) return;
      doctorTargetUid = act.targetUid;
      recordVisit(p.uid, act.targetUid);
    });

    // 6) قرار الحارس الحي (لا يحرس نفسه، ويحترم منع التكرار المتتالي)
    let bodyguardUid = null;
    let bodyguardTargetUid = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "bodyguard") return;
      bodyguardUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "guard" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || act.targetUid === p.uid) return;
      if (noConsecutiveProtect && lastGuardedUid && act.targetUid === lastGuardedUid) return;
      bodyguardTargetUid = act.targetUid;
      recordVisit(p.uid, act.targetUid);
    });

    // 7) قرار المحقق الحي (العرّاب يظهر بريئاً، والمزوّر عليه يظهر مافيا)
    let detectiveUid = null;
    let investigationResult = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "detective") return;
      detectiveUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "investigate" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || act.targetUid === p.uid) return;
      recordVisit(p.uid, act.targetUid);
      const targetPlayer = byUid.get(act.targetUid);
      const targetRole = roleMap[act.targetUid];
      const isFramed = Boolean(framedUid && act.targetUid === framedUid);
      const isAppearingMafia = isFramed || (isMafiaTeamRole(targetRole) && targetRole !== "godfather");
      investigationResult = {
        roundNumber: Number(roundNumber),
        targetUid: act.targetUid,
        targetName: targetPlayer ? targetPlayer.name : "لاعب",
        isMafia: isAppearingMafia,
        wasFramed: isFramed
      };
    });

    // 8) قرار المراقب الحي (رصد جميع من زاروا الهدف ليلاً بدون كشف أدوارهم)
    let lookoutUid = null;
    let lookoutTargetUid = null;
    let lookoutResult = null;
    players.forEach((p) => {
      if (!p.alive || roleMap[p.uid] !== "lookout") return;
      lookoutUid = p.uid;
      const act = nightActions && nightActions[p.uid];
      if (!act || Number(act.roundNumber) !== Number(roundNumber)) return;
      if (act.actionType !== "watch" || !act.targetUid) return;
      if (!aliveSet.has(act.targetUid) || act.targetUid === p.uid) return;
      lookoutTargetUid = act.targetUid;
      const targetPlayer = byUid.get(act.targetUid);
      const rawVisitors = visitorsByTarget.get(act.targetUid);
      const visitorNames = rawVisitors
        ? shuffleArray(
            Array.from(rawVisitors)
              .filter((vUid) => vUid !== p.uid)
              .map((vUid) => {
                const vp = byUid.get(vUid);
                return vp ? vp.name : null;
              })
              .filter(Boolean),
            rng
          )
        : [];
      lookoutResult = {
        roundNumber: Number(roundNumber),
        targetUid: act.targetUid,
        targetName: targetPlayer ? targetPlayer.name : "لاعب",
        visitors: visitorNames
      };
    });

    // 9) المقارنة الحاسمة للهجمات بترتيب الأولوية الصارم (الطبيب أولاً ثم الحارس ثم الإقصاء)
    const attacks = [];
    if (mafiaTargetUid) attacks.push({ targetUid: mafiaTargetUid, cause: "mafia" });
    if (serialKillerTargetUid) attacks.push({ targetUid: serialKillerTargetUid, cause: "serial_killer" });

    let doctorSavedAny = false;
    let bodyguardSacrificed = false;
    const eliminatedMap = new Map(); // uid -> cause

    attacks.forEach(({ targetUid, cause }) => {
      if (doctorTargetUid && targetUid === doctorTargetUid) {
        doctorSavedAny = true;
        return;
      }
      if (bodyguardUid && bodyguardTargetUid && targetUid === bodyguardTargetUid) {
        bodyguardSacrificed = true;
        if (!eliminatedMap.has(bodyguardUid)) {
          eliminatedMap.set(bodyguardUid, "bodyguard_sacrifice");
        }
        return;
      }
      if (!eliminatedMap.has(targetUid)) {
        eliminatedMap.set(targetUid, cause);
      }
    });

    const eliminatedList = Array.from(eliminatedMap.entries()).map(([uid, cause]) => ({ uid, cause }));
    const eliminatedUid = eliminatedList.length > 0 ? eliminatedList[0].uid : null;
    const doctorSavedFull = Boolean(doctorSavedAny && eliminatedList.length === 0);

    let savedBy = null;
    let dawnMessage = null;
    if (doctorSavedFull) {
      savedBy = "doctor";
    } else if (bodyguardSacrificed) {
      savedBy = "bodyguard";
      const bgPlayer = byUid.get(bodyguardUid);
      const bgName = bgPlayer ? bgPlayer.name : "الحارس";
      dawnMessage = `🛡️ اعترض الحارس الهجوم وأنقذ أحد المواطنين، فتم إقصاء ${bgName} بدلاً عنه!`;
    }

    // إذا تم إقصاء اللاعب المكمّم في نفس الليلة نلغي التكميم تلقائياً
    const effectiveSilencedUid = silencedUid && !eliminatedMap.has(silencedUid) ? silencedUid : null;

    return {
      mafiaTargetUid,
      serialKillerUid,
      serialKillerTargetUid,
      silencerUid,
      silencedUid: effectiveSilencedUid,
      framerUid,
      framedUid,
      doctorUid,
      doctorTargetUid,
      bodyguardUid,
      bodyguardTargetUid,
      detectiveUid,
      investigationResult,
      lookoutUid,
      lookoutTargetUid,
      lookoutResult,
      saved: doctorSavedFull,
      doctorSavedAny,
      bodyguardSacrificed,
      savedBy,
      eliminatedUid,
      eliminatedList,
      dawnMessage,
      nextLastProtectedUid: doctorTargetUid || null,
      nextLastGuardedUid: bodyguardTargetUid || null
    };
  }

  /**
   * معالجة تصويت النهار السري (تعددية واضحة بدون تعادل وتفوّق على التخطي + وزن صوت العمدة المُعلن ×2)
   */
  function resolveDayVotes({ players, dayVotes, roundNumber, revealedMayorUid = null }) {
    const aliveList = players.filter((p) => p.alive);
    const aliveSet = new Set(aliveList.map((p) => p.uid));
    const byUid = new Map(players.map((p) => [p.uid, p]));

    const counts = new Map();
    let skipVotes = 0;
    const voteBreakdown = [];

    aliveList.forEach((voter) => {
      const v = dayVotes && dayVotes[voter.uid];
      const hasValidRound = Boolean(v && Number(v.roundNumber) === Number(roundNumber) && typeof v.targetUid === "string");
      const isMayor = Boolean(revealedMayorUid && voter.uid === revealedMayorUid);
      const weight = isMayor ? 2 : 1;

      if (!hasValidRound) {
        voteBreakdown.push({
          voterUid: voter.uid,
          voterName: voter.name,
          targetUid: "ABSTAIN",
          targetName: "لم يصوّت",
          weight: 0,
          isMayor
        });
        return;
      }

      if (v.targetUid === "SKIP") {
        skipVotes += weight;
        voteBreakdown.push({
          voterUid: voter.uid,
          voterName: voter.name,
          targetUid: "SKIP",
          targetName: "تخطي التصويت",
          weight,
          isMayor
        });
        return;
      }

      if (v.targetUid !== voter.uid && aliveSet.has(v.targetUid)) {
        counts.set(v.targetUid, (counts.get(v.targetUid) || 0) + weight);
        const target = byUid.get(v.targetUid);
        voteBreakdown.push({
          voterUid: voter.uid,
          voterName: voter.name,
          targetUid: v.targetUid,
          targetName: target ? target.name : "لاعب",
          weight,
          isMayor
        });
      } else {
        voteBreakdown.push({
          voterUid: voter.uid,
          voterName: voter.name,
          targetUid: "ABSTAIN",
          targetName: "تصويت غير صالح",
          weight: 0,
          isMayor
        });
      }
    });

    let topCount = 0;
    let topUids = [];
    counts.forEach((cnt, uid) => {
      if (cnt > topCount) {
        topCount = cnt;
        topUids = [uid];
      } else if (cnt === topCount) {
        topUids.push(uid);
      }
    });

    // يُقصى اللاعب فقط إذا حصل على أعلى أصوات بدون تعادل وتفوّق على أصوات التخطي
    let eliminatedUid = null;
    let outcome = "skip";
    if (topCount > 0 && topUids.length === 1 && topCount > skipVotes) {
      eliminatedUid = topUids[0];
      outcome = "eliminated";
    } else if (topCount > 0 && (topUids.length > 1 || topCount === skipVotes)) {
      outcome = "tie";
    } else {
      outcome = "skip";
    }

    const tally = [];
    counts.forEach((cnt, uid) => {
      const p = byUid.get(uid);
      tally.push({ uid, name: p ? p.name : "لاعب", votes: cnt });
    });
    tally.sort((a, b) => b.votes - a.votes);

    return {
      voteBreakdown,
      tally,
      skipVotes,
      eliminatedUid,
      outcome
    };
  }

  class MafiaController {
    constructor() {
      this.modal = null;
      this.body = null;
      this._initialized = false;
      this.isOpenFlag = false;
      this._isOpen = false;
      this.cleanTvMode = false;
      this._lastRenderedPhase = null;
      this._resolvingNight = false;
      this._roleRevealAutoTimer = null;
      this._resumeRoomNotice = null;
      this._pendingReattachRoomCode = "";

      // إعدادات الجلسة
      this.config = {
        mafiaCountMode: "auto", // "auto" | "manual"
        mafiaCount: 1,
        doctorEnabled: true,
        detectiveEnabled: true,
        jesterEnabled: false,
        bodyguardEnabled: false,
        mayorEnabled: false,
        godfatherEnabled: false,
        silencerEnabled: false,
        framerEnabled: false,
        hunterEnabled: false,
        lookoutEnabled: false,
        mediumEnabled: false,
        serialKillerEnabled: false,
        revealRoleOnDeath: true,
        noConsecutiveProtect: true,
        nightSeconds: 45,
        discussionSeconds: 120,
        voteSeconds: 45,
        vipEnabled: true,
        showQrOnTv: true
      };
      this.rulesGuideOpen = false;

      // حالة الغرفة اللاسلكية
      this.room = {
        active: false,
        code: "",
        playerUrl: "",
        connected: false,
        joinLocked: false,
        vipUid: null,
        playersMap: {}
      };

      // حالة اللعبة (البيانات السرية محفوظة في ذاكرة JS فقط ولا تخرج للـ DOM أو publicState!)
      this.phase = "setup"; // setup | role_reveal | night | hunter_revenge | dawn_report | day_discussion | day_voting | vote_result | game_over
      this.gameId = "";
      this.roundNumber = 0;
      this.players = []; // [{ uid, name, alive, eliminatedAtRound, eliminatedBy, revealedRole }]
      this._secretRoles = {}; // uid -> roleId (سري!)
      this._privateIntel = {}; // uid -> { investigations, lookoutReports, mediumReveal, mediumUsed, mafiaPicks, ... } (سري!)
      this._nightActions = {}; // uid -> actionObj (سري!)
      this._dayVotes = {}; // uid -> voteObj (سري!)
      this._readyUids = new Set();
      this._lastProtectedUid = null;
      this._lastGuardedUid = null;
      this._revealedMayorUid = null;
      this._silencedUid = null;
      this._mediumUsedUids = new Set();
      this._hunterTriggeredUids = new Set();
      this.hunterRevenge = null;
      this.currentScenario = null;
      this._lastScenarioIds = {};
      this.mayorAnnouncement = null;
      this._sessionTimeline = []; // أحداث مفصّلة تُكشف في game_over فقط!
      this._statsCounters = { doctorSaves: 0, detectiveHits: 0, detectiveChecks: 0, nightsPlayed: 0 };
      this._recordedSessionId = "";

      this.dawnSummary = null;
      this.voteResult = null;
      this.gameOverData = null;

      this.timer = {
        status: "idle", // idle | running | paused | finished | unlimited
        totalSeconds: 0,
        remainingSeconds: 0,
        endAtMs: null
      };
      this._timerInterval = null;
      this._lastTickSecond = null;
      this._qrCacheUrl = "";
      this._qrCacheSvg = "";
    }

    init() {
      if (this._initialized) return;
      this.modal = document.getElementById("mafia-modal");
      this.body = document.getElementById("mafia-body");
      if (!this.modal || !this.body) return;
      this._initialized = true;

      const btnClose = document.getElementById("btn-close-mafia");
      const btnOpenTv = document.getElementById("btn-mafia-open-tv");
      const btnCleanTv = document.getElementById("btn-mafia-clean-tv");
      const btnExitClean = document.getElementById("btn-mafia-exit-clean-tv");

      if (btnClose) btnClose.addEventListener("click", () => this.close());
      if (btnOpenTv) {
        btnOpenTv.addEventListener("click", () => {
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openTVDisplayWindow === "function") {
            window.SeenJeemHostBridge.openTVDisplayWindow();
          }
        });
      }
      if (btnCleanTv) btnCleanTv.addEventListener("click", () => this.setCleanTvMode(!this.cleanTvMode));
      if (btnExitClean) btnExitClean.addEventListener("click", () => this.setCleanTvMode(false));

      this.modal.addEventListener("click", (e) => {
        if (e.target === this.modal && !this.cleanTvMode) {
          this.close();
        }
      });

      this.body.addEventListener("click", (e) => this._handleBodyClick(e));

      if (!this._tvPairHookBound && window.TaaleelahTvSync && typeof window.TaaleelahTvSync.onPairingChange === "function") {
        this._tvPairHookBound = true;
        window.TaaleelahTvSync.onPairingChange((st) => {
          if (st && st.paired && this.isOpenFlag) {
            this.publishTvSessionState({ force: true });
          }
        });
      }

      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this._persistSession();
      });
      window.addEventListener("pagehide", () => {
        this._persistSession();
      });
    }

    _persistSession() {
      const store = window.TaaleelahSessionPersistence;
      if (!store || typeof store.save !== "function") return;
      if (!this.isOpenFlag) return;
      if (this.phase === "setup" || this.phase === "game_over") {
        if (this.phase === "game_over") store.clear("mafia");
        return;
      }
      try {
        const snapshot = {
          config: this.config ? JSON.parse(JSON.stringify(this.config)) : {},
          phase: this.phase,
          gameId: this.gameId || "",
          roomCode: (this.room && this.room.code) || "",
          roomMeta: {
            joinLocked: Boolean(this.room && this.room.joinLocked),
            vipUid: (this.room && this.room.vipUid) || null
          },
          roundNumber: Math.max(0, Math.floor(Number(this.roundNumber) || 0)),
          players: Array.isArray(this.players) ? JSON.parse(JSON.stringify(this.players)) : [],
          secretRoles: this._secretRoles ? JSON.parse(JSON.stringify(this._secretRoles)) : {},
          privateIntel: this._privateIntel ? JSON.parse(JSON.stringify(this._privateIntel)) : {},
          nightActions: this._nightActions ? JSON.parse(JSON.stringify(this._nightActions)) : {},
          dayVotes: this._dayVotes ? JSON.parse(JSON.stringify(this._dayVotes)) : {},
          readyUids: Array.from(this._readyUids || []),
          lastProtectedUid: this._lastProtectedUid || null,
          lastGuardedUid: this._lastGuardedUid || null,
          revealedMayorUid: this._revealedMayorUid || null,
          silencedUid: this._silencedUid || null,
          mediumUsedUids: Array.from(this._mediumUsedUids || []),
          hunterTriggeredUids: Array.from(this._hunterTriggeredUids || []),
          hunterRevenge: this.hunterRevenge ? JSON.parse(JSON.stringify(this.hunterRevenge)) : null,
          currentScenario: this.currentScenario ? JSON.parse(JSON.stringify(this.currentScenario)) : null,
          lastScenarioIds: this._lastScenarioIds ? JSON.parse(JSON.stringify(this._lastScenarioIds)) : {},
          mayorAnnouncement: this.mayorAnnouncement ? JSON.parse(JSON.stringify(this.mayorAnnouncement)) : null,
          sessionTimeline: Array.isArray(this._sessionTimeline) ? JSON.parse(JSON.stringify(this._sessionTimeline.slice(-60))) : [],
          statsCounters: this._statsCounters ? { ...this._statsCounters } : { doctorSaves: 0, detectiveHits: 0, detectiveChecks: 0, nightsPlayed: 0 },
          recordedSessionId: this._recordedSessionId || "",
          dawnSummary: this.dawnSummary ? JSON.parse(JSON.stringify(this.dawnSummary)) : null,
          voteResult: this.voteResult ? JSON.parse(JSON.stringify(this.voteResult)) : null,
          timer: {
            status: this.timer && this.timer.status === "running" ? "paused" : (this.timer && this.timer.status) || "idle",
            totalSeconds: Number(this.timer && this.timer.totalSeconds) || 0,
            remainingSeconds: Math.max(0, Math.floor(Number(this.timer && this.timer.remainingSeconds) || 0)),
            endAtMs: null
          }
        };
        store.save("mafia", snapshot);
      } catch (_err) {}
    }

    _clearPersistedSession() {
      const store = window.TaaleelahSessionPersistence;
      if (store && typeof store.clear === "function") {
        store.clear("mafia");
      }
    }

    _applyPersistedSession(saved) {
      if (!saved || typeof saved !== "object" || !saved.phase || saved.phase === "setup" || saved.phase === "game_over") {
        return false;
      }
      this._stopTimer();
      this._clearRoleRevealAutoTimer();
      this._resolvingNight = false;
      if (saved.config && typeof saved.config === "object") {
        this.config = { ...this.config, ...saved.config };
      }
      this.phase = saved.phase;
      this.gameId = String(saved.gameId || this.gameId || "");
      this.roundNumber = Math.max(0, Math.floor(Number(saved.roundNumber) || 0));
      this.players = Array.isArray(saved.players) ? saved.players : [];
      this._secretRoles = saved.secretRoles && typeof saved.secretRoles === "object" ? saved.secretRoles : {};
      this._privateIntel = saved.privateIntel && typeof saved.privateIntel === "object" ? saved.privateIntel : {};
      this._nightActions = saved.nightActions && typeof saved.nightActions === "object" ? saved.nightActions : {};
      this._dayVotes = saved.dayVotes && typeof saved.dayVotes === "object" ? saved.dayVotes : {};
      this._readyUids = new Set(Array.isArray(saved.readyUids) ? saved.readyUids : []);
      this._lastProtectedUid = saved.lastProtectedUid || null;
      this._lastGuardedUid = saved.lastGuardedUid || null;
      this._revealedMayorUid = saved.revealedMayorUid || null;
      this._silencedUid = saved.silencedUid || null;
      this._mediumUsedUids = new Set(Array.isArray(saved.mediumUsedUids) ? saved.mediumUsedUids : []);
      this._hunterTriggeredUids = new Set(Array.isArray(saved.hunterTriggeredUids) ? saved.hunterTriggeredUids : []);
      this.hunterRevenge = saved.hunterRevenge || null;
      this.currentScenario = saved.currentScenario || null;
      this._lastScenarioIds = saved.lastScenarioIds && typeof saved.lastScenarioIds === "object" ? saved.lastScenarioIds : {};
      this.mayorAnnouncement = saved.mayorAnnouncement || null;
      this._sessionTimeline = Array.isArray(saved.sessionTimeline) ? saved.sessionTimeline : [];
      this._statsCounters = saved.statsCounters && typeof saved.statsCounters === "object"
        ? { ...this._statsCounters, ...saved.statsCounters }
        : this._statsCounters;
      this._recordedSessionId = String(saved.recordedSessionId || "");
      this.dawnSummary = saved.dawnSummary || null;
      this.voteResult = saved.voteResult || null;
      this.gameOverData = null;

      const savedRoomCode = String(saved.roomCode || (saved.room && saved.room.code) || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 6);
      this._pendingReattachRoomCode = savedRoomCode;
      if (savedRoomCode) {
        const playerUrl =
          window.SeenJeemMafiaSyncUtils && typeof window.SeenJeemMafiaSyncUtils.buildMafiaPlayerUrl === "function"
            ? window.SeenJeemMafiaSyncUtils.buildMafiaPlayerUrl(savedRoomCode)
            : "";
        this.room = {
          ...this.room,
          active: false,
          code: savedRoomCode,
          playerUrl,
          connected: false,
          joinLocked: Boolean(saved.roomMeta && saved.roomMeta.joinLocked),
          vipUid: (saved.roomMeta && saved.roomMeta.vipUid) || null
        };
        this._resumeRoomNotice = {
          type: "info",
          text: `🔄 جاري إعادة ربط غرفة المافيا اللاسلكية (${savedRoomCode}) بهواتف اللاعبين...`
        };
      } else {
        this._resumeRoomNotice = {
          type: "warning",
          text: "⚠️ تم استئناف الجلسة محلياً بدون غرفة لاسلكية محفوظة — يمكنك التحكم بالمراحل من أزرار المضيف أدناه."
        };
      }

      if (saved.timer && typeof saved.timer === "object") {
        const savedStatus = saved.timer.status === "running" ? "paused" : saved.timer.status || "idle";
        const savedRem = Math.max(0, Math.floor(Number(saved.timer.remainingSeconds) || 0));
        const savedTotal = Math.max(savedRem, Math.floor(Number(saved.timer.totalSeconds) || 0));
        this.timer = {
          status: savedStatus === "paused" && savedRem <= 0 ? "finished" : savedStatus,
          totalSeconds: savedTotal,
          remainingSeconds: savedRem,
          endAtMs: null
        };
      }
      return true;
    }

    async _reattachSavedWirelessRoom(roomCode) {
      const cleanCode = String(roomCode || "").trim().toUpperCase();
      if (!cleanCode || !this.isOpenFlag) return;
      const sync = window.SeenJeemMafiaSync;
      if (!sync || typeof sync.reattachRoom !== "function") {
        this._resumeRoomNotice = {
          type: "warning",
          text: `⚠️ الغرفة السابقة (${cleanCode}) غير متصلة حالياً — يمكنك إكمال إدارة الجلسة يدوياً من أزرار المضيف.`
        };
        if (this.isOpenFlag) this._render();
        return;
      }

      const res = await sync.reattachRoom({
        roomCode: cleanCode,
        initialPublicState: this.buildSanitizedPublicState(),
        onPlayers: (map) => this._onPlayersChanged(map),
        onNightActions: (actions) => this._onNightActionsChanged(actions),
        onDayVotes: (votes) => this._onDayVotesChanged(votes),
        onMayorReveals: (reveals) => this._onMayorRevealsChanged(reveals),
        onVipCommand: (cmd) => this._onVipCommand(cmd),
        onConnectionState: (isConn) => {
          this.room.connected = isConn;
          if (this.isOpenFlag) this._render();
        }
      });

      if (!this.isOpenFlag) return;

      if (res && res.ok) {
        this.room.active = true;
        this.room.code = res.roomCode || cleanCode;
        this.room.playerUrl = res.playerUrl || this.room.playerUrl;
        this.room.connected = Boolean(res.connected !== false);
        this._pendingReattachRoomCode = "";
        this._resumeRoomNotice = {
          type: "success",
          text: `🟢 تمت إعادة ربط غرفة المافيا (${this.room.code}) بنجاح — هواتف اللاعبين متزامنة.`
        };
        this._toast(`🟢 تمت إعادة ربط غرفة المافيا (${this.room.code})`, "success");
        this._render();
        this._syncDisplayAndFirebase();
      } else {
        this.room.active = false;
        this.room.connected = false;
        this._pendingReattachRoomCode = "";
        this._resumeRoomNotice = {
          type: "warning",
          text: `⚠️ تعذّر إعادة ربط الغرفة السابقة (${cleanCode}) — قد تكون انتهت أو لا يوجد اتصال. يمكنك المتابعة من أزرار المضيف أو بدء جولة جديدة.`
        };
        this._toast(`⚠️ تعذّر إعادة ربط الغرفة (${cleanCode})`, "warning");
        this._render();
      }
    }

    isOpen() {
      return Boolean(this.isOpenFlag);
    }

    open(options = null) {
      if (!this.modal) this.init();
      if (!this.modal) return;
      this.isOpenFlag = true;
      this._isOpen = true;
      this._lastRenderedPhase = null;
      this.modal.classList.add("open");
      this.modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      let resumed = false;
      if (options && options.resumeState) {
        resumed = this._applyPersistedSession(options.resumeState);
      }
      this._render();
      this._syncDisplayAndFirebase();
      if (resumed) {
        this._toast("▶️ تمت متابعة لعبة «المافيا» من حيث توقفت!", "success");
        if (this._pendingReattachRoomCode) {
          this._reattachSavedWirelessRoom(this._pendingReattachRoomCode);
        }
      }
    }

    close() {
      this._clearPersistedSession();
      if (!this.modal) return;
      this._stopTimer();
      this._clearRoleRevealAutoTimer();
      this._resolvingNight = false;
      this._lastRenderedPhase = null;
      this._resumeRoomNotice = null;
      this._pendingReattachRoomCode = "";
      this.setCleanTvMode(false);
      this.isOpenFlag = false;
      this._isOpen = false;
      this.modal.classList.remove("open");
      this.modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
        window.SeenJeemHostBridge.broadcastTV();
      }
    }

    setCleanTvMode(enabled) {
      this.cleanTvMode = Boolean(enabled);
      if (this.modal) {
        this.modal.classList.toggle("is-clean-tv-mode", this.cleanTvMode);
      }
      const exitBtn = document.getElementById("btn-mafia-exit-clean-tv");
      if (exitBtn) exitBtn.hidden = !this.cleanTvMode;
    }

    _toast(msg, type = "info") {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, type);
      }
    }

    _playSfx(name) {
      if (!this.isOpenFlag) return;
      const a = window.SeenJeemAudio;
      if (a) {
        if (name === "night" && typeof a.playMafiaNight === "function") a.playMafiaNight();
        else if (name === "dawn" && typeof a.playMafiaDawn === "function") a.playMafiaDawn();
        else if (name === "vote" && typeof a.playMafiaVotePulse === "function") a.playMafiaVotePulse();
        else if (name === "elim" && typeof a.playMafiaElimination === "function") a.playMafiaElimination();
        else if (name === "victory" && typeof a.playVictory === "function") a.playVictory();
        else if (name === "tick" && typeof a.playTick === "function") a.playTick(true);
      }
      if (
        window.TaaleelahTvSync &&
        typeof window.TaaleelahTvSync.isPaired === "function" &&
        window.TaaleelahTvSync.isPaired()
      ) {
        const tvSfxMap = {
          night: "mafia-night",
          dawn: "mafia-morning",
          elim: "mafia-elim",
          vote: "mafia-vote",
          victory: "win",
          tick: "tick"
        };
        if (tvSfxMap[name]) {
          window.TaaleelahTvSync.triggerSfx(tvSfxMap[name]);
        }
      }
    }

    _getOrderedLobbyPlayers() {
      const map = this.room.playersMap || {};
      return Object.keys(map)
        .map((uid) => {
          const p = map[uid];
          if (!p || !p.name) return null;
          return {
            uid,
            name: String(p.name).trim(),
            avatar: typeof p.avatar === "string" && p.avatar.trim() ? p.avatar.trim() : "👤",
            joinedAt: Number(p.joinedAt) || 0,
            online: p.online !== false
          };
        })
        .filter(Boolean)
        .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    }

    _reconcileVipUid() {
      if (!this.room.active) return;
      const lobby = this._getOrderedLobbyPlayers();
      const onlineUids = new Set(lobby.map((p) => p.uid));
      let nextVip = this.room.vipUid;
      if (!nextVip || !onlineUids.has(nextVip)) {
        nextVip = lobby.length > 0 ? lobby[0].uid : null;
      }
      if (nextVip !== this.room.vipUid) {
        this.room.vipUid = nextVip;
        if (window.SeenJeemMafiaSync) {
          window.SeenJeemMafiaSync.setVipMeta({ vipUid: nextVip, vipEnabled: this.config.vipEnabled }).catch(() => {});
        }
      }
    }

    async openWirelessRoom() {
      const sync = window.SeenJeemMafiaSync;
      if (!sync) return;
      if (!sync.isConfigured()) {
        this._toast("⚠️ تعذّر فتح غرفة اللعب حالياً — تأكد من الاتصال بالإنترنت", "warning");
        return;
      }
      try {
        const info = await sync.createRoom({
          initialPublicState: this.buildSanitizedPublicState(),
          vipEnabled: this.config.vipEnabled,
          onPlayers: (map) => this._onPlayersChanged(map),
          onNightActions: (actions) => this._onNightActionsChanged(actions),
          onDayVotes: (votes) => this._onDayVotesChanged(votes),
          onMayorReveals: (reveals) => this._onMayorRevealsChanged(reveals),
          onVipCommand: (cmd) => this._onVipCommand(cmd),
          onConnectionState: (isConn) => {
            this.room.connected = isConn;
            if (this.isOpenFlag) this._render();
          }
        });
        this.room.active = true;
        this.room.code = info.roomCode;
        this.room.playerUrl = info.playerUrl;
        this.room.connected = true;
        this.room.joinLocked = false;
        this.room.vipUid = null;
        this.room.playersMap = {};
        this._qrCacheUrl = "";
        this._toast(`🎭 تم فتح غرفة المافيا: ${info.roomCode}`, "success");
        this._render();
        this._syncDisplayAndFirebase();
      } catch (err) {
        const msg = window.AlMaidanFriendlyError
          ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
          : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
        this._toast(`❌ ${msg}`, "warning");
      }
    }

    async closeWirelessRoom() {
      this._stopTimer();
      this._clearRoleRevealAutoTimer();
      if (window.SeenJeemMafiaSync) {
        await window.SeenJeemMafiaSync.closeRoom();
      }
      this.room = {
        active: false,
        code: "",
        playerUrl: "",
        connected: false,
        joinLocked: false,
        vipUid: null,
        playersMap: {}
      };
      this.phase = "setup";
      this._resetMatchMemory();
      this._toast("🔴 تم إغلاق وحذف غرفة المافيا", "info");
      this._render();
      this._syncDisplayAndFirebase();
    }

    _clearRoleRevealAutoTimer() {
      if (this._roleRevealAutoTimer) {
        clearTimeout(this._roleRevealAutoTimer);
        this._roleRevealAutoTimer = null;
      }
    }

    _resetMatchMemory() {
      this._clearRoleRevealAutoTimer();
      this._resolvingNight = false;
      this._resumeRoomNotice = null;
      this._pendingReattachRoomCode = "";
      this.gameId = "";
      this.roundNumber = 0;
      this.players = [];
      this._secretRoles = {};
      this._privateIntel = {};
      this._nightActions = {};
      this._dayVotes = {};
      this._readyUids = new Set();
      this._lastProtectedUid = null;
      this._lastGuardedUid = null;
      this._revealedMayorUid = null;
      this._silencedUid = null;
      this._mediumUsedUids = new Set();
      this._hunterTriggeredUids = new Set();
      this.hunterRevenge = null;
      this.currentScenario = null;
      this.mayorAnnouncement = null;
      this._sessionTimeline = [];
      this._statsCounters = { doctorSaves: 0, detectiveHits: 0, detectiveChecks: 0, nightsPlayed: 0 };
      this._recordedSessionId = "";
      this.dawnSummary = null;
      this.voteResult = null;
      this.gameOverData = null;
    }

    _onPlayersChanged(playersMap) {
      const cleanMap = playersMap && typeof playersMap === "object" ? playersMap : {};
      this.room.playersMap = cleanMap;
      if (!this.room.joinLocked && window.SeenJeemMafiaSync) {
        Object.keys(cleanMap).forEach((uid) => window.SeenJeemMafiaSync.approvePlayerUid(uid));
      }
      this._reconcileVipUid();
      if (this.isOpenFlag && this.phase === "setup") {
        this._render();
        this._syncDisplayAndFirebase();
      }
    }

    _onNightActionsChanged(actionsMap) {
      if (!this.isOpenFlag) return;
      const clean = actionsMap && typeof actionsMap === "object" ? actionsMap : {};
      this._nightActions = clean;

      if (this.phase === "role_reveal") {
        const nextReady = new Set();
        this.players.forEach((p) => {
          const act = clean[p.uid];
          if (act && act.actionType === "ready" && act.gameId === this.gameId) {
            nextReady.add(p.uid);
          }
        });
        this._readyUids = nextReady;
        this._render();
        this._syncDisplayAndFirebase();
        if (this.players.length > 0 && this._readyUids.size >= this.players.length) {
          if (!this._roleRevealAutoTimer) {
            this._roleRevealAutoTimer = setTimeout(() => {
              this._roleRevealAutoTimer = null;
              if (this.isOpenFlag && this.phase === "role_reveal" && this._readyUids.size >= this.players.length) {
                this.startNightPhase(1);
              }
            }, 900);
          }
        } else {
          this._clearRoleRevealAutoTimer();
        }
        return;
      }

      if (this.phase === "night") {
        // تحديث اختيارات شركاء المافيا لبعضهم فقط في privateIntel
        this._broadcastMafiaPartnerPicks();
        const alive = this.players.filter((p) => p.alive);
        const doneCount = this._countCompletedNightActions();
        this._render();
        this._syncDisplayAndFirebase();

        if (alive.length > 0 && doneCount >= alive.length) {
          this.resolveNightPhase();
        }
      }
    }

    _broadcastMafiaPartnerPicks() {
      const sync = window.SeenJeemMafiaSync;
      if (!sync || !this.room.active) return;
      const aliveMafia = this.players.filter((p) => p.alive && isMafiaTeamRole(this._secretRoles[p.uid]));
      if (aliveMafia.length <= 1) return;

      const byUid = new Map(this.players.map((p) => [p.uid, p]));
      const picks = {};
      aliveMafia.forEach((m) => {
        const act = this._nightActions[m.uid];
        if (act && Number(act.roundNumber) === this.roundNumber && act.actionType === "kill" && act.targetUid) {
          const target = byUid.get(act.targetUid);
          picks[m.uid] = {
            mafiaName: m.name,
            targetUid: act.targetUid,
            targetName: target ? target.name : "لاعب"
          };
        }
      });

      aliveMafia.forEach((m) => {
        const prev = this._privateIntel[m.uid] || {};
        const nextIntel = { ...prev, mafiaPicks: picks, roundNumber: this.roundNumber };
        this._privateIntel[m.uid] = nextIntel;
        sync.publishPrivateIntelForUid(m.uid, nextIntel).catch(() => {});
      });
    }

    _countCompletedNightActions() {
      let count = 0;
      this.players.forEach((p) => {
        if (!p.alive) return;
        const act = this._nightActions[p.uid];
        if (act && Number(act.roundNumber) === this.roundNumber && act.actionType && act.actionType !== "ready") {
          count += 1;
        }
      });
      return count;
    }

    _onDayVotesChanged(votesMap) {
      if (!this.isOpenFlag) return;
      const clean = votesMap && typeof votesMap === "object" ? votesMap : {};
      const prevVotedCount = this.phase === "day_voting" ? this._getVotedAliveUids().length : 0;
      this._dayVotes = clean;
      if (this.phase !== "day_voting") return;

      const alive = this.players.filter((p) => p.alive);
      const votedIds = this._getVotedAliveUids();
      if (votedIds.length > prevVotedCount) {
        this._playSfx("tick");
      }
      this._render();
      this._syncDisplayAndFirebase();

      if (alive.length > 0 && votedIds.length >= alive.length) {
        this.resolveDayVotingPhase();
      }
    }

    _onMayorRevealsChanged(revealsMap) {
      if (!this.isOpenFlag) return;
      const clean = revealsMap && typeof revealsMap === "object" ? revealsMap : {};
      Object.keys(clean).forEach((uid) => {
        const entry = clean[uid];
        if (!entry || entry.gameId !== this.gameId) return;
        const actionType = String(entry.actionType || "mayor_reveal");
        if (actionType === "mayor_reveal") {
          this.revealMayor(uid);
        } else if (actionType === "medium_peek") {
          this.handleMediumPeek(uid, entry.targetUid);
        } else if (actionType === "hunter_shot") {
          if (this.phase === "hunter_revenge" && this.hunterRevenge && this.hunterRevenge.hunterUid === uid) {
            this.resolveHunterRevenge(entry.targetUid);
          }
        }
      });
    }

    revealMayor(uid) {
      if (!uid || this._revealedMayorUid) return false;
      if (this.phase !== "day_discussion" && this.phase !== "day_voting") return false;
      if (this._secretRoles[uid] !== "mayor") return false;
      const mayorPlayer = this.players.find((p) => p.uid === uid && p.alive);
      if (!mayorPlayer) return false;

      const mayorMeta = getRoleMeta("mayor");
      this._revealedMayorUid = uid;
      mayorPlayer.revealedRole = { role: "mayor", label: mayorMeta.label, icon: mayorMeta.icon };
      this.mayorAnnouncement = {
        uid,
        name: mayorPlayer.name,
        roundNumber: this.roundNumber,
        message: `🎖️ أعلن ${mayorPlayer.name} صفته كعمدة للمدينة! يُحسب صوته بصوتين (×2) بقية الجلسة.`
      };
      this._sessionTimeline.push({
        roundNumber: this.roundNumber,
        icon: "🎖️",
        text: `النهار ${this.roundNumber}: أعلن «${mayorPlayer.name}» صفته كعمدة للمدينة (صوت ×2)`
      });
      this._playSfx("dawn");
      this._toast(`🎖️ أعلن ${mayorPlayer.name} صفته كعمدة (صوت ×2)!`, "success");
      this._render();
      this._syncDisplayAndFirebase();
      return true;
    }

    /**
     * قدرة الشاهد الخفي (Medium) لمرة واحدة في الجلسة: كشف الدور الحقيقي لأي لاعب مُقصى سابقاً سراً على هاتفه فقط
     */
    handleMediumPeek(uid, targetUid) {
      if (!uid || !targetUid) return false;
      if (this._mediumUsedUids.has(uid)) return false;
      if (this._secretRoles[uid] !== "medium") return false;
      const mediumPlayer = this.players.find((p) => p.uid === uid && p.alive);
      if (!mediumPlayer) return false;
      const deadTarget = this.players.find((p) => p.uid === targetUid && !p.alive);
      if (!deadTarget) return false;

      const targetRoleId = this._secretRoles[deadTarget.uid] || "citizen";
      const targetMeta = getRoleMeta(targetRoleId);
      this._mediumUsedUids.add(uid);

      const revealPayload = {
        roundNumber: this.roundNumber,
        targetUid: deadTarget.uid,
        targetName: deadTarget.name,
        role: targetMeta.id,
        roleLabel: targetMeta.label,
        roleIcon: targetMeta.icon,
        team: targetMeta.team
      };

      const prevIntel = this._privateIntel[uid] || {};
      const nextIntel = {
        ...prevIntel,
        mediumUsed: true,
        mediumReveal: revealPayload
      };
      this._privateIntel[uid] = nextIntel;

      if (this.room.active && window.SeenJeemMafiaSync) {
        window.SeenJeemMafiaSync.publishPrivateIntelForUid(uid, nextIntel).catch(() => {});
      }

      this._sessionTimeline.push({
        roundNumber: this.roundNumber,
        icon: "🔮",
        text: `الجولة ${this.roundNumber}: استخدم الشاهد الخفي (${mediumPlayer.name}) قدرته السرية وكشف دور «${deadTarget.name}» (${targetMeta.label})`
      });
      return true;
    }

    /**
     * فتح شاشة رصاصة الصياد الأخيرة (15 ثانية) لحظة إقصاء الصياد ليلاً أو نهاراً
     */
    _startHunterRevengePhase(hunterPlayer, sourcePhase) {
      this._stopTimer();
      this._hunterTriggeredUids.add(hunterPlayer.uid);
      this.phase = "hunter_revenge";
      this.hunterRevenge = {
        hunterUid: hunterPlayer.uid,
        hunterName: hunterPlayer.name,
        sourcePhase: sourcePhase === "day" ? "day" : "night"
      };

      this._startTimer(HUNTER_REVENGE_SECONDS, () => {
        if (this.phase === "hunter_revenge") {
          this.resolveHunterRevenge(null);
        }
      });

      this._playSfx("elim");
      this._render();
      this._syncDisplayAndFirebase();
    }

    /**
     * حسم رصاصة الصياد الأخيرة (فوراً عند اختياره أو عند انتهاء الـ 15 ثانية)
     */
    resolveHunterRevenge(targetUid) {
      if (this.phase !== "hunter_revenge" || !this.hunterRevenge) return;
      this._stopTimer();

      const hr = this.hunterRevenge;
      const sourcePhase = hr.sourcePhase;
      this.hunterRevenge = null;

      let shotInfo = null;
      if (targetUid) {
        const victim = this.players.find((p) => p.uid === targetUid && p.alive);
        if (victim) {
          victim.alive = false;
          victim.eliminatedAtRound = this.roundNumber;
          victim.eliminatedBy = "hunter";
          const roleMeta = getRoleMeta(this._secretRoles[victim.uid]);
          if (this.config.revealRoleOnDeath) {
            victim.revealedRole = { role: roleMeta.id, label: roleMeta.label, icon: roleMeta.icon };
          }
          if (this._silencedUid === victim.uid) {
            this._silencedUid = null;
          }
          shotInfo = {
            hunterUid: hr.hunterUid,
            hunterName: hr.hunterName,
            targetUid: victim.uid,
            targetName: victim.name,
            revealedRole: victim.revealedRole,
            message: `🏹 أطلق الصياد (${hr.hunterName}) رصاصته الأخيرة وأخذ معه ${victim.name} خارج اللعبة فوراً!`
          };
          this._sessionTimeline.push({
            roundNumber: this.roundNumber,
            icon: "🏹",
            text: `الجولة ${this.roundNumber}: أطلق الصياد «${hr.hunterName}» رصاصته الأخيرة وأقصى «${victim.name}» (${roleMeta.label})!`
          });
          this._playSfx("elim");
        }
      }

      if (!shotInfo) {
        shotInfo = {
          hunterUid: hr.hunterUid,
          hunterName: hr.hunterName,
          targetUid: null,
          targetName: null,
          revealedRole: null,
          message: `🏹 انتهى وقت رصاصة الصياد (${hr.hunterName}) دون اختيار هدف.`
        };
      }

      let closingText = shotInfo.message;
      if (sourcePhase === "night" && this.dawnSummary) {
        this.dawnSummary.hunterShot = shotInfo;
        if (shotInfo.targetUid && Array.isArray(this.dawnSummary.eliminatedList)) {
          this.dawnSummary.eliminatedList.push({
            uid: shotInfo.targetUid,
            name: shotInfo.targetName,
            cause: "hunter",
            revealedRole: shotInfo.revealedRole
          });
        }
        if (this.dawnSummary.silenced && this.dawnSummary.silenced.uid === shotInfo.targetUid) {
          this.dawnSummary.silenced = null;
        }
        closingText = `${this.dawnSummary.headline} — ${shotInfo.message}`;
      } else if (sourcePhase === "day" && this.voteResult) {
        this.voteResult.hunterShot = shotInfo;
        closingText = `${this.voteResult.headline} — ${shotInfo.message}`;
      }

      const win = evaluateWinCondition(this.players, this._secretRoles);
      if (win) {
        this._enterGameOver(win, closingText);
        return;
      }

      this.phase = sourcePhase === "day" ? "vote_result" : "dawn_report";
      this._render();
      this._syncDisplayAndFirebase();
    }

    _getVotedAliveUids() {
      const out = [];
      this.players.forEach((p) => {
        if (!p.alive) return;
        const v = this._dayVotes[p.uid];
        if (v && Number(v.roundNumber) === this.roundNumber && typeof v.targetUid === "string") {
          out.push(p.uid);
        }
      });
      return out;
    }

    _onVipCommand(cmd) {
      if (!this.isOpenFlag) return;
      if (!cmd || !this.config.vipEnabled || cmd.uid !== this.room.vipUid) return;
      const type = cmd.type;
      const p = cmd.payload || {};

      if (type === "START_GAME" && this.phase === "setup") {
        this.startGame();
      } else if (type === "START_NIGHT" && this.phase === "role_reveal") {
        this.startNightPhase(1);
      } else if (type === "END_NIGHT_EARLY" && this.phase === "night") {
        this.resolveNightPhase();
      } else if (type === "SKIP_HUNTER_REVENGE" && this.phase === "hunter_revenge") {
        this.resolveHunterRevenge(null);
      } else if (type === "START_DISCUSSION" && this.phase === "dawn_report") {
        this.startDiscussionPhase();
      } else if (type === "START_VOTING" && this.phase === "day_discussion") {
        this.startVotingPhase();
      } else if (type === "END_VOTING_EARLY" && this.phase === "day_voting") {
        this.resolveDayVotingPhase();
      } else if (type === "NEXT_NIGHT" && this.phase === "vote_result") {
        this.startNightPhase(this.roundNumber + 1);
      } else if (type === "NEW_ROUND" && this.phase === "game_over") {
        this.returnToLobbyForNewRound();
      } else if (type === "UPDATE_CONFIG" && this.phase === "setup") {
        const boolKeys = [
          "doctorEnabled",
          "detectiveEnabled",
          "jesterEnabled",
          "bodyguardEnabled",
          "mayorEnabled",
          "godfatherEnabled",
          "silencerEnabled",
          "framerEnabled",
          "hunterEnabled",
          "lookoutEnabled",
          "mediumEnabled",
          "serialKillerEnabled",
          "revealRoleOnDeath"
        ];
        boolKeys.forEach((k) => {
          if (typeof p[k] === "boolean") this.config[k] = p[k];
        });
        this._render();
        this._syncDisplayAndFirebase();
      }
    }

    /* =========================================================
       دورة حياة المراحل (State Machine Transitions)
       ========================================================= */
    async startGame() {
      const lobby = this._getOrderedLobbyPlayers();
      if (lobby.length < 4) {
        this._toast("⚠️ يلزم انضمام 4 لاعبين على الأقل لبدء لعبة المافيا (المثالي 5+)", "warning");
        return;
      }
      if (lobby.length > 16) {
        this._toast("⚠️ الحد الأقصى للاعبين في الغرفة هو 16 لاعباً", "warning");
        return;
      }

      if (window.AdInterstitialModal) {
        const proceed = await window.AdInterstitialModal.showBeforeGame({ gameName: "المافيا" });
        if (!proceed) return;
      }

      this._stopTimer();
      this._resetMatchMemory();

      this.players = lobby.map((p, idx) => ({
        uid: p.uid,
        name: p.name,
        avatar: p.avatar || "👤",
        color: getPlayerColor(p.uid, idx),
        alive: true,
        eliminatedAtRound: null,
        eliminatedBy: null,
        revealedRole: null
      }));

      const { gameId, roleMap, privateRolesByUid } = assignRoles(this.players, this.config);
      this.gameId = gameId;
      this._secretRoles = roleMap;
      this.roundNumber = 0;
      this.phase = "role_reveal";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("game_start", {
          game_name: "المافيا",
          players_count: this.players.length
        });
      }

      const hasPrimaryKiller = this.players.some((p) => MAFIA_PRIMARY_KILLER_ROLES.has(roleMap[p.uid]));
      const initialIntel = {};
      this.players.forEach((p) => {
        initialIntel[p.uid] = {
          gameId,
          investigations: [],
          lookoutReports: [],
          mediumUsed: false,
          mediumReveal: null,
          mafiaPicks: {},
          canActAsMafiaKiller: MAFIA_PRIMARY_KILLER_ROLES.has(roleMap[p.uid]) || (!hasPrimaryKiller && isMafiaTeamRole(roleMap[p.uid])),
          lastProtectedUid: null,
          lastGuardedUid: null
        };
      });
      this._privateIntel = initialIntel;

      if (this.room.active && window.SeenJeemMafiaSync) {
        await window.SeenJeemMafiaSync.publishPrivateRolesAndReset(privateRolesByUid, initialIntel);
      }

      this._playSfx("vote");
      this._render();
      this._syncDisplayAndFirebase();
    }

    async startNightPhase(nextRoundNum) {
      this._stopTimer();
      this._clearRoleRevealAutoTimer();
      this._resolvingNight = false;
      this.roundNumber = Math.max(1, Number(nextRoundNum) || this.roundNumber + 1);
      this.phase = "night";
      this._nightActions = {};
      this._silencedUid = null;
      this.dawnSummary = null;
      this.voteResult = null;
      this.hunterRevenge = null;
      this.currentScenario = pickNarratorScenario("night", { lastScenarioIds: this._lastScenarioIds });

      const hasPrimaryKiller = this.players.some(
        (p) => p.alive && MAFIA_PRIMARY_KILLER_ROLES.has(this._secretRoles[p.uid])
      );

      // تصفير اختيارات شركاء المافيا لليلة الجديدة في privateIntel مع الإبقاء على السجلات السابقة
      if (this.room.active && window.SeenJeemMafiaSync) {
        await window.SeenJeemMafiaSync.clearRoundActions({ night: true, votes: true });
        this.players.forEach((p) => {
          if (isMafiaTeamRole(this._secretRoles[p.uid])) {
            const canKill =
              MAFIA_PRIMARY_KILLER_ROLES.has(this._secretRoles[p.uid]) || !hasPrimaryKiller;
            const intel = {
              ...(this._privateIntel[p.uid] || {}),
              mafiaPicks: {},
              canActAsMafiaKiller: canKill,
              roundNumber: this.roundNumber
            };
            this._privateIntel[p.uid] = intel;
            window.SeenJeemMafiaSync.publishPrivateIntelForUid(p.uid, intel).catch(() => {});
          }
        });
      }

      this._startTimer(this.config.nightSeconds, () => {
        if (this.phase === "night") this.resolveNightPhase();
      });

      this._playSfx("night");
      this._render();
      this._syncDisplayAndFirebase();
    }

    async resolveNightPhase() {
      if (this.phase !== "night" || this._resolvingNight) return;
      this._resolvingNight = true;
      try {
        this._stopTimer();
        this._statsCounters.nightsPlayed += 1;

        const res = resolveNightActions({
          players: this.players,
          roleMap: this._secretRoles,
          nightActions: this._nightActions,
          roundNumber: this.roundNumber,
          lastProtectedUid: this._lastProtectedUid,
          lastGuardedUid: this._lastGuardedUid,
          noConsecutiveProtect: this.config.noConsecutiveProtect
        });

        this._lastProtectedUid = res.nextLastProtectedUid;
        this._lastGuardedUid = res.nextLastGuardedUid;
        this._silencedUid = res.silencedUid || null;

        // تحديث بيانات الطبيب السرية (lastProtectedUid)
        if (res.doctorUid) {
          const docIntel = {
            ...(this._privateIntel[res.doctorUid] || {}),
            lastProtectedUid: this.config.noConsecutiveProtect ? res.nextLastProtectedUid : null
          };
          this._privateIntel[res.doctorUid] = docIntel;
          if (this.room.active && window.SeenJeemMafiaSync) {
            window.SeenJeemMafiaSync.publishPrivateIntelForUid(res.doctorUid, docIntel).catch(() => {});
          }
        }

        // تحديث بيانات الحارس السرية (lastGuardedUid)
        if (res.bodyguardUid) {
          const bgIntel = {
            ...(this._privateIntel[res.bodyguardUid] || {}),
            lastGuardedUid: this.config.noConsecutiveProtect ? res.nextLastGuardedUid : null
          };
          this._privateIntel[res.bodyguardUid] = bgIntel;
          if (this.room.active && window.SeenJeemMafiaSync) {
            window.SeenJeemMafiaSync.publishPrivateIntelForUid(res.bodyguardUid, bgIntel).catch(() => {});
          }
        }

        // إرسال نتيجة فحص المحقق سراً إلى هاتفه فقط مع بزوغ الفجر
        if (res.detectiveUid && res.investigationResult) {
          this._statsCounters.detectiveChecks += 1;
          if (res.investigationResult.isMafia) this._statsCounters.detectiveHits += 1;

          const prevDet = this._privateIntel[res.detectiveUid] || { investigations: [] };
          const invList = Array.isArray(prevDet.investigations) ? prevDet.investigations.slice() : [];
          invList.push(res.investigationResult);
          const nextDet = { ...prevDet, investigations: invList };
          this._privateIntel[res.detectiveUid] = nextDet;
          if (this.room.active && window.SeenJeemMafiaSync) {
            window.SeenJeemMafiaSync.publishPrivateIntelForUid(res.detectiveUid, nextDet).catch(() => {});
          }

          const detPlayer = this.players.find((p) => p.uid === res.detectiveUid);
          const frameNote = res.investigationResult.wasFramed ? " (بسبب تزييف المزوّر!)" : "";
          this._sessionTimeline.push({
            roundNumber: this.roundNumber,
            icon: "🔍",
            text: `الليلة ${this.roundNumber}: فحص المحقق (${detPlayer ? detPlayer.name : "المحقق"}) اللاعب «${res.investigationResult.targetName}» وظهر له أنه ${res.investigationResult.isMafia ? "من المافيا!" : "بريء"}${frameNote}`
          });
        }

        // إرسال تقرير المراقب (Lookout) سراً إلى هاتفه عند الفجر
        if (res.lookoutUid && res.lookoutResult) {
          const prevLook = this._privateIntel[res.lookoutUid] || { lookoutReports: [] };
          const repList = Array.isArray(prevLook.lookoutReports) ? prevLook.lookoutReports.slice() : [];
          repList.push(res.lookoutResult);
          const nextLook = { ...prevLook, lookoutReports: repList };
          this._privateIntel[res.lookoutUid] = nextLook;
          if (this.room.active && window.SeenJeemMafiaSync) {
            window.SeenJeemMafiaSync.publishPrivateIntelForUid(res.lookoutUid, nextLook).catch(() => {});
          }

          const lookPlayer = this.players.find((p) => p.uid === res.lookoutUid);
          const visTxt = res.lookoutResult.visitors.length > 0 ? res.lookoutResult.visitors.join("، ") : "لا أحد";
          this._sessionTimeline.push({
            roundNumber: this.roundNumber,
            icon: "👁️",
            text: `الليلة ${this.roundNumber}: راقب المراقب (${lookPlayer ? lookPlayer.name : "المراقب"}) اللاعب «${res.lookoutResult.targetName}» ورصد الزوّار: ${visTxt}`
          });
        }

        // تسجيل نشاط الكاتم والمزوّر في الخط الزمني السري (يُكشف نهاية اللعبة فقط)
        let silencedInfo = null;
        if (res.silencedUid) {
          const sp = this.players.find((p) => p.uid === res.silencedUid);
          if (sp) {
            silencedInfo = { uid: sp.uid, name: sp.name };
            this._sessionTimeline.push({
              roundNumber: this.roundNumber,
              icon: "🤐",
              text: `الليلة ${this.roundNumber}: كمّم الكاتم اللاعب «${sp.name}» طوال النهار التالي!`
            });
          }
        }
        if (res.framedUid) {
          const fp = this.players.find((p) => p.uid === res.framedUid);
          if (fp) {
            this._sessionTimeline.push({
              roundNumber: this.roundNumber,
              icon: "🎭",
              text: `الليلة ${this.roundNumber}: ورّط المزوّر اللاعب «${fp.name}» لإظهاره كمافيا أمام المحقق`
            });
          }
        }

        // تطبيق كافة الإقصاءات الليلية (المافيا + القاتل المتسلسل + تضحية الحارس)
        const eliminatedInfos = [];
        let triggeredHunter = null;

        if (res.doctorSavedAny) {
          this._statsCounters.doctorSaves += 1;
          const savedTargetUid =
            res.doctorTargetUid === res.mafiaTargetUid
              ? res.mafiaTargetUid
              : res.doctorTargetUid === res.serialKillerTargetUid
                ? res.serialKillerTargetUid
                : res.doctorTargetUid;
          const savedP = this.players.find((p) => p.uid === savedTargetUid);
          const docP = this.players.find((p) => p.uid === res.doctorUid);
          this._sessionTimeline.push({
            roundNumber: this.roundNumber,
            icon: "🩺",
            text: `الليلة ${this.roundNumber}: أنقذ الطبيب (${docP ? docP.name : "الطبيب"}) اللاعب «${savedP ? savedP.name : ""}» من الإقصاء الليلي!`
          });
        }

        (res.eliminatedList || []).forEach(({ uid, cause }) => {
          const victim = this.players.find((p) => p.uid === uid && p.alive);
          if (!victim) return;
          victim.alive = false;
          victim.eliminatedAtRound = this.roundNumber;
          victim.eliminatedBy = cause;
          const roleId = this._secretRoles[victim.uid] || "citizen";
          const roleMeta = getRoleMeta(roleId);
          if (cause === "bodyguard_sacrifice" || this.config.revealRoleOnDeath) {
            victim.revealedRole = { role: roleMeta.id, label: roleMeta.label, icon: roleMeta.icon };
          }
          eliminatedInfos.push({
            uid: victim.uid,
            name: victim.name,
            cause,
            revealedRole: victim.revealedRole
          });

          if (cause === "bodyguard_sacrifice") {
            const protectedP = this.players.find((p) => p.uid === res.bodyguardTargetUid);
            this._sessionTimeline.push({
              roundNumber: this.roundNumber,
              icon: "🛡️",
              text: `الليلة ${this.roundNumber}: اعترض الحارس «${victim.name}» الهجوم على «${protectedP ? protectedP.name : "أحد المواطنين"}» وأُقصي بدلاً عنه!`
            });
          } else if (cause === "serial_killer") {
            this._sessionTimeline.push({
              roundNumber: this.roundNumber,
              icon: "🔪",
              text: `الليلة ${this.roundNumber}: أقصى القاتل المتسلسل اللاعب «${victim.name}» (${roleMeta.label})`
            });
          } else {
            this._sessionTimeline.push({
              roundNumber: this.roundNumber,
              icon: "💀",
              text: `الليلة ${this.roundNumber}: أقصت المافيا اللاعب «${victim.name}» (${roleMeta.label})`
            });
          }

          if (roleId === "hunter" && !this._hunterTriggeredUids.has(victim.uid)) {
            triggeredHunter = victim;
          }
        });

        // اختيار سيناريو الفجر المناسب للحدث دون تكرار متتالي
        const dawnEventType = res.saved
          ? "saved"
          : res.bodyguardSacrificed
            ? "bodyguard"
            : eliminatedInfos.length > 0
              ? "eliminated"
              : "quiet";
        this.currentScenario = pickNarratorScenario("dawn", {
          eventType: dawnEventType,
          lastScenarioIds: this._lastScenarioIds
        });

        let dawnHeadline = "☀️ أشرقت الشمس بسلام — لم يُقصَ أحد هذه الليلة!";
        let dawnSub = "عمّ الهدوء شوارع المدينة هذه الليلة.";
        const primaryElim = eliminatedInfos[0] || null;

        if (res.saved) {
          dawnHeadline = "☀️ أشرقت الشمس — نجت المدينة! لم يُقصَ أحد هذه الليلة";
          dawnSub = "بفضل يقظة الطبيب، باءت محاولة الإقصاء بالفشل دون خسائر!";
          this._playSfx("dawn");
        } else if (eliminatedInfos.length >= 2) {
          const names = eliminatedInfos.map((e) => e.name).join(" و");
          dawnHeadline = `💀 فجر دموي في المدينة — تم إقصاء ${names}!`;
          dawnSub = eliminatedInfos
            .map((e) =>
              e.revealedRole
                ? `${e.name}: ${e.revealedRole.icon} ${e.revealedRole.label}`
                : `${e.name}: (دوره مخفي)`
            )
            .join(" • ");
          this._playSfx("elim");
        } else if (res.bodyguardSacrificed && primaryElim) {
          dawnHeadline =
            res.dawnMessage || `🛡️ اعترض الحارس الهجوم وأنقذ أحد المواطنين، فتم إقصاء ${primaryElim.name} بدلاً عنه!`;
          dawnSub = `ضحّى الحارس (${primaryElim.name}) بنفسه لحماية أحد المواطنين — تحوّل الآن إلى وضع المتفرج.`;
          this._playSfx("elim");
        } else if (primaryElim) {
          dawnHeadline = `💀 أشرقت الشمس على خبر صادم — تم إقصاء ${primaryElim.name}`;
          dawnSub = primaryElim.revealedRole
            ? `كان دوره الحقيقي: ${primaryElim.revealedRole.icon} ${primaryElim.revealedRole.label}`
            : "تم إخفاء دوره حسب قواعد الجلسة — تحوّل الآن إلى وضع المتفرج.";
          this._playSfx("elim");
        } else {
          this._playSfx("dawn");
        }

        this.dawnSummary = {
          roundNumber: this.roundNumber,
          saved: res.saved,
          bodyguardSacrificed: Boolean(res.bodyguardSacrificed),
          eliminated: primaryElim,
          eliminatedList: eliminatedInfos,
          silenced: silencedInfo,
          hunterShot: null,
          scenario: this.currentScenario,
          headline: dawnHeadline,
          subtitle: dawnSub
        };

        // إذا كان الصياد بين المُقصَين وبقي لاعب حي واحد على الأقل، نفتح شاشة رصاصته لمدة 15 ثانية قبل حسم الفوز
        const remainingAliveCount = this.players.filter((p) => p.alive).length;
        if (triggeredHunter && remainingAliveCount > 0) {
          this._startHunterRevengePhase(triggeredHunter, "night");
          return;
        }

        // فحص شروط الفوز فوراً قبل الانتقال للنهار
        const win = evaluateWinCondition(this.players, this._secretRoles);
        if (win) {
          this._enterGameOver(win, dawnHeadline);
          return;
        }

        this.phase = "dawn_report";
        this._render();
        this._syncDisplayAndFirebase();
      } finally {
        this._resolvingNight = false;
      }
    }

    startDiscussionPhase() {
      if (this.phase !== "dawn_report") return;
      this._stopTimer();
      this.phase = "day_discussion";
      this.currentScenario = pickNarratorScenario("day", { lastScenarioIds: this._lastScenarioIds });

      if (this.config.discussionSeconds > 0) {
        this._startTimer(this.config.discussionSeconds, () => {
          if (this.phase === "day_discussion") {
            this.startVotingPhase();
          }
        });
      } else {
        this.timer = { status: "unlimited", totalSeconds: 0, remainingSeconds: 0, endAtMs: null };
      }

      this._render();
      this._syncDisplayAndFirebase();
    }

    async startVotingPhase() {
      if (this.phase !== "day_discussion" && this.phase !== "dawn_report") return;
      this._stopTimer();
      this.phase = "day_voting";
      this._dayVotes = {};
      if (this.room.active && window.SeenJeemMafiaSync) {
        await window.SeenJeemMafiaSync.clearRoundActions({ votes: true });
      }

      this._startTimer(this.config.voteSeconds, () => {
        if (this.phase === "day_voting") this.resolveDayVotingPhase();
      });

      this._playSfx("vote");
      this._render();
      this._syncDisplayAndFirebase();
    }

    resolveDayVotingPhase() {
      if (this.phase !== "day_voting") return;
      this._stopTimer();

      const res = resolveDayVotes({
        players: this.players,
        dayVotes: this._dayVotes,
        roundNumber: this.roundNumber,
        revealedMayorUid: this._revealedMayorUid
      });

      let eliminatedInfo = null;
      let triggeredHunter = null;
      let headline = "⚖️ لم يُقصَ أحد اليوم!";
      let subtitle =
        res.outcome === "tie"
          ? "حدث تعادل في الأصوات — تستمر اللعبة دون إقصاء."
          : "اختارت الأغلبية تخطي التصويت اليوم.";

      if (res.eliminatedUid) {
        const victim = this.players.find((p) => p.uid === res.eliminatedUid);
        if (victim) {
          victim.alive = false;
          victim.eliminatedAtRound = this.roundNumber;
          victim.eliminatedBy = "vote";
          const roleId = this._secretRoles[victim.uid] || "citizen";
          const roleMeta = getRoleMeta(roleId);
          if (this.config.revealRoleOnDeath || roleMeta.id === "jester") {
            victim.revealedRole = { role: roleMeta.id, label: roleMeta.label, icon: roleMeta.icon };
          }
          if (this._silencedUid === victim.uid) {
            this._silencedUid = null;
          }
          eliminatedInfo = {
            uid: victim.uid,
            name: victim.name,
            revealedRole: victim.revealedRole
          };
          headline = `⚖️ قرّرت المدينة إقصاء ${victim.name}!`;
          subtitle = victim.revealedRole
            ? `كان دوره الحقيقي: ${victim.revealedRole.icon} ${victim.revealedRole.label}`
            : "تم إخفاء دوره حسب قواعد الجلسة.";
          this._sessionTimeline.push({
            roundNumber: this.roundNumber,
            icon: "⚖️",
            text: `النهار ${this.roundNumber}: صوّتت المدينة على إقصاء «${victim.name}» (${roleMeta.label})`
          });
          if (roleId === "hunter" && !this._hunterTriggeredUids.has(victim.uid)) {
            triggeredHunter = victim;
          }
        }
        this._playSfx("elim");
      } else {
        this._playSfx("dawn");
      }

      this.voteResult = {
        roundNumber: this.roundNumber,
        outcome: res.outcome,
        skipVotes: res.skipVotes,
        tally: res.tally,
        voteBreakdown: res.voteBreakdown,
        eliminated: eliminatedInfo,
        hunterShot: null,
        headline,
        subtitle
      };

      // أولوية فوز المهرج بالتصويت النهاري أولاً، ثم رصاصة الصياد إن كان المُقصى هو الصياد
      if (res.eliminatedUid && this._secretRoles[res.eliminatedUid] === "jester") {
        const jesterWin = evaluateWinCondition(this.players, this._secretRoles, {
          dayEliminatedUid: res.eliminatedUid
        });
        if (jesterWin) {
          this._enterGameOver(jesterWin, headline);
          return;
        }
      }

      const remainingAliveCount = this.players.filter((p) => p.alive).length;
      if (triggeredHunter && remainingAliveCount > 0) {
        this._startHunterRevengePhase(triggeredHunter, "day");
        return;
      }

      const win = evaluateWinCondition(this.players, this._secretRoles, {
        dayEliminatedUid: res.eliminatedUid
      });
      if (win) {
        this._enterGameOver(win, headline);
        return;
      }

      this.phase = "vote_result";
      this._render();
      this._syncDisplayAndFirebase();
    }

    _enterGameOver(winObj, closingEventText = "") {
      this._stopTimer();
      this.phase = "game_over";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "المافيا" });
      }

      const winnerSet = new Set(winObj.winnerUids || []);
      const revealedRoster = this.players.map((p, idx) => {
        const roleId = this._secretRoles[p.uid] || "citizen";
        const meta = getRoleMeta(roleId);
        p.revealedRole = { role: meta.id, label: meta.label, icon: meta.icon };
        return {
          uid: p.uid,
          name: p.name,
          avatar: p.avatar || "👤",
          color: p.color || getPlayerColor(p.uid, idx),
          alive: p.alive,
          role: meta.id,
          roleLabel: meta.label,
          roleIcon: meta.icon,
          team: meta.team,
          won: winnerSet.has(p.uid),
          eliminatedAtRound: p.eliminatedAtRound,
          eliminatedBy: p.eliminatedBy
        };
      });

      this.gameOverData = {
        sessionId: this.gameId || `mafia_${Date.now().toString(36)}`,
        winnerFaction: winObj.winnerFaction,
        title: winObj.title,
        subtitle: winObj.subtitle,
        closingEventText,
        nightsPlayed: Math.max(1, this._statsCounters.nightsPlayed || this.roundNumber || 1),
        players: revealedRoster,
        timeline: this._sessionTimeline.slice(),
        highlights: {
          doctorSaves: this._statsCounters.doctorSaves,
          detectiveHits: this._statsCounters.detectiveHits,
          detectiveChecks: this._statsCounters.detectiveChecks
        },
        timestamp: Date.now()
      };

      this._recordMafiaStatsOnce(this.gameOverData);
      this._playSfx("victory");
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.triggerConfetti === "function") {
        window.SeenJeemHostBridge.triggerConfetti("victory", "default");
      }

      this._render();
      this._syncDisplayAndFirebase();
    }

    _recordMafiaStatsOnce(goData) {
      if (!goData || !goData.sessionId || this._recordedSessionId === goData.sessionId) return;
      this._recordedSessionId = goData.sessionId;
      const store = window.SeenJeemArchiveStore;
      if (!store || typeof store.recordMafiaSession !== "function") return;
      const profileId =
        window.SeenJeemHistoryStore && typeof window.SeenJeemHistoryStore.getActiveProfile === "function"
          ? window.SeenJeemHistoryStore.getActiveProfile().id
          : "default";
      store.recordMafiaSession({
        sessionId: goData.sessionId,
        profileId,
        playedAt: goData.timestamp,
        winnerFaction: goData.winnerFaction,
        nightsPlayed: goData.nightsPlayed,
        doctorSaves: goData.highlights.doctorSaves,
        detectiveHits: goData.highlights.detectiveHits,
        detectiveChecks: goData.highlights.detectiveChecks,
        players: goData.players.map((p) => ({
          name: p.name,
          role: p.role,
          won: p.won,
          alive: p.alive
        }))
      });
      if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.scheduleAutoSync === "function") {
        window.SeenJeemCloudSync.scheduleAutoSync();
      }
    }

    async returnToLobbyForNewRound() {
      this._stopTimer();
      this.phase = "setup";
      this._resetMatchMemory();
      if (this.room.active && window.SeenJeemMafiaSync) {
        await window.SeenJeemMafiaSync.clearRoundActions({ night: true, votes: true });
      }
      this._render();
      this._syncDisplayAndFirebase();
    }

    /* =========================================================
       إدارة المؤقت المتزامن (endAtMs + .info/serverTimeOffset)
       ========================================================= */
    _stopTimer() {
      if (this._timerInterval) {
        clearInterval(this._timerInterval);
        this._timerInterval = null;
      }
      this._lastTickSecond = null;
    }

    _startTimer(seconds, onExpire, totalSecondsOverride = null) {
      this._stopTimer();
      const dur = Math.max(1, Math.floor(Number(seconds) || 45));
      const total =
        Number.isFinite(Number(totalSecondsOverride)) && Number(totalSecondsOverride) >= dur
          ? Math.floor(Number(totalSecondsOverride))
          : dur;
      const sync = window.SeenJeemMafiaSync;
      const nowServer = sync && typeof sync.getServerNowMs === "function" ? sync.getServerNowMs() : Date.now();
      const endAtMs = nowServer + dur * 1000;

      this.timer = {
        status: "running",
        totalSeconds: total,
        remainingSeconds: dur,
        endAtMs
      };

      let lastRem = dur;

      this._timerInterval = setInterval(() => {
        if (!this.isOpenFlag) {
          this._stopTimer();
          return;
        }
        const curServer = sync && typeof sync.getServerNowMs === "function" ? sync.getServerNowMs() : Date.now();
        const rem = Math.max(0, Math.ceil((endAtMs - curServer) / 1000));
        this.timer.remainingSeconds = rem;

        if (rem !== lastRem) {
          lastRem = rem;
          const el = document.getElementById("mafia-live-timer");
          if (el) {
            el.textContent = formatTime(rem);
            el.classList.toggle("danger", rem <= 10 && rem > 0);
          }

          if (this.phase === "day_discussion" && rem > 0 && rem <= 10 && rem !== this._lastTickSecond) {
            this._lastTickSecond = rem;
            this._playSfx("tick");
          }

          // بث المؤقت محلياً لشاشة التلفزيون عند تغيّر الثواني المتبقية فقط
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
            window.SeenJeemHostBridge.broadcastTV();
          }
        }

        if (rem <= 0) {
          this.timer.status = "finished";
          this._stopTimer();
          if (typeof onExpire === "function") onExpire();
        }
      }, 300);
    }

    resumePausedTimer() {
      if (!this.timer || this.timer.status !== "paused") return;
      const rem = Math.max(0, Math.floor(Number(this.timer.remainingSeconds) || 0));
      if (rem <= 0) {
        this.timer.status = "finished";
        this._render();
        this._syncDisplayAndFirebase();
        return;
      }

      let onExpire = null;
      if (this.phase === "night") {
        onExpire = () => {
          if (this.phase === "night") this.resolveNightPhase();
        };
      } else if (this.phase === "hunter_revenge") {
        onExpire = () => {
          if (this.phase === "hunter_revenge") this.resolveHunterRevenge(null);
        };
      } else if (this.phase === "day_discussion") {
        onExpire = () => {
          if (this.phase === "day_discussion") this.startVotingPhase();
        };
      } else if (this.phase === "day_voting") {
        onExpire = () => {
          if (this.phase === "day_voting") this.resolveDayVotingPhase();
        };
      }

      this._startTimer(rem, onExpire, this.timer.totalSeconds);
      this._render();
      this._syncDisplayAndFirebase();
    }

    /* =========================================================
       بناء الحالة العامة المنقّاة (Anti-Spoiler 100%)
       ========================================================= */
    buildSanitizedPublicState() {
      const lobby = this._getOrderedLobbyPlayers();
      const silencedPlayerObj = this._silencedUid
        ? this.players.find((p) => p.uid === this._silencedUid && p.alive) || null
        : null;
      const roster =
        this.phase === "setup"
          ? lobby.map((p, idx) => ({
              uid: p.uid,
              name: p.name,
              avatar: p.avatar || "👤",
              color: getPlayerColor(p.uid, idx),
              alive: true,
              isRevealedMayor: false,
              isSilenced: false,
              revealedRole: null
            }))
          : this.players.map((p, idx) => ({
              uid: p.uid,
              name: p.name,
              avatar: p.avatar || "👤",
              color: p.color || getPlayerColor(p.uid, idx),
              alive: Boolean(p.alive),
              isRevealedMayor: Boolean(this._revealedMayorUid && p.uid === this._revealedMayorUid),
              isSilenced: Boolean(silencedPlayerObj && p.uid === silencedPlayerObj.uid && p.alive),
              eliminatedAtRound: p.eliminatedAtRound || null,
              // الدور السري لا يظهر إلا إذا أُقصي اللاعب وكان الكشف مفعّلاً، أو العمدة بعد إعلانه، أو عند game_over!
              revealedRole: p.revealedRole ? { ...p.revealedRole } : null
            }));

      const aliveCount = roster.filter((p) => p.alive).length;
      const votedUids = this.phase === "day_voting" ? this._getVotedAliveUids() : [];
      const nightDoneCount = this.phase === "night" ? this._countCompletedNightActions() : 0;

      // استقرار كائن المؤقت للـ Shallow Diffing في Firebase
      const stableTimer = {
        status: this.timer.status,
        totalSeconds: this.timer.totalSeconds,
        endAtMs: this.timer.status === "running" ? this.timer.endAtMs : null
      };

      return {
        gameId: this.gameId,
        phase: this.phase,
        roundNumber: this.roundNumber,
        roomCode: this.room.code,
        joinLocked: this.room.joinLocked,
        vipEnabled: this.config.vipEnabled,
        vipUid: this.room.vipUid,
        revealedMayorUid: this._revealedMayorUid || null,
        mayorAnnouncement: this.mayorAnnouncement || null,
        silencedUid: silencedPlayerObj ? silencedPlayerObj.uid : null,
        silencedPlayer: silencedPlayerObj ? { uid: silencedPlayerObj.uid, name: silencedPlayerObj.name } : null,
        currentScenario: this.currentScenario ? { ...this.currentScenario } : null,
        hunterRevenge:
          this.phase === "hunter_revenge" && this.hunterRevenge ? { ...this.hunterRevenge } : null,
        rulesSummary: {
          doctorEnabled: this.config.doctorEnabled,
          detectiveEnabled: this.config.detectiveEnabled,
          jesterEnabled: this.config.jesterEnabled,
          bodyguardEnabled: this.config.bodyguardEnabled,
          mayorEnabled: this.config.mayorEnabled,
          godfatherEnabled: this.config.godfatherEnabled,
          silencerEnabled: this.config.silencerEnabled,
          framerEnabled: this.config.framerEnabled,
          hunterEnabled: this.config.hunterEnabled,
          lookoutEnabled: this.config.lookoutEnabled,
          mediumEnabled: this.config.mediumEnabled,
          serialKillerEnabled: this.config.serialKillerEnabled,
          revealRoleOnDeath: this.config.revealRoleOnDeath,
          noConsecutiveProtect: this.config.noConsecutiveProtect
        },
        playersRoster: roster,
        progressCounts: {
          total: roster.length,
          alive: aliveCount,
          readyCount: this._readyUids.size,
          readyUids: this.phase === "role_reveal" ? Array.from(this._readyUids) : [],
          nightDoneCount,
          votedCount: votedUids.length,
          votedUids
        },
        timer: stableTimer,
        dawnSummary: this.phase === "dawn_report" ? this.dawnSummary : null,
        voteResult: this.phase === "vote_result" ? this.voteResult : null,
        gameOverData: this.phase === "game_over" ? this.gameOverData : null
      };
    }

    buildSanitizedDisplayPayload() {
      const pub = this.buildSanitizedPublicState();
      return {
        ...pub,
        playerUrl: this.room.playerUrl,
        showQrOnTv: Boolean(this.config.showQrOnTv),
        remainingSeconds: this.timer.remainingSeconds
      };
    }

    /**
     * بناء حالة عرض التلفزيون المعقّمة 100% لبثها إلى /tvSessions/{code}
     * (صفر تسريب: لا تحتوي أبداً على أدوار الأحياء أو شركاء المافيا أو هدف الطبيب أو نتائج المحقق)
     */
    buildTvDisplayState() {
      const pub = this.buildSanitizedPublicState();
      const phase = String(this.phase || "setup");
      let screen = "mafia-lobby";
      if (phase === "setup" || phase === "role_reveal") screen = "mafia-lobby";
      else if (phase === "night") screen = "mafia-night";
      else if (phase === "dawn_report" || phase === "hunter_revenge") screen = "mafia-morning";
      else if (phase === "day_discussion") screen = "mafia-day";
      else if (phase === "day_voting" || phase === "vote_result") screen = "mafia-voting";
      else if (phase === "game_over") screen = "mafia-winner";

      const playerCount = pub.playersRoster.length;
      const rolesSummary = buildActiveRolesSummary(this.config, Math.max(4, playerCount));
      const readySet = new Set(pub.progressCounts.readyUids || []);
      const votedSet = new Set(pub.progressCounts.votedUids || []);

      // حساب أصوات التصويت المباشرة أثناء التصويت (الأرقام الإجمالية فقط دون تسريب أي أدوار سرية)
      const liveVotesByUid = {};
      let liveSkipVotes = 0;
      let totalVotesCast = 0;
      if (phase === "day_voting") {
        const aliveList = this.players.filter((p) => p.alive);
        const aliveSet = new Set(aliveList.map((p) => p.uid));
        aliveList.forEach((voter) => {
          const v = this._dayVotes && this._dayVotes[voter.uid];
          if (!v || Number(v.roundNumber) !== Number(this.roundNumber) || typeof v.targetUid !== "string") return;
          const weight = this._revealedMayorUid && voter.uid === this._revealedMayorUid ? 2 : 1;
          if (v.targetUid === "SKIP") {
            liveSkipVotes += weight;
            totalVotesCast += weight;
          } else if (v.targetUid !== voter.uid && aliveSet.has(v.targetUid)) {
            liveVotesByUid[v.targetUid] = (liveVotesByUid[v.targetUid] || 0) + weight;
            totalVotesCast += weight;
          }
        });
      } else if (phase === "vote_result" && this.voteResult) {
        (this.voteResult.tally || []).forEach((t) => {
          liveVotesByUid[t.uid] = Number(t.votes) || 0;
          totalVotesCast += Number(t.votes) || 0;
        });
        liveSkipVotes = Number(this.voteResult.skipVotes) || 0;
        totalVotesCast += liveSkipVotes;
      }

      const playersForTv =
        screen === "mafia-winner" && this.gameOverData && Array.isArray(this.gameOverData.players)
          ? this.gameOverData.players.map((p, idx) => ({
              uid: p.uid,
              name: p.name,
              avatar: p.avatar || "👤",
              color: p.color || getPlayerColor(p.uid, idx),
              alive: Boolean(p.alive),
              role: p.role,
              roleLabel: p.roleLabel,
              roleIcon: p.roleIcon,
              team: p.team,
              won: Boolean(p.won),
              eliminatedAtRound: p.eliminatedAtRound || null
            }))
          : pub.playersRoster.map((p) => {
              const alive = Boolean(p.alive);
              const isMayor = Boolean(p.isRevealedMayor);
              const canShowRole =
                (!alive && p.revealedRole && typeof p.revealedRole === "object") ||
                (isMayor && p.revealedRole && p.revealedRole.role === "mayor");
              return {
                uid: p.uid,
                name: p.name,
                avatar: p.avatar || "👤",
                color: p.color || "#38bdf8",
                alive,
                isRevealedMayor: isMayor,
                isSilenced: Boolean(p.isSilenced && alive),
                isReady: phase === "role_reveal" ? readySet.has(p.uid) : false,
                hasVoted: phase === "day_voting" ? votedSet.has(p.uid) : false,
                votes: liveVotesByUid[p.uid] || 0,
                eliminatedAtRound: p.eliminatedAtRound || null,
                revealedRole: canShowRole ? { ...p.revealedRole } : null
              };
            });

      const payload = {
        subPhase: phase,
        roundNumber: Number(this.roundNumber) || 0,
        roomActive: Boolean(this.room.active),
        roomCode: this.room.code || "",
        playerUrl: this.room.playerUrl || "",
        showQrOnTv: Boolean(this.config.showQrOnTv),
        revealRoleOnDeath: Boolean(this.config.revealRoleOnDeath),
        rolesSummaryText: rolesSummary.summaryText,
        rolesBreakdown: rolesSummary.items,
        players: playersForTv,
        progressCounts: {
          total: pub.progressCounts.total,
          alive: pub.progressCounts.alive,
          readyCount: pub.progressCounts.readyCount,
          nightDoneCount: pub.progressCounts.nightDoneCount,
          votedCount: pub.progressCounts.votedCount
        },
        timer: pub.timer,
        mayorAnnouncement: this.mayorAnnouncement ? { message: this.mayorAnnouncement.message } : null,
        silencedPlayer: pub.silencedPlayer || null,
        currentScenario: pub.currentScenario || null,
        nightCues: screen === "mafia-night" ? buildNightNarratorCues(this.config, Math.max(4, playerCount)) : null,
        hunterRevenge: phase === "hunter_revenge" && this.hunterRevenge ? { ...this.hunterRevenge } : null,
        dawnSummary:
          phase === "dawn_report" && this.dawnSummary
            ? {
                roundNumber: this.dawnSummary.roundNumber,
                saved: Boolean(this.dawnSummary.saved),
                bodyguardSacrificed: Boolean(this.dawnSummary.bodyguardSacrificed),
                eliminated: this.dawnSummary.eliminated ? { ...this.dawnSummary.eliminated } : null,
                eliminatedList: Array.isArray(this.dawnSummary.eliminatedList)
                  ? this.dawnSummary.eliminatedList.map((e) => ({
                      uid: e.uid,
                      name: e.name,
                      cause: e.cause,
                      revealedRole: e.revealedRole ? { ...e.revealedRole } : null
                    }))
                  : [],
                silenced: this.dawnSummary.silenced ? { ...this.dawnSummary.silenced } : null,
                hunterShot: this.dawnSummary.hunterShot ? { ...this.dawnSummary.hunterShot } : null,
                scenario: this.dawnSummary.scenario ? { ...this.dawnSummary.scenario } : null,
                headline: this.dawnSummary.headline || "",
                subtitle: this.dawnSummary.subtitle || ""
              }
            : null,
        votingState:
          screen === "mafia-voting"
            ? {
                isResult: phase === "vote_result",
                skipVotes: liveSkipVotes,
                totalVotesCast,
                votedCount: pub.progressCounts.votedCount,
                aliveCount: pub.progressCounts.alive,
                result:
                  phase === "vote_result" && this.voteResult
                    ? {
                        outcome: this.voteResult.outcome,
                        headline: this.voteResult.headline || "",
                        subtitle: this.voteResult.subtitle || "",
                        eliminated: this.voteResult.eliminated ? { ...this.voteResult.eliminated } : null,
                        hunterShot: this.voteResult.hunterShot ? { ...this.voteResult.hunterShot } : null,
                        skipVotes: Number(this.voteResult.skipVotes) || 0
                      }
                    : null
              }
            : null,
        winnerData:
          screen === "mafia-winner" && this.gameOverData
            ? {
                winnerFaction: this.gameOverData.winnerFaction,
                title: this.gameOverData.title || "",
                subtitle: this.gameOverData.subtitle || "",
                closingEventText: this.gameOverData.closingEventText || "",
                nightsPlayed: Number(this.gameOverData.nightsPlayed) || 1,
                highlights: this.gameOverData.highlights ? { ...this.gameOverData.highlights } : {}
              }
            : null
      };

      return {
        gameId: "mafia",
        screen,
        status: phase === "setup" ? "paired" : "playing",
        payload
      };
    }

    publishTvSessionState({ force = false } = {}) {
      const tvSync = window.TaaleelahTvSync;
      if (!tvSync || typeof tvSync.isPaired !== "function" || !tvSync.isPaired()) return false;
      if (force) {
        tvSync._lastDisplaySig = "";
      }
      const nextState = this.buildTvDisplayState();
      return tvSync.publishDisplayState(nextState);
    }

    _syncDisplayAndFirebase() {
      if (this.room.active && window.SeenJeemMafiaSync) {
        window.SeenJeemMafiaSync.publishPublicState(this.buildSanitizedPublicState()).catch(() => {});
      }
      this.publishTvSessionState();
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.broadcastTV === "function") {
        window.SeenJeemHostBridge.broadcastTV();
      }
    }

    /* =========================================================
       التفاعل مع الأزرار ورسم واجهة الراوي الآلي (بدون أي أسرار!)
       ========================================================= */
    _handleBodyClick(e) {
      const btn = e.target.closest("button");
      if (!btn) return;
      const act = btn.dataset.mafiaAct;
      if (!act) return;

      switch (act) {
        case "create-room":
          this.openWirelessRoom();
          break;
        case "close-room":
          this.closeWirelessRoom();
          break;
        case "toggle-lock":
          this.room.joinLocked = !this.room.joinLocked;
          if (window.SeenJeemMafiaSync) window.SeenJeemMafiaSync.setJoinLocked(this.room.joinLocked);
          this._render();
          this._syncDisplayAndFirebase();
          break;
        case "toggle-tv-qr":
          this.config.showQrOnTv = !this.config.showQrOnTv;
          this._render();
          this._syncDisplayAndFirebase();
          break;
        case "copy-url":
          if (this.room.playerUrl) {
            navigator.clipboard?.writeText(this.room.playerUrl).then(() => this._toast("📋 تم نسخ رابط انضمام لاعبي المافيا", "success"));
          }
          break;
        case "set-vip": {
          const uid = btn.dataset.uid;
          if (uid) {
            this.room.vipUid = uid;
            if (window.SeenJeemMafiaSync) {
              window.SeenJeemMafiaSync.setVipMeta({ vipUid: uid, vipEnabled: this.config.vipEnabled });
            }
            this._toast("👑 تم تعيين اللاعب الأول (VIP) للتحكم بالجلسة", "success");
            this._render();
            this._syncDisplayAndFirebase();
          }
          break;
        }
        case "kick-player": {
          const uid = btn.dataset.uid;
          if (uid && window.SeenJeemMafiaSync) {
            window.SeenJeemMafiaSync.kickPlayer(uid).then(() => {
              this._toast("🚫 تم طرد اللاعب من الغرفة", "info");
            });
          }
          break;
        }
        case "toggle-rule": {
          const key = btn.dataset.key;
          if (key && key in this.config) {
            this.config[key] = !this.config[key];
            if (key === "vipEnabled" && this.room.active && window.SeenJeemMafiaSync) {
              window.SeenJeemMafiaSync.setVipMeta({ vipEnabled: this.config.vipEnabled });
            }
            this._render();
            this._syncDisplayAndFirebase();
          }
          break;
        }
        case "toggle-rules-guide":
          this.rulesGuideOpen = !this.rulesGuideOpen;
          this._render();
          break;
        case "set-mafia-count": {
          const val = btn.dataset.val;
          if (val === "auto") {
            this.config.mafiaCountMode = "auto";
          } else {
            this.config.mafiaCountMode = "manual";
            this.config.mafiaCount = Math.max(1, Number(val) || 1);
          }
          this._render();
          this._syncDisplayAndFirebase();
          break;
        }
        case "set-timer": {
          const field = btn.dataset.field;
          const val = Number(btn.dataset.val);
          if (field && Number.isFinite(val)) {
            this.config[field] = val;
            this._render();
            this._syncDisplayAndFirebase();
          }
          break;
        }
        case "start-game":
          this.startGame();
          break;
        case "start-night-1":
          this.startNightPhase(1);
          break;
        case "resolve-night-now":
          this.resolveNightPhase();
          break;
        case "skip-hunter-revenge":
          this.resolveHunterRevenge(null);
          break;
        case "start-discussion":
          this.startDiscussionPhase();
          break;
        case "start-voting":
          this.startVotingPhase();
          break;
        case "resolve-voting-now":
          this.resolveDayVotingPhase();
          break;
        case "next-night":
          this.startNightPhase(this.roundNumber + 1);
          break;
        case "new-round":
          this.returnToLobbyForNewRound();
          break;
        case "result-card":
          if (this.gameOverData && window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openMafiaResultCard === "function") {
            window.SeenJeemHostBridge.openMafiaResultCard(this.gameOverData);
          }
          break;
        case "resume-timer":
          this.resumePausedTimer();
          break;
        case "dismiss-resume-notice":
          this._resumeRoomNotice = null;
          this._render();
          break;
        case "exit-home":
          this.close();
          break;
        default:
          break;
      }
    }

    _getQrSvg() {
      if (!this.room.playerUrl || !window.SeenJeemQR) return "";
      if (this._qrCacheUrl !== this.room.playerUrl) {
        this._qrCacheUrl = this.room.playerUrl;
        try {
          this._qrCacheSvg = window.SeenJeemQR.toSVG(this.room.playerUrl, {
            size: 196,
            margin: 3,
            ariaLabel: `رمز QR لغرفة المافيا ${this.room.code}`
          });
        } catch (_err) {
          this._qrCacheSvg = "";
        }
      }
      return this._qrCacheSvg;
    }

    _render() {
      if (!this.body || !this.isOpenFlag) return;
      const prevScrollTop = this.body.scrollTop || 0;
      const samePhase = this._lastRenderedPhase === this.phase;

      if (this.phase === "setup") this.body.innerHTML = this._renderSetupHtml();
      else if (this.phase === "role_reveal") this.body.innerHTML = this._renderRoleRevealHtml();
      else if (this.phase === "night") this.body.innerHTML = this._renderNightHtml();
      else if (this.phase === "hunter_revenge") this.body.innerHTML = this._renderHunterRevengeHtml();
      else if (this.phase === "dawn_report") this.body.innerHTML = this._renderDawnHtml();
      else if (this.phase === "day_discussion") this.body.innerHTML = this._renderDiscussionHtml();
      else if (this.phase === "day_voting") this.body.innerHTML = this._renderVotingHtml();
      else if (this.phase === "vote_result") this.body.innerHTML = this._renderVoteResultHtml();
      else if (this.phase === "game_over") this.body.innerHTML = this._renderGameOverHtml();

      const targetScrollTop = samePhase ? prevScrollTop : 0;
      this.body.scrollTop = targetScrollTop;
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          if (this.body) this.body.scrollTop = targetScrollTop;
        });
      }
      this._lastRenderedPhase = this.phase;

      if (window.TaaleelahTvSync && typeof window.TaaleelahTvSync._updateCastTriggerButtons === "function") {
        window.TaaleelahTvSync._updateCastTriggerButtons();
      }
      if (this.isOpenFlag) {
        if (this.phase === "game_over") {
          this._clearPersistedSession();
        } else if (this.phase !== "setup") {
          this._persistSession();
        }
      }
    }

    _renderResumeNoticeHtml() {
      if (!this._resumeRoomNotice || !this._resumeRoomNotice.text) return "";
      const typeClass =
        this._resumeRoomNotice.type === "success"
          ? " is-success"
          : this._resumeRoomNotice.type === "warning"
            ? " is-warning"
            : "";
      return `
        <div class="mafia-resume-notice${typeClass}" role="status">
          <span>${escapeHtml(this._resumeRoomNotice.text)}</span>
          <button type="button" class="btn btn-ghost btn-xxs" data-mafia-act="dismiss-resume-notice" aria-label="إخفاء التنبيه">✕</button>
        </div>
      `;
    }

    _renderPausedTimerButtonHtml() {
      if (!this.timer || this.timer.status !== "paused" || !(this.timer.remainingSeconds > 0)) return "";
      return `
        <button type="button" class="btn btn-primary btn-md" data-mafia-act="resume-timer">
          ▶️ استئناف المؤقّت (${formatTime(this.timer.remainingSeconds)})
        </button>
      `;
    }

    _renderScenarioCardHtml(sc) {
      if (!sc || (!sc.title && !sc.text)) return "";
      return `
        <div class="mafia-narrator-scenario-card">
          <div class="mafia-narrator-scenario-head">🎙️ <strong>${escapeHtml(sc.title || "الراوي الآلي")}</strong></div>
          ${sc.text ? `<p class="mafia-narrator-scenario-text">${escapeHtml(sc.text)}</p>` : ""}
        </div>
      `;
    }

    _renderSilencedBannerHtml() {
      if (!this._silencedUid) return "";
      const sp = this.players.find((p) => p.uid === this._silencedUid && p.alive);
      if (!sp) return "";
      return `<div class="mafia-silenced-banner">🤐 اللاعب <strong>${escapeHtml(sp.name)}</strong> مكمّم اليوم — ممنوع من الكلام في النقاش، ومسموح له بالتصويت فقط!</div>`;
    }

    _renderHunterRevengeHtml() {
      const hr = this.hunterRevenge || { hunterName: "الصياد" };
      return `
        <div class="mafia-stage mafia-center-stage is-dawn-theme">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-phase-pill is-elim">🏹 رصاصة الصياد الأخيرة!</div>
          <div class="mafia-dawn-hero is-elim">
            <div class="mafia-dawn-icon">🏹</div>
            <h2 class="mafia-big-title">تم إقصاء الصياد (${escapeHtml(hr.hunterName)})!</h2>
            <p class="mafia-big-sub">أمام ${escapeHtml(hr.hunterName)} الآن 15 ثانية على هاتفه لاختيار لاعب واحد يأخذه معه خارج اللعبة فوراً!</p>
          </div>
          <div id="mafia-live-timer" class="mafia-giant-timer danger">${formatTime(this.timer.remainingSeconds)}</div>
          <div class="mafia-host-actions">
            ${this._renderPausedTimerButtonHtml()}
            <button type="button" class="btn btn-secondary btn-md" data-mafia-act="skip-hunter-revenge">
              ⏭️ تخطي رصاصة الصياد ومتابعة الجولة
            </button>
          </div>
        </div>
      `;
    }

    _renderSetupHtml() {
      const lobby = this._getOrderedLobbyPlayers();
      const count = lobby.length;
      const canStart = this.room.active && count >= 4 && count <= 16;
      const maxMafia = getMaxAllowedMafia(Math.max(4, count));
      const effectiveMafia =
        this.config.mafiaCountMode === "manual"
          ? Math.min(maxMafia, Math.max(1, this.config.mafiaCount))
          : getDefaultMafiaCount(Math.max(4, count));
      const jesterAllowed = count >= 6;
      const bodyguardAllowed = count >= 6;
      const mayorAllowed = count >= 6;
      const fbReady = Boolean(window.SeenJeemMafiaSync && window.SeenJeemMafiaSync.isConfigured());
      const activeRoles = getActiveRolesForGuide(this.config, Math.max(4, count));

      return `
        <div class="mafia-stage mafia-setup-stage">
          <div class="mafia-intro-banner">
            <div>
              <strong>🎭 وضع الراوي الآلي (بدون مشرف بشري!)</strong>
              <p>الجميع يلعب من هواتفهم بسرية تامة، وهذه الشاشة تدير الليل والنهار والتصويت دون كشف أي دور سري.</p>
            </div>
            <div class="mafia-intro-actions">
              <span class="mafia-ideal-badge">👥 4–16 لاعباً • المثالي 5+</span>
              <button type="button" class="btn btn-gold-outline btn-xs" data-mafia-act="toggle-rules-guide">
                📖 شرح الأدوار والقواعد
              </button>
            </div>
          </div>

          ${
            this.rulesGuideOpen
              ? `
                <section class="bank-section mafia-rules-guide-panel">
                  <div class="bank-section-header">
                    <h3 class="bank-section-title">📖 دليل الأدوار النشطة والقواعد السريعة</h3>
                    <button type="button" class="btn btn-ghost btn-xxs" data-mafia-act="toggle-rules-guide">✕ إغلاق</button>
                  </div>
                  <div class="mafia-guide-roles-grid">
                    ${activeRoles
                      .map(
                        (r) => `
                      <div class="mafia-guide-role-card team-${escapeHtml(r.team)}">
                        <div class="mafia-guide-role-head">
                          <span>${escapeHtml(r.icon)} <strong>${escapeHtml(r.label)}</strong></span>
                          <span class="mafia-guide-team-pill">${r.team === "mafia" ? "فريق المافيا" : r.team === "jester" || r.team === "neutral" ? "فريق مستقل" : "فريق المواطنين"}</span>
                        </div>
                        <p>${escapeHtml(r.description)}</p>
                      </div>
                    `
                      )
                      .join("")}
                  </div>
                  <div class="mafia-guide-summary">
                    <span>🌙 <strong>الليل:</strong> الجميع يتفاعل من هواتفهم معاً للحفاظ على السرية.</span>
                    <span>☀️ <strong>النهار:</strong> نقاش مفتوح ثم تصويت سري لإقصاء المشتبه به.</span>
                    <span>🏆 <strong>الفوز:</strong> يفوز المواطنون بإقصاء كل المافيا، وتفوز المافيا عند التساوي في العدد.</span>
                  </div>
                </section>
              `
              : ""
          }

          <!-- 1) قسم الغرفة اللاسلكية والـ QR -->
          <section class="bank-section mafia-room-section">
            <div class="bank-section-header">
              <h3 class="bank-section-title">📡 غرفة المافيا اللاسلكية</h3>
              <span class="bank-count-pill">${this.room.active ? `🟢 الغرفة نشطة (${count} لاعب)` : "⚪ لم تُفتح غرفة بعد"}</span>
            </div>

            ${
              !this.room.active
                ? `
                  <div class="mafia-open-room-box">
                    <p>${fbReady ? "افتح غرفة لعب فورية ليمسح اللاعبون رمز QR بهواتفهم وينضمّوا مباشرة." : "⚠️ خدمة اللعب عبر الهواتف غير متاحة حالياً — تأكد من الاتصال بالإنترنت."}</p>
                    <button type="button" class="btn btn-primary btn-lg" data-mafia-act="create-room" ${!fbReady ? "disabled" : ""}>
                      🎭 فتح غرفة المافيا وإنشاء QR Code
                    </button>
                  </div>
                `
                : `
                  <div class="mafia-lobby-grid">
                    <div class="mafia-qr-panel">
                      <div class="mafia-qr-svg">${this._getQrSvg()}</div>
                      <div class="mafia-room-code-big">رمز الغرفة: <strong>${escapeHtml(this.room.code)}</strong></div>
                      <div class="mafia-qr-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-mafia-act="copy-url">📋 نسخ رابط اللاعبين</button>
                        <a href="${escapeHtml(this.room.playerUrl)}" target="_blank" rel="noopener" class="btn btn-ghost btn-xs">↗️ فتح شاشة لاعب</a>
                        <button type="button" class="btn btn-gold-outline btn-xs" data-mafia-act="toggle-tv-qr">
                          ${this.config.showQrOnTv ? "📺 إخفاء QR من التلفزيون" : "📺 إظهار QR على التلفزيون"}
                        </button>
                      </div>
                      <div class="mafia-qr-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-mafia-act="toggle-lock">
                          ${this.room.joinLocked ? "🔒 الانضمام مقفل (فتح)" : "🔓 قفل الانضمام"}
                        </button>
                        <button type="button" class="btn btn-danger-outline btn-xs" data-mafia-act="close-room">🔴 إغلاق الغرفة</button>
                      </div>
                    </div>

                    <div class="mafia-players-panel">
                      <div class="mafia-sub-head">
                        <strong>اللاعبون المنضمون (${count} / 16)</strong>
                        <span class="mafia-count-hint">${count < 4 ? `متبقي ${4 - count} على الأقل للبدء` : count === 4 ? "جاهز للبدء (المثالي 5+)" : "✅ عدد ممتاز للبدء!"}</span>
                      </div>
                      ${
                        count === 0
                          ? `<div class="empty-inline-note">بانتظار مسح رمز QR من هواتف اللاعبين...</div>`
                          : `<div class="mafia-lobby-list">
                              ${lobby
                                .map((p) => {
                                  const isVip = this.room.vipUid === p.uid;
                                  return `
                                    <div class="mafia-lobby-player${isVip ? " is-vip" : ""}">
                                      <span class="mafia-player-name">${escapeHtml(p.avatar || "👤")} ${escapeHtml(p.name)} ${isVip ? `<span class="mafia-vip-tag">👑 VIP</span>` : ""}</span>
                                      <div class="mafia-player-tools">
                                        ${!isVip ? `<button type="button" class="btn btn-ghost btn-xxs" data-mafia-act="set-vip" data-uid="${escapeHtml(p.uid)}" title="تعيين كمتحكم VIP">👑 VIP</button>` : ""}
                                        <button type="button" class="btn btn-danger-outline btn-xxs" data-mafia-act="kick-player" data-uid="${escapeHtml(p.uid)}" title="طرد اللاعب">🚫 طرد</button>
                                      </div>
                                    </div>
                                  `;
                                })
                                .join("")}
                            </div>`
                      }
                    </div>
                  </div>
                `
            }
          </section>

          <!-- 2) إعدادات الأدوار والقواعد والمؤقتات -->
          <section class="bank-section mafia-config-section">
            <div class="bank-section-header">
              <h3 class="bank-section-title">⚙️ توزيع الأدوار وقواعد الجلسة</h3>
              <span class="bank-count-pill">🕵️ ${effectiveMafia} مافيا${this.config.godfatherEnabled ? " • 🎩 عرّاب" : ""}${this.config.silencerEnabled ? " • 🤐 كاتم" : ""}${this.config.framerEnabled ? " • 🎭 مزوّر" : ""}${this.config.doctorEnabled ? " • 🩺 طبيب" : ""}${this.config.detectiveEnabled ? " • 🔍 محقق" : ""}${this.config.jesterEnabled && jesterAllowed ? " • 🃏 مهرج" : ""}${this.config.bodyguardEnabled && bodyguardAllowed ? " • 🛡️ حارس" : ""}${this.config.mayorEnabled && mayorAllowed ? " • 🎖️ عمدة" : ""}${this.config.hunterEnabled ? " • 🏹 صياد" : ""}${this.config.lookoutEnabled ? " • 👁️ مراقب" : ""}${this.config.mediumEnabled ? " • 🔮 شاهد" : ""}${this.config.serialKillerEnabled ? " • 🔪 قاتل متسلسل" : ""}</span>
            </div>

            <div class="mafia-config-grid">
              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">🕵️ عدد أفراد المافيا:</span>
                <div class="tactical-pills-row">
                  <button type="button" class="tactical-opt-btn${this.config.mafiaCountMode === "auto" ? " active" : ""}" data-mafia-act="set-mafia-count" data-val="auto">تلقائي (${getDefaultMafiaCount(Math.max(4, count))})</button>
                  ${[1, 2, 3].filter((n) => n <= Math.max(2, maxMafia)).map((n) => `
                    <button type="button" class="tactical-opt-btn${this.config.mafiaCountMode === "manual" && this.config.mafiaCount === n ? " active" : ""}" data-mafia-act="set-mafia-count" data-val="${n}" ${n > maxMafia ? "disabled" : ""}>${n}</button>
                  `).join("")}
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">🎭 الأدوار الأساسية الخاصة:</span>
                <div class="tactical-pills-row">
                  <button type="button" class="tactical-opt-btn${this.config.doctorEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="doctorEnabled">🩺 الطبيب</button>
                  <button type="button" class="tactical-opt-btn${this.config.detectiveEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="detectiveEnabled">🔍 المحقق</button>
                  <button type="button" class="tactical-opt-btn${this.config.jesterEnabled && jesterAllowed ? " active" : ""}" data-mafia-act="toggle-rule" data-key="jesterEnabled" ${!jesterAllowed ? "disabled title='يُتاح عند 6 لاعبين فأكثر'" : ""}>🃏 المهرج (6+)</button>
                  <button type="button" class="tactical-opt-btn${this.config.bodyguardEnabled && bodyguardAllowed ? " active" : ""}" data-mafia-act="toggle-rule" data-key="bodyguardEnabled" ${!bodyguardAllowed ? "disabled title='يُتاح عند 6 لاعبين فأكثر'" : ""}>🛡️ الحارس (6+)</button>
                  <button type="button" class="tactical-opt-btn${this.config.mayorEnabled && mayorAllowed ? " active" : ""}" data-mafia-act="toggle-rule" data-key="mayorEnabled" ${!mayorAllowed ? "disabled title='يُتاح عند 6 لاعبين فأكثر'" : ""}>🎖️ العمدة (6+)</button>
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">✨ الأدوار المتقدمة الجديدة (تفعيل / تعطيل):</span>
                <div class="tactical-pills-row">
                  <button type="button" class="tactical-opt-btn${this.config.godfatherEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="godfatherEnabled" title="فريق المافيا — يظهر للمحقق كمواطن بريء">🎩 العرّاب (مافيا)</button>
                  <button type="button" class="tactical-opt-btn${this.config.silencerEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="silencerEnabled" title="فريق المافيا — يكمّم لاعباً طوال النهار التالي">🤐 الكاتم (مافيا)</button>
                  <button type="button" class="tactical-opt-btn${this.config.framerEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="framerEnabled" title="فريق المافيا — يزوّر هوية بريء أمام المحقق نفس الليلة">🎭 المزوّر (مافيا)</button>
                  <button type="button" class="tactical-opt-btn${this.config.hunterEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="hunterEnabled" title="المواطنون — يطلق رصاصة أخيرة خلال 15 ثانية لحظة إقصائه">🏹 الصياد</button>
                  <button type="button" class="tactical-opt-btn${this.config.lookoutEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="lookoutEnabled" title="المواطنون — يرى أسماء من زاروا لاعباً معيناً ليلاً">👁️ المراقب</button>
                  <button type="button" class="tactical-opt-btn${this.config.mediumEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="mediumEnabled" title="المواطنون — يكشف سراً دور لاعب مُقصى مرة واحدة بالجلسة">🔮 الشاهد الخفي</button>
                  <button type="button" class="tactical-opt-btn${this.config.serialKillerEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="serialKillerEnabled" title="فريق مستقل — يقتل هدفاً مستقلاً كل ليلة ويفوز وحده">🔪 القاتل المتسلسل</button>
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">📜 قواعد اللعب والتحكم:</span>
                <div class="tactical-pills-row">
                  <button type="button" class="tactical-opt-btn${this.config.revealRoleOnDeath ? " active" : ""}" data-mafia-act="toggle-rule" data-key="revealRoleOnDeath">👁️ كشف الدور عند الإقصاء</button>
                  <button type="button" class="tactical-opt-btn${this.config.noConsecutiveProtect ? " active" : ""}" data-mafia-act="toggle-rule" data-key="noConsecutiveProtect">🩺 منع حماية نفس الشخص مرتين متتاليتين</button>
                  <button type="button" class="tactical-opt-btn${this.config.vipEnabled ? " active" : ""}" data-mafia-act="toggle-rule" data-key="vipEnabled">👑 تحكم اللاعب الأول (VIP)</button>
                </div>
              </div>

              <div class="mafia-cfg-card">
                <span class="mafia-cfg-label">⏱️ المؤقتات:</span>
                <div class="mafia-timers-row">
                  <div class="mafia-timer-group">
                    <small>🌙 الليل:</small>
                    ${[30, 45, 60].map((s) => `<button type="button" class="tactical-opt-btn${this.config.nightSeconds === s ? " active" : ""}" data-mafia-act="set-timer" data-field="nightSeconds" data-val="${s}">${s}ث</button>`).join("")}
                  </div>
                  <div class="mafia-timer-group">
                    <small>💬 النقاش:</small>
                    ${[90, 120, 180, 0].map((s) => `<button type="button" class="tactical-opt-btn${this.config.discussionSeconds === s ? " active" : ""}" data-mafia-act="set-timer" data-field="discussionSeconds" data-val="${s}">${s === 0 ? "معطّل" : `${s}ث`}</button>`).join("")}
                  </div>
                  <div class="mafia-timer-group">
                    <small>🗳️ التصويت:</small>
                    ${[45, 60].map((s) => `<button type="button" class="tactical-opt-btn${this.config.voteSeconds === s ? " active" : ""}" data-mafia-act="set-timer" data-field="voteSeconds" data-val="${s}">${s}ث</button>`).join("")}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div class="mafia-setup-footer">
            <button type="button" class="btn btn-primary btn-lg mafia-start-btn" data-mafia-act="start-game" ${!canStart ? "disabled" : ""}>
              🎭 بدء الجلسة وتوزيع الأدوار السرية (${count} لاعب)
            </button>
          </div>
        </div>
      `;
    }

    _renderRoleRevealHtml() {
      const ready = this._readyUids;
      return `
        <div class="mafia-stage mafia-center-stage">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-phase-pill">🔐 المرحلة 1: توزيع الأدوار السرية</div>
          <h2 class="mafia-big-title">تفقدوا هواتفكم لمعرفة أدواركم سراً!</h2>
          <p class="mafia-big-sub">اضغط مع الاستمرار على بطاقتك في هاتفك لكشف دورك، ثم اضغط «✅ فهمت دوري — جاهز».</p>
          <div class="mafia-progress-counter">${ready.size} / ${this.players.length} جاهزين</div>
          <div class="mafia-status-chips">
            ${this.players
              .map(
                (p) => `
              <div class="mafia-status-chip${ready.has(p.uid) ? " is-done" : ""}">
                <span>${ready.has(p.uid) ? "✅" : "⏳"}</span>
                <span>${escapeHtml(p.name)}</span>
              </div>
            `
              )
              .join("")}
          </div>
          <div class="mafia-host-actions">
            <button type="button" class="btn btn-primary btn-lg" data-mafia-act="start-night-1">
              🌙 بدء الليلة الأولى الآن
            </button>
          </div>
        </div>
      `;
    }

    _renderNightHtml() {
      const alive = this.players.filter((p) => p.alive);
      const doneCount = this._countCompletedNightActions();
      return `
        <div class="mafia-stage mafia-center-stage is-night-theme">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-moon-orb" aria-hidden="true">🌙</div>
          <div class="mafia-phase-pill is-night">🌙 الليلة رقم ${this.roundNumber}</div>
          <h2 class="mafia-big-title">الليلة رقم ${this.roundNumber} — أغمضوا أعينكم وانظروا لهواتفكم</h2>
          ${this._renderScenarioCardHtml(this.currentScenario)}
          <p class="mafia-big-sub">الجميع يُرسل اختياره في وقت واحد للحفاظ على سرية الأدوار (التمويه الذكي).</p>
          <div id="mafia-live-timer" class="mafia-giant-timer${this.timer.remainingSeconds <= 10 ? " danger" : ""}">${formatTime(this.timer.remainingSeconds)}</div>
          <div class="mafia-progress-counter">🔒 ${doneCount} / ${alive.length} أكملوا إجراء الليل</div>
          <div class="mafia-host-actions">
            ${this._renderPausedTimerButtonHtml()}
            <button type="button" class="btn btn-secondary btn-md" data-mafia-act="resolve-night-now">
              ☀️ إنهاء الليل وإعلان الفجر الآن
            </button>
          </div>
        </div>
      `;
    }

    _renderDawnHtml() {
      const ds = this.dawnSummary || {};
      const hunterBanner =
        ds.hunterShot && ds.hunterShot.message
          ? `<div class="mafia-mayor-banner is-hunter-shot">${escapeHtml(ds.hunterShot.message)}</div>`
          : "";
      return `
        <div class="mafia-stage mafia-center-stage is-dawn-theme">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-phase-pill is-dawn">☀️ فجر اليوم رقم ${this.roundNumber}</div>
          ${this._renderScenarioCardHtml(ds.scenario || this.currentScenario)}
          <div class="mafia-dawn-hero${ds.saved ? " is-saved" : ds.eliminated ? " is-elim" : ""}">
            <div class="mafia-dawn-icon">${ds.saved ? "🩺✨" : ds.bodyguardSacrificed ? "🛡️" : ds.eliminated ? "💀" : "☀️"}</div>
            <h2 class="mafia-big-title">${escapeHtml(ds.headline || "أشرقت الشمس على المدينة!")}</h2>
            <p class="mafia-big-sub">${escapeHtml(ds.subtitle || "")}</p>
          </div>
          ${hunterBanner}
          ${this._renderSilencedBannerHtml()}
          ${this._renderRosterOverviewHtml()}
          <div class="mafia-host-actions">
            <button type="button" class="btn btn-primary btn-lg" data-mafia-act="start-discussion">
              💬 بدء نقاش النهار
            </button>
            <button type="button" class="btn btn-gold-outline btn-md" data-mafia-act="start-voting">
              🗳️ فتح التصويت مباشرة
            </button>
          </div>
        </div>
      `;
    }

    _renderDiscussionHtml() {
      const isUnl = this.timer.status === "unlimited";
      const mayorBanner = this.mayorAnnouncement
        ? `<div class="mafia-mayor-banner">${escapeHtml(this.mayorAnnouncement.message || "")}</div>`
        : "";
      return `
        <div class="mafia-stage mafia-center-stage is-day-theme">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-phase-pill is-day">💬 نقاش النهار — اليوم ${this.roundNumber}</div>
          ${mayorBanner}
          ${this._renderSilencedBannerHtml()}
          ${this._renderScenarioCardHtml(this.currentScenario)}
          <h2 class="mafia-big-title">من تشتبهون أنه من المافيا؟</h2>
          <div id="mafia-live-timer" class="mafia-giant-timer${!isUnl && this.timer.remainingSeconds <= 10 ? " danger" : ""}">${isUnl ? "∞" : formatTime(this.timer.remainingSeconds)}</div>
          ${this._renderRosterOverviewHtml()}
          <div class="mafia-host-actions">
            ${this._renderPausedTimerButtonHtml()}
            <button type="button" class="btn btn-primary btn-lg" data-mafia-act="start-voting">
              🗳️ الانتقال إلى التصويت السري
            </button>
          </div>
        </div>
      `;
    }

    _renderVotingHtml() {
      const alive = this.players.filter((p) => p.alive);
      const votedSet = new Set(this._getVotedAliveUids());
      const mayorBanner = this.mayorAnnouncement
        ? `<div class="mafia-mayor-banner">${escapeHtml(this.mayorAnnouncement.message || "")}</div>`
        : "";
      return `
        <div class="mafia-stage mafia-center-stage is-day-theme">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-phase-pill is-vote">🗳️ تصويت النهار السري — اليوم ${this.roundNumber}</div>
          ${mayorBanner}
          ${this._renderSilencedBannerHtml()}
          <h2 class="mafia-big-title">صوّتوا سراً من هواتفكم!</h2>
          <div id="mafia-live-timer" class="mafia-giant-timer${this.timer.remainingSeconds <= 10 ? " danger" : ""}">${formatTime(this.timer.remainingSeconds)}</div>
          <div class="mafia-progress-counter">${votedSet.size} / ${alive.length} صوّتوا</div>
          <div class="mafia-status-chips">
            ${alive
              .map(
                (p) => `
              <div class="mafia-status-chip${votedSet.has(p.uid) ? " is-done" : ""}${this._silencedUid === p.uid ? " is-silenced-chip" : ""}">
                <span>${votedSet.has(p.uid) ? "✅" : "⏳"}</span>
                <span>${this._revealedMayorUid === p.uid ? "🎖️ " : ""}${escapeHtml(p.name)}${this._silencedUid === p.uid ? ` <span class="mafia-silenced-badge">مكمّم 🤐</span>` : ""}</span>
              </div>
            `
              )
              .join("")}
          </div>
          <div class="mafia-host-actions">
            ${this._renderPausedTimerButtonHtml()}
            <button type="button" class="btn btn-secondary btn-md" data-mafia-act="resolve-voting-now">
              📊 إغلاق التصويت وكشف النتيجة
            </button>
          </div>
        </div>
      `;
    }

    _renderVoteResultHtml() {
      const vr = this.voteResult || { tally: [], voteBreakdown: [], skipVotes: 0 };
      const hunterBanner =
        vr.hunterShot && vr.hunterShot.message
          ? `<div class="mafia-mayor-banner is-hunter-shot">${escapeHtml(vr.hunterShot.message)}</div>`
          : "";
      return `
        <div class="mafia-stage mafia-center-stage is-day-theme">
          ${this._renderResumeNoticeHtml()}
          <div class="mafia-phase-pill is-vote">📊 نتائج تصويت اليوم ${this.roundNumber}</div>
          <div class="mafia-dawn-hero${vr.eliminated ? " is-elim" : " is-saved"}">
            <h2 class="mafia-big-title">${escapeHtml(vr.headline || "")}</h2>
            <p class="mafia-big-sub">${escapeHtml(vr.subtitle || "")}</p>
          </div>
          ${hunterBanner}

          <div class="mafia-votes-table">
            ${(vr.tally || [])
              .map(
                (t) => `
              <div class="mafia-tally-pill${vr.eliminated && vr.eliminated.uid === t.uid ? " is-hit" : ""}">
                <span>${escapeHtml(t.name)}</span>
                <strong>${t.votes} صوت</strong>
              </div>
            `
              )
              .join("")}
            <div class="mafia-tally-pill is-skip">
              <span>⏭️ تخطي التصويت</span>
              <strong>${vr.skipVotes || 0} صوت</strong>
            </div>
          </div>

          <div class="mafia-vote-breakdown-grid">
            ${(vr.voteBreakdown || [])
              .map(
                (v) => `
              <div class="mafia-vote-row">
                <strong>${v.isMayor ? "🎖️ " : ""}${escapeHtml(v.voterName)}${v.weight === 2 ? ` <span class="mafia-x2-badge">×2</span>` : ""}</strong>
                <span>⬅️</span>
                <span class="${v.targetUid === "SKIP" ? "is-skip-text" : ""}">${escapeHtml(v.targetName)}</span>
              </div>
            `
              )
              .join("")}
          </div>

          <div class="mafia-host-actions">
            <button type="button" class="btn btn-primary btn-lg" data-mafia-act="next-night">
              🌙 الانتقال إلى الليلة رقم ${this.roundNumber + 1}
            </button>
          </div>
        </div>
      `;
    }

    _renderGameOverHtml() {
      const go = this.gameOverData || { players: [], timeline: [], highlights: {} };
      const themeClass =
        go.winnerFaction === "mafia"
          ? "is-mafia-win"
          : go.winnerFaction === "jester" || go.winnerFaction === "serial_killer"
            ? "is-jester-win"
            : "is-citizens-win";
      const winIcon =
        go.winnerFaction === "mafia"
          ? "🕵️🏆"
          : go.winnerFaction === "jester"
            ? "🃏🏆"
            : go.winnerFaction === "serial_killer"
              ? "🔪🏆"
              : "🏘️🏆";
      return `
        <div class="mafia-stage mafia-gameover-stage ${themeClass}">
          <div class="mafia-gameover-hero">
            <div class="mafia-winner-icon">${winIcon}</div>
            <h2 class="mafia-big-title">${escapeHtml(go.title || "انتهت الجولة!")}</h2>
            <p class="mafia-big-sub">${escapeHtml(go.subtitle || "")}</p>
            ${go.closingEventText ? `<div class="mafia-closing-event">${escapeHtml(go.closingEventText)}</div>` : ""}
          </div>

          <div class="mafia-reveal-grid">
            ${(go.players || [])
              .map(
                (p) => `
              <div class="mafia-reveal-card team-${escapeHtml(p.team)}${p.won ? " is-winner" : ""}">
                <div class="mafia-reveal-top">
                  <span class="mafia-reveal-role">${escapeHtml(p.roleIcon)} ${escapeHtml(p.roleLabel)}</span>
                  <span class="mafia-life-pill ${p.alive ? "is-alive" : "is-dead"}">${p.alive ? "🟢 نجا" : "💀 أُقصي"}</span>
                </div>
                <strong class="mafia-reveal-name">${escapeHtml(p.name)}</strong>
              </div>
            `
              )
              .join("")}
          </div>

          ${
            go.timeline && go.timeline.length > 0
              ? `
                <section class="bank-section mafia-timeline-box">
                  <h3 class="bank-section-title">📜 أبرز أحداث الجلسة</h3>
                  <div class="mafia-timeline-list">
                    ${go.timeline.map((ev) => `<div class="mafia-timeline-item"><span>${escapeHtml(ev.icon)}</span><span>${escapeHtml(ev.text)}</span></div>`).join("")}
                  </div>
                </section>
              `
              : ""
          }

          <div class="mafia-host-actions">
            <button type="button" class="btn btn-gold-outline btn-lg" data-mafia-act="result-card">
              📸 حفظ / مشاركة بطاقة النتيجة
            </button>
            <button type="button" class="btn btn-primary btn-lg" data-mafia-act="new-round">
              🔄 جولة جديدة (نفس الغرفة واللاعبين)
            </button>
            <button type="button" class="btn btn-secondary btn-md" data-mafia-act="exit-home">
              إنهاء والعودة للرئيسية
            </button>
          </div>
        </div>
      `;
    }

    _renderRosterOverviewHtml() {
      const alive = this.players.filter((p) => p.alive);
      const dead = this.players.filter((p) => !p.alive);
      return `
        <div class="mafia-roster-split">
          <div class="mafia-roster-col">
            <h4>🟢 الأحياء (${alive.length})</h4>
            <div class="mafia-status-chips">
              ${alive
                .map(
                  (p) =>
                    `<span class="mafia-status-chip is-alive-chip${this._silencedUid === p.uid ? " is-silenced-chip" : ""}">${this._revealedMayorUid === p.uid ? "🎖️" : "👤"} ${escapeHtml(p.name)}${this._silencedUid === p.uid ? ` <span class="mafia-silenced-badge">مكمّم 🤐</span>` : ""}</span>`
                )
                .join("")}
            </div>
          </div>
          ${
            dead.length > 0
              ? `
                <div class="mafia-roster-col is-dead-col">
                  <h4>💀 المُقصَون (${dead.length})</h4>
                  <div class="mafia-status-chips">
                    ${dead
                      .map(
                        (p) =>
                          `<span class="mafia-status-chip is-dead-chip">👻 ${this._revealedMayorUid === p.uid ? "🎖️ " : ""}${escapeHtml(p.name)}${p.revealedRole ? ` (${escapeHtml(p.revealedRole.icon)} ${escapeHtml(p.revealedRole.label)})` : ""}</span>`
                      )
                      .join("")}
                  </div>
                </div>
              `
              : ""
          }
        </div>
      `;
    }
  }

  const DEFAULT_SCENARIOS = Object.freeze([
    {
      id: "mafia_sc_night_start",
      phase: "night",
      title: "هبوط الليل على المدينة",
      text: "أغمضت المدينة عينيها تحت سماء ساكنة... تتحرّك المافيا بصمت لاختيار هدفها بينما يستعد الطبيب والمحقق لمهامهم السرية."
    },
    {
      id: "mafia_sc_dawn_saved",
      phase: "dawn",
      title: "نجاة بأعجوبة عند الفجر",
      text: "بزغ الفجر بسلام! لم يُقصَ أحد هذه الليلة — تدخّل الطبيب في اللحظة الحاسمة وأنقذ أحد المواطنين من قبضة المافيا."
    },
    {
      id: "mafia_sc_dawn_eliminated",
      phase: "dawn",
      title: "إقصاء غامض في الظلام",
      text: "استيقظت المدينة على خبر صادم عند الفجر... عُثر على أحد السكان خارج اللعبة، وبدأت الشكوك تدور حول الجميع!"
    },
    {
      id: "mafia_sc_bodyguard_hero",
      phase: "dawn",
      title: "تضحية الحارس البطل",
      text: "اعترض الحارس الهجوم الليلي بشجاعة وأنقذ أحد المواطنين، ليضحّي بنفسه في سبيل حماية المدينة!"
    },
    {
      id: "mafia_sc_day_debate",
      phase: "day",
      title: "جلسة المحاكمة والنقاش",
      text: "اجتمع أهالي المدينة في الساحة الكبرى لتبادل الاتهامات والدلائل قبل فتح صناديق التصويت."
    }
  ]);

  function getResolvedRoles() {
    const base = Object.values(ROLE_META).map((r) => ({ ...r }));
    const platform = window.AlMaidanPlatform;
    if (!platform || typeof platform.getAdminQuestionOverride !== "function") return base;
    const qOv = platform.getAdminQuestionOverride("mafia_roles");
    if (!qOv) return base;
    const delMap = qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
    const edMap = qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
    const addedList = Array.isArray(qOv.added) ? qOv.added : [];
    const out = base
      .filter((r) => !delMap[r.id])
      .map((r) => (edMap[r.id] && typeof edMap[r.id] === "object" ? { ...r, ...edMap[r.id], id: r.id } : r));
    addedList.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const id = String(item.id || `mafia_role_${idx + 1}`).trim();
      if (!id || delMap[id]) return;
      const normalized = {
        id,
        label: String(item.label || item.name || id).trim(),
        icon: String(item.icon || "🎭").trim(),
        team: String(item.team || "citizens").trim(),
        description: String(item.description || "").trim()
      };
      const existingIdx = out.findIndex((x) => x.id === id);
      if (existingIdx >= 0) {
        // دمج بيانات taaleelah-mafia.json المرفوعة مسبقاً في added فوق الدور الأساسي إن لم يكن معدّلاً في edited
        if (!edMap[id]) {
          out[existingIdx] = { ...out[existingIdx], ...normalized, id };
        }
        return;
      }
      out.push(normalized);
    });
    return out;
  }

  function getResolvedScenarios() {
    const base = DEFAULT_SCENARIOS.map((s) => ({ ...s }));
    const platform = window.AlMaidanPlatform;
    if (!platform || typeof platform.getAdminQuestionOverride !== "function") return base;
    const qOv = platform.getAdminQuestionOverride("mafia_scenarios");
    if (!qOv) return base;
    const delMap = qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
    const edMap = qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
    const addedList = Array.isArray(qOv.added) ? qOv.added : [];
    const out = base
      .filter((s) => !delMap[s.id])
      .map((s) => (edMap[s.id] && typeof edMap[s.id] === "object" ? { ...s, ...edMap[s.id], id: s.id } : s));
    addedList.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const id = String(item.id || `mafia_sc_${idx + 1}`).trim();
      if (!id || delMap[id]) return;
      const normalized = {
        id,
        phase: String(item.phase || "night").trim(),
        title: String(item.title || id).trim(),
        text: String(item.text || "").trim(),
        eventType: String(item.eventType || item.event || item.outcome || "").trim()
      };
      const existingIdx = out.findIndex((x) => x.id === id);
      if (existingIdx >= 0) {
        if (!edMap[id]) {
          out[existingIdx] = { ...out[existingIdx], ...normalized, id };
        }
        return;
      }
      out.push(normalized);
    });
    return out;
  }

  window.SeenJeemMafia = new MafiaController();
  window.SeenJeemMafiaEngine = {
    ROLE_META,
    MAFIA_TEAM_ROLES,
    DEFAULT_SCENARIOS,
    isMafiaTeamRole,
    getRoleMeta,
    getResolvedRoles,
    getResolvedScenarios,
    classifyDawnScenario,
    pickNarratorScenario,
    getActiveRolesForGuide,
    buildActiveRolesSummary,
    buildNightNarratorCues,
    getDefaultMafiaCount,
    getMaxAllowedMafia,
    assignRoles,
    evaluateWinCondition,
    resolveNightActions,
    resolveDayVotes
  };
})();
