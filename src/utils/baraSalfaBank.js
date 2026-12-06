/**
 * بنك كلمات لعبة «برا السالفة» المدمج (100% أوفلاين)
 * - 12 فئة عربية/أردنية مألوفة × 28 كلمة ملموسة وواضحة = 336 كلمة دون تكرار
 * - سجل عدم التكرار (bara-salfa-history-v1) في localStorage لكل فئة مع تصفير فئة أو الكل
 * - فئات خاصة (bara-salfa-custom-v1) في localStorage بحد أدنى 8 كلمات لكل فئة
 */
(function () {
  "use strict";

  const HISTORY_STORAGE_KEY = "sj_out_of_loop_played";
  const LEGACY_HISTORY_STORAGE_KEY = "bara-salfa-history-v1";
  const UNDERCOVER_HISTORY_BUCKET = "__undercover_pairs__";
  const CUSTOM_STORAGE_KEY = "bara-salfa-custom-v1";
  const MIN_WORDS_PER_CATEGORY = 8;

  /**
   * 56 زوجاً من الكلمات العربية المتقاربة لطور «الكلمة المزدوجة» (Undercover Mode)
   */
  const UNDERCOVER_PAIRS = Object.freeze([
    // أكلات شعبية ومطاعم
    { id: "uc_01", categoryId: "bs_food", wordA: "منسف", wordB: "مقلوبة" },
    { id: "uc_02", categoryId: "bs_food", wordA: "شاورما", wordB: "فلافل" },
    { id: "uc_03", categoryId: "bs_food", wordA: "كبسة", wordB: "مندي" },
    { id: "uc_04", categoryId: "bs_food", wordA: "بيتزا", wordB: "معكرونة" },
    { id: "uc_05", categoryId: "bs_food", wordA: "حمص", wordB: "متبل" },
    { id: "uc_06", categoryId: "bs_food", wordA: "ورق عنب", wordB: "ملفوف محشي" },
    { id: "uc_07", categoryId: "bs_food", wordA: "برغر", wordB: "هوت دوغ" },
    { id: "uc_08", categoryId: "bs_food", wordA: "مسخن", wordB: "شيش طاووق" },
    { id: "uc_09", categoryId: "bs_food", wordA: "ملوخية", wordB: "بامية" },
    { id: "uc_10", categoryId: "bs_food", wordA: "برياني", wordB: "أوزي" },
    // مشروبات وحلويات
    { id: "uc_11", categoryId: "bs_drinks", wordA: "شاي", wordB: "قهوة" },
    { id: "uc_12", categoryId: "bs_drinks", wordA: "كنافة", wordB: "بقلاوة" },
    { id: "uc_13", categoryId: "bs_drinks", wordA: "كابتشينو", wordB: "لاتيه" },
    { id: "uc_14", categoryId: "bs_drinks", wordA: "قطايف", wordB: "عوامة" },
    { id: "uc_15", categoryId: "bs_drinks", wordA: "بوظة", wordB: "ميلك شيك" },
    { id: "uc_16", categoryId: "bs_drinks", wordA: "عصير برتقال", wordB: "عصير ليمون" },
    { id: "uc_17", categoryId: "bs_drinks", wordA: "بسبوسة", wordB: "معمول" },
    { id: "uc_18", categoryId: "bs_drinks", wordA: "سحلب", wordB: "هوت شوكليت" },
    // حيوانات
    { id: "uc_19", categoryId: "bs_animals", wordA: "أسد", wordB: "نمر" },
    { id: "uc_20", categoryId: "bs_animals", wordA: "ذئب", wordB: "ثعلب" },
    { id: "uc_21", categoryId: "bs_animals", wordA: "دولفين", wordB: "حوت" },
    { id: "uc_22", categoryId: "bs_animals", wordA: "صقر", wordB: "نسر" },
    { id: "uc_23", categoryId: "bs_animals", wordA: "حصان", wordB: "حمار وحشي" },
    { id: "uc_24", categoryId: "bs_animals", wordA: "تمساح", wordB: "سلحفاة" },
    { id: "uc_25", categoryId: "bs_animals", wordA: "دب", wordB: "باندا" },
    // سيارات ومركبات
    { id: "uc_26", categoryId: "bs_vehicles", wordA: "تويوتا", wordB: "هيونداي" },
    { id: "uc_27", categoryId: "bs_vehicles", wordA: "مرسيدس", wordB: "بي إم دبليو" },
    { id: "uc_28", categoryId: "bs_vehicles", wordA: "قطار", wordB: "مترو أنفاق" },
    { id: "uc_29", categoryId: "bs_vehicles", wordA: "طائرة ركاب", wordB: "مروحية" },
    { id: "uc_30", categoryId: "bs_vehicles", wordA: "دراجة هوائية", wordB: "دراجة نارية" },
    { id: "uc_31", categoryId: "bs_vehicles", wordA: "سفينة", wordB: "غواصة" },
    { id: "uc_32", categoryId: "bs_vehicles", wordA: "إسعاف", wordB: "سيارة إطفاء" },
    // مهن ووظائف
    { id: "uc_33", categoryId: "bs_jobs", wordA: "طبيب", wordB: "صيدلاني" },
    { id: "uc_34", categoryId: "bs_jobs", wordA: "مهندس معماري", wordB: "مبرمج" },
    { id: "uc_35", categoryId: "bs_jobs", wordA: "محامي", wordB: "قاضي" },
    { id: "uc_36", categoryId: "bs_jobs", wordA: "مذيع", wordB: "صحفي" },
    { id: "uc_37", categoryId: "bs_jobs", wordA: "نجار", wordB: "حداد" },
    { id: "uc_38", categoryId: "bs_jobs", wordA: "شيف", wordB: "خباز" },
    // دول ومدن
    { id: "uc_39", categoryId: "bs_places_world", wordA: "البتراء", wordB: "الأهرامات" },
    { id: "uc_40", categoryId: "bs_places_world", wordA: "دبي", wordB: "الدوحة" },
    { id: "uc_41", categoryId: "bs_places_world", wordA: "باريس", wordB: "لندن" },
    { id: "uc_42", categoryId: "bs_places_world", wordA: "مدريد", wordB: "برشلونة" },
    { id: "uc_43", categoryId: "bs_places_world", wordA: "عمّان", wordB: "بيروت" },
    // أغراض بيتية
    { id: "uc_44", categoryId: "bs_home", wordA: "مكيف", wordB: "مروحة" },
    { id: "uc_45", categoryId: "bs_home", wordA: "فرن غاز", wordB: "مايكروويف" },
    { id: "uc_46", categoryId: "bs_home", wordA: "وسادة", wordB: "بطانية" },
    { id: "uc_47", categoryId: "bs_home", wordA: "سجادة", wordB: "ستارة" },
    // ملابس وإكسسوارات
    { id: "uc_48", categoryId: "bs_clothes", wordA: "شماغ", wordB: "قبعة" },
    { id: "uc_49", categoryId: "bs_clothes", wordA: "نظارة شمسية", wordB: "نظارة طبية" },
    { id: "uc_50", categoryId: "bs_clothes", wordA: "ساعة يد", wordB: "سوار" },
    // رياضة وألعاب
    { id: "uc_51", categoryId: "bs_sports", wordA: "كرة قدم", wordB: "كرة سلة" },
    { id: "uc_52", categoryId: "bs_sports", wordA: "تنس", wordB: "تنس طاولة" },
    { id: "uc_53", categoryId: "bs_sports", wordA: "ملاكمة", wordB: "مصارعة" },
    { id: "uc_54", categoryId: "bs_sports", wordA: "شطرنج", wordB: "داما" },
    // أماكن ومرافق + تقنية
    { id: "uc_55", categoryId: "bs_public_places", wordA: "مدرسة", wordB: "جامعة" },
    { id: "uc_56", categoryId: "bs_public_places", wordA: "مطعم", wordB: "مقهى" },
    { id: "uc_57", categoryId: "bs_tech", wordA: "واتساب", wordB: "تيليغرام" },
    { id: "uc_58", categoryId: "bs_tech", wordA: "يوتيوب", wordB: "تيك توك" },
    { id: "uc_59", categoryId: "bs_tech", wordA: "إنستغرام", wordB: "سناب شات" },
    { id: "uc_60", categoryId: "bs_tech", wordA: "بلايستيشن", wordB: "إكس بوكس" }
  ]);

  const BUILTIN_CATEGORIES = [
    {
      id: "bs_food",
      name: "أكلات شعبية ومطاعم",
      icon: "🍽️",
      color: "#f59e0b",
      builtin: true,
      words: [
        "منسف", "شاورما", "فلافل", "مقلوبة", "كنافة", "مسخن", "بيتزا",
        "برغر", "مجدرة", "ورق عنب", "ملوخية", "كبسة", "مندي", "حمص",
        "متبل", "فتة", "كبة", "مشاوي", "شيش طاووق", "معكرونة", "لازانيا",
        "سوشي", "برياني", "أوزي", "قلاية بندورة", "كفتة بالطحينية", "فاصوليا", "بامية"
      ]
    },
    {
      id: "bs_drinks",
      name: "مشروبات وحلويات",
      icon: "☕",
      color: "#d97706",
      builtin: true,
      words: [
        "قهوة تركية", "شاي بنعنع", "عصير ليمون ونعنع", "سحلب", "بقلاوة", "قطايف", "كابتشينو",
        "تمر هندي", "عصير مانجو", "عصير رمان", "هوت شوكليت", "آيس كوفي", "كركديه", "قمر الدين",
        "معمول", "عوامة", "بسبوسة", "حلاوة الجبن", "أم علي", "تشيز كيك", "دونات",
        "كرواسون", "بوظة", "شوكولاتة ساخنة", "عصير جزر", "قهوة عربية", "لبن شنينة", "ميلك شيك"
      ]
    },
    {
      id: "bs_animals",
      name: "حيوانات",
      icon: "🦁",
      color: "#10b981",
      builtin: true,
      words: [
        "أسد", "بطريق", "زرافة", "أخطبوط", "جمل", "صقر", "دولفين",
        "قنفذ", "كنغر", "حرباء", "فيل", "نمر", "ذئب", "ثعلب",
        "دب", "باندا", "قرد", "حصان", "غزال", "نسر", "بومة",
        "طاووس", "تمساح", "سلحفاة", "قرش", "حوت", "نعامة", "أرنب"
      ]
    },
    {
      id: "bs_vehicles",
      name: "سيارات ومركبات",
      icon: "🚗",
      color: "#06b6d4",
      builtin: true,
      words: [
        "تويوتا", "مرسيدس", "أودي", "تسلا", "شاحنة", "دراجة نارية", "قطار",
        "مروحية", "قارب", "إسعاف", "بي إم دبليو", "كيا", "هيونداي", "فورد",
        "جيب", "فيراري", "لامبورغيني", "باص", "تاكسي", "دراجة هوائية", "سفينة",
        "غواصة", "طائرة ركاب", "جرافة", "سيارة إطفاء", "سيارة شرطة", "سكوتر كهربائي", "مترو أنفاق"
      ]
    },
    {
      id: "bs_jobs",
      name: "مهن ووظائف",
      icon: "👨‍⚕️",
      color: "#3b82f6",
      builtin: true,
      words: [
        "صيدلاني", "طيار", "مبرمج", "نجار", "شيف", "حكم كرة قدم", "مصور",
        "رائد فضاء", "محامي", "حلاق", "طبيب أسنان", "مهندس معماري", "معلم", "محاسب",
        "ميكانيكي", "كهربائي", "خباز", "سائق تاكسي", "صحفي", "مذيع", "رجل إطفاء",
        "ضابط شرطة", "طبيب بيطري", "خياط", "مصمم جرافيك", "مزارع", "صياد سمك", "مدرب رياضي"
      ]
    },
    {
      id: "bs_places_world",
      name: "دول ومدن",
      icon: "🌍",
      color: "#14b8a6",
      builtin: true,
      words: [
        "الأردن", "البتراء", "العقبة", "القاهرة", "إسطنبول", "باريس", "طوكيو",
        "مكة المكرمة", "دبي", "لندن", "عمّان", "إربد", "الرياض", "جدة",
        "الدوحة", "بيروت", "دمشق", "القدس", "نيويورك", "روما", "مدريد",
        "برشلونة", "برلين", "موسكو", "سيول", "سنغافورة", "ماليزيا", "سويسرا"
      ]
    },
    {
      id: "bs_home",
      name: "أغراض بيتية",
      icon: "🏠",
      color: "#8b5cf6",
      builtin: true,
      words: [
        "مكيف", "مكنسة كهربائية", "ثلاجة", "غسالة", "مكواة", "وسادة", "شاحن",
        "مرآة", "إبريق شاي", "مقلاة", "فرن غاز", "مايكروويف", "خلاط", "غلاية ماء",
        "مروحة", "مدفأة", "بطانية", "سجادة", "ستارة", "ساعة حائط", "مصباح",
        "مكنسة يدوية", "سلة مهملات", "طاولة طعام", "أريكة", "خزانة ملابس", "سكين مطبخ", "طنجرة ضغط"
      ]
    },
    {
      id: "bs_clothes",
      name: "ملابس وإكسسوارات",
      icon: "👔",
      color: "#ec4899",
      builtin: true,
      words: [
        "شماغ", "جاكيت جلد", "ساعة يد", "نظارة شمسية", "حذاء رياضي", "ربطة عنق", "حقيبة ظهر",
        "قميص", "بنطال جينز", "ثوب عربي", "عباءة", "قبعة", "حزام جلد", "خاتم",
        "سوار", "عقد", "وشاح", "قفازات", "جوارب", "معطف شتوي", "بدلة رسمية",
        "حذاء كعب عالٍ", "محفظة نقود", "نظارة طبية", "بيجامة", "هودي", "شبشب", "كاب رياضي"
      ]
    },
    {
      id: "bs_sports",
      name: "رياضة وألعاب",
      icon: "⚽",
      color: "#22c55e",
      builtin: true,
      words: [
        "كرة قدم", "تنس", "سباحة", "شطرنج", "بلوت وطرنيب", "ملاكمة", "بولينغ",
        "رماية", "سباق سيارات", "كرة سلة", "كرة طائرة", "تنس طاولة", "غولف", "جري",
        "رفع أثقال", "مصارعة", "كاراتيه", "تايكوندو", "ركوب خيل", "تزلج على الجليد", "بلياردو",
        "مونوبولي", "أونو", "لودو", "داما", "كيرم", "دومينو", "تسلق جبال"
      ]
    },
    {
      id: "bs_public_places",
      name: "أماكن ومرافق عامة",
      icon: "🏛️",
      color: "#6366f1",
      builtin: true,
      words: [
        "مطار", "مستشفى", "ملعب", "مول", "مكتبة", "صيدلية", "حديقة حيوان",
        "محطة وقود", "سينما", "مخبز", "مدرسة", "جامعة", "مسجد", "بنك",
        "فندق", "مطعم", "مقهى", "متحف", "سوق شعبي", "شاطئ بحر", "منتزه",
        "صالة رياضية", "صالون حلاقة", "مركز شرطة", "محطة قطار", "مدينة ملاهي", "سوبرماركت", "ورشة صيانة"
      ]
    },
    {
      id: "bs_movies",
      name: "أفلام ومسلسلات عربية وعالمية",
      icon: "🎬",
      color: "#ef4444",
      builtin: true,
      words: [
        "الهيبة", "باب الحارة", "مدرسة المشاغبين", "تايتانيك", "سبايدرمان", "باتمان", "توم وجيري",
        "لا كاسا دي بابيل", "مرايا", "بقعة ضوء", "طاش ما طاش", "ضيعة ضايعة", "العيال كبرت", "الأسد الملك",
        "هاري بوتر", "فاست أند فيوريوس", "جون ويك", "أفاتار", "إنترستيلار", "بريكنغ باد", "قيم أوف ثرونز",
        "سكويد قيم", "ناروتو", "ون بيس", "المحقق كونان", "سبونج بوب", "غامبول", "توي ستوري"
      ]
    },
    {
      id: "bs_tech",
      name: "تقنية وتطبيقات",
      icon: "📱",
      color: "#0ea5e9",
      builtin: true,
      words: [
        "واتساب", "يوتيوب", "تيك توك", "خرائط جوجل", "بلايستيشن", "سماعة بلوتوث", "كاميرا",
        "طائرة درون", "ساعة ذكية", "إنستغرام", "سناب شات", "تيليغرام", "سبوتيفاي", "نتفليكس",
        "إكس بوكس", "آيباد", "لابتوب", "راوتر إنترنت", "فلاش ميموري", "طابعة", "ميكروفون",
        "شاشة ذكية", "نظارة واقع افتراضي", "باور بانك", "جوجل كروم", "تشات جي بي تي", "زوم", "أوبر"
      ]
    }
  ];

  function normalizeWordList(rawWords) {
    const arr = Array.isArray(rawWords)
      ? rawWords
      : typeof rawWords === "string"
        ? rawWords.split(/\r?\n/)
        : [];
    const seen = new Set();
    const out = [];
    arr.forEach((w) => {
      if (typeof w !== "string") return;
      const clean = w.trim().replace(/\s+/g, " ").slice(0, 48);
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    });
    return out;
  }

  function safeReadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function safeWriteJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function sanitizeCustomCategory(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 40) : "";
    const words = normalizeWordList(raw.words);
    if (!name || words.length < MIN_WORDS_PER_CATEGORY) return null;
    const id =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim().slice(0, 48)
        : `bs_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const icon = typeof raw.icon === "string" && raw.icon.trim() ? raw.icon.trim().slice(0, 8) : "✨";
    return {
      id,
      name,
      icon,
      color: typeof raw.color === "string" && raw.color.trim() ? raw.color.trim() : "#a855f7",
      builtin: false,
      words
    };
  }

  function loadCustomCategories() {
    const raw = safeReadJSON(CUSTOM_STORAGE_KEY, []);
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const list = [];
    raw.forEach((item) => {
      const clean = sanitizeCustomCategory(item);
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id);
        list.push(clean);
      }
    });
    return list;
  }

  function saveCustomCategories(list) {
    const clean = (Array.isArray(list) ? list : []).map(sanitizeCustomCategory).filter(Boolean);
    safeWriteJSON(CUSTOM_STORAGE_KEY, clean);
    return clean;
  }

  function upsertCustomCategory({ id = "", name, icon = "✨", words }) {
    const cleanName = typeof name === "string" ? name.trim().slice(0, 40) : "";
    const cleanWords = normalizeWordList(words);
    if (!cleanName) {
      return { ok: false, error: "يرجى كتابة اسم الفئة أولاً." };
    }
    if (cleanWords.length < MIN_WORDS_PER_CATEGORY) {
      return {
        ok: false,
        error: `يشترط إدخال ${MIN_WORDS_PER_CATEGORY} كلمات مختلفة على الأقل (المتوفر حالياً: ${cleanWords.length}).`
      };
    }

    const list = loadCustomCategories();
    const cleanIcon = typeof icon === "string" && icon.trim() ? icon.trim().slice(0, 8) : "✨";
    const existingIdx = id ? list.findIndex((c) => c.id === id) : -1;

    let saved;
    if (existingIdx >= 0) {
      saved = { ...list[existingIdx], name: cleanName, icon: cleanIcon, words: cleanWords };
      list[existingIdx] = saved;
    } else {
      saved = {
        id: `bs_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        icon: cleanIcon,
        color: "#a855f7",
        builtin: false,
        words: cleanWords
      };
      list.push(saved);
    }

    saveCustomCategories(list);
    return { ok: true, category: saved };
  }

  function deleteCustomCategory(categoryId) {
    const list = loadCustomCategories().filter((c) => c.id !== categoryId);
    saveCustomCategories(list);
    resetCategoryHistory(categoryId);
    return list;
  }

  function getRawOfficialCategories() {
    return BUILTIN_CATEGORIES.map((c) => ({ ...c, words: c.words.slice() }));
  }

  function sanitizeBsOvKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]/]/g, "_")
      .slice(0, 120);
  }

  function getAllCategories() {
    const platform = window.AlMaidanPlatform;
    const hasCatOv = platform && typeof platform.getAdminCategoryOverride === "function";
    const hasQOv = platform && typeof platform.getAdminQuestionOverride === "function";

    const builtins = [];
    BUILTIN_CATEGORIES.forEach((c) => {
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(c.id) : null;
      if (cOv && cOv.isActive === false) return;
      const qOv = hasQOv ? platform.getAdminQuestionOverride(c.id) : null;
      const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];

      let words = c.words
        .map((w, idx) => {
          const wid = `${c.id}_w_${idx}`;
          if (delMap[wid] || delMap[w] || delMap[sanitizeBsOvKey(w)]) return "";
          const ed = edMap[wid] || edMap[w] || edMap[sanitizeBsOvKey(w)];
          if (ed && typeof ed === "object" && ed.word) return String(ed.word).trim();
          return w;
        })
        .filter(Boolean);

      if (addedList.length > 0) {
        const extraWords = addedList.map((item) =>
          typeof item === "string" ? item : (item && (item.word || item.text || item.answer)) || ""
        );
        words = normalizeWordList([...words, ...extraWords]);
      }

      builtins.push({
        ...c,
        name: (cOv && cOv.name) || c.name,
        icon: (cOv && cOv.icon) || c.icon,
        color: (cOv && cOv.color) || c.color,
        coverPhoto: (cOv && cOv.coverPhoto) || c.coverPhoto || "",
        words
      });
    });

    // إضافة أي فئات جديدة مضافة من الاستوديو الشامل (admin/categoryOverrides بـ gameMode: bara_salfa)
    if (platform && typeof platform.getAdminCategoryOverridesMap === "function") {
      const catOvMap = platform.getAdminCategoryOverridesMap() || {};
      const builtinIds = new Set(BUILTIN_CATEGORIES.map((c) => c.id));
      Object.keys(catOvMap).forEach((k) => {
        const ov = catOvMap[k];
        if (!ov || typeof ov !== "object") return;
        const gm = String(ov.gameMode || "").trim().toLowerCase();
        if (gm !== "bara_salfa" && gm !== "out-of-loop") return;
        if (ov.isActive === false || ov.archived === true) return;
        const cid = String(ov.categoryId || k).trim();
        if (!cid || builtinIds.has(cid) || cid === "bs_undercover_pairs") return;
        const qOv = hasQOv ? platform.getAdminQuestionOverride(cid) : null;
        const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
        const words = normalizeWordList(
          addedList.map((item) =>
            typeof item === "string" ? item : (item && (item.word || item.text || item.answer)) || ""
          )
        );
        builtins.push({
          id: cid,
          name: String(ov.name || cid).trim(),
          icon: String(ov.icon || "🕵️").trim(),
          color: String(ov.color || "#a855f7").trim(),
          coverPhoto: String(ov.coverPhoto || "").trim(),
          builtin: true,
          words
        });
      });
    }

    const customs = loadCustomCategories();
    const list = [...builtins, ...customs];
    const byId = new Map(list.map((c) => [c.id, c]));

    const studio = window.AlMaidanAICategoryStudio;
    if (studio && studio.manager) {
      const aiEntries = [
        ...studio.manager.getPublicCategories("bara_salfa"),
        ...studio.manager.getPrivateCategories("bara_salfa")
      ];
      aiEntries.forEach((entry) => {
        if (!entry || !Array.isArray(entry.questions) || entry.questions.length === 0) return;
        const isPrivate = entry.visibility === "private";
        if (!isPrivate && entry.isActive === false) return;
        const words = normalizeWordList(
          entry.questions.map((q) => (typeof q === "string" ? q : (q && (q.word || q.text || q.answer)) || ""))
        );
        if (words.length === 0) return;

        if (entry.actionType === "expand" && entry.targetCategoryId && byId.has(entry.targetCategoryId)) {
          const target = byId.get(entry.targetCategoryId);
          target.words = normalizeWordList([...target.words, ...words]);
        } else if (words.length >= MIN_WORDS_PER_CATEGORY && !byId.has(entry.id)) {
          const isPrivate = entry.visibility === "private";
          const tag = isPrivate ? " (فئتي الخاصة)" : " (مجتمعية)";
          const created = {
            id: entry.id,
            name: `${entry.categoryName || "فئة خاصة"}${tag}`,
            icon: entry.icon || "✨",
            color: entry.color || "#a855f7",
            builtin: false,
            isUserCustom: isPrivate,
            isCommunityPublic: !isPrivate,
            words
          };
          list.push(created);
          byId.set(created.id, created);
        }
      });
    }

    return list;
  }

  function getCategoryById(categoryId) {
    return getAllCategories().find((c) => c.id === categoryId) || null;
  }

  /* =========================================================
     سجل عدم التكرار (sj_out_of_loop_played مع ترحيل تلقائي من bara-salfa-history-v1)
     ========================================================= */
  function loadHistory() {
    let raw = safeReadJSON(HISTORY_STORAGE_KEY, null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      const legacy = safeReadJSON(LEGACY_HISTORY_STORAGE_KEY, null);
      if (legacy && typeof legacy === "object" && !Array.isArray(legacy)) {
        raw = legacy;
        safeWriteJSON(HISTORY_STORAGE_KEY, legacy);
      } else {
        return {};
      }
    }
    const out = {};
    Object.keys(raw).forEach((catId) => {
      if (Array.isArray(raw[catId])) {
        out[catId] = normalizeWordList(raw[catId]);
      }
    });
    return out;
  }

  function saveHistory(historyMap) {
    const clean = historyMap && typeof historyMap === "object" ? historyMap : {};
    safeWriteJSON(HISTORY_STORAGE_KEY, clean);
  }

  function getPlayedWords(categoryId) {
    const hist = loadHistory();
    return Array.isArray(hist[categoryId]) ? hist[categoryId].slice() : [];
  }

  function getCategoryStats(categoryId) {
    const cat = getCategoryById(categoryId);
    if (!cat) return { total: 0, played: 0, remaining: 0 };
    const playedSet = new Set(getPlayedWords(categoryId));
    const played = cat.words.filter((w) => playedSet.has(w)).length;
    return {
      total: cat.words.length,
      played,
      remaining: Math.max(0, cat.words.length - played)
    };
  }

  function getTotalBankStats() {
    const all = getAllCategories();
    let total = 0;
    let played = 0;
    all.forEach((c) => {
      const st = getCategoryStats(c.id);
      total += st.total;
      played += st.played;
    });
    return { total, played, remaining: Math.max(0, total - played) };
  }

  function getUndercoverPairsForCategory(categoryId) {
    if (!categoryId || categoryId === "random") return UNDERCOVER_PAIRS.slice();
    const matched = UNDERCOVER_PAIRS.filter((p) => p.categoryId === categoryId);
    return matched.length > 0 ? matched : [];
  }

  function getUndercoverStats(categoryId = "random") {
    const pool = getUndercoverPairsForCategory(categoryId);
    if (pool.length === 0) {
      // فئة خاصة أو فئة بدون أزواج مسبقة -> نعتمد على إحصاء الفئة نفسها
      return getCategoryStats(categoryId);
    }
    const playedSet = new Set(getPlayedWords(UNDERCOVER_HISTORY_BUCKET));
    const played = pool.filter((p) => playedSet.has(p.id)).length;
    return {
      total: pool.length,
      played,
      remaining: Math.max(0, pool.length - played)
    };
  }

  function markWordPlayed(categoryId, word) {
    if (!categoryId || !word) return;
    const hist = loadHistory();
    const list = Array.isArray(hist[categoryId]) ? hist[categoryId] : [];
    if (!list.includes(word)) {
      list.push(word);
      hist[categoryId] = list;
      saveHistory(hist);
    }
  }

  function resetCategoryHistory(categoryId) {
    const hist = loadHistory();
    let changed = false;
    if (hist[categoryId]) {
      delete hist[categoryId];
      changed = true;
    }
    if (Array.isArray(hist[UNDERCOVER_HISTORY_BUCKET])) {
      const catPairIds = new Set(UNDERCOVER_PAIRS.filter((p) => p.categoryId === categoryId).map((p) => p.id));
      if (catPairIds.size > 0) {
        hist[UNDERCOVER_HISTORY_BUCKET] = hist[UNDERCOVER_HISTORY_BUCKET].filter((id) => !catPairIds.has(id));
        changed = true;
      }
    }
    if (changed) saveHistory(hist);
  }

  function resetUndercoverHistory() {
    const hist = loadHistory();
    if (hist[UNDERCOVER_HISTORY_BUCKET]) {
      delete hist[UNDERCOVER_HISTORY_BUCKET];
      saveHistory(hist);
    }
  }

  function resetAllHistory() {
    saveHistory({});
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * سحب كلمة سرية غير مكررة من الفئة + 7 كلمات مشتتة من نفس الفئة (المجموع 8 خيارات مخلوطة عشوائياً)
   * إذا انتهت كلمات الفئة، يُصفَّر سجلها تلقائياً لبدء دورة جديدة دون توقف.
   */
  function drawWordAndChoices(categoryId, { excludeWord = "" } = {}) {
    const cat = getCategoryById(categoryId);
    if (!cat || !Array.isArray(cat.words) || cat.words.length < MIN_WORDS_PER_CATEGORY) {
      return null;
    }

    let playedSet = new Set(getPlayedWords(cat.id));
    let unplayed = cat.words.filter((w) => !playedSet.has(w) && w !== excludeWord);
    let cycled = false;

    if (unplayed.length === 0) {
      resetCategoryHistory(cat.id);
      playedSet = new Set();
      unplayed = cat.words.filter((w) => w !== excludeWord);
      if (unplayed.length === 0) unplayed = cat.words.slice();
      cycled = true;
    }

    const secretWord = unplayed[Math.floor(Math.random() * unplayed.length)];
    markWordPlayed(cat.id, secretWord);

    const distractorsPool = shuffleArray(cat.words.filter((w) => w !== secretWord));
    const distractors = distractorsPool.slice(0, 7);
    const guessChoices = shuffleArray([secretWord, ...distractors]);

    return {
      category: {
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        builtin: Boolean(cat.builtin)
      },
      secretWord,
      guessChoices,
      cycled
    };
  }

  /**
   * سحب زوج كلمات متقاربة لطور «الكلمة المزدوجة» (Undercover Mode) مع منع التكرار
   * - يدعم الفئة المختارة أو العشوائية من بين 60 زوجاً عربياً متقارباً
   * - يدعم الفئات الخاصة تلقائياً عبر اختيار كلمتين مختلفتين من نفس الفئة
   */
  function drawUndercoverPairAndChoices(categoryId = "random", { excludeWord = "" } = {}) {
    const pool = getUndercoverPairsForCategory(categoryId);

    if (pool.length > 0) {
      let playedSet = new Set(getPlayedWords(UNDERCOVER_HISTORY_BUCKET));
      let unplayed = pool.filter(
        (p) => !playedSet.has(p.id) && p.wordA !== excludeWord && p.wordB !== excludeWord
      );
      let cycled = false;

      if (unplayed.length === 0) {
        if (categoryId && categoryId !== "random") {
          resetCategoryHistory(categoryId);
        } else {
          resetUndercoverHistory();
        }
        unplayed = pool.filter((p) => p.wordA !== excludeWord && p.wordB !== excludeWord);
        if (unplayed.length === 0) unplayed = pool.slice();
        cycled = true;
      }

      const picked = unplayed[Math.floor(Math.random() * unplayed.length)];
      markWordPlayed(UNDERCOVER_HISTORY_BUCKET, picked.id);

      const flip = Math.random() < 0.5;
      const secretWord = flip ? picked.wordA : picked.wordB;
      const undercoverWord = flip ? picked.wordB : picked.wordA;

      const catObj = getCategoryById(picked.categoryId) || {
        id: picked.categoryId || "bs_undercover",
        name: "الكلمة المزدوجة",
        icon: "🎭",
        color: "#a855f7",
        builtin: true,
        words: [secretWord, undercoverWord]
      };

      const distractorsPool = shuffleArray(
        (catObj.words || []).filter((w) => w !== secretWord && w !== undercoverWord)
      );
      const guessChoices = shuffleArray([secretWord, undercoverWord, ...distractorsPool.slice(0, 6)]);

      return {
        category: {
          id: catObj.id,
          name: catObj.name,
          icon: catObj.icon,
          color: catObj.color,
          builtin: Boolean(catObj.builtin)
        },
        pairId: picked.id,
        secretWord,
        undercoverWord,
        guessChoices,
        cycled
      };
    }

    // fallback للفئات الخاصة (أو فئة بدون أزواج جاهزة)
    const drawn = drawWordAndChoices(categoryId, { excludeWord });
    if (!drawn) return null;
    const cat = getCategoryById(drawn.category.id);
    const altPool = shuffleArray(((cat && cat.words) || []).filter((w) => w !== drawn.secretWord));
    const undercoverWord = altPool[0] || drawn.guessChoices.find((w) => w !== drawn.secretWord) || drawn.secretWord;
    return {
      ...drawn,
      pairId: "",
      undercoverWord
    };
  }

  function pickRandomCategory() {
    const all = getAllCategories().filter((c) => c.words.length >= MIN_WORDS_PER_CATEGORY);
    if (all.length === 0) return null;
    return all[Math.floor(Math.random() * all.length)];
  }

  /* =========================================================
     دعم النسخ الاحتياطي والاستعادة (backupManager.js)
     ========================================================= */
  function exportBackupData() {
    return {
      customCategories: loadCustomCategories(),
      history: loadHistory()
    };
  }

  function importBackupData({ customCategories, history } = {}, mode = "merge") {
    const isReplace = mode === "replace";
    if (Array.isArray(customCategories)) {
      if (isReplace) {
        saveCustomCategories(customCategories);
      } else {
        const cur = loadCustomCategories();
        const byId = new Map(cur.map((c) => [c.id, c]));
        customCategories.forEach((raw) => {
          const clean = sanitizeCustomCategory(raw);
          if (clean && !byId.has(clean.id)) {
            byId.set(clean.id, clean);
          }
        });
        saveCustomCategories(Array.from(byId.values()));
      }
    }
    if (history && typeof history === "object" && !Array.isArray(history)) {
      if (isReplace) {
        const cleaned = {};
        Object.keys(history).forEach((k) => {
          if (Array.isArray(history[k])) cleaned[k] = normalizeWordList(history[k]);
        });
        saveHistory(cleaned);
      } else {
        const curH = loadHistory();
        Object.keys(history).forEach((k) => {
          if (!Array.isArray(history[k])) return;
          curH[k] = normalizeWordList([...(curH[k] || []), ...history[k]]);
        });
        saveHistory(curH);
      }
    }
  }

  window.SeenJeemBaraSalfaBank = {
    HISTORY_STORAGE_KEY,
    CUSTOM_STORAGE_KEY,
    MIN_WORDS_PER_CATEGORY,
    UNDERCOVER_PAIRS,
    getAllCategories,
    getRawOfficialCategories,
    getCategoryById,
    loadCustomCategories,
    upsertCustomCategory,
    deleteCustomCategory,
    getPlayedWords,
    getCategoryStats,
    getTotalBankStats,
    getUndercoverStats,
    markWordPlayed,
    resetCategoryHistory,
    resetUndercoverHistory,
    resetAllHistory,
    drawWordAndChoices,
    drawUndercoverPairAndChoices,
    pickRandomCategory,
    exportBackupData,
    importBackupData
  };
})();
