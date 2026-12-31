/**
 * شاشة تطبيق التلفزيون المستقلة «تعليلة TV» (/tv أو ?mode=tv) — المرحلة الأولى (Phase 1)
 * - مصمّمة بدقة لشاشات التلفزيون 16:9 (1920×1080) مع منطقة أمان 4% 5% وخطوط عربية ضخمة عالية التباين
 * - تتجاوز بوابة تسجيل الدخول بالكامل وتخفي شريط التنقل وزر التبليغ العائم
 * - دعم كامل لريموت التلفزيون (D-Pad: ArrowUp/Down/Left/Right, Enter, Backspace) مع إطار تركيز ذهبي واضح
 * - ربط مزدوج: كود 4 أرقام + QR فوري (https://meedanplay.app/?pairTV={code}) أو لوحة مفاتيح لإدخال كود غرفة جاهزة
 * - محرك صوت Web Audio على التلفزيون يشغّل المؤثرات تلقائياً فور تغيّر sfx.ts في Firebase
 * - شاشات بث احترافية للعبتي المرحلة الأولى: «تحدي الجمهور» و«التحدي الثقافي (سين جيم)»
 */
(function () {
  "use strict";

  const TV_PARTY_CARDS_MANIFEST = Object.freeze({
    mafia: {
      file: "/assets/images/party-cards/mafia.webp",
      width: 640,
      height: 960,
      titleAr: "المافيا",
      accentColor: "#ef4444",
      glowColor: "rgba(239, 68, 68, 0.55)"
    },
    silencer: {
      file: "/assets/images/party-cards/silencer.webp",
      width: 640,
      height: 960,
      titleAr: "المُسكّت",
      accentColor: "#a855f7",
      glowColor: "rgba(168, 85, 247, 0.55)"
    },
    doctor: {
      file: "/assets/images/party-cards/doctor.webp",
      width: 640,
      height: 960,
      titleAr: "الطبيب",
      accentColor: "#10b981",
      glowColor: "rgba(16, 185, 129, 0.55)"
    },
    detective: {
      file: "/assets/images/party-cards/detective.webp",
      width: 640,
      height: 960,
      titleAr: "المحقق",
      accentColor: "#38bdf8",
      glowColor: "rgba(56, 189, 248, 0.55)"
    },
    citizen: {
      file: "/assets/images/party-cards/citizen.webp",
      width: 640,
      height: 960,
      titleAr: "المواطن",
      accentColor: "#f59e0b",
      glowColor: "rgba(245, 158, 11, 0.50)"
    },
    narrator: {
      file: "/assets/images/party-cards/narrator.webp",
      width: 640,
      height: 960,
      titleAr: "الراوي",
      accentColor: "#d4af37",
      glowColor: "rgba(212, 175, 55, 0.60)"
    },
    out_of_loop_impostor: {
      file: "/assets/images/party-cards/out_of_loop_impostor.webp",
      width: 640,
      height: 960,
      titleAr: "أنت برا السالفة!",
      accentColor: "#f43f5e",
      glowColor: "rgba(244, 63, 94, 0.60)"
    },
    out_of_loop_insider: {
      file: "/assets/images/party-cards/out_of_loop_insider.webp",
      width: 640,
      height: 960,
      titleAr: "أنت داخل السالفة!",
      accentColor: "#eab308",
      glowColor: "rgba(234, 179, 8, 0.55)"
    }
  });

  let _tvPartyCardsPreloaded = false;
  function preloadTvPartyCardsOnce() {
    if (_tvPartyCardsPreloaded || typeof Image === "undefined") return;
    _tvPartyCardsPreloaded = true;
    Object.keys(TV_PARTY_CARDS_MANIFEST).forEach((key) => {
      const meta = TV_PARTY_CARDS_MANIFEST[key];
      if (!meta || !meta.file) return;
      try {
        const img = new Image();
        img.decoding = "async";
        img.src = meta.file;
      } catch (_err) {}
    });
  }

  function resolveTvPartyRoleKey(role, roleLabel) {
    const raw = String(role || "").trim().toLowerCase();
    if (TV_PARTY_CARDS_MANIFEST[raw]) return raw;
    const lbl = String(roleLabel || "").trim();
    if (/مسك[ّت]|المُسكّت|المسكت/.test(lbl)) return "silencer";
    if (/مافيا/.test(lbl)) return "mafia";
    if (/طبيب/.test(lbl)) return "doctor";
    if (/محقق/.test(lbl)) return "detective";
    if (/راوي/.test(lbl)) return "narrator";
    return "citizen";
  }

  const KEYPAD_ROWS = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"],
    ["K", "L", "M", "N", "O", "P", "Q", "R", "S", "T"],
    ["U", "V", "W", "X", "Y", "Z", "BACK", "CLEAR", "GO", "CLOSE"]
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

  const HOST_SOUNDBOARD_TOAST_META = Object.freeze({
    applause: { icon: "sparkles", label: "تصفيق الجمهور" },
    drumroll: { icon: "audio-lines", label: "لحظة تشويق" },
    sad_trombone: { icon: "music", label: "أوبس!" },
    fanfare: { icon: "trophy", label: "انتصار الأستوديو" }
  });

  function tvIcon(name, cls = "") {
    if (
      typeof window !== "undefined" &&
      window.TaaleelahIcons &&
      typeof window.TaaleelahIcons.getIcon === "function"
    ) {
      const svg = window.TaaleelahIcons.getIcon(name, cls);
      if (svg) return svg;
    }
    return "";
  }

  function tvTeamDot(team) {
    const isB = team === "B" || team === 1 || team === "1";
    return `<span class="ttv-team-dot is-team-${isB ? "b" : "a"}" aria-hidden="true"></span>`;
  }

  function tvStatusDot(variant = "alive") {
    return `<span class="ttv-status-dot is-${escapeHtml(String(variant || "alive"))}" aria-hidden="true"></span>`;
  }

  function tvConnMarkup(isConnected) {
    return `<span class="ttv-conn-dot" aria-hidden="true"></span><span>${isConnected ? "متصل مباشر" : "جاري الاتصال..."}</span>`;
  }

  function tvRankBadge(idx) {
    if (idx === 0) return tvIcon("medal", "ttv-medal-ico is-rank-1");
    if (idx === 1) return tvIcon("medal", "ttv-medal-ico is-rank-2");
    if (idx === 2) return tvIcon("medal", "ttv-medal-ico is-rank-3");
    return `#${idx + 1}`;
  }

  function tvSanitizePlayerTitle(raw) {
    if (
      typeof window !== "undefined" &&
      window.SeenJeemProfileUtils &&
      typeof window.SeenJeemProfileUtils.sanitizePlayerTitle === "function"
    ) {
      return window.SeenJeemProfileUtils.sanitizePlayerTitle(raw);
    }
    if (typeof raw !== "string") return "";
    return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().replace(/\s+/g, " ").slice(0, 26);
  }

  function tvGetPlayerTitleMeta(raw) {
    const clean = tvSanitizePlayerTitle(raw);
    if (!clean) return { label: "", icon: "award", isEarned: false };
    if (
      typeof window !== "undefined" &&
      window.SeenJeemProfileUtils &&
      typeof window.SeenJeemProfileUtils.getTitleMeta === "function"
    ) {
      return window.SeenJeemProfileUtils.getTitleMeta(clean);
    }
    return { label: clean, icon: "award", isEarned: false };
  }

  const TV_EMOJI_TO_ICON = Object.freeze({
    "📺": "tv",
    "🎯": "target",
    "🎤": "mic",
    "🎙️": "mic",
    "🎙": "mic",
    "🎭": "drama",
    "🕶️": "mask",
    "🕶": "mask",
    "🕵️": "detective",
    "🕵": "detective",
    "🩺": "stethoscope",
    "🔍": "search",
    "🔎": "search",
    "🤐": "mic-off",
    "🌙": "moon",
    "☀️": "sun",
    "☀": "sun",
    "🌅": "sunrise",
    "⚖️": "scale",
    "⚖": "scale",
    "🗳️": "vote",
    "🗳": "vote",
    "💀": "skull",
    "🛡️": "shield",
    "🛡": "shield",
    "🏘️": "home",
    "🏘": "home",
    "🏆": "trophy",
    "👑": "crown",
    "🏅": "medal",
    "🎖️": "award",
    "🎖": "award",
    "⚡": "zap",
    "🔥": "flame",
    "🔔": "bell",
    "💡": "lightbulb",
    "🔒": "lock",
    "🔐": "lock",
    "🔑": "key",
    "🎬": "clapperboard",
    "🎥": "video",
    "📸": "camera",
    "🖼️": "image",
    "🖼": "image",
    "🧠": "brain",
    "👥": "users",
    "👤": "user",
    "👀": "eye",
    "👁️": "eye",
    "👁": "eye",
    "🙈": "eye-off",
    "✨": "sparkles",
    "🎉": "party-popper",
    "🎊": "party-popper",
    "🤝": "handshake",
    "🕊️": "shield-check",
    "🕊": "shield-check",
    "🏹": "crosshair",
    "🃏": "drama",
    "🔪": "swords",
    "📂": "folder",
    "📚": "book-open",
    "🌍": "globe",
    "🌐": "globe",
    "🎵": "music",
    "🎶": "music",
    "⏱️": "timer",
    "⏱": "timer",
    "⏳": "clock",
    "⏸️": "pause",
    "⏸": "pause",
    "🔄": "refresh-cw",
    "🔁": "repeat",
    "🎮": "gamepad-2",
    "📱": "smartphone",
    "⌨️": "keyboard",
    "⌨": "keyboard",
    "🔗": "link",
    "💬": "message-square",
    "📡": "radio",
    "🚀": "rocket",
    "⭐": "star",
    "🌟": "star",
    "👏": "award"
  });

  function tvResolveIcon(rawIcon, fallbackIconName = "target", cls = "") {
    const clean = typeof rawIcon === "string" ? rawIcon.trim() : "";
    if (clean) {
      if (/^[a-z0-9-]+$/i.test(clean) && window.TaaleelahIcons && typeof window.TaaleelahIcons.hasIcon === "function" && window.TaaleelahIcons.hasIcon(clean)) {
        return tvIcon(clean, cls);
      }
      if (TV_EMOJI_TO_ICON[clean]) {
        return tvIcon(TV_EMOJI_TO_ICON[clean], cls);
      }
      // فحص أول رمز إذا كان مركباً (مثل 🩺✨ أو 🛡️💀)
      for (const key of Object.keys(TV_EMOJI_TO_ICON)) {
        if (clean.includes(key)) {
          return tvIcon(TV_EMOJI_TO_ICON[key], cls);
        }
      }
    }
    return tvIcon(fallbackIconName, cls);
  }

  function formatSpacedCode(code) {
    return String(code || "----")
      .split("")
      .map((ch) => `<span class="ttv-code-digit">${escapeHtml(ch)}</span>`)
      .join("");
  }

  function formatTimerClock(secs) {
    const s = Math.max(0, Math.floor(Number(secs) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function toOrderedList(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") {
      return Object.keys(raw)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => raw[k]);
    }
    return [];
  }

  function normalizeMediaUrl(rawSrc) {
    if (
      typeof window !== "undefined" &&
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.resolveImageUrl === "function"
    ) {
      return window.AlMaidanSmartImage.resolveImageUrl(rawSrc);
    }
    if (typeof rawSrc !== "string") return "";
    const clean = rawSrc.trim();
    if (!clean) return "";
    if (/^(?:https?:|data:|blob:)/i.test(clean)) return clean;
    if (clean.startsWith("//")) return `https:${clean}`;
    try {
      const origin =
        typeof window !== "undefined" &&
        window.location &&
        /^https?:$/i.test(window.location.protocol) &&
        window.location.origin &&
        window.location.origin !== "null"
          ? window.location.origin
          : "https://meedanplay.app";
      const rel = clean.replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "").replace(/\/{2,}/g, "/");
      return new URL(rel, `${origin}/`).href;
    } catch (_err) {
      return clean;
    }
  }

  function extractQuestionImages(q) {
    if (
      typeof window !== "undefined" &&
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.extractQuestionImages === "function"
    ) {
      return window.AlMaidanSmartImage.extractQuestionImages(q);
    }
    if (!q || typeof q !== "object") return [];
    const results = [];
    const seen = new Set();
    const pushImg = (rawUrl, label = "") => {
      const normalized = normalizeMediaUrl(rawUrl);
      if (!normalized || seen.has(normalized)) return;
      seen.add(normalized);
      results.push({ url: normalized, label: String(label || "").trim() });
    };

    const imgArr = toOrderedList(q.images);
    imgArr.forEach((entry) => {
      if (!entry) return;
      if (typeof entry === "string") {
        pushImg(entry);
      } else if (typeof entry === "object") {
        pushImg(entry.url || entry.src || entry.image || entry.imageUrl || entry.img || "", entry.label || entry.title || "");
      }
    });

    [
      [q.image1, q.image2],
      [q.leftImage, q.rightImage],
      [q.firstImage, q.secondImage]
    ].forEach(([a, b]) => {
      if (a) pushImg(typeof a === "string" ? a : a.url || a.src || "");
      if (b) pushImg(typeof b === "string" ? b : b.url || b.src || "");
    });

    const itemsArr = toOrderedList(q.items);
    itemsArr.forEach((it) => {
      if (!it) return;
      if (typeof it === "string" && (/\.(?:png|jpe?g|webp|gif|svg)(?:\?|$)/i.test(it) || /^https?:|^data:image\/|^images\/|^assets\//i.test(it))) {
        pushImg(it);
      } else if (typeof it === "object") {
        const u = it.url || it.src || it.image || it.imageUrl || it.img || "";
        if (u) pushImg(u, it.label || it.title || it.name || "");
      }
    });

    if (results.length === 0) {
      const single =
        q.questionImage ||
        q.image ||
        q.imageUrl ||
        q.img ||
        (q.media && typeof q.media === "object" ? q.media.url || q.media.src : "") ||
        q.mediaUrl ||
        q.photo ||
        "";
      if (single) pushImg(single);
    }

    return results;
  }

  function extractRevealedHints(qv, payload = {}) {
    const q = qv && typeof qv === "object" ? qv : {};
    const p = payload && typeof payload === "object" ? payload : {};
    const rawList = toOrderedList(q.revealedHints || q.whoAmIRevealedClues || p.revealedHints)
      .map((s) => String(s || "").trim())
      .filter(Boolean);

    const explicitCount = Number.isFinite(Number(q.revealedHintsCount))
      ? Math.max(0, Math.floor(Number(q.revealedHintsCount)))
      : Number.isFinite(Number(p.revealedHintsCount))
        ? Math.max(0, Math.floor(Number(p.revealedHintsCount)))
        : null;

    if (rawList.length > 0) {
      return explicitCount !== null ? rawList.slice(0, explicitCount) : rawList;
    }

    const hintShown = Boolean(q.hintShown || q.hintRevealed || p.hintShown || p.hintRevealed);
    const single = String(q.hintText || q.hint || p.hintText || p.hint || "").trim();
    if (hintShown && single) {
      return [single];
    }
    return [];
  }

  function getGoldenCrescentLogoSvg() {
    return `
      <svg class="ttv-crescent-svg" viewBox="0 0 64 64" width="58" height="58" aria-hidden="true">
        <defs>
          <linearGradient id="ttvGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fef08a" />
            <stop offset="50%" stop-color="#fbbf24" />
            <stop offset="100%" stop-color="#d97706" />
          </linearGradient>
        </defs>
        <path fill="url(#ttvGoldGrad)" d="M40.5 8.5C27.2 8.5 16.5 19.2 16.5 32.5S27.2 56.5 40.5 56.5c4.8 0 9.3-1.4 13-3.9-2.8.8-5.8 1-8.8.4-11.2-2.2-18.5-13-16.3-24.2 1.6-8.1 7.8-14.4 15.8-16.2-1.2-.1-2.4-.1-3.7-.1z"/>
        <circle cx="46" cy="21" r="3.4" fill="#fef08a"/>
        <circle cx="52.5" cy="30" r="2.1" fill="#fde68a" opacity="0.85"/>
      </svg>
    `;
  }

  /**
   * رسوم SVG سينمائية عالية الدقة للراوي وشخصيات المافيا (مضمّنة محلياً: 0 طلبات شبكة و 0 أخطاء 404)
   */
  function getMafiaCharacterPortraitSvg(characterKey) {
    const key = String(characterKey || "narrator").toLowerCase();

    if (key === "mafia") {
      return `
        <svg id="ttv-character-portrait-svg" class="ttv-character-svg is-char-mafia" viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="شخصية المافيا">
          <defs>
            <radialGradient id="ttvMafiaBg" cx="50%" cy="42%" r="58%">
              <stop offset="0%" stop-color="#7f1d1d" stop-opacity="0.95"/>
              <stop offset="58%" stop-color="#2a0a14" stop-opacity="0.96"/>
              <stop offset="100%" stop-color="#090710"/>
            </radialGradient>
            <linearGradient id="ttvMafiaCrimson" x1="30" y1="40" x2="190" y2="190" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#f87171"/>
              <stop offset="55%" stop-color="#dc2626"/>
              <stop offset="100%" stop-color="#7f1d1d"/>
            </linearGradient>
            <linearGradient id="ttvMafiaCoat" x1="110" y1="120" x2="110" y2="215" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#1e1b2e"/>
              <stop offset="100%" stop-color="#090812"/>
            </linearGradient>
          </defs>
          <circle cx="110" cy="110" r="104" fill="url(#ttvMafiaBg)" stroke="url(#ttvMafiaCrimson)" stroke-width="4"/>
          <circle cx="110" cy="110" r="94" stroke="#ef4444" stroke-opacity="0.28" stroke-width="1.5" stroke-dasharray="6 6"/>
          <circle cx="164" cy="54" r="22" fill="#dc2626" opacity="0.25"/>
          <path d="M40 202 C46 154 74 138 110 138 C146 138 174 154 180 202 Z" fill="url(#ttvMafiaCoat)" stroke="#3f2b38" stroke-width="2"/>
          <path d="M74 146 L110 198 L146 146 L132 136 L110 166 L88 136 Z" fill="#11101c" stroke="#ef4444" stroke-opacity="0.55" stroke-width="1.6"/>
          <path d="M106 164 L114 164 L117 196 L110 205 L103 196 Z" fill="url(#ttvMafiaCrimson)"/>
          <ellipse cx="110" cy="108" rx="34" ry="38" fill="#120e1a" stroke="#451a24" stroke-width="2"/>
          <path d="M62 82 C72 42 86 38 110 42 C134 38 148 42 158 82 Z" fill="#171422" stroke="#2d263b" stroke-width="2"/>
          <path d="M66 74 Q110 83 154 74 L156 82 Q110 92 64 82 Z" fill="url(#ttvMafiaCrimson)"/>
          <ellipse cx="110" cy="84" rx="74" ry="13" fill="#0d0b14" stroke="#ef4444" stroke-opacity="0.65" stroke-width="2"/>
          <path d="M88 106 Q97 101 104 107 Q96 111 88 106 Z" fill="#fca5a5"/>
          <path d="M132 106 Q123 101 116 107 Q124 111 132 106 Z" fill="#fca5a5"/>
          <circle cx="96" cy="106" r="2.6" fill="#ef4444"/>
          <circle cx="124" cy="106" r="2.6" fill="#ef4444"/>
          <path d="M148 158 C154 146 166 144 170 132" stroke="#fca5a5" stroke-opacity="0.35" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M158 164 C166 154 176 152 180 142" stroke="#fca5a5" stroke-opacity="0.22" stroke-width="2" stroke-linecap="round"/>
        </svg>
      `;
    }

    if (key === "silencer") {
      return `
        <svg id="ttv-character-portrait-svg" class="ttv-character-svg is-char-silencer" viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="شخصية المُسكّت">
          <defs>
            <radialGradient id="ttvSilBg" cx="50%" cy="42%" r="58%">
              <stop offset="0%" stop-color="#581c87" stop-opacity="0.95"/>
              <stop offset="60%" stop-color="#1e1035" stop-opacity="0.96"/>
              <stop offset="100%" stop-color="#090714"/>
            </radialGradient>
            <linearGradient id="ttvSilAccent" x1="25" y1="30" x2="195" y2="195" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#e879f9"/>
              <stop offset="50%" stop-color="#a855f7"/>
              <stop offset="100%" stop-color="#f59e0b"/>
            </linearGradient>
          </defs>
          <circle cx="110" cy="110" r="104" fill="url(#ttvSilBg)" stroke="url(#ttvSilAccent)" stroke-width="4"/>
          <circle cx="110" cy="110" r="93" stroke="#c084fc" stroke-opacity="0.28" stroke-width="1.5" stroke-dasharray="4 7"/>
          <path d="M44 198 C48 134 62 46 110 42 C158 46 172 134 176 198 Z" fill="#130b24" stroke="#a855f7" stroke-opacity="0.65" stroke-width="2.2"/>
          <path d="M68 118 C68 78 86 58 110 58 C134 58 152 78 152 118 C152 146 134 166 110 166 C86 166 68 146 68 118 Z" fill="#0b0616" stroke="#7e22ce" stroke-width="2"/>
          <path d="M84 99 Q95 93 103 100 Q94 104 84 99 Z" fill="#f0abfc"/>
          <path d="M136 99 Q125 93 117 100 Q126 104 136 99 Z" fill="#f0abfc"/>
          <rect x="78" y="118" width="64" height="30" rx="12" fill="#2e1065" stroke="#fbbf24" stroke-width="2.4"/>
          <path d="M88 125 L132 141 M132 125 L88 141" stroke="#fde68a" stroke-width="3.2" stroke-linecap="round"/>
          <rect x="105" y="106" width="10" height="46" rx="5" fill="#f5d0fe" stroke="#7e22ce" stroke-width="2"/>
          <path d="M44 96 C34 104 34 120 44 128" stroke="#c084fc" stroke-opacity="0.55" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M176 96 C186 104 186 120 176 128" stroke="#c084fc" stroke-opacity="0.55" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M35 88 L52 134 M185 88 L168 134" stroke="#f59e0b" stroke-opacity="0.7" stroke-width="2.4" stroke-linecap="round"/>
        </svg>
      `;
    }

    if (key === "doctor") {
      return `
        <svg id="ttv-character-portrait-svg" class="ttv-character-svg is-char-doctor" viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="شخصية الطبيب">
          <defs>
            <radialGradient id="ttvDocBg" cx="50%" cy="42%" r="58%">
              <stop offset="0%" stop-color="#065f46" stop-opacity="0.95"/>
              <stop offset="60%" stop-color="#072c2a" stop-opacity="0.96"/>
              <stop offset="100%" stop-color="#050d12"/>
            </radialGradient>
            <linearGradient id="ttvDocAccent" x1="25" y1="30" x2="195" y2="195" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#6ee7b7"/>
              <stop offset="50%" stop-color="#10b981"/>
              <stop offset="100%" stop-color="#0ea5e9"/>
            </linearGradient>
          </defs>
          <circle cx="110" cy="110" r="104" fill="url(#ttvDocBg)" stroke="url(#ttvDocAccent)" stroke-width="4"/>
          <circle cx="110" cy="110" r="93" stroke="#34d399" stroke-opacity="0.3" stroke-width="1.5" stroke-dasharray="8 6"/>
          <path d="M44 202 C50 152 76 136 110 136 C144 136 170 152 176 202 Z" fill="#e2f8f3" stroke="#34d399" stroke-width="2"/>
          <path d="M84 140 L110 190 L136 140 L124 134 L110 164 L96 134 Z" fill="#0f766e"/>
          <circle cx="110" cy="96" r="32" fill="#0f292e" stroke="#6ee7b7" stroke-width="2.2"/>
          <path d="M86 84 C88 64 132 64 134 84 C122 78 98 78 86 84 Z" fill="#10b981" opacity="0.45"/>
          <rect x="92" y="96" width="36" height="19" rx="9" fill="#059669" stroke="#a7f3d0" stroke-width="1.8"/>
          <circle cx="98" cy="88" r="3" fill="#a7f3d0"/>
          <circle cx="122" cy="88" r="3" fill="#a7f3d0"/>
          <path d="M82 146 C76 172 90 184 110 184 C130 184 144 172 138 146" stroke="#fbbf24" stroke-width="4" stroke-linecap="round" fill="none"/>
          <circle cx="110" cy="184" r="9" fill="#064e3b" stroke="#fbbf24" stroke-width="3"/>
          <rect x="148" y="46" width="36" height="36" rx="10" fill="#064e3b" stroke="#6ee7b7" stroke-width="2.2"/>
          <path d="M166 54 V74 M156 64 H176" stroke="#6ee7b7" stroke-width="5" stroke-linecap="round"/>
        </svg>
      `;
    }

    if (key === "detective") {
      return `
        <svg id="ttv-character-portrait-svg" class="ttv-character-svg is-char-detective" viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="شخصية المحقق">
          <defs>
            <radialGradient id="ttvDetBg" cx="50%" cy="42%" r="58%">
              <stop offset="0%" stop-color="#1e3a8a" stop-opacity="0.95"/>
              <stop offset="60%" stop-color="#0f172a" stop-opacity="0.96"/>
              <stop offset="100%" stop-color="#060913"/>
            </radialGradient>
            <linearGradient id="ttvDetAccent" x1="25" y1="30" x2="195" y2="195" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#38bdf8"/>
              <stop offset="55%" stop-color="#60a5fa"/>
              <stop offset="100%" stop-color="#fbbf24"/>
            </linearGradient>
          </defs>
          <circle cx="110" cy="110" r="104" fill="url(#ttvDetBg)" stroke="url(#ttvDetAccent)" stroke-width="4"/>
          <circle cx="110" cy="110" r="93" stroke="#38bdf8" stroke-opacity="0.28" stroke-width="1.5" stroke-dasharray="6 5"/>
          <path d="M44 202 C50 154 74 140 110 140 C146 140 170 154 176 202 Z" fill="#1e293b" stroke="#38bdf8" stroke-opacity="0.5" stroke-width="2"/>
          <path d="M74 142 L106 184 L110 162 L114 184 L146 142" stroke="#fbbf24" stroke-width="2.2" fill="none"/>
          <ellipse cx="104" cy="106" rx="30" ry="34" fill="#0f172a" stroke="#60a5fa" stroke-width="2"/>
          <path d="M64 82 C70 54 138 54 144 82 Z" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
          <ellipse cx="104" cy="83" rx="54" ry="10" fill="#0b1220" stroke="#fbbf24" stroke-width="2"/>
          <circle cx="94" cy="103" r="3" fill="#bae6fd"/>
          <circle cx="114" cy="103" r="3" fill="#bae6fd"/>
          <circle cx="144" cy="126" r="28" fill="#0ea5e9" fill-opacity="0.22" stroke="#fbbf24" stroke-width="5"/>
          <circle cx="144" cy="126" r="19" stroke="#bae6fd" stroke-opacity="0.65" stroke-width="2"/>
          <path d="M134 118 Q142 110 152 116" stroke="#ffffff" stroke-opacity="0.8" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M164 146 L186 168" stroke="#f59e0b" stroke-width="8" stroke-linecap="round"/>
        </svg>
      `;
    }

    // شخصية الراوي (Narrator — هوية تعليلة الليلية والذهبية)
    return `
      <svg id="ttv-character-portrait-svg" class="ttv-character-svg is-char-narrator" viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="شخصية الراوي">
        <defs>
          <radialGradient id="ttvNarBg" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stop-color="#312e81" stop-opacity="0.96"/>
            <stop offset="56%" stop-color="#14112c" stop-opacity="0.98"/>
            <stop offset="100%" stop-color="#070812"/>
          </radialGradient>
          <linearGradient id="ttvNarGold" x1="24" y1="24" x2="196" y2="196" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#fef08a"/>
            <stop offset="50%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#b45309"/>
          </linearGradient>
        </defs>
        <circle cx="110" cy="110" r="104" fill="url(#ttvNarBg)" stroke="url(#ttvNarGold)" stroke-width="4"/>
        <circle cx="110" cy="110" r="93" stroke="#fbbf24" stroke-opacity="0.34" stroke-width="1.5" stroke-dasharray="5 6"/>
        <path d="M162 42 C152 44 145 53 145 63 C145 75 154 84 166 84 C170 84 173 83 176 81 C172 86 166 88 160 88 C148 88 138 78 138 66 C138 54 148 44 160 44 Z" fill="url(#ttvNarGold)"/>
        <circle cx="56" cy="58" r="2.5" fill="#fde68a"/>
        <circle cx="72" cy="44" r="1.8" fill="#fef3c7" opacity="0.8"/>
        <circle cx="176" cy="100" r="2" fill="#fde68a" opacity="0.85"/>
        <path d="M40 202 C46 132 64 52 110 46 C156 52 174 132 180 202 Z" fill="#0e0d20" stroke="url(#ttvNarGold)" stroke-width="2.4"/>
        <path d="M68 122 C68 82 86 64 110 64 C134 64 152 82 152 122 C152 150 134 166 110 166 C86 166 68 150 68 122 Z" fill="#070713" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="1.8"/>
        <path d="M88 106 Q96 100 104 106 Q96 110 88 106 Z" fill="#fde68a"/>
        <path d="M132 106 Q124 100 116 106 Q124 110 132 106 Z" fill="#fde68a"/>
        <path d="M96 148 L110 138 L124 148 L110 158 Z" fill="url(#ttvNarGold)"/>
        <rect x="102" y="166" width="16" height="24" rx="8" fill="#1e1b4b" stroke="#fbbf24" stroke-width="2.4"/>
        <path d="M94 180 C94 192 126 192 126 180 M110 190 V200" stroke="#fbbf24" stroke-width="2.4" stroke-linecap="round"/>
      </svg>
    `;
  }

  class TaaleelahTvView {
    constructor() {
      this.root = null;
      this.code = "";
      this.pairUrl = "";
      this.joinUrl = "";
      this.tvMode = "tvRoom"; // "tvRoom" (tvRooms/{code}) | "legacySession" (tvSessions/feudRooms/rooms/mafiaRooms)
      this.tvRoom = null;
      this.tvRoomTransport = "firebase";
      this._lastTvRoomBuzzTs = 0;
      this._lastTvRoomSfxTs = 0;
      this._lastPartySfxTs = 0;
      this._tvRoomLastTickSec = null;
      this._seenReactionIds = new Set();
      this._reactionsBaselineDone = false;
      this._stageMountEl = null;
      this._reactionsLayerEl = null;
      this._tvRecapDataUrl = "";
      this._tvRecapSig = "";
      this._audioStateUnsub = null;
      this.connected = false;
      this.loading = true;
      this.errorMessage = "";
      this.session = null;
      this.keypadOpen = false;
      this.keypadValue = "";
      this.keypadBusy = false;
      this.keypadError = "";

      this.soundEnabled = true;
      this.narratorVoiceEnabled = true;
      this.tvVoiceHostEnabled = this._loadTvVoiceHostPref();
      this._lastTvVoiceHostKey = "";
      this._tvVoiceHostUnsub = null;
      this._aiVarState = {
        questionKey: "",
        open: false,
        loading: false,
        playerAnswer: "",
        result: null,
        error: "",
        seq: 0,
        context: null
      };
      this._audioCtx = null;
      this._lastSfxTs = 0;
      this._lastSpokenKey = "";
      this._lastTvRoomNarratorKey = "";

      this._strikeOverlayCount = 0;
      this._strikeOverlayTimer = null;
      this._prevStrikes = 0;
      this._prevRoundKey = "";
      this._feudPrevRoundKey = "";
      this._feudPrevRevealedSet = new Set();
      this._feudJustFlippedSet = new Set();
      this._feudPrevStrikes = 0;
      this._feudPrevPhase = "";
      this._feudLastStrikeTs = 0;
      this._feudStrikeOverlayCount = 0;
      this._feudStrikeOverlayTimer = null;
      this._feudShaking = false;
      this._feudPrevFmWon = false;
      this._feudMatchRoundId = "";
      this._feudIntroActive = false;
      this._feudIntroTimer = null;
      this._feudMultBanner = null;
      this._feudMultBannerTimer = null;
      this._feudScorePop = null;
      this._feudPrevPot = 0;
      this._feudPrevScores = [0, 0];
      this._feudOdometerRafs = [];

      this._timerRaf = null;
      this._mafiaLastTickSec = null;
      this._mafiaNightCueIdx = 0;
      this._mafiaNightCueTimer = null;
      this._mafiaNightKey = "";
      this._tvVideoController = null;
      this._tvVideoDomEl = null;
      this._tvVideoKey = "";
      this._tvVideoLastActionTs = 0;
      this._mountedPlayQuestionKey = "";
      this._lastNonReactionSig = "";
      this._prevHintQuestionId = "";
      this._prevHintCount = 0;
      this._lastRenderedHtml = "";
      this._qrCache = new Map();
      this._keyListener = null;
      this._lastFocusedId = "";
      this._adminAuthUnsub = null;
      this._wantAutoOpenSim = false;
      this._simAutoOpened = false;
      this.pendingBankSync = false;
      this._pendingBankSyncReason = "";
      this._bankSyncBusy = false;
      this._bankToastEl = null;
      this._bankToastTimer = null;
      this._sfxToastEl = null;
      this._sfxToastTimer = null;
      this._manifestPollTimer = null;
      this._lastManifestCheckTs = 0;
      this._platformBankUnsub = null;
      this._platformOverridesUnsub = null;
      this._visibilitySyncHandler = null;
      this._focusSyncHandler = null;
      this._lastSyncedBankVersion = 0;
      this._initialBankBootDone = false;
      this._fwPrevState = null;
    }

    isMatchInProgress() {
      if (this.tvMode === "tvRoom") {
        const status = this.tvRoom && this.tvRoom.meta ? String(this.tvRoom.meta.status || "") : "";
        return status === "playing";
      }
      const s = this.session || {};
      const ds = s.displayState || {};
      const screen = String(ds.screen || "");
      return Boolean(s.status === "playing" && screen && screen !== "lobby" && screen !== "ended");
    }

    _showTvToast(message, variant = "success", durationMs = 4500) {
      if (!message || typeof document === "undefined" || !document.body) return;
      if (!this._bankToastEl || !document.body.contains(this._bankToastEl)) {
        const el = document.createElement("div");
        el.id = "ttv-sync-toast";
        el.className = "ttv-sync-toast";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        document.body.appendChild(el);
        this._bankToastEl = el;
      }
      const toast = this._bankToastEl;
      const icoName = variant === "warning" ? "alert-triangle" : variant === "info" ? "info" : "check-circle";
      toast.innerHTML = `${tvIcon(icoName, "ttv-toast-ico")}<span>${escapeHtml(String(message))}</span>`;
      toast.classList.remove("is-info", "is-warning", "is-success", "is-visible");
      toast.classList.add(
        variant === "warning" ? "is-warning" : variant === "info" ? "is-info" : "is-success"
      );
      // إجبار إعادة تشغيل أنيميشن الظهور بسلاسة
      void toast.offsetWidth;
      toast.classList.add("is-visible");
      if (this._bankToastTimer) clearTimeout(this._bankToastTimer);
      this._bankToastTimer = setTimeout(() => {
        if (this._bankToastEl) {
          this._bankToastEl.classList.remove("is-visible");
        }
        this._bankToastTimer = null;
      }, Math.max(1800, Number(durationMs) || 4500));
    }

    _initBankAutoSync() {
      const platform = window.AlMaidanPlatform;
      if (platform) {
        if (typeof platform.getBankVersion === "function") {
          this._lastSyncedBankVersion = Number(platform.getBankVersion()) || 0;
        }
        if (typeof platform.startRealtimeSync === "function") {
          platform.startRealtimeSync();
        }
        if (typeof platform.on === "function" && !this._platformBankUnsub) {
          this._platformBankUnsub = platform.on("bankVersion", (info) => {
            if (!info || !info.updated) return;
            const nextVer = Number(info.version) || 0;
            const src = String(info.source || "");
            if (
              this._selfSyncingOverrides ||
              src === "tv-manual" ||
              src === "tv-auto-sync" ||
              src.startsWith("tv-join-")
            ) {
              if (nextVer > 0) this._lastSyncedBankVersion = nextVer;
              return;
            }
            const isStartupFirstSync = !this._initialBankBootDone && info.source === "startup" && !info.notifyPlayer;
            if (isStartupFirstSync) {
              if (nextVer > 0) this._lastSyncedBankVersion = nextVer;
              if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.refreshOverridesView === "function") {
                window.TaaleelahTvRoomSync.refreshOverridesView();
              }
              return;
            }
            if (nextVer > 0 && nextVer === this._lastSyncedBankVersion && info.source !== "realtime") {
              return;
            }
            if (nextVer > 0) this._lastSyncedBankVersion = nextVer;
            this._handleDetectedBankUpdate({
              source: "firebase-bankVersion",
              forceOverrides: false
            });
          });
        }
        if (typeof platform.on === "function" && !this._platformOverridesUnsub) {
          this._platformOverridesUnsub = platform.on("liveOverrides", () => {
            if (!this.isMatchInProgress() && window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.refreshOverridesView === "function") {
              window.TaaleelahTvRoomSync.refreshOverridesView();
            }
          });
        }
      }

      if (!this._visibilitySyncHandler) {
        this._visibilitySyncHandler = () => {
          if (document.visibilityState === "visible") {
            this.checkForManifestUpdate({ source: "visibilitychange" });
          }
        };
        document.addEventListener("visibilitychange", this._visibilitySyncHandler);
      }

      if (!this._focusSyncHandler) {
        this._focusSyncHandler = () => {
          this.checkForManifestUpdate({ source: "focus" });
        };
        window.addEventListener("focus", this._focusSyncHandler);
      }

      if (!this._manifestPollTimer) {
        this._manifestPollTimer = setInterval(() => {
          if (document.visibilityState === "hidden") return;
          if (!this.isMatchInProgress()) {
            this.checkForManifestUpdate({ source: "lobby-interval", skipThrottle: true });
          }
        }, 3 * 60 * 1000);
      }
    }

    _cleanupBankAutoSync() {
      if (this._platformBankUnsub) {
        try {
          this._platformBankUnsub();
        } catch (_e) {}
        this._platformBankUnsub = null;
      }
      if (this._platformOverridesUnsub) {
        try {
          this._platformOverridesUnsub();
        } catch (_e) {}
        this._platformOverridesUnsub = null;
      }
      if (this._visibilitySyncHandler) {
        document.removeEventListener("visibilitychange", this._visibilitySyncHandler);
        this._visibilitySyncHandler = null;
      }
      if (this._focusSyncHandler) {
        window.removeEventListener("focus", this._focusSyncHandler);
        this._focusSyncHandler = null;
      }
      if (this._manifestPollTimer) {
        clearInterval(this._manifestPollTimer);
        this._manifestPollTimer = null;
      }
      if (this._bankToastTimer) {
        clearTimeout(this._bankToastTimer);
        this._bankToastTimer = null;
      }
      if (this._sfxToastTimer) {
        clearTimeout(this._sfxToastTimer);
        this._sfxToastTimer = null;
      }
      if (this._sfxToastEl) {
        this._sfxToastEl.classList.remove("is-visible");
      }
    }

    async checkForManifestUpdate({ source = "auto", skipThrottle = false } = {}) {
      const roomSync = window.TaaleelahTvRoomSync;
      if (!roomSync || typeof roomSync.checkForManifestUpdate !== "function") {
        return { ok: false, changed: false };
      }
      const now = Date.now();
      if (!skipThrottle && now - this._lastManifestCheckTs < 5000) {
        return { ok: true, changed: false, throttled: true };
      }
      this._lastManifestCheckTs = now;

      const res = await roomSync.checkForManifestUpdate();
      if (res && res.ok && res.changed) {
        await this._handleDetectedBankUpdate({
          source: `manifest:${source}`,
          forceOverrides: true
        });
      }
      return res;
    }

    async _handleDetectedBankUpdate({ source = "auto-sync", forceOverrides = true } = {}) {
      if (this.isMatchInProgress()) {
        this.pendingBankSync = true;
        this._pendingBankSyncReason = source;
        return { deferred: true, pendingBankSync: true };
      }
      return this._applyBankSyncNow({
        source,
        forceOverrides,
        showAutoToast: true
      });
    }

    async _applyBankSyncNow({ source = "auto-sync", forceOverrides = true, showAutoToast = true } = {}) {
      const roomSync = window.TaaleelahTvRoomSync;
      if (!roomSync || typeof roomSync.reloadFullCategoryBank !== "function") {
        return { ok: false };
      }
      if (this._bankSyncBusy) {
        this.pendingBankSync = true;
        return { ok: true, busy: true };
      }
      this._bankSyncBusy = true;
      this._selfSyncingOverrides = true;
      this.pendingBankSync = false;
      this._pendingBankSyncReason = "";
      try {
        const res = await roomSync.reloadFullCategoryBank({
          forceOverrides,
          bustCache: true,
          source: "tv-auto-sync"
        });
        if (res && res.ok && showAutoToast) {
          this._showTvToast("تم تحديث بنك الأسئلة تلقائياً", "success", 4500);
        }
        return res;
      } catch (_err) {
        return { ok: false };
      } finally {
        this._selfSyncingOverrides = false;
        this._bankSyncBusy = false;
        this._render();
      }
    }

    _flushPendingBankSyncIfReady() {
      if (this.isMatchInProgress()) return;
      if (this.pendingBankSync && !this._bankSyncBusy) {
        this._applyBankSyncNow({
          source: this._pendingBankSyncReason || "pending-after-match",
          forceOverrides: true,
          showAutoToast: true
        }).catch(() => {});
      }
      if (window.SeenJeemPWA && typeof window.SeenJeemPWA.flushPendingSwReloadIfSafe === "function") {
        window.SeenJeemPWA.flushPendingSwReloadIfSafe();
      }
    }

    async forceRefreshQuestionBank() {
      const roomSync = window.TaaleelahTvRoomSync;
      if (!roomSync || typeof roomSync.reloadFullCategoryBank !== "function") {
        this._showTvToast("تعذّر الوصول لبنك الأسئلة حالياً.", "warning", 3500);
        return { ok: false };
      }
      if (this._bankSyncBusy) return { ok: true, busy: true };
      this._bankSyncBusy = true;
      this._selfSyncingOverrides = true;
      this.pendingBankSync = false;
      this._pendingBankSyncReason = "";
      this._render();
      this._showTvToast("جاري مسح الكاش وتحديث بنك الأسئلة...", "info", 3200);
      try {
        if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.clearBankOverridesCache === "function") {
          await window.AlMaidanPlatform.clearBankOverridesCache({ resetVersion: false }).catch(() => {});
        }
        const res = await roomSync.reloadFullCategoryBank({
          forceOverrides: true,
          bustCache: true,
          source: "tv-manual"
        });
        if (res && res.ok) {
          this._showTvToast(
            `تم تحديث بنك الأسئلة (${res.categoriesCount} فئة • ${res.questionsCount.toLocaleString("ar-EG")} سؤال)`,
            "success",
            4800
          );
        } else {
          this._showTvToast("تعذّر تحديث الأسئلة — تحقق من اتصال الإنترنت وحاول مجدداً.", "warning", 4500);
        }
        return res;
      } catch (_err) {
        this._showTvToast("حدث خطأ أثناء تحديث الأسئلة.", "warning", 4500);
        return { ok: false };
      } finally {
        this._selfSyncingOverrides = false;
        this._bankSyncBusy = false;
        this._render();
      }
    }

    getBankSyncStatus() {
      const meta =
        window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.getBankSyncMeta === "function"
          ? window.TaaleelahTvRoomSync.getBankSyncMeta()
          : {};
      return {
        ...meta,
        pendingBankSync: Boolean(this.pendingBankSync),
        busy: Boolean(this._bankSyncBusy),
        matchInProgress: this.isMatchInProgress()
      };
    }

    _isCurrentUserAdmin() {
      try {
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
      } catch (_e) {}
      return false;
    }

    async _openAdminSimulator({ forceOpen = false } = {}) {
      if (!this._isCurrentUserAdmin()) return false;
      try {
        if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
          await window.TaaleelahLazyLoader.ensureBundle("admin:tv-simulator");
        }
        if (window.TaaleelahTvSimulator && this._isCurrentUserAdmin()) {
          return forceOpen
            ? window.TaaleelahTvSimulator.open()
            : window.TaaleelahTvSimulator.toggle();
        }
      } catch (err) {
        try {
          console.warn("[TaaleelahTvView] failed to load admin simulator:", err);
        } catch (_e) {}
      }
      return false;
    }

    _maybeAutoOpenAdminSimulator() {
      if (!this._wantAutoOpenSim || this._simAutoOpened) return;
      if (!this._isCurrentUserAdmin() || !this.code || this.tvMode !== "tvRoom") return;
      this._simAutoOpened = true;
      this._openAdminSimulator({ forceOpen: true });
    }

    init() {
      this.root = document.getElementById("taaleelah-tv-root");
      if (!this.root) return;

      // تجاوز بوابة التسجيل وإخفاء كل واجهات الهاتف/المتصفح
      document.documentElement.classList.add("is-tv-route");
      document.documentElement.classList.remove("auth-gate-locked", "game-lock");
      document.body.classList.add("is-taaleelah-tv-mode", "is-player-view");
      document.body.classList.remove("game-lock", "is-stage16x9-active");

      const authGate = document.getElementById("auth-gate-screen");
      if (authGate) {
        authGate.hidden = true;
        authGate.setAttribute("data-state", "bypassed");
      }
      const setupScreen = document.getElementById("setup-screen");
      const gameScreen = document.getElementById("game-screen");
      if (setupScreen) {
        setupScreen.classList.remove("active");
        setupScreen.hidden = true;
      }
      if (gameScreen) {
        gameScreen.classList.remove("active");
        gameScreen.hidden = true;
      }
      const floatingBug = document.getElementById("btn-floating-bug-report");
      if (floatingBug) floatingBug.hidden = true;
      const mobileBottomNav = document.getElementById("mobile-bottom-nav");
      if (mobileBottomNav) mobileBottomNav.hidden = true;

      this.root.hidden = false;
      this.root.setAttribute("aria-hidden", "false");
      document.title = "تعليلة TV | شاشة العرض للتلفزيون";

      // طلب إبقاء شاشة التلفزيون مستيقظة
      if (window.SeenJeemWakeLock && typeof window.SeenJeemWakeLock.request === "function") {
        try {
          window.SeenJeemWakeLock.request();
        } catch (_e) {}
      }

      // فحص رابط ?sim=1 و ?simEmbed=1 للأدمن فقط + ?room=XXXX لربط التلفزيون بغرفة قائمة (مثل المافيا من الرئيسية)
      try {
        const sp = new URLSearchParams(window.location.search || window.__TAALEELAH_INITIAL_SEARCH__ || "");
        this._wantAutoOpenSim = sp.get("sim") === "1" || sp.get("sim") === "true";
        this._simEmbedMode = sp.get("simEmbed") === "1" && this._isCurrentUserAdmin();
        this._requestedRoomCode = String(sp.get("room") || sp.get("join") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
        if (this._simEmbedMode) {
          document.body.classList.add("is-tv-sim-embed");
        }
      } catch (_e) {
        this._wantAutoOpenSim = false;
        this._simEmbedMode = false;
        this._requestedRoomCode = "";
      }

      // تهيئة صامتة لجلسة المصادقة للتحقق من صلاحية الأدمن دون أي نافذة منبثقة
      if (window.SeenJeemCloudSync) {
        this._lastKnownAdminFlag = this._isCurrentUserAdmin();
        if (typeof window.SeenJeemCloudSync.onChange === "function" && !this._adminAuthUnsub) {
          this._adminAuthUnsub = window.SeenJeemCloudSync.onChange(() => {
            const nowAdmin = this._isCurrentUserAdmin();
            if (nowAdmin !== this._lastKnownAdminFlag) {
              this._lastKnownAdminFlag = nowAdmin;
              this._render();
            }
            this._maybeAutoOpenAdminSimulator();
          });
        }
        if (typeof window.SeenJeemCloudSync.init === "function") {
          try {
            window.SeenJeemCloudSync.init();
          } catch (_e) {}
        }
      }

      this._bindGlobalDpad();
      if (!this._audioStateUnsub && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.onStateChange === "function") {
        this._audioStateUnsub = window.TaaleelahTvAudio.onStateChange((audioState) => {
          const waveEl = document.getElementById("ttv-narrator-wave");
          if (waveEl && audioState) {
            waveEl.classList.toggle("is-speaking", Boolean(audioState.speaking));
          }
          const nightCardEl = document.getElementById("ttv-mafia-character-card");
          if (nightCardEl && audioState) {
            nightCardEl.classList.toggle("is-narrator-speaking", Boolean(audioState.speaking));
          }
          const unlockBanner = document.getElementById("ttv-studio-audio-banner");
          if (unlockBanner && audioState && audioState.unlocked) {
            unlockBanner.remove();
            this._lastRenderedHtml = "";
          }
          this._updateTvVoiceHostButtonState();
        });
      }
      if (!this._pagehideBound) {
        this._pagehideBound = true;
        window.addEventListener("pagehide", () => {
          this._stopTimerLoop();
          this._stopMafiaNightCycle();
          this._stopNarratorSpeech();
          this._stopTvVoiceHost(true);
          if (this._tvVoiceHostUnsub) {
            this._tvVoiceHostUnsub();
            this._tvVoiceHostUnsub = null;
          }
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setAmbienceMode === "function") {
            window.TaaleelahTvAudio.setAmbienceMode("off");
          }
          this._destroyTriviaVideoPlayer();
          this._cleanupBankAutoSync();
          if (this._audioStateUnsub) this._audioStateUnsub();
          if (this._adminAuthUnsub) this._adminAuthUnsub();
          if (window.TaaleelahTvSimulator && typeof window.TaaleelahTvSimulator.close === "function") {
            window.TaaleelahTvSimulator.close();
          }
          if (window.TaaleelahTvSync) window.TaaleelahTvSync.disconnectTv();
          if (window.TaaleelahTvRoomSync) window.TaaleelahTvRoomSync.disconnect();
        });
      }

      // تهيئة مسبقة لنطاقات يوتيوب وتحميل مشغّل الفيديو مسبقاً عند دخول ?mode=tv للأداء الفوري
      if (window.AlMaidanVideoScenePlayer) {
        if (typeof window.AlMaidanVideoScenePlayer.preconnectYouTube === "function") {
          window.AlMaidanVideoScenePlayer.preconnectYouTube();
        }
        if (typeof window.AlMaidanVideoScenePlayer.preloadYouTubeAPI === "function") {
          window.AlMaidanVideoScenePlayer.preloadYouTubeAPI().catch(() => {});
        }
      }

      this._render();
      this._initBankAutoSync();
      if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.ensureFullCategoryBankLoaded === "function") {
        window.TaaleelahTvRoomSync
          .ensureFullCategoryBankLoaded()
          .then(() => {
            this._initialBankBootDone = true;
          })
          .catch(() => {
            this._initialBankBootDone = true;
          });
      } else {
        this._initialBankBootDone = true;
      }
      this._startFreshSession();
    }

    async _startFreshSession() {
      const roomSync = window.TaaleelahTvRoomSync;
      if (roomSync) {
        if (window.TaaleelahTvSync) window.TaaleelahTvSync.disconnectTv();
        this.tvMode = "tvRoom";
        this.session = null;
        this.tvRoom = null;
        this.loading = true;
        this.errorMessage = "";
        this.keypadOpen = false;
        this._lastTvRoomBuzzTs = 0;
        this._lastTvRoomSfxTs = 0;
        this._lastPartySfxTs = 0;
        this._seenReactionIds = new Set();
        this._reactionsBaselineDone = false;
        this._render();

        try {
          let res = null;
          if (this._requestedRoomCode && typeof roomSync.attachTvRoom === "function") {
            const attached = await roomSync.attachTvRoom(this._requestedRoomCode, {
              onRoomUpdate: (roomData, info) => this._handleTvRoomUpdate(roomData, info),
              onConnectionState: (isConn) => {
                this.connected = Boolean(isConn);
                this._updateConnectionPillOnly();
              }
            });
            if (attached && attached.ok) {
              res = attached;
            }
          }
          if (!res) {
            res = await roomSync.createTvRoom({
              onRoomUpdate: (roomData, info) => this._handleTvRoomUpdate(roomData, info),
              onConnectionState: (isConn) => {
                this.connected = Boolean(isConn);
                this._updateConnectionPillOnly();
              }
            });
          }
          this.code = res.roomCode;
          this.joinUrl = res.joinUrl;
          this.pairUrl = res.joinUrl;
          this.tvRoom = res.room;
          this.tvRoomTransport = res.transport || "firebase";
          this.loading = false;
          this._render();
          this._maybeAutoOpenAdminSimulator();
          try {
            if (this._simEmbedMode && window.parent && window.parent !== window) {
              window.parent.postMessage(
                {
                  type: "TAALEELAH_TV_SIM_ROOM_READY",
                  roomCode: res.roomCode,
                  transport: res.transport || "firebase"
                },
                window.location.origin
              );
            }
          } catch (_e) {}
          return;
        } catch (err) {
          this.loading = false;
          this.errorMessage = (err && err.message) || "تعذّر إنشاء غرفة تعليلة TV، يرجى المحاولة مجدداً.";
          this._render();
          return;
        }
      }

      const sync = window.TaaleelahTvSync;
      if (!sync || !sync.isConfigured()) {
        this.loading = false;
        this.errorMessage = "إعدادات Firebase غير مفعّلة على هذا الجهاز.";
        this._render();
        return;
      }
      this.tvMode = "legacySession";
      this.loading = true;
      this.errorMessage = "";
      this.keypadOpen = false;
      this._render();

      try {
        const res = await sync.createTvSession({
          onSessionUpdate: (doc) => this._handleSessionUpdate(doc),
          onConnectionState: (isConn) => {
            this.connected = Boolean(isConn);
            this._updateConnectionPillOnly();
          }
        });
        this.code = res.code;
        this.pairUrl = res.pairUrl;
        this.session = res.session;
        this.loading = false;
        this._render();
      } catch (err) {
        this.loading = false;
        this.errorMessage = (err && err.message) || "تعذّر إنشاء جلسة التلفزيون، يرجى المحاولة مجدداً.";
        this._render();
      }
    }

    _handleTvRoomUpdate(roomData, info) {
      if (!roomData || typeof roomData !== "object") return;
      this.tvRoom = roomData;
      if (info && info.transport) this.tvRoomTransport = info.transport;

      const meta = roomData.meta || {};
      const st = roomData.state || {};
      const buzzer = roomData.buzzer || {};

      // مزامنة ثيم الغرفة لحظياً على شاشة التلفزيون (مع العودة لـ localStorage أو original إن لم يتوفر الحقل)
      this._applySyncedTvTheme(meta.theme || roomData.theme);

      // مزامنة كتم/تشغيل صوت شاشة التلفزيون وصوت الراوي من ريموت المُقدّم لحظياً
      const nextSoundEnabled = !Boolean(meta.tvMuted);
      const nextNarratorEnabled = !Boolean(meta.narratorMuted);
      if (window.TaaleelahTvAudio) {
        if (typeof window.TaaleelahTvAudio.setMuted === "function") {
          window.TaaleelahTvAudio.setMuted(Boolean(meta.tvMuted));
        }
        if (typeof window.TaaleelahTvAudio.setNarratorMuted === "function") {
          window.TaaleelahTvAudio.setNarratorMuted(Boolean(meta.narratorMuted));
        }
      }
      if (this.soundEnabled !== nextSoundEnabled) {
        this.soundEnabled = nextSoundEnabled;
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
          window.SeenJeemAudio.setMuted(!this.soundEnabled, false);
        }
      }
      if (this.narratorVoiceEnabled !== nextNarratorEnabled) {
        this.narratorVoiceEnabled = nextNarratorEnabled;
      }

      // تشغيل صوت الجرس على التلفزيون فقط فور تسجيل فائز جديد (إلا إذا كان الصوت مكتوماً)
      if (buzzer.locked && buzzer.winnerId && Number(buzzer.pressedAtServer) > this._lastTvRoomBuzzTs) {
        this._lastTvRoomBuzzTs = Number(buzzer.pressedAtServer);
        if (!meta.tvMuted) {
          this._playTvSfx("buzzer");
        }
      }

      // تشغيل مؤثرات التقييم / الفوز / الكشف على التلفزيون
      if (st.sfx && st.sfx.type && Number(st.sfx.ts) > this._lastTvRoomSfxTs) {
        const isFirstOld = this._lastTvRoomSfxTs === 0 && Date.now() - Number(st.sfx.ts) > 4000;
        this._lastTvRoomSfxTs = Number(st.sfx.ts);
        if (!isFirstOld && !meta.tvMuted) {
          this._playTvSfx(st.sfx.type);
        }
      }

      // تشغيل مؤثرات ألعاب الحفلات + حزمة أصوات الراوي الاحترافية (MP3) عبر الطابور غير القاطع على التلفزيون فقط
      const pgPub = roomData.partyGame && roomData.partyGame.public;
      if (pgPub && (pgPub.gameType === "mafia" || pgPub.gameType === "out_of_loop")) {
        preloadTvPartyCardsOnce();
      }
      let playedPartySfxNow = false;
      if (pgPub && pgPub.sfx && pgPub.sfx.type && Number(pgPub.sfx.ts) > this._lastPartySfxTs) {
        const isFirstOldPg = this._lastPartySfxTs === 0 && Date.now() - Number(pgPub.sfx.ts) > 4000;
        this._lastPartySfxTs = Number(pgPub.sfx.ts);
        if (!isFirstOldPg && !meta.tvMuted) {
          this._playTvSfx(pgPub.sfx.type);
          playedPartySfxNow = true;
        }
      }
      if (pgPub && pgPub.gameType === "audience_challenge" && meta.status === "playing") {
        this._syncTvFeudAudioAndEffects(pgPub, Boolean(meta.tvMuted), playedPartySfxNow);
      } else if (this._feudPrevRoundKey || this._feudMatchRoundId) {
        this._feudPrevRoundKey = "";
        this._feudMatchRoundId = "";
        this._feudPrevRevealedSet.clear();
        this._feudJustFlippedSet.clear();
        this._feudPrevStrikes = 0;
        this._feudPrevPhase = "";
        this._feudPrevFmWon = false;
        this._feudScorePop = null;
        this._dismissTvFeudIntro(true);
        this._clearTvFeudMultBanner();
        this._cancelTvFeudOdometers();
        this._feudPendingFaceoff = false;
        if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.stopFeudBgm === "function") {
          window.TaaleelahTvAudio.stopFeudBgm();
        }
        if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.stopFeudAnnouncer === "function") {
          window.TaaleelahTvAudio.stopFeudAnnouncer();
        }
      }
      if (pgPub && pgPub.gameType === "mafia") {
        if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.preloadMafiaNarratorAudio === "function") {
          window.TaaleelahTvAudio.preloadMafiaNarratorAudio();
        }
        this._syncTvMafiaAmbience(pgPub, meta);
        const resolvedCueKey = this._resolveMafiaNarratorCueKey(pgPub);
        const hasPayload = Boolean(pgPub.narratorPayload && (pgPub.narratorPayload.fullText || pgPub.narratorPayload.leadIn));
        const speechKey =
          pgPub.narratorSpeechKey ||
          (resolvedCueKey
            ? `${pgPub.roundId}:${pgPub.phase}:${pgPub.nightNumber || 1}:${pgPub.nightStep || ""}:${pgPub.nightStepStage || ""}:${pgPub.revoteCount || 0}:${resolvedCueKey}`
            : hasPayload
              ? `${pgPub.roundId}:${pgPub.phase}:${pgPub.nightNumber || 1}:${pgPub.narratorPayload.eventType || "ann"}`
              : "");
        if ((hasPayload || resolvedCueKey || pgPub.narratorCaption) && speechKey && speechKey !== this._lastTvRoomNarratorKey) {
          this._lastTvRoomNarratorKey = speechKey;
          if (!meta.tvMuted && !meta.narratorMuted && window.TaaleelahTvAudio) {
            if (hasPayload && typeof window.TaaleelahTvAudio.playMafiaAnnouncement === "function") {
              window.TaaleelahTvAudio.playMafiaAnnouncement(pgPub.narratorPayload, { speechKey });
            } else if (resolvedCueKey && typeof window.TaaleelahTvAudio.playNarratorCue === "function") {
              window.TaaleelahTvAudio.playNarratorCue(resolvedCueKey, pgPub.narratorCaption || "", { speechKey });
            } else if (pgPub.narratorCaption && typeof window.TaaleelahTvAudio.playMafiaAnnouncement === "function") {
              window.TaaleelahTvAudio.playMafiaAnnouncement(pgPub.narratorCaption, { speechKey });
            } else if (pgPub.narratorCaption && typeof window.TaaleelahTvAudio.speakNarrator === "function") {
              window.TaaleelahTvAudio.speakNarrator(pgPub.narratorCaption, { speechKey });
            }
          }
        }
      } else if (!pgPub || pgPub.gameType !== "mafia") {
        if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setAmbienceMode === "function") {
          window.TaaleelahTvAudio.setAmbienceMode("off");
        }
        if (this._lastTvRoomNarratorKey) {
          this._lastTvRoomNarratorKey = "";
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.stopNarrator === "function") {
            window.TaaleelahTvAudio.stopNarrator({ clearQueue: true, reason: "game_exit" });
          }
        }
      }

      // ضمان وجود طبقة التفاعلات الحية المستقلة قبل توليد الفقاعات حتى لا تضيع أي فقاعة
      this._ensureRootMounts();
      this._processIncomingReactions(roomData);
      if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.pruneOldReactions === "function") {
        window.TaaleelahTvRoomSync.pruneOldReactions(roomData);
      }

      // منع إعادة رسم الشاشة بالكامل عند وصول تفاعلات حية (Reactions) فقط بدون تغيّر حالة اللعب
      const nonReactionSig = JSON.stringify({
        meta: roomData.meta || null,
        state: roomData.state || null,
        buzzer: roomData.buzzer || null,
        partyGame: roomData.partyGame ? roomData.partyGame.public || null : null,
        players: roomData.players || null
      });
      const onlyReactionsChanged = Boolean(this._lastNonReactionSig && nonReactionSig === this._lastNonReactionSig);
      this._lastNonReactionSig = nonReactionSig;

      if (!onlyReactionsChanged) {
        this._render();
        this._syncTimerLoop();
        this._syncTriviaVideoPlayer();
        this._syncTvVoiceHostForTrivia();
        this._syncTvFinalWagerEffects(roomData, pgPub, Boolean(meta.tvMuted), playedPartySfxNow);
      }

      if (meta.status === "ended") {
        this._ensureTvRecapCardPreview(roomData);
      } else {
        this._tvRecapDataUrl = "";
        this._tvRecapSig = "";
      }

      if (meta.status !== "playing") {
        this._flushPendingBankSyncIfReady();
      }
    }

    _processIncomingReactions(roomData) {
      const rxMap = (roomData && roomData.reactions) || {};
      const allEntries = Object.keys(rxMap)
        .map((id) => ({ id, ...rxMap[id] }))
        .filter((rx) => rx && rx.content)
        .sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));

      // في أول لقطة للغرفة فقط: نتجاهل التفاعلات القديمة جداً قبل فتح التلفزيون
      // وبعدها نعتمد حصراً على reactionId الجديد بدون مقارنة ساعة الجوال بساعة التلفزيون (Zero Clock-Skew Bug)
      if (!this._reactionsBaselineDone) {
        this._reactionsBaselineDone = true;
        const roomSync = window.TaaleelahTvRoomSync;
        const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
        allEntries.forEach((rx) => {
          this._seenReactionIds.add(rx.id);
          const ageMs = Number(rx.ts) > 0 ? nowServer - Number(rx.ts) : 0;
          if (ageMs >= -15000 && ageMs <= 15000) {
            this._spawnReactionBubble(rx);
          }
        });
        return;
      }

      const fresh = allEntries.filter((rx) => !this._seenReactionIds.has(rx.id));
      fresh.forEach((rx) => {
        this._seenReactionIds.add(rx.id);
        this._spawnReactionBubble(rx);
      });

      // الحفاظ على حجم Set منخفضاً
      if (this._seenReactionIds.size > 160) {
        const arr = Array.from(this._seenReactionIds).slice(-80);
        this._seenReactionIds = new Set(arr);
      }
    }

    _spawnReactionBubble(rx) {
      this._ensureRootMounts();
      if (!this._reactionsLayerEl) return;
      const MAX_BUBBLES = 8;
      while (this._reactionsLayerEl.children.length >= MAX_BUBBLES) {
        this._reactionsLayerEl.removeChild(this._reactionsLayerEl.firstElementChild);
      }

      const bubble = document.createElement("div");
      const isPhrase = rx.type === "phrase" || String(rx.content || "").length > 3;
      const driftX = Math.round((Math.random() - 0.5) * 34);
      const laneOffset = (this._reactionsLayerEl.children.length % 3) * 18;
      bubble.className = `ttv-rx-bubble${isPhrase ? " is-phrase" : ""}${rx.senderRole === "audience" ? " is-audience" : ""}`;
      bubble.style.setProperty("--rx-drift", `${driftX + laneOffset}px`);
      bubble.innerHTML = `
        <span class="ttv-rx-content">${escapeHtml(String(rx.content || ""))}</span>
        <span class="ttv-rx-sender">${rx.senderRole === "audience" ? tvIcon("eye", "ttv-rx-aud-ico") : ""}${escapeHtml(String(rx.senderName || ""))}</span>
      `;
      const removeBubble = () => {
        if (bubble.parentNode) bubble.parentNode.removeChild(bubble);
      };
      bubble.addEventListener("animationend", removeBubble, { once: true });
      setTimeout(removeBubble, 3900);
      this._reactionsLayerEl.appendChild(bubble);
    }

    async _ensureTvRecapCardPreview(roomData) {
      const gen = window.TaaleelahTvRecapCard;
      if (!gen || !roomData || !roomData.meta || roomData.meta.status !== "ended") return;
      const st = roomData.state || {};
      const pgPub = roomData.partyGame && roomData.partyGame.public;
      const pgUpd = (pgPub && pgPub.updatedAt) || 0;
      const oolScoresSig = pgPub && pgPub.gameType === "out_of_loop"
        ? JSON.stringify(pgPub.playerScores || pgPub.scores || {})
        : "";
      const sig = `${this.code}|${(st.teamScores && st.teamScores.A) || 0}|${(st.teamScores && st.teamScores.B) || 0}|${oolScoresSig}|${Object.keys(roomData.players || {}).length}|${st.updatedAt || 0}|${pgUpd}`;
      if (sig === this._tvRecapSig && this._tvRecapDataUrl) return;
      this._tvRecapSig = sig;
      try {
        const { canvas } = await gen.generateStoryCanvas(roomData, this.code);
        this._tvRecapDataUrl = canvas.toDataURL("image/png");
        const img = document.getElementById("ttv-recap-preview-img");
        if (img) {
          img.src = this._tvRecapDataUrl;
          img.hidden = false;
        }
      } catch (_e) {}
    }

    async _attachToRoomCode(rawCode) {
      const sync = window.TaaleelahTvSync;
      if (!sync) return;
      const clean = sync.normalizeSessionCode(rawCode);
      if (clean.length < 4) {
        this.keypadError = "أدخل 4 أحرف أو أرقام على الأقل.";
        this._render();
        return;
      }
      this.keypadBusy = true;
      this.keypadError = "";
      this._render();

      try {
        if (window.TaaleelahTvRoomSync) window.TaaleelahTvRoomSync.disconnect();
        this.tvMode = "legacySession";
        this.tvRoom = null;
        const res = await sync.attachTvToExistingCode(clean, {
          onSessionUpdate: (doc) => this._handleSessionUpdate(doc),
          onConnectionState: (isConn) => {
            this.connected = Boolean(isConn);
            this._updateConnectionPillOnly();
          }
        });
        this.code = res.code;
        this.pairUrl = res.pairUrl;
        this.keypadBusy = false;
        this.keypadOpen = false;
        this.keypadValue = "";
        this._render();
      } catch (err) {
        this.keypadBusy = false;
        this.keypadError = (err && err.message) || "تعذّر الاتصال بالكود المطلوب.";
        this._render();
      }
    }

    _handleSessionUpdate(doc) {
      if (!doc || typeof doc !== "object") return;
      this.session = doc;

      // مزامنة ثيم الجلسة لحظياً على شاشة التلفزيون (مع العودة لـ localStorage أو original إن لم يتوفر)
      this._applySyncedTvTheme(
        doc.theme || (doc.displayState && doc.displayState.payload && doc.displayState.payload.theme)
      );

      // 1) تشغيل المؤثرات الصوتية على سماعات التلفزيون فور تغيّر sfx.ts
      if (doc.sfx && doc.sfx.type && Number(doc.sfx.ts) > this._lastSfxTs) {
        const isFirstLoadOldSfx = this._lastSfxTs === 0 && Date.now() - Number(doc.sfx.ts) > 4000;
        this._lastSfxTs = Number(doc.sfx.ts);
        if (!isFirstLoadOldSfx) {
          this._playTvSfx(doc.sfx.type);
          if (doc.sfx.type === "wrong" && doc.gameId === "audience-challenge") {
            const p = (doc.displayState && doc.displayState.payload) || {};
            const count = Math.max(1, Math.min(3, Number(p.strikes) || 1));
            this._flashStrikeOverlay(count);
          }
        }
      }

      // 2) اكتشاف زيادة الأخطاء (X) في تحدي الجمهور لتفعيل طبقة X الحمراء الضخمة
      if (doc.gameId === "audience-challenge" && doc.displayState && doc.displayState.payload) {
        const p = doc.displayState.payload;
        const rk = String(p.roundKey || "");
        const strikes = Number(p.strikes) || 0;
        if (rk !== this._prevRoundKey) {
          this._prevRoundKey = rk;
          this._prevStrikes = strikes;
        } else if (strikes > this._prevStrikes) {
          this._prevStrikes = strikes;
          this._flashStrikeOverlay(Math.max(1, Math.min(3, strikes)));
        } else {
          this._prevStrikes = strikes;
        }
      }

      this._render();
      this._syncTimerLoop();
      this._syncMafiaNightCycle();
      this._syncTriviaVideoPlayer();
      this._syncTvVoiceHostForTrivia();
      this._syncHintScrollAndAnimation();
      this._maybeSpeakMafiaNarrator(doc);
      if (!this.isMatchInProgress()) {
        this._flushPendingBankSyncIfReady();
      }
    }

    _flashStrikeOverlay(count) {
      if (this._strikeOverlayTimer) clearTimeout(this._strikeOverlayTimer);
      this._strikeOverlayCount = Math.max(1, Math.min(3, Number(count) || 1));
      this._render();
      this._strikeOverlayTimer = setTimeout(() => {
        this._strikeOverlayCount = 0;
        this._strikeOverlayTimer = null;
        this._render();
      }, 1350);
    }

    _applySyncedTvTheme(rawTheme) {
      const valid = { original: true, retro: true, majlis: true };
      const val = typeof rawTheme === "string" ? rawTheme.trim().toLowerCase() : "";
      let resolved = "";
      if (valid[val]) {
        resolved = val;
      } else if (window.TaaleelahTheme && typeof window.TaaleelahTheme.load === "function") {
        resolved = window.TaaleelahTheme.load();
      } else {
        resolved = "original";
      }
      this.activeTheme = resolved;
      if (window.TaaleelahTheme && typeof window.TaaleelahTheme.apply === "function") {
        window.TaaleelahTheme.apply(resolved, { persist: false });
      } else {
        document.documentElement.dataset.theme = resolved;
      }
      const themeBtn = document.getElementById("ttv-btn-theme-cycle");
      if (themeBtn) {
        const labels = { original: "الأصلي", retro: "أركيد", majlis: "مجلس" };
        themeBtn.innerHTML = `${tvIcon("palette")}<span>${labels[resolved] || "الأصلي"}</span>`;
      }
    }

    cycleTvTheme() {
      const order = ["original", "retro", "majlis"];
      const current =
        (window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
          ? window.TaaleelahTheme.getCurrent()
          : this.activeTheme) || "original";
      const next = order[(order.indexOf(current) + 1) % order.length];
      this.activeTheme = next;
      if (window.TaaleelahTheme && typeof window.TaaleelahTheme.apply === "function") {
        window.TaaleelahTheme.apply(next, { persist: true });
      } else {
        document.documentElement.dataset.theme = next;
      }
      if (this.tvMode === "tvRoom" && window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.setRoomTheme === "function") {
        window.TaaleelahTvRoomSync.setRoomTheme(next).catch(() => {});
      } else if (window.TaaleelahTvSync && typeof window.TaaleelahTvSync.setSessionTheme === "function") {
        window.TaaleelahTvSync.setSessionTheme(next).catch(() => {});
      }
      const themeBtn = document.getElementById("ttv-btn-theme-cycle");
      if (themeBtn) {
        const labels = { original: "الأصلي", retro: "أركيد", majlis: "مجلس" };
        themeBtn.innerHTML = `${tvIcon("palette")}<span>${labels[next] || "الأصلي"}</span>`;
      }
    }

    _updateConnectionPillOnly() {
      const pill = document.getElementById("ttv-conn-pill");
      if (!pill) return;
      pill.className = `ttv-conn-pill ${this.connected ? "is-on" : "is-off"}`;
      pill.innerHTML = tvConnMarkup(this.connected);
    }

    /* =========================================================
       محرك الصوت على التلفزيون (Web Audio API TV Sound Engine)
       ========================================================= */
    _ensureAudioUnlocked() {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx && !this._audioCtx) {
          this._audioCtx = new Ctx();
        }
        if (this._audioCtx && this._audioCtx.state === "suspended") {
          this._audioCtx.resume().catch(() => {});
        }
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
          window.SeenJeemAudio.setMuted(false, false);
        }
      } catch (_err) {}
    }

    toggleTvSound() {
      this.soundEnabled = !this.soundEnabled;
      if (window.TaaleelahTvAudio) {
        window.TaaleelahTvAudio.setMuted(!this.soundEnabled);
        if (this.soundEnabled) window.TaaleelahTvAudio.unlock({ silent: true });
      }
      if (this.tvMode === "tvRoom" && window.TaaleelahTvRoomSync) {
        window.TaaleelahTvRoomSync.setTvMutedFromTv(!this.soundEnabled).catch(() => {});
      }
      if (this._tvVideoController && typeof this._tvVideoController.setMuted === "function") {
        this._tvVideoController.setMuted(!this.soundEnabled);
      }
      if (this.soundEnabled) {
        this._ensureAudioUnlocked();
        if (this.narratorVoiceEnabled && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.unlockSpeech === "function") {
          window.TaaleelahTvAudio.unlockSpeech({ playTestClip: true });
        } else {
          this._playTvSfx("correct");
        }
        if (this.narratorVoiceEnabled && this.session && this.session.gameId === "mafia") {
          this._lastSpokenKey = "";
          this._maybeSpeakMafiaNarrator(this.session);
        }
      } else {
        this._stopNarratorSpeech();
        this._stopTvVoiceHost(false);
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
          window.SeenJeemAudio.setMuted(true, false);
        }
      }
      this._render();
      this._syncTriviaVideoPlayer();
      this._syncTvVoiceHostForTrivia();
    }

    _loadTvVoiceHostPref() {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          return window.localStorage.getItem("taaleelah_tv_voice_host_v1") === "1";
        }
      } catch (_err) {}
      return false;
    }

    _saveTvVoiceHostPref(enabled) {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem("taaleelah_tv_voice_host_v1", enabled ? "1" : "0");
        }
      } catch (_err) {}
    }

    _ensureTvVoiceHostStateSubscription() {
      if (this._tvVoiceHostUnsub) return;
      const vh = typeof window !== "undefined" ? window.TaaleelahVoiceHost : null;
      if (vh && typeof vh.onStateChange === "function") {
        this._tvVoiceHostUnsub = vh.onStateChange(() => {
          this._updateTvVoiceHostButtonState();
        });
      }
    }

    _getTvAnnouncerUiState() {
      const tvAudio = typeof window !== "undefined" ? window.TaaleelahTvAudio : null;
      const speaking = Boolean(
        tvAudio && typeof tvAudio.isTvAnnouncerSpeaking === "function" && tvAudio.isTvAnnouncerSpeaking()
      );
      const loading = Boolean(
        tvAudio && typeof tvAudio.isTvAnnouncerLoading === "function" && tvAudio.isTvAnnouncerLoading()
      );
      const isTvMuted = Boolean(
        !this.soundEnabled || (this.tvMode === "tvRoom" && this.tvRoom && this.tvRoom.meta && this.tvRoom.meta.tvMuted)
      );
      return { speaking, loading, isTvMuted };
    }

    _updateTvVoiceHostButtonState() {
      const { speaking, loading, isTvMuted } = this._getTvAnnouncerUiState();
      const isVoiceOn = Boolean(this.tvVoiceHostEnabled && !isTvMuted);

      const btn = document.getElementById("ttv-btn-voice-host-toggle");
      if (btn) {
        btn.classList.toggle("is-voice-on", isVoiceOn);
        btn.classList.toggle("is-speaking", Boolean(speaking && !isTvMuted));
        btn.classList.toggle("is-loading", Boolean(loading && !isTvMuted));
        btn.setAttribute("aria-pressed", String(Boolean(this.tvVoiceHostEnabled)));
        const iconName =
          speaking && !isTvMuted
            ? "audio-lines"
            : loading && !isTvMuted
              ? "radio"
              : this.tvVoiceHostEnabled
                ? "mic"
                : "mic-off";
        const nextHtml = `${tvIcon(iconName)}<span>المذيع الصوتي</span>`;
        if (btn.innerHTML !== nextHtml) {
          btn.innerHTML = nextHtml;
        }
      }

      if (this.root) {
        const replayBtns = this.root.querySelectorAll("[data-ttv-replay-question]");
        replayBtns.forEach((rBtn) => {
          rBtn.classList.toggle("is-speaking", Boolean(speaking && !isTvMuted));
          rBtn.classList.toggle("is-loading", Boolean(loading && !isTvMuted));
          rBtn.setAttribute("aria-busy", String(Boolean(loading)));
          const rIcon = speaking && !isTvMuted ? "audio-lines" : loading && !isTvMuted ? "radio" : "repeat";
          const nextReplayHtml = `${tvIcon(rIcon)}<span>إعادة القراءة</span>`;
          if (rBtn.innerHTML !== nextReplayHtml) {
            rBtn.innerHTML = nextReplayHtml;
          }
        });
      }
    }

    _renderQuestionReplayButtonHtml(questionText, extraCls = "") {
      const clean = String(questionText || "").trim();
      if (!clean) return "";
      const { speaking, loading, isTvMuted } = this._getTvAnnouncerUiState();
      const isActiveSpeak = Boolean(speaking && !isTvMuted);
      const isActiveLoad = Boolean(loading && !isTvMuted);
      const iconName = isActiveSpeak ? "audio-lines" : isActiveLoad ? "radio" : "repeat";
      return `<button
        type="button"
        id="ttv-btn-replay-question"
        class="ttv-dpad-btn ttv-q-replay-btn${isActiveSpeak ? " is-speaking" : ""}${isActiveLoad ? " is-loading" : ""}${extraCls ? ` ${extraCls}` : ""}"
        data-tv-focusable="true"
        data-tv-focus-id="replay-question"
        data-ttv-replay-question="1"
        aria-busy="${String(isActiveLoad)}"
        aria-label="إعادة قراءة السؤال بصوت المذيع"
        title="إعادة قراءة السؤال بصوت المذيع"
      >${tvIcon(iconName)}<span>إعادة القراءة</span></button>`;
    }

    _stopTvVoiceHost(clearKey = false) {
      if (clearKey) {
        this._lastTvVoiceHostKey = "";
      }
      const tvAudio = typeof window !== "undefined" ? window.TaaleelahTvAudio : null;
      if (tvAudio && typeof tvAudio.stopTvAnnouncement === "function") {
        tvAudio.stopTvAnnouncement();
      }
      const vh = typeof window !== "undefined" ? window.TaaleelahVoiceHost : null;
      if (vh && typeof vh.stop === "function") {
        vh.stop();
      }
    }

    _getCurrentTvQuestionSpeechContext() {
      const empty = {
        active: false,
        questionText: "",
        key: "",
        hasMediaAudio: false
      };

      if (this.tvMode === "tvRoom") {
        const room = this.tvRoom || {};
        const meta = room.meta || {};
        if (meta.status !== "playing") return empty;
        const pgPub = room.partyGame && room.partyGame.public;

        if (pgPub && pgPub.gameType === "final_wager") {
          const cleanFwQ = String(pgPub.questionText || "").trim();
          if (pgPub.stage === "question" && cleanFwQ) {
            return {
              active: true,
              questionText: cleanFwQ,
              key: `tvRoom:fw:${pgPub.roundId || ""}:${cleanFwQ}`,
              hasMediaAudio: false
            };
          }
          return { active: false, questionText: cleanFwQ, key: "", hasMediaAudio: false };
        }

        if (pgPub && pgPub.gameType === "audience_challenge") {
          const cleanFeudQ = String(pgPub.question || "").trim();
          const isReadablePhase =
            !this._feudIntroActive &&
            pgPub.phase !== "fast_money" &&
            pgPub.phase !== "round_end" &&
            pgPub.phase !== "ended";
          if (isReadablePhase && cleanFeudQ) {
            return {
              active: true,
              questionText: cleanFeudQ,
              key: `tvRoom:feud:${pgPub.roundId || pgPub.roundNumber || ""}:${cleanFeudQ}`,
              hasMediaAudio: false
            };
          }
          return { active: false, questionText: cleanFeudQ, key: "", hasMediaAudio: false };
        }

        if (pgPub && pgPub.gameType) return empty;

        const st = room.state || {};
        if (st.activeGame === "trivia" && st.board && st.board.view === "board") {
          return empty;
        }
        const memInfo = this._resolveTvMemoryPhase(st, Boolean(st.showAnswer));
        if (memInfo.isMemory && memInfo.phase === "viewing") {
          return empty;
        }
        const tvRoomSplit =
          window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.splitVisualQuestionCaption === "function"
            ? window.AlMaidanSmartImage.splitVisualQuestionCaption(st, {
                categoryId: st.categoryId,
                categoryName: st.categoryName
              })
            : { cleanQuestion: String(st.questionText || "").trim() };
        const cleanText = String(tvRoomSplit.cleanQuestion || st.questionText || "").trim();
        const vt = String(st.visualType || st.type || "normal").trim().toLowerCase();
        const hasMediaAudio = Boolean(
          vt === "audio" ||
            vt === "video" ||
            (st.audioUrl && String(st.audioUrl).trim()) ||
            (st.videoId && String(st.videoId).trim()) ||
            (st.videoUrl && String(st.videoUrl).trim()) ||
            (st.videoScene && (st.videoScene.videoId || st.videoScene.videoUrl))
        );
        if (st.showAnswer) {
          return { active: false, questionText: cleanText, key: "", hasMediaAudio };
        }
        if (!cleanText) return empty;
        return {
          active: true,
          questionText: cleanText,
          key: `tvRoom:${st.questionId || st.questionIndex || ""}:${cleanText}`,
          hasMediaAudio
        };
      }

      // وضع الجلسة المزدوجة التقليدي (legacySession)
      const s = this.session || {};
      const ds = s.displayState || {};
      const screen = ds.screen || "";
      const p = ds.payload || {};
      if (s.status !== "playing") return empty;

      if (s.gameId === "audience-challenge") {
        const cleanLegacyFeud = String(p.question || "").trim();
        const isReadable =
          screen !== "winner" &&
          screen !== "fast-money" &&
          (p.awardedToTeam === null || p.awardedToTeam === undefined);
        if (isReadable && cleanLegacyFeud) {
          return {
            active: true,
            questionText: cleanLegacyFeud,
            key: `legacy:feud:${p.roundKey || p.roundNumber || ""}:${cleanLegacyFeud}`,
            hasMediaAudio: false
          };
        }
        return { active: false, questionText: cleanLegacyFeud, key: "", hasMediaAudio: false };
      }

      if (s.gameId !== "trivia" || (screen !== "question" && screen !== "reveal")) {
        return empty;
      }
      const qv = p.questionView || p.currentQuestion || p;
      const isRevealed = Boolean(screen === "reveal" || qv.answerRevealed || p.answerRevealed);
      const legacyMemInfo = this._resolveTvMemoryPhase(qv, false);
      if (
        legacyMemInfo.isMemory &&
        (legacyMemInfo.phase === "viewing" || legacyMemInfo.phase === "loading" || legacyMemInfo.phase === "ready")
      ) {
        return empty;
      }
      const smartVis =
        window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.splitVisualQuestionCaption === "function"
          ? window.AlMaidanSmartImage.splitVisualQuestionCaption(qv, {
              categoryId: qv.categoryId,
              categoryName: qv.categoryName
            })
          : { cleanQuestion: String((qv && qv.questionText) || "").trim() };
      const cleanText = String(smartVis.cleanQuestion || (qv && qv.questionText) || "").trim();
      const vt = String((qv && (qv.visualType || qv.type)) || "normal").trim().toLowerCase();
      const vs = qv && (qv.videoScene || (vt === "video" ? qv : null));
      const hasMediaAudio = Boolean(
        vt === "audio" ||
          vt === "video" ||
          (qv && qv.audioUrl && String(qv.audioUrl).trim()) ||
          (vs && (vs.videoId || vs.videoUrl)) ||
          (qv && (qv.videoId || qv.videoUrl))
      );
      if (isRevealed) {
        return { active: false, questionText: cleanText, key: "", hasMediaAudio };
      }
      if (!cleanText) return empty;
      return {
        active: true,
        questionText: cleanText,
        key: `legacy:${(qv && qv.questionId) || ""}:${cleanText}`,
        hasMediaAudio
      };
    }

    _speakTvQuestionWithStudioVoice(text, { force = false } = {}) {
      const clean = String(text || "").trim();
      if (!clean) return;
      const tvAudio = typeof window !== "undefined" ? window.TaaleelahTvAudio : null;
      if (!tvAudio || typeof tvAudio.speakTvQuestion !== "function") return;

      Promise.resolve(
        tvAudio.speakTvQuestion(clean, {
          voiceStyle: "studio",
          force: Boolean(force)
        })
      )
        .then((res) => {
          if (!res || res.ok) return;
          if (force) {
            if (res.reason === "rate_limited") {
              this._showTvToast("تم الوصول للحد اليومي للمذيع الصوتي — يرجى المحاولة غداً.", "info");
            } else if (res.reason === "offline") {
              this._showTvToast("المذيع الصوتي يحتاج اتصالاً بالإنترنت.", "info");
            }
          }
        })
        .catch(() => {});
    }

    replayCurrentTvQuestion() {
      const ctx = this._getCurrentTvQuestionSpeechContext();
      if (!ctx.questionText) return;
      const { isTvMuted } = this._getTvAnnouncerUiState();
      if (isTvMuted) {
        this._showTvToast("الصوت مكتوم حالياً — فعّل الصوت لسماع المذيع.", "info");
        return;
      }
      this._ensureAudioUnlocked();
      this._speakTvQuestionWithStudioVoice(ctx.questionText, { force: true });
    }

    _resetTvAiVarState({ cancelRequest = true, questionKey = "" } = {}) {
      if (!this._aiVarState) {
        this._aiVarState = {
          questionKey: "",
          open: false,
          loading: false,
          playerAnswer: "",
          result: null,
          error: "",
          seq: 0,
          context: null
        };
      }
      this._aiVarState.seq += 1;
      this._aiVarState.questionKey = String(questionKey || "");
      this._aiVarState.open = false;
      this._aiVarState.loading = false;
      this._aiVarState.playerAnswer = "";
      this._aiVarState.result = null;
      this._aiVarState.error = "";
      if (!questionKey) {
        this._aiVarState.context = null;
      }
      if (cancelRequest && window.TaaleelahVarJudge && typeof window.TaaleelahVarJudge.cancelPending === "function") {
        window.TaaleelahVarJudge.cancelPending();
      }
    }

    _syncTvAiVarContext(ctx) {
      if (!ctx || !ctx.revealed || !ctx.question || !ctx.officialAnswer) {
        if (this._aiVarState && (this._aiVarState.questionKey || this._aiVarState.open || this._aiVarState.result)) {
          this._resetTvAiVarState({ cancelRequest: true, questionKey: "" });
        }
        return false;
      }
      const key = String(ctx.questionKey || `${ctx.question}::${ctx.officialAnswer}`);
      if (!this._aiVarState || this._aiVarState.questionKey !== key) {
        this._resetTvAiVarState({ cancelRequest: true, questionKey: key });
      }
      this._aiVarState.context = {
        questionKey: key,
        question: String(ctx.question || "").trim(),
        officialAnswer: String(ctx.officialAnswer || "").trim(),
        teamName: String(ctx.teamName || "").trim(),
        categoryName: String(ctx.categoryName || "").trim()
      };
      return true;
    }

    _renderTvAiVarInnerHtml(ctx) {
      if (!this._syncTvAiVarContext(ctx)) return "";
      const st = this._aiVarState;
      const res = st.result;

      let resultHtml = "";
      if (res) {
        const verdict = String(res.verdict || "").toUpperCase();
        const metaMap = {
          ACCEPTED: { cls: "is-accepted", icon: "check-circle", label: "مقبولة" },
          REJECTED: { cls: "is-rejected", icon: "x-circle", label: "مرفوضة" },
          PARTIAL: { cls: "is-partial", icon: "alert-triangle", label: "جزئية" }
        };
        const meta = metaMap[verdict] || metaMap.PARTIAL;
        const conf = Number.isFinite(Number(res.confidence)) ? Math.round(Number(res.confidence)) : 75;
        const remHtml =
          typeof res.remaining === "number" && Number.isFinite(res.remaining)
            ? `<span class="ttv-ai-var-conf-pill">متبقي اليوم: ${res.remaining}</span>`
            : "";

        resultHtml = `
          <div class="ttv-ai-var-card ${meta.cls}" aria-live="polite">
            <div class="ttv-ai-var-card-top">
              <span class="ttv-ai-var-badge">${tvIcon(meta.icon)}<span>${meta.label}</span></span>
              <div class="ttv-ai-var-meta">
                <span class="ttv-ai-var-conf-pill">ثقة ${conf}%</span>
                ${remHtml}
              </div>
            </div>
            <div class="ttv-ai-var-headline">${escapeHtml(res.headline || "")}</div>
            ${res.reason ? `<p class="ttv-ai-var-reason">${escapeHtml(res.reason)}</p>` : ""}
            ${
              res.hostLine
                ? `
                  <div class="ttv-ai-var-hostline-row">
                    <p class="ttv-ai-var-hostline">${escapeHtml(res.hostLine)}</p>
                    <button
                      type="button"
                      class="ttv-ai-var-speak-btn"
                      data-ttv-ai-var-speak="1"
                      data-tv-focusable="true"
                      data-tv-focus-id="ai-var-speak"
                    >
                      ${tvIcon("volume-2")}
                      <span>اسمع قرار الحكم</span>
                    </button>
                  </div>
                `
                : ""
            }
          </div>
        `;
      }

      const panelHtml = st.open
        ? `
          <div class="ttv-ai-var-panel">
            <div class="ttv-ai-var-head">
              <span class="ttv-ai-var-title">${tvIcon("scale")}<span>حكم الـ VAR الذكي</span></span>
              <button
                type="button"
                class="ttv-ai-var-close-btn"
                data-ttv-ai-var-close="1"
                data-tv-focusable="true"
                data-tv-focus-id="ai-var-close"
                aria-label="إغلاق حكم الـ VAR الذكي"
              >
                ${tvIcon("x")}
              </button>
            </div>
            <div class="ttv-ai-var-input-row">
              <input
                type="text"
                id="ttv-ai-var-input"
                class="ttv-ai-var-input"
                maxlength="250"
                autocomplete="off"
                placeholder="اكتب إجابة اللاعب كما قالها..."
                aria-label="إجابة اللاعب للتحكيم بالـ VAR"
                value="${escapeHtml(st.playerAnswer || "")}"
                ${st.loading ? "disabled" : ""}
              />
              <button
                type="button"
                id="ttv-btn-ai-var-submit"
                class="ttv-ai-var-submit-btn"
                data-ttv-ai-var-submit="1"
                data-tv-focusable="true"
                data-tv-focus-id="ai-var-submit"
                ${st.loading ? "disabled" : ""}
              >
                ${tvIcon(st.loading ? "refresh-cw" : "sparkles", st.loading ? "ttv-ai-var-spin" : "")}
                <span>${st.loading ? "جاري التحكيم..." : "فحص بالـ VAR"}</span>
              </button>
            </div>
            ${
              st.error
                ? `<div class="ttv-ai-var-error" role="alert">${tvIcon("alert-triangle")}<span>${escapeHtml(st.error)}</span></div>`
                : ""
            }
            ${resultHtml}
          </div>
        `
        : "";

      return `
        <button
          type="button"
          id="ttv-btn-ai-var-toggle"
          class="ttv-ai-var-trigger-btn${st.open ? " is-active" : ""}"
          data-ttv-ai-var-toggle="1"
          data-tv-focusable="true"
          data-tv-focus-id="ai-var-toggle"
          aria-expanded="${st.open ? "true" : "false"}"
        >
          ${tvIcon("scale")}
          <span>حكم الـ VAR الذكي</span>
        </button>
        ${panelHtml}
      `;
    }

    _rerenderTvAiVarMount({ focusInput = false } = {}) {
      if (!this.root) return;
      const mount = this.root.querySelector("#ttv-ai-var-mount");
      if (!mount || !this._aiVarState || !this._aiVarState.context) return;
      mount.innerHTML = this._renderTvAiVarInnerHtml({
        ...this._aiVarState.context,
        revealed: true
      });
      this._bindTvAiVarEvents();
      if (focusInput) {
        const inp = mount.querySelector("#ttv-ai-var-input");
        if (inp && typeof inp.focus === "function") {
          try {
            inp.focus();
          } catch (_e) {}
        }
      }
    }

    _toggleTvAiVarPanel(forceState) {
      if (!this._aiVarState || !this._aiVarState.context) return;
      const nextOpen = typeof forceState === "boolean" ? forceState : !this._aiVarState.open;
      this._aiVarState.open = nextOpen;
      if (!nextOpen && this._aiVarState.loading) {
        this._aiVarState.seq += 1;
        this._aiVarState.loading = false;
        if (window.TaaleelahVarJudge && typeof window.TaaleelahVarJudge.cancelPending === "function") {
          window.TaaleelahVarJudge.cancelPending();
        }
      }
      this._rerenderTvAiVarMount({ focusInput: nextOpen });
    }

    _speakTvAiVarHostLine(hostLine, { isAuto = false } = {}) {
      const clean = String(hostLine || "").trim();
      if (!clean) return;
      const { isTvMuted } = this._getTvAnnouncerUiState();
      if (isTvMuted) {
        if (!isAuto) {
          this._showTvToast("الصوت مكتوم حالياً — فعّل الصوت لسماع قرار الحكم.", "info");
        }
        return;
      }
      if (isAuto && !this.tvVoiceHostEnabled) return;
      this._ensureAudioUnlocked();
      const tvAudio = typeof window !== "undefined" ? window.TaaleelahTvAudio : null;
      if (tvAudio && typeof tvAudio.speakTvQuestion === "function") {
        this._speakTvQuestionWithStudioVoice(clean, { force: !isAuto });
      }
    }

    async _submitTvAiVarJudgment() {
      if (!this._aiVarState || this._aiVarState.loading || !this._aiVarState.context) return;
      const inputEl = this.root ? this.root.querySelector("#ttv-ai-var-input") : null;
      if (inputEl) {
        this._aiVarState.playerAnswer = String(inputEl.value || "");
      }
      const playerAnswer = String(this._aiVarState.playerAnswer || "").trim();
      if (!playerAnswer) {
        this._aiVarState.error = "اكتب إجابة اللاعب أولاً ثم اضغط فحص بالـ VAR.";
        this._rerenderTvAiVarMount({ focusInput: true });
        return;
      }

      const judgeApi = window.TaaleelahVarJudge;
      if (!judgeApi || typeof judgeApi.requestAiVarJudgment !== "function") {
        this._aiVarState.error = "خدمة حكم الـ VAR الذكي غير متوفرة حالياً.";
        this._rerenderTvAiVarMount();
        return;
      }

      const ctx = this._aiVarState.context;
      const mySeq = ++this._aiVarState.seq;
      this._aiVarState.loading = true;
      this._aiVarState.error = "";
      this._rerenderTvAiVarMount();

      try {
        const res = await judgeApi.requestAiVarJudgment({
          question: ctx.question,
          officialAnswer: ctx.officialAnswer,
          playerAnswer,
          teamName: ctx.teamName,
          categoryName: ctx.categoryName
        });

        if (!this._aiVarState || mySeq !== this._aiVarState.seq) return;
        if (res && res.aborted) return;

        if (!res || !res.ok) {
          this._aiVarState.result = null;
          this._aiVarState.error = (res && res.error) || "تعذّر تشغيل حكم الـ VAR الذكي حالياً.";
          return;
        }

        this._aiVarState.result = res;
        this._aiVarState.error = "";

        if (res.hostLine && this.tvVoiceHostEnabled) {
          this._speakTvAiVarHostLine(res.hostLine, { isAuto: true });
        }
      } finally {
        if (this._aiVarState && mySeq === this._aiVarState.seq) {
          this._aiVarState.loading = false;
          this._rerenderTvAiVarMount();
        }
      }
    }

    _bindTvAiVarEvents() {
      if (!this.root) return;
      const mount = this.root.querySelector("#ttv-ai-var-mount");
      if (!mount) return;

      const toggleBtn = mount.querySelector("[data-ttv-ai-var-toggle]");
      if (toggleBtn && !toggleBtn.dataset.varBound) {
        toggleBtn.dataset.varBound = "1";
        toggleBtn.addEventListener("click", () => this._toggleTvAiVarPanel());
      }

      const closeBtn = mount.querySelector("[data-ttv-ai-var-close]");
      if (closeBtn && !closeBtn.dataset.varBound) {
        closeBtn.dataset.varBound = "1";
        closeBtn.addEventListener("click", () => this._toggleTvAiVarPanel(false));
      }

      const inputEl = mount.querySelector("#ttv-ai-var-input");
      if (inputEl && !inputEl.dataset.varBound) {
        inputEl.dataset.varBound = "1";
        inputEl.addEventListener("input", () => {
          if (this._aiVarState) {
            this._aiVarState.playerAnswer = String(inputEl.value || "");
          }
        });
      }

      const submitBtn = mount.querySelector("[data-ttv-ai-var-submit]");
      if (submitBtn && !submitBtn.dataset.varBound) {
        submitBtn.dataset.varBound = "1";
        submitBtn.addEventListener("click", () => this._submitTvAiVarJudgment());
      }

      const speakBtn = mount.querySelector("[data-ttv-ai-var-speak]");
      if (speakBtn && !speakBtn.dataset.varBound) {
        speakBtn.dataset.varBound = "1";
        speakBtn.addEventListener("click", () => {
          const line =
            this._aiVarState && this._aiVarState.result && this._aiVarState.result.hostLine
              ? this._aiVarState.result.hostLine
              : "";
          this._speakTvAiVarHostLine(line, { isAuto: false });
        });
      }
    }

    toggleTvVoiceHost() {
      this.tvVoiceHostEnabled = !this.tvVoiceHostEnabled;
      this._saveTvVoiceHostPref(this.tvVoiceHostEnabled);
      if (!this.tvVoiceHostEnabled) {
        this._stopTvVoiceHost(true);
      } else {
        this._ensureAudioUnlocked();
        const { isTvMuted } = this._getTvAnnouncerUiState();
        if (isTvMuted) {
          this._showTvToast("تم تفعيل المذيع الصوتي — ألغِ كتم الصوت لسماعه.", "info");
        } else {
          this._lastTvVoiceHostKey = "";
          this._syncTvVoiceHostForTrivia();
        }
      }
      this._updateTvVoiceHostButtonState();
      this._render();
    }

    _syncTvVoiceHostForTrivia() {
      this._ensureTvVoiceHostStateSubscription();
      const { isTvMuted, speaking, loading } = this._getTvAnnouncerUiState();
      if (!this.tvVoiceHostEnabled || isTvMuted) {
        if (speaking || loading) {
          this._stopTvVoiceHost(false);
        }
        this._updateTvVoiceHostButtonState();
        return;
      }

      const ctx = this._getCurrentTvQuestionSpeechContext();
      if (!ctx.active) {
        this._stopTvVoiceHost(!ctx.questionText);
        this._updateTvVoiceHostButtonState();
        return;
      }

      if (ctx.key && ctx.key !== this._lastTvVoiceHostKey) {
        this._lastTvVoiceHostKey = ctx.key;
        this._stopTvVoiceHost(false);
        if (!ctx.hasMediaAudio) {
          this._speakTvQuestionWithStudioVoice(ctx.questionText, { force: false });
        }
      }
    }

    toggleNarratorVoice() {
      this.narratorVoiceEnabled = !this.narratorVoiceEnabled;
      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.setNarratorMuted === "function") {
        window.TaaleelahTvAudio.setNarratorMuted(!this.narratorVoiceEnabled);
      }
      if (this.tvMode === "tvRoom" && window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.setNarratorMutedFromTv === "function") {
        window.TaaleelahTvRoomSync.setNarratorMutedFromTv(!this.narratorVoiceEnabled).catch(() => {});
      }
      if (!this.narratorVoiceEnabled) {
        this._stopNarratorSpeech();
      } else {
        if (!this.soundEnabled) {
          this.soundEnabled = true;
          this._ensureAudioUnlocked();
          if (window.TaaleelahTvAudio) window.TaaleelahTvAudio.setMuted(false);
        }
        this._lastSpokenKey = "";
        const pgPub = this.tvRoom && this.tvRoom.partyGame && this.tvRoom.partyGame.public;
        if (this.tvMode === "tvRoom" && pgPub && pgPub.gameType === "mafia") {
          this._lastTvRoomNarratorKey = "";
          const cueKey = this._resolveMafiaNarratorCueKey(pgPub);
          const hasPayload = Boolean(pgPub.narratorPayload && (pgPub.narratorPayload.fullText || pgPub.narratorPayload.leadIn));
          if (hasPayload && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playMafiaAnnouncement === "function") {
            window.TaaleelahTvAudio.playMafiaAnnouncement(pgPub.narratorPayload, {
              speechKey: pgPub.narratorSpeechKey || `toggle:${Date.now()}`,
              force: true,
              immediate: true
            });
          } else if (cueKey && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playNarratorCue === "function") {
            window.TaaleelahTvAudio.playNarratorCue(cueKey, pgPub.narratorCaption || "", {
              speechKey: pgPub.narratorSpeechKey || "",
              force: true
            });
          } else if (pgPub.narratorCaption && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.speakNarrator === "function") {
            window.TaaleelahTvAudio.speakNarrator(pgPub.narratorCaption, { speechKey: pgPub.narratorSpeechKey || "", force: true });
          }
        } else if (this.session && this.session.gameId === "mafia") {
          this._maybeSpeakMafiaNarrator(this.session);
        }
      }
      this._render();
    }

    _syncTvMafiaAmbience(pgPub, meta = {}) {
      const audio = window.TaaleelahTvAudio;
      if (!audio || typeof audio.setAmbienceMode !== "function") return;
      if (!pgPub || pgPub.gameType !== "mafia" || meta.tvMuted || !this.soundEnabled) {
        audio.setAmbienceMode("off");
        return;
      }
      const phase = pgPub.phase || "";
      if (phase === "night") {
        audio.setAmbienceMode("night");
      } else if (phase === "day_defense") {
        audio.setAmbienceMode("tension");
      } else if (phase === "day_voting") {
        const roomSync = window.TaaleelahTvRoomSync;
        const now = roomSync && typeof roomSync.getServerNow === "function" ? roomSync.getServerNow() : Date.now();
        const endsAt = Number(pgPub.phaseEndsAtServer) || 0;
        const remSec = endsAt > 0 ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 99;
        audio.setAmbienceMode(remSec > 0 && remSec <= 10 ? "tension" : "day");
      } else if (phase === "day_reveal" || phase === "day_discussion" || phase === "day_result" || phase === "role_reveal") {
        audio.setAmbienceMode("day");
      } else {
        audio.setAmbienceMode("off");
      }
    }

    replayLastNarrator() {
      this.soundEnabled = true;
      this.narratorVoiceEnabled = true;
      const pgPub = this.tvRoom && this.tvRoom.partyGame && this.tvRoom.partyGame.public;
      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.replayLastNarrator === "function") {
        window.TaaleelahTvAudio.replayLastNarrator(
          pgPub && pgPub.narratorPayload ? pgPub.narratorPayload : null,
          (pgPub && pgPub.narratorCaption) || ""
        );
      }
      if (this.tvMode === "tvRoom" && window.TaaleelahTvRoomSync) {
        window.TaaleelahTvRoomSync.setTvMutedFromTv(false).catch(() => {});
        if (typeof window.TaaleelahTvRoomSync.setNarratorMutedFromTv === "function") {
          window.TaaleelahTvRoomSync.setNarratorMutedFromTv(false).catch(() => {});
        }
      }
      this._render();
    }

    /** تحديد مفتاح ملف MP3 للراوي بدقة من narratorCueKey أو من حالة المرحلة الحالية */
    _resolveMafiaNarratorCueKey(pub) {
      if (!pub || pub.gameType !== "mafia") return null;
      if (pub.narratorCueKey) return String(pub.narratorCueKey);
      const roundNum = Number(pub.roundNumber || pub.nightNumber) || 1;
      const phase = pub.phase;
      if (phase === "night") {
        const step = pub.nightStep;
        const stage = pub.nightStepStage || "active";
        if (step === "night_intro") return "night_intro";
        if (step === "mafia_turn") {
          return stage === "closing" ? (roundNum === 1 ? "mafia_done_r1" : "mafia_done") : roundNum === 1 ? "mafia_wake_r1" : "mafia_wake";
        }
        if (step === "silencer_turn") return stage === "closing" ? "silencer_done" : "silencer_wake";
        if (step === "doctor_turn") return stage === "closing" ? "doctor_done" : "doctor_wake";
        if (step === "detective_turn") return stage === "closing" ? "detective_done" : "detective_wake";
        if (step === "night_awaiting_host") return "night_awaiting_host";
        return null;
      }
      if (phase === "day_reveal") {
        if (roundNum === 1) return "morning_peaceful_r1";
        const out = pub.revealBanner && pub.revealBanner.outcome;
        if (out === "saved") return "morning_saved";
        if (out === "eliminated") return "morning_eliminated";
        return null;
      }
      if (phase === "day_defense") return "day_defense";
      if (phase === "day_voting" && Number(pub.revoteCount) > 0) return "revote_start";
      return null;
    }

    _stopNarratorSpeech() {
      try {
        if (typeof window !== "undefined" && window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
      } catch (_err) {}
    }

    _speakNarratorText(text, speakKey) {
      if (!this.soundEnabled || !this.narratorVoiceEnabled) return;
      const clean = String(text || "").replace(/\s+/g, " ").trim();
      if (!clean) return;
      if (speakKey && speakKey === this._lastSpokenKey) return;
      this._lastSpokenKey = speakKey || clean;

      try {
        if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance !== "function") {
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "ar-SA";
        utter.rate = 0.94;
        utter.pitch = 0.95;
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        if (Array.isArray(voices) && voices.length > 0) {
          const arVoice =
            voices.find((v) => v && /^ar[-_]SA/i.test(v.lang)) ||
            voices.find((v) => v && /^ar/i.test(v.lang));
          if (arVoice) utter.voice = arVoice;
        }
        window.speechSynthesis.speak(utter);
      } catch (_err) {}
    }

    _maybeSpeakMafiaNarrator(doc) {
      if (!doc || doc.gameId !== "mafia" || !doc.displayState) {
        this._stopNarratorSpeech();
        return;
      }
      const screen = doc.displayState.screen;
      const p = doc.displayState.payload || {};
      const roundNum = Number(p.roundNumber) || 1;

      if (screen === "mafia-night") {
        const sc = p.currentScenario || {};
        const scText = sc.text ? `${sc.text}` : "";
        const speech = `الليلة رقم ${roundNum}. المدينة تنام، أغلقوا أعينكم. ${scText || "المافيا تستيقظ الآن لاختيار الهدف، ثم يستيقظ الطبيب والمحقق."}`;
        this._speakNarratorText(speech, `night|${roundNum}|${sc.id || ""}`);
      } else if (screen === "mafia-morning") {
        if (p.subPhase === "hunter_revenge" && p.hunterRevenge) {
          const hName = p.hunterRevenge.hunterName || "الصياد";
          this._speakNarratorText(
            `انتباه! تم إقصاء الصياد ${hName}! أمامه الآن خمس عشرة ثانية لإطلاق رصاصته الأخيرة.`,
            `hunter|${roundNum}|${hName}`
          );
          return;
        }
        const ds = p.dawnSummary || {};
        const sc = ds.scenario || p.currentScenario || {};
        const elimList = Array.isArray(ds.eliminatedList) && ds.eliminatedList.length > 0
          ? ds.eliminatedList
          : ds.eliminated
            ? [ds.eliminated]
            : [];
        const outcomeSpeech =
          elimList.length > 0
            ? `تم إقصاء ${elimList.map((e) => e.name).filter(Boolean).join(" و")} هذه الليلة.`
            : "لم يُقتل أحد الليلة، نجا الجميع!";
        const speech = `أشرق الصباح في المدينة. ${sc.text || ""} ${outcomeSpeech}`;
        this._speakNarratorText(speech, `morning|${roundNum}|${sc.id || ""}|${elimList.map((e) => e.uid).join(",")}`);
      } else if (screen === "mafia-voting" && p.votingState && p.votingState.isResult && p.votingState.result) {
        const res = p.votingState.result;
        const speech = `${res.headline || "انتهى التصويت."} ${res.subtitle || ""}`;
        this._speakNarratorText(speech, `voteres|${roundNum}|${res.outcome || ""}|${res.eliminated ? res.eliminated.uid : "none"}`);
      } else if (screen === "mafia-winner" && p.winnerData) {
        const wd = p.winnerData;
        const winBanner =
          wd.winnerFaction === "mafia"
            ? "فازت المافيا!"
            : wd.winnerFaction === "jester"
              ? "فاز المهرج!"
              : wd.winnerFaction === "serial_killer"
                ? "فاز القاتل المتسلسل!"
                : "فاز المواطنون!";
        this._speakNarratorText(`${winBanner} ${wd.subtitle || ""}`, `winner|${wd.winnerFaction || ""}|${roundNum}`);
      }
    }

    _playToneFallback(freq, duration = 0.18, type = "sine", vol = 0.16, delay = 0, freqEnd = null) {
      try {
        if (!this._audioCtx) return;
        const ctx = this._audioCtx;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      } catch (_err) {}
    }

    _triggerTvFeudStrikeOverlay(count = 1) {
      if (this._feudStrikeOverlayTimer) {
        clearTimeout(this._feudStrikeOverlayTimer);
        this._feudStrikeOverlayTimer = null;
      }
      this._feudStrikeOverlayCount = Math.max(1, Math.min(3, Number(count) || 1));
      this._feudShaking = true;
      this._feudStrikeOverlayTimer = setTimeout(() => {
        this._feudStrikeOverlayCount = 0;
        this._feudShaking = false;
        this._feudStrikeOverlayTimer = null;
        const ov = document.getElementById("ttv-feud-strike-overlay");
        if (ov) ov.remove();
        const stEl = document.getElementById("ttv-feud-stage");
        if (stEl) stEl.classList.remove("is-shaking");
      }, 1150);
    }

    _playTvFeudAnnouncer(key, isMuted = false) {
      if (isMuted || !this.soundEnabled) return;
      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playFeudAnnouncer === "function") {
        window.TaaleelahTvAudio.playFeudAnnouncer(key);
      }
    }

    _startTvFeudIntro(isMuted = false) {
      this._dismissTvFeudIntro(true);
      this._feudIntroActive = true;
      this._feudPendingFaceoff = false;
      this._playTvFeudAnnouncer("intro", isMuted);
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dur = reduced ? 1200 : 2800;
      this._feudIntroTimer = setTimeout(() => {
        this._dismissTvFeudIntro(false);
      }, dur);
    }

    _dismissTvFeudIntro(immediate = false) {
      if (this._feudIntroTimer) {
        clearTimeout(this._feudIntroTimer);
        this._feudIntroTimer = null;
      }
      this._feudIntroActive = false;
      const shouldPlayFaceoff = !immediate && Boolean(this._feudPendingFaceoff);
      this._feudPendingFaceoff = false;
      const ov = document.getElementById("ttv-feud-intro-overlay");
      if (ov) {
        if (immediate) {
          ov.remove();
        } else {
          ov.classList.add("is-fading-out");
          setTimeout(() => {
            const el = document.getElementById("ttv-feud-intro-overlay");
            if (el) el.remove();
          }, 360);
        }
      }
      if (shouldPlayFaceoff) {
        const pgPub = this.tvRoom && this.tvRoom.partyGame && this.tvRoom.partyGame.public;
        const muted = Boolean(this.tvRoom && this.tvRoom.meta && this.tvRoom.meta.tvMuted);
        if (pgPub && pgPub.gameType === "audience_challenge" && pgPub.phase === "faceoff" && (Number(pgPub.multiplier) || 1) === 1) {
          this._playTvFeudAnnouncer("faceoff", muted);
        }
        setTimeout(() => this._syncTvVoiceHostForTrivia(), 950);
      } else if (!immediate) {
        this._syncTvVoiceHostForTrivia();
      }
    }

    _clearTvFeudMultBanner() {
      if (this._feudMultBannerTimer) {
        clearTimeout(this._feudMultBannerTimer);
        this._feudMultBannerTimer = null;
      }
      this._feudMultBanner = null;
    }

    _triggerTvFeudMultBanner(multiplier, scores = [0, 0]) {
      this._clearTvFeudMultBanner();
      if (multiplier < 2) return;
      const diff = Math.abs((Number(scores[0]) || 0) - (Number(scores[1]) || 0));
      const isComeback = multiplier === 3 && diff >= 100;
      this._feudMultBanner = {
        multiplier,
        icon: multiplier === 3 ? "flame" : "zap",
        title: multiplier === 3 ? "جولة الثلاثة أضعاف ×3!" : "جولة النقاط المضاعفة ×2!",
        subtitle: isComeback
          ? `فرصة الريمونتادا! الفارق ${diff} نقطة — كل شيء ممكن الآن!`
          : multiplier === 3
            ? "كل إجابة صحيحة تُضرب في 3!"
            : "كل إجابة صحيحة تُضرب في 2!",
        isComeback
      };
      this._feudMultBannerTimer = setTimeout(() => {
        this._feudMultBanner = null;
        this._feudMultBannerTimer = null;
        const el = document.getElementById("ttv-feud-mult-overlay");
        if (el) {
          el.classList.add("is-fading-out");
          setTimeout(() => {
            if (el.parentNode) el.remove();
          }, 260);
        }
      }, 1500);
    }

    _cancelTvFeudOdometers() {
      if (!Array.isArray(this._feudOdometerRafs)) return;
      this._feudOdometerRafs.forEach((id) => {
        try { cancelAnimationFrame(id); } catch (_e) {}
      });
      this._feudOdometerRafs = [];
    }

    _animateTvOdometer(el, fromVal, toVal, durationMs = 450) {
      if (!el) return;
      const from = Number(fromVal) || 0;
      const to = Number(toVal) || 0;
      if (from === to || typeof requestAnimationFrame !== "function") {
        el.textContent = String(to);
        return;
      }
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        el.textContent = String(to);
        return;
      }
      const startedAt = performance.now();
      el.classList.add("is-rolling");
      const tick = (now) => {
        const t = Math.min(1, (now - startedAt) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = String(Math.round(from + (to - from) * eased));
        if (t < 1) {
          this._feudOdometerRafs.push(requestAnimationFrame(tick));
        } else {
          el.textContent = String(to);
          el.classList.remove("is-rolling");
        }
      };
      this._feudOdometerRafs.push(requestAnimationFrame(tick));
    }

    _runTvFeudOdometers() {
      const pgPub = this.tvRoom && this.tvRoom.partyGame && this.tvRoom.partyGame.public;
      if (!pgPub || pgPub.gameType !== "audience_challenge") return;
      this._cancelTvFeudOdometers();
      const targetPot = Number(pgPub.roundPot) || 0;
      const sc = Array.isArray(pgPub.scores) ? pgPub.scores : [0, 0];
      const targetS0 = Number(sc[0]) || 0;
      const targetS1 = Number(sc[1]) || 0;

      const potEl = document.getElementById("ttv-feud-pot-val");
      const s0El = document.getElementById("ttv-feud-score-0");
      const s1El = document.getElementById("ttv-feud-score-1");

      if (potEl && targetPot > this._feudPrevPot) {
        this._animateTvOdometer(potEl, this._feudPrevPot, targetPot, 450);
      }
      if (s0El && targetS0 > this._feudPrevScores[0]) {
        this._animateTvOdometer(s0El, this._feudPrevScores[0], targetS0, 450);
      }
      if (s1El && targetS1 > this._feudPrevScores[1]) {
        this._animateTvOdometer(s1El, this._feudPrevScores[1], targetS1, 450);
      }

      this._feudPrevPot = targetPot;
      this._feudPrevScores = [targetS0, targetS1];
    }

    _syncTvFeudAudioAndEffects(pgPub, isMuted, alreadyPlayedSfx = false) {
      if (!pgPub || pgPub.gameType !== "audience_challenge") return;
      const matchRid = String(pgPub.roundId || "");
      const rk = String(pgPub.roundKey || "");
      const answers = Array.isArray(pgPub.answers) ? pgPub.answers : [];
      const curStrikes = Number(pgPub.strikes) || 0;
      const curPhase = String(pgPub.phase || "");
      const mult = Number(pgPub.multiplier) || 1;
      const scores = Array.isArray(pgPub.scores) ? pgPub.scores : [0, 0];

      const prevPhase = this._feudPrevPhase;
      let startedIntroNow = false;
      if (matchRid && matchRid !== this._feudMatchRoundId) {
        this._feudMatchRoundId = matchRid;
        this._feudPrevPot = Number(pgPub.roundPot) || 0;
        this._feudPrevScores = [Number(scores[0]) || 0, Number(scores[1]) || 0];
        this._startTvFeudIntro(isMuted);
        startedIntroNow = true;
        if (curPhase === "faceoff" && mult === 1) {
          this._feudPendingFaceoff = true;
        }
        if (!isMuted && window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.startFeudBgm === "function") {
          window.TaaleelahTvAudio.startFeudBgm();
        }
      }

      if (rk !== this._feudPrevRoundKey) {
        const hadPrevRound = Boolean(this._feudPrevRoundKey);
        this._feudPrevRoundKey = rk;
        this._feudPrevRevealedSet = new Set();
        this._feudJustFlippedSet = new Set();
        this._feudScorePop = null;
        this._feudPrevPot = Number(pgPub.roundPot) || 0;
        answers.forEach((a, i) => {
          if (a && a.revealed) this._feudPrevRevealedSet.add(i);
        });
        this._feudPrevStrikes = curStrikes;
        this._feudPrevPhase = curPhase;
        this._feudPrevFmWon = Boolean(pgPub.fastMoneyPublic && pgPub.fastMoneyPublic.wonGrandPrize);
        if (hadPrevRound && mult >= 2) {
          this._triggerTvFeudMultBanner(mult, scores);
          this._playTvFeudAnnouncer(mult >= 3 ? "triple" : "double", isMuted);
        } else if (curPhase === "fast_money" && prevPhase !== "fast_money") {
          this._playTvFeudAnnouncer("fast_money", isMuted);
        } else if (curPhase === "steal" && prevPhase !== "steal") {
          this._playTvFeudAnnouncer("steal", isMuted);
        } else if (curPhase === "faceoff" && !startedIntroNow) {
          this._playTvFeudAnnouncer(mult >= 3 ? "triple" : mult === 2 ? "double" : "faceoff", isMuted);
        }
      } else {
        const newlyFlipped = new Set();
        let firstFlippedIdx = -1;
        answers.forEach((a, i) => {
          if (a && a.revealed && !this._feudPrevRevealedSet.has(i)) {
            this._feudPrevRevealedSet.add(i);
            newlyFlipped.add(i);
            if (firstFlippedIdx < 0) firstFlippedIdx = i;
          }
        });
        this._feudJustFlippedSet = newlyFlipped;
        if (firstFlippedIdx >= 0 && answers[firstFlippedIdx]) {
          this._feudScorePop = {
            idx: firstFlippedIdx,
            points: (Number(answers[firstFlippedIdx].points) || 0) * mult,
            ts: Date.now()
          };
        }

        if (curPhase === "steal" && prevPhase !== "steal") {
          this._playTvFeudAnnouncer("steal", isMuted);
        } else if (curPhase === "fast_money" && prevPhase !== "fast_money") {
          this._playTvFeudAnnouncer("fast_money", isMuted);
        }

        if (!isMuted && !alreadyPlayedSfx) {
          if (newlyFlipped.size > 0) {
            this._playTvSfx("feud-ding");
          } else if (curPhase === "steal" && prevPhase !== "steal") {
            this._playTvSfx("feud-steal");
          } else if (curStrikes > this._feudPrevStrikes) {
            this._playTvSfx("feud-strike");
          } else if (
            (curPhase === "round_end" && prevPhase !== "round_end") ||
            (curPhase === "game_over" && prevPhase !== "game_over")
          ) {
            this._playTvSfx("win");
          } else if (pgPub.fastMoneyPublic && pgPub.fastMoneyPublic.wonGrandPrize && !this._feudPrevFmWon) {
            this._playTvSfx("win");
          }
        }
        this._feudPrevStrikes = curStrikes;
        this._feudPrevPhase = curPhase;
        this._feudPrevFmWon = Boolean(pgPub.fastMoneyPublic && pgPub.fastMoneyPublic.wonGrandPrize);
      }

      const lse = pgPub.lastStrikeEvent;
      if (lse && Number(lse.ts) > this._feudLastStrikeTs) {
        const isOldInitial = this._feudLastStrikeTs === 0 && Date.now() - Number(lse.ts) > 4000;
        this._feudLastStrikeTs = Number(lse.ts);
        if (!isOldInitial) {
          this._triggerTvFeudStrikeOverlay(lse.count || curStrikes || 1);
          if (!isMuted && !alreadyPlayedSfx) {
            this._playTvSfx("feud-strike");
          }
        }
      }
    }

    _showSoundboardStudioToast(type) {
      const info = HOST_SOUNDBOARD_TOAST_META[String(type || "")];
      if (!info || typeof document === "undefined" || !document.body) return;
      if (!this._sfxToastEl || !document.body.contains(this._sfxToastEl)) {
        const el = document.createElement("div");
        el.id = "ttv-sfx-studio-toast";
        el.className = "ttv-sfx-studio-toast";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        document.body.appendChild(el);
        this._sfxToastEl = el;
      }
      const toast = this._sfxToastEl;
      toast.innerHTML =
        `<span class="ttv-sfx-toast-badge" aria-hidden="true">${tvIcon(info.icon, "ttv-sfx-toast-ico")}</span>` +
        `<span class="ttv-sfx-toast-copy">` +
        `<span class="ttv-sfx-toast-eyebrow">مؤثر الأستوديو</span>` +
        `<strong class="ttv-sfx-toast-label">${escapeHtml(info.label)}</strong>` +
        `</span>` +
        `<span class="ttv-sfx-toast-wave" aria-hidden="true"><span></span><span></span><span></span></span>`;
      toast.dataset.sfxType = String(type || "");
      toast.classList.remove("is-visible");
      void toast.offsetWidth;
      toast.classList.add("is-visible");
      if (this._sfxToastTimer) clearTimeout(this._sfxToastTimer);
      this._sfxToastTimer = setTimeout(() => {
        if (this._sfxToastEl) {
          this._sfxToastEl.classList.remove("is-visible");
        }
        this._sfxToastTimer = null;
      }, 1400);
    }

    _playTvSfx(type, meta = {}) {
      if (!this.soundEnabled) return;
      const mappedTvType =
        type === "feud-ding"
          ? "correct"
          : type === "feud-strike" || type === "feud-duplicate"
            ? "wrong"
            : type === "feud-steal"
              ? "buzzer"
              : type;
      if (HOST_SOUNDBOARD_TOAST_META[mappedTvType]) {
        this._showSoundboardStudioToast(mappedTvType);
      }
      const eng = window.SeenJeemAudio;
      if (eng) {
        this._ensureAudioUnlocked();
        if (type === "feud-ding" && typeof eng.playFeudDing === "function") return eng.playFeudDing();
        if (type === "feud-strike" && typeof eng.playFeudStrikeX === "function") return eng.playFeudStrikeX();
        if (type === "feud-duplicate" && typeof eng.playFeudDuplicate === "function") return eng.playFeudDuplicate();
        if (type === "feud-steal") {
          if (typeof eng.playStealAlert === "function") return eng.playStealAlert();
          if (typeof eng.playFeudBuzzer === "function") return eng.playFeudBuzzer();
        }
        if (type === "win") {
          if (typeof eng.playVictory === "function") return eng.playVictory();
          if (typeof eng.playApplause === "function") return eng.playApplause();
        }
      }
      if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playByType === "function") {
        window.TaaleelahTvAudio.setMuted(false);
        const handled = window.TaaleelahTvAudio.playByType(mappedTvType, meta);
        if (handled !== false) return;
      }
      this._ensureAudioUnlocked();
      if (eng) {
        if (mappedTvType === "buzzer" && typeof eng.playFeudBuzzer === "function") return eng.playFeudBuzzer();
        if (mappedTvType === "buzzer" && typeof eng.playBuzzerWin === "function") return eng.playBuzzerWin();
        if (mappedTvType === "correct" && typeof eng.playFeudDing === "function") return eng.playFeudDing();
        if (mappedTvType === "correct" && typeof eng.playTestChime === "function") return eng.playTestChime();
        if (mappedTvType === "wrong" && typeof eng.playFeudStrikeX === "function") return eng.playFeudStrikeX();
        if (mappedTvType === "wrong" && typeof eng.playNoScore === "function") return eng.playNoScore();
        if (mappedTvType === "tick" && typeof eng.playTick === "function") return eng.playTick(true);
        if (mappedTvType === "win" && typeof eng.playVictory === "function") return eng.playVictory();
        if (mappedTvType === "reveal" && typeof eng.playReveal === "function") return eng.playReveal();
        if (mappedTvType === "mafia-night" && typeof eng.playMafiaNight === "function") return eng.playMafiaNight();
        if (mappedTvType === "mafia-morning" && typeof eng.playMafiaDawn === "function") return eng.playMafiaDawn();
        if (mappedTvType === "mafia-elim" && typeof eng.playMafiaElimination === "function") return eng.playMafiaElimination();
        if (mappedTvType === "mafia-vote" && typeof eng.playMafiaVotePulse === "function") return eng.playMafiaVotePulse();
      }
      // بديل Web Audio فوري إذا لم تكن وحدة الصوت جاهزة
      if (mappedTvType === "buzzer") {
        this._playToneFallback(520, 0.25, "sawtooth", 0.16, 0, 740);
      } else if (type === "correct") {
        this._playToneFallback(523.25, 0.14, "triangle", 0.16, 0);
        this._playToneFallback(783.99, 0.22, "sine", 0.18, 0.09);
      } else if (type === "wrong") {
        this._playToneFallback(180, 0.34, "sawtooth", 0.2, 0, 110);
      } else if (type === "tick") {
        this._playToneFallback(880, 0.06, "triangle", 0.12, 0);
      } else if (type === "reveal") {
        this._playToneFallback(440, 0.15, "sine", 0.14, 0, 660);
      } else if (type === "mafia-night") {
        // رنين هبوط الليل الغامض (Night-fall chime)
        this._playToneFallback(246.94, 0.85, "sine", 0.16, 0, 123.47);
        this._playToneFallback(185.0, 0.95, "triangle", 0.12, 0.18, 98.0);
        this._playToneFallback(369.99, 0.45, "sine", 0.08, 0.05, 293.66);
      } else if (type === "mafia-morning") {
        // جرس شروق الصباح المشرق (Morning bell / rooster rise)
        this._playToneFallback(392.0, 0.18, "triangle", 0.15, 0);
        this._playToneFallback(523.25, 0.18, "triangle", 0.16, 0.12);
        this._playToneFallback(659.25, 0.22, "sine", 0.17, 0.24);
        this._playToneFallback(783.99, 0.48, "sine", 0.18, 0.36);
      } else if (type === "mafia-elim") {
        // ضربة مطرقة الإقصاء الدرامية (Elimination gavel/boom)
        this._playToneFallback(155.56, 0.58, "sawtooth", 0.15, 0, 58.0);
        this._playToneFallback(110.0, 0.72, "triangle", 0.2, 0.06, 48.0);
      } else if (type === "mafia-vote") {
        // نبضة التصويت
        this._playToneFallback(220.0, 0.14, "triangle", 0.14, 0, 150.0);
        this._playToneFallback(293.66, 0.18, "sine", 0.13, 0.12, 220.0);
      } else if (type === "win") {
        this._playToneFallback(523.25, 0.16, "triangle", 0.18, 0);
        this._playToneFallback(659.25, 0.16, "triangle", 0.18, 0.12);
        this._playToneFallback(783.99, 0.18, "triangle", 0.18, 0.24);
        this._playToneFallback(1046.5, 0.38, "sine", 0.2, 0.36);
      }
    }

    /* =========================================================
       محرك تنقّل ريموت التلفزيون (D-Pad Spatial Navigation)
       ========================================================= */
    _getFocusables() {
      if (!this.root) return [];
      return Array.from(this.root.querySelectorAll("[data-tv-focusable]:not([disabled])")).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
    }

    _focusElement(el) {
      if (!el) return;
      this.root.querySelectorAll(".is-tv-focused, .tv-focus").forEach((n) => {
        n.classList.remove("is-tv-focused", "tv-focus");
      });
      el.classList.add("is-tv-focused", "tv-focus");
      this._lastFocusedId = el.id || el.dataset.tvFocusId || "";
      try {
        el.focus({ preventScroll: true });
      } catch (_err) {
        el.focus();
      }
    }

    _ensureInitialFocus() {
      const items = this._getFocusables();
      if (items.length === 0) return;
      if (this._lastFocusedId) {
        const prev = items.find((el) => el.id === this._lastFocusedId || el.dataset.tvFocusId === this._lastFocusedId);
        if (prev) {
          this._focusElement(prev);
          return;
        }
      }
      this._focusElement(items[0]);
    }

    _moveDpad(direction) {
      const items = this._getFocusables();
      if (items.length === 0) return;
      const active = document.activeElement && this.root.contains(document.activeElement) ? document.activeElement : null;
      if (!active || !items.includes(active)) {
        this._focusElement(items[0]);
        return;
      }

      const cur = active.getBoundingClientRect();
      const cx = cur.left + cur.width / 2;
      const cy = cur.top + cur.height / 2;

      let best = null;
      let bestScore = Infinity;

      items.forEach((cand) => {
        if (cand === active) return;
        const r = cand.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const dx = x - cx;
        const dy = y - cy;

        let primary = 0;
        let secondary = 0;
        if (direction === "ArrowUp") {
          if (dy >= -6) return;
          primary = -dy;
          secondary = Math.abs(dx);
        } else if (direction === "ArrowDown") {
          if (dy <= 6) return;
          primary = dy;
          secondary = Math.abs(dx);
        } else if (direction === "ArrowLeft") {
          if (dx >= -6) return;
          primary = -dx;
          secondary = Math.abs(dy);
        } else if (direction === "ArrowRight") {
          if (dx <= 6) return;
          primary = dx;
          secondary = Math.abs(dy);
        }

        const score = primary + secondary * 2.2;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      });

      if (best) {
        this._focusElement(best);
      } else {
        // التفاف سلس عند نهاية الصف/العمود
        const idx = items.indexOf(active);
        const step = direction === "ArrowDown" || direction === "ArrowRight" ? 1 : -1;
        this._focusElement(items[(idx + step + items.length) % items.length]);
      }
    }

    _bindGlobalDpad() {
      if (this._keyListener) window.removeEventListener("keydown", this._keyListener);
      this._keyListener = (e) => {
        if (!this.root || this.root.hidden) return;
        const key = e.key;
        const activeEl = document.activeElement;
        const isTypingInInput = Boolean(
          activeEl &&
          this.root.contains(activeEl) &&
          (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")
        );
        if (isTypingInInput) {
          if (key === "Escape") {
            e.preventDefault();
            if (this._aiVarState && this._aiVarState.open) {
              this._toggleTvAiVarPanel(false);
            } else if (typeof activeEl.blur === "function") {
              activeEl.blur();
            }
          } else if (key === "Enter" && activeEl.id === "ttv-ai-var-input") {
            e.preventDefault();
            this._submitTvAiVarJudgment();
          }
          return;
        }

        if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
          e.preventDefault();
          this._moveDpad(key);
          return;
        }

        if (key === "Enter" || key === " " || key === "Select") {
          const active = document.activeElement;
          if (active && this.root.contains(active) && active.hasAttribute("data-tv-focusable")) {
            e.preventDefault();
            active.click();
          } else {
            this._ensureInitialFocus();
          }
          return;
        }

        if (key === "Backspace" || key === "Escape") {
          if (this.keypadOpen) {
            e.preventDefault();
            if (key === "Backspace" && this.keypadValue.length > 0) {
              this.keypadValue = this.keypadValue.slice(0, -1);
              this.keypadError = "";
              this._render();
            } else {
              this.keypadOpen = false;
              this.keypadError = "";
              this._render();
            }
          }
          return;
        }

        // دعم الكتابة المباشرة عبر الكيبورد عند فتح لوحة الكود
        if (this.keypadOpen && /^[a-zA-Z0-9]$/.test(key) && this.keypadValue.length < 6) {
          e.preventDefault();
          this.keypadValue += key.toUpperCase();
          this.keypadError = "";
          this._render();
        }
      };
      window.addEventListener("keydown", this._keyListener);
    }

    /* =========================================================
       مؤقّت التحدي الثقافي والمافيا البصري (محلي بدقة عالية بدون كتابات Firebase)
       ========================================================= */
    _stopTimerLoop() {
      if (this._timerRaf) {
        cancelAnimationFrame(this._timerRaf);
        this._timerRaf = null;
      }
      this._mafiaLastTickSec = null;
    }

    _stopMafiaNightCycle() {
      if (this._mafiaNightCueTimer) {
        clearInterval(this._mafiaNightCueTimer);
        this._mafiaNightCueTimer = null;
      }
    }

    _syncMafiaNightCycle() {
      const s = this.session;
      const isNight = Boolean(s && s.gameId === "mafia" && s.displayState && s.displayState.screen === "mafia-night");
      if (!isNight) {
        this._stopMafiaNightCycle();
        this._mafiaNightKey = "";
        this._mafiaNightCueIdx = 0;
        return;
      }
      const p = s.displayState.payload || {};
      const cues = Array.isArray(p.nightCues) && p.nightCues.length > 0 ? p.nightCues : [];
      if (cues.length <= 1) {
        this._stopMafiaNightCycle();
        return;
      }
      const roundKey = `night_${p.roundNumber || 1}_${cues.length}`;
      if (this._mafiaNightKey !== roundKey) {
        this._mafiaNightKey = roundKey;
        this._mafiaNightCueIdx = 0;
      }
      if (this._mafiaNightCueTimer) return;

      this._mafiaNightCueTimer = setInterval(() => {
        const curS = this.session;
        if (!curS || curS.gameId !== "mafia" || !curS.displayState || curS.displayState.screen !== "mafia-night") {
          this._stopMafiaNightCycle();
          return;
        }
        const curP = curS.displayState.payload || {};
        const curCues = Array.isArray(curP.nightCues) ? curP.nightCues : [];
        if (curCues.length <= 1) return;
        this._mafiaNightCueIdx = (this._mafiaNightCueIdx + 1) % curCues.length;
        const activeCue = curCues[this._mafiaNightCueIdx];
        if (!activeCue) return;
        const icoEl = document.getElementById("ttv-mafia-night-cue-icon");
        const titleEl = document.getElementById("ttv-mafia-night-cue-title");
        const subEl = document.getElementById("ttv-mafia-night-cue-sub");
        if (icoEl) icoEl.innerHTML = tvResolveIcon(activeCue.icon, "moon", "ttv-hero-svg-md");
        if (titleEl) titleEl.textContent = activeCue.title || "";
        if (subEl) subEl.textContent = activeCue.subtitle || "";
        this.root.querySelectorAll("[data-mafia-cue-step]").forEach((el) => {
          el.classList.toggle("is-active", Number(el.dataset.mafiaCueStep) === this._mafiaNightCueIdx);
        });
      }, 6500);
    }

    _resolveTvMemoryPhase(st, isRevealed = false) {
      if (!st || typeof st !== "object") {
        return { isMemory: false, phase: null, remSec: 0, totalSec: 15, endsAt: 0 };
      }
      const smart = window.AlMaidanSmartImage;
      const vt = String(st.visualType || st.type || "normal").trim().toLowerCase();
      const isMem =
        vt === "memory" ||
        (smart &&
          typeof smart.isMemoryQuestion === "function" &&
          smart.isMemoryQuestion(st, { categoryId: st.categoryId, categoryName: st.categoryName }));
      if (!isMem) {
        return { isMemory: false, phase: null, remSec: 0, totalSec: 15, endsAt: 0 };
      }
      const totalSec =
        smart && typeof smart.resolveMemoryPreviewSeconds === "function"
          ? smart.resolveMemoryPreviewSeconds(st)
          : Math.max(15, Number(st.memoryPreviewDurationSec || st.memorySeconds) || 15);
      if (isRevealed) {
        return { isMemory: true, phase: "revealed", remSec: 0, totalSec, endsAt: 0 };
      }
      const rawPhase = String(st.memoryPhase || "").trim().toLowerCase();
      if (rawPhase === "viewing") {
        const endsAt = Number(st.memoryPreviewEndsAtServer) || 0;
        if (endsAt > 0) {
          const roomSync = window.TaaleelahTvRoomSync;
          const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
          const remMs = endsAt - nowServer;
          if (remMs > 0) {
            return {
              isMemory: true,
              phase: "viewing",
              remSec: Math.ceil(remMs / 1000),
              totalSec,
              endsAt
            };
          }
          return { isMemory: true, phase: "question", remSec: 0, totalSec, endsAt: 0 };
        }
        const fallbackRem = Math.max(0, Number(st.memoryRemaining ?? totalSec) || 0);
        return { isMemory: true, phase: fallbackRem > 0 ? "viewing" : "question", remSec: fallbackRem, totalSec, endsAt: 0 };
      }
      if (rawPhase === "ready" || rawPhase === "loading") {
        return { isMemory: true, phase: rawPhase, remSec: totalSec, totalSec, endsAt: 0 };
      }
      if (rawPhase === "question") {
        return { isMemory: true, phase: "question", remSec: 0, totalSec, endsAt: 0 };
      }
      return { isMemory: true, phase: "question", remSec: 0, totalSec, endsAt: 0 };
    }

    _syncTimerLoop() {
      this._stopTimerLoop();
      if (this.tvMode === "tvRoom" && this.tvRoom) {
        const pgPub = this.tvRoom.partyGame && this.tvRoom.partyGame.public;
        const roomSync = window.TaaleelahTvRoomSync;
        const partyEndsAt = pgPub ? Number(pgPub.phaseEndsAtServer) || Number(pgPub.endsAtServer) || 0 : 0;
        if (
          this.tvRoom.meta &&
          this.tvRoom.meta.status === "playing" &&
          pgPub &&
          pgPub.gameType &&
          partyEndsAt > 0
        ) {
          const totalDur = Math.max(1, Number(pgPub.phaseDurationSec) || Number(pgPub.durationSec) || 60);
          const allowTick = pgPub.phase !== "night";
          this._tvRoomLastTickSec = null;
          const tickParty = () => {
            const valEl = document.getElementById("ttv-party-timer-val");
            const mirrorEl = document.getElementById("ttv-party-timer-val-mirror");
            const fillEl = document.getElementById("ttv-party-timer-fill");
            if (!valEl && !mirrorEl) {
              this._timerRaf = null;
              return;
            }
            const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
            const remMs = Math.max(0, partyEndsAt - nowServer);
            const remSec = Math.ceil(remMs / 1000);
            const formatted = formatTimerClock(remSec);
            if (valEl) {
              valEl.textContent = formatted;
              valEl.classList.toggle("is-urgent", remSec > 0 && remSec <= 5);
            }
            if (mirrorEl) {
              mirrorEl.textContent = formatted;
              mirrorEl.classList.toggle("is-urgent", remSec > 0 && remSec <= 5);
            }
            if (fillEl) {
              const pct = Math.max(0, Math.min(100, (remMs / (totalDur * 1000)) * 100));
              fillEl.style.width = `${pct.toFixed(1)}%`;
              fillEl.classList.toggle("is-urgent", remSec > 0 && remSec <= 5);
            }
            if (allowTick && remSec >= 1 && remSec <= 5 && remSec !== this._tvRoomLastTickSec) {
              this._tvRoomLastTickSec = remSec;
              this._playTvSfx("tick", { secRemaining: remSec });
            }
            if (
              pgPub.gameType === "mafia" &&
              pgPub.phase === "day_voting" &&
              remSec > 0 &&
              remSec <= 10 &&
              window.TaaleelahTvAudio &&
              typeof window.TaaleelahTvAudio.setAmbienceMode === "function" &&
              this.soundEnabled
            ) {
              window.TaaleelahTvAudio.setAmbienceMode("tension");
            }
            if (remMs > 0) {
              this._timerRaf = requestAnimationFrame(tickParty);
            } else {
              this._timerRaf = null;
            }
          };
          this._timerRaf = requestAnimationFrame(tickParty);
          return;
        }
      }
      if (this.tvMode === "tvRoom" && this.tvRoom && this.tvRoom.state) {
        const st = this.tvRoom.state;
        const roomSync = window.TaaleelahTvRoomSync;
        const memInfo = this._resolveTvMemoryPhase(st, Boolean(st.showAnswer));
        if (memInfo.isMemory && memInfo.phase === "viewing" && memInfo.endsAt > 0) {
          this._tvRoomLastTickSec = null;
          const totalDurMs = Math.max(1000, memInfo.totalSec * 1000);
          const expectedRoundId = st.roundId || null;
          const tickMemoryPreview = () => {
            const valEl = document.getElementById("ttv-room-timer-val");
            const secEl = document.getElementById("ttv-memory-preview-secs");
            const fillEl = document.getElementById("ttv-memory-preview-fill");
            if (!valEl && !secEl) {
              this._timerRaf = null;
              return;
            }
            const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
            const remMs = Math.max(0, memInfo.endsAt - nowServer);
            const remSec = Math.ceil(remMs / 1000);
            if (valEl) {
              valEl.textContent = formatTimerClock(remSec);
              valEl.classList.toggle("is-urgent", remSec > 0 && remSec <= 3);
            }
            if (secEl) {
              secEl.textContent = String(remSec);
            }
            if (fillEl) {
              const pct = Math.max(0, Math.min(100, (remMs / totalDurMs) * 100));
              fillEl.style.width = `${pct.toFixed(1)}%`;
            }
            if (remSec >= 1 && remSec <= 3 && remSec !== this._tvRoomLastTickSec) {
              this._tvRoomLastTickSec = remSec;
              this._playTvSfx("tick", { secRemaining: remSec });
            }
            if (remMs > 0) {
              this._timerRaf = requestAnimationFrame(tickMemoryPreview);
            } else {
              this._timerRaf = null;
              if (roomSync && typeof roomSync.finishMemoryPreview === "function") {
                roomSync.finishMemoryPreview({ fromTimer: true, expectedRoundId }).catch(() => {});
              }
              this._render();
              this._syncTimerLoop();
            }
          };
          this._timerRaf = requestAnimationFrame(tickMemoryPreview);
          return;
        }
        const timer = st.timer;
        if (!timer || timer.status !== "running" || !Number(timer.endsAtServer)) return;
        this._tvRoomLastTickSec = null;
        const tickTvRoom = () => {
          const valEl = document.getElementById("ttv-room-timer-val");
          if (!valEl) {
            this._timerRaf = null;
            return;
          }
          const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
          const remMs = Math.max(0, Number(timer.endsAtServer) - nowServer);
          const remSec = Math.ceil(remMs / 1000);
          valEl.textContent = formatTimerClock(remSec);
          valEl.classList.toggle("is-urgent", remSec > 0 && remSec <= 5);
          // دقات توتر خفيفة في آخر 5 ثوانٍ من المؤقت على التلفزيون فقط
          if (remSec >= 1 && remSec <= 5 && remSec !== this._tvRoomLastTickSec) {
            this._tvRoomLastTickSec = remSec;
            this._playTvSfx("tick", { secRemaining: remSec });
          }
          if (remMs > 0) {
            this._timerRaf = requestAnimationFrame(tickTvRoom);
          } else {
            this._timerRaf = null;
          }
        };
        this._timerRaf = requestAnimationFrame(tickTvRoom);
        return;
      }

      const s = this.session;
      if (!s || !s.displayState) return;
      const sc = s.displayState.screen;
      const p = s.displayState.payload || {};

      if (s.gameId === "mafia") {
        const timer = p.timer;
        const isTimedScreen =
          sc === "mafia-night" || sc === "mafia-day" || sc === "mafia-voting" || (sc === "mafia-morning" && p.subPhase === "hunter_revenge");
        if (!isTimedScreen || !timer || timer.status !== "running" || !timer.endAtMs) return;

        const offsetMs =
          window.TaaleelahTvSync && typeof window.TaaleelahTvSync.getServerTimeOffsetMs === "function"
            ? window.TaaleelahTvSync.getServerTimeOffsetMs()
            : 0;
        const total = Math.max(1, Number(timer.totalSeconds) || 45);
        const allowTickSfx = sc === "mafia-day" || sc === "mafia-voting" || (sc === "mafia-morning" && p.subPhase === "hunter_revenge");

        const tickMafia = () => {
          const valEl = document.getElementById("ttv-mafia-timer-val");
          const barEl = document.getElementById("ttv-mafia-timer-fill");
          if (!valEl) {
            this._timerRaf = null;
            return;
          }
          const nowServer = Date.now() + offsetMs;
          const remMs = Math.max(0, Number(timer.endAtMs) - nowServer);
          const remSec = Math.ceil(remMs / 1000);
          const pct = Math.max(0, Math.min(100, (remMs / (total * 1000)) * 100));
          const isUrgent = remSec > 0 && remSec <= 10;

          valEl.textContent = formatTimerClock(remSec);
          valEl.classList.toggle("is-urgent", isUrgent);
          if (barEl) {
            barEl.style.width = `${pct.toFixed(2)}%`;
            barEl.classList.toggle("is-urgent", isUrgent);
          }
          if (allowTickSfx && isUrgent && remSec !== this._mafiaLastTickSec) {
            this._mafiaLastTickSec = remSec;
            this._playTvSfx("tick");
          }
          if (remMs > 0) {
            this._timerRaf = requestAnimationFrame(tickMafia);
          } else {
            this._timerRaf = null;
          }
        };
        this._timerRaf = requestAnimationFrame(tickMafia);
        return;
      }

      if (s.gameId !== "trivia") return;
      const qv = p.questionView || p.currentQuestion || p;
      const timer = qv && qv.timer;
      if ((sc !== "question" && sc !== "reveal") || !timer || timer.status !== "running" || !timer.endAtMs) {
        return;
      }

      const offsetMs =
        window.TaaleelahTvSync && typeof window.TaaleelahTvSync.getServerTimeOffsetMs === "function"
          ? window.TaaleelahTvSync.getServerTimeOffsetMs()
          : 0;

      const tick = () => {
        const barEl = document.getElementById("ttv-trivia-timer-fill");
        const numEl = document.getElementById("ttv-trivia-timer-num");
        if (!barEl || !numEl) {
          this._timerRaf = null;
          return;
        }
        const total = Math.max(1, Number(timer.totalSeconds) || 60);
        const remMs = Math.max(0, Number(timer.endAtMs) - (Date.now() + offsetMs));
        const remSec = Math.ceil(remMs / 1000);
        const pct = Math.max(0, Math.min(100, (remMs / (total * 1000)) * 100));
        barEl.style.width = `${pct.toFixed(2)}%`;
        barEl.classList.toggle("is-urgent", remSec <= 10 && remSec > 0);
        numEl.textContent = `${remSec}`;
        numEl.classList.toggle("is-urgent", remSec <= 10 && remSec > 0);
        if (remMs > 0) {
          this._timerRaf = requestAnimationFrame(tick);
        } else {
          this._timerRaf = null;
        }
      };
      this._timerRaf = requestAnimationFrame(tick);
    }

    _destroyTriviaVideoPlayer() {
      if (this._tvVideoController) {
        try {
          if (typeof this._tvVideoController.destroy === "function") {
            this._tvVideoController.destroy();
          }
        } catch (_e) {}
        this._tvVideoController = null;
      }
      if (this._tvVideoDomEl && this._tvVideoDomEl.parentElement) {
        this._tvVideoDomEl.parentElement.removeChild(this._tvVideoDomEl);
      }
      this._tvVideoDomEl = null;
      this._tvVideoKey = "";
      this._tvVideoLastActionTs = 0;
    }

    _syncTriviaVideoPlayer() {
      let qv = null;
      let vs = null;
      let isVideoActive = false;

      if (this.tvMode === "tvRoom") {
        const room = this.tvRoom;
        const meta = room && room.meta;
        const st = room && room.state;
        const hasBoardQ = Boolean(st && st.board && st.board.view === "question");
        if (meta && meta.status === "playing" && st && (hasBoardQ || st.questionText)) {
          qv = st;
          vs = st.visualType === "video" ? st : null;
          isVideoActive = Boolean(vs && (vs.videoId || vs.videoUrl));
        }
      } else {
        const s = this.session;
        const ds = s && s.displayState;
        const sc = ds && ds.screen;
        const p = (ds && ds.payload) || {};
        qv = p.questionView || p.currentQuestion || null;
        vs = qv && (qv.videoScene || (qv.visualType === "video" ? qv : null));
        isVideoActive = Boolean(
          s &&
            s.gameId === "trivia" &&
            (sc === "question" || sc === "reveal") &&
            vs &&
            (vs.videoId || vs.videoUrl)
        );
      }

      if (!isVideoActive) {
        this._destroyTriviaVideoPlayer();
        return;
      }

      const slot = document.getElementById("ttv-trivia-video-slot");
      if (!slot || !window.AlMaidanVideoScenePlayer) return;

      const vKey = `${qv.questionId || ""}|${vs.videoType || ""}|${vs.videoId || ""}|${vs.videoUrl || ""}|${vs.startTime || 0}|${vs.endTime || ""}`;
      if (this._tvVideoKey !== vKey || !this._tvVideoController || !this._tvVideoDomEl) {
        this._destroyTriviaVideoPlayer();
        this._tvVideoDomEl = document.createElement("div");
        this._tvVideoDomEl.className = "ttv-video-player-inner";
        slot.innerHTML = "";
        slot.appendChild(this._tvVideoDomEl);
        this._tvVideoKey = vKey;
        const activeQId = String(qv.questionId || "");
        const notifyVideoReadyOnTv = () => {
          if (
            this.tvMode === "tvRoom" &&
            window.TaaleelahTvRoomSync &&
            typeof window.TaaleelahTvRoomSync.notifyTvVideoReady === "function"
          ) {
            window.TaaleelahTvRoomSync.notifyTvVideoReady(activeQId).catch(() => {});
          }
        };
        this._tvVideoController = window.AlMaidanVideoScenePlayer.mount(this._tvVideoDomEl, {
          videoType: vs.videoType,
          videoUrl: vs.videoUrl,
          videoId: vs.videoId,
          videoMode: vs.videoMode,
          startTime: vs.startTime,
          questionEndTime: vs.questionEndTime !== undefined ? vs.questionEndTime : qv.questionEndTime,
          endTime: vs.endTime,
          answerStartTime: vs.answerStartTime !== undefined ? vs.answerStartTime : qv.answerStartTime,
          answerEndTime: vs.answerEndTime || qv.answerEndTime || vs.revealEndTime || qv.revealEndTime || null,
          revealEndTime: vs.revealEndTime || qv.revealEndTime || null,
          answerRevealed: Boolean(qv.answerRevealed),
          isTvMode: true,
          autoplay: true,
          muted: !this.soundEnabled,
          maxReplays: Infinity,
          onReady: notifyVideoReadyOnTv,
          onClipStart: notifyVideoReadyOnTv,
          onError: notifyVideoReadyOnTv
        });
      } else {
        if (this._tvVideoDomEl.parentElement !== slot) {
          // إعادة إلحاق عنصر الفيديو المستمر بدون تدمير أو وميض أثناء تحديثات التلميحات أو المؤقت
          slot.innerHTML = "";
          slot.appendChild(this._tvVideoDomEl);
        }
        if (qv.answerRevealed && this._tvVideoController) {
          const ansStart = vs.answerStartTime !== undefined ? vs.answerStartTime : qv.answerStartTime;
          const ansEnd = vs.answerEndTime || qv.answerEndTime || vs.revealEndTime || qv.revealEndTime || null;
          if (this._tvVideoController.config) {
            if (ansStart !== undefined && ansStart !== null && Number.isFinite(Number(ansStart))) {
              this._tvVideoController.config.answerStartTime = Number(ansStart);
            }
            this._tvVideoController.config.answerEndTime = ansEnd;
            this._tvVideoController.config.revealEndTime = ansEnd;
          }
          if (typeof this._tvVideoController.setAnswerRevealed === "function") {
            this._tvVideoController.setAnswerRevealed(true);
          }
        }
      }

      const act = vs.videoAction || qv.videoAction || null;
      if (act && act.type && Number(act.ts) > this._tvVideoLastActionTs && this._tvVideoController) {
        this._tvVideoLastActionTs = Number(act.ts);
        if (act.type === "play") {
          this._tvVideoController.playMain({ isReplay: false, fromUserGesture: true });
        } else if (act.type === "replay") {
          this._tvVideoController.replay({ fromUserGesture: true });
        } else if (act.type === "reveal") {
          this._tvVideoController.playReveal({ fromUserGesture: true });
        } else if (act.type === "pause") {
          this._tvVideoController.pause();
        }
      }
    }

    _syncHintScrollAndAnimation() {
      const s = this.session;
      if (!s || s.gameId !== "trivia" || !s.displayState) return;
      const sc = s.displayState.screen;
      const p = s.displayState.payload || {};
      const qv = p.questionView || p.currentQuestion || null;
      if ((sc !== "question" && sc !== "reveal") || !qv) {
        this._prevHintQuestionId = "";
        this._prevHintCount = 0;
        return;
      }
      const qid = String(qv.questionId || qv.id || qv.questionText || "");
      const hints = extractRevealedHints(qv, p);
      const isSameQ = qid === this._prevHintQuestionId;
      const increased = (isSameQ && hints.length > this._prevHintCount) || (!isSameQ && hints.length > 0);

      if (hints.length > 0 && increased) {
        const listEl = document.getElementById("ttv-clues-list");
        const lastCard = listEl ? listEl.lastElementChild : null;
        if (lastCard) {
          lastCard.classList.add("is-new-hint");
          try {
            lastCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
          } catch (_e) {}
        }
      }
      this._prevHintQuestionId = qid;
      this._prevHintCount = hints.length;
    }

    _bindTvImageFallbacks() {
      if (!this.root) return;
      const smart = window.AlMaidanSmartImage;
      this.root.querySelectorAll("img.ttv-managed-img").forEach((img) => {
        const showFallbackBox = () => {
          const box = img.closest(".ttv-multi-img-card, .ttv-media-box, .ttv-answer-img-wrap");
          img.hidden = true;
          if (box && !box.querySelector(".ttv-img-fallback-box")) {
            const fb = document.createElement("div");
            fb.className = "ttv-img-fallback-box";
            fb.innerHTML = `${tvIcon("image", "ttv-img-fb-ico")}<strong>تعذّر تحميل الصورة</strong>`;
            box.appendChild(fb);
          }
        };
        if (smart && typeof smart.attachRetryAndFallback === "function") {
          smart.attachRetryAndFallback(img, {
            context: "TaaleelahTV",
            onFallback: showFallbackBox
          });
          return;
        }
        if (img.dataset.ttvFallbackBound === "1") return;
        img.dataset.ttvFallbackBound = "1";
        img.setAttribute("referrerpolicy", "no-referrer");
        img.removeAttribute("crossorigin");
        const onErr = () => {
          const retried = img.dataset.ttvRetried === "1";
          const origSrc = img.getAttribute("src") || "";
          if (!retried && origSrc && !origSrc.startsWith("data:")) {
            img.dataset.ttvRetried = "1";
            console.warn("[TaaleelahTV] إعادة محاولة تحميل الصورة:", origSrc);
            const sep = origSrc.includes("?") ? "&" : "?";
            img.src = `${origSrc}${sep}tvretry=${Date.now()}`;
            return;
          }
          console.warn("[TaaleelahTV] تعذّر تحميل الصورة بعد المحاولة:", origSrc);
          showFallbackBox();
        };
        img.addEventListener("error", onErr);
        if (img.complete && img.naturalWidth === 0) onErr();
      });

      this.root.querySelectorAll("img.ttv-party-art-img").forEach((img) => {
        const activateFallback = () => {
          img.hidden = true;
          const card = img.closest(".ttv-party-art-card");
          if (card) card.classList.add("is-img-fallback");
        };
        if (img.complete && img.naturalWidth === 0) {
          activateFallback();
        } else {
          img.addEventListener("error", activateFallback, { once: true });
        }
      });

      this.root.querySelectorAll("img.ttv-cultural-cat-img").forEach((img) => {
        const fallbackCover = "/src/assets/brand/default-card-cover.webp";
        const onErr = () => {
          if (img.dataset.fallbackApplied) return;
          img.dataset.fallbackApplied = "1";
          img.src = fallbackCover;
        };
        if (img.complete && img.naturalWidth === 0) onErr();
        else img.addEventListener("error", onErr, { once: true });
      });
    }

    _getQrSvg(url, size = 270) {
      if (!url || !window.SeenJeemQR) return "";
      const key = `${url}|${size}`;
      if (!this._qrCache.has(key)) {
        this._qrCache.set(
          key,
          window.SeenJeemQR.toSVG(url, { size, margin: 3, ariaLabel: `QR ربط تعليلة TV ${this.code}` })
        );
      }
      return this._qrCache.get(key);
    }

    /* =========================================================
       رسم الشاشات (Landing / Keypad / Lobby / Audience Challenge / Trivia)
       ========================================================= */
    _renderTopBarHtml() {
      const s = this.session || {};
      const showRoomBadge = Boolean(this.code);
      const isTvRoom = this.tvMode === "tvRoom";
      const allParticipants = isTvRoom ? this._getTvRoomPlayersList(this.tvRoom) : [];
      const audienceCount = allParticipants.filter((p) => p.role === "audience" && p.online !== false).length;
      const audioEng = window.TaaleelahTvAudio;
      const needsAudioUnlock = Boolean(isTvRoom && this.soundEnabled && audioEng && !audioEng.isUnlocked());
      const speechSupported = !audioEng || typeof audioEng.isSpeechSupported !== "function" || audioEng.isSpeechSupported();

      return `
        <header class="ttv-topbar">
          <div class="ttv-brand-lockup">
            ${getGoldenCrescentLogoSvg()}
            <div class="ttv-brand-copy">
              <strong class="ttv-brand-title">تعليلة <span>TV</span></strong>
              <span class="ttv-brand-sub">شاشة العرض التلفزيوني التفاعلي</span>
            </div>
          </div>

          <div class="ttv-topbar-controls">
            ${
              showRoomBadge
                ? `<div class="ttv-session-pill">${tvIcon("tv")}<span>كود الشاشة:</span><strong dir="ltr">${escapeHtml(this.code)}</strong></div>`
                : ""
            }
            ${
              isTvRoom
                ? `<div id="ttv-audience-pill" class="ttv-audience-pill">${tvIcon("users")}<span>الجمهور:</span><strong>${audienceCount}</strong></div>`
                : ""
            }
            <span id="ttv-conn-pill" class="ttv-conn-pill ${this.connected ? "is-on" : "is-off"}">
              ${tvConnMarkup(this.connected)}
            </span>
            ${
              needsAudioUnlock
                ? `<button
                    type="button"
                    id="ttv-studio-audio-banner"
                    class="ttv-dpad-btn ttv-studio-unlock-btn"
                    data-tv-focusable="true"
                    data-tv-focus-id="studio-unlock"
                  >
                    ${tvIcon("volume-2")}<span>تفعيل صوت الاستوديو</span>
                  </button>`
                : ""
            }
            <button
              type="button"
              id="ttv-btn-theme-cycle"
              class="ttv-dpad-btn ttv-theme-btn"
              data-tv-focusable="true"
              data-tv-focus-id="theme-cycle"
              title="تبديل مظهر شاشة التلفزيون (الأصلي / أركيد / مجلس)"
            >
              ${tvIcon("palette")}<span>${({ original: "الأصلي", retro: "أركيد", majlis: "مجلس" })[this.activeTheme || (window.TaaleelahTheme ? window.TaaleelahTheme.getCurrent() : "original")] || "الأصلي"}</span>
            </button>
            <button
              type="button"
              id="ttv-btn-sound-toggle"
              class="ttv-dpad-btn ttv-sound-btn${this.soundEnabled ? " is-sound-on" : ""}"
              data-tv-focusable="true"
              data-tv-focus-id="sound-toggle"
            >
              ${tvIcon(this.soundEnabled ? "volume-2" : "volume-x")}<span>${this.soundEnabled ? "الصوت مفعّل" : "الصوت مكتوم"}</span>
            </button>
            ${(() => {
              const { speaking, loading, isTvMuted } = this._getTvAnnouncerUiState();
              const isVoiceOn = Boolean(this.tvVoiceHostEnabled && !isTvMuted);
              const isActiveSpeak = Boolean(speaking && !isTvMuted);
              const isActiveLoad = Boolean(loading && !isTvMuted);
              const iconName = isActiveSpeak
                ? "audio-lines"
                : isActiveLoad
                  ? "radio"
                  : this.tvVoiceHostEnabled
                    ? "mic"
                    : "mic-off";
              return `<button
                type="button"
                id="ttv-btn-voice-host-toggle"
                class="ttv-dpad-btn ttv-voice-host-btn${isVoiceOn ? " is-voice-on" : ""}${isActiveSpeak ? " is-speaking" : ""}${isActiveLoad ? " is-loading" : ""}"
                data-tv-focusable="true"
                data-tv-focus-id="voice-host-toggle"
                aria-pressed="${String(Boolean(this.tvVoiceHostEnabled))}"
                title="${this.tvVoiceHostEnabled ? "المذيع الصوتي مفعّل — اضغط للإيقاف" : "تفعيل المذيع الصوتي العربي لقراءة الأسئلة تلقائياً"}"
              >
                ${tvIcon(iconName)}<span>المذيع الصوتي</span>
              </button>`;
            })()}
            ${
              isTvRoom &&
              this.tvRoom &&
              this.tvRoom.partyGame &&
              this.tvRoom.partyGame.public &&
              this.tvRoom.partyGame.public.gameType === "audience_challenge"
                ? (() => {
                    const bgmMuted = Boolean(
                      window.TaaleelahTvAudio &&
                        typeof window.TaaleelahTvAudio.isFeudBgmMuted === "function" &&
                        window.TaaleelahTvAudio.isFeudBgmMuted()
                    );
                    return `<button
                      type="button"
                      id="ttv-btn-feud-bgm-toggle"
                      class="ttv-dpad-btn ttv-sound-btn${!bgmMuted ? " is-sound-on" : ""}"
                      data-tv-focusable="true"
                      data-tv-focus-id="feud-bgm-toggle"
                      aria-pressed="${String(bgmMuted)}"
                      title="كتم أو تشغيل موسيقى الخلفية"
                    >
                      ${tvIcon(bgmMuted ? "volume-x" : "music")}<span>${bgmMuted ? "موسيقى: صامت" : "موسيقى: شغالة"}</span>
                    </button>`;
                  })()
                : ""
            }
            ${
              isTvRoom
                ? `<button
                    type="button"
                    id="ttv-btn-test-narrator"
                    class="ttv-dpad-btn ttv-narrator-test-btn"
                    data-tv-focusable="true"
                    data-tv-focus-id="test-narrator"
                    title="تشغيل مقطع اختباري لصوت الراوي الاحترافي"
                  >
                    ${tvIcon("mic")}<span>اختبار الراوي</span>
                  </button>`
                : ""
            }
            ${
              (s.gameId === "mafia" && (s.status === "playing" || s.status === "paired")) ||
              (isTvRoom && this.tvRoom && this.tvRoom.partyGame && this.tvRoom.partyGame.public && this.tvRoom.partyGame.public.gameType === "mafia")
                ? `<button
                    type="button"
                    id="ttv-btn-replay-narrator"
                    class="ttv-dpad-btn ttv-narrator-replay-btn"
                    data-tv-focusable="true"
                    data-tv-focus-id="narrator-replay"
                    title="إعادة نطق آخر إعلان للراوي فوراً"
                  >
                    ${tvIcon("repeat")}<span>إعادة آخر إعلان</span>
                  </button>
                  <button
                    type="button"
                    id="ttv-btn-narrator-toggle"
                    class="ttv-dpad-btn ttv-narrator-btn${this.narratorVoiceEnabled && this.soundEnabled ? " is-narrator-on" : ""}"
                    data-tv-focusable="true"
                    data-tv-focus-id="narrator-toggle"
                    title="قراءة نصوص الراوي بالصوت العربي التلقائي على سماعات التلفزيون"
                  >
                    ${tvIcon(this.narratorVoiceEnabled ? "mic" : "mic-off")}<span>${this.narratorVoiceEnabled ? "الراوي: مفعّل" : "الراوي: مكتوم"}</span>
                  </button>`
                : ""
            }
            ${
              isTvRoom && this._isCurrentUserAdmin()
                ? `<button
                    type="button"
                    id="ttv-btn-open-sim"
                    class="ttv-dpad-btn ttv-admin-sim-btn"
                    data-tv-focusable="true"
                    data-tv-focus-id="open-admin-sim"
                    title="محاكي الاختبار الفردي (خاص بالأدمن فقط)"
                  >
                    ${tvIcon("flask-conical")}<span>محاكي الاختبار (أدمن)</span>
                  </button>`
                : ""
            }
            ${
              (this.tvMode === "tvRoom" && this.tvRoom && this.tvRoom.meta && this.tvRoom.meta.status !== "lobby") ||
              s.status === "playing" ||
              s.status === "paired"
                ? `<button type="button" id="ttv-btn-new-session" class="ttv-dpad-btn ttv-ghost-btn" data-tv-focusable="true" data-tv-focus-id="new-session">${tvIcon("refresh-cw")}<span>غرفة جديدة</span></button>`
                : ""
            }
          </div>
        </header>
      `;
    }

    _renderKeypadOverlayHtml() {
      if (!this.keypadOpen) return "";
      return `
        <div class="ttv-keypad-overlay" role="dialog" aria-modal="true" aria-label="أدخل كود غرفة جاهزة">
          <div class="ttv-keypad-card">
            <div class="ttv-keypad-head">
              <h2>${tvIcon("keyboard")}<span>أدخل كود غرفة جاهزة</span></h2>
              <p>استخدم أسهم ريموت التلفزيون لإدخال كود الغرفة (مثل <strong>SUPC</strong> أو <strong>4829</strong>)</p>
            </div>
            <div class="ttv-keypad-display" dir="ltr" aria-live="polite">
              ${escapeHtml(this.keypadValue || "____")}
            </div>
            ${this.keypadError ? `<div class="ttv-keypad-error">${tvIcon("alert-triangle")}<span>${escapeHtml(this.keypadError)}</span></div>` : ""}
            <div class="ttv-keypad-grid">
              ${KEYPAD_ROWS.map((row) =>
                row
                  .map((k) => {
                    let label = k;
                    let cls = "ttv-dpad-btn ttv-key-btn";
                    if (k === "BACK") {
                      label = `${tvIcon("delete")}<span>مسح</span>`;
                      cls += " is-action";
                    } else if (k === "CLEAR") {
                      label = "تفريغ";
                      cls += " is-action";
                    } else if (k === "GO") {
                      label = this.keypadBusy ? `${tvIcon("clock")}<span>...</span>` : `${tvIcon("check")}<span>اتصال</span>`;
                      cls += " is-confirm";
                    } else if (k === "CLOSE") {
                      label = `${tvIcon("arrow-right")}<span>رجوع</span>`;
                      cls += " is-cancel";
                    }
                    return `<button type="button" class="${cls}" data-tv-focusable="true" data-tv-focus-id="key-${k}" data-ttv-key="${k}" ${this.keypadBusy ? "disabled" : ""}>${label}</button>`;
                  })
                  .join("")
              ).join("")}
            </div>
          </div>
        </div>
      `;
    }

    _renderLandingHtml() {
      const qrSvg = this.pairUrl ? this._getQrSvg(this.pairUrl, 270) : "";
      return `
        <main class="ttv-landing-stage">
          <div class="ttv-landing-grid">
            <section class="ttv-pair-card ttv-pair-primary">
              <div class="ttv-step-pill">${tvIcon("tv")}<span>الطريقة الأسرع • امسح أو أدخل الكود</span></div>
              <h1 class="ttv-hero-heading">اربط هاتفك بالتلفزيون في ثانيتين!</h1>
              <p class="ttv-hero-desc">
                امسح رمز <strong>QR</strong> بكاميرا هاتفك، أو افتح <strong>meedanplay.app</strong> واختر «عرض على التلفزيون» ثم أدخل الكود:
              </p>
              <div class="ttv-big-code-box" dir="ltr" aria-label="كود الربط ${escapeHtml(this.code)}">
                ${this.loading ? `<span class="ttv-code-loading">${tvIcon("clock")}<span>جاري توليد الكود...</span></span>` : formatSpacedCode(this.code)}
              </div>
              ${this.errorMessage ? `<div class="ttv-error-banner">${tvIcon("alert-triangle")}<span>${escapeHtml(this.errorMessage)}</span></div>` : ""}
              <div class="ttv-landing-actions">
                <button
                  type="button"
                  id="ttv-btn-open-keypad"
                  class="ttv-dpad-btn ttv-primary-action-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="open-keypad"
                >
                  ${tvIcon("keyboard")}<span>أدخل كود غرفة جاهزة</span>
                </button>
                <button
                  type="button"
                  id="ttv-btn-refresh-code"
                  class="ttv-dpad-btn ttv-secondary-action-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="refresh-code"
                >
                  ${tvIcon("refresh-cw")}<span>توليد كود جديد</span>
                </button>
                <button
                  type="button"
                  id="ttv-btn-refresh-bank"
                  class="ttv-dpad-btn ttv-secondary-action-btn ttv-refresh-bank-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="refresh-bank"
                  ${this._bankSyncBusy ? "disabled" : ""}
                >
                  ${this._bankSyncBusy ? `${tvIcon("clock")}<span>جاري التحديث...</span>` : `${tvIcon("refresh-cw")}<span>تحديث الأسئلة</span>`}
                </button>
              </div>
            </section>

            <section class="ttv-pair-card ttv-pair-qr-panel">
              <div class="ttv-qr-frame">
                ${qrSvg || `<div class="ttv-qr-placeholder">${tvIcon("clock", "ttv-hero-svg-md")}</div>`}
              </div>
              <div class="ttv-qr-caption">
                <strong>${tvIcon("smartphone")}<span>امسح الرمز للربط الفوري</span></strong>
                <span dir="ltr">${escapeHtml(this.pairUrl || "https://meedanplay.app/?pairTV=...")}</span>
              </div>
              <div class="ttv-games-badges">
                <span>${tvIcon("mic")}<span>تحدي الجمهور</span></span>
                <span>${tvIcon("target")}<span>التحدي الثقافي</span></span>
                <span>${tvIcon("mask")}<span>المافيا</span></span>
              </div>
            </section>
          </div>
        </main>
      `;
    }

    _renderPairedLobbyHtml(session) {
      const hostName = session.hostName || "المقدم";
      const gameIconName =
        session.gameId === "audience-challenge"
          ? "mic"
          : session.gameId === "trivia"
            ? "target"
            : session.gameId === "mafia"
              ? "mask"
              : "gamepad-2";
      const gameLabel =
        session.gameId === "audience-challenge"
          ? "تحدي الجمهور"
          : session.gameId === "trivia"
            ? "التحدي الثقافي (سين جيم)"
            : session.gameId === "mafia"
              ? "لعبة المافيا — الراوي الآلي"
              : "جاري اختيار اللعبة من هاتف المقدم...";

      return `
        <main class="ttv-lobby-stage">
          <div class="ttv-lobby-card">
            <div class="ttv-lobby-pulse">${tvIcon("tv", "ttv-hero-svg-lg")}</div>
            <div class="ttv-connected-tag"><span class="ttv-conn-dot is-on" aria-hidden="true"></span><span>تم الربط بنجاح مع هاتف المقدم</span></div>
            <h1 class="ttv-lobby-title">أهلاً يا ${escapeHtml(hostName)}!</h1>
            <p class="ttv-lobby-sub">${tvIcon(gameIconName)}<span>${escapeHtml(gameLabel)}</span></p>
            <div class="ttv-lobby-hint">
              ${tvIcon("lock")}<span>ستبدأ الشاشة بالعرض التلقائي فور انطلاق الجولة من الهاتف • الإجابات السرية محمية بالكامل</span>
            </div>
          </div>
        </main>
      `;
    }

    /* =========================================================
       1) مسرح «تحدي الجمهور» للتلفزيون (Audience Challenge TV Stage)
       ========================================================= */
    _renderAudienceChallengeStage(session) {
      const ds = session.displayState || {};
      const screen = ds.screen || "board";
      const p = ds.payload || {};
      const teamNames = Array.isArray(p.teamNames) && p.teamNames.length >= 2 ? p.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(p.scores) && p.scores.length >= 2 ? p.scores : [0, 0];
      const mult = Number(p.multiplier) || 1;
      const spotTeam = p.phase === "steal" ? p.stealTeamIdx : p.activeTeamIdx;

      const strikeOverlay =
        this._strikeOverlayCount > 0
          ? `<div class="ttv-strike-overlay" aria-live="assertive"><div class="ttv-strike-x-massive">${"✕".repeat(this._strikeOverlayCount)}</div></div>`
          : "";

      if (screen === "winner") {
        const isDraw = scores[0] === scores[1];
        const winIdx = scores[0] >= scores[1] ? 0 : 1;
        return `
          <main class="ttv-game-stage ttv-winner-stage">
            <div class="ttv-winner-trophy">${tvIcon("trophy", "ttv-trophy-svg")}</div>
            <div class="ttv-phase-pill">نهاية تحدي الجمهور</div>
            <h1 class="ttv-winner-headline">
              ${isDraw ? `${tvIcon("handshake")}<span>تعادل مثير بين الفريقين!</span>` : `مبروك الفوز لـ «${escapeHtml(teamNames[winIdx])}»!`}
            </h1>
            <div class="ttv-winner-scores-grid">
              <div class="ttv-winner-card is-team-0${!isDraw && winIdx === 0 ? " is-champ" : ""}">
                <span>${tvTeamDot("A")}${escapeHtml(teamNames[0])}</span>
                <strong>${scores[0]}</strong>
              </div>
              <div class="ttv-winner-card is-team-1${!isDraw && winIdx === 1 ? " is-champ" : ""}">
                <span>${tvTeamDot("B")}${escapeHtml(teamNames[1])}</span>
                <strong>${scores[1]}</strong>
              </div>
            </div>
          </main>
        `;
      }

      if (screen === "fast-money" && p.fastMoney) {
        const fm = p.fastMoney;
        const target = Number(fm.target) || 200;
        const total = Number(fm.visibleTotal) || 0;
        const pct = Math.min(100, Math.round((total / target) * 100));
        const qs = Array.isArray(fm.questions) ? fm.questions : [];
        const p1 = Array.isArray(fm.p1Answers) ? fm.p1Answers : [];
        const p2 = Array.isArray(fm.p2Answers) ? fm.p2Answers : [];

        return `
          <main class="ttv-game-stage ttv-ff-fm-stage">
            ${fm.duplicateFlash ? `<div class="ttv-strike-overlay"><div class="ttv-dup-massive">${tvIcon("repeat")}<span>إجابة مكررة!</span></div></div>` : ""}
            <div class="ttv-fm-header">
              <div>
                <div class="ttv-phase-pill">${tvIcon("zap")}<span>الجولة السريعة (Fast Money) — ${escapeHtml(fm.teamName || "")}</span></div>
                <h1 class="ttv-fm-heading">${fm.subPhase === "p1" ? "دور اللاعب الأول" : fm.subPhase === "p2" ? `${tvIcon("eye-off")}<span>دور اللاعب الثاني (إجابات الأول مخفية)</span>` : "الكشف الحماسي نحو 200 نقطة!"}</h1>
              </div>
              <div class="ttv-fm-meters">
                ${fm.subPhase !== "reveal" ? `<div class="ttv-fm-clock${(fm.timeLeft || 0) <= 5 ? " is-urgent" : ""}"><span>الوقت</span><strong>${fm.timeLeft || 0}</strong></div>` : ""}
                <div class="ttv-fm-total${total >= target ? " is-won" : ""}"><span>المجموع / ${target}</span><strong>${total}</strong></div>
              </div>
            </div>
            <div class="ttv-fm-progress-track"><div class="ttv-fm-progress-fill" style="width:${pct}%"></div></div>
            <div class="ttv-fm-rows">
              ${qs
                .map((_q, i) => {
                  const a1 = p1[i] || {};
                  const a2 = p2[i] || {};
                  return `
                    <div class="ttv-fm-row${fm.activeQIdx === i && fm.subPhase !== "reveal" ? " is-active" : ""}">
                      <div class="ttv-fm-cell${a1.revealed ? " is-shown" : ""}">
                        <span>${a1.revealed ? escapeHtml(a1.text || "—") : fm.subPhase === "p2" ? `${tvIcon("eye-off")}<span>مخفية</span>` : "••••••"}</span>
                        <strong>${a1.revealed ? a1.points : "—"}</strong>
                      </div>
                      <div class="ttv-fm-idx">#${i + 1}</div>
                      <div class="ttv-fm-cell${a2.revealed ? " is-shown" : ""}">
                        <span>${a2.revealed ? escapeHtml(a2.text || "—") : "••••••"}</span>
                        <strong>${a2.revealed ? a2.points : "—"}</strong>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </main>
        `;
      }

      const answers = Array.isArray(p.answers) ? p.answers : [];
      const bw = p.buzzWinner || null;
      const isSteal = p.phase === "steal";
      const strikes = Number(p.strikes) || 0;
      const multBadge =
        mult === 3
          ? `${tvIcon("flame")}<span>×3</span>`
          : mult === 2
            ? `${tvIcon("zap")}<span>×2</span>`
            : `الجولة ${p.roundNumber || 1} / ${p.totalRounds || 4}`;

      return `
        <main class="ttv-game-stage ttv-ff-stage${isSteal ? " is-steal" : ""}">
          ${strikeOverlay}

          <section class="ttv-ff-scoreboard">
            <div class="ttv-team-pillar is-team-0${spotTeam === 0 ? " is-spotlight" : ""}">
              <span class="ttv-team-name">${tvTeamDot("A")}${escapeHtml(teamNames[0])}</span>
              <strong class="ttv-team-score">${scores[0]}</strong>
            </div>
            <div class="ttv-pot-pillar">
              <span class="ttv-pot-label">نقاط الجولة</span>
              <strong class="ttv-pot-val">${p.roundPot || 0}</strong>
              <span class="ttv-mult-pill">${multBadge}</span>
            </div>
            <div class="ttv-team-pillar is-team-1${spotTeam === 1 ? " is-spotlight" : ""}">
              <span class="ttv-team-name">${tvTeamDot("B")}${escapeHtml(teamNames[1])}</span>
              <strong class="ttv-team-score">${scores[1]}</strong>
            </div>
          </section>

          <section class="ttv-ff-question-bar">
            <h1 class="ttv-ff-question-text">${escapeHtml(p.question || "")}</h1>
            <div class="ttv-ff-question-actions">
              ${this._renderQuestionReplayButtonHtml(p.question || "", "is-compact")}
              <div class="ttv-strikes-row" aria-label="الأخطاء ${strikes} من 3">
                ${[0, 1, 2].map((i) => `<span class="ttv-strike-box${i < strikes ? " is-hit" : ""}">✕</span>`).join("")}
              </div>
            </div>
          </section>

          ${
            screen === "faceoff"
              ? bw && bw.name
                ? `<div class="ttv-buzzer-spotlight is-team-${Number(bw.teamIdx ?? bw.team ?? 0)}">
                     <span class="ttv-buzz-ico">${tvIcon("bell")}</span>
                     <strong>أسرع جرس: ${escapeHtml(bw.name)}</strong>
                     <span>(${escapeHtml(teamNames[Number(bw.teamIdx ?? bw.team ?? 0)])})${bw.reactionMs != null ? ` • ${tvIcon("timer")} ${bw.reactionMs}ms` : ""}</span>
                   </div>`
                : `<div class="ttv-buzzer-open-banner">${tvIcon("bell")}<span>مرحلة المواجهة (Face-Off) — الجرس مفتوح الآن!</span></div>`
              : isSteal
                ? `<div class="ttv-steal-banner">${tvIcon("zap")}<span>فرصة السرقة الآن لـ «${escapeHtml(teamNames[p.stealTeamIdx] || "")}» — إجابة واحدة تسرق ${p.roundPot || 0} نقطة!</span></div>`
                : p.awardedToTeam !== null && p.awardedToTeam !== undefined
                  ? `<div class="ttv-award-banner">${tvIcon("trophy")}<span>تم منح ${p.roundPot || 0} نقطة إلى «${escapeHtml(teamNames[p.awardedToTeam] || "")}»!</span></div>`
                  : ""
          }

          <section class="ttv-ff-answers-grid">
            ${answers
              .map((ans, idx) => {
                const isRev = Boolean(ans && ans.revealed && ans.text);
                const pts = isRev && Number.isFinite(Number(ans.points)) ? Number(ans.points) * mult : "";
                return `
                  <div class="ttv-ff-tile${isRev ? " is-revealed" : ""}">
                    <div class="ttv-ff-tile-inner">
                      <div class="ttv-ff-tile-front">
                        <span class="ttv-ff-rank">${Number(ans.rank) || idx + 1}</span>
                        <span class="ttv-ff-hidden-bar"></span>
                      </div>
                      <div class="ttv-ff-tile-back">
                        <span class="ttv-ff-rank is-rev">${Number(ans.rank) || idx + 1}</span>
                        <span class="ttv-ff-ans-text">${isRev ? escapeHtml(ans.text) : ""}</span>
                        <strong class="ttv-ff-ans-pts">${pts}</strong>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </section>
        </main>
      `;
    }

    /* =========================================================
       2) مسرح «التحدي الثقافي / سين جيم» للتلفزيون (Trivia TV Stage)
       ========================================================= */
    _renderTriviaScoreboard(teams, activeTurn, doubleArmed = false) {
      const list =
        Array.isArray(teams) && teams.length > 0
          ? teams
          : [
              { name: "الفريق الأول", score: 0 },
              { name: "الفريق الثاني", score: 0 }
            ];
      return `
        <section class="ttv-trivia-scoreboard" style="grid-template-columns: repeat(${Math.min(4, list.length)}, minmax(0, 1fr));">
          ${list
            .map((t, idx) => {
              const pu = t && t.powerups ? t.powerups : null;
              const doubleLeft = pu && Number.isFinite(Number(pu.doubleLeft)) ? Number(pu.doubleLeft) : null;
              const swapLeft = pu && Number.isFinite(Number(pu.swapLeft)) ? Number(pu.swapLeft) : null;
              const isActive = activeTurn === idx;
              return `
                <div class="ttv-trivia-team-card is-team-${idx % 4}${isActive ? " is-active-turn" : ""}${isActive && doubleArmed ? " is-double-armed" : ""}">
                  <div class="ttv-trivia-team-meta">
                    <span class="ttv-trivia-team-name">${escapeHtml((t && t.name) || `الفريق ${idx + 1}`)}</span>
                    ${
                      pu
                        ? `<div class="ttv-team-powerups">
                            ${doubleLeft !== null ? `<span class="ttv-pu-chip${doubleLeft <= 0 ? " is-used" : ""}${isActive && doubleArmed ? " is-armed" : ""}">${tvIcon("zap")}<span>2× (${doubleLeft})</span></span>` : ""}
                            ${swapLeft !== null ? `<span class="ttv-pu-chip${swapLeft <= 0 ? " is-used" : ""}">${tvIcon("repeat")}<span>تبديل (${swapLeft})</span></span>` : ""}
                           </div>`
                        : ""
                    }
                  </div>
                  <div class="ttv-trivia-team-right">
                    <strong class="ttv-trivia-team-score">${Number(t && t.score) || 0}</strong>
                    ${isActive ? `<span class="ttv-turn-chip">${doubleArmed ? `${tvIcon("zap")}<span>2× نشطة</span>` : `${tvIcon("target")}<span>الدور الآن</span>`}</span>` : ""}
                  </div>
                </div>
              `;
            })
            .join("")}
        </section>
      `;
    }

    _renderTriviaQuestionMediaHtml(qv, isRevealed) {
      const visualType = String((qv && (qv.visualType || qv.type)) || "normal")
        .trim()
        .toLowerCase();
      const vs = qv && (qv.videoScene || (visualType === "video" ? qv : null));

      // 1) أسئلة الفيديو (YouTube / MP4)
      if (visualType === "video" && vs && (vs.videoId || vs.videoUrl)) {
        return `
          <div class="ttv-media-box ttv-video-media-box">
            <div id="ttv-trivia-video-slot" class="ttv-trivia-video-slot"></div>
          </div>
        `;
      }

      // 2) وضع الذاكرة عند إخفاء الصورة بعد انتهاء المعاينة وقبل كشف الإجابة
      const memInfo = this._resolveTvMemoryPhase(qv, isRevealed);
      if (memInfo.isMemory && !isRevealed && memInfo.phase === "question") {
        return `
          <div class="ttv-memory-hidden-banner">
            ${tvIcon("brain", "ttv-hero-svg-md")}
            <strong>انتهى وقت المعاينة — أجب من ذاكرتك</strong>
          </div>
        `;
      }

      // 3) استخراج جميع الصور من كل الحقول الممكنة (images[], image1/image2, leftImage/rightImage, questionImage...)
      const imgs = extractQuestionImages(qv);
      const ansImgUrl = isRevealed && qv.answerImage ? normalizeMediaUrl(qv.answerImage) : "";

      if (imgs.length >= 2) {
        const isPair = imgs.length === 2;
        const isSpotDiff = visualType === "spot-diff";
        const connectorIcon = qv.showPlus ? "+" : tvIcon("link");
        return `
          <div class="ttv-multi-media-wrap${isPair ? " is-pair" : ""}${isSpotDiff ? " is-spot-diff" : ""}" style="--ttv-img-cols:${isPair ? 2 : Math.min(4, imgs.length)}">
            ${imgs
              .map(
                (item, idx) => `
                  ${isPair && idx === 1 && !isSpotDiff ? `<div class="ttv-img-connector" aria-hidden="true">${connectorIcon}</div>` : ""}
                  <div class="ttv-multi-img-card">
                    ${isSpotDiff ? `<span class="ttv-img-card-label">الصورة ${idx + 1}</span>` : ""}
                    <img
                      src="${escapeHtml(item.url)}"
                      alt="صورة ${idx + 1}"
                      class="ttv-multi-img ttv-managed-img"
                      referrerpolicy="no-referrer"
                      decoding="async"
                    />
                  </div>
                `
              )
              .join("")}
          </div>
        `;
      }

      if (imgs.length === 1) {
        const img = imgs[0];
        const isBlur = visualType === "blur" || Boolean(qv.isBlurred);
        const isZoom = visualType === "zoom";
        const isInvert = visualType === "invert";
        const isSilhouette = visualType === "silhouette";

        let imgStyle = "";
        let fxClass = "";
        if (!isRevealed) {
          if (isBlur) {
            const blurPx = qv.blurReduced
              ? Number(qv.halfBlur) || Math.max(4, Math.round((Number(qv.blurLevel) || 18) / 2))
              : Number(qv.blurLevel) || 18;
            imgStyle = `filter: blur(${blurPx}px);`;
            fxClass = " is-fx-blur";
          } else if (isZoom) {
            const zoomVal = qv.zoomReduced
              ? Number(qv.halfZoom) || Math.max(1.5, Number(((Number(qv.zoomLevel) || 3.8) / 2).toFixed(2)))
              : Number(qv.zoomLevel) || 3.8;
            const origin = String(qv.zoomOrigin || "center center");
            imgStyle = `transform: scale(${zoomVal}); transform-origin: ${escapeHtml(origin)};`;
            fxClass = " is-fx-zoom";
          } else if (isInvert) {
            imgStyle = "filter: invert(1);";
            fxClass = " is-fx-invert";
          } else if (isSilhouette) {
            imgStyle = "filter: brightness(0);";
            fxClass = " is-fx-silhouette";
          }
        } else {
          // عند كشف الإجابة: إزالة التغبيش/الزوم/الفلتر بسلاسة تامة
          imgStyle = "filter: none; transform: scale(1);";
          const fromFx = isBlur
            ? " is-fx-from-blur"
            : isZoom
              ? " is-fx-from-zoom"
              : isInvert
                ? " is-fx-from-invert"
                : isSilhouette
                  ? " is-fx-from-silhouette"
                  : "";
          fxClass = ` is-fx-cleared${fromFx}`;
        }

        const displayUrl = isRevealed && ansImgUrl ? ansImgUrl : img.url;
        return `
          <div class="ttv-media-box${fxClass}">
            <div class="ttv-single-img-frame${isZoom ? " is-zoom-frame" : ""}">
              <img
                src="${escapeHtml(displayUrl)}"
                alt="${escapeHtml(img.label || "صورة السؤال")}"
                class="ttv-question-img ttv-managed-img"
                style="${imgStyle}"
                referrerpolicy="no-referrer"
                decoding="async"
              />
            </div>
          </div>
        `;
      }

      if (ansImgUrl) {
        return `
          <div class="ttv-media-box is-fx-cleared">
            <div class="ttv-single-img-frame">
              <img
                src="${escapeHtml(ansImgUrl)}"
                alt="صورة الإجابة"
                class="ttv-question-img ttv-managed-img"
                referrerpolicy="no-referrer"
                decoding="async"
              />
            </div>
          </div>
        `;
      }

      return "";
    }

    _renderTriviaStage(session) {
      const ds = session.displayState || {};
      const screen = ds.screen || "board";
      const p = ds.payload || {};
      const teams = Array.isArray(p.teams) ? p.teams : [];
      const activeTurn = Number.isInteger(p.activeTurn) ? p.activeTurn : 0;
      const doubleArmed = Boolean(p.doubleArmed);

      if (screen === "winner") {
        const w = p.winnerView || p;
        const sortedTeams = (Array.isArray(w.teams) ? w.teams : teams).slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
        return `
          <main class="ttv-game-stage ttv-winner-stage">
            <div class="ttv-winner-trophy">${tvIcon("trophy", "ttv-trophy-svg")}</div>
            <div class="ttv-phase-pill">${escapeHtml(w.eyebrow || "مبروك الفوز!")}</div>
            <h1 class="ttv-winner-headline">${escapeHtml(w.title || "نهاية التحدي الثقافي!")}</h1>
            <div class="ttv-winner-scores-grid" style="grid-template-columns: repeat(${Math.min(4, Math.max(2, sortedTeams.length))}, minmax(0, 1fr));">
              ${sortedTeams
                .map(
                  (t, idx) => `
                <div class="ttv-winner-card is-team-${idx % 4}${idx === 0 ? " is-champ" : ""}">
                  <span>${idx === 0 ? tvIcon("crown", "ttv-crown-ico") : tvTeamDot(idx)}${escapeHtml(t.name || `الفريق ${idx + 1}`)}</span>
                  <strong>${Number(t.score) || 0}</strong>
                </div>
              `
                )
                .join("")}
            </div>
          </main>
        `;
      }

      if (screen === "question" || screen === "reveal") {
        const qv = p.questionView || p.currentQuestion || p;
        const isRevealed = Boolean(screen === "reveal" || qv.answerRevealed || p.answerRevealed);
        const legacyMemInfo = this._resolveTvMemoryPhase(qv, isRevealed);
        const isLegacyMemPreview = Boolean(
          legacyMemInfo.isMemory && !isRevealed && (legacyMemInfo.phase === "viewing" || legacyMemInfo.phase === "loading" || legacyMemInfo.phase === "ready")
        );
        const timer = qv.timer || {};
        const isUnlimited = !isLegacyMemPreview && timer.status === "unlimited";
        const isPaused = !isLegacyMemPreview && timer.status === "paused";
        const totalSec = isLegacyMemPreview
          ? Math.max(1, Number(qv.memoryTotal || legacyMemInfo.totalSec) || 15)
          : Math.max(1, Number(timer.totalSeconds || qv.timerMax) || 60);
        const offsetMs =
          window.TaaleelahTvSync && typeof window.TaaleelahTvSync.getServerTimeOffsetMs === "function"
            ? window.TaaleelahTvSync.getServerTimeOffsetMs()
            : 0;
        const remSec = isLegacyMemPreview
          ? Math.max(0, Number(qv.memoryRemaining ?? legacyMemInfo.remSec ?? totalSec))
          : isUnlimited
            ? 0
            : timer.status === "running" && timer.endAtMs
              ? Math.max(0, Math.ceil((Number(timer.endAtMs) - (Date.now() + offsetMs)) / 1000))
              : Math.max(0, Number(timer.remainingSeconds ?? qv.timerRemaining ?? totalSec));
        const pct = isUnlimited ? 100 : Math.max(0, Math.min(100, Math.round((remSec / totalSec) * 100)));

        const hints = isLegacyMemPreview ? [] : extractRevealedHints(qv, p);
        const mediaHtml = this._renderTriviaQuestionMediaHtml(qv, isRevealed);
        const smartVis =
          window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.splitVisualQuestionCaption === "function"
            ? window.AlMaidanSmartImage.splitVisualQuestionCaption(qv, { categoryId: qv.categoryId, categoryName: qv.categoryName })
            : { cleanQuestion: String((qv && qv.questionText) || "").trim(), captionHint: "" };
        const displayQuestionText = isLegacyMemPreview
          ? ""
          : smartVis.cleanQuestion || String((qv && qv.questionText) || "").trim();
        if (!isLegacyMemPreview && hints.length > 0 && smartVis.captionHint && !hints.some((h) => String(h).includes(smartVis.captionHint))) {
          hints.unshift(smartVis.captionHint);
        }
        const visualType = String((qv && (qv.visualType || qv.type)) || "normal")
          .trim()
          .toLowerCase();
        const vs = qv && (qv.videoScene || (visualType === "video" ? qv : null));
        const isVideoQuestion = Boolean(visualType === "video" && vs && (vs.videoId || vs.videoUrl));
        const isCompleteScene = String((vs && vs.videoMode) || qv.videoMode || "").trim().toLowerCase() === "complete-scene";
        const videoModeLabel = isCompleteScene
          ? `${tvIcon("clapperboard")}<span>أكمل المشهد</span>`
          : `${tvIcon("video")}<span>سؤال على المشهد</span>`;
        const ansImgInBox =
          isRevealed && qv.answerImage && extractQuestionImages(qv).length >= 2
            ? `<div class="ttv-answer-img-wrap"><img src="${escapeHtml(normalizeMediaUrl(qv.answerImage))}" alt="صورة الإجابة" class="ttv-answer-img ttv-managed-img" referrerpolicy="no-referrer" decoding="async" /></div>`
            : "";

        const hintsHtml =
          hints.length > 0
            ? `<div id="ttv-clues-list" class="ttv-clues-list${!isVideoQuestion && hints.length >= 2 ? " is-multi-grid" : ""}" aria-live="polite">
                ${hints
                  .map(
                    (hintStr, idx) => `
                      <div class="ttv-clue-card">
                        <span class="ttv-clue-badge">${tvIcon("lightbulb")}<span>تلميح ${idx + 1}</span></span>
                        <span class="ttv-clue-text">${escapeHtml(hintStr)}</span>
                      </div>
                    `
                  )
                  .join("")}
              </div>`
            : "";

        const activeLegacyTeam = teams[activeTurn] || teams[0];
        const legacyVarHtml =
          isRevealed && qv.answerText
            ? this._renderTvAiVarInnerHtml({
                revealed: true,
                questionKey: `legacy::${qv.questionId || ""}::${displayQuestionText || qv.questionText || ""}::${qv.answerText}`,
                question: displayQuestionText || qv.questionText || "",
                officialAnswer: qv.answerText || "",
                teamName: (activeLegacyTeam && activeLegacyTeam.name) || "",
                categoryName: qv.categoryName || ""
              })
            : (this._syncTvAiVarContext({ revealed: false }), "");

        const revealBoxHtml =
          isRevealed && (qv.answerText || ansImgInBox)
            ? `
              <div class="ttv-answer-reveal-box${isVideoQuestion ? " is-side-reveal" : ""}">
                <span class="ttv-answer-reveal-tag">${tvIcon("check-circle")}<span>الإجابة الصحيحة</span></span>
                ${qv.answerText ? `<strong class="ttv-answer-reveal-text">${escapeHtml(qv.answerText)}</strong>` : ""}
                ${qv.explanationText ? `<p class="ttv-answer-reveal-exp">${escapeHtml(qv.explanationText)}</p>` : ""}
                ${ansImgInBox}
                ${legacyVarHtml ? `<div id="ttv-ai-var-mount" class="ttv-ai-var-mount">${legacyVarHtml}</div>` : ""}
              </div>
            `
            : "";

        return `
          <main class="ttv-game-stage ttv-trivia-q-stage${isVideoQuestion ? " is-video-q-stage" : ""}">
            ${this._renderTriviaScoreboard(teams, activeTurn, doubleArmed)}

            <section class="ttv-trivia-q-card${isVideoQuestion ? " is-video-q-card" : ""}">
              <div class="ttv-trivia-q-meta">
                <span class="ttv-cat-badge">${tvResolveIcon(qv.categoryIcon, "target")}<span>${escapeHtml(qv.categoryName || "التحدي الثقافي")}</span></span>
                <span class="ttv-pts-badge">${Number(qv.effectivePoints || qv.points || qv.basePoints) || 200} نقطة${qv.doubleActive ? ` • ${tvIcon("zap")} 2×` : ""}</span>
                <div class="ttv-trivia-meta-end">
                  ${!isLegacyMemPreview && displayQuestionText ? this._renderQuestionReplayButtonHtml(displayQuestionText) : ""}
                  <div class="ttv-trivia-timer-pill${isPaused ? " is-paused" : ""}">
                    <span>${tvIcon(isPaused ? "pause" : "timer")}</span>
                    <strong id="ttv-trivia-timer-num" class="${!isUnlimited && remSec <= 10 && remSec > 0 ? "is-urgent" : ""}">${isUnlimited ? "∞" : remSec}</strong>
                    ${isUnlimited ? "" : `<span>${isPaused ? "متوقف" : "ث"}</span>`}
                  </div>
                </div>
              </div>

              <div class="ttv-trivia-timer-track">
                <div id="ttv-trivia-timer-fill" class="ttv-trivia-timer-fill${!isUnlimited && remSec <= 10 && remSec > 0 ? " is-urgent" : ""}" style="width:${pct}%"></div>
              </div>

              ${
                isVideoQuestion
                  ? `
                    <div class="ttv-trivia-q-body is-video-split${hints.length > 0 ? " has-hints" : ""}${isRevealed ? " is-revealed" : ""}">
                      <div class="ttv-video-col">
                        ${mediaHtml}
                      </div>
                      <div class="ttv-video-text-col">
                        <span class="ttv-video-mode-pill ${isCompleteScene ? "is-complete" : "is-question"}">${videoModeLabel}</span>
                        ${
                          displayQuestionText
                            ? `<h1 class="ttv-trivia-q-text is-video-side">${escapeHtml(displayQuestionText)}</h1>`
                            : ""
                        }
                        ${hintsHtml}
                        ${revealBoxHtml}
                      </div>
                    </div>
                  `
                  : `
                    <div class="ttv-trivia-q-body${mediaHtml ? " has-media" : ""}${hints.length > 0 ? " has-hints" : ""}">
                      ${
                        isLegacyMemPreview
                          ? `<div class="ttv-memory-wait-banner">${tvIcon("eye")}<span>ركّز في تفاصيل الصورة جيداً... سيظهر السؤال بعد انتهاء المعاينة</span></div>`
                          : displayQuestionText || qv.isCharades
                            ? `<h1 class="ttv-trivia-q-text${mediaHtml ? " is-with-media" : ""}">
                                ${escapeHtml(displayQuestionText || (qv.isCharades ? "تحدي التمثيل — شاهد الممثّل وخمّن الإجابة!" : ""))}
                               </h1>`
                            : ""
                      }
                      ${mediaHtml}
                      ${hintsHtml}
                    </div>
                    ${revealBoxHtml}
                  `
              }
            </section>
          </main>
        `;
      }

      // شاشة لوحة الفئات والنقاط (Board: 200 / 400 / 600)
      const board = Array.isArray(p.board) ? p.board : [];
      const colsCount = Math.max(1, Math.min(6, board.length || 6));
      return `
        <main class="ttv-game-stage ttv-trivia-board-stage">
          ${this._renderTriviaScoreboard(teams, activeTurn, doubleArmed)}

          <section class="ttv-trivia-board-grid" style="grid-template-columns: repeat(${colsCount}, minmax(0, 1fr));">
            ${board
              .map((bc) => {
                const cat = bc.category || {};
                const rightCol = Array.isArray(bc.rightColumn) ? bc.rightColumn : [];
                const leftCol = Array.isArray(bc.leftColumn) ? bc.leftColumn : [];
                return `
                  <div class="ttv-cat-column" style="--ttv-cat-color:${escapeHtml(cat.color || "#38bdf8")}">
                    <div class="ttv-cat-header">
                      <span class="ttv-cat-ico">${tvResolveIcon(cat.icon, "target")}</span>
                      <strong class="ttv-cat-name">${escapeHtml(cat.name || "")}</strong>
                    </div>
                    <div class="ttv-cat-slots-pair">
                      <div class="ttv-cat-slots-col">
                        ${rightCol
                          .map(
                            (s) =>
                              `<div class="ttv-pt-tile${s.played ? " is-played" : ""}">${s.played ? tvIcon("check") : Number(s.points) || 200}</div>`
                          )
                          .join("")}
                      </div>
                      <div class="ttv-cat-slots-col">
                        ${leftCol
                          .map(
                            (s) =>
                              `<div class="ttv-pt-tile${s.played ? " is-played" : ""}">${s.played ? tvIcon("check") : Number(s.points) || 200}</div>`
                          )
                          .join("")}
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </section>
        </main>
      `;
    }

    /* =========================================================
       3) مسرح لعبة «المافيا» السينمائي للتلفزيون (Cinematic Mafia TV Stage)
       - جميع الأدوار السرية للأحياء وقرارات الليل محمية 100% ولا تظهر على التلفزيون
       ========================================================= */
    _computeMafiaRemainingSeconds(timerObj) {
      if (!timerObj || typeof timerObj !== "object") return { isUnlimited: false, remSec: 0, totalSec: 45, pct: 0 };
      if (timerObj.status === "unlimited") {
        return { isUnlimited: true, remSec: 0, totalSec: 0, pct: 100 };
      }
      const totalSec = Math.max(1, Number(timerObj.totalSeconds) || 45);
      if (timerObj.status === "running" && Number.isFinite(Number(timerObj.endAtMs))) {
        const offsetMs =
          window.TaaleelahTvSync && typeof window.TaaleelahTvSync.getServerTimeOffsetMs === "function"
            ? window.TaaleelahTvSync.getServerTimeOffsetMs()
            : 0;
        const remMs = Math.max(0, Number(timerObj.endAtMs) - (Date.now() + offsetMs));
        const remSec = Math.ceil(remMs / 1000);
        const pct = Math.max(0, Math.min(100, (remMs / (totalSec * 1000)) * 100));
        return { isUnlimited: false, remSec, totalSec, pct };
      }
      const remSec = Math.max(0, Number(timerObj.remainingSeconds) || 0);
      return {
        isUnlimited: false,
        remSec,
        totalSec,
        pct: Math.max(0, Math.min(100, Math.round((remSec / totalSec) * 100)))
      };
    }

    _renderMafiaStage(session) {
      const ds = session.displayState || {};
      const screen = ds.screen || "mafia-lobby";
      const p = ds.payload || {};
      const players = Array.isArray(p.players) ? p.players : Array.isArray(p.playersRoster) ? p.playersRoster : [];
      const roundNum = Number(p.roundNumber) || 1;
      const prog = p.progressCounts || {};

      /* ---------- 1) شاشة لوبي المافيا وتوزيع الأدوار (mafia-lobby) ---------- */
      if (screen === "mafia-lobby") {
        const isRoleReveal = p.subPhase === "role_reveal";
        const qrSvg = p.playerUrl && p.showQrOnTv !== false ? this._getQrSvg(p.playerUrl, 230) : "";
        const rolesBreakdown = Array.isArray(p.rolesBreakdown) ? p.rolesBreakdown : [];
        const rolesSummaryText = String(p.rolesSummaryText || "");
        const cols = players.length > 10 ? 4 : players.length > 6 ? 3 : 2;

        return `
          <main class="ttv-game-stage ttv-mafia-stage ttv-mafia-lobby-stage">
            <div class="ttv-mafia-lobby-top">
              <div class="ttv-mafia-title-block">
                <span class="ttv-mafia-badge">${isRoleReveal ? `${tvIcon("lock")}<span>توزيع الأدوار السرية</span>` : `${tvIcon("mask")}<span>لعبة المافيا — الراوي الآلي</span>`}</span>
                <h1 class="ttv-mafia-headline">
                  ${isRoleReveal ? "تفقدوا هواتفكم الآن لمعرفة أدواركم سراً!" : "انضمّوا الآن إلى غرفة المافيا"}
                </h1>
              </div>
              <div class="ttv-mafia-roles-ribbon" aria-label="ملخص الأدوار النشطة">
                ${
                  rolesBreakdown.length > 0
                    ? rolesBreakdown
                        .map(
                          (r) =>
                            `<span class="ttv-mafia-role-pill team-${escapeHtml(r.team || "citizens")}">${tvResolveIcon(r.icon, "mask")}<span>${escapeHtml(r.label || "")} ×${Number(r.count) || 1}</span></span>`
                        )
                        .join("")
                    : rolesSummaryText
                      ? `<span class="ttv-mafia-role-pill">${escapeHtml(rolesSummaryText)}</span>`
                      : `<span class="ttv-mafia-role-pill">${tvIcon("detective")}<span>مافيا</span> • ${tvIcon("stethoscope")}<span>طبيب</span> • ${tvIcon("search")}<span>محقق</span> • ${tvIcon("home")}<span>مواطنون</span></span>`
                }
              </div>
            </div>

            <div class="ttv-mafia-lobby-body${isRoleReveal ? " is-full-roster" : ""}">
              ${
                !isRoleReveal
                  ? `
                    <aside class="ttv-mafia-join-panel">
                      <div class="ttv-mafia-room-code-box">
                        <span>رمز غرفة المافيا</span>
                        <strong dir="ltr">${escapeHtml(p.roomCode || "----")}</strong>
                      </div>
                      ${
                        qrSvg
                          ? `<div class="ttv-mafia-qr-card">${qrSvg}<span>${tvIcon("smartphone")}<span>امسح الرمز للانضمام بهاتفك</span></span></div>`
                          : `<div class="ttv-mafia-qr-empty">
                              <span>${tvIcon("radio", "ttv-hero-svg-md")}</span>
                              <strong>${p.roomActive ? "رمز QR مخفي من المقدم" : "افتح غرفة المافيا من هاتف المقدم"}</strong>
                             </div>`
                      }
                    </aside>
                  `
                  : ""
              }

              <section class="ttv-mafia-players-panel">
                <div class="ttv-mafia-panel-head">
                  <strong>${isRoleReveal ? `${tvIcon("check-circle")}<span>جاهزية اللاعبين (${Number(prog.readyCount) || 0} / ${players.length})</span>` : `${tvIcon("users")}<span>اللاعبون المنضمّون (${players.length} / 16)</span>`}</strong>
                  <span>${isRoleReveal ? `${tvIcon("lock")}<span>اضغط مع الاستمرار على بطاقتك في هاتفك لكشف دورك سراً</span>` : players.length < 4 ? `بانتظار ${4 - players.length} لاعبين على الأقل للبدء...` : `${tvStatusDot("alive")}<span>الغرفة جاهزة للانطلاق!</span>`}</span>
                </div>
                ${
                  players.length === 0
                    ? `<div class="ttv-mafia-empty-wait">${tvIcon("mask", "ttv-hero-svg-lg")}<p>بانتظار انضمام اللاعبين عبر رمز QR أو كود الغرفة...</p></div>`
                    : `<div class="ttv-mafia-lobby-players-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
                        ${players
                          .map(
                            (pl) => `
                          <div class="ttv-mafia-lobby-card${pl.isReady ? " is-ready" : ""}" style="--pl-color:${escapeHtml(pl.color || "#38bdf8")}">
                            <div class="ttv-mafia-avatar-circle">${tvIcon("user")}</div>
                            <strong class="ttv-mafia-lobby-name">${escapeHtml(pl.name || "لاعب")}</strong>
                            ${
                              isRoleReveal
                                ? `<span class="ttv-mafia-ready-chip ${pl.isReady ? "is-done" : ""}">${pl.isReady ? `${tvIcon("check-circle")}<span>جاهز</span>` : `${tvIcon("clock")}<span>يتفقد دوره</span>`}</span>`
                                : ""
                            }
                          </div>
                        `
                          )
                          .join("")}
                      </div>`
                }
              </section>
            </div>
          </main>
        `;
      }

      /* ---------- 2) شاشة الليل السينمائية (mafia-night) ---------- */
      if (screen === "mafia-night") {
        const cues =
          Array.isArray(p.nightCues) && p.nightCues.length > 0
            ? p.nightCues
            : [
                { icon: "moon", title: "المدينة تنام... أغلقوا أعينكم", subtitle: "تبدأ التحركات السرية في الظلام" },
                { icon: "detective", title: "المافيا تستيقظ لاختيار الهدف", subtitle: "تختار المافيا هدفها سراً عبر الهواتف" },
                { icon: "stethoscope", title: "الطبيب يستيقظ", subtitle: "يختار الطبيب لاعباً لحمايته هذه الليلة" },
                { icon: "search", title: "المحقق يستيقظ", subtitle: "يفحص المحقق أحد المشتبه بهم سراً" }
              ];
        const activeIdx = this._mafiaNightCueIdx % cues.length;
        const activeCue = cues[activeIdx] || cues[0];
        const sc = p.currentScenario || null;
        const tInfo = this._computeMafiaRemainingSeconds(p.timer);
        const nightDone = Number(prog.nightDoneCount) || 0;
        const aliveTotal = Number(prog.alive) || players.filter((x) => x.alive !== false).length;

        return `
          <main class="ttv-game-stage ttv-mafia-stage ttv-mafia-night-stage">
            <div class="ttv-mafia-starfield" aria-hidden="true">
              <span class="ttv-star s1"></span><span class="ttv-star s2"></span><span class="ttv-star s3"></span>
              <span class="ttv-star s4"></span><span class="ttv-star s5"></span><span class="ttv-star s6"></span>
              <span class="ttv-star s7"></span><span class="ttv-star s8"></span><span class="ttv-star s9"></span>
              <span class="ttv-star s10"></span><span class="ttv-star s11"></span><span class="ttv-star s12"></span>
            </div>

            <div class="ttv-mafia-night-hero">
              <div class="ttv-mafia-moon-glow" aria-hidden="true">
                <div class="ttv-mafia-moon-orb">${tvIcon("moon", "ttv-hero-svg-lg")}</div>
              </div>

              <div class="ttv-mafia-night-pill">${tvIcon("moon")}<span>الليلة ${roundNum}</span></div>

              <div class="ttv-mafia-narrator-prompt-card">
                <span id="ttv-mafia-night-cue-icon" class="ttv-mafia-cue-icon">${tvResolveIcon(activeCue.icon, "moon", "ttv-hero-svg-md")}</span>
                <h1 id="ttv-mafia-night-cue-title" class="ttv-mafia-cue-title">${escapeHtml(activeCue.title || "المدينة تنام... أغلقوا أعينكم")}</h1>
                <p id="ttv-mafia-night-cue-sub" class="ttv-mafia-cue-sub">${escapeHtml(activeCue.subtitle || "")}</p>
              </div>

              ${
                sc && sc.text
                  ? `<div class="ttv-mafia-scenario-quote is-night">
                      <span>${tvIcon("mic")}<span>${escapeHtml(sc.title || "الراوي")}</span></span>
                      <p>${escapeHtml(sc.text)}</p>
                    </div>`
                  : ""
              }

              <div class="ttv-mafia-cue-steps">
                ${cues
                  .map(
                    (c, idx) =>
                      `<span class="ttv-mafia-cue-pill${idx === activeIdx ? " is-active" : ""}" data-mafia-cue-step="${idx}">${tvResolveIcon(c.icon, "moon")}<span>${escapeHtml(c.title || "")}</span></span>`
                  )
                  .join("")}
              </div>
            </div>

            <footer class="ttv-mafia-night-footer">
              <div class="ttv-mafia-waiting-pill">
                <span class="ttv-pulse-dot"></span>
                <span>${tvIcon("lock")}<span>${nightDone} / ${aliveTotal} أكملوا إجراء الليل على هواتفهم</span></span>
              </div>
              <div class="ttv-mafia-timer-wrap">
                <div class="ttv-mafia-timer-track">
                  <div id="ttv-mafia-timer-fill" class="ttv-mafia-timer-fill is-night${tInfo.remSec <= 10 && tInfo.remSec > 0 ? " is-urgent" : ""}" style="width:${tInfo.pct}%"></div>
                </div>
                <strong id="ttv-mafia-timer-val" class="ttv-mafia-timer-val${tInfo.remSec <= 10 && tInfo.remSec > 0 ? " is-urgent" : ""}">${formatTimerClock(tInfo.remSec)}</strong>
              </div>
            </footer>
          </main>
        `;
      }

      /* ---------- 3) شاشة الصباح وقصة الراوي (mafia-morning) ---------- */
      if (screen === "mafia-morning") {
        if (p.subPhase === "hunter_revenge" && p.hunterRevenge) {
          const hr = p.hunterRevenge;
          const tInfo = this._computeMafiaRemainingSeconds(p.timer);
          return `
            <main class="ttv-game-stage ttv-mafia-stage ttv-mafia-morning-stage is-hunter-alert">
              <div class="ttv-mafia-morning-pill is-danger">${tvIcon("crosshair")}<span>رصاصة الصياد الأخيرة!</span></div>
              <div class="ttv-mafia-hunter-card">
                <div class="ttv-mafia-hunter-ico">${tvIcon("crosshair", "ttv-hero-svg-lg")}</div>
                <h1>تم إقصاء الصياد «${escapeHtml(hr.hunterName || "الصياد")}»!</h1>
                <p>أمامه الآن 15 ثانية على هاتفه لاختيار لاعب واحد يأخذه معه خارج اللعبة فوراً!</p>
                <div class="ttv-mafia-timer-huge">
                  <strong id="ttv-mafia-timer-val" class="is-urgent">${formatTimerClock(tInfo.remSec)}</strong>
                </div>
              </div>
            </main>
          `;
        }

        const dawn = p.dawnSummary || {};
        const sc = dawn.scenario || p.currentScenario || {};
        const elimList =
          Array.isArray(dawn.eliminatedList) && dawn.eliminatedList.length > 0
            ? dawn.eliminatedList
            : dawn.eliminated
              ? [dawn.eliminated]
              : [];
        const nobodyDied = elimList.length === 0;
        const playerByUid = new Map(players.map((pl) => [pl.uid, pl]));

        return `
          <main class="ttv-game-stage ttv-mafia-stage ttv-mafia-morning-stage${nobodyDied ? " is-peaceful" : " is-dramatic-elim"}">
            <div class="ttv-mafia-sun-horizon" aria-hidden="true"></div>

            <div class="ttv-mafia-morning-top">
              <span class="ttv-mafia-morning-pill">${tvIcon("sun")}<span>صباح اليوم ${roundNum} — تقرير الفجر</span></span>
            </div>

            ${
              sc && (sc.title || sc.text)
                ? `
                  <section class="ttv-mafia-morning-story">
                    <div class="ttv-mafia-story-eyebrow">${tvIcon("mic")}<span>${escapeHtml(sc.title || "حكاية الفجر")}</span></div>
                    <p class="ttv-mafia-story-text">${escapeHtml(sc.text || "")}</p>
                  </section>
                `
                : ""
            }

            <section class="ttv-mafia-morning-outcome${nobodyDied ? " is-saved" : " is-elim"}">
              ${
                nobodyDied
                  ? `
                    <div class="ttv-mafia-outcome-icon">${tvIcon(dawn.saved ? "stethoscope" : "shield-check", "ttv-hero-svg-lg")}</div>
                    <h1 class="ttv-mafia-outcome-title">لم يُقتل أحد الليلة — نجا الجميع!</h1>
                    <p class="ttv-mafia-outcome-sub">${escapeHtml(dawn.subtitle || "أشرقت الشمس بسلام على جميع سكان المدينة.")}</p>
                  `
                  : `
                    <div class="ttv-mafia-outcome-icon">${tvIcon(dawn.bodyguardSacrificed ? "shield" : "skull", "ttv-hero-svg-lg")}</div>
                    <h1 class="ttv-mafia-outcome-title">${escapeHtml(dawn.headline || "فقدت المدينة أحد سكانها هذه الليلة!")}</h1>
                    <div class="ttv-mafia-victims-row">
                      ${elimList
                        .map((ev) => {
                          const pInfo = playerByUid.get(ev.uid) || {};
                          const rr = ev.revealedRole || pInfo.revealedRole || null;
                          return `
                            <div class="ttv-mafia-victim-card" style="--pl-color:${escapeHtml(pInfo.color || "#f43f5e")}">
                              <div class="ttv-mafia-avatar-circle is-victim">${tvIcon("skull")}<span class="ttv-mafia-dead-x">✕</span></div>
                              <div class="ttv-mafia-victim-meta">
                                <strong>${escapeHtml(ev.name || pInfo.name || "لاعب")}</strong>
                                ${
                                  rr
                                    ? `<span class="ttv-mafia-revealed-tag">${tvResolveIcon(rr.icon, "mask")}<span>كان دوره: ${escapeHtml(rr.label || "")}</span></span>`
                                    : `<span class="ttv-mafia-hidden-tag">${tvIcon("lock")}<span>دوره مخفي حسب قواعد الجلسة</span></span>`
                                }
                              </div>
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  `
              }
            </section>

            <div class="ttv-mafia-morning-alerts">
              ${
                dawn.hunterShot && dawn.hunterShot.message
                  ? `<div class="ttv-mafia-alert-pill is-hunter">${escapeHtml(dawn.hunterShot.message)}</div>`
                  : ""
              }
              ${
                p.silencedPlayer && p.silencedPlayer.name
                  ? `<div class="ttv-mafia-alert-pill is-silenced">${tvIcon("mic-off")}<span>اللاعب <strong>${escapeHtml(p.silencedPlayer.name)}</strong> مكمّم اليوم — ممنوع من الكلام ومسموح له بالتصويت فقط!</span></div>`
                  : ""
              }
            </div>
          </main>
        `;
      }

      /* ---------- 4) شاشة نقاش النهار والتصويت المباشر (mafia-day / mafia-voting) ---------- */
      if (screen === "mafia-day" || screen === "mafia-voting") {
        const isVoting = screen === "mafia-voting";
        const vs = p.votingState || {};
        const isResult = Boolean(isVoting && vs.isResult && vs.result);
        const res = isResult ? vs.result : null;
        const tInfo = this._computeMafiaRemainingSeconds(p.timer);
        const aliveCount = players.filter((pl) => pl.alive !== false).length;
        const deadCount = Math.max(0, players.length - aliveCount);
        const skipVotes = Number(vs.skipVotes) || 0;
        const maxVoteBase = Math.max(
          1,
          aliveCount,
          skipVotes,
          ...players.map((pl) => Number(pl.votes) || 0)
        );
        const gridCols = players.length > 12 ? 4 : players.length > 6 ? 4 : players.length > 4 ? 3 : 2;
        const sc = !isVoting && p.currentScenario ? p.currentScenario : null;

        return `
          <main class="ttv-game-stage ttv-mafia-stage ttv-mafia-day-stage${isVoting ? " is-voting-mode" : ""}">
            <header class="ttv-mafia-day-header">
              <div class="ttv-mafia-day-title-wrap">
                <span class="ttv-mafia-badge${isVoting ? " is-vote" : " is-day"}">
                  ${isResult ? `${tvIcon("scale")}<span>نتيجة تصويت اليوم ${roundNum}</span>` : isVoting ? `${tvIcon("vote")}<span>التصويت المباشر — اليوم ${roundNum}</span>` : `${tvIcon("message-square")}<span>نقاش النهار — اليوم ${roundNum}</span>`}
                </span>
                <div class="ttv-mafia-life-stats">
                  <span class="is-alive">${tvStatusDot("alive")}<span>الأحياء: ${aliveCount}</span></span>
                  <span class="is-dead">${tvIcon("skull")}<span>المُقصَون: ${deadCount}</span></span>
                  ${isVoting ? `<span class="is-voted">${tvIcon("vote")}<span>صوّتوا: ${Number(vs.votedCount) || 0} / ${aliveCount}</span></span>` : ""}
                </div>
              </div>

              ${
                !isResult
                  ? `
                    <div class="ttv-mafia-day-timer-card">
                      <span class="ttv-mafia-timer-lbl">${tvIcon("timer")}<span>${isVoting ? "وقت التصويت" : "وقت النقاش"}</span></span>
                      <strong id="ttv-mafia-timer-val" class="ttv-mafia-day-timer-num${!tInfo.isUnlimited && tInfo.remSec <= 10 && tInfo.remSec > 0 ? " is-urgent" : ""}">
                        ${tInfo.isUnlimited ? "∞" : formatTimerClock(tInfo.remSec)}
                      </strong>
                      ${
                        !tInfo.isUnlimited
                          ? `<div class="ttv-mafia-timer-track is-compact"><div id="ttv-mafia-timer-fill" class="ttv-mafia-timer-fill${tInfo.remSec <= 10 && tInfo.remSec > 0 ? " is-urgent" : ""}" style="width:${tInfo.pct}%"></div></div>`
                          : ""
                      }
                    </div>
                  `
                  : ""
              }
            </header>

            ${
              p.mayorAnnouncement && p.mayorAnnouncement.message
                ? `<div class="ttv-mafia-alert-pill is-mayor">${escapeHtml(p.mayorAnnouncement.message)}</div>`
                : ""
            }
            ${
              p.silencedPlayer && p.silencedPlayer.name && !isResult
                ? `<div class="ttv-mafia-alert-pill is-silenced">${tvIcon("mic-off")}<span>اللاعب <strong>${escapeHtml(p.silencedPlayer.name)}</strong> مكمّم اليوم — ممنوع من الكلام!</span></div>`
                : ""
            }
            ${
              sc && sc.text
                ? `<div class="ttv-mafia-day-prompt-strip">${tvIcon("mic")}<span>${escapeHtml(sc.text)}</span></div>`
                : ""
            }

            ${
              isResult && res
                ? `
                  <section class="ttv-mafia-vote-result-banner${res.eliminated ? " is-elim" : " is-safe"}">
                    <div class="ttv-mafia-vr-icon">${tvIcon(res.eliminated ? "gavel" : "shield-check", "ttv-hero-svg-md")}</div>
                    <div class="ttv-mafia-vr-copy">
                      <h2>${escapeHtml(res.headline || "انتهى التصويت!")}</h2>
                      <p>${escapeHtml(res.subtitle || "")}</p>
                      ${res.hunterShot && res.hunterShot.message ? `<span class="ttv-mafia-vr-hunter">${escapeHtml(res.hunterShot.message)}</span>` : ""}
                    </div>
                  </section>
                `
                : ""
            }

            <section class="ttv-mafia-roster-grid" style="grid-template-columns: repeat(${gridCols}, minmax(0, 1fr));">
              ${players
                .map((pl) => {
                  const isAlive = pl.alive !== false;
                  const votes = Number(pl.votes) || 0;
                  const votePct = isVoting ? Math.min(100, Math.round((votes / maxVoteBase) * 100)) : 0;
                  const isElimHighlight = Boolean(isResult && res && res.eliminated && res.eliminated.uid === pl.uid);
                  const rr = pl.revealedRole || null;
                  return `
                    <div class="ttv-mafia-player-card ${isAlive ? "is-alive" : "is-eliminated"}${votes > 0 && isVoting ? " has-votes" : ""}${isElimHighlight ? " is-elim-target" : ""}" style="--pl-color:${escapeHtml(pl.color || "#38bdf8")}">
                      <div class="ttv-mafia-player-top">
                        <div class="ttv-mafia-avatar-circle">
                          ${tvIcon(isAlive ? "user" : "skull")}
                          ${!isAlive ? `<span class="ttv-mafia-dead-x" aria-label="مُقصى">✕</span>` : ""}
                        </div>
                        <div class="ttv-mafia-player-info">
                          <strong class="ttv-mafia-player-name">${escapeHtml(pl.name || "لاعب")}</strong>
                          <div class="ttv-mafia-player-tags">
                            ${
                              !isAlive
                                ? `<span class="ttv-mafia-tag is-dead-tag">✕ مُقصى${rr ? ` • ${tvResolveIcon(rr.icon, "mask")} ${escapeHtml(rr.label || "")}` : ""}</span>`
                                : pl.isRevealedMayor
                                  ? `<span class="ttv-mafia-tag is-mayor-tag">${tvIcon("award")}<span>العمدة ×2</span></span>`
                                  : `<span class="ttv-mafia-tag is-alive-tag">${tvStatusDot("alive")}<span>على قيد الحياة</span></span>`
                            }
                            ${isAlive && pl.isSilenced ? `<span class="ttv-mafia-tag is-silenced-tag">${tvIcon("mic-off")}<span>مكمّم</span></span>` : ""}
                            ${isAlive && isVoting && !isResult && pl.hasVoted ? `<span class="ttv-mafia-tag is-voted-tag">${tvIcon("check")}<span>صوّت</span></span>` : ""}
                          </div>
                        </div>
                        ${
                          isVoting && (isAlive || isElimHighlight)
                            ? `<div class="ttv-mafia-vote-count-pill${votes > 0 ? " is-hot" : ""}"><strong>${votes}</strong><span>صوت</span></div>`
                            : ""
                        }
                      </div>

                      ${
                        isVoting && (isAlive || isElimHighlight)
                          ? `
                            <div class="ttv-mafia-vote-bar-track">
                              <div class="ttv-mafia-vote-bar-fill${votes > 0 ? " is-hot" : ""}" style="width:${votePct}%"></div>
                            </div>
                          `
                          : ""
                      }
                    </div>
                  `;
                })
                .join("")}
            </section>

            ${
              isVoting
                ? `
                  <footer class="ttv-mafia-skip-bar-wrap">
                    <span class="ttv-mafia-skip-label">${tvIcon("skip-forward")}<span>تخطي التصويت</span></span>
                    <div class="ttv-mafia-vote-bar-track is-skip">
                      <div class="ttv-mafia-vote-bar-fill is-skip" style="width:${Math.min(100, Math.round((skipVotes / maxVoteBase) * 100))}%"></div>
                    </div>
                    <strong class="ttv-mafia-skip-count">${skipVotes} صوت</strong>
                  </footer>
                `
                : ""
            }
          </main>
        `;
      }

      /* ---------- 5) شاشة الفوز والكشف الكامل للأدوار (mafia-winner) ---------- */
      const wd = p.winnerData || {};
      const faction = wd.winnerFaction || "citizens";
      const isMafiaWin = faction === "mafia";
      const isNeutralWin = faction === "jester" || faction === "serial_killer";
      const bannerTitle = isMafiaWin
        ? "فازت المافيا!"
        : faction === "jester"
          ? "فاز المهرج!"
          : faction === "serial_killer"
            ? "فاز القاتل المتسلسل!"
            : "فاز المواطنون!";
      const bannerIconName = isMafiaWin ? "mask" : faction === "jester" ? "drama" : faction === "serial_killer" ? "swords" : "trophy";
      const winnerThemeClass = isMafiaWin ? "is-win-mafia" : isNeutralWin ? "is-win-neutral" : "is-win-citizens";
      const finalCols = players.length > 10 ? 4 : players.length > 6 ? 4 : players.length > 4 ? 3 : 2;

      return `
        <main class="ttv-game-stage ttv-mafia-stage ttv-mafia-winner-stage ${winnerThemeClass}">
          <section class="ttv-mafia-winner-banner">
            <div class="ttv-mafia-winner-ico">${tvIcon(bannerIconName, "ttv-trophy-svg")}</div>
            <div class="ttv-mafia-winner-copy">
              <span class="ttv-mafia-winner-eyebrow">${tvIcon("drama")}<span>نهاية لعبة المافيا — الكشف الكامل للأدوار</span></span>
              <h1 class="ttv-mafia-winner-title">${escapeHtml(bannerTitle)}</h1>
              <p class="ttv-mafia-winner-sub">${escapeHtml(wd.subtitle || "")}</p>
            </div>
          </section>

          <section class="ttv-mafia-final-roster" style="grid-template-columns: repeat(${finalCols}, minmax(0, 1fr));">
            ${players
              .map(
                (pl) => `
              <div class="ttv-mafia-final-card team-${escapeHtml(pl.team || "citizens")}${pl.won ? " is-winner-card" : ""}" style="--pl-color:${escapeHtml(pl.color || "#38bdf8")}">
                <div class="ttv-mafia-final-head">
                  <div class="ttv-mafia-avatar-circle is-sm">${tvIcon(pl.alive ? "user" : "skull")}</div>
                  <strong class="ttv-mafia-final-name">${pl.won ? tvIcon("crown", "ttv-crown-ico") : ""}${escapeHtml(pl.name || "لاعب")}</strong>
                  <span class="ttv-mafia-final-life ${pl.alive ? "is-alive" : "is-dead"}">${pl.alive ? `${tvStatusDot("alive")}<span>نجا</span>` : `${tvIcon("skull")}<span>أُقصي</span>`}</span>
                </div>
                <div class="ttv-mafia-final-role">
                  <span class="ttv-mafia-final-role-ico">${tvResolveIcon(pl.roleIcon, "mask")}</span>
                  <strong>${escapeHtml(pl.roleLabel || "مواطن")}</strong>
                </div>
              </div>
            `
              )
              .join("")}
          </section>
        </main>
      `;
    }

    _getViewportThemeClass(session) {
      if (this.tvMode === "tvRoom" && this.tvRoom && this.tvRoom.meta && this.tvRoom.meta.status === "playing") {
        const pgPub = this.tvRoom.partyGame && this.tvRoom.partyGame.public;
        if (pgPub && pgPub.gameType === "mafia") {
          if (pgPub.phase === "night") return "is-tv-party-night";
          if (pgPub.phase === "day_defense") return "is-tv-party-defense";
          if (
            pgPub.phase === "day_reveal" ||
            pgPub.phase === "day_discussion" ||
            pgPub.phase === "day_voting" ||
            pgPub.phase === "day_result"
          ) {
            return "is-tv-party-morning";
          }
          return "is-tv-party-mafia";
        }
        if (pgPub && pgPub.gameType === "out_of_loop") {
          return "is-tv-party-ool";
        }
        if (pgPub && pgPub.gameType === "charades") {
          return "is-tv-party-charades";
        }
        if (pgPub && pgPub.gameType === "audience_challenge") {
          return "is-tv-party-feud";
        }
        if (pgPub && pgPub.gameType === "final_wager") {
          return "is-tv-party-final-wager";
        }
      }
      if (!session || !session.displayState) return "";
      const sc = session.displayState.screen || "";
      const p = session.displayState.payload || {};
      if (session.gameId === "trivia" && (sc === "question" || sc === "reveal")) {
        const qv = p.questionView || p.currentQuestion || p;
        const vt = String((qv && (qv.visualType || qv.type)) || "").trim().toLowerCase();
        const vs = qv && (qv.videoScene || (vt === "video" ? qv : null));
        if (vt === "video" && vs && (vs.videoId || vs.videoUrl)) {
          return "is-tv-compact-video";
        }
        return "";
      }
      if (session.gameId !== "mafia") return "";
      if (sc === "mafia-lobby") return "is-mafia-theme-lobby";
      if (sc === "mafia-night") return "is-mafia-theme-night";
      if (sc === "mafia-morning") return "is-mafia-theme-morning";
      if (sc === "mafia-day") return "is-mafia-theme-day";
      if (sc === "mafia-voting") return "is-mafia-theme-voting";
      if (sc === "mafia-winner") {
        const f = p.winnerData && p.winnerData.winnerFaction;
        if (f === "mafia") return "is-mafia-theme-winner-mafia";
        if (f === "jester" || f === "serial_killer") return "is-mafia-theme-winner-neutral";
        return "is-mafia-theme-winner-citizens";
      }
      return "";
    }

    /* =========================================================
       4) مسرح غرف «تعليلة TV» المباشرة (tvRooms/{roomCode} — 10-Foot UI)
       ========================================================= */
    _getTvRoomPlayersList(room) {
      const map = (room && room.players) || {};
      const hostId = (room && room.meta && room.meta.hostId) || "";
      return Object.keys(map)
        .map((id) => ({
          id,
          ...map[id],
          isHost: id === hostId || Boolean(map[id] && map[id].isHost)
        }))
        .filter((p) => p && p.name)
        .sort((a, b) => {
          if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
          if ((a.online !== false) !== (b.online !== false)) return a.online !== false ? -1 : 1;
          return (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0);
        });
    }

    _renderTvRoomLobbyHtml(room) {
      const players = this._getTvRoomPlayersList(room);
      const onlineCount = players.filter((p) => p.online !== false).length;
      const teamNames = (room && room.state && room.state.teamNames) || {
        A: "الفريق الأول",
        B: "الفريق الثاني"
      };
      const joinUrl = this.joinUrl || (this.code ? `https://meedanplay.app/?join=${this.code}` : "");
      const qrSvg = joinUrl ? this._getQrSvg(joinUrl, 240) : "";

      return `
        <main class="ttv-landing-stage">
          <div class="ttv-room-lobby-grid">
            <section class="ttv-room-code-panel">
              <div class="ttv-step-pill">${tvIcon("tv")}<span>انضم من جوالك بالـ QR أو الكود القصير</span></div>
              <h1 class="ttv-hero-heading">امسح الرمز للانضمام والتحكم فوراً!</h1>

              <div class="ttv-room-join-top">
                <div class="ttv-room-qr-wrap">
                  ${qrSvg || `<div class="ttv-qr-placeholder">${tvIcon("clock", "ttv-hero-svg-md")}</div>`}
                </div>
                <div class="ttv-room-code-meta">
                  <div class="ttv-big-code-box" dir="ltr" aria-label="كود الغرفة ${escapeHtml(this.code)}">
                    ${this.loading ? `<span class="ttv-code-loading">${tvIcon("clock")}<span>جاري توليد الكود...</span></span>` : formatSpacedCode(this.code)}
                  </div>
                  <div class="ttv-room-url-chip" title="${escapeHtml(joinUrl)}">
                    ${tvIcon("link")}<span dir="ltr">${escapeHtml(joinUrl || "meedanplay.app/?join=...")}</span>
                  </div>
                </div>
              </div>

              ${this.errorMessage ? `<div class="ttv-error-banner">${tvIcon("alert-triangle")}<span>${escapeHtml(this.errorMessage)}</span></div>` : ""}

              <div class="ttv-landing-actions">
                <button
                  type="button"
                  id="ttv-btn-open-keypad"
                  class="ttv-dpad-btn ttv-primary-action-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="open-keypad"
                >
                  ${tvIcon("keyboard")}<span>أدخل كود غرفة جاهزة</span>
                </button>
                <button
                  type="button"
                  id="ttv-btn-refresh-code"
                  class="ttv-dpad-btn ttv-secondary-action-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="refresh-code"
                >
                  ${tvIcon("refresh-cw")}<span>توليد كود جديد</span>
                </button>
                <button
                  type="button"
                  id="ttv-btn-refresh-bank"
                  class="ttv-dpad-btn ttv-secondary-action-btn ttv-refresh-bank-btn"
                  data-tv-focusable="true"
                  data-tv-focus-id="refresh-bank"
                  ${this._bankSyncBusy ? "disabled" : ""}
                >
                  ${this._bankSyncBusy ? `${tvIcon("clock")}<span>جاري التحديث...</span>` : `${tvIcon("refresh-cw")}<span>تحديث الأسئلة</span>`}
                </button>
              </div>
            </section>

            <section class="ttv-room-side-panel">
              <div class="ttv-room-players-header">
                <h2>${tvIcon("users")}<span>اللاعبون المنضمّون</span></h2>
                <span class="ttv-room-players-count">${onlineCount} متصل</span>
              </div>

              ${
                players.length === 0
                  ? `
                    <div class="ttv-room-empty-players">
                      <span class="ttv-room-empty-ico">${tvIcon("smartphone", "ttv-hero-svg-lg")}</span>
                      <div>بانتظار انضمام اللاعبين من هواتفهم...</div>
                      <small class="ttv-room-host-hint">${tvIcon("crown")}<span>أول لاعب ينضم يحصل تلقائياً على ريموت المُقدّم الذكي</span></small>
                    </div>
                  `
                  : `
                    <div class="ttv-room-players-grid">
                      ${players
                        .map((pl) => {
                          const isOnline = pl.online !== false;
                          const isAud = pl.role === "audience";
                          const tClass = isAud ? "is-audience" : pl.team === "B" ? "is-team-b" : "is-team-a";
                          const tName = isAud
                            ? "جمهور"
                            : pl.team === "B"
                              ? teamNames.B
                              : teamNames.A;
                          const leadIcon = isAud
                            ? tvIcon("eye", "ttv-chip-ico")
                            : pl.isHost
                              ? tvIcon("crown", "ttv-chip-ico is-gold")
                              : tvTeamDot(pl.team);
                          const plTitle = tvSanitizePlayerTitle(pl.title || "");
                          const plTitleMeta = tvGetPlayerTitleMeta(plTitle);
                          return `
                            <div class="ttv-room-player-chip ${tClass}${pl.isHost ? " is-host" : ""}${!isOnline ? " is-offline" : ""}">
                              <span class="ttv-room-player-lead">${leadIcon}</span>
                              <div class="ttv-room-player-body">
                                <div class="ttv-room-player-name">${escapeHtml(pl.name)}</div>
                                ${
                                  plTitle
                                    ? `<div class="ttv-room-player-title-badge${plTitleMeta.isEarned ? " is-earned" : ""}">${tvIcon(plTitleMeta.icon || "award", "ttv-title-badge-ico")}<span>${escapeHtml(plTitle)}</span></div>`
                                    : ""
                                }
                                <div class="ttv-room-player-sub">
                                  ${!isAud ? tvTeamDot(pl.team) : ""}${escapeHtml(tName)}${pl.isHost ? " • المُقدّم" : ""}${!isOnline ? " • غير متصل" : ""}
                                </div>
                              </div>
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  `
              }

              <div class="ttv-games-badges">
                <span>${tvIcon("mic")}<span>تحدي الجمهور</span></span>
                <span>${tvIcon("gamepad-2")}<span>ريموت المُقدّم الذكي</span></span>
                <span>${tvIcon("bell")}<span>جرس السرعة المتزامن</span></span>
                <span>${tvIcon("refresh-cw")}<span>إعادة اتصال تلقائي</span></span>
              </div>
            </section>
          </div>
        </main>
      `;
    }

    /**
     * بطاقة الكشف الدرامي ثلاثية الأبعاد (3D Flip Reveal) عند إقصاء لاعب في المافيا على التلفزيون
     */
    _renderTvEliminatedRoleFlipCardHtml(elimPlayer) {
      if (!elimPlayer) return "";
      const roleKey = resolveTvPartyRoleKey(elimPlayer.role, elimPlayer.roleLabel);
      const cardMeta = TV_PARTY_CARDS_MANIFEST[roleKey] || TV_PARTY_CARDS_MANIFEST.citizen;
      const fallbackArt =
        roleKey === "citizen"
          ? `<span class="ttv-elim-fallback-ico">${tvResolveIcon(elimPlayer.roleIcon, "home", "ttv-hero-svg-lg")}</span>`
          : getMafiaCharacterPortraitSvg(roleKey);
      return `
        <div id="ttv-mafia-elim-flip-card" class="ttv-elim-3d-stage" style="--card-accent:${cardMeta.accentColor};--card-glow:${cardMeta.glowColor};" data-revealed-role="${escapeHtml(roleKey)}">
          <div class="ttv-party-card-aura is-elim-aura" aria-hidden="true"></div>
          <div class="ttv-elim-3d-inner">
            <div class="ttv-elim-3d-face ttv-elim-3d-back" aria-hidden="true">
              <div class="ttv-elim-back-frame">
                ${getGoldenCrescentLogoSvg()}
                <span>كشف الهوية</span>
              </div>
            </div>
            <div class="ttv-elim-3d-face ttv-elim-3d-front">
              <div class="ttv-party-art-card is-elim-role-card is-char-${escapeHtml(roleKey)}">
                <img
                  class="ttv-party-art-img is-ken-burns"
                  src="${cardMeta.file}"
                  width="${cardMeta.width}"
                  height="${cardMeta.height}"
                  loading="eager"
                  decoding="async"
                  alt="${escapeHtml(elimPlayer.roleLabel || cardMeta.titleAr)}"
                />
                <div class="ttv-party-art-fallback" aria-hidden="true">
                  ${fallbackArt}
                </div>
                <div class="ttv-card-foil-shimmer" aria-hidden="true"></div>
                <div class="ttv-party-art-card-caption is-elim-caption">
                  <span class="ttv-reveal-card-kicker">${tvIcon("skull")}<span>تم كشف الدور</span></span>
                  <strong class="ttv-reveal-card-name">${escapeHtml(elimPlayer.name || "لاعب")}</strong>
                  <span class="ttv-reveal-card-role">${tvResolveIcon(elimPlayer.roleIcon, "mask")}<span>${escapeHtml(elimPlayer.roleLabel || cardMeta.titleAr)}</span></span>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    _renderTvRoomFeudStageHtml(room, pub) {
      const teamNames = Array.isArray(pub.teamNames) && pub.teamNames.length >= 2 ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(pub.scores) && pub.scores.length >= 2 ? pub.scores : [0, 0];
      const phase = pub.phase || "faceoff";
      const mult = Number(pub.multiplier) || 1;
      const roundPot = Number(pub.roundPot) || 0;
      const strikes = Number(pub.strikes) || 0;
      const answers = Array.isArray(pub.answers) ? pub.answers : [];
      const fo = pub.faceOff || {};
      const bw = pub.buzzWinner || null;
      const spotTeam = phase === "steal" ? pub.stealTeamIdx : pub.activeTeamIdx;

      const strikeOverlay =
        this._feudStrikeOverlayCount > 0
          ? `<div id="ttv-feud-strike-overlay" class="ttv-feud-strike-overlay" aria-live="assertive">
               <div class="ttv-feud-strike-x-box">${"✕".repeat(this._feudStrikeOverlayCount)}</div>
             </div>`
          : "";

      const introOverlay = this._feudIntroActive
        ? `<div id="ttv-feud-intro-overlay" class="ttv-feud-intro-overlay" role="dialog" aria-label="افتتاحية تحدي الجمهور">
             <div class="ttv-feud-intro-bg" aria-hidden="true"></div>
             <div class="ttv-feud-intro-vignette" aria-hidden="true"></div>
             <div class="ttv-feud-intro-content">
               <div class="ttv-feud-intro-eyebrow">${tvIcon("sparkles")}<span>استوديو تعليلة TV المباشر</span>${tvIcon("sparkles")}</div>
               <h1 class="ttv-feud-intro-logo"><span class="ttv-feud-foil-text">تحدي الجمهور</span></h1>
               <p class="ttv-feud-intro-sub">سألنا 100 شخص... استعدوا لأقوى مواجهة عائلية!</p>
               <div class="ttv-feud-intro-progress" aria-hidden="true"><div class="ttv-feud-intro-progress-fill"></div></div>
               <button type="button" id="ttv-btn-skip-feud-intro" class="ttv-dpad-btn ttv-secondary-action-btn ttv-feud-intro-skip"><span>تخطي</span>${tvIcon("skip-forward")}</button>
             </div>
           </div>`
        : "";

      const multOverlay = this._feudMultBanner
        ? `<div id="ttv-feud-mult-overlay" class="ttv-feud-mult-overlay${this._feudMultBanner.isComeback ? " is-comeback" : ""}" aria-live="assertive">
             <div class="ttv-feud-mult-card">
               <div class="ttv-feud-mult-title">${tvIcon(this._feudMultBanner.icon || "zap")}<span>${escapeHtml(this._feudMultBanner.title)}</span></div>
               <div class="ttv-feud-mult-sub">${escapeHtml(this._feudMultBanner.subtitle)}</div>
             </div>
           </div>`
        : "";

      // 1) شاشة نهاية المباراة (Game Over)
      if (phase === "game_over") {
        const s0 = Number(scores[0]) || 0;
        const s1 = Number(scores[1]) || 0;
        const isDraw = s0 === s1;
        const winIdx = s0 >= s1 ? 0 : 1;
        const fmPub = pub.fastMoneyPublic;
        return `
          <main id="ttv-feud-stage" class="ttv-party-stage ttv-feud-stage is-gameover">
            <div class="ttv-feud-gameover-card">
              <div class="ttv-feud-trophy">${tvIcon("trophy", "ttv-trophy-svg")}</div>
              <div class="ttv-feud-mult-pill">${tvIcon("mic")}<span>نهاية تحدي الجمهور</span></div>
              <h1 class="ttv-feud-winner-heading">${isDraw ? `${tvIcon("handshake")}<span>تعادل مثير بين الفريقين!</span>` : `مبروك الفوز لـ «${escapeHtml(teamNames[winIdx])}»!`}</h1>
              <div class="ttv-feud-final-scores">
                <div class="ttv-feud-final-box is-team-0${!isDraw && winIdx === 0 ? " is-winner" : ""}">
                  <span>${tvTeamDot("A")}${escapeHtml(teamNames[0])}</span>
                  <strong>${s0}</strong>
                </div>
                <div class="ttv-feud-final-box is-team-1${!isDraw && winIdx === 1 ? " is-winner" : ""}">
                  <span>${tvTeamDot("B")}${escapeHtml(teamNames[1])}</span>
                  <strong>${s1}</strong>
                </div>
              </div>
              ${
                fmPub
                  ? `<div class="ttv-feud-banner is-win">${tvIcon("zap")}<span>نتيجة الجولة السريعة: <strong>${Number(fmPub.visibleTotal) || 0} / ${Number(fmPub.target) || 200}</strong>${fmPub.wonGrandPrize ? ` — ${tvIcon("trophy")} أبطال الجائزة الكبرى!` : ""}</span></div>`
                  : ""
              }
            </div>
          </main>
        `;
      }

      // 2) شاشة الجولة السريعة (Fast Money) — 10-Foot UI بدون Scroll
      if (phase === "fast_money" && pub.fastMoneyPublic) {
        const fm = pub.fastMoneyPublic;
        const isReveal = fm.subPhase === "reveal";
        const target = Number(fm.target) || 200;
        const visTotal = isReveal ? Number(fm.visibleTotal) || 0 : 0;
        const pct = isReveal ? Math.min(100, Math.round((visTotal / target) * 100)) : 0;
        const durSec = Number(fm.durationSeconds) || (fm.subPhase === "p2" ? 25 : 20);
        const phaseLabel =
          fm.subPhase === "p1"
            ? `${tvIcon("zap")}<span>الجولة السريعة — اللاعب الأول (${durSec}ث)</span>`
            : fm.subPhase === "p2"
              ? `${tvIcon("eye-off")}<span>الجولة السريعة — اللاعب الثاني (${durSec}ث • إجابات الأول مخفية!)</span>`
              : `${tvIcon("party-popper")}<span>الكشف الحماسي لنقاط الجولة السريعة!</span>`;

        const dupOverlay = fm.duplicateFlash
          ? `<div class="ttv-feud-strike-overlay is-dup" aria-live="assertive">
               <div class="ttv-feud-dup-box">${tvIcon("repeat")}<span>إجابة مكررة! غيّر الإجابة فوراً!</span></div>
             </div>`
          : "";

        const rowsHtml = (Array.isArray(fm.questions) ? fm.questions : [])
          .map((_q, idx) => {
            const a1 = (fm.p1Answers && fm.p1Answers[idx]) || {};
            const a2 = (fm.p2Answers && fm.p2Answers[idx]) || {};
            const isActive = !isReveal && Number(fm.activeQIdx) === idx;
            const p1Txt = isReveal
              ? a1.revealed
                ? escapeHtml(a1.text || "—")
                : "••••••"
              : fm.subPhase === "p2"
                ? `${tvIcon("eye-off")}<span>مخفية</span>`
                : a1.filled
                  ? escapeHtml(a1.text || "مسجّلة")
                  : "••••••";
            const p2Txt = isReveal
              ? a2.revealed
                ? escapeHtml(a2.text || "—")
                : "••••••"
              : fm.subPhase === "p2" && a2.filled
                ? escapeHtml(a2.text || "مسجّلة")
                : "••••••";
            return `
              <div class="ttv-feud-fm-row${isActive ? " is-active" : ""}">
                <div class="ttv-feud-fm-cell${a1.revealed ? " is-revealed" : a1.filled && fm.subPhase === "p1" ? " is-filled" : ""}">
                  <span class="ttv-feud-fm-txt">${p1Txt}</span>
                  <strong class="ttv-feud-fm-pts">${a1.revealed ? a1.points : "—"}</strong>
                </div>
                <div class="ttv-feud-fm-qnum">#${idx + 1}</div>
                <div class="ttv-feud-fm-cell${a2.revealed ? " is-revealed" : a2.filled && fm.subPhase === "p2" ? " is-filled" : ""}">
                  <span class="ttv-feud-fm-txt">${p2Txt}</span>
                  <strong class="ttv-feud-fm-pts">${a2.revealed ? a2.points : "—"}</strong>
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <main id="ttv-feud-stage" class="ttv-party-stage ttv-feud-stage is-fast-money is-studio-bg is-fastmoney-bg">
            ${introOverlay}
            ${dupOverlay}
            <section class="ttv-feud-fm-top">
              <div class="ttv-feud-fm-title">
                <span class="ttv-feud-mult-pill">${phaseLabel}</span>
                <h2>${tvIcon("trophy")}<span>الفريق المتأهل: ${escapeHtml(fm.teamName || teamNames[0])}</span></h2>
              </div>
              <div class="ttv-feud-fm-meters">
                ${
                  !isReveal
                    ? `<div class="ttv-feud-fm-meter">
                         <span>الوقت</span>
                         <strong id="ttv-feud-fm-timer" class="${Number(fm.timeLeft) > 0 && Number(fm.timeLeft) <= 5 ? "is-urgent" : ""}">${Number(fm.timeLeft) || 0}ث</strong>
                       </div>`
                    : ""
                }
                <div class="ttv-feud-fm-meter is-total${fm.wonGrandPrize ? " is-won" : ""}">
                  <span>المجموع / ${target}</span>
                  <strong>${isReveal ? visTotal : "—"}</strong>
                </div>
              </div>
            </section>
            <div class="ttv-feud-fm-progress"><div class="ttv-feud-fm-progress-fill" style="width:${pct}%"></div></div>
            ${
              fm.wonGrandPrize
                ? `<div class="ttv-feud-banner is-win">${tvIcon("trophy")}<span>مبرووووك! حققتم ${visTotal} نقطة وفزتم بالجائزة الكبرى!</span></div>`
                : isReveal && Number(fm.revealStep) >= 10
                  ? `<div class="ttv-feud-banner is-steal">${tvIcon("award")}<span>محاولة رائعة! جمعتم ${visTotal} من ${target} نقطة!</span></div>`
                  : ""
            }
            <div class="ttv-feud-fm-head">
              <span>${tvIcon("user")}<span>اللاعب الأول</span></span>
              <span>السؤال</span>
              <span>${tvIcon("user")}<span>اللاعب الثاني</span></span>
            </div>
            <div class="ttv-feud-fm-grid">${rowsHtml}</div>
          </main>
        `;
      }

      // 3) اللوحة الرئيسية (faceoff | play_or_pass | board | steal | round_end)
      const multLabel =
        mult === 3
          ? `${tvIcon("flame")}<span>×3 ثلاثة أضعاف</span>`
          : mult === 2
            ? `${tvIcon("zap")}<span>×2 مضاعفة</span>`
            : `×1 • الجولة ${pub.roundNumber || 1}/${pub.totalRounds || 4}`;
      const strikesHtml = [0, 1, 2]
        .map((i) => `<span class="ttv-feud-strike-slot${i < strikes ? " is-hit" : ""}">✕</span>`)
        .join("");

      let phaseBannerHtml = "";
      if (phase === "faceoff") {
        if (bw && bw.name) {
          const msTxt = bw.reactionMs != null ? ` • ${bw.reactionMs}ms` : "";
          phaseBannerHtml = `
            <div class="ttv-feud-banner is-buzz is-team-${Number(bw.teamIdx) === 1 ? "1" : "0"}">
              ${tvIcon("bell")}<span>أسرع جرس: <strong>${escapeHtml(bw.name)}</strong> (${escapeHtml(bw.teamName || teamNames[Number(bw.teamIdx) === 1 ? 1 : 0])}${msTxt})</span>
              ${fo.awaitingCounter ? ` — ${tvIcon("repeat")}<span>الدور الآن على <strong>${escapeHtml(teamNames[fo.secondTeamIdx ?? 1])}</strong> لإجابة أعلى!</span>` : ""}
            </div>
          `;
        } else {
          phaseBannerHtml = `<div class="ttv-feud-banner is-faceoff-open">${tvIcon("bell")}<span>مرحلة المواجهة (Face-Off) — الجرس مفتوح على هواتف اللاعبين الآن!</span></div>`;
        }
      } else if (phase === "play_or_pass") {
        const wIdx = fo.winnerTeamIdx !== null && fo.winnerTeamIdx !== undefined ? Number(fo.winnerTeamIdx) : 0;
        phaseBannerHtml = `
          <div class="ttv-feud-banner is-playpass is-team-${wIdx}">
            ${tvIcon("trophy")}<span><strong>${escapeHtml(teamNames[wIdx])}</strong> فاز بالمواجهة! القرار الآن: <strong>العب الجولة (Play)</strong> أم <strong>مرّر للخصم (Pass)</strong>؟</span>
          </div>
        `;
      } else if (phase === "steal") {
        const sIdx = Number(pub.stealTeamIdx) === 1 ? 1 : 0;
        phaseBannerHtml = `
          <div class="ttv-feud-banner is-steal">
            ${tvIcon("zap")}<span>3 أخطاء! فرصة السرقة الآن لـ «<strong>${escapeHtml(teamNames[sIdx])}</strong>» — إجابة واحدة تسرق ${roundPot} نقطة!</span>
          </div>
        `;
      } else if (phase === "round_end" && pub.awardedToTeam !== null && pub.awardedToTeam !== undefined) {
        const aIdx = Number(pub.awardedToTeam) === 1 ? 1 : 0;
        phaseBannerHtml = `
          <div class="ttv-feud-banner is-win">
            ${tvIcon("trophy")}<span>تمت إضافة ${roundPot} نقطة إلى «<strong>${escapeHtml(teamNames[aIdx])}</strong>»!</span>
          </div>
        `;
      }

      const popInfo = this._feudScorePop && Date.now() - this._feudScorePop.ts < 1200 ? this._feudScorePop : null;
      const cardsHtml = answers
        .map((ans, idx) => {
          const isRev = Boolean(ans && ans.revealed);
          const isFresh = isRev && this._feudJustFlippedSet && this._feudJustFlippedSet.has(idx);
          const hasPop = Boolean(popInfo && popInfo.idx === idx && isRev);
          const ptsShown = isRev ? (Number(ans.points) || 0) * mult : "";
          return `
            <div class="ttv-feud-card${isRev ? " is-flipped" : ""}${isFresh ? " is-just-flipped" : ""}${hasPop ? " is-shimmer-reveal" : ""}">
              ${hasPop ? `<span class="ttv-feud-score-pop" aria-hidden="true">+${popInfo.points}</span>` : ""}
              <div class="ttv-feud-card-inner">
                <div class="ttv-feud-face ttv-feud-front">
                  <span class="ttv-feud-rank">${ans.rank || idx + 1}</span>
                  <span class="ttv-feud-dots" aria-hidden="true">• • • • • •</span>
                  <span class="ttv-feud-front-badge">${tvIcon("mic")}</span>
                </div>
                <div class="ttv-feud-face ttv-feud-back">
                  <span class="ttv-feud-back-rank">${ans.rank || idx + 1}</span>
                  <span class="ttv-feud-back-text">${isRev ? escapeHtml(ans.text || "") : ""}</span>
                  <span class="ttv-feud-back-pts">${ptsShown}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join("");

      const beamClass = spotTeam === 0 ? "is-team-0" : spotTeam === 1 ? "is-team-1" : "is-neutral";
      return `
        <main id="ttv-feud-stage" class="ttv-party-stage ttv-feud-stage is-studio-bg${this._feudShaking ? " is-shaking" : ""}${phase === "steal" ? " is-steal-mode is-fastmoney-bg" : ""}">
          <div class="ttv-feud-spotlight-beam ${beamClass}" aria-hidden="true"></div>
          ${introOverlay}
          ${multOverlay}
          ${strikeOverlay}
          <section class="ttv-feud-scoreboard">
            <div class="ttv-feud-pillar is-team-0${spotTeam === 0 ? " has-spotlight" : ""}">
              <span class="ttv-feud-team-name">${tvTeamDot("A")}${escapeHtml(teamNames[0])}</span>
              <strong id="ttv-feud-score-0" class="ttv-feud-team-score">${Number(scores[0]) || 0}</strong>
              ${spotTeam === 0 ? `<span class="ttv-feud-spot-pill">${phase === "steal" ? `${tvIcon("zap")}<span>سرقة</span>` : `${tvIcon("target")}<span>الدور</span>`}</span>` : ""}
            </div>
            <div class="ttv-feud-pot-box">
              <span class="ttv-feud-pot-lbl">نقاط الجولة</span>
              <strong id="ttv-feud-pot-val" class="ttv-feud-pot-val">${roundPot}</strong>
              <span class="ttv-feud-mult-pill${mult >= 2 ? " is-boost" : ""}">${multLabel}</span>
            </div>
            <div class="ttv-feud-pillar is-team-1${spotTeam === 1 ? " has-spotlight" : ""}">
              <span class="ttv-feud-team-name">${tvTeamDot("B")}${escapeHtml(teamNames[1])}</span>
              <strong id="ttv-feud-score-1" class="ttv-feud-team-score">${Number(scores[1]) || 0}</strong>
              ${spotTeam === 1 ? `<span class="ttv-feud-spot-pill">${phase === "steal" ? `${tvIcon("zap")}<span>سرقة</span>` : `${tvIcon("target")}<span>الدور</span>`}</span>` : ""}
            </div>
          </section>

          <section class="ttv-feud-question-bar">
            <h1 class="ttv-feud-question-text">${escapeHtml(pub.question || "")}</h1>
            <div class="ttv-feud-question-actions">
              ${this._renderQuestionReplayButtonHtml(pub.question || "", "is-compact")}
              <div class="ttv-feud-strikes" aria-label="الأخطاء ${strikes} من 3">${strikesHtml}</div>
            </div>
          </section>

          ${phaseBannerHtml}

          <section class="ttv-feud-grid" aria-label="لوحة إجابات الجمهور">
            ${cardsHtml}
          </section>
        </main>
      `;
    }

    _syncTvFinalWagerEffects(roomData, pgPub, isMuted, alreadyPlayedSfx = false) {
      if (!pgPub || pgPub.gameType !== "final_wager") {
        this._fwPrevState = null;
        return;
      }
      const prev = this._fwPrevState;
      const revealed = pgPub.revealedResults || {};
      const next = {
        roundId: pgPub.roundId || "",
        stage: pgPub.stage || "wager",
        revealStep: Number(pgPub.revealStep) || 0,
        judgedA: revealed.A ? revealed.A.judged || null : null,
        judgedB: revealed.B ? revealed.B.judged || null : null
      };

      if (prev && prev.roundId === next.roundId) {
        if (next.stage === "done" && prev.stage !== "done") {
          if (!isMuted && !alreadyPlayedSfx) {
            if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playWinner === "function") {
              window.TaaleelahTvAudio.playWinner();
            } else {
              this._playTvSfx("win");
            }
          }
        } else if (next.revealStep > prev.revealStep) {
          if (!isMuted && !alreadyPlayedSfx) {
            if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.playVoteReveal === "function") {
              window.TaaleelahTvAudio.playVoteReveal();
            } else {
              this._playTvSfx("reveal");
            }
          }
        }

        ["A", "B"].forEach((teamKey) => {
          const prevJ = teamKey === "A" ? prev.judgedA : prev.judgedB;
          const nextJ = teamKey === "A" ? next.judgedA : next.judgedB;
          const rec = revealed[teamKey];
          if (rec && nextJ && nextJ !== prevJ) {
            const scoreEl = document.getElementById(`ttv-fw-score-${teamKey}`);
            const cardEl = document.getElementById(`ttv-fw-card-${teamKey}`);
            const fromVal = Number(rec.scoreBefore) || 0;
            const toVal = Number(rec.scoreAfter ?? fromVal);
            if (
              scoreEl &&
              !document.hidden &&
              window.TaaleelahGameFeel &&
              typeof window.TaaleelahGameFeel.animateScore === "function"
            ) {
              window.TaaleelahGameFeel.animateScore(scoreEl, fromVal, toVal, {
                cardEl,
                duration: 720,
                showDelta: toVal > fromVal
              });
              setTimeout(() => {
                if (scoreEl && scoreEl.isConnected && scoreEl.textContent !== String(toVal)) {
                  scoreEl.textContent = String(toVal);
                }
              }, 850);
            }
            if (!isMuted && !alreadyPlayedSfx && next.stage !== "done") {
              this._playTvSfx(nextJ === "correct" ? "correct" : "wrong");
            }
          }
        });
      }

      this._fwPrevState = next;
    }

    _getTvFinalWagerTeamStatus(room, pub) {
      const players = (room && room.players) || {};
      const acted = (pub && pub.actedPlayerIds) || {};
      const voted = (pub && pub.votedPlayerIds) || {};
      const locked = {
        A: Boolean(pub && pub.lockedTeams && pub.lockedTeams.A),
        B: Boolean(pub && pub.lockedTeams && pub.lockedTeams.B)
      };
      const answered = {
        A: Boolean(pub && pub.answeredTeams && pub.answeredTeams.A),
        B: Boolean(pub && pub.answeredTeams && pub.answeredTeams.B)
      };
      Object.keys(acted).forEach((pid) => {
        if (acted[pid] && players[pid] && (players[pid].team === "A" || players[pid].team === "B")) {
          locked[players[pid].team] = true;
        }
      });
      Object.keys(voted).forEach((pid) => {
        if (voted[pid] && players[pid] && (players[pid].team === "A" || players[pid].team === "B")) {
          answered[players[pid].team] = true;
        }
      });
      return { locked, answered };
    }

    _renderTvRoomFinalWagerStageHtml(room, pub) {
      const st = (room && room.state) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const scoresBefore = pub.teamScoresBefore || st.teamScores || { A: 0, B: 0 };
      const stage = pub.stage || "wager";
      const status = this._getTvFinalWagerTeamStatus(room, pub);
      const roomSync = window.TaaleelahTvRoomSync;
      const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
      const durationSec = Math.max(1, Number(pub.durationSec) || 45);
      const endsAt = Number(pub.endsAtServer) || 0;
      const remSec =
        stage === "question" && endsAt > 0
          ? Math.max(0, Math.ceil((endsAt - nowServer) / 1000))
          : durationSec;
      const timerPct =
        stage === "question" && endsAt > 0
          ? Math.max(0, Math.min(100, ((endsAt - nowServer) / (durationSec * 1000)) * 100))
          : 100;
      const revealOrder = Array.isArray(pub.revealOrder) && pub.revealOrder.length === 2 ? pub.revealOrder : ["B", "A"];
      const revealStep = Math.max(0, Math.min(2, Number(pub.revealStep) || 0));
      const revealed = pub.revealedResults || {};

      const stageBadgeMap = {
        wager: { icon: "lock", label: "المرحلة 1 • الرهان السري" },
        question: { icon: "timer", label: "المرحلة 2 • الإجابة المتزامنة" },
        reveal: { icon: "sparkles", label: "المرحلة 3 • الكشف الدرامي" },
        done: { icon: "trophy", label: "التتويج النهائي" }
      };
      const curStageMeta = stageBadgeMap[stage] || stageBadgeMap.wager;

      const headerBar = `
        <header class="ttv-fw-header">
          <div class="ttv-fw-header-badges">
            <span class="ttv-room-q-badge is-gold">${tvIcon("flame")}<span>السؤال الحاسم السري</span></span>
            <span class="ttv-room-q-badge">${tvIcon("target")}<span>${escapeHtml(pub.categoryName || "السؤال الحاسم")}</span></span>
            <span class="ttv-room-q-badge is-fw-stage">${tvIcon(curStageMeta.icon)}<span>${escapeHtml(curStageMeta.label)}</span></span>
          </div>
          ${
            stage === "question"
              ? `
                <div class="ttv-fw-header-timer">
                  ${tvIcon("timer")}
                  <strong id="ttv-party-timer-val" class="ttv-fw-timer-num${remSec > 0 && remSec <= 5 ? " is-urgent" : ""}">${formatTimerClock(remSec)}</strong>
                </div>
              `
              : ""
          }
        </header>
      `;

      let bodyHtml = "";

      if (stage === "wager") {
        bodyHtml = `
          <section class="ttv-fw-category-hero">
            <span class="ttv-fw-hero-eyebrow">${tvIcon("lock")}<span>فئة السؤال الحاسم</span></span>
            <h1 class="ttv-fw-hero-title">${escapeHtml(pub.categoryName || "السؤال الحاسم")}</h1>
            <p class="ttv-fw-hero-sub">يحدّد كل فريق رهانه سرياً على هاتفه الآن — لا تُكشف أي أرقام حتى لحظة الحسم</p>
          </section>

          <section class="ttv-fw-teams-grid" aria-label="حالة قفل الرهان للفرق">
            ${["A", "B"]
              .map((teamKey) => {
                const isLocked = status.locked[teamKey];
                const tName = teamNames[teamKey] || (teamKey === "B" ? "الفريق الثاني" : "الفريق الأول");
                const tScore = Number(scoresBefore[teamKey]) || 0;
                return `
                  <article class="ttv-fw-team-card is-team-${teamKey === "B" ? "b" : "a"}${isLocked ? " is-locked" : ""}" data-fw-tv-team="${teamKey}">
                    <div class="ttv-fw-team-top">
                      <span class="ttv-fw-team-name">${escapeHtml(tName)}</span>
                      <span class="ttv-fw-team-score-pill">${tScore} نقطة</span>
                    </div>
                    <div class="ttv-fw-lock-state${isLocked ? " is-locked" : " is-pending"}">
                      <span class="ttv-fw-lock-ico" aria-hidden="true">${tvIcon(isLocked ? "lock" : "clock")}</span>
                      <strong>${isLocked ? "تم قفل الرهان السري" : "يفكّر في رهانه..."}</strong>
                    </div>
                  </article>
                `;
              })
              .join("")}
          </section>
        `;
      } else if (stage === "question") {
        bodyHtml = `
          <section class="ttv-fw-question-card">
            <div class="ttv-fw-timer-track" aria-hidden="true">
              <div id="ttv-party-timer-fill" class="ttv-fw-timer-fill${remSec > 0 && remSec <= 5 ? " is-urgent" : ""}" style="width:${timerPct.toFixed(1)}%"></div>
            </div>
            <p class="ttv-fw-question-text">${escapeHtml(pub.questionText || "")}</p>
            <div class="ttv-fw-question-foot">
              <span class="ttv-fw-secret-note">${tvIcon("lock")}<span>الإجابات تُكتب وتُقفل سرياً على هواتف الفرق</span></span>
              ${this._renderQuestionReplayButtonHtml(pub.questionText || "", "is-compact")}
            </div>
          </section>

          <section class="ttv-fw-teams-grid is-compact" aria-label="حالة تسليم الإجابات">
            ${["A", "B"]
              .map((teamKey) => {
                const isAnswered = status.answered[teamKey];
                const tName = teamNames[teamKey] || (teamKey === "B" ? "الفريق الثاني" : "الفريق الأول");
                return `
                  <article class="ttv-fw-team-card is-team-${teamKey === "B" ? "b" : "a"}${isAnswered ? " is-locked" : ""}" data-fw-tv-team="${teamKey}">
                    <div class="ttv-fw-team-top">
                      <span class="ttv-fw-team-name">${escapeHtml(tName)}</span>
                    </div>
                    <div class="ttv-fw-lock-state${isAnswered ? " is-locked" : " is-pending"}">
                      <span class="ttv-fw-lock-ico" aria-hidden="true">${tvIcon(isAnswered ? "check-circle" : "pencil")}</span>
                      <strong>${isAnswered ? "تم تسليم الإجابة" : "جارٍ الكتابة..."}</strong>
                    </div>
                  </article>
                `;
              })
              .join("")}
          </section>
        `;
      } else {
        const finalA = revealed.A && revealed.A.judged ? Number(revealed.A.scoreAfter) : Number(scoresBefore.A) || 0;
        const finalB = revealed.B && revealed.B.judged ? Number(revealed.B.scoreAfter) : Number(scoresBefore.B) || 0;
        const winnerKey = finalA > finalB ? "A" : finalB > finalA ? "B" : "tie";
        const winnerLabel =
          winnerKey === "A"
            ? `${teamNames.A || "الفريق الأول"} بطل السهرة!`
            : winnerKey === "B"
              ? `${teamNames.B || "الفريق الثاني"} بطل السهرة!`
              : "تعادل تاريخي بين الفريقين!";

        bodyHtml = `
          <section class="ttv-fw-answer-banner">
            <span class="ttv-fw-answer-eyebrow">${tvIcon("check-circle")}<span>الإجابة الصحيحة</span></span>
            <strong class="ttv-fw-answer-value">${escapeHtml(pub.answerText || "—")}</strong>
          </section>

          <section class="ttv-fw-reveal-grid" aria-label="الكشف الدرامي للفرق">
            ${revealOrder
              .map((teamKey, idx) => {
                const tName = teamNames[teamKey] || (teamKey === "B" ? "الفريق الثاني" : "الفريق الأول");
                const isRevealed = idx < revealStep && revealed[teamKey];
                const orderTag = idx === 0 ? "الكشف الأول • الأقل نقاطاً" : "الكشف الحاسم • المتصدر";
                if (!isRevealed) {
                  return `
                    <article id="ttv-fw-card-${teamKey}" class="ttv-fw-reveal-card is-veiled is-team-${teamKey === "B" ? "b" : "a"}" data-fw-reveal-order="${idx}">
                      <div class="ttv-fw-reveal-head">
                        <span class="ttv-fw-team-name">${escapeHtml(tName)}</span>
                        <span class="ttv-fw-order-pill">${escapeHtml(orderTag)}</span>
                      </div>
                      <div class="ttv-fw-veiled-body">
                        <span class="ttv-fw-veiled-ico" aria-hidden="true">${tvIcon("lock")}</span>
                        <strong>بانتظار الكشف الدرامي...</strong>
                        <span>النقاط قبل الحسم: ${Number(scoresBefore[teamKey]) || 0}</span>
                      </div>
                    </article>
                  `;
                }
                const rec = revealed[teamKey];
                const wagerVal = Number(rec.wager) || 0;
                const sBefore = Number(rec.scoreBefore) || 0;
                const sAfter = Number(rec.scoreAfter ?? sBefore);
                const judged = rec.judged || null;
                return `
                  <article id="ttv-fw-card-${teamKey}" class="ttv-fw-reveal-card is-revealed is-team-${teamKey === "B" ? "b" : "a"}${judged === "correct" ? " is-correct" : judged === "wrong" ? " is-wrong" : ""}" data-fw-reveal-order="${idx}">
                    <div class="ttv-fw-reveal-head">
                      <span class="ttv-fw-team-name">${escapeHtml(tName)}</span>
                      <span class="ttv-fw-order-pill">${escapeHtml(orderTag)}</span>
                    </div>
                    <div class="ttv-fw-reveal-answer-box">
                      <span class="ttv-fw-reveal-lbl">الإجابة المكتوبة</span>
                      <strong class="ttv-fw-reveal-ans">${escapeHtml(rec.answer || "لم يُرسل إجابة")}</strong>
                    </div>
                    <div class="ttv-fw-reveal-wager-row">
                      <span class="ttv-fw-wager-badge">${tvIcon("lock")}<span>الرهان السري: <strong>${wagerVal}</strong></span></span>
                      ${
                        judged === "correct"
                          ? `<span class="ttv-fw-verdict-badge is-correct">${tvIcon("check-circle")}<span>صحيحة (+${wagerVal})</span></span>`
                          : judged === "wrong"
                            ? `<span class="ttv-fw-verdict-badge is-wrong">${tvIcon("x-circle")}<span>خاطئة (-${wagerVal})</span></span>`
                            : `<span class="ttv-fw-verdict-badge is-pending">${tvIcon("scale")}<span>بانتظار حكم المُقدّم</span></span>`
                      }
                    </div>
                    <div class="ttv-fw-score-footer">
                      <span class="ttv-fw-score-before">قبل الحسم: ${sBefore}</span>
                      <strong id="ttv-fw-score-${teamKey}" class="ttv-fw-score-final" data-fw-score-before="${sBefore}" data-fw-score-after="${sAfter}">${sAfter}</strong>
                    </div>
                  </article>
                `;
              })
              .join("")}
          </section>

          ${
            stage === "done"
              ? `
                <section class="ttv-fw-champion-banner is-winner-${winnerKey}">
                  <span class="ttv-fw-champ-ico" aria-hidden="true">${tvIcon(winnerKey === "tie" ? "scale" : "crown")}</span>
                  <div class="ttv-fw-champ-copy">
                    <strong>${escapeHtml(winnerLabel)}</strong>
                    <span>${escapeHtml(teamNames.A || "الفريق الأول")}: ${finalA} • ${escapeHtml(teamNames.B || "الفريق الثاني")}: ${finalB}</span>
                  </div>
                </section>
              `
              : ""
          }
        `;
      }

      return `
        <main id="ttv-fw-stage" class="ttv-fw-stage is-stage-${escapeHtml(stage)}" data-fw-stage="${escapeHtml(stage)}">
          ${headerBar}
          ${bodyHtml}
        </main>
      `;
    }

    _renderTvRoomPartyStageHtml(room, pub) {
      if (pub && pub.gameType === "final_wager") {
        return this._renderTvRoomFinalWagerStageHtml(room, pub);
      }
      if (pub && pub.gameType === "audience_challenge") {
        return this._renderTvRoomFeudStageHtml(room, pub);
      }
      const players = this._getTvRoomPlayersList(room).filter((p) => p.role !== "audience");
      const playersById = new Map(players.map((p) => [p.id, p]));
      const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : players.map((p) => p.id);
      const elimIds = Array.isArray(pub.eliminatedPlayerIds) ? pub.eliminatedPlayerIds : [];
      const readyMap = pub.readyPlayerIds || {};
      const votedMap = pub.votedPlayerIds || {};
      const actedMap = pub.actedPlayerIds || {};
      const readyCount = aliveIds.filter((id) => Boolean(readyMap[id])).length;
      const votedCount = aliveIds.filter((id) => Boolean(votedMap[id])).length;
      const actedCount = aliveIds.filter((id) => Boolean(actedMap[id])).length;
      const totalAlive = Math.max(1, aliveIds.length);
      const roomSync = window.TaaleelahTvRoomSync;
      const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
      const hasTimer = Number(pub.phaseEndsAtServer) > 0;
      const remSec = hasTimer ? Math.max(0, Math.ceil((Number(pub.phaseEndsAtServer) - nowServer) / 1000)) : 0;
      const timerPct =
        hasTimer && Number(pub.phaseDurationSec) > 0
          ? Math.max(0, Math.min(100, ((Number(pub.phaseEndsAtServer) - nowServer) / (Number(pub.phaseDurationSec) * 1000)) * 100))
          : 0;
      const isOol = pub.gameType === "out_of_loop";
      const isCharades = pub.gameType === "charades";
      const phase = pub.phase;
      const rb = pub.revealBanner || null;

      const oolLeaderboardStrip = isOol
        ? (() => {
            const scoresObj = pub.playerScores || pub.scores || {};
            const rankedPlayers = players
              .map((p) => ({
                id: p.id,
                name: p.name,
                score: Number(scoresObj[p.id]) || 0
              }))
              .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ar"));
            if (rankedPlayers.length === 0) return "";
            return `
              <section id="ttv-ool-individual-scores" class="ttv-ool-leaderboard-strip" aria-label="النقاط الفردية للاعبين">
                ${rankedPlayers
                  .map((pl, idx) => {
                    const rankBadge = tvRankBadge(idx);
                    return `
                      <div class="ttv-ool-lb-chip${idx === 0 && pl.score > 0 ? " is-leader" : ""}" data-ool-tv-player="${escapeHtml(pl.id)}">
                        <span class="ttv-ool-lb-rank">${rankBadge}</span>
                        <span class="ttv-ool-lb-name">${escapeHtml(pl.name)}</span>
                        <strong class="ttv-ool-lb-pts">${pl.score}</strong>
                      </div>
                    `;
                  })
                  .join("")}
              </section>
            `;
          })()
        : "";

      const headerBar = `
        <section class="ttv-party-header-bar">
          <div class="ttv-party-badges">
            <span class="ttv-room-q-badge is-gold">${isCharades ? `${tvIcon("drama")}<span>من غير كلام</span>` : isOol ? `${tvIcon("detective")}<span>مين برا السالفة</span>` : `${tvIcon("mask")}<span>لعبة المافيا</span>`}</span>
            <span class="ttv-room-q-badge">${tvResolveIcon(pub.categoryIcon, "drama")}<span>${escapeHtml(pub.categoryName || "")}</span></span>
            ${
              isCharades
                ? `<span class="ttv-room-q-badge">${tvIcon("clapperboard")}<span>الكلمة #${Number(pub.cardNumber) || 1}</span> • ${tvIcon("check-circle")}<span>${Number(pub.guessedCount) || 0}</span></span>`
                : !isOol
                  ? `<span class="ttv-room-q-badge">${tvIcon("moon")}<span>الليلة ${Number(pub.nightNumber) || 1}</span> • ${tvStatusDot("alive")}<span>${aliveIds.length} أحياء</span></span>`
                  : `<span class="ttv-room-q-badge">${tvIcon("trophy")}<span>نقاط فردية • ${aliveIds.length} لاعبين</span></span>`
            }
          </div>
          ${
            hasTimer
              ? `
                <div class="ttv-party-timer-pill">
                  <span>${tvIcon("timer")}</span>
                  <strong id="ttv-party-timer-val" class="${remSec > 0 && remSec <= 5 ? "is-urgent" : ""}">${formatTimerClock(remSec)}</strong>
                </div>
              `
              : ""
          }
        </section>
        ${oolLeaderboardStrip}
        ${
          hasTimer
            ? `<div class="ttv-party-timer-track"><div id="ttv-party-timer-fill" class="ttv-party-timer-fill" style="width:${timerPct.toFixed(1)}%"></div></div>`
            : ""
        }
      `;

      let stageBody = "";

      if (isCharades) {
        const teamNames = pub.teamNames || (room && room.state && room.state.teamNames) || { A: "الفريق الأول", B: "الفريق الثاني" };
        const teamScores = pub.teamScores || (room && room.state && room.state.teamScores) || { A: 0, B: 0 };
        const actorTeamDot = tvTeamDot(pub.actorTeam === "B" ? "B" : "A");
        const actorTeamName = pub.actorTeam === "B" ? teamNames.B : teamNames.A;

        if (phase === "revealed") {
          stageBody = `
            <section class="ttv-room-scores-bar">
              <div class="ttv-room-team-card is-team-a">
                <span class="ttv-room-team-label">${tvTeamDot("A")}${escapeHtml(teamNames.A || "الفريق الأول")}</span>
                <strong class="ttv-room-team-score">${Number(teamScores.A) || 0}</strong>
              </div>
              <div class="ttv-room-timer-box">
                <span>تم الكشف</span>
                <strong>${tvResolveIcon(rb && rb.icon, "drama")}</strong>
              </div>
              <div class="ttv-room-team-card is-team-b">
                <span class="ttv-room-team-label">${tvTeamDot("B")}${escapeHtml(teamNames.B || "الفريق الثاني")}</span>
                <strong class="ttv-room-team-score">${Number(teamScores.B) || 0}</strong>
              </div>
            </section>
            <section class="ttv-party-hero-card is-summary">
              <div class="ttv-party-hero-ico">${tvResolveIcon(rb && rb.icon, "drama", "ttv-hero-svg-lg")}</div>
              <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "تم كشف الكلمة!")}</h1>
              ${
                pub.lastRevealedWord
                  ? `<div class="ttv-ool-word-reveal-badge">${tvIcon("key")}<span>الكلمة: <strong>${escapeHtml(pub.lastRevealedWord)}</strong></span></div>`
                  : ""
              }
              <p class="ttv-party-hero-sub">بانتظار الكلمة التالية أو تبديل الممثّل من الجوال...</p>
            </section>
          `;
        } else {
          // Zero-Leak: أثناء التمثيل يُمنع عرض الكلمة السرية على التلفزيون إطلاقاً!
          stageBody = `
            <section class="ttv-room-scores-bar">
              <div class="ttv-room-team-card is-team-a${pub.actorTeam !== "B" ? " is-spotlight" : ""}">
                <span class="ttv-room-team-label">${tvTeamDot("A")}${escapeHtml(teamNames.A || "الفريق الأول")}</span>
                <strong class="ttv-room-team-score">${Number(teamScores.A) || 0}</strong>
              </div>
              <div class="ttv-room-timer-box">
                <span>${tvIcon("timer")}<span>وقت التمثيل</span></span>
                <strong id="ttv-party-timer-val-mirror">${formatTimerClock(remSec)}</strong>
              </div>
              <div class="ttv-room-team-card is-team-b${pub.actorTeam === "B" ? " is-spotlight" : ""}">
                <span class="ttv-room-team-label">${tvTeamDot("B")}${escapeHtml(teamNames.B || "الفريق الثاني")}</span>
                <strong class="ttv-room-team-score">${Number(teamScores.B) || 0}</strong>
              </div>
            </section>
            <section class="ttv-party-hero-card is-charades-acting">
              <div class="ttv-party-hero-ico">${tvIcon("drama", "ttv-hero-svg-lg")}</div>
              <div class="ttv-step-pill">${tvIcon("lock")}<span>الكلمة السرية على جوال الممثّل فقط — بدون كلام!</span></div>
              <h1 class="ttv-party-hero-title">الممثّل الآن: ${escapeHtml(pub.actorName || "لاعب")}</h1>
              <div class="ttv-party-roster-chips">
                <div class="ttv-party-pchip is-done">${actorTeamDot}<strong>${escapeHtml(actorTeamName)}</strong></div>
                <div class="ttv-party-pchip">${tvResolveIcon(pub.categoryIcon, "folder")}<strong>${escapeHtml(pub.categoryName || "")}</strong></div>
                ${pub.wordCountHint ? `<div class="ttv-party-pchip">${tvIcon("type")}<strong>${escapeHtml(pub.wordCountHint)}</strong></div>` : ""}
              </div>
              <p class="ttv-party-hero-sub">خمّنوا الكلمة من الحركات والإشارات قبل انتهاء المؤقت!</p>
            </section>
          `;
        }
      } else if (isOol) {
        if (phase === "reveal") {
          const pct = Math.round((readyCount / totalAlive) * 100);
          stageBody = `
            <section class="ttv-party-hero-card">
              <div class="ttv-party-hero-ico">${tvIcon("lock", "ttv-hero-svg-lg")}</div>
              <h1 class="ttv-party-hero-title">تفقدوا جوالاتكم الآن!</h1>
              <p class="ttv-party-hero-sub">
                الفئة المختارة: <strong>«${escapeHtml(pub.categoryName || "")}»</strong> — اضغط مطولاً على شاشة جوالك لكشف كلمتك السرية ثم اضغط <strong>«جاهز»</strong>
              </p>
              <div class="ttv-party-progress-box">
                <div class="ttv-party-progress-head">
                  <span>جاهزية اللاعبين</span>
                  <strong>جاهز ${readyCount} من ${aliveIds.length}</strong>
                </div>
                <div class="ttv-party-progress-track"><div class="ttv-party-progress-fill" style="width:${pct}%"></div></div>
              </div>
              <div class="ttv-party-roster-chips">
                ${aliveIds
                  .map((id) => {
                    const p = playersById.get(id);
                    if (!p) return "";
                    const ok = Boolean(readyMap[id]);
                    return `<div class="ttv-party-pchip${ok ? " is-done" : ""}">${tvIcon(ok ? "check-circle" : "clock")}<strong>${escapeHtml(p.name)}</strong></div>`;
                  })
                  .join("")}
              </div>
            </section>
          `;
        } else if (phase === "discussion") {
          const pair = pub.turnPair || null;
          stageBody = `
            <section class="ttv-party-hero-card is-discussion">
              <div class="ttv-step-pill">${tvIcon("message-square")}<span>مرحلة الأسئلة والنقاش • جولة ذكية بدون فضح الكلمة</span></div>
              ${
                pair
                  ? `
                    <div class="ttv-ool-pair-spotlight">
                      <div class="ttv-ool-pair-box is-asker">
                        <span class="ttv-ool-pair-role">${tvIcon("mic")}<span>السائل</span></span>
                        <strong>${escapeHtml(pair.askerName)}</strong>
                      </div>
                      <div class="ttv-ool-pair-arrow">
                        <span>يسأل</span>
                        <strong>${tvIcon("arrow-left")}</strong>
                        <small>${(Number(pair.index) || 0) + 1} / ${Number(pair.total) || 1}</small>
                      </div>
                      <div class="ttv-ool-pair-box is-target">
                        <span class="ttv-ool-pair-role">${tvIcon("target")}<span>المُجيب</span></span>
                        <strong>${escapeHtml(pair.targetName)}</strong>
                      </div>
                    </div>
                  `
                  : `<h1 class="ttv-party-hero-title">${tvIcon("message-square")}<span>وقت النقاش الحر!</span></h1>`
              }
              <p class="ttv-party-hero-sub">اسألوا أسئلة ذكية تفضح اللي برا السالفة بدون ما تعطونه الكلمة السرية!</p>
            </section>
          `;
        } else if (phase === "voting") {
          const pct = Math.round((votedCount / totalAlive) * 100);
          stageBody = `
            <section class="ttv-party-hero-card is-voting">
              <div class="ttv-party-hero-ico">${tvIcon("vote", "ttv-hero-svg-lg")}</div>
              <h1 class="ttv-party-hero-title">التصويت السري مفتوح الآن!</h1>
              <p class="ttv-party-hero-sub">اختر من جوالك الشخص الذي تشك أنه «برا السالفة» — الأصوات سرية حتى إغلاق التصويت</p>
              <div class="ttv-party-progress-box">
                <div class="ttv-party-progress-head">
                  <span>عداد التصويت الحي</span>
                  <strong>صوّت ${votedCount} من ${aliveIds.length}</strong>
                </div>
                <div class="ttv-party-progress-track"><div class="ttv-party-progress-fill is-amber" style="width:${pct}%"></div></div>
              </div>
              <div class="ttv-party-roster-chips">
                ${aliveIds
                  .map((id) => {
                    const p = playersById.get(id);
                    if (!p) return "";
                    const ok = Boolean(votedMap[id]);
                    return `<div class="ttv-party-pchip${ok ? " is-done" : ""}">${tvIcon(ok ? "vote" : "clock")}<strong>${escapeHtml(p.name)}</strong></div>`;
                  })
                  .join("")}
              </div>
            </section>
          `;
        } else if (phase === "final_guess") {
          const tally = (rb && Array.isArray(rb.voteTally)) ? rb.voteTally : [];
          const impMeta = TV_PARTY_CARDS_MANIFEST.out_of_loop_impostor;
          const exposedNamesList = Array.isArray(pub.exposedOutOfLoopNames) ? pub.exposedOutOfLoopNames : [];
          const exposedDisplayName = exposedNamesList.length > 0 ? exposedNamesList.join(" و ") : "";
          stageBody = `
            <section id="ttv-ool-impostor-reveal" class="ttv-party-hero-card is-reveal is-ool-impostor-reveal">
              <div class="ttv-reveal-split-grid is-impostor-reveal-grid">
                <div class="ttv-impostor-spotlight-stage card-stage-enter" style="--card-accent:${impMeta.accentColor};--card-glow:${impMeta.glowColor};">
                  <div class="ttv-impostor-spotlight-pulse" aria-hidden="true"></div>
                  <div class="ttv-party-art-card is-impostor-tv-card">
                    <img
                      class="ttv-party-art-img is-ken-burns"
                      src="${impMeta.file}"
                      width="${impMeta.width}"
                      height="${impMeta.height}"
                      loading="eager"
                      decoding="async"
                      alt="${escapeHtml(impMeta.titleAr)}"
                    />
                    <div class="ttv-party-art-fallback is-impostor-fallback" aria-hidden="true">
                      ${tvIcon("detective", "ttv-hero-svg-lg")}
                    </div>
                    <div class="ttv-card-foil-shimmer is-impostor-shimmer" aria-hidden="true"></div>
                    <div class="ttv-party-art-card-caption is-impostor-caption">
                      <span class="ttv-reveal-card-kicker">${tvIcon("detective")}<span>برا السالفة!</span></span>
                      ${exposedDisplayName ? `<strong class="ttv-reveal-card-name">${escapeHtml(exposedDisplayName)}</strong>` : ""}
                    </div>
                  </div>
                </div>

                <div class="ttv-reveal-copy-col">
                  <div class="ttv-step-pill is-impostor-pill">${tvIcon("target")}<span>الفرصة الأخيرة لتخمين الكلمة السرية!</span></div>
                  <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "تم كشف اللي برا السالفة!")}</h1>
                  <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "بانتظار اختيار الكلمة من جوال اللاعب...")}</p>
                  ${
                    tally.length > 0
                      ? `
                        <div class="ttv-party-tally-grid">
                          ${tally
                            .map(
                              (item) => `
                            <div class="ttv-party-tally-pill">
                              <strong>${escapeHtml(item.targetName)}</strong>
                              <span>${Number(item.votes) || 0} صوت</span>
                            </div>
                          `
                            )
                            .join("")}
                        </div>
                      `
                      : ""
                  }
                </div>
              </div>
            </section>
          `;
        } else if (phase === "summary") {
          const scoresObj = pub.playerScores || pub.scores || {};
          const ranked = aliveIds
            .map((id) => ({
              id,
              name: (playersById.get(id) && playersById.get(id).name) || "لاعب",
              score: Number(scoresObj[id]) || 0
            }))
            .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ar"));
          stageBody = `
            <section class="ttv-party-hero-card is-summary">
              <div class="ttv-party-hero-ico">${tvResolveIcon(rb && rb.icon, "trophy", "ttv-hero-svg-lg")}</div>
              <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "نتيجة الجولة")}</h1>
              <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "")}</p>
              ${
                rb && rb.revealedWord
                  ? `<div class="ttv-ool-word-reveal-badge">${tvIcon("key")}<span>الكلمة السرية: <strong>${escapeHtml(rb.revealedWord)}</strong></span></div>`
                  : ""
              }
              <div class="ttv-party-scores-grid">
                ${ranked
                  .slice(0, 8)
                  .map(
                    (pl, idx) => `
                  <div class="ttv-party-score-pill${idx === 0 ? " is-leader" : ""}">
                    <span>${tvRankBadge(idx)}<span>${escapeHtml(pl.name)}</span></span>
                    <strong>${pl.score}</strong>
                  </div>
                `
                  )
                  .join("")}
              </div>
            </section>
          `;
        }
      } else {
        // لعبة المافيا (Mafia) — ثيم ليلي سينمائي وصباح درامي مع عزل مطلق للأدوار السرية
        if (phase === "role_reveal") {
          const pct = Math.round((readyCount / totalAlive) * 100);
          stageBody = `
            <section class="ttv-party-hero-card">
              <div class="ttv-party-hero-ico">${tvIcon("mask", "ttv-hero-svg-lg")}</div>
              <h1 class="ttv-party-hero-title">توزيع الأدوار السرية</h1>
              <p class="ttv-party-hero-sub">اضغط مطولاً على بطاقة جوالك لكشف دورك السري ثم اضغط <strong>«جاهز»</strong> — احتفظ بدورك سراً!</p>
              <div class="ttv-party-progress-box">
                <div class="ttv-party-progress-head">
                  <span>جاهزية سكان المدينة</span>
                  <strong>جاهز ${readyCount} من ${aliveIds.length}</strong>
                </div>
                <div class="ttv-party-progress-track"><div class="ttv-party-progress-fill" style="width:${pct}%"></div></div>
              </div>
              <div class="ttv-party-roster-chips">
                ${aliveIds
                  .map((id) => {
                    const p = playersById.get(id);
                    if (!p) return "";
                    const ok = Boolean(readyMap[id]);
                    return `<div class="ttv-party-pchip${ok ? " is-done" : ""}">${tvIcon(ok ? "check-circle" : "clock")}<strong>${escapeHtml(p.name)}</strong></div>`;
                  })
                  .join("")}
              </div>
            </section>
          `;
        } else if (phase === "night") {
          const nightNum = Number(pub.nightNumber) || 1;
          const step = pub.nightStep || "night_intro";
          const stage = pub.nightStepStage || "active";
          const character = pub.narratorCharacter || "narrator";
          const stepOrder = Array.isArray(pub.nightStepOrder) && pub.nightStepOrder.length > 0
            ? pub.nightStepOrder
            : ["night_intro", "mafia_turn", "detective_turn", "night_awaiting_host"];
          const curIdx = Math.max(0, stepOrder.indexOf(step));
          const stepChipLabel = (sKey) => {
            if (sKey === "night_intro") return `${tvIcon("moon")}<span>الليل</span>`;
            if (sKey === "mafia_turn") return `${tvIcon("detective")}<span>المافيا</span>`;
            if (sKey === "silencer_turn") return `${tvIcon("mic-off")}<span>المُسكّت</span>`;
            if (sKey === "doctor_turn") return `${tvIcon("stethoscope")}<span>الطبيب</span>`;
            if (sKey === "detective_turn") return `${tvIcon("search")}<span>المحقق</span>`;
            return `${tvIcon("sunrise")}<span>تأكيد المُقدّم</span>`;
          };
          const charTitleMap = {
            narrator: step === "night_awaiting_host" ? "الراوي — انتهت أدوار الليل" : "الراوي — حلّ الليل",
            mafia: "دور المافيا",
            silencer: "دور المُسكّت",
            doctor: "دور الطبيب",
            detective: "دور المحقق"
          };
          const charIconMap = {
            narrator: "moon",
            mafia: "detective",
            silencer: "mic-off",
            doctor: "stethoscope",
            detective: "search"
          };
          const isSpeaking = Boolean(window.TaaleelahTvAudio && window.TaaleelahTvAudio.isSpeaking());
          const captionText =
            pub.narratorCaption ||
            "حلّ الليل على المدينة... الجميع يغلق عينيه";
          const statusFooterHtml =
            step === "night_awaiting_host"
              ? `${tvIcon("crown")}<span>بانتظار ضغط المُقدّم على «تأكيد انتهاء الليل وبدء النقاش النهاري»</span>`
              : stage === "closing"
                ? `${tvIcon("moon")}<span>يرجع الدور إلى النوم بصمت تام...</span>`
                : step === "night_intro"
                  ? `${tvIcon("eye-off")}<span>أغمضوا أعينكم — سيبدأ أول دور خلال لحظات...</span>`
                  : `${tvIcon("lock")}<span>الواجهة مفعّلة على جوال صاحب الدور النشط فقط — عزل تام للأسرار</span>`;

          const nightCardMeta = TV_PARTY_CARDS_MANIFEST[character] || TV_PARTY_CARDS_MANIFEST.narrator;
          stageBody = `
            <section id="ttv-mafia-character-card" class="ttv-party-hero-card is-mafia-night is-night-step-${escapeHtml(character)}${stage === "closing" ? " is-step-closing" : ""}${isSpeaking ? " is-narrator-speaking" : ""}" data-character="${escapeHtml(character)}" data-night-step="${escapeHtml(step)}" data-night-stage="${escapeHtml(stage)}">
              <div class="ttv-night-stepper" aria-label="تسلسل أدوار الليل">
                ${stepOrder
                  .map((sKey, idx) => {
                    const cls = idx < curIdx ? "is-done" : idx === curIdx ? "is-current" : "";
                    return `<span class="ttv-night-step-pill ${cls}">${stepChipLabel(sKey)}</span>`;
                  })
                  .join("")}
              </div>

              <div class="ttv-night-stage-grid">
                <div class="ttv-night-card-stage card-stage-enter is-char-${escapeHtml(character)}" style="--card-accent:${nightCardMeta.accentColor};--card-glow:${nightCardMeta.glowColor};">
                  <div class="ttv-party-card-aura" aria-hidden="true"></div>
                  <div class="ttv-party-art-card is-night-card is-char-${escapeHtml(character)}">
                    <img
                      class="ttv-party-art-img is-ken-burns"
                      src="${nightCardMeta.file}"
                      width="${nightCardMeta.width}"
                      height="${nightCardMeta.height}"
                      loading="eager"
                      decoding="async"
                      alt="${escapeHtml(nightCardMeta.titleAr)}"
                    />
                    <div class="ttv-party-art-fallback" aria-hidden="true">
                      ${getMafiaCharacterPortraitSvg(character)}
                    </div>
                    <div class="ttv-card-foil-shimmer" aria-hidden="true"></div>
                    <div class="ttv-party-art-card-caption">
                      <strong>${escapeHtml(nightCardMeta.titleAr)}</strong>
                    </div>
                  </div>
                </div>

                <div class="ttv-narrator-copy-col">
                  <div class="ttv-narrator-badge-row">
                    <span class="ttv-step-pill is-night-role-pill">${tvIcon(charIconMap[character] || "moon")}<span>الليلة ${nightNum} • ${escapeHtml(charTitleMap[character] || pub.nightStepLabel || "الراوي")}</span></span>
                    <div id="ttv-narrator-wave" class="ttv-narrator-wave${isSpeaking ? " is-speaking" : ""}" aria-label="مؤشر صوت الراوي">
                      <span></span><span></span><span></span><span></span><span></span>
                    </div>
                    <button type="button" class="ttv-dpad-btn ttv-narrator-replay-btn" data-ttv-replay-narrator="1" data-tv-focusable="true" data-tv-focus-id="stage-narrator-replay" title="إعادة نطق آخر إعلان للراوي">
                      ${tvIcon("repeat")}<span>إعادة آخر إعلان</span>
                    </button>
                  </div>
                  <h1 id="ttv-narrator-caption" class="ttv-narrator-caption">${escapeHtml(captionText)}</h1>
                  <div class="ttv-night-status-pill">${statusFooterHtml}</div>
                </div>
              </div>
            </section>
          `;
        } else if (phase === "day_reveal" || phase === "day_discussion") {
          const outcome = (rb && rb.outcome) || "peaceful";
          const silencedId = pub.silencedPlayerId || null;
          const silencedName = pub.silencedPlayerName || "";
          const elimPlayer = rb && rb.eliminatedPlayer ? rb.eliminatedPlayer : null;
          const elimCardHtml = elimPlayer ? this._renderTvEliminatedRoleFlipCardHtml(elimPlayer) : "";
          const rosterChipsHtml = `
            <div class="ttv-party-roster-chips">
              ${aliveIds
                .map((id) => {
                  const p = playersById.get(id);
                  if (!p) return "";
                  const isSil = Boolean(silencedId && id === silencedId);
                  return `<div class="ttv-party-pchip is-alive${isSil ? " is-silenced" : ""}">${isSil ? tvIcon("mic-off") : tvStatusDot("alive")}<strong>${escapeHtml(p.name)}</strong>${isSil ? `<em class="ttv-silenced-tag">مُسكّت</em>` : ""}</div>`;
                })
                .join("")}
              ${elimIds
                .map((id) => {
                  const p = playersById.get(id);
                  if (!p) return "";
                  return `<div class="ttv-party-pchip is-eliminated">${tvIcon("skull")}<strong>${escapeHtml(p.name)}</strong></div>`;
                })
                .join("")}
            </div>
          `;
          stageBody = `
            <section class="ttv-party-hero-card is-mafia-morning is-outcome-${escapeHtml(outcome)}${elimCardHtml ? " is-has-elim-reveal" : ""}">
              ${
                elimCardHtml
                  ? `
                    <div class="ttv-reveal-split-grid is-mafia-elim-grid">
                      ${elimCardHtml}
                      <div class="ttv-reveal-copy-col">
                        <div class="ttv-step-pill">${phase === "day_discussion" ? `${tvIcon("message-square")}<span>وقت النقاش النهاري المفتوح!</span>` : `${tvIcon("sunrise")}<span>أشرق الصباح في المدينة</span>`}</div>
                        <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "أشرق الصباح!")}</h1>
                        <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "ناقشوا المشتبه بهم قبل بدء التصويت النهاري!")}</p>
                        ${
                          phase === "day_reveal" && pub.narratorCaption
                            ? `<div id="ttv-narrator-caption" class="ttv-morning-narrator-caption">${tvIcon("mic")}<span>${escapeHtml(pub.narratorCaption)}</span></div>`
                            : ""
                        }
                        ${
                          silencedName
                            ? `<div id="ttv-silenced-banner" class="ttv-silenced-banner" role="alert">${tvIcon("mic-off")}<span>تم تسكيت <strong>${escapeHtml(silencedName)}</strong> في هذه الجولة! ممنوع يتكلم طوال النقاش</span></div>`
                            : ""
                        }
                        ${rosterChipsHtml}
                      </div>
                    </div>
                  `
                  : `
                    <div class="ttv-party-hero-ico">${tvResolveIcon(rb && rb.icon, "sun", "ttv-hero-svg-lg")}</div>
                    <div class="ttv-step-pill">${phase === "day_discussion" ? `${tvIcon("message-square")}<span>وقت النقاش النهاري المفتوح!</span>` : `${tvIcon("sunrise")}<span>أشرق الصباح في المدينة</span>`}</div>
                    <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "أشرق الصباح!")}</h1>
                    <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "ناقشوا المشتبه بهم قبل بدء التصويت النهاري!")}</p>
                    ${
                      phase === "day_reveal" && pub.narratorCaption
                        ? `<div id="ttv-narrator-caption" class="ttv-morning-narrator-caption">${tvIcon("mic")}<span>${escapeHtml(pub.narratorCaption)}</span></div>`
                        : ""
                    }
                    ${
                      silencedName
                        ? `<div id="ttv-silenced-banner" class="ttv-silenced-banner" role="alert">${tvIcon("mic-off")}<span>تم تسكيت <strong>${escapeHtml(silencedName)}</strong> في هذه الجولة! ممنوع يتكلم طوال النقاش</span></div>`
                        : ""
                    }
                    ${rosterChipsHtml}
                  `
              }
            </section>
          `;
        } else if (phase === "day_voting") {
          const pct = Math.round((votedCount / totalAlive) * 100);
          const silencedId = pub.silencedPlayerId || null;
          stageBody = `
            <section class="ttv-party-hero-card is-voting">
              <div class="ttv-party-hero-ico">${tvIcon("scale", "ttv-hero-svg-lg")}</div>
              ${
                pub.isRevote
                  ? `<div id="ttv-revote-badge" class="ttv-step-pill is-revote-pill">${tvIcon("repeat")}<span>تصويت الإعادة (بعد الدفاع)</span></div>`
                  : ""
              }
              <h1 class="ttv-party-hero-title">${pub.isRevote ? "تصويت الإعادة — قراركم النهائي!" : "التصويت النهاري — من المافيا؟"}</h1>
              <p class="ttv-party-hero-sub">الأحياء فقط يصوّتون سراً من جوالاتهم لاختيار المُتّهم للانتقال لمرحلة الدفاع عن النفس</p>
              <div class="ttv-party-progress-box">
                <div class="ttv-party-progress-head">
                  <span>عداد التصويت الحي</span>
                  <strong>صوّت ${votedCount} من ${aliveIds.length}</strong>
                </div>
                <div class="ttv-party-progress-track"><div class="ttv-party-progress-fill is-amber" style="width:${pct}%"></div></div>
              </div>
              <div class="ttv-party-roster-chips">
                ${aliveIds
                  .map((id) => {
                    const p = playersById.get(id);
                    if (!p) return "";
                    const ok = Boolean(votedMap[id]);
                    const isSil = Boolean(silencedId && id === silencedId);
                    return `<div class="ttv-party-pchip${ok ? " is-done" : ""}${isSil ? " is-silenced" : ""}">${tvIcon(ok ? "vote" : "clock")}<strong>${escapeHtml(p.name)}</strong>${isSil ? `<em class="ttv-silenced-tag">${tvIcon("mic-off")}<span>مُسكّت</span></em>` : ""}</div>`;
                  })
                  .join("")}
              </div>
            </section>
          `;
        } else if (phase === "day_defense") {
          const ds = pub.defenseState || {};
          const accused = Array.isArray(ds.accused) ? ds.accused : [];
          const tally = Array.isArray(ds.voteTally) ? ds.voteTally : [];
          const silencedId = pub.silencedPlayerId || null;
          const isPaused = Boolean(ds.timerPaused);
          const pausedClock = formatTimerClock(Number(ds.remainingSec) || 0);
          stageBody = `
            <section class="ttv-party-hero-card is-defense">
              <div class="ttv-party-hero-ico">${tvIcon("scale", "ttv-hero-svg-lg")}</div>
              <div class="ttv-step-pill">${tvIcon("scale")}<span>الدفاع عن النفس</span> ${isPaused ? `• ${tvIcon("pause")}<span>المؤقت متوقف (${pausedClock})</span>` : "• استمعوا للدفاع قبل الحسم!"}</div>
              <h1 class="ttv-party-hero-title">الدفاع عن النفس</h1>
              <div class="ttv-defense-accused-row">
                ${accused
                  .map((a) => {
                    const isSilAccused = Boolean(silencedId && a.id === silencedId);
                    return `
                      <div class="ttv-defense-accused-card${isSilAccused ? " is-silenced" : ""}">
                        <span class="ttv-defense-votes-pill">${tvIcon("vote")}<span>${Number(a.votes) || 0} صوت</span></span>
                        <strong>${escapeHtml(a.name)}</strong>
                        ${isSilAccused ? `<div class="ttv-silenced-defense-note">${tvIcon("mic-off")}<span>مُسكّت — يدافع بالإشارة فقط!</span></div>` : ""}
                      </div>
                    `;
                  })
                  .join("")}
              </div>
              ${
                tally.length > 0
                  ? `
                    <div class="ttv-party-tally-grid">
                      ${tally
                        .map(
                          (item) => `
                        <div class="ttv-party-tally-pill">
                          <strong>${escapeHtml(item.targetName)}</strong>
                          <span>${Number(item.votes) || 0} صوت</span>
                        </div>
                      `
                        )
                        .join("")}
                    </div>
                  `
                  : ""
              }
            </section>
          `;
        } else if (phase === "day_result") {
          const tally = (rb && Array.isArray(rb.voteTally)) ? rb.voteTally : [];
          const elimPlayer = rb && rb.eliminatedPlayer ? rb.eliminatedPlayer : null;
          const elimCardHtml = elimPlayer ? this._renderTvEliminatedRoleFlipCardHtml(elimPlayer) : "";
          const tallyHtml =
            tally.length > 0
              ? `
                <div class="ttv-party-tally-grid">
                  ${tally
                    .map(
                      (item) => `
                    <div class="ttv-party-tally-pill">
                      <strong>${escapeHtml(item.targetName)}</strong>
                      <span>${Number(item.votes) || 0} صوت</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>
              `
              : "";
          stageBody = `
            <section class="ttv-party-hero-card is-reveal${elimCardHtml ? " is-has-elim-reveal" : ""}">
              ${
                elimCardHtml
                  ? `
                    <div class="ttv-reveal-split-grid is-mafia-elim-grid">
                      ${elimCardHtml}
                      <div class="ttv-reveal-copy-col">
                        <div class="ttv-step-pill">${tvIcon("scale")}<span>الكشف الرسمي لدور المُقصى</span></div>
                        <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "نتيجة التصويت النهاري")}</h1>
                        <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "")}</p>
                        ${tallyHtml}
                      </div>
                    </div>
                  `
                  : `
                    <div class="ttv-party-hero-ico">${tvResolveIcon(rb && rb.icon, "scale", "ttv-hero-svg-lg")}</div>
                    <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "نتيجة التصويت النهاري")}</h1>
                    <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "")}</p>
                    ${tallyHtml}
                  `
              }
            </section>
          `;
        } else if (phase === "summary") {
          const finalRoles = Array.isArray(pub.finalRoles) ? pub.finalRoles : [];
          stageBody = `
            <section class="ttv-party-hero-card is-summary">
              <div class="ttv-party-hero-ico">${tvResolveIcon(rb && rb.icon, "trophy", "ttv-hero-svg-lg")}</div>
              <div class="ttv-step-pill">${tvIcon("drama")}<span>نهاية لعبة المافيا — الكشف الكامل للأدوار</span></div>
              <h1 class="ttv-party-hero-title">${escapeHtml((rb && rb.title) || "انتهت اللعبة!")}</h1>
              <p class="ttv-party-hero-sub">${escapeHtml((rb && rb.subtitle) || "")}</p>
              ${
                finalRoles.length > 0
                  ? `
                    <div class="ttv-party-final-roles-grid">
                      ${finalRoles
                        .map(
                          (fr) => `
                        <div class="ttv-party-role-card is-team-${escapeHtml(fr.team || "citizens")}${fr.alive ? "" : " is-dead"}">
                          <span class="ttv-party-role-ico">${tvResolveIcon(fr.roleIcon, "mask")}</span>
                          <div>
                            <strong>${escapeHtml(fr.name)}</strong>
                            <small>${escapeHtml(fr.roleLabel)} • ${fr.alive ? `${tvStatusDot("alive")} نجا` : `${tvIcon("skull")} أُقصي`}</small>
                          </div>
                        </div>
                      `
                        )
                        .join("")}
                    </div>
                  `
                  : ""
              }
            </section>
          `;
        }
      }

      return `
        <main class="ttv-room-play-stage ttv-party-stage">
          ${headerBar}
          ${stageBody}
        </main>
      `;
    }

    _renderTvRoomCulturalBoardHtml(st, teamNames, teamScores) {
      const board = st && st.board;
      const cols = Array.isArray(board && board.columns) ? board.columns : [];
      const colsCount = Math.max(1, Math.min(6, cols.length || 6));
      const activeTeam = Number(board && board.activeTeam) === 2 ? 2 : 1;
      const lifelines = (board && board.lifelines) || {
        team1: { double2x: true, swapQuestion: true },
        team2: { double2x: true, swapQuestion: true }
      };
      const t1Life = lifelines.team1 || { double2x: true, swapQuestion: true };
      const t2Life = lifelines.team2 || { double2x: true, swapQuestion: true };
      const totalTiles = Number(board && board.totalTiles) || cols.reduce((acc, c) => acc + ((c.tiles && c.tiles.length) || 0), 0);
      const remainingTiles = Number.isFinite(Number(board && board.remainingTiles)) ? Number(board.remainingTiles) : totalTiles;
      const recentAward = st.lastAward && Date.now() - Number(st.lastAward.ts || 0) < 7000 ? st.lastAward : null;

      return `
        <main id="ttv-cultural-board-stage" class="ttv-room-play-stage ttv-cultural-board-stage">
          <section class="ttv-board-topbar">
            <div class="ttv-board-team-card is-team-a${activeTeam === 1 ? " is-active-turn" : ""}">
              <div class="ttv-board-team-info">
                <div class="ttv-board-team-name-row">
                  <span class="ttv-board-team-label">${tvTeamDot("A")}${escapeHtml(teamNames.A || "الفريق الأول")}</span>
                  ${activeTeam === 1 ? `<span class="ttv-turn-now-badge">${tvIcon("target")}<span>الدور الآن</span></span>` : ""}
                </div>
                <div class="ttv-board-lifelines-row">
                  <span class="ttv-life-pill${t1Life.double2x === false ? " is-used" : ""}"><span>2x</span>${tvIcon("zap")}</span>
                  <span class="ttv-life-pill${t1Life.swapQuestion === false ? " is-used" : ""}"><span>تبديل</span>${tvIcon("repeat")}</span>
                </div>
              </div>
              <strong class="ttv-board-team-score">${Number(teamScores.A) || 0}</strong>
            </div>

            <div class="ttv-board-center-pill">
              <span class="ttv-board-brand-chip">${tvIcon("target")}<span>التحدي الثقافي</span></span>
              <strong id="ttv-board-remaining-counter">متبقي ${remainingTiles} / ${totalTiles}</strong>
              ${board.doubleActiveForCurrent ? `<span class="ttv-board-2x-armed">${tvIcon("zap")}<span>2x جاهزة!</span></span>` : ""}
              ${
                recentAward
                  ? `<span class="ttv-board-mini-award">${tvIcon("sparkles")}<span>+${Number(recentAward.points) || 200} لـ ${escapeHtml(recentAward.team === "B" ? teamNames.B : teamNames.A)}</span></span>`
                  : ""
              }
            </div>

            <div class="ttv-board-team-card is-team-b${activeTeam === 2 ? " is-active-turn" : ""}">
              <div class="ttv-board-team-info">
                <div class="ttv-board-team-name-row">
                  <span class="ttv-board-team-label">${tvTeamDot("B")}${escapeHtml(teamNames.B || "الفريق الثاني")}</span>
                  ${activeTeam === 2 ? `<span class="ttv-turn-now-badge">${tvIcon("target")}<span>الدور الآن</span></span>` : ""}
                </div>
                <div class="ttv-board-lifelines-row">
                  <span class="ttv-life-pill${t2Life.double2x === false ? " is-used" : ""}"><span>2x</span>${tvIcon("zap")}</span>
                  <span class="ttv-life-pill${t2Life.swapQuestion === false ? " is-used" : ""}"><span>تبديل</span>${tvIcon("repeat")}</span>
                </div>
              </div>
              <strong class="ttv-board-team-score">${Number(teamScores.B) || 0}</strong>
            </div>
          </section>

          <section id="ttv-cultural-board-grid" class="ttv-cultural-board-grid" style="grid-template-columns: repeat(${colsCount}, minmax(0, 1fr));">
            ${cols
              .map((col, cIdx) => {
                const tiles = Array.isArray(col.tiles) ? col.tiles : [];
                const colRem = tiles.filter((t) => t && !t.used).length;
                const coverSrc = col.coverUrl || "src/assets/brand/default-card-cover.webp";
                return `
                  <div class="ttv-cultural-board-col" data-tv-board-col="${cIdx}" data-category-id="${escapeHtml(col.categoryId)}" style="--col-accent:${escapeHtml(col.color || "#38bdf8")}">
                    <div class="ttv-cultural-cat-card">
                      <img class="ttv-cultural-cat-img" src="${escapeHtml(coverSrc)}" alt="${escapeHtml(col.categoryName)}" loading="eager" decoding="async" />
                      <div class="ttv-cultural-cat-scrim" aria-hidden="true"></div>
                      <span class="ttv-cultural-cat-rem">${colRem}/${tiles.length}</span>
                      <div class="ttv-cultural-cat-caption">
                        <span class="ttv-cultural-cat-ico">${tvResolveIcon(col.categoryIcon, "target")}</span>
                        <strong class="ttv-cultural-cat-name">${escapeHtml(col.categoryName)}</strong>
                      </div>
                    </div>
                    <div class="ttv-cultural-tiles-grid">
                      ${tiles
                        .map((tile, tIdx) => {
                          const pts = Number(tile.points) || 200;
                          const ptsCls = pts >= 600 ? "is-pts-600" : pts >= 400 ? "is-pts-400" : "is-pts-200";
                          const isUsed = Boolean(tile.used);
                          return `
                            <div
                              class="ttv-cultural-tile ${ptsCls}${isUsed ? " is-used" : ""}"
                              data-tv-tile-col="${cIdx}"
                              data-tv-tile-idx="${tIdx}"
                              data-tv-tile-pts="${pts}"
                            >
                              ${isUsed ? `<span class="ttv-tile-done-mark">${tvIcon("check")}</span>` : `<span>${pts}</span>`}
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  </div>
                `;
              })
              .join("")}
          </section>
        </main>
      `;
    }

    _renderTvRoomPlayStageHtml(room) {
      if (room && room.partyGame && room.partyGame.public && room.partyGame.public.gameType) {
        return this._renderTvRoomPartyStageHtml(room, room.partyGame.public);
      }
      const st = (room && room.state) || {};
      const buzzer = (room && room.buzzer) || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };

      // لوحة التحدي الثقافي الكاملة (6 فئات × 6 خانات = 36 سؤالاً)
      if (st.activeGame === "trivia" && st.board && st.board.view === "board") {
        return this._renderTvRoomCulturalBoardHtml(st, teamNames, teamScores);
      }

      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const roomSync = window.TaaleelahTvRoomSync;
      const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
      const memInfo = this._resolveTvMemoryPhase(st, Boolean(st.showAnswer));
      const isMemViewing = Boolean(memInfo.isMemory && memInfo.phase === "viewing");
      const isTimerUnlimited = !isMemViewing && (timer.status === "unlimited" || Number(timer.durationSec) === 0);
      const remSec = isMemViewing
        ? memInfo.remSec
        : isTimerUnlimited
          ? 0
          : timer.status === "running" && Number(timer.endsAtServer) > 0
            ? Math.max(0, Math.ceil((Number(timer.endsAtServer) - nowServer) / 1000))
            : Math.max(0, Number(timer.remainingSec ?? timer.durationSec) || 0);

      const hasWinner = Boolean(buzzer.locked && buzzer.winnerId);
      const buzzerTeamName = buzzer.winnerTeam === "B" ? teamNames.B : teamNames.A;
      const reactionMs =
        hasWinner && Number(buzzer.pressedAtServer) && Number(buzzer.openedAtServer)
          ? Math.max(1, Math.round(Number(buzzer.pressedAtServer) - Number(buzzer.openedAtServer)))
          : null;
      const recentAward =
        st.lastAward && Date.now() - Number(st.lastAward.ts || 0) < 9000 ? st.lastAward : null;

      const isBoardQ = Boolean(st.activeGame === "trivia" && st.board && st.board.view === "question");
      const activeTeam = isBoardQ ? (Number(st.board.activeTeam) === 2 ? 2 : 1) : 0;
      const mediaHtml = this._renderTriviaQuestionMediaHtml(st, Boolean(st.showAnswer));
      const tvRoomSplit =
        window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.splitVisualQuestionCaption === "function"
          ? window.AlMaidanSmartImage.splitVisualQuestionCaption(st, { categoryId: st.categoryId, categoryName: st.categoryName })
          : { cleanQuestion: String(st.questionText || "").trim(), mergedHint: String(st.hintText || "").trim() };
      const cleanTvQText = isMemViewing ? "" : tvRoomSplit.cleanQuestion || String(st.questionText || "").trim();
      const effectiveTvHintText = tvRoomSplit.mergedHint || String(st.hintText || "").trim();
      const qLen = cleanTvQText.length;
      const qSizeClass = mediaHtml
        ? " is-with-media"
        : qLen > 140
          ? " is-long-text"
          : qLen > 85
            ? " is-medium-text"
            : "";

      const timerLabelHtml = isMemViewing
        ? `${tvIcon("eye")}<span>معاينة المشهد</span>`
        : timer.awaitingVideoReady
          ? `${tvIcon("clapperboard")}<span>تجهيز الفيديو...</span>`
          : isTimerUnlimited
            ? "∞ بدون مؤقت"
            : timer.status === "paused"
              ? `${tvIcon("pause")}<span>متوقف</span>`
              : `${tvIcon("timer")}<span>المؤقت</span>`;
      const memPct = isMemViewing && memInfo.totalSec > 0
        ? Math.max(0, Math.min(100, Math.round((memInfo.remSec / memInfo.totalSec) * 100)))
        : 0;

      return `
        <main class="ttv-room-play-stage${isBoardQ ? " is-board-question-stage" : ""}">
          <section class="ttv-room-scores-bar">
            <div id="ttv-room-team-card-a" class="ttv-room-team-card is-team-a${activeTeam === 1 ? " is-active-turn" : ""}">
              <span id="ttv-room-team-label-a" class="ttv-room-team-label">${tvTeamDot("A")}${escapeHtml(teamNames.A || "الفريق الأول")}${activeTeam === 1 ? ` <em class="ttv-turn-now-inline">${tvIcon("target")}<span>الدور</span></em>` : ""}</span>
              <strong id="ttv-room-score-a" class="ttv-room-team-score">${Number(teamScores.A) || 0}</strong>
            </div>

            <div class="ttv-room-timer-box${isMemViewing ? " is-memory-preview" : ""}">
              <span id="ttv-room-timer-label">${timerLabelHtml}</span>
              <strong id="ttv-room-timer-val" class="${!isTimerUnlimited && remSec > 0 && remSec <= (isMemViewing ? 3 : 8) ? "is-urgent" : ""}">${isTimerUnlimited ? "∞" : formatTimerClock(remSec)}</strong>
            </div>

            <div id="ttv-room-team-card-b" class="ttv-room-team-card is-team-b${activeTeam === 2 ? " is-active-turn" : ""}">
              <span id="ttv-room-team-label-b" class="ttv-room-team-label">${tvTeamDot("B")}${escapeHtml(teamNames.B || "الفريق الثاني")}${activeTeam === 2 ? ` <em class="ttv-turn-now-inline">${tvIcon("target")}<span>الدور</span></em>` : ""}</span>
              <strong id="ttv-room-score-b" class="ttv-room-team-score">${Number(teamScores.B) || 0}</strong>
            </div>
          </section>

          <section id="ttv-room-q-panel" class="ttv-room-q-panel${mediaHtml ? " has-media" : ""}${isMemViewing ? " is-memory-preview-phase" : ""}" data-question-category="${escapeHtml(st.categoryId || "")}" data-question-points="${Number(st.questionPoints) || 200}">
            <div class="ttv-room-q-meta">
              <span id="ttv-room-q-cat-badge" class="ttv-room-q-badge">${tvResolveIcon(st.categoryIcon, "target")}<span>${escapeHtml(st.categoryName || st.activeGameName || "التحدي")}</span></span>
              <span id="ttv-room-q-pts-badge" class="ttv-room-q-badge is-gold">${isBoardQ ? `${Number(st.questionPoints) || 200} نقطة${st.doubleActive ? ` • ${tvIcon("zap")} 2x` : ""}` : `السؤال ${(Number(st.questionIndex) || 0) + 1} • ${Number(st.questionPoints) || 200} نقطة`}</span>
              <span id="ttv-room-buzzer-badge" class="ttv-room-q-badge${!isMemViewing && buzzer.open && !buzzer.locked ? " is-buzzer-open" : ""}">
                ${isMemViewing ? `${tvIcon("eye")}<span>وقت المعاينة — الجرس مقفل</span>` : hasWinner ? `${tvIcon("bell")}<span>الفائز بالجرس: ${escapeHtml(buzzer.winnerName || "")}</span>` : buzzer.open ? `${tvIcon("bell")}<span>الجرس مفتوح الآن!</span>` : `${tvIcon("lock")}<span>الجرس مغلق</span>`}
              </span>
              ${!isMemViewing && cleanTvQText ? this._renderQuestionReplayButtonHtml(cleanTvQText) : ""}
            </div>

            <div id="ttv-room-award-slot">${
              recentAward
                ? `<div class="ttv-room-award-toast">${tvIcon("sparkles")}<span>+${Number(recentAward.points) || 200} نقطة لـ «${escapeHtml(recentAward.team === "B" ? teamNames.B : teamNames.A)}» (${escapeHtml(recentAward.playerName || "")})</span></div>`
                : ""
            }</div>

            <div class="ttv-room-q-content${mediaHtml ? " has-media" : ""}">
              ${
                isMemViewing
                  ? `
                    <div id="ttv-room-memory-wait" class="ttv-memory-wait-banner">
                      <div class="ttv-memory-wait-top">
                        <span>${tvIcon("eye")}<span>ركّز في تفاصيل الصورة جيداً... سيظهر السؤال بعد انتهاء المعاينة</span></span>
                        <strong class="ttv-memory-wait-secs"><span id="ttv-memory-preview-secs">${memInfo.remSec}</span> ث</strong>
                      </div>
                      <div class="ttv-memory-preview-track" aria-hidden="true">
                        <div id="ttv-memory-preview-fill" class="ttv-memory-preview-fill" style="width:${memPct}%"></div>
                      </div>
                    </div>
                  `
                  : `<h1 id="ttv-room-q-headline" class="ttv-room-q-headline${qSizeClass}">${escapeHtml(cleanTvQText || "استعد للسؤال...")}</h1>`
              }
              ${mediaHtml}
            </div>

            <div id="ttv-room-buzzer-slot">${
              !isMemViewing && hasWinner
                ? (() => {
                    const buzzPlayer = buzzer.winnerId && room && room.players ? room.players[buzzer.winnerId] : null;
                    const buzzTitle = tvSanitizePlayerTitle((buzzPlayer && buzzPlayer.title) || "");
                    const buzzTitleMeta = tvGetPlayerTitleMeta(buzzTitle);
                    return `
                  <div class="ttv-room-buzzer-spotlight is-team-${buzzer.winnerTeam === "B" ? "b" : "a"}" role="alert">
                    <span class="ttv-buzz-bell">${tvIcon("bell")}</span>
                    <strong>${escapeHtml(buzzer.winnerName || "لاعب")}</strong>
                    ${
                      buzzTitle
                        ? `<span class="ttv-buzz-title-pill${buzzTitleMeta.isEarned ? " is-earned" : ""}">${tvIcon(buzzTitleMeta.icon || "award", "ttv-title-badge-ico")}<span>${escapeHtml(buzzTitle)}</span></span>`
                        : ""
                    }
                    <span>• ${tvTeamDot(buzzer.winnerTeam)} ${escapeHtml(buzzerTeamName || "")}${reactionMs ? ` • ${tvIcon("timer")} ${reactionMs}ms` : ""}</span>
                  </div>
                `;
                  })()
                : ""
            }</div>

            <div id="ttv-room-hint-slot">${
              !isMemViewing && st.showHint && effectiveTvHintText
                ? `<div class="ttv-room-hint-banner">${tvIcon("lightbulb")}<span>تلميح: ${escapeHtml(effectiveTvHintText)}</span></div>`
                : ""
            }</div>

            <div id="ttv-room-answer-slot">${
              !isMemViewing && st.showAnswer && st.answerText
                ? (() => {
                    const roomVarTeam = hasWinner
                      ? buzzerTeamName || ""
                      : activeTeam === 2
                        ? teamNames.B || ""
                        : teamNames.A || "";
                    const roomVarHtml = this._renderTvAiVarInnerHtml({
                      revealed: true,
                      questionKey: `tvRoom::${st.questionId || st.questionIndex || ""}::${cleanTvQText || ""}::${st.answerText}`,
                      question: cleanTvQText || st.questionText || "",
                      officialAnswer: st.answerText || "",
                      teamName: roomVarTeam,
                      categoryName: st.categoryName || ""
                    });
                    return `
                  <div class="ttv-room-answer-banner" data-answer-sig="${escapeHtml(st.answerText)}">
                    <span>${tvIcon("check-circle")}<span>الإجابة الصحيحة</span></span>
                    <strong>${escapeHtml(st.answerText)}</strong>
                    ${st.explanationText ? `<small class="ttv-room-answer-expl">${escapeHtml(st.explanationText)}</small>` : ""}
                    ${roomVarHtml ? `<div id="ttv-ai-var-mount" class="ttv-ai-var-mount">${roomVarHtml}</div>` : ""}
                  </div>
                `;
                  })()
                : (this._syncTvAiVarContext({ revealed: false }), "")
            }</div>
          </section>
        </main>
      `;
    }

    _renderTvRoomEndedStageHtml(room) {
      const gen = window.TaaleelahTvRecapCard;
      const summary = gen ? gen.computeRecapSummary(room, this.code) : null;
      const st = (room && room.state) || {};
      const teamNames = (summary && summary.teamNames) || st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const scoreA = summary ? summary.scoreA : Number(st.teamScores && st.teamScores.A) || 0;
      const scoreB = summary ? summary.scoreB : Number(st.teamScores && st.teamScores.B) || 0;
      const isDraw = scoreA === scoreB;
      const winTeam = scoreA > scoreB ? "A" : "B";
      const awards = (summary && summary.awards) || [];
      const joinUrl = this.joinUrl || (this.code ? `https://meedanplay.app/?join=${this.code}` : "");
      const miniQr = joinUrl ? this._getQrSvg(joinUrl, 132) : "";

      return `
        <main class="ttv-room-recap-stage">
          <section class="ttv-recap-left-col">
            <div class="ttv-recap-podium-head">
              <span class="ttv-recap-trophy-lg">${tvIcon("trophy", "ttv-trophy-svg")}</span>
              <div>
                <div class="ttv-phase-pill">منصة التتويج • تعليلة TV</div>
                <h1 class="ttv-recap-headline">
                  ${
                    summary && summary.partyHeadline
                      ? escapeHtml(summary.partyHeadline)
                      : isDraw
                        ? `${tvIcon("handshake")}<span>تعادل رائع بين الفريقين!</span>`
                        : `مبروك الفوز لـ «${escapeHtml(winTeam === "A" ? teamNames.A : teamNames.B)}»!`
                  }
                </h1>
              </div>
            </div>

            ${
              summary && summary.isIndividualMode && Array.isArray(summary.individualRanking) && summary.individualRanking.length > 0
                ? `
                  <div id="ttv-recap-individual-podium" class="ttv-recap-individual-podium">
                    ${summary.individualRanking
                      .slice(0, 6)
                      .map((pl, idx) => {
                        return `
                          <div class="ttv-winner-card ttv-indiv-podium-card${idx === 0 ? " is-champ" : ""}">
                            <span>${tvRankBadge(idx)}<span>${escapeHtml(pl.name)}</span></span>
                            <strong>${pl.score}</strong>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
                : `
                  <div class="ttv-recap-scores-row">
                    <div class="ttv-winner-card is-team-0${!isDraw && winTeam === "A" ? " is-champ" : ""}">
                      <span>${tvTeamDot("A")}${escapeHtml(teamNames.A)}</span>
                      <strong>${scoreA}</strong>
                    </div>
                    <div class="ttv-winner-card is-team-1${!isDraw && winTeam === "B" ? " is-champ" : ""}">
                      <span>${tvTeamDot("B")}${escapeHtml(teamNames.B)}</span>
                      <strong>${scoreB}</strong>
                    </div>
                  </div>
                `
            }

            ${
              awards.length > 0
                ? `
                  <div class="ttv-recap-awards-grid">
                    ${awards
                      .map(
                        (aw) => `
                      <div class="ttv-recap-award-card" style="--aw-accent:${escapeHtml(aw.accent)}">
                        <span class="ttv-recap-award-ico">${tvResolveIcon(aw.icon, "award", "ttv-award-svg")}</span>
                        <div class="ttv-recap-award-copy">
                          <span class="ttv-recap-award-lbl">${escapeHtml(aw.title)}</span>
                          <strong>${escapeHtml(aw.winner)}</strong>
                          <small>${escapeHtml(aw.detail)}</small>
                        </div>
                      </div>
                    `
                      )
                      .join("")}
                  </div>
                `
                : ""
            }

            <div class="ttv-recap-actions-row">
              <button
                type="button"
                id="ttv-btn-download-recap"
                class="ttv-dpad-btn ttv-primary-action-btn"
                data-tv-focusable="true"
                data-tv-focus-id="download-recap"
              >
                ${tvIcon("camera")}<span>تحميل بطاقة الستوري (9:16)</span>
              </button>
              <button
                type="button"
                id="ttv-btn-recap-new-room"
                class="ttv-dpad-btn ttv-secondary-action-btn"
                data-tv-focusable="true"
                data-tv-focus-id="recap-new-room"
              >
                ${tvIcon("refresh-cw")}<span>غرفة جديدة</span>
              </button>
            </div>
          </section>

          <aside class="ttv-recap-right-col">
            <div class="ttv-recap-story-frame">
              <img
                id="ttv-recap-preview-img"
                class="ttv-recap-story-img"
                alt="بطاقة التتويج 9:16"
                src="${this._tvRecapDataUrl || ""}"
                ${this._tvRecapDataUrl ? "" : "hidden"}
              />
              ${!this._tvRecapDataUrl ? `<div class="ttv-recap-story-loading">${tvIcon("sparkles")}<span>جاري رسم بطاقة 9:16...</span></div>` : ""}
            </div>
            ${
              miniQr
                ? `<div class="ttv-recap-mini-qr">
                    <div class="ttv-recap-mini-qr-svg">${miniQr}</div>
                    <div class="ttv-recap-mini-qr-txt">
                      <strong>${tvIcon("smartphone")}<span>شاركها في الستوري!</span></strong>
                      <span>امسح الرمز لحفظ البطاقة على جوالك فوراً</span>
                    </div>
                  </div>`
                : ""
            }
          </aside>
        </main>
      `;
    }

    _ensureRootMounts() {
      if (!this.root) return;
      if (!this._stageMountEl || !this.root.contains(this._stageMountEl)) {
        this._stageMountEl = document.createElement("div");
        this._stageMountEl.id = "ttv-stage-mount";
        this._stageMountEl.className = "ttv-stage-mount";
        this.root.appendChild(this._stageMountEl);
      }
      if (!this._reactionsLayerEl || !document.body.contains(this._reactionsLayerEl)) {
        this._reactionsLayerEl = document.createElement("div");
        this._reactionsLayerEl.id = "ttv-reactions-layer";
        this._reactionsLayerEl.className = "tv-reactions-layer ttv-reactions-layer";
        this._reactionsLayerEl.setAttribute("aria-live", "polite");
        this._reactionsLayerEl.setAttribute("aria-label", "التفاعلات الحية");
        // نلحق طبقة التفاعلات مباشرةً بـ body بأعلى z-index خارج حاوية المسرح لضمان بقائها فوق جميع الألعاب وعدم مسحها عند إعادة الرسم
        document.body.appendChild(this._reactionsLayerEl);
      }
    }

    _computeActiveQuestionMediaKey() {
      if (this.keypadOpen) return "";
      if (this.tvMode === "tvRoom") {
        const room = this.tvRoom;
        if (!room || !room.meta || room.meta.status !== "playing") return "";
        if (room.partyGame && room.partyGame.public && room.partyGame.public.gameType) return "";
        const st = room.state || {};
        if (st.activeGame === "trivia" && st.board && st.board.view === "board") return "";
        const memSig = this._resolveTvMemoryPhase(st, Boolean(st.showAnswer));
        const mediaSig = [
          st.visualType || "normal",
          memSig.isMemory ? `mem:${memSig.phase || "none"}` : "",
          st.questionImage || "",
          st.videoType || "",
          st.videoId || "",
          st.videoUrl || "",
          st.startTime || 0,
          st.endTime || "",
          Array.isArray(st.images) ? st.images.length : 0
        ].join("|");
        return `tvRoom::${st.questionId || st.questionText || ""}::${mediaSig}`;
      }
      const s = this.session || {};
      const ds = s.displayState || {};
      if (s.gameId === "trivia" && (ds.screen === "question" || ds.screen === "reveal")) {
        const p = ds.payload || {};
        const qv = p.questionView || p.currentQuestion || p;
        const vt = String((qv && (qv.visualType || qv.type)) || "normal").trim().toLowerCase();
        const vs = qv && (qv.videoScene || (vt === "video" ? qv : null));
        if (vt === "video" && vs && (vs.videoId || vs.videoUrl)) {
          return `legacyVideo::${qv.questionId || qv.id || ""}::${vs.videoType || ""}|${vs.videoId || ""}|${vs.videoUrl || ""}|${vs.startTime || 0}|${vs.endTime || ""}`;
        }
      }
      return "";
    }

    _patchActiveTvRoomQuestionDom(room) {
      if (!room) return false;
      const panel = document.getElementById("ttv-room-q-panel");
      if (!panel) return false;

      const st = room.state || {};
      const buzzer = room.buzzer || {};
      const teamNames = st.teamNames || { A: "الفريق الأول", B: "الفريق الثاني" };
      const teamScores = st.teamScores || { A: 0, B: 0 };
      const isBoardQ = Boolean(st.activeGame === "trivia" && st.board && st.board.view === "question");
      const activeTeam = isBoardQ ? (Number(st.board.activeTeam) === 2 ? 2 : 1) : 0;

      // 1) Topbar audience & sound controls
      const allParticipants = this._getTvRoomPlayersList(room);
      const audienceCount = allParticipants.filter((p) => p.role === "audience" && p.online !== false).length;
      const audPill = document.getElementById("ttv-audience-pill");
      if (audPill) audPill.innerHTML = `${tvIcon("users")}<span>الجمهور:</span><strong>${audienceCount}</strong>`;
      const themeBtn = document.getElementById("ttv-btn-theme-cycle");
      if (themeBtn) themeBtn.addEventListener("click", () => this.cycleTvTheme());

      const soundBtn = document.getElementById("ttv-btn-sound-toggle");
      if (soundBtn) {
        soundBtn.classList.toggle("is-sound-on", Boolean(this.soundEnabled));
        soundBtn.innerHTML = `${tvIcon(this.soundEnabled ? "volume-2" : "volume-x")}<span>${this.soundEnabled ? "الصوت مفعّل" : "الصوت مكتوم"}</span>`;
      }
      this._updateTvVoiceHostButtonState();

      // 2) Scores & active turn
      const scoreA = document.getElementById("ttv-room-score-a");
      const scoreB = document.getElementById("ttv-room-score-b");
      if (scoreA) scoreA.textContent = String(Number(teamScores.A) || 0);
      if (scoreB) scoreB.textContent = String(Number(teamScores.B) || 0);
      const cardA = document.getElementById("ttv-room-team-card-a");
      const cardB = document.getElementById("ttv-room-team-card-b");
      if (cardA) cardA.classList.toggle("is-active-turn", activeTeam === 1);
      if (cardB) cardB.classList.toggle("is-active-turn", activeTeam === 2);
      const lblA = document.getElementById("ttv-room-team-label-a");
      const lblB = document.getElementById("ttv-room-team-label-b");
      if (lblA) lblA.innerHTML = `${tvTeamDot("A")}${escapeHtml(teamNames.A || "الفريق الأول")}${activeTeam === 1 ? ` <em class="ttv-turn-now-inline">${tvIcon("target")}<span>الدور</span></em>` : ""}`;
      if (lblB) lblB.innerHTML = `${tvTeamDot("B")}${escapeHtml(teamNames.B || "الفريق الثاني")}${activeTeam === 2 ? ` <em class="ttv-turn-now-inline">${tvIcon("target")}<span>الدور</span></em>` : ""}`;

      // 3) Timer label & clock (without touching video/image DOM)
      const timer = st.timer || { status: "idle", durationSec: 30, remainingSec: 30 };
      const roomSync = window.TaaleelahTvRoomSync;
      const nowServer = roomSync ? roomSync.getServerNow() : Date.now();
      const memInfo = this._resolveTvMemoryPhase(st, Boolean(st.showAnswer));
      const isMemViewing = Boolean(memInfo.isMemory && memInfo.phase === "viewing");
      const isTimerUnlimited = !isMemViewing && (timer.status === "unlimited" || Number(timer.durationSec) === 0);
      const remSec = isMemViewing
        ? memInfo.remSec
        : isTimerUnlimited
          ? 0
          : timer.status === "running" && Number(timer.endsAtServer) > 0
            ? Math.max(0, Math.ceil((Number(timer.endsAtServer) - nowServer) / 1000))
            : Math.max(0, Number(timer.remainingSec ?? timer.durationSec) || 0);
      const timerLbl = document.getElementById("ttv-room-timer-label");
      if (timerLbl) {
        timerLbl.innerHTML = isMemViewing
          ? `${tvIcon("eye")}<span>معاينة المشهد</span>`
          : timer.awaitingVideoReady
            ? `${tvIcon("clapperboard")}<span>تجهيز الفيديو...</span>`
            : isTimerUnlimited
              ? "∞ بدون مؤقت"
              : timer.status === "paused"
                ? `${tvIcon("pause")}<span>متوقف</span>`
                : `${tvIcon("timer")}<span>المؤقت</span>`;
      }
      const timerVal = document.getElementById("ttv-room-timer-val");
      if (timerVal) {
        timerVal.textContent = isTimerUnlimited ? "∞" : formatTimerClock(remSec);
        timerVal.classList.toggle("is-urgent", !isTimerUnlimited && remSec > 0 && remSec <= (isMemViewing ? 3 : 8));
      }

      // 4) Points badge, buzzer badge, buzzer spotlight, award toast, hint, answer
      const ptsBadge = document.getElementById("ttv-room-q-pts-badge");
      if (ptsBadge) {
        ptsBadge.innerHTML = isBoardQ
          ? `${Number(st.questionPoints) || 200} نقطة${st.doubleActive ? ` • ${tvIcon("zap")} 2x` : ""}`
          : `السؤال ${(Number(st.questionIndex) || 0) + 1} • ${Number(st.questionPoints) || 200} نقطة`;
      }

      const hasWinner = Boolean(buzzer.locked && buzzer.winnerId);
      const buzzerTeamName = buzzer.winnerTeam === "B" ? teamNames.B : teamNames.A;
      const reactionMs =
        hasWinner && Number(buzzer.pressedAtServer) && Number(buzzer.openedAtServer)
          ? Math.max(1, Math.round(Number(buzzer.pressedAtServer) - Number(buzzer.openedAtServer)))
          : null;

      const buzzerBadge = document.getElementById("ttv-room-buzzer-badge");
      if (buzzerBadge) {
        buzzerBadge.classList.toggle("is-buzzer-open", Boolean(buzzer.open && !buzzer.locked));
        buzzerBadge.innerHTML = hasWinner
          ? `${tvIcon("bell")}<span>الفائز بالجرس: ${escapeHtml(buzzer.winnerName || "")}</span>`
          : buzzer.open
            ? `${tvIcon("bell")}<span>الجرس مفتوح الآن!</span>`
            : `${tvIcon("lock")}<span>الجرس مغلق</span>`;
      }

      const buzzerSlot = document.getElementById("ttv-room-buzzer-slot");
      if (buzzerSlot) {
        const buzzPlayer = hasWinner && buzzer.winnerId && room && room.players ? room.players[buzzer.winnerId] : null;
        const buzzTitle = tvSanitizePlayerTitle((buzzPlayer && buzzPlayer.title) || "");
        const buzzTitleMeta = tvGetPlayerTitleMeta(buzzTitle);
        const buzzTitleHtml = buzzTitle
          ? `<span class="ttv-buzz-title-pill${buzzTitleMeta.isEarned ? " is-earned" : ""}">${tvIcon(buzzTitleMeta.icon || "award", "ttv-title-badge-ico")}<span>${escapeHtml(buzzTitle)}</span></span>`
          : "";
        const nextBuzzHtml = hasWinner
          ? `<div class="ttv-room-buzzer-spotlight is-team-${buzzer.winnerTeam === "B" ? "b" : "a"}" role="alert"><span class="ttv-buzz-bell">${tvIcon("bell")}</span><strong>${escapeHtml(buzzer.winnerName || "لاعب")}</strong>${buzzTitleHtml}<span>• ${tvTeamDot(buzzer.winnerTeam)} ${escapeHtml(buzzerTeamName || "")}${reactionMs ? ` • ${tvIcon("timer")} ${reactionMs}ms` : ""}</span></div>`
          : "";
        if (buzzerSlot.innerHTML !== nextBuzzHtml) buzzerSlot.innerHTML = nextBuzzHtml;
      }

      const recentAward = st.lastAward && Date.now() - Number(st.lastAward.ts || 0) < 9000 ? st.lastAward : null;
      const awardSlot = document.getElementById("ttv-room-award-slot");
      if (awardSlot) {
        const nextAwardHtml = recentAward
          ? `<div class="ttv-room-award-toast">${tvIcon("sparkles")}<span>+${Number(recentAward.points) || 200} نقطة لـ «${escapeHtml(recentAward.team === "B" ? teamNames.B : teamNames.A)}» (${escapeHtml(recentAward.playerName || "")})</span></div>`
          : "";
        if (awardSlot.innerHTML !== nextAwardHtml) awardSlot.innerHTML = nextAwardHtml;
      }

      const hintSlot = document.getElementById("ttv-room-hint-slot");
      if (hintSlot) {
        const patchSplit =
          window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.splitVisualQuestionCaption === "function"
            ? window.AlMaidanSmartImage.splitVisualQuestionCaption(st, { categoryId: st.categoryId, categoryName: st.categoryName })
            : { mergedHint: String(st.hintText || "").trim() };
        const effHint = patchSplit.mergedHint || String(st.hintText || "").trim();
        const nextHintHtml = !isMemViewing && st.showHint && effHint
          ? `<div class="ttv-room-hint-banner">${tvIcon("lightbulb")}<span>تلميح: ${escapeHtml(effHint)}</span></div>`
          : "";
        if (hintSlot.innerHTML !== nextHintHtml) hintSlot.innerHTML = nextHintHtml;
      }

      const answerSlot = document.getElementById("ttv-room-answer-slot");
      if (answerSlot) {
        if (!isMemViewing && st.showAnswer && st.answerText) {
          const patchCleanQ =
            (document.getElementById("ttv-room-q-headline") &&
              String(document.getElementById("ttv-room-q-headline").textContent || "").trim()) ||
            String(st.questionText || "").trim();
          const roomVarTeam = hasWinner
            ? buzzerTeamName || ""
            : activeTeam === 2
              ? teamNames.B || ""
              : teamNames.A || "";
          const existingBanner = answerSlot.querySelector(".ttv-room-answer-banner");
          const sameBanner = existingBanner && existingBanner.getAttribute("data-answer-sig") === String(st.answerText);
          if (!sameBanner) {
            const roomVarHtml = this._renderTvAiVarInnerHtml({
              revealed: true,
              questionKey: `tvRoom::${st.questionId || st.questionIndex || ""}::${patchCleanQ}::${st.answerText}`,
              question: patchCleanQ,
              officialAnswer: st.answerText || "",
              teamName: roomVarTeam,
              categoryName: st.categoryName || ""
            });
            answerSlot.innerHTML = `<div class="ttv-room-answer-banner" data-answer-sig="${escapeHtml(st.answerText)}"><span>${tvIcon("check-circle")}<span>الإجابة الصحيحة</span></span><strong>${escapeHtml(st.answerText)}</strong>${st.explanationText ? `<small class="ttv-room-answer-expl">${escapeHtml(st.explanationText)}</small>` : ""}${roomVarHtml ? `<div id="ttv-ai-var-mount" class="ttv-ai-var-mount">${roomVarHtml}</div>` : ""}</div>`;
            this._bindTvAiVarEvents();
          }
        } else if (answerSlot.innerHTML !== "") {
          this._syncTvAiVarContext({ revealed: false });
          answerSlot.innerHTML = "";
        }
      }

      // 5) تحديث مؤثر الصورة (blur/zoom/invert/silhouette) عند إظهار الإجابة بدون إعادة إنشاء الوسائط
      const qImg = panel.querySelector("img.ttv-question-img");
      if (qImg && st.visualType !== "video") {
        const mediaBox = qImg.closest(".ttv-media-box");
        const isRevealed = Boolean(st.showAnswer);
        if (isRevealed) {
          qImg.style.filter = "none";
          qImg.style.transform = "scale(1)";
          if (mediaBox) mediaBox.classList.add("is-fx-cleared");
          const ansUrl = st.answerImage ? normalizeMediaUrl(st.answerImage) : "";
          if (ansUrl && qImg.getAttribute("data-orig-src") !== ansUrl) {
            qImg.setAttribute("data-orig-src", ansUrl);
            qImg.dataset.smartRetried = "0";
            qImg.src = ansUrl;
          }
        }
      }

      return true;
    }

    _patchLegacyVideoQuestionDom(s) {
      const slot = document.getElementById("ttv-trivia-video-slot");
      if (!slot || !this._tvVideoDomEl || !slot.contains(this._tvVideoDomEl)) return false;
      const ds = (s && s.displayState) || {};
      const p = ds.payload || {};
      const qv = p.questionView || p.currentQuestion || p;
      const isRevealed = Boolean(ds.screen === "reveal" || qv.answerRevealed || p.answerRevealed);
      const timer = qv.timer || {};
      const isUnlimited = timer.status === "unlimited";
      const totalSec = Math.max(1, Number(timer.totalSeconds || qv.timerMax) || 60);
      const offsetMs =
        window.TaaleelahTvSync && typeof window.TaaleelahTvSync.getServerTimeOffsetMs === "function"
          ? window.TaaleelahTvSync.getServerTimeOffsetMs()
          : 0;
      const remSec = isUnlimited
        ? 0
        : timer.status === "running" && timer.endAtMs
          ? Math.max(0, Math.ceil((Number(timer.endAtMs) - (Date.now() + offsetMs)) / 1000))
          : Math.max(0, Number(timer.remainingSeconds ?? qv.timerRemaining ?? totalSec));
      const pct = isUnlimited ? 100 : Math.max(0, Math.min(100, Math.round((remSec / totalSec) * 100)));

      const numEl = document.getElementById("ttv-trivia-timer-num");
      const fillEl = document.getElementById("ttv-trivia-timer-fill");
      if (numEl) {
        numEl.textContent = isUnlimited ? "∞" : String(remSec);
        numEl.classList.toggle("is-urgent", !isUnlimited && remSec <= 10 && remSec > 0);
      }
      if (fillEl) {
        fillEl.style.width = `${pct}%`;
        fillEl.classList.toggle("is-urgent", !isUnlimited && remSec <= 10 && remSec > 0);
      }

      const textCol = slot.closest(".ttv-trivia-q-body")?.querySelector(".ttv-video-text-col");
      if (textCol) {
        const hints = extractRevealedHints(qv, p);
        const existingHints = textCol.querySelector("#ttv-clues-list");
        const nextHintsHtml =
          hints.length > 0
            ? `<div id="ttv-clues-list" class="ttv-clues-list" aria-live="polite">${hints
                .map(
                  (hintStr, idx) =>
                    `<div class="ttv-clue-card"><span class="ttv-clue-badge">${tvIcon("lightbulb")}<span>تلميح ${idx + 1}</span></span><span class="ttv-clue-text">${escapeHtml(hintStr)}</span></div>`
                )
                .join("")}</div>`
            : "";
        if (nextHintsHtml && !existingHints) {
          textCol.insertAdjacentHTML("beforeend", nextHintsHtml);
        } else if (existingHints && nextHintsHtml && existingHints.outerHTML !== nextHintsHtml) {
          existingHints.outerHTML = nextHintsHtml;
        }
        const existingRev = textCol.querySelector(".ttv-answer-reveal-box");
        if (isRevealed && qv.answerText && !existingRev) {
          const teams = toOrderedList(p.teams || []);
          const activeTurn = Number(p.activeTurn) || 0;
          const activeTeamObj = teams[activeTurn] || teams[0];
          const sideVarHtml = this._renderTvAiVarInnerHtml({
            revealed: true,
            questionKey: `legacy::${qv.questionId || ""}::${qv.questionText || ""}::${qv.answerText}`,
            question: String(qv.questionText || qv.question || "").trim(),
            officialAnswer: String(qv.answerText || "").trim(),
            teamName: (activeTeamObj && activeTeamObj.name) || "",
            categoryName: String(qv.categoryName || "").trim()
          });
          textCol.insertAdjacentHTML(
            "beforeend",
            `<div class="ttv-answer-reveal-box is-side-reveal"><span class="ttv-answer-reveal-tag">${tvIcon("check-circle")}<span>الإجابة الصحيحة</span></span><strong class="ttv-answer-reveal-text">${escapeHtml(qv.answerText)}</strong>${qv.explanationText ? `<p class="ttv-answer-reveal-exp">${escapeHtml(qv.explanationText)}</p>` : ""}${sideVarHtml ? `<div id="ttv-ai-var-mount" class="ttv-ai-var-mount">${sideVarHtml}</div>` : ""}</div>`
          );
          this._bindTvAiVarEvents();
        }
      }
      return true;
    }

    _render() {
      if (!this.root) return;
      this._ensureRootMounts();
      const s = this.session || {};
      const ds = s.displayState || {};
      const status = s.status || "waiting";

      // الحفاظ التام على عنصر الفيديو (iframe / <video>) وصور السؤال بدون إعادة إنشاء عند تحديث العداد أو التفاعلات أو الجرس أو النقاط
      const nextMediaKey = this._computeActiveQuestionMediaKey();
      if (nextMediaKey && nextMediaKey === this._mountedPlayQuestionKey) {
        if (nextMediaKey.startsWith("tvRoom::") && this._patchActiveTvRoomQuestionDom(this.tvRoom)) {
          return;
        }
        if (nextMediaKey.startsWith("legacyVideo::") && this._patchLegacyVideoQuestionDom(s)) {
          return;
        }
      }
      this._mountedPlayQuestionKey = nextMediaKey;

      let contentHtml = "";
      if (this.tvMode === "tvRoom") {
        const room = this.tvRoom || { meta: { status: "lobby" }, players: {}, state: {}, buzzer: {} };
        const roomStatus = (room.meta && room.meta.status) || "lobby";
        if (roomStatus === "playing") {
          contentHtml = this._renderTvRoomPlayStageHtml(room);
        } else if (roomStatus === "ended") {
          contentHtml = this._renderTvRoomEndedStageHtml(room);
        } else {
          contentHtml = this._renderTvRoomLobbyHtml(room);
        }
      } else if (status === "waiting" || status === "ended" || !s.code) {
        contentHtml = this._renderLandingHtml();
      } else if (ds.screen === "lobby" || !s.gameId) {
        contentHtml = this._renderPairedLobbyHtml(s);
      } else if (s.gameId === "audience-challenge") {
        contentHtml = this._renderAudienceChallengeStage(s);
      } else if (s.gameId === "trivia") {
        contentHtml = this._renderTriviaStage(s);
      } else if (s.gameId === "mafia") {
        contentHtml = this._renderMafiaStage(s);
      } else {
        contentHtml = this._renderPairedLobbyHtml(s);
      }

      const themeClass = this._getViewportThemeClass(s);
      const nextHtml = `
        <div class="ttv-viewport-shell${themeClass ? ` ${themeClass}` : ""}">
          <div class="ttv-safe-stage">
            ${this._renderTopBarHtml()}
            ${contentHtml}
          </div>
          ${this._renderKeypadOverlayHtml()}
        </div>
      `;

      if (nextHtml === this._lastRenderedHtml) {
        return;
      }
      this._lastRenderedHtml = nextHtml;
      this._stageMountEl.innerHTML = nextHtml;

      this._bindEvents();
      this._bindTvImageFallbacks();
      this._runTvFeudOdometers();
      this._ensureInitialFocus();
    }

    _bindEvents() {
      const unlockBtn = document.getElementById("ttv-studio-audio-banner");
      if (unlockBtn) {
        unlockBtn.addEventListener("click", () => {
          this.soundEnabled = true;
          if (window.TaaleelahTvAudio) {
            window.TaaleelahTvAudio.setMuted(false);
            window.TaaleelahTvAudio.unlock({ silent: true });
            const pgPub = this.tvRoom && this.tvRoom.partyGame && this.tvRoom.partyGame.public;
            if (pgPub && pgPub.gameType === "audience_challenge" && typeof window.TaaleelahTvAudio.startFeudBgm === "function") {
              window.TaaleelahTvAudio.startFeudBgm();
            }
            if (typeof window.TaaleelahTvAudio.unlockSpeech === "function") {
              window.TaaleelahTvAudio.unlockSpeech({ playTestClip: true });
            }
          }
          if (this.tvMode === "tvRoom" && window.TaaleelahTvRoomSync) {
            window.TaaleelahTvRoomSync.setTvMutedFromTv(false).catch(() => {});
          }
          this._render();
        });
      }

      const testNarratorBtn = document.getElementById("ttv-btn-test-narrator");
      if (testNarratorBtn) {
        testNarratorBtn.addEventListener("click", () => {
          this.soundEnabled = true;
          this.narratorVoiceEnabled = true;
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.testNarrator === "function") {
            window.TaaleelahTvAudio.testNarrator();
          }
          if (this.tvMode === "tvRoom" && window.TaaleelahTvRoomSync) {
            window.TaaleelahTvRoomSync.setTvMutedFromTv(false).catch(() => {});
            if (typeof window.TaaleelahTvRoomSync.setNarratorMutedFromTv === "function") {
              window.TaaleelahTvRoomSync.setNarratorMutedFromTv(false).catch(() => {});
            }
          }
          this._render();
        });
      }

      const downloadRecapBtn = document.getElementById("ttv-btn-download-recap");
      if (downloadRecapBtn) {
        downloadRecapBtn.addEventListener("click", () => {
          if (window.TaaleelahTvRecapCard && this.tvRoom) {
            window.TaaleelahTvRecapCard.shareOrDownloadRecap(this.tvRoom, this.code, { preferDownload: true });
          }
        });
      }

      const recapNewRoomBtn = document.getElementById("ttv-btn-recap-new-room");
      if (recapNewRoomBtn) {
        recapNewRoomBtn.addEventListener("click", () => this._startFreshSession());
      }

      const themeBtn = document.getElementById("ttv-btn-theme-cycle");
      if (themeBtn) themeBtn.addEventListener("click", () => this.cycleTvTheme());

      const soundBtn = document.getElementById("ttv-btn-sound-toggle");
      if (soundBtn) soundBtn.addEventListener("click", () => this.toggleTvSound());

      const voiceHostBtn = document.getElementById("ttv-btn-voice-host-toggle");
      if (voiceHostBtn) voiceHostBtn.addEventListener("click", () => this.toggleTvVoiceHost());
      this._ensureTvVoiceHostStateSubscription();

      this.root.querySelectorAll("[data-ttv-replay-question]").forEach((btn) => {
        btn.addEventListener("click", () => this.replayCurrentTvQuestion());
      });

      this._bindTvAiVarEvents();

      const feudBgmBtn = document.getElementById("ttv-btn-feud-bgm-toggle");
      if (feudBgmBtn) {
        feudBgmBtn.addEventListener("click", () => {
          if (window.TaaleelahTvAudio && typeof window.TaaleelahTvAudio.toggleFeudBgmMute === "function") {
            window.TaaleelahTvAudio.toggleFeudBgmMute();
            this._render();
          }
        });
      }

      const skipFeudIntroBtn = document.getElementById("ttv-btn-skip-feud-intro");
      if (skipFeudIntroBtn) {
        skipFeudIntroBtn.addEventListener("click", () => this._dismissTvFeudIntro(false));
      }

      const narratorBtn = document.getElementById("ttv-btn-narrator-toggle");
      if (narratorBtn) narratorBtn.addEventListener("click", () => this.toggleNarratorVoice());

      const replayNarratorBtn = document.getElementById("ttv-btn-replay-narrator");
      if (replayNarratorBtn) replayNarratorBtn.addEventListener("click", () => this.replayLastNarrator());

      this.root.querySelectorAll("[data-ttv-replay-narrator]").forEach((btn) => {
        btn.addEventListener("click", () => this.replayLastNarrator());
      });

      const openSimBtn = document.getElementById("ttv-btn-open-sim");
      if (openSimBtn) {
        openSimBtn.addEventListener("click", () => {
          this._openAdminSimulator({ forceOpen: false });
        });
      }

      const openKeypadBtn = document.getElementById("ttv-btn-open-keypad");
      if (openKeypadBtn) {
        openKeypadBtn.addEventListener("click", () => {
          this.keypadOpen = true;
          this.keypadError = "";
          this._lastFocusedId = "key-1";
          this._render();
        });
      }

      const refreshBtn = document.getElementById("ttv-btn-refresh-code");
      if (refreshBtn) refreshBtn.addEventListener("click", () => this._startFreshSession());

      const refreshBankBtn = document.getElementById("ttv-btn-refresh-bank");
      if (refreshBankBtn) refreshBankBtn.addEventListener("click", () => this.forceRefreshQuestionBank());

      const newSessionBtn = document.getElementById("ttv-btn-new-session");
      if (newSessionBtn) newSessionBtn.addEventListener("click", () => this._startFreshSession());

      this.root.querySelectorAll("[data-ttv-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.ttvKey;
          if (k === "BACK") {
            this.keypadValue = this.keypadValue.slice(0, -1);
            this.keypadError = "";
            this._render();
          } else if (k === "CLEAR") {
            this.keypadValue = "";
            this.keypadError = "";
            this._render();
          } else if (k === "CLOSE") {
            this.keypadOpen = false;
            this.keypadError = "";
            this._lastFocusedId = "open-keypad";
            this._render();
          } else if (k === "GO") {
            this._attachToRoomCode(this.keypadValue);
          } else if (this.keypadValue.length < 6) {
            this.keypadValue += k;
            this.keypadError = "";
            this._render();
          }
        });
      });

      this.root.querySelectorAll("[data-tv-focusable]").forEach((el) => {
        el.addEventListener("focus", () => {
          this.root.querySelectorAll(".is-tv-focused, .tv-focus").forEach((n) => {
            n.classList.remove("is-tv-focused", "tv-focus");
          });
          el.classList.add("is-tv-focused", "tv-focus");
          this._lastFocusedId = el.id || el.dataset.tvFocusId || "";
        });
      });
    }
  }

  window.TaaleelahTvView = new TaaleelahTvView();
})();
