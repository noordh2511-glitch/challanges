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
      description: "تعاون سراً مع زملائك لاختيار ضحية كل ليلة (ابتداءً من الليلة الثانية) دون أن يكشفك المواطنون."
    },
    silencer: {
      id: "silencer",
      label: "المُسكّت",
      icon: "🤐",
      team: "mafia",
      description: "عضو في فريق المافيا! اختر كل ليلة لاعباً من غير فريق المافيا لتسكيته ومنعه من الكلام طوال النهار التالي."
    },
    doctor: {
      id: "doctor",
      label: "الطبيب",
      icon: "🩺",
      team: "citizens",
      description: "اختر كل ليلة (ابتداءً من الليلة الثانية) لاعباً لحمايته سراً من محاولة إقصاء المافيا."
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
      description: "راقب النقاشات، اكتشف أفراد المافيا والمُسكّت، وصوّت لإقصائهم لحماية المدينة."
    }
  });

  function isMafiaTeamRole(roleId) {
    return roleId === "mafia" || roleId === "silencer";
  }

  const MAFIA_NARRATOR_PREFS_KEY = "taaleelah_mafia_narrator_prefs_v1";
  const MAFIA_SUSPENSE_EVENTS = new Set(["eliminated", "vote_eliminated", "winner_mafia", "winner_citizens"]);

  function joinArabicNamesList(names) {
    const clean = (Array.isArray(names) ? names : [])
      .map((n) => String(n || "").trim())
      .filter(Boolean);
    if (clean.length === 0) return "";
    if (clean.length === 1) return clean[0];
    if (clean.length === 2) return `${clean[0]} و${clean[1]}`;
    return `${clean.slice(0, -1).join("، ")}، و${clean[clean.length - 1]}`;
  }

  /**
   * مكتبة القوالب القصصية العربية المتنوعة للراوي الذكي (14 قالباً لكل حدث × 8 أحداث = 112 قالباً)
   * موزّعة على الشخصيات الثلاث:
   * - dramatic: سينمائي غامض (5 قوالب لكل حدث)
   * - witty: شبابي ساخر خفيف الظل (5 قوالب لكل حدث)
   * - turbo: سريع ومختصر (4 قوالب لكل حدث)
   */
  const MAFIA_STORY_TEMPLATES = Object.freeze({
    eliminated: Object.freeze({
      dramatic: [
        { leadIn: "أشرق الصباح على مدينة صامتة... وفي إحدى الزوايا المعتمة، سقطت ضحية الليلة:", nameSegment: "{name}", revealSegment: "كان دوره الحقيقي: {role}." },
        { leadIn: "مع أول خيوط الفجر، تجمّع السكان في الساحة... ليكتشفوا اختفاء أحدهم إلى الأبد، والضحية هو:", nameSegment: "{name}", revealSegment: "نكشف لكم الآن هويته: لقد كان {role}." },
        { leadIn: "ليلة باردة ومليئة بالأسرار انتهت بضربة غادرة من المافيا... والمفقود هذا الصباح هو:", nameSegment: "{name}", revealSegment: "يرحل عن المدينة وهو يحمل دور: {role}." },
        { leadIn: "دقّت أجراس المدينة معلنةً فجراً حزيناً... فقد طالت أيادي الظلام هذه الليلة اللاعب:", nameSegment: "{name}", revealSegment: "وكانت بطاقته السرية تكشف أنه: {role}." },
        { leadIn: "انقشع الضباب عن خبر صادم هزّ أرجاء المدينة... الضحية التي لم تستيقظ اليوم هي:", nameSegment: "{name}", revealSegment: "وبالعودة لسجلات المدينة، تبيّن أنه كان: {role}." }
      ],
      witty: [
        { leadIn: "صباح الخير للجميع... إلا لشخص واحد للأسف المافيا طلّعوه من السهرة بدري، وهو:", nameSegment: "{name}", revealSegment: "المسكين طلع دوره: {role}!" },
        { leadIn: "أشرقت الشمس والقهوة جاهزة، بس كرسي واحد فاضي اليوم... الضحية اللي ودّعتنا بالليل هي:", nameSegment: "{name}", revealSegment: "والمفاجأة إنه كان: {role}." },
        { leadIn: "يبدو إن المافيا ما كانوا نايمين أبداً الليلة، واختاروا يخلّصوا على:", nameSegment: "{name}", revealSegment: "طارت بطاقته وانكشف سره: كان {role}." },
        { leadIn: "صحينا على فوضى في الحارة... أحدهم راح ضحية غدرة مرتّبة، وهو:", nameSegment: "{name}", revealSegment: "وللعلم فقط، كان دوره: {role}." },
        { leadIn: "المافيا أرسلوا تذكرة خروج مجانية من الجولة لبطلنا:", nameSegment: "{name}", revealSegment: "وداعاً يا صاحبي، كنت معنا بدور: {role}." }
      ],
      turbo: [
        { leadIn: "أشرق الصباح... ضحية الليلة:", nameSegment: "{name}", revealSegment: "دوره: {role}." },
        { leadIn: "فجر جديد وإقصاء ليلي للاعب:", nameSegment: "{name}", revealSegment: "كان {role}." },
        { leadIn: "المافيا أقصوا هذه الليلة:", nameSegment: "{name}", revealSegment: "الهوية: {role}." },
        { leadIn: "سقط الليلة في المدينة:", nameSegment: "{name}", revealSegment: "الدور المكشوف: {role}." }
      ]
    }),
    saved: Object.freeze({
      dramatic: [
        { leadIn: "أشرق الصباح بسلام غير متوقع! حاولت المافيا ضربتها في الظلام، لكن يد الطبيب وصلت في اللحظة الأخيرة وأنقذت الضحية.", nameSegment: "", revealSegment: "لم يُقصَ أحد هذه الليلة... ابدؤوا النقاش بحذر." },
        { leadIn: "في ليلة كادت أن تنتهي بفاجعة، وقف الطبيب سداً منيعاً أمام غدر المافيا وأفشل خطتهم بالكامل!", nameSegment: "", revealSegment: "جميع سكان المدينة أحياء هذا الصباح." },
        { leadIn: "تنفّست المدينة الصعداء مع شروق الشمس... فقد تدخّل الطبيب ببراعة وحمى الهدف المنشود في الوقت الحاسم.", nameSegment: "", revealSegment: "لا ضحايا الليلة، لكن المافيا ما زالت بينكم!" },
        { leadIn: "خطوات الظلام تعثّرت عند باب الضحية! بفضل يقظة الطبيب، باءت محاولة الاغتيال بالفشل الذريع.", nameSegment: "", revealSegment: "استيقظ الجميع سالمين، حان وقت كشف الخيوط." },
        { leadIn: "معجزة فجر جديدة في المدينة! الطبيب قرأ نوايا المافيا ببراعة وأنقذ حياة أحد السكان من الموت المحقّق.", nameSegment: "", revealSegment: "الكل حاضر في ساحة النقاش الآن." }
      ],
      witty: [
        { leadIn: "صباح الفل! المافيا تعبوا وخطّطوا طول الليل، بس الطبيب خرب عليهم الفيلم وأنقذ الضحية بآخر ثانية!", nameSegment: "", revealSegment: "ما في أي إقصاء اليوم... برافو يا دكتور!" },
        { leadIn: "أهلاً بالجميع! الليلة المافيا طلعوا بمقلب مرتّب من الطبيب اللي لحق الضحية على الملي ثانية.", nameSegment: "", revealSegment: "الكل صاحي وبخير، خلّونا نشوف مين المافيا المتوتر!" },
        { leadIn: "عملية اغتيال فاشلة بامتياز! الطبيب مسك المافيا متلبسين بالنية وأنقذ الموقف ببطولة.", nameSegment: "", revealSegment: "صفر ضحايا الليلة، ابدؤوا التحقيق!" },
        { leadIn: "يبدو إن طبيب المدينة شارب قهوة زيادة الليلة... قرأ خطة المافيا وأنقذ الضحية ببساطة!", nameSegment: "", revealSegment: "الجميع على قيد الحياة، افتحوا النقاش!" },
        { leadIn: "حظ أوفر للمافيا المرة الجاية! الطبيب كان بالمرصاد وأغلق الباب في وجوههم.", nameSegment: "", revealSegment: "ما نقص أحد من الجلسة، يلا على النقاش!" }
      ],
      turbo: [
        { leadIn: "نجح الطبيب في إنقاذ الضحية! لا إقصاء هذه الليلة.", nameSegment: "", revealSegment: "ابدؤوا النقاش." },
        { leadIn: "الطبيب أفشل محاولة المافيا... الجميع سالمون.", nameSegment: "", revealSegment: "وقت النقاش الآن." },
        { leadIn: "إنقاذ ناجح من الطبيب! صفر ضحايا هذا الصباح.", nameSegment: "", revealSegment: "انطلقوا في النقاش." },
        { leadIn: "صباح هادئ بفضل الطبيب، لم يُقصَ أحد.", nameSegment: "", revealSegment: "ابدؤوا النقاش فوراً." }
      ]
    }),
    silenced: Object.freeze({
      dramatic: [
        { leadIn: "وفي خضمّ الصباح، لاحظ السكان ختماً غامضاً على فم أحدهم... فقد اختار المُسكّت هذه الليلة إسكات:", nameSegment: "{name}", revealSegment: "يُمنع من الكلام طوال هذا النهار، ويحق له التصويت فقط." },
        { leadIn: "ظلّ المُسكّت مرّ بهدوء قبل الفجر وفرض صمتاً إجبارياً على اللاعب:", nameSegment: "{name}", revealSegment: "سيكتفي بالإشارات والتصويت الصامت طوال هذه الجولة." },
        { leadIn: "انقطعت الكلمات فجأة في الساحة! المُسكّت قرر تكميم صوت:", nameSegment: "{name}", revealSegment: "لا يُسمح له بالنطق حتى يحلّ الليل القادم." },
        { leadIn: "بطاقة الصمت هذا اليوم كانت من نصيب:", nameSegment: "{name}", revealSegment: "ممنوع من الكلام طوال النقاش النهاري." },
        { leadIn: "انتبهوا جيداً... فقد خُطف صوت أحدكم في الظلام، والمُسكّت هذا الصباح هو:", nameSegment: "{name}", revealSegment: "تقتصر مشاركته اليوم على التصويت السري فقط." }
      ],
      witty: [
        { leadIn: "لحظة هدوء لو سمحتوا! المُسكّت حطّ وضع الصامت اليوم على:", nameSegment: "{name}", revealSegment: "ممنوع ولا كلمة طول النقاش... عبّر بحواجبك بس!" },
        { leadIn: "الظاهر إن كلامه كان خطير زيادة، فالمُسكّت سحب منه المايك اليوم:", nameSegment: "{name}", revealSegment: "أنت على الميوت طول الجولة، تصويت وبس!" },
        { leadIn: "أحلى تحية للصامت الإجباري في السهرة، المُسكّت اختار:", nameSegment: "{name}", revealSegment: "ابتسم واستمع بصمت، ممنوع الكلام هالجولة!" },
        { leadIn: "المُسكّت قال ما بدنا إزعاج اليوم، وقرّر يكمّم:", nameSegment: "{name}", revealSegment: "ممنوع الهمس أو الكلام طوال النهار!" },
        { leadIn: "اليوم في معنا لاعب بدون صوت نهائياً بقرار من المُسكّت، وهو:", nameSegment: "{name}", revealSegment: "التصويت مسموح، أما الكلام فممنوع تماماً!" }
      ],
      turbo: [
        { leadIn: "تم تسكيت اللاعب:", nameSegment: "{name}", revealSegment: "ممنوع من الكلام طوال الجولة." },
        { leadIn: "المُسكّت اختار هذا النهار:", nameSegment: "{name}", revealSegment: "تصويت فقط بدون كلام." },
        { leadIn: "وضع الصامت اليوم على:", nameSegment: "{name}", revealSegment: "يُمنع من الحديث حتى الليل." },
        { leadIn: "صوت مفقود في الجولة للاعب:", nameSegment: "{name}", revealSegment: "صامت طوال النقاش." }
      ]
    }),
    defense: Object.freeze({
      dramatic: [
        { leadIn: "أُغلق صندوق التصويت واتجهت جميع الأنظار نحو قفص الاتهام... المتّهم الذي سيقف للدفاع عن نفسه الآن هو:", nameSegment: "{names}", revealSegment: "أمامك لحظات حاسمة لإقناع المدينة ببراءتك!" },
        { leadIn: "ساد الصمت في قاعة المحكمة الشعبية... أصوات المدينة وضعت في دائرة الاتهام:", nameSegment: "{names}", revealSegment: "تقدّم الآن وادفع الشبهة عن نفسك قبل القرار النهائي." },
        { leadIn: "المطرقة تدقّ والعيون تترقّب! حان وقت الدفاع عن النفس للاعب:", nameSegment: "{names}", revealSegment: "كلمتك الأخيرة قد تغيّر مصير هذه الجولة بالكامل." },
        { leadIn: "تجمّعت أصابع الاتهام نحو شخص واحد في الساحة... المتّهم اليوم هو:", nameSegment: "{names}", revealSegment: "استمعوا جيداً لدفاعه قبل أن تحسموا مصيره." },
        { leadIn: "لحظة الحقيقة تقترب... المدينة تستدعي إلى منصة الدفاع:", nameSegment: "{names}", revealSegment: "دافع عن نفسك بحكمة قبل أن يُصدر الحكم." }
      ],
      witty: [
        { leadIn: "يا ساتر! الأغلبية اتفقوا يحطّوا تحت الأضواء اليوم:", nameSegment: "{names}", revealSegment: "المايك معك... ورّينا مهاراتك في الإقناع والهروب!" },
        { leadIn: "انتهى التصويت والكل عيونه على المتّهم الأول:", nameSegment: "{names}", revealSegment: "عندك ثواني معدودة تثبت إنك بريء وما لك علاقة بالمافيا!" },
        { leadIn: "تفضّل على كرسي الاعتراف والدفاع يا:", nameSegment: "{names}", revealSegment: "اقنع الشلة وإلا تذكرة الخروج جاهزة!" },
        { leadIn: "وقفوا كل شي... المدينة مسكت طرف الخيط ووجّهت الاتهام لـ:", nameSegment: "{names}", revealSegment: "فرصتك الذهبية للدفاع عن نفسك تبدأ الآن!" },
        { leadIn: "العيون كلّها متجهة صوب:", nameSegment: "{names}", revealSegment: "دافع عن نفسك من قلبك، الجماعة ما يمزحون!" }
      ],
      turbo: [
        { leadIn: "انتهى التصويت... وقت الدفاع للاعب:", nameSegment: "{names}", revealSegment: "ابدأ دفاعك الآن." },
        { leadIn: "في قفص الاتهام الآن:", nameSegment: "{names}", revealSegment: "استمعوا لدفاعه قبل الحسم." },
        { leadIn: "المتّهم الأعلى أصواتاً:", nameSegment: "{names}", revealSegment: "فرصة الدفاع عن النفس بدأت." },
        { leadIn: "لحظة الدفاع للاعب:", nameSegment: "{names}", revealSegment: "اقنع المدينة قبل القرار النهائي." }
      ]
    }),
    vote_eliminated: Object.freeze({
      dramatic: [
        { leadIn: "دقّت مطرقة الحكم وأصدرت المدينة قرارها النهائي... تم إقصاء اللاعب:", nameSegment: "{name}", revealSegment: "وبكشف بطاقته الرسمية، يتضح أمام الجميع أنه كان: {role}." },
        { leadIn: "لم تكفِ كلمات الدفاع لتغيير قناعة السكان... يُغادر الساحة الآن بالتصويت:", nameSegment: "{name}", revealSegment: "والحقيقة التي أخفاها طوال اللعبة أنه: {role}." },
        { leadIn: "حسمت المدينة أمرها بلا تردد، وأعلنت إقصاء:", nameSegment: "{name}", revealSegment: "ينكشف الستار أخيراً... لقد كان دوره الحقيقي: {role}." },
        { leadIn: "انتهت المحاكمة وخرج الحكم الحاسم ضد:", nameSegment: "{name}", revealSegment: "تُرفع الأقنعة الآن: كان يحمل بطاقة {role}." },
        { leadIn: "قرار الأغلبية لا رجعة فيه... يودّع المدينة اليوم اللاعب:", nameSegment: "{name}", revealSegment: "والكشف الرسمي يعلن أنه كان: {role}." }
      ],
      witty: [
        { leadIn: "المطرقة نزلت والقرار طلع رسمي... وداعاً يا بطل، تم إقصاء:", nameSegment: "{name}", revealSegment: "خلّونا نشوف هل ظلمناه أم لا... طلع دوره: {role}!" },
        { leadIn: "الدفاع ما مشي حاله اليوم، والجماعة صوّتوا على خروج:", nameSegment: "{name}", revealSegment: "افتحوا البطاقة... يا جماعة طلع: {role}!" },
        { leadIn: "حسموها الشلة وأعطوا كرت أحمر مباشر لـ:", nameSegment: "{name}", revealSegment: "والحقيقة الصادمة إنه كان: {role}." },
        { leadIn: "انتهت رحلتك معنا في المدينة بالتصويت يا:", nameSegment: "{name}", revealSegment: "انكشف المستور: بطاقته كانت {role}!" },
        { leadIn: "أغلبية ساحقة قررت إنهاء مهمة:", nameSegment: "{name}", revealSegment: "والتقرير الرسمي يقول: كان {role}." }
      ],
      turbo: [
        { leadIn: "تم إقصاء اللاعب بالتصويت:", nameSegment: "{name}", revealSegment: "دوره الحقيقي: {role}." },
        { leadIn: "قرار المدينة: خروج", nameSegment: "{name}", revealSegment: "انكشف دوره: {role}." },
        { leadIn: "إقصاء رسمي للاعب:", nameSegment: "{name}", revealSegment: "كان {role}." },
        { leadIn: "أُقصي بالتصويت:", nameSegment: "{name}", revealSegment: "الهوية: {role}." }
      ]
    }),
    vote_tie: Object.freeze({
      dramatic: [
        { leadIn: "انقسمت آراء المدينة وتساوت الكفّتان في مشهد متوتر!", nameSegment: "{names}", revealSegment: "لم يُحسم القرار بعد — استمعوا لدفاعهم أو أعيدوا التصويت." },
        { leadIn: "تعادلٌ حابسٌ للأنفاس في أصوات المدينة!", nameSegment: "{names}", revealSegment: "الشكوك تتوزع بالتساوي، والكلمة الآن لحكمة السكان." },
        { leadIn: "ترددت المدينة ولم ترجّح كفّة واحدة... الأصوات متعادلة تماماً!", nameSegment: "{names}", revealSegment: "لا إقصاء فورياً قبل الحسم العادل." },
        { leadIn: "صندوق الاقتراع لم يمنح أغلبية حاسمة اليوم!", nameSegment: "{names}", revealSegment: "ما زال الغموض يخيّم على ساحة المدينة." },
        { leadIn: "توازنت الأصوات على حافة السكين في هذه الجولة!", nameSegment: "{names}", revealSegment: "قرروا بحذر قبل أن يحلّ الظلام من جديد." }
      ],
      witty: [
        { leadIn: "يا سلام على الانقسام! الأصوات تعادلت وما حد قادر يقرر!", nameSegment: "{names}", revealSegment: "شكله المافيا قاعدين يضحكون بالزاوية!" },
        { leadIn: "تعادل كامل في التصويت... الشلة محتارين ومشتتين على الآخر!", nameSegment: "{names}", revealSegment: "لازم حسم سريع قبل ما يضيع اليوم!" },
        { leadIn: "نص المدينة يمين ونصها يسار! تعادل مثير في الأصوات!", nameSegment: "{names}", revealSegment: "خلّونا نسمع الدفاع أو نعيد التصويت." },
        { leadIn: "النتيجة متعادلة تماماً... ما في أغلبية اليوم!", nameSegment: "{names}", revealSegment: "أعطوهم فرصة ثانية أو روحوا لليل." },
        { leadIn: "تعادل غير متوقع في لحظة الحسم!", nameSegment: "{names}", revealSegment: "القرار ما زال معلقاً في الهواء!" }
      ],
      turbo: [
        { leadIn: "تعادل في الأصوات!", nameSegment: "{names}", revealSegment: "لا أغلبية حاسمة حتى الآن." },
        { leadIn: "تساوت الأصوات في الجولة.", nameSegment: "{names}", revealSegment: "بانتظار الحسم أو التخطي." },
        { leadIn: "نتيجة متعادلة بدون حسم.", nameSegment: "{names}", revealSegment: "استمعوا للدفاع أو أعيدوا التصويت." },
        { leadIn: "لا أغلبية في التصويت اليوم.", nameSegment: "{names}", revealSegment: "المدينة لم تحسم الإقصاء." }
      ]
    }),
    winner_mafia: Object.freeze({
      dramatic: [
        { leadIn: "سقطت المدينة أخيراً في قبضة الظلام... وحقّق فريق المافيا انتصاراً كاسحاً بقيادة:", nameSegment: "{names}", revealSegment: "لقد أحكموا الخدعة حتى اللحظة الأخيرة!" },
        { leadIn: "تُطفأ أنوار المدينة وتُرفع الستارة على النهاية... الفوز اليوم لفريق المافيا:", nameSegment: "{names}", revealSegment: "سيطروا على الجلسة بذكاء ودهاء لا يُضاهى." },
        { leadIn: "انتهت المواجهة بانتصار الظلّ على النور! أبطال المافيا في هذه الجولة هم:", nameSegment: "{names}", revealSegment: "مبروك لفريق المافيا هذا الانتصار الدرامي!" },
        { leadIn: "لم يستطع المواطنون إيقاف الخطة المتقنة... المافيا تحكم المدينة الآن بفضل:", nameSegment: "{names}", revealSegment: "تُكشف الآن جميع الأدوار أمام الجميع." },
        { leadIn: "انكشفت كل الأقنعة بعد فوات الأوان! الانتصار الساحق لفريق المافيا:", nameSegment: "{names}", revealSegment: "جولة استثنائية من التمويه والإقناع!" }
      ],
      witty: [
        { leadIn: "مبروك للمافيا! ضحكوا على المدينة كلّها وطلعوا منها منتصرين، وهم:", nameSegment: "{names}", revealSegment: "تمثيل يستاهل الأوسكار بصراحة!" },
        { leadIn: "المدينة راحت فيها يا جماعة! فريق المافيا فازوا بالجولة عن جدارة، والنجوم هم:", nameSegment: "{names}", revealSegment: "يا مواطنين لازم مراجعة سريعة للتحقيقات!" },
        { leadIn: "الظاهر إن الإقناع غلب الذكاء اليوم! المافيا قلبوا الطاولة وفازوا بقيادة:", nameSegment: "{names}", revealSegment: "كفو يا مافيا، لعبتوها صح!" },
        { leadIn: "انتهت السهرة بانتصار العصابة! أبطال المافيا اللي خدعوا الكل هم:", nameSegment: "{names}", revealSegment: "ولا واحد شكّ فيهم بالوقت الصح!" },
        { leadIn: "رفعوا الراية البيضاء يا مواطنين! الفوز رسمياً لفريق المافيا:", nameSegment: "{names}", revealSegment: "جولة نارية بامتياز!" }
      ],
      turbo: [
        { leadIn: "فازت المافيا بالمدينة! فريق المافيا:", nameSegment: "{names}", revealSegment: "انتهت الجولة." },
        { leadIn: "انتصار فريق المافيا:", nameSegment: "{names}", revealSegment: "انكشفت جميع الأدوار." },
        { leadIn: "المافيا تحسم الجولة! الفائزون:", nameSegment: "{names}", revealSegment: "مبروك للفائزين." },
        { leadIn: "النهاية لصالح المافيا:", nameSegment: "{names}", revealSegment: "تم كشف كل البطاقات." }
      ]
    }),
    winner_citizens: Object.freeze({
      dramatic: [
        { leadIn: "أشرقت شمس الحرية أخيراً وتم تطهير المدينة من آخر أثر للمافيا! الفوز المجيد للمواطنين:", nameSegment: "{names}", revealSegment: "انتصرت الحقيقة والعدالة في هذه السهرة!" },
        { leadIn: "سقطت كل خطط الظلام أمام يقظة المدينة! نُعلن الفوز الرسمي لفريق المواطنين:", nameSegment: "{names}", revealSegment: "بفضل ذكائكم وتعاونكم عاد الأمان للمدينة." },
        { leadIn: "دقّت أجراس النصر في كل الأرجاء... انتصر المواطنون وحموا مدينتهم، وهم:", nameSegment: "{names}", revealSegment: "مبروك هذا الانتصار المستحق!" },
        { leadIn: "انقشع الليل الطويل بنهاية سعيدة! تم كشف جميع أفراد المافيا وفاز المواطنون:", nameSegment: "{names}", revealSegment: "المدينة آمنة من جديد!" },
        { leadIn: "بطولة حقيقية في النقاش والاستنتاج! يتوّج بلقب هذه الجولة فريق المواطنين:", nameSegment: "{names}", revealSegment: "كُشفت جميع الأدوار وأسدِل الستار!" }
      ],
      witty: [
        { leadIn: "كفو يا مواطنين! كشفتوا المافيا واحد ورا الثاني، والأبطال الفائزين هم:", nameSegment: "{names}", revealSegment: "ما يمشي عليكم أي تمثيل!" },
        { leadIn: "فاز المواطنون وطلّعوا المافيا برّا المدينة بكرت أحمر! تحية كبيرة للفائزين:", nameSegment: "{names}", revealSegment: "التحقيق اليوم كان على مستوى عالمي!" },
        { leadIn: "انتهت خطط المافيا بالفشل الذريع! الفوز المستحق لفريق المواطنين:", nameSegment: "{names}", revealSegment: "المدينة بخير والقهوة على حساب المافيا!" },
        { leadIn: "ألف مبروك للمواطنين! ذكاء وتعاون كشفوا كل الأقنعة، والمنتصرون هم:", nameSegment: "{names}", revealSegment: "جولة ممتعة وحماسية للنهاية!" },
        { leadIn: "العدالة انتصرت أخيراً في الجلسة! الفوز لفريق المواطنين:", nameSegment: "{names}", revealSegment: "استعدوا للجولة القادمة!" }
      ],
      turbo: [
        { leadIn: "فاز المواطنون وتم تطهير المدينة! الأبطال:", nameSegment: "{names}", revealSegment: "انتهت الجولة بنجاح." },
        { leadIn: "انتصار المواطنين:", nameSegment: "{names}", revealSegment: "تم كشف جميع أفراد المافيا." },
        { leadIn: "المدينة آمنة! الفائزون من المواطنين:", nameSegment: "{names}", revealSegment: "مبروك الفوز." },
        { leadIn: "حسمها المواطنون! الفائزون:", nameSegment: "{names}", revealSegment: "انكشفت كل الأدوار." }
      ]
    })
  });

  function readActiveMafiaNarratorPersona() {
    try {
      if (
        typeof window !== "undefined" &&
        window.TaaleelahTvAudio &&
        typeof window.TaaleelahTvAudio.getNarratorPrefs === "function"
      ) {
        const p = window.TaaleelahTvAudio.getNarratorPrefs();
        if (p && p.persona) return String(p.persona);
      }
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = window.localStorage.getItem(MAFIA_NARRATOR_PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.persona) return String(parsed.persona);
        }
      }
    } catch (_e) {}
    return "dramatic";
  }

  function normalizePersonaKey(raw) {
    const clean = String(raw || "").trim().toLowerCase();
    return clean === "witty" || clean === "turbo" ? clean : "dramatic";
  }

  function interpolateStorySegment(str, ctx) {
    return String(str || "")
      .replace(/\{name\}/g, ctx.singleName || "")
      .replace(/\{names\}/g, ctx.joinedNames || "")
      .replace(/\{role\}/g, ctx.roleLabel || "")
      .replace(/\s+/g, " ")
      .trim();
  }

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

  const FEUD_FAST_MONEY_TARGET = 200;
  const FEUD_FAST_MONEY_P1_SECONDS = 20;
  const FEUD_FAST_MONEY_P2_SECONDS = 25;
  let _feudBankLoadPromise = null;

  function normalizeFeudAr(text) {
    return String(text || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, " ")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function getFeudRoundMultiplier(roundIdx) {
    if (roundIdx <= 1) return 1;
    if (roundIdx === 2) return 2;
    return 3;
  }

  async function ensureFeudBankLoaded() {
    if (typeof window === "undefined") return null;
    if (window.SeenJeemFamilyFeudBank) {
      if (
        typeof window.SeenJeemFamilyFeudBank.areCrowdPacksLoaded === "function" &&
        !window.SeenJeemFamilyFeudBank.areCrowdPacksLoaded() &&
        typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function"
      ) {
        try {
          await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded();
        } catch (_e) {}
      }
      return window.SeenJeemFamilyFeudBank;
    }
    if (_feudBankLoadPromise) return _feudBankLoadPromise;
    _feudBankLoadPromise = (async () => {
      try {
        if (window.SeenJeemLazyLoader && typeof window.SeenJeemLazyLoader.loadScript === "function") {
          await window.SeenJeemLazyLoader.loadScript("src/data/familyFeudQuestions.js");
        } else if (typeof document !== "undefined") {
          await new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "src/data/familyFeudQuestions.js";
            s.async = false;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error("Failed to load familyFeudQuestions.js"));
            document.head.appendChild(s);
          });
        }
        if (
          window.SeenJeemFamilyFeudBank &&
          typeof window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded === "function"
        ) {
          try {
            await window.SeenJeemFamilyFeudBank.ensureCrowdPacksLoaded();
          } catch (_e) {}
        }
      } catch (_err) {
      } finally {
        if (!window.SeenJeemFamilyFeudBank) _feudBankLoadPromise = null;
      }
      return window.SeenJeemFamilyFeudBank || null;
    })();
    return _feudBankLoadPromise;
  }

  function matchFeudAnswerList(answers, rawInput) {
    if (!Array.isArray(answers) || answers.length === 0) return -1;
    const typed = String(rawInput || "").trim();
    if (!typed) return -1;
    const bank = typeof window !== "undefined" ? window.SeenJeemFamilyFeudBank : null;
    if (bank && typeof bank.matchAnswer === "function") {
      return bank.matchAnswer(answers, typed);
    }
    const qNorm = normalizeFeudAr(typed);
    if (!qNorm) return -1;
    return answers.findIndex((a) => {
      const pool = [a.text, ...(Array.isArray(a.aliases) ? a.aliases : [])];
      return pool.some((c) => {
        const cn = normalizeFeudAr(c);
        return cn && (cn === qNorm || (qNorm.length >= 3 && (cn.includes(qNorm) || qNorm.includes(cn))));
      });
    });
  }

  function sanitizeFeudPublicAnswers(allAnswers) {
    if (!Array.isArray(allAnswers)) return [];
    return allAnswers.map((ans, idx) => ({
      rank: idx + 1,
      revealed: Boolean(ans && ans.revealed),
      text: ans && ans.revealed ? String(ans.text || "") : null,
      points: ans && ans.revealed ? Number(ans.points) || 0 : null
    }));
  }

  function buildFeudFastMoneyPublic(fmPriv, teamNames, duplicateFlash = false) {
    if (!fmPriv) return null;
    const hideP1 = fmPriv.subPhase === "p2";
    const isReveal = fmPriv.subPhase === "reveal";
    const revealStep = Number(fmPriv.revealStep) || 0;
    const p1Src = Array.isArray(fmPriv.p1Answers) ? fmPriv.p1Answers : [];
    const p2Src = Array.isArray(fmPriv.p2Answers) ? fmPriv.p2Answers : [];

    const p1Answers = p1Src.map((a, idx) => {
      const revealed = isReveal && idx < revealStep;
      return {
        text: isReveal ? (revealed ? a.text || "" : null) : hideP1 ? null : a.text || null,
        points: revealed ? Number(a.points) || 0 : null,
        filled: Boolean(a && a.text),
        revealed: Boolean(revealed)
      };
    });

    const p2Answers = p2Src.map((a, idx) => {
      const revealed = isReveal && idx + 5 < revealStep;
      return {
        text: isReveal ? (revealed ? a.text || "" : null) : fmPriv.subPhase === "p2" ? a.text || null : null,
        points: revealed ? Number(a.points) || 0 : null,
        filled: Boolean(a && a.text),
        revealed: Boolean(revealed)
      };
    });

    let visibleTotal = 0;
    if (isReveal) {
      p1Answers.forEach((a) => {
        if (a.revealed && Number.isFinite(a.points)) visibleTotal += Number(a.points);
      });
      p2Answers.forEach((a) => {
        if (a.revealed && Number.isFinite(a.points)) visibleTotal += Number(a.points);
      });
    }

    const tIdx = Number(fmPriv.teamIdx) === 1 ? 1 : 0;
    return {
      teamIdx: tIdx,
      teamName: (Array.isArray(teamNames) && teamNames[tIdx]) || (tIdx === 1 ? "الفريق الثاني" : "الفريق الأول"),
      subPhase: fmPriv.subPhase || "p1",
      timeLeft: Number(fmPriv.timeLeft) || 0,
      durationSeconds: Number(fmPriv.durationSeconds) || (fmPriv.subPhase === "p2" ? FEUD_FAST_MONEY_P2_SECONDS : FEUD_FAST_MONEY_P1_SECONDS),
      timerRunning: Boolean(fmPriv.timerRunning),
      activeQIdx: Number(fmPriv.activeQIdx) || 0,
      revealStep,
      target: FEUD_FAST_MONEY_TARGET,
      visibleTotal,
      wonGrandPrize: Boolean(isReveal && revealStep >= 10 && visibleTotal >= FEUD_FAST_MONEY_TARGET),
      duplicateFlash: Boolean(duplicateFlash),
      questions: (Array.isArray(fmPriv.questions) ? fmPriv.questions : []).map((q) => ({
        id: q.id || "",
        question: q.question || ""
      })),
      p1Answers,
      p2Answers
    };
  }

  class TaaleelahTvPartyGamesController {
    constructor() {
      this._autoResolveTimer = null;
      this._nightStepTimer = null;
      this._nightStepTimerKey = "";
      this._nightWatchdogInterval = null;
      this._nightStepTransitionBusy = false;
      this._lastResolvedKey = "";
      this._feudFmTimerInterval = null;
      this._feudDupTimer = null;
      this._feudBuzzSyncBusy = false;
      this._lastStoryTemplateIdx = Object.create(null);
      // توقيتات مضبوطة على المدد الدقيقة لملفات MP3 في /assets/audio/mafia-narrator/manifest.json لمنع تقطّع الراوي نهائياً
      this._timingConfig = {
        introMs: 6800,
        closingPadMs: 550,
        decoyExtraMs: 2500,
        detectiveReadMs: 2800
      };
      this._cueDurationsMs = {
        test_voice: 7512,
        night_intro: 6240,
        mafia_wake_r1: 7800,
        mafia_done_r1: 4416,
        mafia_wake: 6144,
        mafia_done: 5352,
        silencer_wake: 5496,
        silencer_done: 5064,
        doctor_wake: 5472,
        doctor_done: 4776,
        detective_wake: 6192,
        detective_done: 5568,
        night_awaiting_host: 6576,
        morning_peaceful_r1: 10848,
        morning_saved: 9840,
        morning_eliminated: 8232,
        day_defense: 6048,
        revote_start: 5568
      };
    }

    _clearNightStepTimer() {
      if (this._nightStepTimer) {
        clearTimeout(this._nightStepTimer);
        this._nightStepTimer = null;
      }
      this._nightStepTimerKey = "";
    }

    _stopNightFailsafeWatchdog() {
      if (this._nightWatchdogInterval) {
        clearInterval(this._nightWatchdogInterval);
        this._nightWatchdogInterval = null;
      }
    }

    /**
     * آلية أمان دورية (Failsafe Watchdog) تعمل على جهاز المُقدّم فقط أثناء phase === "night":
     * - إذا لم يكن nightStep مضبوطاً أو بقي على night_intro أكثر من 3 ثوانٍ -> ينتقل فوراً إلى mafia_turn (active).
     * - إذا فات موعد nightStepEndsAtServer في خطوة closing أو decoy (مثلاً بسبب خمول شاشة الجوال) -> يُكمل الانتقال فوراً.
     */
    _ensureNightFailsafeWatchdog() {
      if (this._nightWatchdogInterval) return;
      this._nightWatchdogInterval = setInterval(() => {
        const sync = window.TaaleelahTvRoomSync;
        if (!sync || !sync._isCurrentHost()) {
          this._stopNightFailsafeWatchdog();
          return;
        }
        const pg = sync.getHostPartyBundle();
        const pub = pg && pg.public;
        if (!pub || pub.gameType !== "mafia" || pub.phase !== "night") {
          this._stopNightFailsafeWatchdog();
          return;
        }
        const now = sync.getServerNow();
        const step = pub.nightStep || "";
        const stage = pub.nightStepStage || "active";
        const nightNum = Number(pub.nightNumber) || 1;
        const roleMap = (pg.hostPrivate && pg.hostPrivate.roleMap) || {};
        const order =
          Array.isArray(pub.nightStepOrder) && pub.nightStepOrder.length > 0
            ? pub.nightStepOrder
            : this._buildMafiaNightStepOrder(roleMap, nightNum);

        // 1) إذا دخل الليل بدون nightStep مضبوط -> انتقال فوري لـ mafia_turn
        if (!step) {
          this._enterMafiaNightStep(1, { forcedOrder: order, forcedNightNum: nightNum }).catch(() => {});
          return;
        }

        // 2) إذا بقي على night_intro بعد انتهاء مدته الصوتية (6800ms + هامش أمان) -> انتقال فوري لـ mafia_turn
        if (step === "night_intro") {
          const introDur = Math.max(800, Number(this._timingConfig.introMs) || 6800);
          const startedAt = Number(pub.nightStepStartedAtServer || pub.updatedAt) || 0;
          const endsAt = Number(pub.nightStepEndsAtServer) || (startedAt ? startedAt + introDur : 0);
          if ((endsAt > 0 && now >= endsAt + 600) || (startedAt > 0 && now - startedAt >= introDur + 800)) {
            this._enterMafiaNightStep(1, { forcedOrder: order, forcedNightNum: nightNum }).catch(() => {});
          }
          return;
        }

        // 3) إذا فات موعد انتهاء closing -> الانتقال للخطوة التالية
        if (stage === "closing") {
          const endsAt = Number(pub.nightStepEndsAtServer) || 0;
          if (endsAt > 0 && now >= endsAt + 400) {
            const curIdx = Math.max(0, order.indexOf(step));
            const nextIdx = Math.min(order.length - 1, curIdx + 1);
            this._enterMafiaNightStep(nextIdx, { forcedOrder: order, forcedNightNum: nightNum }).catch(() => {});
          }
          return;
        }

        // 4) إذا فات موعد انتهاء دور وهمي (Decoy) -> الانتقال لـ closing
        if (stage === "active" && step !== "night_awaiting_host") {
          const endsAt = Number(pub.nightStepEndsAtServer) || 0;
          if (endsAt > 0 && now >= endsAt + 400) {
            const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
            const expectedIds = this._getNightStepExpectedActorIds(step, aliveIds, roleMap, nightNum);
            if (expectedIds.length === 0) {
              this._completeCurrentMafiaNightStep({ reason: "decoy_failsafe" }).catch(() => {});
            }
          }
        }
      }, 1000);
    }

    _makeNightStepTimerKey(roundId, nightNumber, step, stage, seq, tag = "") {
      return `${roundId}:n${Number(nightNumber) || 1}:${step}:${stage}:${Number(seq) || 0}${tag ? `:${tag}` : ""}`;
    }

    _scheduleNightStep(key, delayMs, fn) {
      if (this._nightStepTimerKey === key && this._nightStepTimer) return;
      this._clearNightStepTimer();
      this._nightStepTimerKey = key;
      const safeDelay = Math.max(80, Number(delayMs) || 100);
      this._nightStepTimer = setTimeout(() => {
        this._nightStepTimer = null;
        this._nightStepTimerKey = "";
        Promise.resolve()
          .then(fn)
          .catch((err) => {
            try {
              console.warn("[TaaleelahTvPartyGames] nightStep transition error:", err);
            } catch (_e) {}
          });
      }, safeDelay);
    }

    _buildMafiaNightStepOrder(roleMap, nightNumber) {
      const roles = Object.values(roleMap || {});
      const hasSilencer = roles.includes("silencer");
      const hasDoctor = roles.includes("doctor");
      const hasDetective = roles.includes("detective");
      const order = ["night_intro", "mafia_turn"];
      if (hasSilencer) order.push("silencer_turn");
      // تفعيل دور الطبيب في الليلة الأولى أيضاً (كحماية تدريبية + تشغيل doctor_wake/doctor_done مع بقاء قاعدة لا إقصاء في الليلة 1)
      if (hasDoctor) order.push("doctor_turn");
      if (hasDetective) order.push("detective_turn");
      order.push("night_awaiting_host");
      return order;
    }

    _getNightStepActionPhase(nightNumber, step) {
      const n = Number(nightNumber) || 1;
      if (step === "mafia_turn") return `night_${n}_mafia`;
      if (step === "silencer_turn") return `night_${n}_silencer`;
      if (step === "doctor_turn") return `night_${n}_doctor`;
      if (step === "detective_turn") return `night_${n}_detective`;
      return null;
    }

    _getNightStepExpectedActorIds(step, aliveIds, roleMap, nightNumber) {
      const alive = Array.isArray(aliveIds) ? aliveIds : [];
      const rm = roleMap || {};
      const isRoundOne = Number(nightNumber) === 1;

      if (step === "mafia_turn") {
        if (isRoundOne) {
          // في الليلة الأولى: جميع أعضاء فريق المافيا الأحياء يصحون للتعارف فقط
          return alive.filter((id) => isMafiaTeamRole(rm[id]));
        }
        const aliveRegMafia = alive.filter((id) => rm[id] === "mafia");
        if (aliveRegMafia.length > 0) return aliveRegMafia;
        // إذا أُقصي المافيا الأساسي وبقي المُسكّت فقط، يتولى هو اختيار الضحية في دور المافيا
        return alive.filter((id) => rm[id] === "silencer");
      }
      if (step === "silencer_turn") {
        return alive.filter((id) => rm[id] === "silencer");
      }
      if (step === "doctor_turn") {
        return alive.filter((id) => rm[id] === "doctor");
      }
      if (step === "detective_turn") {
        return alive.filter((id) => rm[id] === "detective");
      }
      return [];
    }

    _getNightStepMeta(step, nightNumber, stage = "active") {
      const isRoundOne = Number(nightNumber) === 1;
      const durs = this._cueDurationsMs || {};
      if (step === "night_intro") {
        return {
          character: "narrator",
          label: "حلّ الليل على المدينة",
          caption: "حلّ الليل على المدينة... الجميع يغلق عينيه الآن.",
          cueKey: "night_intro",
          durationMs: durs.night_intro || 6240,
          sfxType: "night"
        };
      }
      if (step === "mafia_turn") {
        const cueKey = stage === "closing" ? (isRoundOne ? "mafia_done_r1" : "mafia_done") : isRoundOne ? "mafia_wake_r1" : "mafia_wake";
        return {
          character: "mafia",
          label: "دور المافيا",
          caption:
            stage === "closing"
              ? isRoundOne
                ? "تم التعارف... المافيا يرجعون للنوم."
                : "تم الاغتيال... المافيا يرجعون للنوم."
              : isRoundOne
                ? "المافيا يصحون الآن للتعارف فقط... لا اغتيال في الليلة الأولى."
                : "المافيا يصحون الآن... اختاروا ضحيتكم بهدوء.",
          cueKey,
          durationMs: durs[cueKey] || 6000,
          sfxType: null
        };
      }
      if (step === "silencer_turn") {
        const cueKey = stage === "closing" ? "silencer_done" : "silencer_wake";
        return {
          character: "silencer",
          label: "دور المُسكّت",
          caption:
            stage === "closing"
              ? "تم التسكيت... المُسكّت يرجع للنوم."
              : "المُسكّت يصحو الآن... اختر من ستُسكِته في النهار.",
          cueKey,
          durationMs: durs[cueKey] || 5400,
          sfxType: null
        };
      }
      if (step === "doctor_turn") {
        const cueKey = stage === "closing" ? "doctor_done" : "doctor_wake";
        return {
          character: "doctor",
          label: "دور الطبيب",
          caption:
            stage === "closing"
              ? "تمت الحماية... الطبيب يرجع للنوم."
              : isRoundOne
                ? "الطبيب يصحو الآن... اختر من ستحميه (حماية تدريبية — لا إقصاء في الليلة الأولى)."
                : "الطبيب يصحو الآن... اختر من ستحميه هذه الليلة.",
          cueKey,
          durationMs: durs[cueKey] || (stage === "closing" ? 4776 : 5472),
          sfxType: null
        };
      }
      if (step === "detective_turn") {
        const cueKey = stage === "closing" ? "detective_done" : "detective_wake";
        return {
          character: "detective",
          label: "دور المحقق",
          caption:
            stage === "closing"
              ? "تم التحقق... المحقق يرجع للنوم."
              : "المحقق يصحو الآن... اختر لاعباً للتحقق منه.",
          cueKey,
          durationMs: durs[cueKey] || 5800,
          sfxType: null
        };
      }
      return {
        character: "narrator",
        label: "انتهت أدوار الليل",
        caption: "انتهت جميع أدوار الليل... بانتظار المُقدّم لتأكيد بداية النهار.",
        cueKey: "night_awaiting_host",
        durationMs: durs.night_awaiting_host || 6576,
        sfxType: null
      };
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

    getMafiaStoryTemplates() {
      return MAFIA_STORY_TEMPLATES;
    }

    /**
     * اختيار قالب قصصي متجدد للحدث والشخصية المختارة مع منع تكرار نفس القالب مرتين متتاليتين
     */
    pickMafiaStoryTemplate(eventType, persona = null, { randomFn = Math.random } = {}) {
      const eventKey = String(eventType || "").trim();
      const eventBucket = MAFIA_STORY_TEMPLATES[eventKey];
      if (!eventBucket) return null;
      const personaKey = normalizePersonaKey(persona || readActiveMafiaNarratorPersona());
      const pool = Array.isArray(eventBucket[personaKey]) && eventBucket[personaKey].length > 0
        ? eventBucket[personaKey]
        : eventBucket.dramatic || [];
      if (pool.length === 0) return null;

      const histKey = `${eventKey}:${personaKey}`;
      const prevIdx = Number.isInteger(this._lastStoryTemplateIdx[histKey]) ? this._lastStoryTemplateIdx[histKey] : -1;
      let chosenIdx = 0;
      if (pool.length === 1) {
        chosenIdx = 0;
      } else {
        const rand = typeof randomFn === "function" ? randomFn : Math.random;
        let candidate = Math.floor(Math.max(0, Math.min(0.999999, Number(rand()) || 0)) * pool.length);
        if (candidate === prevIdx) {
          candidate = (candidate + 1 + Math.floor((Number(rand()) || 0) * (pool.length - 1))) % pool.length;
        }
        chosenIdx = candidate;
      }
      this._lastStoryTemplateIdx[histKey] = chosenIdx;
      return {
        index: chosenIdx,
        persona: personaKey,
        eventType: eventKey,
        template: pool[chosenIdx]
      };
    }

    /**
     * بناء كائن narratorPayload المنظّم للأحداث الديناميكية في المافيا
     */
    buildMafiaNarratorPayload(
      eventType,
      { playerNames = [], roleLabel = "", persona = null, extraReveal = "", useSuspenseBeat = null } = {}
    ) {
      const cleanNames = (Array.isArray(playerNames) ? playerNames : [playerNames])
        .map((n) => String(n || "").trim())
        .filter(Boolean);
      const joinedNames = joinArabicNamesList(cleanNames);
      const singleName = cleanNames[0] || joinedNames || "";
      const safeRole = String(roleLabel || "").trim();
      const picked = this.pickMafiaStoryTemplate(eventType, persona);

      if (!picked || !picked.template) {
        const fallbackFull = [joinedNames, safeRole, extraReveal].filter(Boolean).join(" — ").trim();
        return {
          eventType: String(eventType || "custom"),
          persona: normalizePersonaKey(persona || readActiveMafiaNarratorPersona()),
          playerNames: cleanNames,
          roleLabel: safeRole,
          leadIn: "",
          nameSegment: joinedNames,
          revealSegment: String(extraReveal || "").trim(),
          fullText: fallbackFull,
          useSuspenseBeat: Boolean(useSuspenseBeat)
        };
      }

      const ctx = { singleName, joinedNames, roleLabel: safeRole };
      const leadIn = interpolateStorySegment(picked.template.leadIn, ctx);
      const nameSegment = interpolateStorySegment(picked.template.nameSegment, ctx);
      const baseReveal = interpolateStorySegment(picked.template.revealSegment, ctx);
      const revealSegment = [baseReveal, String(extraReveal || "").trim()].filter(Boolean).join(" ").trim();
      const fullText = [leadIn, nameSegment, revealSegment].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      const suspenseFlag =
        typeof useSuspenseBeat === "boolean"
          ? useSuspenseBeat
          : MAFIA_SUSPENSE_EVENTS.has(picked.eventType) && Boolean(nameSegment);

      return {
        eventType: picked.eventType,
        persona: picked.persona,
        playerNames: cleanNames,
        roleLabel: safeRole,
        leadIn,
        nameSegment,
        revealSegment,
        fullText,
        useSuspenseBeat: suspenseFlag
      };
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
      const isContinuingOol = prevPublic.gameType === "out_of_loop";
      const prevRawScores = isContinuingOol
        ? (prevPublic.playerScores || prevPublic.scores || {})
        : {};
      const prevScores = (prevRawScores && typeof prevRawScores === "object") ? { ...prevRawScores } : {};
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
        scoringMode: "individual",
        scores: prevScores,
        playerScores: prevScores,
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
      await sync._updateStatePatch({
        scoringMode: "individual",
        playerScores: prevScores,
        updatedAt: now
      });

      return { ok: true, roundId };
    }

    async adjustOutOfLoopPlayerScore(playerId, delta) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !playerId) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "out_of_loop") return false;
      const pid = String(playerId).trim();
      const baseScores = { ...(pg.public.playerScores || pg.public.scores || {}) };
      const curVal = Number(baseScores[pid]) || 0;
      const nextVal = Math.max(0, curVal + (Number(delta) || 0));
      baseScores[pid] = nextVal;
      const now = sync.getServerNow();
      await sync.updatePartyPublic({
        scores: baseScores,
        playerScores: baseScores,
        updatedAt: now
      });
      await sync._updateStatePatch({
        scoringMode: "individual",
        playerScores: baseScores,
        updatedAt: now
      });
      return true;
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
      const scores = { ...(pg.public.playerScores || pg.public.scores || {}) };
      const aliveList = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds : Object.keys(roomPlayers);
      aliveList.forEach((pid) => {
        if (roomPlayers[pid] && roomPlayers[pid].role !== "audience" && !Number.isFinite(Number(scores[pid]))) {
          scores[pid] = 0;
        }
      });

      Object.keys(actions || {}).forEach((voterId) => {
        const act = actions[voterId];
        if (!act || !act.targetId) return;
        counts[act.targetId] = (counts[act.targetId] || 0) + 1;
        // كل لاعب يصوّت بشكل صحيح على الخارج عن السالفة يكسب +100 نقطة فردية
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

      // إذا نجا الخارج عن السالفة من التصويت (لم يحصل على أعلى الأصوات) يكسب +100 نقطة نجاة
      const topVotes = voteTally.length > 0 ? voteTally[0].votes : 0;
      const topVotedIds = new Set(
        voteTally.filter((v) => v.votes === topVotes && topVotes > 0).map((v) => v.targetId)
      );
      const survivedOutOfLoopIds = outOfLoopIds.filter((id) => !topVotedIds.has(id));
      survivedOutOfLoopIds.forEach((id) => {
        scores[id] = (Number(scores[id]) || 0) + 100;
      });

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
        playerScores: scores,
        revealBanner: {
          icon: "🕵️",
          title: `اللي برا السالفة: ${exposedNames.join(" و ")}!`,
          subtitle:
            survivedOutOfLoopIds.length > 0
              ? "نجا من التصويت (+100 نقطة)! والفرصة الأخيرة الآن لتخمين الكلمة السرية (+150)"
              : "الفرصة الأخيرة الآن — هل سيخمّن الكلمة السرية الصحيحة (+150)؟",
          outcome: "exposed",
          survivedOutOfLoopIds,
          voteTally
        },
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      });
      await sync._updateStatePatch({
        scoringMode: "individual",
        playerScores: scores,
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
      const scores = { ...(pg.public.playerScores || pg.public.scores || {}) };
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
        playerScores: scores,
        revealBanner: {
          icon: guessCorrect ? "🔥" : "🏆",
          title: guessCorrect
            ? `نجا ${exposedNames.join(" و ")} وخمّن الكلمة بنجاح!`
            : "انكشف خارج السالفة! لم ينجح التخمين",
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

      // حفظ النقاط الفردية للاعبين فقط (بدون أي تقسيم فريق أول / فريق ثاني في مين برا السالفة)
      await sync._updateStatePatch({
        scoringMode: "individual",
        playerScores: scores,
        updatedAt: now
      });

      return true;
    }

    /* =========================================================================
       2) لعبة «المافيا» (Mafia — الجولة الأولى بلا إقصاء + المُسكّت + الدفاع وإعادة التصويت)
       ========================================================================= */
    async startMafia({
      mafiaCount = null,
      silencerEnabled = null,
      doctorEnabled = true,
      detectiveEnabled = true,
      nightSec = 35,
      discussionSec = 90,
      defenseSec = 45
    } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) {
        return { ok: false, error: "المُقدّم فقط يمكنه بدء لعبة المافيا." };
      }

      const players = getActiveRoomPlayers(sync._lastRoomData);
      if (players.length < 4) {
        return { ok: false, error: "تحتاج لعبة «المافيا» إلى 4 لاعبين متصلين على الأقل (غير الجمهور)." };
      }

      const rec = getRecommendedMafiaCounts(players.length);
      const maxMafiaTeam = Math.max(1, Math.floor((players.length - 1) / 2));
      const useSilencer = silencerEnabled === null || silencerEnabled === undefined ? players.length >= 5 : Boolean(silencerEnabled);

      let regularMafiaCount = Math.max(1, Math.min(maxMafiaTeam, Number(mafiaCount) || rec.mafiaCount));
      let silencerCount = 0;
      if (useSilencer) {
        silencerCount = 1;
        if (maxMafiaTeam === 1) {
          // في 4 لاعبين: عضو مافيا واحد فقط (المُسكّت) حتى لا تنتهي اللعبة فوراً
          regularMafiaCount = 0;
        } else {
          // ضمان أن مجموع (مافيا + مُسكّت) لا يتجاوز الحد العادل للفريق
          regularMafiaCount = Math.max(1, Math.min(maxMafiaTeam - 1, regularMafiaCount));
        }
      }

      const totalMafiaTeam = regularMafiaCount + silencerCount;
      const hasDoc = Boolean(doctorEnabled) && players.length - totalMafiaTeam >= 2;
      const hasDet = Boolean(detectiveEnabled) && players.length - totalMafiaTeam - (hasDoc ? 1 : 0) >= 2;

      const roleBag = [];
      for (let i = 0; i < regularMafiaCount; i++) roleBag.push("mafia");
      if (silencerCount > 0) roleBag.push("silencer");
      if (hasDoc) roleBag.push("doctor");
      if (hasDet) roleBag.push("detective");
      while (roleBag.length < players.length) roleBag.push("citizen");

      const shuffledRoles = shuffle(roleBag);
      const roleMap = {};
      players.forEach((p, idx) => {
        roleMap[p.id] = shuffledRoles[idx];
      });

      const mafiaTeamIds = players.filter((p) => isMafiaTeamRole(roleMap[p.id])).map((p) => p.id);
      const roundId = generateRoundId("maf");
      const now = sync.getServerNow();

      const secretsMap = {};
      players.forEach((p) => {
        const rId = roleMap[p.id];
        const meta = MAFIA_ROLES[rId] || MAFIA_ROLES.citizen;
        const isOnMafiaTeam = isMafiaTeamRole(rId);
        const allies = isOnMafiaTeam
          ? mafiaTeamIds
              .filter((id) => id !== p.id)
              .map((id) => {
                const ally = players.find((x) => x.id === id);
                if (!ally) return "";
                const aMeta = MAFIA_ROLES[roleMap[id]] || MAFIA_ROLES.mafia;
                return `${ally.name} (${aMeta.icon} ${aMeta.label})`;
              })
              .filter(Boolean)
          : null;
        const allyIds = isOnMafiaTeam ? mafiaTeamIds.filter((id) => id !== p.id) : null;
        secretsMap[p.id] = {
          gameType: "mafia",
          roundId,
          role: meta.id,
          roleLabel: meta.label,
          roleIcon: meta.icon,
          roleTeam: meta.team,
          roleDescription: meta.description,
          mafiaAllies: allies && allies.length > 0 ? allies : null,
          mafiaAllyIds: allyIds && allyIds.length > 0 ? allyIds : null,
          lastSilencedPlayerId: null,
          detectiveResult: null
        };
      });

      const summaryParts = [];
      if (regularMafiaCount > 0) summaryParts.push(`${regularMafiaCount} مافيا`);
      if (silencerCount > 0) summaryParts.push("مُسكّت");
      if (hasDoc) summaryParts.push("طبيب");
      if (hasDet) summaryParts.push("محقق");

      const publicState = {
        gameType: "mafia",
        roundId,
        roundNumber: 1,
        nightNumber: 1,
        revoteCount: 0,
        isRevote: false,
        phase: "role_reveal",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        nightSec: Math.max(15, Math.min(120, Number(nightSec) || 35)),
        discussionSec: Math.max(30, Math.min(240, Number(discussionSec) || 90)),
        defenseSec: Math.max(15, Math.min(120, Number(defenseSec) || 45)),
        silencerEnabled: silencerCount > 0,
        doctorEnabled: hasDoc,
        detectiveEnabled: hasDet,
        silencedPlayerId: null,
        silencedPlayerName: null,
        defenseState: null,
        nightStep: null,
        nightStepStage: null,
        nightStepOrder: [],
        nightStepIndex: 0,
        nightStepSeq: 0,
        nightStepLabel: null,
        nightStepActionPhase: null,
        nightStepEndsAtServer: null,
        narratorCharacter: "narrator",
        narratorCueKey: null,
        narratorCaption: null,
        narratorSpeechKey: null,
        narratorPayload: null,
        categoryName: `المافيا (${summaryParts.join(" • ")})`,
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
        roundNumber: 1,
        revoteCount: 0,
        lastSilencedPlayerId: null,
        detectiveAnsweredNights: {},
        nightStepSeq: 0
      };

      this._clearNightStepTimer();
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
      const now = sync.getServerNow();

      this._clearNightStepTimer();

      // تحديث lastSilencedPlayerId و silencerCanKill على جوال المُسكّت لمنع تسكيت نفس اللاعب ليلتين متتاليتين
      const roleMap = (pg.hostPrivate && pg.hostPrivate.roleMap) || {};
      const lastSilencedId = (pg.hostPrivate && pg.hostPrivate.lastSilencedPlayerId) || null;
      const silencerId = Object.keys(roleMap).find((id) => roleMap[id] === "silencer");
      const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds : [];
      if (silencerId) {
        const hasRegularMafiaAlive = aliveIds.some((id) => roleMap[id] === "mafia");
        await sync.writePlayerSecretPatch(silencerId, {
          lastSilencedPlayerId: lastSilencedId,
          silencerCanKill: !hasRegularMafiaAlive && nightNumber >= 2
        });
      }

      const order = this._buildMafiaNightStepOrder(roleMap, nightNumber);
      const introMs = Math.max(800, Number(this._timingConfig.introMs) || 6800);
      const meta = this._getNightStepMeta("night_intro", nightNumber, "active");
      const nextSeq = (Number(pg.public && pg.public.nightStepSeq) || Number(pg.hostPrivate && pg.hostPrivate.nightStepSeq) || 0) + 1;

      await sync.updatePartyHostPrivate({
        nightNumber,
        roundNumber: nightNumber,
        revoteCount: 0,
        nightStepOrder: order,
        nightStepSeq: nextSeq
      });

      await sync.updatePartyPublic({
        nightNumber,
        roundNumber: nightNumber,
        revoteCount: 0,
        isRevote: false,
        phase: "night",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        nightStep: "night_intro",
        nightStepStage: "active",
        nightStepOrder: order,
        nightStepIndex: 0,
        nightStepSeq: nextSeq,
        nightStepLabel: meta.label,
        nightStepActionPhase: null,
        nightStepStartedAtServer: now,
        nightStepEndsAtServer: now + introMs,
        narratorCharacter: meta.character,
        narratorCueKey: meta.cueKey,
        narratorCaption: meta.caption,
        narratorSpeechKey: `${pg.public.roundId}:n${nightNumber}:night_intro:active:${nextSeq}`,
        narratorPayload: null,
        silencedPlayerId: null,
        silencedPlayerName: null,
        defenseState: null,
        actedPlayerIds: {},
        votedPlayerIds: {},
        revealBanner: null,
        sfx: { type: "night", ts: now },
        updatedAt: now
      });

      this._scheduleNightStep(
        this._makeNightStepTimerKey(pg.public.roundId, nightNumber, "night_intro", "active", nextSeq),
        introMs,
        () => this._enterMafiaNightStep(1, { forcedOrder: order, forcedNightNum: nightNumber })
      );
      this._ensureNightFailsafeWatchdog();

      return true;
    }

    async _enterMafiaNightStep(stepIndex, { forcedOrder = null, forcedNightNum = null } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || this._nightStepTransitionBusy) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || pg.public.phase !== "night") return false;

      const roleMap = (pg.hostPrivate && pg.hostPrivate.roleMap) || {};
      const nightNumber = Number(forcedNightNum) || Number(pg.public.nightNumber) || 1;
      const order =
        Array.isArray(forcedOrder) && forcedOrder.length > 0
          ? forcedOrder
          : Array.isArray(pg.public.nightStepOrder) && pg.public.nightStepOrder.length > 0
            ? pg.public.nightStepOrder
            : this._buildMafiaNightStepOrder(roleMap, nightNumber);

      const safeIdx = Math.max(0, Math.min(order.length - 1, Number(stepIndex) || 0));
      const step = order[safeIdx] || "night_awaiting_host";
      const isAwaitingHost = step === "night_awaiting_host";
      const stage = isAwaitingHost ? "waiting_host" : "active";

      // منع دخول نفس الخطوة والمرحلة مرتين (يمنع تكرار تشغيل مقطع الراوي أبداً!)
      if (
        Number(pg.public.nightNumber) === nightNumber &&
        pg.public.nightStep === step &&
        pg.public.nightStepStage === stage
      ) {
        return false;
      }

      this._nightStepTransitionBusy = true;
      try {
        const meta = this._getNightStepMeta(step, nightNumber, stage);
        const actionPhase = this._getNightStepActionPhase(nightNumber, step);
        const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds : [];
        const expectedIds = isAwaitingHost
          ? []
          : this._getNightStepExpectedActorIds(step, aliveIds, roleMap, nightNumber);
        const isDecoy = !isAwaitingHost && step !== "night_intro" && expectedIds.length === 0;

        const now = sync.getServerNow();
        let endsAtServer = null;
        let decoyDelayMs = 0;
        if (isDecoy) {
          const extraMs = Math.max(400, Number(this._timingConfig.decoyExtraMs) || 2500);
          decoyDelayMs = (Number(meta.durationMs) || 5500) + extraMs;
          endsAtServer = now + decoyDelayMs;
        }

        const nextSeq = (Number(pg.public && pg.public.nightStepSeq) || Number(pg.hostPrivate && pg.hostPrivate.nightStepSeq) || 0) + 1;
        this._clearNightStepTimer();

        const stepPatch = {
          nightStep: step,
          nightStepStage: stage,
          nightStepOrder: order,
          nightStepIndex: safeIdx,
          nightStepSeq: nextSeq,
          nightStepLabel: meta.label,
          nightStepActionPhase: actionPhase,
          nightStepStartedAtServer: now,
          nightStepEndsAtServer: endsAtServer,
          narratorCharacter: meta.character,
          narratorCueKey: meta.cueKey || null,
          narratorCaption: meta.caption,
          narratorSpeechKey: `${pg.public.roundId}:n${nightNumber}:${step}:${stage}:${nextSeq}`,
          narratorPayload: null,
          updatedAt: now
        };
        if (meta.sfxType) {
          stepPatch.sfx = { type: meta.sfxType, ts: now };
        }
        await sync.updatePartyPublic(stepPatch);

        if (isDecoy && decoyDelayMs > 0) {
          // دور وهمي لحماية سرّ خروج صاحب الدور (Anti-Leak Decoy Turn)
          this._scheduleNightStep(
            this._makeNightStepTimerKey(pg.public.roundId, nightNumber, step, "active", nextSeq, "decoy"),
            decoyDelayMs,
            () => this._completeCurrentMafiaNightStep({ reason: "decoy" })
          );
        }

        return true;
      } finally {
        this._nightStepTransitionBusy = false;
      }
    }

    async _completeCurrentMafiaNightStep({ reason = "done" } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || this._nightStepTransitionBusy) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || pg.public.phase !== "night") return false;

      const step = pg.public.nightStep;
      if (!step || step === "night_awaiting_host") return false;

      const nightNumber = Number(pg.public.nightNumber) || 1;
      const roleMap = (pg.hostPrivate && pg.hostPrivate.roleMap) || {};
      const order =
        Array.isArray(pg.public.nightStepOrder) && pg.public.nightStepOrder.length > 0
          ? pg.public.nightStepOrder
          : this._buildMafiaNightStepOrder(roleMap, nightNumber);
      const curIdx = Math.max(0, order.indexOf(step));
      const nextIdx = Math.min(order.length - 1, curIdx + 1);

      if (step === "night_intro" || pg.public.nightStepStage === "closing") {
        return this._enterMafiaNightStep(nextIdx, { forcedOrder: order, forcedNightNum: nightNumber });
      }

      this._nightStepTransitionBusy = true;
      try {
        const wakeMeta = this._getNightStepMeta(step, nightNumber, "active");
        const meta = this._getNightStepMeta(step, nightNumber, "closing");
        const padMs = Math.max(200, Number(this._timingConfig.closingPadMs) || 550);
        const now = sync.getServerNow();
        // إذا أتم اللاعبون إجراءهم سريعاً قبل انتهاء مقطع النداء الصوتي (wake)، نضيف المتبقي من النداء لمدة الإغلاق
        // حتى يكتمل مقطع النداء ثم مقطع الإغلاق بالكامل بدون أي تخطّي أو تقطيع!
        const stepStartedAt = Number(pg.public.nightStepStartedAtServer) || 0;
        const wakeRemainingMs =
          stepStartedAt > 0 && reason !== "host_skip"
            ? Math.max(0, (Number(wakeMeta.durationMs) || 0) - (now - stepStartedAt))
            : 0;
        const closingMs = wakeRemainingMs + (Number(meta.durationMs) || 5000) + padMs;
        const nextSeq = (Number(pg.public && pg.public.nightStepSeq) || Number(pg.hostPrivate && pg.hostPrivate.nightStepSeq) || 0) + 1;

        this._clearNightStepTimer();
        await sync.updatePartyPublic({
          nightStep: step,
          nightStepStage: "closing",
          nightStepSeq: nextSeq,
          nightStepLabel: meta.label,
          nightStepActionPhase: null,
          nightStepStartedAtServer: now,
          nightStepEndsAtServer: now + closingMs,
          narratorCharacter: meta.character,
          narratorCueKey: meta.cueKey || null,
          narratorCaption: meta.caption,
          narratorSpeechKey: `${pg.public.roundId}:n${nightNumber}:${step}:closing:${nextSeq}`,
          narratorPayload: null,
          updatedAt: now
        });

        this._scheduleNightStep(
          this._makeNightStepTimerKey(pg.public.roundId, nightNumber, step, "closing", nextSeq),
          closingMs,
          () => this._enterMafiaNightStep(nextIdx, { forcedOrder: order, forcedNightNum: nightNumber })
        );

        return Boolean(reason);
      } finally {
        this._nightStepTransitionBusy = false;
      }
    }

    async skipCurrentMafiaNightStep() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || pg.public.phase !== "night") return false;
      if (pg.public.nightStep === "night_awaiting_host") {
        return this.confirmMafiaMorning();
      }
      return this._completeCurrentMafiaNightStep({ reason: "host_skip" });
    }

    async confirmMafiaMorning() {
      return this.resolveMafiaNight();
    }

    _checkMafiaWin(aliveIds, roleMap) {
      const aliveMafia = aliveIds.filter((id) => isMafiaTeamRole(roleMap[id])).length;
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
      const isRoundOne = nightNumber === 1;
      const resolveKey = `${pg.public.roundId}:night_${nightNumber}`;
      if (this._lastResolvedKey === resolveKey) return false;
      this._lastResolvedKey = resolveKey;
      this._clearNightStepTimer();
      this._stopNightFailsafeWatchdog();

      const [mafiaActs, silencerActs, doctorActs, legacyActs] = await Promise.all([
        sync.readPartyPhaseActions(pg.public.roundId, `night_${nightNumber}_mafia`),
        sync.readPartyPhaseActions(pg.public.roundId, `night_${nightNumber}_silencer`),
        sync.readPartyPhaseActions(pg.public.roundId, `night_${nightNumber}_doctor`),
        sync.readPartyPhaseActions(pg.public.roundId, `night_${nightNumber}`)
      ]);
      const roleMap = pg.hostPrivate.roleMap || {};
      const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds.slice() : [];
      const eliminatedIds = Array.isArray(pg.public.eliminatedPlayerIds) ? pg.public.eliminatedPlayerIds.slice() : [];
      const roomPlayers = (sync._lastRoomData && sync._lastRoomData.players) || {};
      const prevSilencedId = pg.hostPrivate.lastSilencedPlayerId || null;

      // حساب هدف المافيا بالأغلبية (ممنوع تماماً في الليلة الأولى!) + حماية الطبيب + اختيار المُسكّت
      const mafiaVotes = Object.create(null);
      let doctorProtectedId = null;
      let chosenSilenceId = null;

      const processActionBucket = (bucket) => {
        Object.keys(bucket || {}).forEach((pid) => {
          if (!aliveIds.includes(pid)) return;
          const act = bucket[pid];
          if (!act) return;
          if (
            !isRoundOne &&
            isMafiaTeamRole(roleMap[pid]) &&
            act.actionType === "kill" &&
            act.targetId &&
            aliveIds.includes(act.targetId) &&
            !isMafiaTeamRole(roleMap[act.targetId])
          ) {
            mafiaVotes[act.targetId] = (mafiaVotes[act.targetId] || 0) + 1;
          } else if (
            !isRoundOne &&
            roleMap[pid] === "doctor" &&
            act.actionType === "protect" &&
            act.targetId &&
            aliveIds.includes(act.targetId)
          ) {
            doctorProtectedId = act.targetId;
          } else if (
            roleMap[pid] === "silencer" &&
            act.actionType === "silence" &&
            act.targetId &&
            aliveIds.includes(act.targetId) &&
            !isMafiaTeamRole(roleMap[act.targetId]) &&
            act.targetId !== prevSilencedId
          ) {
            chosenSilenceId = act.targetId;
          }
        });
      };

      processActionBucket(legacyActs);
      processActionBucket(mafiaActs);
      processActionBucket(silencerActs);
      processActionBucket(doctorActs);

      let nextAlive = aliveIds;
      let nextElim = eliminatedIds;
      let eliminatedInfo = null;
      let savedByDoctor = false;

      if (!isRoundOne) {
        const sortedKills = Object.keys(mafiaVotes).sort((a, b) => mafiaVotes[b] - mafiaVotes[a]);
        const chosenVictimId = sortedKills[0] || null;
        savedByDoctor = Boolean(chosenVictimId && doctorProtectedId && chosenVictimId === doctorProtectedId);
        const victimId = chosenVictimId && !savedByDoctor ? chosenVictimId : null;

        if (victimId) {
          nextAlive = aliveIds.filter((id) => id !== victimId);
          nextElim = [...eliminatedIds, victimId];
          const vRole = MAFIA_ROLES[roleMap[victimId]] || MAFIA_ROLES.citizen;
          eliminatedInfo = {
            id: victimId,
            name: (roomPlayers[victimId] && roomPlayers[victimId].name) || "لاعب",
            role: vRole.id,
            roleLabel: vRole.label,
            roleIcon: vRole.icon
          };
        }
      }

      // إذا أُقصي اللاعب المُسكّت نفس الليلة فلا داعي لتسكيته في الصباح
      const activeSilencedId = chosenSilenceId && nextAlive.includes(chosenSilenceId) ? chosenSilenceId : null;
      const activeSilencedName = activeSilencedId
        ? (roomPlayers[activeSilencedId] && roomPlayers[activeSilencedId].name) || "لاعب"
        : null;

      await sync.updatePartyHostPrivate({
        lastSilencedPlayerId: activeSilencedId || null
      });

      const winnerTeam = isRoundOne ? null : this._checkMafiaWin(nextAlive, roleMap);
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

      const silenceNotice = activeSilencedName
        ? `🤐 تم تسكيت ${activeSilencedName} في هذه الجولة! ممنوع يتكلم طوال النقاش`
        : null;

      let morningBanner;
      if (isRoundOne) {
        morningBanner = {
          icon: "🌅",
          title: "الليلة الأولى هادئة — لا إقصاء في الجولة الأولى! ابدؤوا النقاش",
          subtitle: silenceNotice || "جميع سكان المدينة أحياء في الجولة الأولى — ابدؤوا النقاش بحذر!",
          outcome: "round1_peace",
          savedByDoctor: false,
          eliminatedPlayer: null,
          silencedNotice: silenceNotice
        };
      } else if (savedByDoctor) {
        morningBanner = {
          icon: "🩺✨",
          title: "نجح الطبيب في إنقاذ الضحية! لم يُقصَ أحد الليلة",
          subtitle: silenceNotice || "أشرق الصباح بسلام على جميع سكان المدينة — استعدوا للنقاش!",
          outcome: "saved",
          savedByDoctor: true,
          eliminatedPlayer: null,
          silencedNotice: silenceNotice
        };
      } else if (eliminatedInfo) {
        morningBanner = {
          icon: "🌅💀",
          title: `تم إقصاء ${eliminatedInfo.name} هذه الليلة`,
          subtitle: `كان دوره: ${eliminatedInfo.roleIcon} ${eliminatedInfo.roleLabel}`,
          outcome: "eliminated",
          savedByDoctor: false,
          eliminatedPlayer: eliminatedInfo,
          silencedNotice: silenceNotice
        };
      } else {
        morningBanner = {
          icon: "☀️🕊️",
          title: "ليلة هادئة! لم يُقصَ أحد الليلة",
          subtitle: silenceNotice || "نجا جميع سكان المدينة — حان وقت النقاش الصباحي!",
          outcome: "peaceful",
          savedByDoctor: false,
          eliminatedPlayer: null,
          silencedNotice: silenceNotice
        };
      }

      const activePersona = readActiveMafiaNarratorPersona();
      const silencedPayloadPart = activeSilencedName
        ? this.buildMafiaNarratorPayload("silenced", {
            playerNames: [activeSilencedName],
            persona: activePersona,
            useSuspenseBeat: false
          })
        : null;

      let morningPayload = null;
      let morningNarratorCaption = "";
      let morningCueKey = null;

      if (isRoundOne) {
        morningCueKey = "morning_peaceful_r1";
        if (silencedPayloadPart) {
          const r1Intro = "أشرق الصباح واستيقظت المدينة! الليلة الأولى هادئة بلا إقصاء.";
          morningPayload = {
            eventType: "silenced",
            persona: activePersona,
            playerNames: [activeSilencedName],
            roleLabel: "",
            leadIn: `${r1Intro} ${silencedPayloadPart.leadIn}`.trim(),
            nameSegment: silencedPayloadPart.nameSegment,
            revealSegment: silencedPayloadPart.revealSegment,
            fullText: `${r1Intro} ${silencedPayloadPart.fullText}`.trim(),
            useSuspenseBeat: false
          };
          morningNarratorCaption = morningPayload.fullText;
        } else {
          morningNarratorCaption = "أشرق الصباح... استيقظت المدينة! الليلة الأولى هادئة، لا إقصاء في الجولة الأولى!";
        }
      } else if (savedByDoctor) {
        morningCueKey = "morning_saved";
        morningPayload = this.buildMafiaNarratorPayload("saved", {
          playerNames: activeSilencedName ? [activeSilencedName] : [],
          persona: activePersona,
          extraReveal: silencedPayloadPart ? silencedPayloadPart.fullText : "",
          useSuspenseBeat: false
        });
        morningNarratorCaption = morningPayload.fullText;
      } else if (eliminatedInfo) {
        morningCueKey = "morning_eliminated";
        const namesForMorning = activeSilencedName
          ? [eliminatedInfo.name, activeSilencedName]
          : [eliminatedInfo.name];
        morningPayload = this.buildMafiaNarratorPayload("eliminated", {
          playerNames: [eliminatedInfo.name],
          roleLabel: eliminatedInfo.roleLabel,
          persona: activePersona,
          extraReveal: silencedPayloadPart ? silencedPayloadPart.fullText : "",
          useSuspenseBeat: true
        });
        morningPayload.playerNames = namesForMorning;
        morningNarratorCaption = morningPayload.fullText;
      } else if (silencedPayloadPart) {
        const calmIntro = "أشرق الصباح! ليلة هادئة لم يُقصَ فيها أحد.";
        morningPayload = {
          eventType: "silenced",
          persona: activePersona,
          playerNames: [activeSilencedName],
          roleLabel: "",
          leadIn: `${calmIntro} ${silencedPayloadPart.leadIn}`.trim(),
          nameSegment: silencedPayloadPart.nameSegment,
          revealSegment: silencedPayloadPart.revealSegment,
          fullText: `${calmIntro} ${silencedPayloadPart.fullText}`.trim(),
          useSuspenseBeat: false
        };
        morningNarratorCaption = morningPayload.fullText;
      } else {
        morningPayload = this.buildMafiaNarratorPayload("saved", {
          playerNames: [],
          persona: activePersona,
          useSuspenseBeat: false
        });
        morningNarratorCaption = "أشرق الصباح... ليلة هادئة! لم يُقصَ أحد هذه الليلة.";
        morningPayload.fullText = morningNarratorCaption;
      }

      await sync.updatePartyPublic({
        phase: "day_reveal",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        nightStep: null,
        nightStepStage: null,
        nightStepLabel: null,
        nightStepActionPhase: null,
        nightStepEndsAtServer: null,
        narratorCharacter: "narrator",
        narratorCueKey: morningCueKey,
        narratorCaption: morningNarratorCaption,
        narratorSpeechKey: `${pg.public.roundId}:n${nightNumber}:day_reveal`,
        narratorPayload: morningPayload,
        alivePlayerIds: nextAlive,
        eliminatedPlayerIds: nextElim,
        silencedPlayerId: activeSilencedId,
        silencedPlayerName: activeSilencedName,
        defenseState: null,
        revealBanner: morningBanner,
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
        narratorCueKey: null,
        narratorPayload: null,
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      });
      return true;
    }

    async startMafiaDayVoting({ isRevote = false } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia") return false;
      const dur = 45;
      const now = sync.getServerNow();
      const nightNum = Number(pg.public.nightNumber) || 1;
      const nextRevoteCount = isRevote ? (Number(pg.public.revoteCount) || 0) + 1 : Number(pg.public.revoteCount) || 0;

      await sync.updatePartyHostPrivate({ revoteCount: nextRevoteCount });
      const votePatch = {
        phase: "day_voting",
        revoteCount: nextRevoteCount,
        isRevote: Boolean(isRevote),
        defenseState: null,
        phaseDurationSec: dur,
        phaseEndsAtServer: now + dur * 1000,
        votedPlayerIds: {},
        narratorCueKey: isRevote && nextRevoteCount > 0 ? "revote_start" : null,
        narratorPayload: null,
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      };
      if (isRevote && nextRevoteCount > 0) {
        votePatch.narratorCharacter = "narrator";
        votePatch.narratorCaption = "تم طلب إعادة التصويت... صوّتوا الآن من جديد.";
        votePatch.narratorSpeechKey = `${pg.public.roundId}:n${nightNum}:r${nextRevoteCount}:revote_start`;
      }
      await sync.updatePartyPublic(votePatch);
      return true;
    }

    async resolveMafiaDayVoting() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "day_voting") return false;

      const nightNumber = Number(pg.public.nightNumber) || 1;
      const revoteCount = Number(pg.public.revoteCount) || 0;
      const phaseKey = `day_voting_${nightNumber}_r${revoteCount}`;
      const resolveKey = `${pg.public.roundId}:${phaseKey}`;
      if (this._lastResolvedKey === resolveKey) return false;
      this._lastResolvedKey = resolveKey;

      const actions = await sync.readPartyPhaseActions(pg.public.roundId, phaseKey);
      const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds.slice() : [];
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

      const playerCandidates = voteTally.filter((x) => x.targetId !== "skip");
      const topVotes = playerCandidates.length > 0 ? playerCandidates[0].votes : 0;
      const beatSkip = topVotes > 0 && topVotes > skipVotes;
      const accusedList = beatSkip
        ? playerCandidates
            .filter((x) => x.votes === topVotes)
            .map((x) => ({ id: x.targetId, name: x.targetName, votes: x.votes }))
        : [];

      const now = sync.getServerNow();

      // إذا لم يحصل أحد على أغلبية (تخطي التصويت أو صفر أصوات) -> الانتقال مباشرة لنتيجة النهار بدون إقصاء
      if (accusedList.length === 0) {
        const skipPayload = this.buildMafiaNarratorPayload("vote_tie", {
          playerNames: [],
          useSuspenseBeat: false
        });
        await sync.updatePartyPublic({
          phase: "day_result",
          phaseDurationSec: 0,
          phaseEndsAtServer: null,
          defenseState: null,
          narratorCharacter: "narrator",
          narratorCueKey: null,
          narratorCaption: skipPayload.fullText,
          narratorSpeechKey: `${pg.public.roundId}:n${nightNumber}:r${revoteCount}:vote_skip`,
          narratorPayload: skipPayload,
          revealBanner: {
            icon: "🕊️",
            title: "قررت المدينة تخطي الإقصاء اليوم",
            subtitle: "لم يحصل أي متّهم على أغلبية — تستعد المدينة لليلة جديدة...",
            outcome: "skipped",
            voteTally,
            eliminatedPlayer: null
          },
          sfx: { type: "vote-reveal", ts: now },
          updatedAt: now
        });
        return true;
      }

      // الانتقال التلقائي إلى مرحلة الدفاع عن النفس (day_defense) بدلاً من الإقصاء الفوري
      const defenseDur = Math.max(15, Math.min(120, Number(pg.public.defenseSec) || 45));
      const isTie = accusedList.length > 1;
      const accusedNamesArr = accusedList.map((a) => a.name);
      const accusedNames = accusedNamesArr.join(" و ");
      const defensePayload = this.buildMafiaNarratorPayload(isTie ? "vote_tie" : "defense", {
        playerNames: accusedNamesArr,
        useSuspenseBeat: false
      });
      const defenseState = {
        accused: accusedList,
        primaryAccusedId: accusedList[0].id,
        isTie,
        voteTally,
        timerPaused: false,
        remainingSec: defenseDur
      };

      await sync.updatePartyPublic({
        phase: "day_defense",
        phaseDurationSec: defenseDur,
        phaseEndsAtServer: now + defenseDur * 1000,
        defenseState,
        narratorCharacter: "narrator",
        narratorCueKey: "day_defense",
        narratorCaption: defensePayload.fullText || "انتهى التصويت... حانت لحظة الدفاع عن النفس.",
        narratorSpeechKey: `${pg.public.roundId}:n${nightNumber}:r${revoteCount}:day_defense`,
        narratorPayload: defensePayload,
        revealBanner: {
          icon: "⚖️",
          title: isTie ? `تعادل في الاتهام: ${accusedNames}` : `الدفاع عن النفس: ${accusedNames}`,
          subtitle: isTie
            ? `أمام المتعادلين (${topVotes} صوت لكل منهما) فرصة للدفاع قبل إعادة التصويت أو الحسم!`
            : `حصل على ${topVotes} صوت — استمعوا لدفاعه الآن قبل القرار النهائي!`,
          outcome: "defense",
          voteTally
        },
        sfx: { type: "defense", ts: now },
        updatedAt: now
      });

      return true;
    }

    async toggleMafiaDefenseTimer() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || pg.public.phase !== "day_defense") return false;
      const ds = pg.public.defenseState || {};
      const now = sync.getServerNow();

      if (ds.timerPaused) {
        const remSec = Math.max(5, Number(ds.remainingSec) || 30);
        await sync.updatePartyPublic({
          phaseEndsAtServer: now + remSec * 1000,
          defenseState: { ...ds, timerPaused: false, remainingSec: remSec },
          updatedAt: now
        });
      } else {
        const remSec =
          Number(pg.public.phaseEndsAtServer) > 0
            ? Math.max(0, Math.ceil((Number(pg.public.phaseEndsAtServer) - now) / 1000))
            : Number(ds.remainingSec) || 0;
        await sync.updatePartyPublic({
          phaseEndsAtServer: null,
          defenseState: { ...ds, timerPaused: true, remainingSec: remSec },
          updatedAt: now
        });
      }
      return true;
    }

    async revoteMafiaDayVoting() {
      return this.startMafiaDayVoting({ isRevote: true });
    }

    async confirmMafiaDefenseElimination(forcedTargetId = null) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia" || !pg.hostPrivate) return false;
      if (pg.public.phase !== "day_defense") return false;

      const ds = pg.public.defenseState || {};
      const aliveIds = Array.isArray(pg.public.alivePlayerIds) ? pg.public.alivePlayerIds.slice() : [];
      const eliminatedIds = Array.isArray(pg.public.eliminatedPlayerIds) ? pg.public.eliminatedPlayerIds.slice() : [];
      const roleMap = pg.hostPrivate.roleMap || {};
      const roomPlayers = (sync._lastRoomData && sync._lastRoomData.players) || {};

      const targetId =
        (forcedTargetId && aliveIds.includes(forcedTargetId) && forcedTargetId) ||
        (ds.primaryAccusedId && aliveIds.includes(ds.primaryAccusedId) && ds.primaryAccusedId) ||
        (Array.isArray(ds.accused) && ds.accused[0] && aliveIds.includes(ds.accused[0].id) && ds.accused[0].id) ||
        null;

      if (!targetId) {
        return this.acquitMafiaDefenseToNight();
      }

      const nextAlive = aliveIds.filter((id) => id !== targetId);
      const nextElim = [...eliminatedIds, targetId];
      const rMeta = MAFIA_ROLES[roleMap[targetId]] || MAFIA_ROLES.citizen;
      const eliminatedInfo = {
        id: targetId,
        name: (roomPlayers[targetId] && roomPlayers[targetId].name) || "لاعب",
        role: rMeta.id,
        roleLabel: rMeta.label,
        roleIcon: rMeta.icon
      };

      const winnerTeam = this._checkMafiaWin(nextAlive, roleMap);
      const now = sync.getServerNow();
      const voteTally = Array.isArray(ds.voteTally) ? ds.voteTally : [];

      if (winnerTeam) {
        return this._finalizeMafiaWinner(winnerTeam, nextAlive, nextElim, roleMap, roomPlayers, {
          icon: winnerTeam === "mafia" ? "🕵️👑" : "🏘️🏆",
          title: winnerTeam === "mafia" ? "فازت المافيا!" : "فاز المواطنون!",
          subtitle: `تم إقصاء ${eliminatedInfo.name} (${eliminatedInfo.roleIcon} ${eliminatedInfo.roleLabel}) وحُسمت الجولة!`,
          voteTally,
          eliminatedPlayer: eliminatedInfo
        });
      }

      const voteElimPayload = this.buildMafiaNarratorPayload("vote_eliminated", {
        playerNames: [eliminatedInfo.name],
        roleLabel: eliminatedInfo.roleLabel,
        useSuspenseBeat: true
      });
      const voteElimNight = Number(pg.public.nightNumber) || 1;

      await sync.updatePartyPublic({
        phase: "day_result",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        defenseState: null,
        narratorCharacter: "narrator",
        narratorCueKey: null,
        narratorCaption: voteElimPayload.fullText,
        narratorSpeechKey: `${pg.public.roundId}:n${voteElimNight}:vote_eliminated:${eliminatedInfo.id}`,
        narratorPayload: voteElimPayload,
        alivePlayerIds: nextAlive,
        eliminatedPlayerIds: nextElim,
        revealBanner: {
          icon: "🔨⚖️",
          title: `تم تأكيد إقصاء ${eliminatedInfo.name}`,
          subtitle: `الكشف الرسمي للدور: ${eliminatedInfo.roleIcon} ${eliminatedInfo.roleLabel}`,
          outcome: "voted_out",
          voteTally,
          eliminatedPlayer: eliminatedInfo
        },
        sfx: { type: "vote-reveal", ts: now },
        updatedAt: now
      });

      return true;
    }

    async acquitMafiaDefenseToNight() {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      const pg = sync.getHostPartyBundle();
      if (!pg.public || pg.public.gameType !== "mafia") return false;
      const nextNight = (Number(pg.public.nightNumber) || 1) + 1;
      return this.startMafiaNight(nextNight);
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
        const isMafiaSide = isMafiaTeamRole(rp.role);
        const won = (winnerTeam === "mafia" && isMafiaSide) || (winnerTeam === "citizens" && !isMafiaSide);
        scores[rp.id] = won ? 300 : 50;
      });

      const winnerEventType = winnerTeam === "mafia" ? "winner_mafia" : "winner_citizens";
      const winningNames = revealedPlayers
        .filter((rp) => (winnerTeam === "mafia" ? isMafiaTeamRole(rp.role) : !isMafiaTeamRole(rp.role)))
        .map((rp) => rp.name)
        .filter(Boolean);
      const winnerPayload = this.buildMafiaNarratorPayload(winnerEventType, {
        playerNames: winningNames,
        useSuspenseBeat: true
      });

      await sync.updatePartyPublic({
        phase: "summary",
        phaseDurationSec: 0,
        phaseEndsAtServer: null,
        nightStep: null,
        nightStepStage: null,
        nightStepLabel: null,
        nightStepActionPhase: null,
        nightStepEndsAtServer: null,
        narratorCharacter: "narrator",
        narratorCueKey: null,
        narratorCaption: winnerPayload.fullText || `${bannerBase.title || "انتهت اللعبة!"} ${bannerBase.subtitle || ""}`.trim(),
        narratorSpeechKey: `${(sync.getHostPartyBundle().public && sync.getHostPartyBundle().public.roundId) || "maf"}:summary:${now}`,
        narratorPayload: winnerPayload,
        defenseState: null,
        silencedPlayerId: null,
        silencedPlayerName: null,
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
       2ج) لعبة «تحدي الجمهور» (Family Feud) الأصلية داخل غرف Taaleelah TV (Zero-Leak)
       ========================================================================= */
    async ensureFeudBank() {
      return ensureFeudBankLoaded();
    }

    getFeudPacks() {
      const bank = typeof window !== "undefined" ? window.SeenJeemFamilyFeudBank : null;
      if (bank && typeof bank.getPackList === "function") {
        return bank.getPackList().filter((p) => p && p.id !== "ff_fast_money");
      }
      return [{ id: "all", label: "شامل / عشوائي", icon: "🎲", count: 25 }];
    }

    _stopFeudFastMoneyTimer() {
      if (this._feudFmTimerInterval) {
        clearInterval(this._feudFmTimerInterval);
        this._feudFmTimerInterval = null;
      }
    }

    _clearFeudDupTimer() {
      if (this._feudDupTimer) {
        clearTimeout(this._feudDupTimer);
        this._feudDupTimer = null;
      }
    }

    _buildFeudRoundPayload(q, roundIndex, totalRounds, teamNames, scores, roundId, now) {
      const multiplier = getFeudRoundMultiplier(roundIndex);
      const roundKey = `feud_r${roundIndex + 1}_${now.toString(36)}`;
      const allAnswers = (Array.isArray(q && q.answers) ? q.answers : []).map((a, idx) => ({
        idx,
        rank: idx + 1,
        text: String(a.text || ""),
        points: Number(a.points) || 0,
        aliases: Array.isArray(a.aliases) ? a.aliases.slice() : [],
        revealed: false
      }));

      const publicRound = {
        gameType: "audience_challenge",
        roundId,
        phase: "faceoff",
        roundIndex,
        roundNumber: roundIndex + 1,
        totalRounds,
        roundKey,
        multiplier,
        question: String((q && q.question) || ""),
        teamNames: teamNames.slice(),
        scores: scores.slice(),
        roundPot: 0,
        activeTeamIdx: null,
        stealTeamIdx: null,
        strikes: 0,
        awardedToTeam: null,
        buzzWinner: null,
        faceOff: {
          firstTeamIdx: null,
          firstPoints: null,
          secondTeamIdx: null,
          secondPoints: null,
          winnerTeamIdx: null,
          awaitingCounter: false
        },
        answers: sanitizeFeudPublicAnswers(allAnswers),
        fastMoneyPublic: null,
        lastStrikeEvent: null,
        sfx: { type: multiplier >= 2 ? "reveal" : "reveal", ts: now },
        updatedAt: now
      };

      return { publicRound, allAnswers, roundKey };
    }

    async startAudienceChallenge({ packId = "all", totalRounds = 4, enableFastMoney = true, teamNames = null } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost() || !sync._lastRoomData) {
        return { ok: false, error: "المُقدّم فقط يمكنه بدء لعبة تحدي الجمهور." };
      }

      this._stopFeudFastMoneyTimer();
      this._clearFeudDupTimer();

      const bank = await ensureFeudBankLoaded();
      const roundsCount = [3, 4, 5].includes(Number(totalRounds)) ? Number(totalRounds) : 4;
      let deck = [];
      if (bank && typeof bank.drawQuestionsForMatch === "function") {
        deck = bank.drawQuestionsForMatch(roundsCount, packId || "all") || [];
      }
      if (!deck || deck.length === 0) {
        return { ok: false, error: "تعذّر تحميل بنك أسئلة تحدي الجمهور — حاول اختيار حزمة «شامل»." };
      }

      const st = (sync._lastRoomData && sync._lastRoomData.state) || {};
      const tA = String((teamNames && (teamNames.A || teamNames[0])) || (st.teamNames && st.teamNames.A) || "الفريق الأول").trim().slice(0, 22) || "الفريق الأول";
      const tB = String((teamNames && (teamNames.B || teamNames[1])) || (st.teamNames && st.teamNames.B) || "الفريق الثاني").trim().slice(0, 22) || "الفريق الثاني";
      const resolvedNames = [tA, tB];
      const scores = [0, 0];
      const roundId = generateRoundId("feud");
      const now = sync.getServerNow();

      const firstQ = deck[0];
      if (bank && typeof bank.markQuestionPlayed === "function" && firstQ && firstQ.id) {
        bank.markQuestionPlayed(firstQ.id);
      }

      const { publicRound, allAnswers, roundKey } = this._buildFeudRoundPayload(
        firstQ,
        0,
        deck.length,
        resolvedNames,
        scores,
        roundId,
        now
      );

      const hostPrivate = {
        gameType: "audience_challenge",
        roundId,
        roundKey,
        packId: packId || "all",
        enableFastMoney: enableFastMoney !== false,
        deck: deck.map((q) => ({
          id: q.id || "",
          pack: q.pack || "daily_life",
          question: q.question || "",
          answers: (Array.isArray(q.answers) ? q.answers : []).map((a) => ({
            text: a.text || "",
            points: Number(a.points) || 0,
            aliases: Array.isArray(a.aliases) ? a.aliases.slice() : []
          }))
        })),
        question: publicRound.question,
        allAnswers,
        fastMoneyPrivate: null,
        updatedAt: now
      };

      await sync.writePartyGameStart({
        publicState: publicRound,
        secretsMap: {},
        hostPrivate,
        activeGame: "audience_challenge",
        activeGameName: "تحدي الجمهور"
      });
      await sync._updateStatePatch({
        teamNames: { A: tA, B: tB },
        teamScores: { A: 0, B: 0 },
        roundId: roundKey,
        updatedAt: now
      });
      await sync.setPartyBuzzerState({ open: true, roundId: roundKey });

      return { ok: true, roundId, roundKey };
    }

    async _syncFeudState(publicPatch, hostPrivatePatch = null, { syncTeamScores = null } = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return false;
      if (hostPrivatePatch) {
        await sync.updatePartyHostPrivate(hostPrivatePatch);
      }
      if (publicPatch) {
        await sync.updatePartyPublic(publicPatch);
      }
      if (Array.isArray(syncTeamScores)) {
        await sync._updateStatePatch({
          teamScores: { A: Number(syncTeamScores[0]) || 0, B: Number(syncTeamScores[1]) || 0 },
          updatedAt: sync.getServerNow()
        });
      }
      return true;
    }

    async _loadFeudRoundByIndex(nextIdx) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return { ok: false };
      const pg = sync.getHostPartyBundle();
      const pub = pg && pg.public;
      const priv = pg && pg.hostPrivate;
      if (!pub || !priv || pub.gameType !== "audience_challenge") return { ok: false };

      const deck = Array.isArray(priv.deck) ? priv.deck : [];
      if (nextIdx >= deck.length) {
        if (priv.enableFastMoney !== false) {
          return this.dispatchFeudHostAction("START_FAST_MONEY");
        }
        return this.dispatchFeudHostAction("FINISH_GAME");
      }

      const q = deck[nextIdx];
      const bank = typeof window !== "undefined" ? window.SeenJeemFamilyFeudBank : null;
      if (bank && typeof bank.markQuestionPlayed === "function" && q && q.id) {
        bank.markQuestionPlayed(q.id);
      }

      const now = sync.getServerNow();
      const teamNames = Array.isArray(pub.teamNames) ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(pub.scores) ? pub.scores : [0, 0];
      const { publicRound, allAnswers, roundKey } = this._buildFeudRoundPayload(
        q,
        nextIdx,
        deck.length,
        teamNames,
        scores,
        pub.roundId,
        now
      );

      await this._syncFeudState(publicRound, {
        roundKey,
        question: publicRound.question,
        allAnswers,
        fastMoneyPrivate: null,
        updatedAt: now
      });
      await sync._updateStatePatch({ roundId: roundKey, updatedAt: now });
      await sync.setPartyBuzzerState({ open: true, roundId: roundKey });
      return { ok: true };
    }

    async dispatchFeudHostAction(type, payload = {}) {
      const sync = window.TaaleelahTvRoomSync;
      if (!sync || !sync._isCurrentHost()) return { ok: false, error: "المُقدّم فقط يمكنه تنفيذ هذا الإجراء." };
      const pg = sync.getHostPartyBundle();
      const pub = pg && pg.public;
      const priv = pg && pg.hostPrivate;
      if (!pub || !priv || pub.gameType !== "audience_challenge") {
        return { ok: false, error: "لا توجد جولة «تحدي الجمهور» نشطة حالياً." };
      }

      const now = sync.getServerNow();
      const teamNames = Array.isArray(pub.teamNames) ? pub.teamNames.slice() : ["الفريق الأول", "الفريق الثاني"];
      const scores = Array.isArray(pub.scores) ? pub.scores.map((n) => Number(n) || 0) : [0, 0];
      const allAnswers = (Array.isArray(priv.allAnswers) ? priv.allAnswers : []).map((a) => ({ ...a }));
      const mult = Number(pub.multiplier) || 1;
      const fo = {
        firstTeamIdx: null,
        firstPoints: null,
        secondTeamIdx: null,
        secondPoints: null,
        winnerTeamIdx: null,
        awaitingCounter: false,
        ...(pub.faceOff || {})
      };

      switch (String(type || "")) {
        case "SIM_BUZZ": {
          if (pub.phase !== "faceoff" || pub.buzzWinner) return { ok: false };
          const tIdx = Number(payload.teamIdx) === 1 ? 1 : 0;
          const buzzWinner = {
            playerId: `host_sim_${tIdx}`,
            name: teamNames[tIdx],
            teamIdx: tIdx,
            teamName: teamNames[tIdx],
            reactionMs: 0,
            source: "host"
          };
          fo.firstTeamIdx = tIdx;
          fo.secondTeamIdx = tIdx === 0 ? 1 : 0;
          await sync.setPartyBuzzerState({ open: false, roundId: pub.roundKey });
          await this._syncFeudState({
            buzzWinner,
            faceOff: fo,
            sfx: { type: "buzzer", ts: now },
            updatedAt: now
          });
          return { ok: true };
        }

        case "REOPEN_BUZZ": {
          if (pub.phase !== "faceoff" && pub.phase !== "play_or_pass") return { ok: false };
          const nextRoundKey = `feud_r${(Number(pub.roundIndex) || 0) + 1}_${now.toString(36)}`;
          await this._syncFeudState(
            {
              phase: "faceoff",
              roundKey: nextRoundKey,
              buzzWinner: null,
              faceOff: {
                firstTeamIdx: null,
                firstPoints: null,
                secondTeamIdx: null,
                secondPoints: null,
                winnerTeamIdx: null,
                awaitingCounter: false
              },
              sfx: { type: "reveal", ts: now },
              updatedAt: now
            },
            { roundKey: nextRoundKey, updatedAt: now }
          );
          await sync._updateStatePatch({ roundId: nextRoundKey, updatedAt: now });
          await sync.setPartyBuzzerState({ open: true, roundId: nextRoundKey });
          return { ok: true };
        }

        case "REVEAL_ANSWER": {
          const answerIdx = Number(payload.idx);
          const ans = allAnswers[answerIdx];
          if (!ans || ans.revealed) return { ok: false };

          if (pub.phase === "faceoff") {
            if (!pub.buzzWinner && fo.firstTeamIdx === null) {
              return { ok: false, error: "🔔 اضغط جرس أحد الفريقين أو اختر الفريق البادئ أولاً" };
            }
            const tIdx = fo.awaitingCounter
              ? fo.secondTeamIdx !== null
                ? fo.secondTeamIdx
                : fo.firstTeamIdx === 0
                  ? 1
                  : 0
              : pub.buzzWinner
                ? Number(pub.buzzWinner.teamIdx) === 1
                  ? 1
                  : 0
                : Number(fo.firstTeamIdx) === 1
                  ? 1
                  : 0;

            ans.revealed = true;
            const nextPot = (Number(pub.roundPot) || 0) + ans.points * mult;
            let nextPhase = "faceoff";

            if (fo.firstPoints === null) {
              fo.firstTeamIdx = tIdx;
              fo.secondTeamIdx = tIdx === 0 ? 1 : 0;
              fo.firstPoints = ans.points;
              if (answerIdx === 0) {
                fo.winnerTeamIdx = tIdx;
                fo.awaitingCounter = false;
                nextPhase = "play_or_pass";
              } else {
                fo.awaitingCounter = true;
              }
            } else {
              fo.secondTeamIdx = tIdx;
              fo.secondPoints = ans.points;
              fo.awaitingCounter = false;
              fo.winnerTeamIdx = fo.secondPoints > fo.firstPoints ? fo.secondTeamIdx : fo.firstTeamIdx;
              nextPhase = "play_or_pass";
            }

            await this._syncFeudState(
              {
                phase: nextPhase,
                roundPot: nextPot,
                faceOff: fo,
                answers: sanitizeFeudPublicAnswers(allAnswers),
                sfx: { type: "feud-ding", ts: now },
                updatedAt: now
              },
              { allAnswers, updatedAt: now }
            );
            return { ok: true };
          }

          if (pub.phase !== "board" && pub.phase !== "steal" && pub.phase !== "round_end") return { ok: false };
          ans.revealed = true;
          let nextPot = Number(pub.roundPot) || 0;
          let nextPhase = pub.phase;
          let awardedToTeam = pub.awardedToTeam ?? null;
          let sfxType = "reveal";

          if (awardedToTeam === null && pub.phase !== "round_end") {
            nextPot += ans.points * mult;
            sfxType = "feud-ding";
            if (pub.phase === "steal" && pub.stealTeamIdx !== null && pub.stealTeamIdx !== undefined) {
              const stealer = Number(pub.stealTeamIdx) === 1 ? 1 : 0;
              scores[stealer] += nextPot;
              awardedToTeam = stealer;
              nextPhase = "round_end";
              sfxType = "win";
            } else if (pub.phase === "board" && allAnswers.every((a) => a.revealed)) {
              const owner = Number(pub.activeTeamIdx) === 1 ? 1 : 0;
              scores[owner] += nextPot;
              awardedToTeam = owner;
              nextPhase = "round_end";
              sfxType = "win";
            }
          }

          await this._syncFeudState(
            {
              phase: nextPhase,
              roundPot: nextPot,
              scores,
              awardedToTeam,
              answers: sanitizeFeudPublicAnswers(allAnswers),
              sfx: { type: sfxType, ts: now },
              updatedAt: now
            },
            { allAnswers, updatedAt: now },
            { syncTeamScores: scores }
          );
          return { ok: true };
        }

        case "FACEOFF_MISS": {
          if (pub.phase !== "faceoff") return { ok: false };
          const activeT =
            payload.teamIdx !== undefined && payload.teamIdx !== null
              ? Number(payload.teamIdx) === 1
                ? 1
                : 0
              : fo.awaitingCounter
                ? fo.secondTeamIdx !== null
                  ? fo.secondTeamIdx
                  : 1
                : pub.buzzWinner
                  ? Number(pub.buzzWinner.teamIdx) === 1
                    ? 1
                    : 0
                  : 0;

          if (fo.firstPoints === null) {
            fo.firstTeamIdx = activeT;
            fo.secondTeamIdx = activeT === 0 ? 1 : 0;
            fo.firstPoints = 0;
            fo.awaitingCounter = true;
            await this._syncFeudState({
              faceOff: fo,
              lastStrikeEvent: { count: 1, ts: now },
              sfx: { type: "feud-strike", ts: now },
              updatedAt: now
            });
            return { ok: true };
          }

          fo.secondTeamIdx = activeT;
          fo.secondPoints = 0;
          fo.awaitingCounter = false;

          if (fo.firstPoints > 0) {
            fo.winnerTeamIdx = fo.firstTeamIdx;
            await this._syncFeudState({
              phase: "play_or_pass",
              faceOff: fo,
              lastStrikeEvent: { count: 1, ts: now },
              sfx: { type: "feud-strike", ts: now },
              updatedAt: now
            });
            return { ok: true };
          }

          // كلا الفريقين أخطآ -> تصفير وإعادة فتح الجرس تلقائياً
          const nextRoundKey = `feud_r${(Number(pub.roundIndex) || 0) + 1}_${now.toString(36)}`;
          await this._syncFeudState(
            {
              phase: "faceoff",
              roundKey: nextRoundKey,
              buzzWinner: null,
              faceOff: {
                firstTeamIdx: null,
                firstPoints: null,
                secondTeamIdx: null,
                secondPoints: null,
                winnerTeamIdx: null,
                awaitingCounter: false
              },
              lastStrikeEvent: { count: 1, ts: now },
              sfx: { type: "feud-strike", ts: now },
              updatedAt: now
            },
            { roundKey: nextRoundKey, updatedAt: now }
          );
          await sync._updateStatePatch({ roundId: nextRoundKey, updatedAt: now });
          await sync.setPartyBuzzerState({ open: true, roundId: nextRoundKey });
          return { ok: true, reopened: true };
        }

        case "PLAY_OR_PASS": {
          if (pub.phase !== "play_or_pass") return { ok: false };
          const winnerIdx = fo.winnerTeamIdx !== null ? Number(fo.winnerTeamIdx) : 0;
          const playingTeam = payload.action === "pass" ? (winnerIdx === 0 ? 1 : 0) : winnerIdx;
          return this.dispatchFeudHostAction("BEGIN_BOARD_TEAM", { teamIdx: playingTeam });
        }

        case "BEGIN_BOARD_TEAM": {
          const teamIdx = Number(payload.teamIdx) === 1 ? 1 : 0;
          await sync.setPartyBuzzerState({ open: false, roundId: pub.roundKey });
          await this._syncFeudState({
            phase: "board",
            activeTeamIdx: teamIdx,
            stealTeamIdx: null,
            strikes: 0,
            sfx: { type: "reveal", ts: now },
            updatedAt: now
          });
          return { ok: true };
        }

        case "TRIGGER_STRIKE": {
          if (pub.phase === "faceoff") {
            return this.dispatchFeudHostAction("FACEOFF_MISS", payload);
          }
          if (pub.phase === "steal") {
            const origTeam = Number(pub.activeTeamIdx) === 1 ? 1 : 0;
            const pot = Number(pub.roundPot) || 0;
            let awardedToTeam = pub.awardedToTeam ?? null;
            if (awardedToTeam === null) {
              scores[origTeam] += pot;
              awardedToTeam = origTeam;
            }
            allAnswers.forEach((a) => {
              a.revealed = true;
            });
            await this._syncFeudState(
              {
                phase: "round_end",
                scores,
                awardedToTeam,
                answers: sanitizeFeudPublicAnswers(allAnswers),
                lastStrikeEvent: { count: 1, ts: now },
                sfx: { type: "feud-strike", ts: now },
                updatedAt: now
              },
              { allAnswers, updatedAt: now },
              { syncTeamScores: scores }
            );
            return { ok: true };
          }
          if (pub.phase !== "board") return { ok: false };
          const nextStrikes = Math.min(3, (Number(pub.strikes) || 0) + 1);
          const toSteal = nextStrikes >= 3;
          const stealTeamIdx = toSteal ? (Number(pub.activeTeamIdx) === 1 ? 0 : 1) : null;
          await this._syncFeudState({
            strikes: nextStrikes,
            phase: toSteal ? "steal" : "board",
            stealTeamIdx,
            lastStrikeEvent: { count: nextStrikes, ts: now },
            sfx: { type: toSteal ? "feud-steal" : "feud-strike", ts: now },
            updatedAt: now
          });
          return { ok: true };
        }

        case "ACTIVATE_STEAL": {
          if (pub.phase !== "board") return { ok: false };
          const stealTeamIdx = Number(pub.activeTeamIdx) === 1 ? 0 : 1;
          await this._syncFeudState({
            strikes: 3,
            phase: "steal",
            stealTeamIdx,
            sfx: { type: "feud-steal", ts: now },
            updatedAt: now
          });
          return { ok: true };
        }

        case "AWARD_POT": {
          if (pub.awardedToTeam !== null && pub.awardedToTeam !== undefined) return { ok: false };
          const idx = Number(payload.teamIdx) === 1 ? 1 : 0;
          scores[idx] += Number(pub.roundPot) || 0;
          await this._syncFeudState(
            {
              phase: "round_end",
              scores,
              awardedToTeam: idx,
              sfx: { type: "win", ts: now },
              updatedAt: now
            },
            null,
            { syncTeamScores: scores }
          );
          return { ok: true };
        }

        case "REVEAL_ALL": {
          allAnswers.forEach((a) => {
            a.revealed = true;
          });
          await this._syncFeudState(
            {
              answers: sanitizeFeudPublicAnswers(allAnswers),
              sfx: { type: "reveal", ts: now },
              updatedAt: now
            },
            { allAnswers, updatedAt: now }
          );
          return { ok: true };
        }

        case "NEXT_ROUND": {
          return this._loadFeudRoundByIndex((Number(pub.roundIndex) || 0) + 1);
        }

        case "START_FAST_MONEY": {
          this._stopFeudFastMoneyTimer();
          this._clearFeudDupTimer();
          const bank = await ensureFeudBankLoaded();
          const qs = bank && typeof bank.drawFastMoneyQuestions === "function" ? bank.drawFastMoneyQuestions(5) : [];
          if (!qs || qs.length < 5) {
            return this.dispatchFeudHostAction("FINISH_GAME");
          }
          qs.forEach((q) => bank && bank.markFastMoneyPlayed && bank.markFastMoneyPlayed(q.id));
          const winTeam = scores[0] >= scores[1] ? 0 : 1;
          const fmPriv = {
            teamIdx: winTeam,
            subPhase: "p1",
            timeLeft: FEUD_FAST_MONEY_P1_SECONDS,
            durationSeconds: FEUD_FAST_MONEY_P1_SECONDS,
            timerRunning: false,
            activeQIdx: 0,
            revealStep: 0,
            questions: qs.map((q) => ({
              id: q.id || "",
              question: q.question || "",
              answers: (Array.isArray(q.answers) ? q.answers : []).map((a) => ({
                text: a.text || "",
                points: Number(a.points) || 0,
                aliases: Array.isArray(a.aliases) ? a.aliases.slice() : []
              }))
            })),
            p1Answers: qs.map(() => ({ text: "", points: 0 })),
            p2Answers: qs.map(() => ({ text: "", points: 0 }))
          };
          await sync.setPartyBuzzerState({ open: false, roundId: pub.roundKey });
          await this._syncFeudState(
            {
              phase: "fast_money",
              fastMoneyPublic: buildFeudFastMoneyPublic(fmPriv, teamNames, false),
              sfx: { type: "reveal", ts: now },
              updatedAt: now
            },
            { fastMoneyPrivate: fmPriv, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_START_TIMER": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm || fm.subPhase === "reveal" || fm.timerRunning) return { ok: false };
          const dur = fm.subPhase === "p2" ? FEUD_FAST_MONEY_P2_SECONDS : FEUD_FAST_MONEY_P1_SECONDS;
          if ((Number(fm.timeLeft) || 0) <= 0) fm.timeLeft = dur;
          fm.durationSeconds = dur;
          fm.timerRunning = true;
          await this._syncFeudState(
            {
              fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false),
              sfx: { type: "reveal", ts: now },
              updatedAt: now
            },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          this._stopFeudFastMoneyTimer();
          this._feudFmTimerInterval = setInterval(async () => {
            const curSync = window.TaaleelahTvRoomSync;
            if (!curSync || !curSync._isCurrentHost()) {
              this._stopFeudFastMoneyTimer();
              return;
            }
            const curPg = curSync.getHostPartyBundle();
            const curPub = curPg && curPg.public;
            const curPriv = curPg && curPg.hostPrivate;
            const curFm = curPriv && curPriv.fastMoneyPrivate ? { ...curPriv.fastMoneyPrivate } : null;
            if (!curPub || curPub.gameType !== "audience_challenge" || curPub.phase !== "fast_money" || !curFm || !curFm.timerRunning) {
              this._stopFeudFastMoneyTimer();
              return;
            }
            const nextLeft = Math.max(0, (Number(curFm.timeLeft) || 0) - 1);
            curFm.timeLeft = nextLeft;
            let tickSfx = null;
            const tickNow = curSync.getServerNow();
            if (nextLeft > 0 && nextLeft <= 5) {
              tickSfx = { type: "tick", ts: tickNow };
            } else if (nextLeft === 0) {
              curFm.timerRunning = false;
              this._stopFeudFastMoneyTimer();
              tickSfx = { type: "feud-strike", ts: tickNow };
            }
            const tNames = Array.isArray(curPub.teamNames) ? curPub.teamNames : teamNames;
            const pubPatch = {
              fastMoneyPublic: buildFeudFastMoneyPublic(curFm, tNames, Boolean(curPub.fastMoneyPublic && curPub.fastMoneyPublic.duplicateFlash)),
              updatedAt: tickNow
            };
            if (tickSfx) pubPatch.sfx = tickSfx;
            await this._syncFeudState(pubPatch, { fastMoneyPrivate: curFm, updatedAt: tickNow });
          }, 1000);
          return { ok: true };
        }

        case "FM_PAUSE_TIMER": {
          this._stopFeudFastMoneyTimer();
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate, timerRunning: false } : null;
          if (!fm) return { ok: false };
          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_RESET_TIMER": {
          this._stopFeudFastMoneyTimer();
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm) return { ok: false };
          const dur = fm.subPhase === "p2" ? FEUD_FAST_MONEY_P2_SECONDS : FEUD_FAST_MONEY_P1_SECONDS;
          fm.timeLeft = dur;
          fm.durationSeconds = dur;
          fm.timerRunning = false;
          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_SET_ACTIVE_Q": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm) return { ok: false };
          const total = (fm.questions && fm.questions.length) || 5;
          fm.activeQIdx = Math.max(0, Math.min(total - 1, Number(payload.qIdx) || 0));
          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_PASS_QUESTION": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm || (fm.subPhase !== "p1" && fm.subPhase !== "p2")) return { ok: false };
          const total = (fm.questions && fm.questions.length) || 5;
          const arr = fm.subPhase === "p2" ? fm.p2Answers : fm.p1Answers;
          const start = Number(fm.activeQIdx) || 0;
          let nextIdx = -1;
          for (let step = 1; step < total; step++) {
            const cand = (start + step) % total;
            if (!arr[cand] || !arr[cand].text) {
              nextIdx = cand;
              break;
            }
          }
          if (nextIdx < 0) return { ok: true, allAnswered: true };
          fm.activeQIdx = nextIdx;
          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), sfx: { type: "reveal", ts: now }, updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_SET_ANSWER": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm) return { ok: false };
          const pIdx = Number(payload.playerIdx) === 1 || fm.subPhase === "p2" ? 1 : 0;
          const qIdx = Math.max(0, Math.min(4, payload.qIdx !== undefined ? Number(payload.qIdx) : Number(fm.activeQIdx) || 0));
          const cleanText = String(payload.text || "").trim().slice(0, 60);
          let cleanPts = payload.points !== undefined && payload.points !== null ? Math.max(0, Math.min(100, Math.round(Number(payload.points) || 0))) : null;
          const activeQ = fm.questions && fm.questions[qIdx];

          if (cleanPts === null && cleanText && activeQ && Array.isArray(activeQ.answers)) {
            const mIdx = matchFeudAnswerList(activeQ.answers, cleanText);
            cleanPts = mIdx >= 0 ? Number(activeQ.answers[mIdx].points) || 0 : 0;
          }
          cleanPts = Number(cleanPts) || 0;

          if (pIdx === 1 && cleanText) {
            const p1Text = (fm.p1Answers && fm.p1Answers[qIdx] && fm.p1Answers[qIdx].text) || "";
            const p1Norm = normalizeFeudAr(p1Text);
            const curNorm = normalizeFeudAr(cleanText);
            let isDup = Boolean(p1Norm && p1Norm === curNorm);
            if (!isDup && p1Text && activeQ && Array.isArray(activeQ.answers)) {
              const p1M = matchFeudAnswerList(activeQ.answers, p1Text);
              const curM = matchFeudAnswerList(activeQ.answers, cleanText);
              if (p1M >= 0 && p1M === curM) isDup = true;
            }
            if (isDup) {
              return this.dispatchFeudHostAction("FM_DUPLICATE");
            }
          }

          const p1Answers = (fm.p1Answers || []).map((a) => ({ ...a }));
          const p2Answers = (fm.p2Answers || []).map((a) => ({ ...a }));
          const targetArr = pIdx === 0 ? p1Answers : p2Answers;
          targetArr[qIdx] = { text: cleanText, points: cleanPts };
          fm.p1Answers = p1Answers;
          fm.p2Answers = p2Answers;

          if (cleanText && Number(fm.activeQIdx) === qIdx) {
            const total = (fm.questions && fm.questions.length) || 5;
            for (let step = 1; step < total; step++) {
              const cand = (qIdx + step) % total;
              if (!targetArr[cand] || !targetArr[cand].text) {
                fm.activeQIdx = cand;
                break;
              }
            }
          }

          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), sfx: { type: "reveal", ts: now }, updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_DUPLICATE": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm) return { ok: false };
          this._clearFeudDupTimer();
          await this._syncFeudState({
            fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, true),
            sfx: { type: "feud-duplicate", ts: now },
            updatedAt: now
          });
          this._feudDupTimer = setTimeout(() => {
            this._feudDupTimer = null;
            const curSync = window.TaaleelahTvRoomSync;
            if (!curSync || !curSync._isCurrentHost()) return;
            const curPg = curSync.getHostPartyBundle();
            const curFm = curPg && curPg.hostPrivate && curPg.hostPrivate.fastMoneyPrivate;
            const curPub = curPg && curPg.public;
            if (!curFm || !curPub || curPub.phase !== "fast_money") return;
            this._syncFeudState({
              fastMoneyPublic: buildFeudFastMoneyPublic(curFm, curPub.teamNames || teamNames, false),
              updatedAt: curSync.getServerNow()
            }).catch(() => {});
          }, 1500);
          return { ok: true, duplicate: true };
        }

        case "FM_SWITCH_P2": {
          this._stopFeudFastMoneyTimer();
          this._clearFeudDupTimer();
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm) return { ok: false };
          fm.subPhase = "p2";
          fm.timeLeft = FEUD_FAST_MONEY_P2_SECONDS;
          fm.durationSeconds = FEUD_FAST_MONEY_P2_SECONDS;
          fm.timerRunning = false;
          fm.activeQIdx = 0;
          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), sfx: { type: "reveal", ts: now }, updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_START_REVEAL": {
          this._stopFeudFastMoneyTimer();
          this._clearFeudDupTimer();
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm) return { ok: false };
          fm.subPhase = "reveal";
          fm.timerRunning = false;
          fm.revealStep = 0;
          await this._syncFeudState(
            { fastMoneyPublic: buildFeudFastMoneyPublic(fm, teamNames, false), sfx: { type: "reveal", ts: now }, updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_REVEAL_NEXT": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm || fm.subPhase !== "reveal" || (Number(fm.revealStep) || 0) >= 10) return { ok: false };
          fm.revealStep = (Number(fm.revealStep) || 0) + 1;
          const step = fm.revealStep;
          const ans = step <= 5 ? fm.p1Answers[step - 1] : fm.p2Answers[step - 6];
          const fmPub = buildFeudFastMoneyPublic(fm, teamNames, false);
          const sfxType = fmPub.visibleTotal >= FEUD_FAST_MONEY_TARGET ? "win" : ans && ans.points > 0 ? "feud-ding" : "feud-strike";
          await this._syncFeudState(
            { fastMoneyPublic: fmPub, sfx: { type: sfxType, ts: now }, updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FM_REVEAL_ALL": {
          const fm = priv.fastMoneyPrivate ? { ...priv.fastMoneyPrivate } : null;
          if (!fm || fm.subPhase !== "reveal") return { ok: false };
          fm.revealStep = 10;
          const fmPub = buildFeudFastMoneyPublic(fm, teamNames, false);
          await this._syncFeudState(
            { fastMoneyPublic: fmPub, sfx: { type: fmPub.visibleTotal >= FEUD_FAST_MONEY_TARGET ? "win" : "reveal", ts: now }, updatedAt: now },
            { fastMoneyPrivate: fm, updatedAt: now }
          );
          return { ok: true };
        }

        case "FINISH_GAME": {
          this._stopFeudFastMoneyTimer();
          this._clearFeudDupTimer();
          await sync.setPartyBuzzerState({ open: false, roundId: pub.roundKey });
          await this._syncFeudState(
            {
              phase: "game_over",
              sfx: { type: "win", ts: now },
              updatedAt: now
            },
            null,
            { syncTeamScores: scores }
          );
          return { ok: true };
        }

        default:
          return { ok: false, error: "أمر غير معروف" };
      }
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

      // أ) في المافيا أثناء الليل: إدارة تسلسل الأدوار الليلية المنفصلة (nightStep) + استعادة المؤقت عند Auto-Reconnect للمُقدّم
      if (pub.gameType === "mafia" && pub.phase === "night") {
        this._ensureNightFailsafeWatchdog();
        const nightNum = Number(pub.nightNumber) || 1;
        const roleMap = hostPrivate.roleMap || {};
        const aliveIds = Array.isArray(pub.alivePlayerIds) ? pub.alivePlayerIds : [];
        const order =
          Array.isArray(pub.nightStepOrder) && pub.nightStepOrder.length > 0
            ? pub.nightStepOrder
            : this._buildMafiaNightStepOrder(roleMap, nightNum);

        // آلية أمان (Failsafe): إذا لم يكن nightStep مضبوطاً ننتقل فوراً إلى mafia_turn
        if (!pub.nightStep) {
          this._enterMafiaNightStep(1, { forcedOrder: order, forcedNightNum: nightNum }).catch(() => {});
          return;
        }

        const step = pub.nightStep;
        const stage = pub.nightStepStage || "active";
        const now = sync.getServerNow();
        const stepSeq = Number(pub.nightStepSeq) || 0;
        const stepKeyBase = this._makeNightStepTimerKey(pub.roundId, nightNum, step, stage, stepSeq);

        if (step === "night_intro") {
          const introDur = Math.max(800, Number(this._timingConfig.introMs) || 6800);
          const startedAt = Number(pub.nightStepStartedAtServer || pub.updatedAt) || now;
          const rem = Math.min(introDur + 400, Math.max(120, (Number(pub.nightStepEndsAtServer) || startedAt + introDur) - now));
          this._scheduleNightStep(stepKeyBase, rem, () =>
            this._enterMafiaNightStep(1, { forcedOrder: order, forcedNightNum: nightNum })
          );
          return;
        }

        if (stage === "closing") {
          const curIdx = Math.max(0, order.indexOf(step));
          const nextIdx = Math.min(order.length - 1, curIdx + 1);
          const rem = Math.max(120, (Number(pub.nightStepEndsAtServer) || now + 500) - now);
          this._scheduleNightStep(stepKeyBase, rem, () =>
            this._enterMafiaNightStep(nextIdx, { forcedOrder: order, forcedNightNum: nightNum })
          );
          return;
        }

        if (step === "night_awaiting_host") {
          // بانتظار تأكيد المُقدّم يدوياً لبدء الصباح — ممنوع الانتقال التلقائي!
          this._clearNightStepTimer();
          return;
        }

        if (stage === "active") {
          const expectedIds = this._getNightStepExpectedActorIds(step, aliveIds, roleMap, nightNum);
          if (expectedIds.length === 0) {
            // دور وهمي لحماية سر خروج صاحب الدور (Anti-Leak Decoy Turn)
            const wakeMeta = this._getNightStepMeta(step, nightNum, "active");
            const fallbackDecoy = (Number(wakeMeta.durationMs) || 5500) + Math.max(400, Number(this._timingConfig.decoyExtraMs) || 2500);
            const rem =
              Number(pub.nightStepEndsAtServer) > 0
                ? Math.max(150, Number(pub.nightStepEndsAtServer) - now)
                : fallbackDecoy;
            this._scheduleNightStep(
              this._makeNightStepTimerKey(pub.roundId, nightNum, step, "active", stepSeq, "decoy"),
              rem,
              () => this._completeCurrentMafiaNightStep({ reason: "decoy" })
            );
            return;
          }

          const actionPhase = this._getNightStepActionPhase(nightNum, step);
          const stepActs = (actionPhase && actionsByPhase && actionsByPhase[actionPhase]) || {};

          if (step === "detective_turn") {
            const detId = expectedIds[0];
            const detAct = detId ? stepActs[detId] : null;
            const answered = hostPrivate.detectiveAnsweredNights || {};
            const detKey = `night_${nightNum}`;

            if (detAct && detAct.targetId && !answered[detKey]) {
              const targetRole = roleMap[detAct.targetId] || "citizen";
              // المُسكّت ينتمي لفريق المافيا، لذا يُعيد فحص المحقق له «مافيا»!
              const isMafia = isMafiaTeamRole(targetRole);
              const targetName = (roomPlayers[detAct.targetId] && roomPlayers[detAct.targetId].name) || "لاعب";
              answered[detKey] = true;
              sync.updatePartyHostPrivate({ detectiveAnsweredNights: answered }).catch(() => {});
              sync
                .writePlayerSecretPatch(detId, {
                  detectiveResult: {
                    targetId: detAct.targetId,
                    targetName,
                    isMafia,
                    nightNumber: nightNum
                  }
                })
                .catch(() => {});
            }

            if (detAct && (detAct.ack === true || detAct.actionType === "inspect_ack")) {
              this._clearNightStepTimer();
              this._completeCurrentMafiaNightStep({ reason: "detective_ack" }).catch(() => {});
            } else if (detAct && detAct.targetId) {
              const readMs = Math.max(300, Number(this._timingConfig.detectiveReadMs) || 2500);
              this._scheduleNightStep(`${stepKeyBase}:det_auto`, readMs, () =>
                this._completeCurrentMafiaNightStep({ reason: "detective_timeout" })
              );
            }
            return;
          }

          // مافيا / مُسكّت / طبيب: الانتقال فور إتمام جميع أصحاب الدور النشط لاختيارهم
          const allStepActorsDone = expectedIds.every((id) => Boolean(stepActs[id]));
          if (allStepActorsDone) {
            this._scheduleNightStep(`${stepKeyBase}:done`, 250, () =>
              this._completeCurrentMafiaNightStep({ reason: "role_done" })
            );
          }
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
        const revoteNum = Number(pub.revoteCount) || 0;
        const voteKey = `day_voting_${nightNum}_r${revoteNum}`;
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
      // د) مزامنة الجرس الموحد لغرفة التلفزيون مع مرحلة المواجهة في «تحدي الجمهور»
      if (pub.gameType === "audience_challenge") {
        if (pub.phase !== "fast_money") {
          this._stopFeudFastMoneyTimer();
        }
        const bz = roomData.buzzer;
        if (
          pub.phase === "faceoff" &&
          bz &&
          bz.locked &&
          bz.winnerId &&
          (!bz.roundId || bz.roundId === pub.roundKey) &&
          (!pub.buzzWinner || pub.buzzWinner.playerId !== bz.winnerId) &&
          !this._feudBuzzSyncBusy
        ) {
          this._feudBuzzSyncBusy = true;
          const tIdx = bz.winnerTeam === "B" ? 1 : 0;
          const teamNames = Array.isArray(pub.teamNames) ? pub.teamNames : ["الفريق الأول", "الفريق الثاني"];
          const reactionMs =
            Number(bz.pressedAtServer) && Number(bz.openedAtServer)
              ? Math.max(1, Math.round(Number(bz.pressedAtServer) - Number(bz.openedAtServer)))
              : null;
          const nextFo = {
            firstPoints: null,
            secondPoints: null,
            winnerTeamIdx: null,
            awaitingCounter: false,
            ...(pub.faceOff || {}),
            firstTeamIdx: tIdx,
            secondTeamIdx: tIdx === 0 ? 1 : 0
          };
          const now = sync.getServerNow();
          sync
            .updatePartyPublic({
              buzzWinner: {
                playerId: bz.winnerId,
                name: String(bz.winnerName || "لاعب"),
                teamIdx: tIdx,
                teamName: teamNames[tIdx] || (tIdx === 1 ? "الفريق الثاني" : "الفريق الأول"),
                reactionMs,
                source: "mobile"
              },
              faceOff: nextFo,
              updatedAt: now
            })
            .catch(() => {})
            .finally(() => {
              this._feudBuzzSyncBusy = false;
            });
        }
      } else if (this._feudFmTimerInterval) {
        this._stopFeudFastMoneyTimer();
      }
    }
  }

  const partyGamesInstance = new TaaleelahTvPartyGamesController();
  if (typeof window !== "undefined") {
    window.TaaleelahTvPartyGames = partyGamesInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      TaaleelahTvPartyGamesController,
      MAFIA_STORY_TEMPLATES,
      joinArabicNamesList
    };
  }
})();
