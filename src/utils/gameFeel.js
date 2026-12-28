/**
 * محرك حيوية اللعب لمنصة «تعليلة» (Taaleelah Game Feel Engine — Phase G1)
 * - عدّاد نقاط متحرك بسلاسة (requestAnimationFrame + easeOutCubic) مع شارة زيادة عائمة
 * - شاشات الذروة الدرامية الخاطفة (Stingers) غير المعطّلة للنقر (pointer-events: none)
 * - تصعيد آخر 5 ثوانٍ في مؤقّت نافذة السؤال مع نبضة اهتزاز دقيقة دون تكرار
 * - احترام كامل لتفضيل تقليل الحركة (prefers-reduced-motion: reduce) و 0 إيموجي
 */
(function (global) {
  "use strict";

  const SCORE_DURATION_MS = 420;
  const SCORE_POP_MS = 460;
  const SCORE_DELTA_MS = 750;

  const STINGER_TOTAL_MS = 850;
  const STINGER_EXIT_MS = 220;
  const STINGER_HOLD_MS = STINGER_TOTAL_MS - STINGER_EXIT_MS; // 630ms
  const STINGER_LAYER_ID = "gf-stinger-layer";

  const ON_FIRE_THRESHOLD = 3;
  const ON_FIRE_BONUS = 50;
  const BOUNTY_BONUS = 150;
  const COMEBACK_DEFICIT_MIN = 800;

  const STINGER_PRESETS = Object.freeze({
    steal: Object.freeze({
      type: "steal",
      title: "فرصة سرقة!",
      subtitle: "الكرة الآن في ملعب الفريق المنافس",
      iconName: "swords"
    }),
    double: Object.freeze({
      type: "double",
      title: "مضاعفة النقاط ×2",
      subtitle: "السؤال القادم بضعف القيمة",
      iconName: "zap"
    }),
    "high-stakes": Object.freeze({
      type: "high-stakes",
      title: "تحدي الـ 600 نقطة",
      subtitle: "إجابة حاسمة!",
      iconName: "flame"
    }),
    "on-fire": Object.freeze({
      type: "on-fire",
      title: "وضع النار!",
      subtitle: "3 إجابات متتالية (+50 بونص ومكافأة صيد للمنافسين)",
      iconName: "flame"
    }),
    bounty: Object.freeze({
      type: "bounty",
      title: "إطفاء النار! +150 مكافأة",
      subtitle: "سرقة حاسمة أوقفت السلسلة المشتعلة",
      iconName: "swords"
    }),
    comeback: Object.freeze({
      type: "comeback",
      title: "ريمونتادا تاريخية!",
      subtitle: "قلب التأخر وانتزع الصدارة منفرداً",
      iconName: "crown"
    }),
    "blitz-trap": Object.freeze({
      type: "blitz-trap",
      title: "فخ البرق المضاعف!",
      subtitle: "10 ثوانٍ فقط مقابل ضعف النقاط 2x",
      iconName: "zap"
    }),
    "call-out": Object.freeze({
      type: "call-out",
      title: "فخ تحدّاني بالاسم!",
      subtitle: "اختر فريقاً منافساً ليجيب هذا السؤال",
      iconName: "swords"
    })
  });

  const activeScoreAnimations = new WeakMap();
  const activeCardPopTimers = new WeakMap();
  const lastUrgentTickByModal = new WeakMap();

  let stingerExitTimer = null;
  let stingerRemoveTimer = null;

  function prefersReducedMotion() {
    try {
      return Boolean(
        typeof global.matchMedia === "function" &&
          global.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch (_err) {
      return false;
    }
  }

  function getHaptics() {
    if (global.TaaleelahHaptics) return global.TaaleelahHaptics;
    if (global.AlMaidanHaptics) return global.AlMaidanHaptics;
    return null;
  }

  function triggerHapticMethod(methodName) {
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.userActivation &&
        !navigator.userActivation.hasBeenActive
      ) {
        return false;
      }
      const haptics = getHaptics();
      if (!haptics || typeof haptics[methodName] !== "function") return false;
      if (typeof haptics.isEnabled === "function" && !haptics.isEnabled()) return false;
      return Boolean(haptics[methodName]());
    } catch (_err) {
      return false;
    }
  }

  function getSvgIcon(iconName, className) {
    try {
      if (global.TaaleelahIcons && typeof global.TaaleelahIcons.getIcon === "function") {
        return global.TaaleelahIcons.getIcon(iconName, className);
      }
    } catch (_err) {}
    return "";
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function cancelScoreAnimation(el) {
    if (!el) return;
    const prev = activeScoreAnimations.get(el);
    if (prev && prev.rafId) {
      try {
        global.cancelAnimationFrame(prev.rafId);
      } catch (_err) {}
    }
    activeScoreAnimations.delete(el);
  }

  function triggerCardScoreGainFeedback(el, delta, opts) {
    const cardEl =
      (opts && opts.cardEl) ||
      (typeof el.closest === "function" ? el.closest(".score-team-card") : null) ||
      el.parentElement;
    if (!cardEl || !cardEl.classList) return;

    // 1) نبضة قصيرة على بطاقة الفريق (.gf-score-pop)
    const prevTimer = activeCardPopTimers.get(cardEl);
    if (prevTimer) {
      clearTimeout(prevTimer);
      activeCardPopTimers.delete(cardEl);
    }
    cardEl.classList.remove("gf-score-pop");
    void cardEl.offsetWidth;
    cardEl.classList.add("gf-score-pop");
    const popTimer = setTimeout(() => {
      if (cardEl.isConnected) {
        cardEl.classList.remove("gf-score-pop");
      }
      activeCardPopTimers.delete(cardEl);
    }, SCORE_POP_MS);
    activeCardPopTimers.set(cardEl, popTimer);

    // 2) شارة رقمية عائمة (+200 / +400 / +600) تتلاشى للأعلى خلال 750ms
    try {
      const badge = document.createElement("span");
      badge.className = "gf-score-delta";
      badge.dir = "ltr";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = `+${delta}`;
      cardEl.appendChild(badge);
      setTimeout(() => {
        if (badge.isConnected) badge.remove();
      }, SCORE_DELTA_MS + 40);
    } catch (_err) {}
  }

  /**
   * تدحرج رقم النقاط بسلاسة خلال 420ms مع easeOutCubic وإلغاء أي حركة سابقة على نفس العنصر.
   * عند زيادة النقاط (toVal > fromVal) يضيف نبضة .gf-score-pop وشارة عائمة .gf-score-delta.
   */
  function animateScore(el, fromVal, toVal, opts) {
    if (!el) return;

    const startVal = Number.isFinite(Number(fromVal)) ? Math.round(Number(fromVal)) : 0;
    const endVal = Number.isFinite(Number(toVal)) ? Math.round(Number(toVal)) : 0;
    const delta = endVal - startVal;
    const duration =
      opts && Number(opts.duration) > 0 ? Math.min(2000, Number(opts.duration)) : SCORE_DURATION_MS;

    cancelScoreAnimation(el);

    if (delta === 0 || prefersReducedMotion() || typeof global.requestAnimationFrame !== "function") {
      el.textContent = String(endVal);
      return;
    }

    if (delta > 0 && (!opts || opts.showDelta !== false)) {
      triggerCardScoreGainFeedback(el, delta, opts);
    }

    el.textContent = String(startVal);
    const startTime =
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now();

    const state = { rafId: 0 };
    activeScoreAnimations.set(el, state);

    const step = (now) => {
      if (activeScoreAnimations.get(el) !== state) return;
      if (!el.isConnected) {
        activeScoreAnimations.delete(el);
        return;
      }
      const currentNow =
        typeof now === "number"
          ? now
          : typeof performance !== "undefined" && typeof performance.now === "function"
            ? performance.now()
            : Date.now();
      const progress = Math.min(1, Math.max(0, (currentNow - startTime) / duration));
      const eased = easeOutCubic(progress);
      const currentVal = Math.round(startVal + delta * eased);
      el.textContent = String(currentVal);

      if (progress < 1) {
        state.rafId = global.requestAnimationFrame(step);
      } else {
        el.textContent = String(endVal);
        activeScoreAnimations.delete(el);
      }
    };

    state.rafId = global.requestAnimationFrame(step);
  }

  function ensureStingerLayer() {
    if (typeof document === "undefined" || !document.body) return null;
    let layer = document.getElementById(STINGER_LAYER_ID);
    if (!layer) {
      layer = document.createElement("div");
      layer.id = STINGER_LAYER_ID;
      layer.className = "gf-stinger-layer";
      layer.setAttribute("role", "status");
      layer.setAttribute("aria-live", "polite");
      layer.setAttribute("aria-atomic", "true");
      layer.style.pointerEvents = "none";
      document.body.appendChild(layer);
    } else {
      layer.style.pointerEvents = "none";
    }
    return layer;
  }

  function clearStinger() {
    if (stingerExitTimer) {
      clearTimeout(stingerExitTimer);
      stingerExitTimer = null;
    }
    if (stingerRemoveTimer) {
      clearTimeout(stingerRemoveTimer);
      stingerRemoveTimer = null;
    }
    if (typeof document === "undefined") return;
    const layer = document.getElementById(STINGER_LAYER_ID);
    if (layer) {
      layer.innerHTML = "";
    }
  }

  /**
   * يعرض بطاقة ذروة درامية خاطفة بمنتصف الشاشة لمدة ~850ms دون تعطيل النقر إطلاقاً.
   * الأنواع المدعومة: "steal" | "double" | "high-stakes" | "on-fire" | "bounty" | "comeback"
   */
  function showStinger(options) {
    const cfg = options && typeof options === "object" ? options : {};
    const rawType = typeof cfg.type === "string" ? cfg.type.trim().toLowerCase() : "double";
    const preset = STINGER_PRESETS[rawType] || STINGER_PRESETS.double;

    const type = preset.type;
    const title = typeof cfg.title === "string" && cfg.title.trim() ? cfg.title.trim() : preset.title;
    const subtitle =
      typeof cfg.subtitle === "string" ? cfg.subtitle.trim() : preset.subtitle;
    const iconName =
      typeof cfg.iconName === "string" && cfg.iconName.trim()
        ? cfg.iconName.trim()
        : preset.iconName;

    const layer = ensureStingerLayer();
    if (!layer) return null;

    clearStinger();

    const reduced = prefersReducedMotion();
    const card = document.createElement("div");
    card.className = `gf-stinger-card gf-stinger--${type} is-${type}${reduced ? " is-reduced-motion" : ""}`;
    card.dataset.stingerType = type;
    card.style.pointerEvents = "none";

    const iconWrap = document.createElement("span");
    iconWrap.className = "gf-stinger-icon";
    iconWrap.setAttribute("aria-hidden", "true");
    iconWrap.innerHTML = getSvgIcon(iconName, "gf-stinger-svg");

    const copyWrap = document.createElement("div");
    copyWrap.className = "gf-stinger-copy";

    const titleEl = document.createElement("div");
    titleEl.className = "gf-stinger-title";
    titleEl.textContent = title;
    copyWrap.appendChild(titleEl);

    if (subtitle) {
      const subEl = document.createElement("div");
      subEl.className = "gf-stinger-subtitle";
      subEl.textContent = subtitle;
      copyWrap.appendChild(subEl);
    }

    card.appendChild(iconWrap);
    card.appendChild(copyWrap);
    layer.appendChild(card);

    triggerHapticMethod("special");

    if (reduced) {
      stingerRemoveTimer = setTimeout(() => {
        if (card.isConnected) card.remove();
        stingerRemoveTimer = null;
      }, STINGER_TOTAL_MS);
    } else {
      stingerExitTimer = setTimeout(() => {
        if (card.isConnected) {
          card.classList.add("is-exiting");
        }
        stingerExitTimer = null;
      }, STINGER_HOLD_MS);

      stingerRemoveTimer = setTimeout(() => {
        if (card.isConnected) card.remove();
        stingerRemoveTimer = null;
      }, STINGER_TOTAL_MS);
    }

    return card;
  }

  /**
   * تصعيد آخر 5 ثوانٍ في مؤقّت نافذة السؤال (#question-modal):
   * يضيف .is-timer-urgent فقط عند isRunning && secondsLeft > 0 && secondsLeft <= 5
   * مع نبضة اهتزاز tick() لكل ثانية دون تكرار لنفس الثانية.
   */
  function setTimerUrgency(modalEl, secondsLeft, isRunning) {
    const targetEl =
      modalEl ||
      (typeof document !== "undefined" ? document.getElementById("question-modal") : null);
    if (!targetEl || !targetEl.classList) return false;

    const numericSeconds = Number(secondsLeft);
    const wholeSeconds = Number.isFinite(numericSeconds) ? Math.ceil(numericSeconds) : 0;
    const isUrgent = Boolean(isRunning) && wholeSeconds > 0 && wholeSeconds <= 5;

    targetEl.classList.toggle("is-timer-urgent", isUrgent);

    if (isUrgent) {
      const prevSecond = lastUrgentTickByModal.get(targetEl);
      if (prevSecond !== wholeSeconds) {
        lastUrgentTickByModal.set(targetEl, wholeSeconds);
        triggerHapticMethod("tick");
      }
    } else {
      lastUrgentTickByModal.delete(targetEl);
    }

    return isUrgent;
  }

  /**
   * دالة نقية لتقييم الزخم الدرامي للجولة الكلاسيكية (Phase H1):
   * - وضع النار (On Fire): 3 إجابات صحيحة متتالية تمنح +50 بونص بدءاً من الثالثة
   * - مكافأة الصيد (Bounty +150): سرقة سؤال من فريق مشتعل تُصفّر سلسلته وتمنح +150
   * - الريمونتادا التاريخية (Comeback): قلب تأخر >= 800 نقطة إلى صدارة منفردة
   */
  function evaluateMomentum(prevMomentum, payload) {
    const cfg = payload && typeof payload === "object" ? payload : {};
    const prev = prevMomentum && typeof prevMomentum === "object" ? prevMomentum : {};

    const inferredCount = Math.max(
      Number.isInteger(cfg.teamCount) ? cfg.teamCount : 0,
      Array.isArray(cfg.scoresBefore) ? cfg.scoresBefore.length : 0,
      Array.isArray(cfg.scoresAfterBase) ? cfg.scoresAfterBase.length : 0,
      Array.isArray(prev.streaks) ? prev.streaks.length : 0,
      Array.isArray(prev.maxDeficits) ? prev.maxDeficits.length : 0,
      2
    );
    const teamCount = Math.max(2, inferredCount);

    const prevStreaks = Array.from({ length: teamCount }, (_, i) => {
      const raw = Array.isArray(prev.streaks) ? Number(prev.streaks[i]) : 0;
      return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    });
    const prevMaxDeficits = Array.from({ length: teamCount }, (_, i) => {
      const raw = Array.isArray(prev.maxDeficits) ? Number(prev.maxDeficits[i]) : 0;
      return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
    });

    const scoresBefore = Array.from({ length: teamCount }, (_, i) => {
      const raw = Array.isArray(cfg.scoresBefore) ? Number(cfg.scoresBefore[i]) : 0;
      return Number.isFinite(raw) ? raw : 0;
    });
    const scoresAfterBase = Array.from({ length: teamCount }, (_, i) => {
      const raw = Array.isArray(cfg.scoresAfterBase) ? Number(cfg.scoresAfterBase[i]) : scoresBefore[i];
      return Number.isFinite(raw) ? raw : scoresBefore[i];
    });

    const streaks = prevStreaks.slice();
    const maxDeficits = prevMaxDeficits.slice();

    const askingIdx =
      Number.isInteger(cfg.askingTeamIndex) &&
      cfg.askingTeamIndex >= 0 &&
      cfg.askingTeamIndex < teamCount
        ? cfg.askingTeamIndex
        : 0;
    const winnerIdx =
      Number.isInteger(cfg.winnerTeamIndex) &&
      cfg.winnerTeamIndex >= 0 &&
      cfg.winnerTeamIndex < teamCount
        ? cfg.winnerTeamIndex
        : null;
    const isStealWin = Boolean(cfg.isStealWin);

    // 1) تحديث أقصى تأخر لكل فريق مقارنة بالمتصدر قبل السؤال
    const leaderBefore = Math.max.apply(null, scoresBefore);
    for (let i = 0; i < teamCount; i++) {
      const deficitBefore = Math.max(0, leaderBefore - scoresBefore[i]);
      maxDeficits[i] = Math.max(maxDeficits[i], deficitBefore);
    }

    let fireBonus = 0;
    let bountyBonus = 0;
    let justEnteredFire = false;
    let isWinnerOnFire = false;
    let extinguishedTeamIdx = null;
    let isComeback = false;
    let comebackDeficit = 0;

    // 2) احتساب السلسلة الجديدة ومكافآت وضع النار وإطفاء النار
    if (winnerIdx === null) {
      streaks[askingIdx] = 0;
    } else {
      const prevAskingOnFire = (prevStreaks[askingIdx] || 0) >= ON_FIRE_THRESHOLD;
      if (isStealWin && winnerIdx !== askingIdx) {
        streaks[askingIdx] = 0;
        if (prevAskingOnFire) {
          bountyBonus = BOUNTY_BONUS;
          extinguishedTeamIdx = askingIdx;
        }
      }

      const prevWinnerStreak = prevStreaks[winnerIdx] || 0;
      streaks[winnerIdx] = prevWinnerStreak + 1;

      if (streaks[winnerIdx] >= ON_FIRE_THRESHOLD) {
        fireBonus = ON_FIRE_BONUS;
        isWinnerOnFire = true;
        if (prevWinnerStreak < ON_FIRE_THRESHOLD) {
          justEnteredFire = true;
        }
      }
    }

    const totalBonus = fireBonus + bountyBonus;

    // 3) التحقق من الريمونتادا التاريخية بعد إضافة البونص والمكافأة
    if (winnerIdx !== null) {
      const finalScores = scoresAfterBase.slice();
      finalScores[winnerIdx] = scoresAfterBase[winnerIdx] + totalBonus;

      let wasSoleLeaderBefore = true;
      let isSoleLeaderAfter = true;
      for (let i = 0; i < teamCount; i++) {
        if (i === winnerIdx) continue;
        if (scoresBefore[winnerIdx] <= scoresBefore[i]) {
          wasSoleLeaderBefore = false;
        }
        if (finalScores[winnerIdx] <= finalScores[i]) {
          isSoleLeaderAfter = false;
        }
      }

      if (isSoleLeaderAfter && !wasSoleLeaderBefore && maxDeficits[winnerIdx] >= COMEBACK_DEFICIT_MIN) {
        isComeback = true;
        comebackDeficit = maxDeficits[winnerIdx];
        maxDeficits[winnerIdx] = 0;
      }
    }

    return {
      nextMomentum: {
        streaks,
        maxDeficits
      },
      fireBonus,
      bountyBonus,
      totalBonus,
      justEnteredFire,
      isWinnerOnFire,
      extinguishedTeamIdx,
      isComeback,
      comebackDeficit
    };
  }

  const api = Object.freeze({
    ON_FIRE_THRESHOLD,
    ON_FIRE_BONUS,
    BOUNTY_BONUS,
    COMEBACK_DEFICIT_MIN,
    animateScore,
    showStinger,
    clearStinger,
    setTimerUrgency,
    evaluateMomentum,
    prefersReducedMotion
  });

  global.TaaleelahGameFeel = api;
})(typeof window !== "undefined" ? window : globalThis);
