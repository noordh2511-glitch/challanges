/**
 * صفحة «طريقة اللعب» المفصّلة مع رسوم وصور توضيحية (HowToPlayPage) — منصة تعليلة
 * - عرض داخلي بالكامل داخل التطبيق (SPA) بدون أي Redirect خارجي أو روابط .html
 * - تمرير عمودي طبيعي ومريح (بدون game-lock أو LandscapeGuard)
 * - قسم «كيف تبدأ في تعليلة؟» مع رسم توضيحي لخطوات QR
 * - 6 تبويبات أفقية قابلة للسحب: سين جيم، فاميلي فيود، المافيا، برا السالفة، من غير كلام، تحدي الصوت
 * - كل خطوة تحتوي على Visual Mockup (SVG) قابل للاستبدال تلقائياً بصورة حقيقية من public/guides/
 */
(function () {
  "use strict";

  var GUIDE_IMAGE_BASE = "public/guides/";

  // خريطة اختيارية لاستبدال أي رسم SVG بصورة حقيقية داخل public/guides/ دون التسبب بأخطاء 404 افتراضياً
  var GUIDE_IMAGES = Object.assign(
    Object.create(null),
    (window.MEEDAN_GUIDE_IMAGES && typeof window.MEEDAN_GUIDE_IMAGES === "object")
      ? window.MEEDAN_GUIDE_IMAGES
      : {}
  );

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* =========================================================
     رسوم SVG توضيحية تفاعلية (Visual Mockups) تحاكي شاشات «تعليلة»
     ========================================================= */
  var MOCKUPS = {
    "intro-qr-flow": function () {
      return (
        '<svg viewBox="0 0 680 210" class="htp-svg-mockup htp-svg-intro" role="img" aria-label="خطوات اللعب في تعليلة: إنشاء الغرفة ثم رمز QR ثم انضمام الهواتف">' +
        '  <defs>' +
        '    <linearGradient id="htpCyan" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#06b6d4"/><stop offset="100%" stop-color="#2563eb"/></linearGradient>' +
        '    <linearGradient id="htpGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>' +
        '    <linearGradient id="htpGreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#10b981"/><stop offset="100%" stop-color="#059669"/></linearGradient>' +
        '  </defs>' +
        '  <!-- الخطوة 1 (يمين - RTL): إنشاء الغرفة على الشاشة الرئيسية -->' +
        '  <rect x="466" y="18" width="196" height="174" rx="18" fill="#0f172a" stroke="#38bdf8" stroke-opacity="0.5" stroke-width="1.6"/>' +
        '  <rect x="526" y="28" width="76" height="22" rx="11" fill="url(#htpCyan)"/>' +
        '  <text x="564" y="43" text-anchor="middle" fill="#020617" font-size="11" font-weight="900">1 • إنشاء الغرفة</text>' +
        '  <rect x="488" y="60" width="152" height="84" rx="10" fill="#060d20" stroke="#38bdf8" stroke-opacity="0.35"/>' +
        '  <rect x="536" y="148" width="56" height="6" rx="3" fill="#475569"/>' +
        '  <text x="564" y="86" text-anchor="middle" fill="#38bdf8" font-size="12" font-weight="800">📺 شاشة التلفزيون / اللابتوب</text>' +
        '  <rect x="504" y="96" width="56" height="18" rx="6" fill="#1e293b" stroke="#06b6d4" stroke-opacity="0.45"/>' +
        '  <rect x="568" y="96" width="56" height="18" rx="6" fill="#1e293b" stroke="#fbbf24" stroke-opacity="0.45"/>' +
        '  <rect x="518" y="120" width="92" height="16" rx="8" fill="url(#htpCyan)"/>' +
        '  <text x="564" y="131" text-anchor="middle" fill="#020617" font-size="9.5" font-weight="900">بدء غرفة جماعية</text>' +
        '  <text x="564" y="176" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-weight="700">اختر اللعبة واضغط إنشاء غرفة</text>' +
        '  <!-- سهم 1 ← 2 -->' +
        '  <path d="M458 105 L436 105 M444 97 L434 105 L444 113" fill="none" stroke="#fbbf24" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '  <!-- الخطوة 2 (وسط): ظهور رمز QR -->' +
        '  <rect x="242" y="18" width="186" height="174" rx="18" fill="#0f172a" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="1.6"/>' +
        '  <rect x="294" y="28" width="82" height="22" rx="11" fill="url(#htpGold)"/>' +
        '  <text x="335" y="43" text-anchor="middle" fill="#020617" font-size="11" font-weight="900">2 • رمز الـ QR</text>' +
        '  <rect x="295" y="60" width="80" height="80" rx="10" fill="#f8fafc"/>' +
        '  <!-- مربعات QR واضحة -->' +
        '  <rect x="303" y="68" width="20" height="20" rx="3" fill="none" stroke="#0f172a" stroke-width="4"/>' +
        '  <rect x="310" y="75" width="6" height="6" fill="#0f172a"/>' +
        '  <rect x="347" y="68" width="20" height="20" rx="3" fill="none" stroke="#0f172a" stroke-width="4"/>' +
        '  <rect x="354" y="75" width="6" height="6" fill="#0f172a"/>' +
        '  <rect x="303" y="112" width="20" height="20" rx="3" fill="none" stroke="#0f172a" stroke-width="4"/>' +
        '  <rect x="310" y="119" width="6" height="6" fill="#0f172a"/>' +
        '  <rect x="330" y="72" width="10" height="10" fill="#0f172a"/>' +
        '  <rect x="328" y="94" width="12" height="12" fill="#0f172a"/>' +
        '  <rect x="346" y="96" width="10" height="10" fill="#0f172a"/>' +
        '  <rect x="332" y="114" width="14" height="14" fill="#0f172a"/>' +
        '  <rect x="352" y="114" width="14" height="14" fill="#0f172a"/>' +
        '  <rect x="290" y="146" width="90" height="18" rx="6" fill="#1e293b" stroke="#fbbf24" stroke-opacity="0.5"/>' +
        '  <text x="335" y="159" text-anchor="middle" fill="#fde68a" font-size="10.5" font-weight="900">كود: 7492</text>' +
        '  <text x="335" y="180" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-weight="700">امسح الكود بكاميرا الهاتف</text>' +
        '  <!-- سهم 2 ← 3 -->' +
        '  <path d="M234 105 L212 105 M220 97 L210 105 L220 113" fill="none" stroke="#34d399" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '  <!-- الخطوة 3 (يسار - RTL): انضمام اللاعبين من هواتفهم -->' +
        '  <rect x="18" y="18" width="186" height="174" rx="18" fill="#0f172a" stroke="#10b981" stroke-opacity="0.55" stroke-width="1.6"/>' +
        '  <rect x="64" y="28" width="94" height="22" rx="11" fill="url(#htpGreen)"/>' +
        '  <text x="111" y="43" text-anchor="middle" fill="#020617" font-size="11" font-weight="900">3 • انضمام الهواتف</text>' +
        '  <!-- 3 هواتف صغيرة متصلة -->' +
        '  <rect x="34" y="64" width="44" height="78" rx="9" fill="#060d20" stroke="#34d399" stroke-width="1.5"/>' +
        '  <text x="56" y="92" text-anchor="middle" fill="#34d399" font-size="15">📱</text>' +
        '  <text x="56" y="114" text-anchor="middle" fill="#f8fafc" font-size="9" font-weight="800">سارة</text>' +
        '  <circle cx="56" cy="129" r="5" fill="#10b981"/>' +
        '  <rect x="89" y="58" width="46" height="84" rx="9" fill="#060d20" stroke="#38bdf8" stroke-width="1.8"/>' +
        '  <text x="112" y="90" text-anchor="middle" fill="#38bdf8" font-size="16">🔔</text>' +
        '  <text x="112" y="114" text-anchor="middle" fill="#f8fafc" font-size="9" font-weight="800">أحمد</text>' +
        '  <circle cx="112" cy="129" r="5" fill="#10b981"/>' +
        '  <rect x="146" y="64" width="44" height="78" rx="9" fill="#060d20" stroke="#fbbf24" stroke-width="1.5"/>' +
        '  <text x="168" y="92" text-anchor="middle" fill="#fbbf24" font-size="15">🕵️</text>' +
        '  <text x="168" y="114" text-anchor="middle" fill="#f8fafc" font-size="9" font-weight="800">عمر</text>' +
        '  <circle cx="168" cy="129" r="5" fill="#10b981"/>' +
        '  <text x="111" y="166" text-anchor="middle" fill="#6ee7b7" font-size="10.5" font-weight="800">✓ تم الاتصال فوراً بدون تطبيق</text>' +
        '  <text x="111" y="182" text-anchor="middle" fill="#94a3b8" font-size="9.5">أدوار سرية • جرس • تصويت</text>' +
        '</svg>'
      );
    },

    /* ---------------- 1) سين جيم ---------------- */
    "seen-jeem-step-1": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="اختيار 6 فئات في سين جيم">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#091024" stroke="#06b6d4" stroke-opacity="0.4"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#67e8f9" font-size="11.5" font-weight="800">تم اختيار 6 / 6 فئات من البنك</text>' +
        '  <g font-size="10" font-weight="800" text-anchor="middle">' +
        '    <rect x="240" y="40" width="98" height="58" rx="11" fill="#13223f" stroke="#22d3ee" stroke-width="1.8"/>' +
        '    <text x="289" y="64" fill="#fff" font-size="16">🌍</text><text x="289" y="84" fill="#f8fafc">الدول</text>' +
        '    <circle cx="252" cy="52" r="7" fill="#06b6d4"/><text x="252" y="56" fill="#020617" font-size="9">✓</text>' +
        '    <rect x="131" y="40" width="98" height="58" rx="11" fill="#13223f" stroke="#fbbf24" stroke-width="1.8"/>' +
        '    <text x="180" y="64" fill="#fff" font-size="16">📜</text><text x="180" y="84" fill="#f8fafc">التاريخ</text>' +
        '    <circle cx="143" cy="52" r="7" fill="#fbbf24"/><text x="143" y="56" fill="#020617" font-size="9">✓</text>' +
        '    <rect x="22" y="40" width="98" height="58" rx="11" fill="#13223f" stroke="#ec4899" stroke-width="1.8"/>' +
        '    <text x="71" y="64" fill="#fff" font-size="16">🎬</text><text x="71" y="84" fill="#f8fafc">السينما</text>' +
        '    <circle cx="34" cy="52" r="7" fill="#ec4899"/><text x="34" y="56" fill="#020617" font-size="9">✓</text>' +
        '    <rect x="240" y="108" width="98" height="58" rx="11" fill="#13223f" stroke="#34d399" stroke-width="1.8"/>' +
        '    <text x="289" y="132" fill="#fff" font-size="16">👁️</text><text x="289" y="152" fill="#f8fafc">تحديات بصرية</text>' +
        '    <circle cx="252" cy="120" r="7" fill="#34d399"/><text x="252" y="124" fill="#020617" font-size="9">✓</text>' +
        '    <rect x="131" y="108" width="98" height="58" rx="11" fill="#13223f" stroke="#a78bfa" stroke-width="1.8"/>' +
        '    <text x="180" y="132" fill="#fff" font-size="16">⚽</text><text x="180" y="152" fill="#f8fafc">الرياضة</text>' +
        '    <circle cx="143" cy="120" r="7" fill="#a78bfa"/><text x="143" y="124" fill="#020617" font-size="9">✓</text>' +
        '    <rect x="22" y="108" width="98" height="58" rx="11" fill="#13223f" stroke="#fb923c" stroke-width="1.8"/>' +
        '    <text x="71" y="132" fill="#fff" font-size="16">🧠</text><text x="71" y="152" fill="#f8fafc">ثقافة عامة</text>' +
        '    <circle cx="34" cy="120" r="7" fill="#fb923c"/><text x="34" y="124" fill="#020617" font-size="9">✓</text>' +
        '  </g>' +
        '</svg>'
      );
    },
    "seen-jeem-step-2": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="تقسيم الفرق وتسميتها في سين جيم">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#091024" stroke="#06b6d4" stroke-opacity="0.4"/>' +
        '  <text x="180" y="30" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="800">إعداد الفرق المتنافسة</text>' +
        '  <rect x="194" y="46" width="142" height="84" rx="14" fill="#0f253a" stroke="#22d3ee" stroke-width="1.8"/>' +
        '  <text x="265" y="70" text-anchor="middle" fill="#67e8f9" font-size="10.5" font-weight="800">الفريق الأول</text>' +
        '  <rect x="208" y="80" width="114" height="28" rx="8" fill="#071122" stroke="#22d3ee" stroke-opacity="0.5"/>' +
        '  <text x="265" y="99" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="900">🦅 فريق الصقور</text>' +
        '  <circle cx="180" cy="88" r="16" fill="#fbbf24"/>' +
        '  <text x="180" y="93" text-anchor="middle" fill="#020617" font-size="11" font-weight="900">VS</text>' +
        '  <rect x="24" y="46" width="142" height="84" rx="14" fill="#2c1d0f" stroke="#fbbf24" stroke-width="1.8"/>' +
        '  <text x="95" y="70" text-anchor="middle" fill="#fde68a" font-size="10.5" font-weight="800">الفريق الثاني</text>' +
        '  <rect x="38" y="80" width="114" height="28" rx="8" fill="#071122" stroke="#fbbf24" stroke-opacity="0.5"/>' +
        '  <text x="95" y="99" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="900">⭐ فريق النجوم</text>' +
        '  <rect x="86" y="144" width="188" height="28" rx="14" fill="#06b6d4"/>' +
        '  <text x="180" y="162" text-anchor="middle" fill="#020617" font-size="11.5" font-weight="900">🚀 ابدأ المباراة الآن</text>' +
        '</svg>'
      );
    },
    "seen-jeem-step-3": function () {
      var cols = [
        { x: 298, label: "الدول", icon: "🌍" },
        { x: 242, label: "التاريخ", icon: "📜" },
        { x: 186, label: "السينما", icon: "🎬" },
        { x: 130, label: "بصرية", icon: "👁️" },
        { x: 74, label: "رياضة", icon: "⚽" },
        { x: 18, label: "ثقافة", icon: "🧠" }
      ];
      var colsSvg = cols
        .map(function (c, idx) {
          var isDone = idx === 1;
          return (
            '<g>' +
            '<rect x="' + c.x + '" y="34" width="50" height="32" rx="7" fill="#13223f" stroke="#38bdf8" stroke-opacity="0.45"/>' +
            '<text x="' + (c.x + 25) + '" y="48" text-anchor="middle" font-size="11">' + c.icon + '</text>' +
            '<text x="' + (c.x + 25) + '" y="61" text-anchor="middle" fill="#e2e8f0" font-size="8.2" font-weight="800">' + c.label + '</text>' +
            '<rect x="' + c.x + '" y="72" width="50" height="26" rx="6" fill="' + (isDone ? "#1e293b" : "#0891b2") + '" opacity="' + (isDone ? "0.45" : "1") + '"/>' +
            '<text x="' + (c.x + 25) + '" y="89" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="900">' + (isDone ? "✓" : "200") + '</text>' +
            '<rect x="' + c.x + '" y="104" width="50" height="26" rx="6" fill="#d97706"/>' +
            '<text x="' + (c.x + 25) + '" y="121" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="900">400</text>' +
            '<rect x="' + c.x + '" y="136" width="50" height="26" rx="6" fill="#e11d48"/>' +
            '<text x="' + (c.x + 25) + '" y="153" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="900">600</text>' +
            '</g>'
          );
        })
        .join("");
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="لوحة فئات سين جيم ومستويات 200 و400 و600">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#070d1f" stroke="#38bdf8" stroke-opacity="0.45"/>' +
        '  <text x="180" y="23" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-weight="800">200 سهل (أزرق) • 400 متوسط (ذهبي) • 600 صعب (أحمر)</text>' +
        colsSvg +
        '  <text x="180" y="177" text-anchor="middle" fill="#67e8f9" font-size="9.5" font-weight="700">لوحة عرضية 16:9 تُعرض كاملة بدون تمرير</text>' +
        '</svg>'
      );
    },
    "seen-jeem-step-4": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="وسائل المساعدة واحتساب النقاط في سين جيم">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#091024" stroke="#fbbf24" stroke-opacity="0.45"/>' +
        '  <rect x="20" y="18" width="320" height="28" rx="9" fill="#13223f"/>' +
        '  <text x="295" y="36" text-anchor="middle" fill="#fbbf24" font-size="10.5" font-weight="900">600 نقطة</text>' +
        '  <text x="180" y="36" text-anchor="middle" fill="#38bdf8" font-size="10.5" font-weight="900">⏱️ 00:45</text>' +
        '  <text x="68" y="36" text-anchor="middle" fill="#6ee7b7" font-size="10" font-weight="800">دور: الصقور</text>' +
        '  <rect x="24" y="54" width="312" height="44" rx="11" fill="#0f172a" stroke="#38bdf8" stroke-opacity="0.35"/>' +
        '  <text x="180" y="80" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="800">ما هي أقدم عاصمة مأهولة في التاريخ؟</text>' +
        '  <g font-size="9.5" font-weight="900" text-anchor="middle">' +
        '    <rect x="240" y="108" width="94" height="28" rx="8" fill="#451a03" stroke="#fbbf24"/>' +
        '    <text x="287" y="126" fill="#fde68a">⚡ دبل ×2</text>' +
        '    <rect x="133" y="108" width="94" height="28" rx="8" fill="#1e1b4b" stroke="#818cf8"/>' +
        '    <text x="180" y="126" fill="#c7d2fe">🔄 تبديل سؤال</text>' +
        '    <rect x="26" y="108" width="94" height="28" rx="8" fill="#3b0764" stroke="#e879f9"/>' +
        '    <text x="73" y="126" fill="#f5d0fe">🥷 سرقة السؤال</text>' +
        '  </g>' +
        '  <rect x="186" y="146" width="148" height="26" rx="9" fill="#059669"/>' +
        '  <text x="260" y="163" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="900">✅ +1200 للصقور</text>' +
        '  <rect x="26" y="146" width="148" height="26" rx="9" fill="#1e293b" stroke="#475569"/>' +
        '  <text x="100" y="163" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-weight="800">👁️ كشف الإجابة</text>' +
        '</svg>'
      );
    },

    /* ---------------- 2) فاميلي فيود ---------------- */
    "family-feud-step-1": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="إعداد فاميلي فيود واختيار الحزمة">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0b1024" stroke="#f59e0b" stroke-opacity="0.45"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#fde68a" font-size="11.5" font-weight="900">🎤 تحدي الجمهور — أشهر إجابات الناس</text>' +
        '  <rect x="190" y="44" width="146" height="62" rx="12" fill="#13223f" stroke="#38bdf8" stroke-opacity="0.5"/>' +
        '  <text x="263" y="68" text-anchor="middle" fill="#67e8f9" font-size="10.5" font-weight="900">🏠 محلي أو بالهواتف</text>' +
        '  <text x="263" y="88" text-anchor="middle" fill="#cbd5e1" font-size="9.2">جرس A/L أو هواتف QR</text>' +
        '  <rect x="24" y="44" width="152" height="62" rx="12" fill="#1e1b3a" stroke="#fbbf24" stroke-opacity="0.55"/>' +
        '  <text x="100" y="68" text-anchor="middle" fill="#fde68a" font-size="10.5" font-weight="900">📦 5 حزم + استطلاعات</text>' +
        '  <text x="100" y="88" text-anchor="middle" fill="#cbd5e1" font-size="9.2">4 جولات (×1، ×2، ×3)</text>' +
        '  <rect x="52" y="122" width="256" height="44" rx="12" fill="#172038" stroke="#f59e0b" stroke-opacity="0.5"/>' +
        '  <text x="180" y="141" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="800">«سألنا 100 شخص: شيء تفعله فور استيقاظك؟»</text>' +
        '  <text x="180" y="157" text-anchor="middle" fill="#fbbf24" font-size="9.5" font-weight="700">خمّن الإجابات الأعلى تصويتاً لكسب الرصيد!</text>' +
        '</svg>'
      );
    },
    "family-feud-step-2": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="جولة المواجهة السريعة Face-off والجرس">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0b1024" stroke="#f59e0b" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#fbbf24" font-size="11.5" font-weight="900">⚡ جولة المواجهة السريعة (Face-Off)</text>' +
        '  <circle cx="268" cy="92" r="42" fill="#0e7490" stroke="#22d3ee" stroke-width="3"/>' +
        '  <text x="268" y="88" text-anchor="middle" fill="#fff" font-size="18">🔔</text>' +
        '  <text x="268" y="108" text-anchor="middle" fill="#ecfeff" font-size="10" font-weight="900">فريق 1 (A)</text>' +
        '  <circle cx="92" cy="92" r="42" fill="#9a3412" stroke="#fb923c" stroke-width="3"/>' +
        '  <text x="92" y="88" text-anchor="middle" fill="#fff" font-size="18">🔔</text>' +
        '  <text x="92" y="108" text-anchor="middle" fill="#fff7ed" font-size="10" font-weight="900">فريق 2 (L)</text>' +
        '  <text x="180" y="96" text-anchor="middle" fill="#fde68a" font-size="12" font-weight="900">الأسرع!</text>' +
        '  <rect x="190" y="146" width="136" height="26" rx="10" fill="#10b981"/>' +
        '  <text x="258" y="163" text-anchor="middle" fill="#020617" font-size="10.5" font-weight="900">▶ العب الجولة (Play)</text>' +
        '  <rect x="34" y="146" width="136" height="26" rx="10" fill="#1e293b" stroke="#fbbf24"/>' +
        '  <text x="102" y="163" text-anchor="middle" fill="#fde68a" font-size="10.5" font-weight="800">↩ مرّر للخصم (Pass)</text>' +
        '</svg>'
      );
    },
    "family-feud-step-3": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="لوحة إجابات فاميلي فيود ورصيد الجولة">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#070d1f" stroke="#f59e0b" stroke-opacity="0.55"/>' +
        '  <rect x="136" y="14" width="88" height="28" rx="9" fill="#451a03" stroke="#fbbf24" stroke-width="1.5"/>' +
        '  <text x="180" y="33" text-anchor="middle" fill="#fde68a" font-size="13" font-weight="900">💰 73</text>' +
        '  <rect x="186" y="50" width="154" height="34" rx="9" fill="#0f2942" stroke="#38bdf8" stroke-width="1.5"/>' +
        '  <text x="284" y="71" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="800">1. تفقد الهاتف</text>' +
        '  <rect x="194" y="57" width="32" height="20" rx="5" fill="#fbbf24"/><text x="210" y="71" text-anchor="middle" fill="#020617" font-size="10" font-weight="900">42</text>' +
        '  <rect x="186" y="92" width="154" height="34" rx="9" fill="#0f2942" stroke="#38bdf8" stroke-width="1.5"/>' +
        '  <text x="284" y="113" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="800">2. شرب القهوة</text>' +
        '  <rect x="194" y="99" width="32" height="20" rx="5" fill="#fbbf24"/><text x="210" y="113" text-anchor="middle" fill="#020617" font-size="10" font-weight="900">31</text>' +
        '  <rect x="186" y="134" width="154" height="34" rx="9" fill="#172554" stroke="#60a5fa" stroke-opacity="0.45"/>' +
        '  <circle cx="263" cy="151" r="11" fill="#1e3a8a" stroke="#93c5fd"/><text x="263" y="155" text-anchor="middle" fill="#e0f2fe" font-size="11" font-weight="900">3</text>' +
        '  <rect x="20" y="50" width="154" height="34" rx="9" fill="#172554" stroke="#60a5fa" stroke-opacity="0.45"/>' +
        '  <circle cx="97" cy="67" r="11" fill="#1e3a8a" stroke="#93c5fd"/><text x="97" y="71" text-anchor="middle" fill="#e0f2fe" font-size="11" font-weight="900">4</text>' +
        '  <rect x="20" y="92" width="154" height="34" rx="9" fill="#172554" stroke="#60a5fa" stroke-opacity="0.45"/>' +
        '  <circle cx="97" cy="109" r="11" fill="#1e3a8a" stroke="#93c5fd"/><text x="97" y="113" text-anchor="middle" fill="#e0f2fe" font-size="11" font-weight="900">5</text>' +
        '  <rect x="20" y="134" width="154" height="34" rx="9" fill="#172554" stroke="#60a5fa" stroke-opacity="0.45"/>' +
        '  <circle cx="97" cy="151" r="11" fill="#1e3a8a" stroke="#93c5fd"/><text x="97" y="155" text-anchor="middle" fill="#e0f2fe" font-size="11" font-weight="900">6</text>' +
        '</svg>'
      );
    },
    "family-feud-step-4": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="نظام الأخطاء الثلاثة 3 Strikes وسرقة النقاط">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#140914" stroke="#ef4444" stroke-opacity="0.6"/>' +
        '  <text x="180" y="30" text-anchor="middle" fill="#fca5a5" font-size="11.5" font-weight="900">نظام الأخطاء الثلاثة (3 Strikes)</text>' +
        '  <g>' +
        '    <rect x="242" y="44" width="76" height="72" rx="14" fill="#450a0a" stroke="#ef4444" stroke-width="2.5"/>' +
        '    <text x="280" y="94" text-anchor="middle" fill="#ef4444" font-size="40" font-weight="900">✕</text>' +
        '    <rect x="142" y="44" width="76" height="72" rx="14" fill="#450a0a" stroke="#ef4444" stroke-width="2.5"/>' +
        '    <text x="180" y="94" text-anchor="middle" fill="#ef4444" font-size="40" font-weight="900">✕</text>' +
        '    <rect x="42" y="44" width="76" height="72" rx="14" fill="#450a0a" stroke="#ef4444" stroke-width="2.5"/>' +
        '    <text x="80" y="94" text-anchor="middle" fill="#ef4444" font-size="40" font-weight="900">✕</text>' +
        '  </g>' +
        '  <rect x="28" y="130" width="304" height="40" rx="12" fill="#7c2d12" stroke="#fbbf24" stroke-width="1.6"/>' +
        '  <text x="180" y="148" text-anchor="middle" fill="#fef3c7" font-size="11" font-weight="900">🥷 فرصة سرقة النقاط للفريق المنافس!</text>' +
        '  <text x="180" y="163" text-anchor="middle" fill="#fde68a" font-size="9.2">إجابة واحدة صحيحة تخطف كامل رصيد الجولة</text>' +
        '</svg>'
      );
    },

    /* ---------------- 3) المافيا ---------------- */
    "mafia-step-1": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="انضمام لاعبي المافيا عبر رمز QR">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0d0b1e" stroke="#a855f7" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#d8b4fe" font-size="11.5" font-weight="900">غرفة المافيا — امسح الـ QR للانضمام</text>' +
        '  <rect x="242" y="44" width="88" height="88" rx="12" fill="#f8fafc"/>' +
        '  <rect x="252" y="54" width="22" height="22" rx="3" fill="none" stroke="#0f172a" stroke-width="4"/>' +
        '  <rect x="298" y="54" width="22" height="22" rx="3" fill="none" stroke="#0f172a" stroke-width="4"/>' +
        '  <rect x="252" y="100" width="22" height="22" rx="3" fill="none" stroke="#0f172a" stroke-width="4"/>' +
        '  <rect x="282" y="82" width="14" height="14" fill="#0f172a"/>' +
        '  <rect x="302" y="102" width="14" height="14" fill="#0f172a"/>' +
        '  <text x="286" y="152" text-anchor="middle" fill="#e9d5ff" font-size="10" font-weight="800">4 – 16 لاعباً</text>' +
        '  <rect x="24" y="44" width="200" height="122" rx="12" fill="#171230" stroke="#a855f7" stroke-opacity="0.35"/>' +
        '  <text x="124" y="65" text-anchor="middle" fill="#c4b5fd" font-size="10" font-weight="800">اللاعبون المتصلون (6)</text>' +
        '  <rect x="130" y="76" width="82" height="24" rx="8" fill="#1e1b4b"/><text x="171" y="92" text-anchor="middle" fill="#fff" font-size="9.5">🟢 خالد</text>' +
        '  <rect x="36" y="76" width="82" height="24" rx="8" fill="#1e1b4b"/><text x="77" y="92" text-anchor="middle" fill="#fff" font-size="9.5">🟢 لين</text>' +
        '  <rect x="130" y="106" width="82" height="24" rx="8" fill="#1e1b4b"/><text x="171" y="122" text-anchor="middle" fill="#fff" font-size="9.5">🟢 طارق</text>' +
        '  <rect x="36" y="106" width="82" height="24" rx="8" fill="#1e1b4b"/><text x="77" y="122" text-anchor="middle" fill="#fff" font-size="9.5">🟢 ريم</text>' +
        '  <rect x="54" y="136" width="140" height="22" rx="11" fill="#9333ea"/>' +
        '  <text x="124" y="151" text-anchor="middle" fill="#fff" font-size="9.5" font-weight="900">توزيع الأدوار السرية</text>' +
        '</svg>'
      );
    },
    "mafia-step-2": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="بطاقات الأدوار السرية في لعبة المافيا">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0d0b1e" stroke="#f43f5e" stroke-opacity="0.45"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="900">بطاقات الأدوار السرية (تظهر على هاتف كل لاعب فقط)</text>' +
        '  <g text-anchor="middle">' +
        '    <rect x="274" y="44" width="70" height="122" rx="12" fill="#3b0718" stroke="#f43f5e" stroke-width="1.8"/>' +
        '    <text x="309" y="84" font-size="24">🕶️</text>' +
        '    <text x="309" y="112" fill="#fda4af" font-size="11" font-weight="900">المافيا</text>' +
        '    <text x="309" y="132" fill="#fecdd3" font-size="8.2">يختار ضحية</text>' +
        '    <text x="309" y="145" fill="#fecdd3" font-size="8.2">سراً بالليل</text>' +
        '    <rect x="190" y="44" width="70" height="122" rx="12" fill="#052e2b" stroke="#10b981" stroke-width="1.8"/>' +
        '    <text x="225" y="84" font-size="24">🩺</text>' +
        '    <text x="225" y="112" fill="#6ee7b7" font-size="11" font-weight="900">الطبيب</text>' +
        '    <text x="225" y="132" fill="#d1fae5" font-size="8.2">يحمي لاعباً</text>' +
        '    <text x="225" y="145" fill="#d1fae5" font-size="8.2">من الإقصاء</text>' +
        '    <rect x="106" y="44" width="70" height="122" rx="12" fill="#172554" stroke="#38bdf8" stroke-width="1.8"/>' +
        '    <text x="141" y="84" font-size="24">🔎</text>' +
        '    <text x="141" y="112" fill="#7dd3fc" font-size="11" font-weight="900">المحقق</text>' +
        '    <text x="141" y="132" fill="#e0f2fe" font-size="8.2">يكشف هوية</text>' +
        '    <text x="141" y="145" fill="#e0f2fe" font-size="8.2">مشتبه به</text>' +
        '    <rect x="22" y="44" width="70" height="122" rx="12" fill="#1e293b" stroke="#94a3b8" stroke-width="1.6"/>' +
        '    <text x="57" y="84" font-size="24">🏘️</text>' +
        '    <text x="57" y="112" fill="#e2e8f0" font-size="11" font-weight="900">مواطن</text>' +
        '    <text x="57" y="132" fill="#cbd5e1" font-size="8.2">يناقش ويصوّت</text>' +
        '    <text x="57" y="145" fill="#cbd5e1" font-size="8.2">لكشف المافيا</text>' +
        '  </g>' +
        '</svg>'
      );
    },
    "mafia-step-3": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="مرحلة الليل في لعبة المافيا">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#06081a" stroke="#6366f1" stroke-opacity="0.55"/>' +
        '  <text x="180" y="32" text-anchor="middle" fill="#a5b4fc" font-size="12" font-weight="900">🌙 مرحلة الليل — الكل يُغمض عينيه</text>' +
        '  <rect x="95" y="46" width="170" height="126" rx="16" fill="#0f172a" stroke="#818cf8" stroke-width="1.6"/>' +
        '  <text x="180" y="68" text-anchor="middle" fill="#c7d2fe" font-size="10" font-weight="800">📱 شاشة هاتفك السرية</text>' +
        '  <rect x="112" y="78" width="136" height="24" rx="7" fill="#311022" stroke="#f43f5e"/>' +
        '  <text x="180" y="94" text-anchor="middle" fill="#fda4af" font-size="9.5" font-weight="800">🕶️ المافيا: اختر هدفاً</text>' +
        '  <rect x="112" y="108" width="136" height="24" rx="7" fill="#062e26" stroke="#10b981"/>' +
        '  <text x="180" y="124" text-anchor="middle" fill="#6ee7b7" font-size="9.5" font-weight="800">🩺 الطبيب: احمِ لاعباً</text>' +
        '  <rect x="112" y="138" width="136" height="24" rx="7" fill="#172554" stroke="#38bdf8"/>' +
        '  <text x="180" y="154" text-anchor="middle" fill="#7dd3fc" font-size="9.5" font-weight="800">🔎 المحقق: افحص مشتبهاً</text>' +
        '</svg>'
      );
    },
    "mafia-step-4": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="مرحلة النهار والنقاش والتصويت في المافيا">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#131024" stroke="#fbbf24" stroke-opacity="0.5"/>' +
        '  <text x="180" y="30" text-anchor="middle" fill="#fde68a" font-size="12" font-weight="900">☀️ مرحلة النهار — النقاش والتصويت</text>' +
        '  <rect x="26" y="44" width="308" height="34" rx="10" fill="#1e293b" stroke="#fbbf24" stroke-opacity="0.45"/>' +
        '  <text x="180" y="65" text-anchor="middle" fill="#f8fafc" font-size="10.2" font-weight="800">🗣️ من تتهم بأنه المافيا؟ صوّت من هاتفك!</text>' +
        '  <g font-size="9.8" font-weight="800">' +
        '    <rect x="28" y="88" width="304" height="24" rx="7" fill="#1e1b4b"/>' +
        '    <rect x="148" y="88" width="184" height="24" rx="7" fill="#e11d48" opacity="0.8"/>' +
        '    <text x="320" y="104" text-anchor="end" fill="#fff">طارق — 4 أصوات</text>' +
        '    <rect x="28" y="118" width="304" height="24" rx="7" fill="#1e1b4b"/>' +
        '    <rect x="242" y="118" width="90" height="24" rx="7" fill="#0284c7" opacity="0.75"/>' +
        '    <text x="320" y="134" text-anchor="end" fill="#fff">خالد — صوتان</text>' +
        '  </g>' +
        '  <text x="180" y="166" text-anchor="middle" fill="#6ee7b7" font-size="9.5" font-weight="800">فوز المواطنين: طرد كل المافيا • فوز المافيا: تساوي العدد</text>' +
        '</svg>'
      );
    },

    /* ---------------- 4) برا السالفة ---------------- */
    "bara-salfa-step-1": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="إعداد لعبة برا السالفة واختيار الفئة">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#071717" stroke="#10b981" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#6ee7b7" font-size="11.5" font-weight="900">🕵️ إعداد لعبة «برا السالفة»</text>' +
        '  <g text-anchor="middle" font-size="10" font-weight="800">' +
        '    <rect x="244" y="44" width="92" height="36" rx="10" fill="#064e3b" stroke="#34d399" stroke-width="1.6"/>' +
        '    <text x="290" y="66" fill="#ecfdf5">🥙 أكلات</text>' +
        '    <rect x="134" y="44" width="92" height="36" rx="10" fill="#13223f" stroke="#475569"/>' +
        '    <text x="180" y="66" fill="#cbd5e1">🦁 حيوانات</text>' +
        '    <rect x="24" y="44" width="92" height="36" rx="10" fill="#13223f" stroke="#475569"/>' +
        '    <text x="70" y="66" fill="#cbd5e1">🌍 دول</text>' +
        '  </g>' +
        '  <rect x="24" y="96" width="312" height="70" rx="12" fill="#0f172a" stroke="#10b981" stroke-opacity="0.35"/>' +
        '  <text x="180" y="120" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="800">اختر طريقة اللعب المفضّلة:</text>' +
        '  <rect x="190" y="132" width="132" height="24" rx="8" fill="#10b981"/>' +
        '  <text x="256" y="148" text-anchor="middle" fill="#020617" font-size="9.5" font-weight="900">📱 بهواتف اللاعبين (QR)</text>' +
        '  <rect x="38" y="132" width="132" height="24" rx="8" fill="#1e293b" stroke="#34d399"/>' +
        '  <text x="104" y="148" text-anchor="middle" fill="#a7f3d0" font-size="9.5" font-weight="800">🤝 تمرير هاتف واحد</text>' +
        '</svg>'
      );
    },
    "bara-salfa-step-2": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="شاشتا اللاعب العادي واللاعب برا السالفة">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#071419" stroke="#10b981" stroke-opacity="0.45"/>' +
        '  <!-- هاتف يمين: اللاعب العادي -->' +
        '  <rect x="196" y="20" width="140" height="150" rx="16" fill="#052e2b" stroke="#10b981" stroke-width="2"/>' +
        '  <text x="266" y="42" text-anchor="middle" fill="#6ee7b7" font-size="9.8" font-weight="800">📱 اللاعب العادي</text>' +
        '  <text x="266" y="64" text-anchor="middle" fill="#a7f3d0" font-size="9">الكلمة السرية هي:</text>' +
        '  <rect x="212" y="76" width="108" height="38" rx="10" fill="#064e3b" stroke="#34d399"/>' +
        '  <text x="266" y="100" text-anchor="middle" fill="#fff" font-size="14" font-weight="900">🌯 الشاورما</text>' +
        '  <text x="266" y="136" text-anchor="middle" fill="#d1fae5" font-size="8.6">اسأل أسئلة ذكية دون</text>' +
        '  <text x="266" y="150" text-anchor="middle" fill="#d1fae5" font-size="8.6">فضح الكلمة!</text>' +
        '  <!-- هاتف يسار: اللاعب برا السالفة -->' +
        '  <rect x="24" y="20" width="140" height="150" rx="16" fill="#3b0718" stroke="#f59e0b" stroke-width="2"/>' +
        '  <text x="94" y="42" text-anchor="middle" fill="#fde68a" font-size="9.8" font-weight="800">📱 لاعب واحد فقط</text>' +
        '  <text x="94" y="74" text-anchor="middle" font-size="22">🕵️</text>' +
        '  <rect x="36" y="84" width="116" height="34" rx="10" fill="#7c2d12" stroke="#fbbf24"/>' +
        '  <text x="94" y="105" text-anchor="middle" fill="#fef3c7" font-size="11.5" font-weight="900">أنت برا السالفة!</text>' +
        '  <text x="94" y="138" text-anchor="middle" fill="#fecdd3" font-size="8.6">تظاهر بالمعرفة واستنتج</text>' +
        '  <text x="94" y="152" text-anchor="middle" fill="#fecdd3" font-size="8.6">الكلمة من أسئلتهم!</text>' +
        '</svg>'
      );
    },
    "bara-salfa-step-3": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="جولة الأسئلة غير المباشرة في برا السالفة">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#091521" stroke="#38bdf8" stroke-opacity="0.45"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#7dd3fc" font-size="11.5" font-weight="900">💬 جولة الأسئلة غير المباشرة</text>' +
        '  <rect x="82" y="44" width="250" height="44" rx="12" fill="#0f2942" stroke="#38bdf8"/>' +
        '  <text x="316" y="63" text-anchor="end" fill="#67e8f9" font-size="9.2" font-weight="800">أحمد يسأل سارة:</text>' +
        '  <text x="316" y="79" text-anchor="end" fill="#f8fafc" font-size="10.2" font-weight="700">«هل تؤكل عادةً في الليل أم في الفطور؟»</text>' +
        '  <rect x="28" y="100" width="250" height="44" rx="12" fill="#064e3b" stroke="#34d399"/>' +
        '  <text x="262" y="119" text-anchor="end" fill="#6ee7b7" font-size="9.2" font-weight="800">سارة تُجيب:</text>' +
        '  <text x="262" y="135" text-anchor="end" fill="#f8fafc" font-size="10.2" font-weight="700">«غالباً في الغداء أو العشاء مع ثومية!»</text>' +
        '  <text x="180" y="168" text-anchor="middle" fill="#fde68a" font-size="9.5" font-weight="700">راقب الإجابات الغامضة لكشف المتسلّل</text>' +
        '</svg>'
      );
    },
    "bara-salfa-step-4": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="التصويت والفرصة الأخيرة لتخمين الكلمة في برا السالفة">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#130f1f" stroke="#fbbf24" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#fde68a" font-size="11.5" font-weight="900">🗳️ التصويت + الفرصة الأخيرة للتخمين</text>' +
        '  <rect x="26" y="42" width="308" height="32" rx="9" fill="#3b0718" stroke="#f43f5e"/>' +
        '  <text x="180" y="62" text-anchor="middle" fill="#fecdd3" font-size="10.5" font-weight="900">🎯 تم كشف «عمر» بأنه برا السالفة! (+100 للمصوّتين)</text>' +
        '  <text x="180" y="94" text-anchor="middle" fill="#e2e8f0" font-size="10" font-weight="800">فرصة عمر الأخيرة — اختر الكلمة الصحيحة لخطف النقاط:</text>' +
        '  <g text-anchor="middle" font-size="10" font-weight="900">' +
        '    <rect x="190" y="106" width="142" height="28" rx="8" fill="#1e293b" stroke="#475569"/><text x="261" y="124" fill="#cbd5e1">المنسف</text>' +
        '    <rect x="28" y="106" width="142" height="28" rx="8" fill="#065f46" stroke="#34d399" stroke-width="1.8"/><text x="99" y="124" fill="#ecfdf5">🌯 الشاورما ✓</text>' +
        '    <rect x="190" y="142" width="142" height="28" rx="8" fill="#1e293b" stroke="#475569"/><text x="261" y="160" fill="#cbd5e1">الفلافل</text>' +
        '    <rect x="28" y="142" width="142" height="28" rx="8" fill="#1e293b" stroke="#475569"/><text x="99" y="160" fill="#cbd5e1">البيتزا</text>' +
        '  </g>' +
        '</svg>'
      );
    },

    /* ---------------- 5) من غير كلام ---------------- */
    "charades-step-1": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="اختيار الفئة في لعبة من غير كلام">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#130a1e" stroke="#ec4899" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#f9a8d4" font-size="11.5" font-weight="900">🎭 اختر فئة التمثيل الصامت</text>' +
        '  <g text-anchor="middle" font-size="10" font-weight="800">' +
        '    <rect x="242" y="44" width="94" height="44" rx="10" fill="#500724" stroke="#ec4899" stroke-width="1.8"/><text x="289" y="70" fill="#fdf2f8">🎬 أفلام</text>' +
        '    <rect x="133" y="44" width="94" height="44" rx="10" fill="#1e1b4b" stroke="#818cf8"/><text x="180" y="70" fill="#e0e7ff">📺 مسلسلات</text>' +
        '    <rect x="24" y="44" width="94" height="44" rx="10" fill="#172554" stroke="#38bdf8"/><text x="71" y="70" fill="#e0f2fe">📜 أمثال</text>' +
        '    <rect x="242" y="98" width="94" height="44" rx="10" fill="#064e3b" stroke="#34d399"/><text x="289" y="124" fill="#ecfdf5">👨‍⚕️ مهن</text>' +
        '    <rect x="133" y="98" width="94" height="44" rx="10" fill="#451a03" stroke="#fbbf24"/><text x="180" y="124" fill="#fef3c7">🍲 أكلات</text>' +
        '    <rect x="24" y="98" width="94" height="44" rx="10" fill="#1e293b" stroke="#94a3b8"/><text x="71" y="124" fill="#e2e8f0">⚽ رياضة</text>' +
        '  </g>' +
        '  <text x="180" y="166" text-anchor="middle" fill="#cbd5e1" font-size="9.5">حدّد عدد الفرق ومدة الجولة (60ث / 90ث)</text>' +
        '</svg>'
      );
    },
    "charades-step-2": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="شاشة الكلمة والمؤقت الزمني في من غير كلام">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#091024" stroke="#38bdf8" stroke-opacity="0.5"/>' +
        '  <rect x="22" y="18" width="316" height="28" rx="9" fill="#1e293b"/>' +
        '  <text x="278" y="36" text-anchor="middle" fill="#f9a8d4" font-size="10" font-weight="800">🎬 أفلام عربية</text>' +
        '  <text x="84" y="36" text-anchor="middle" fill="#fbbf24" font-size="12" font-weight="900">⏱️ 00:48</text>' +
        '  <rect x="34" y="56" width="292" height="62" rx="14" fill="#13223f" stroke="#ec4899" stroke-width="2"/>' +
        '  <text x="180" y="76" text-anchor="middle" fill="#94a3b8" font-size="9" font-weight="700">الكلمة السرية (للممثل فقط — 3 كلمات)</text>' +
        '  <text x="180" y="104" text-anchor="middle" fill="#fff" font-size="17" font-weight="900">الناصر صلاح الدين</text>' +
        '  <rect x="34" y="130" width="292" height="38" rx="10" fill="#1e1b4b" stroke="#6366f1" stroke-opacity="0.5"/>' +
        '  <text x="180" y="147" text-anchor="middle" fill="#fca5a5" font-size="9.5" font-weight="800">🚫 ممنوع الكلام أو الهمس أو الإشارة للحروف</text>' +
        '  <text x="180" y="161" text-anchor="middle" fill="#6ee7b7" font-size="9.2" font-weight="700">✅ مسموح بالإيماءات وتحديد عدد الكلمات بالأصابع</text>' +
        '</svg>'
      );
    },
    "charades-step-3": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="التمثيل الصامت وتخمين الفريق قبل انتهاء المؤقت">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0d1328" stroke="#ec4899" stroke-opacity="0.45"/>' +
        '  <circle cx="180" cy="64" r="34" fill="#1e293b" stroke="#ec4899" stroke-width="3.5" stroke-dasharray="165 48"/>' +
        '  <text x="180" y="70" text-anchor="middle" fill="#fff" font-size="16" font-weight="900">0:32</text>' +
        '  <text x="290" y="72" text-anchor="middle" font-size="30">🎭</text>' +
        '  <text x="290" y="96" text-anchor="middle" fill="#f9a8d4" font-size="9.5" font-weight="800">الممثّل</text>' +
        '  <text x="70" y="72" text-anchor="middle" font-size="28">🙋‍♂️</text>' +
        '  <text x="70" y="96" text-anchor="middle" fill="#7dd3fc" font-size="9.5" font-weight="800">الفريق يُخمّن</text>' +
        '  <rect x="190" y="124" width="144" height="40" rx="11" fill="#059669"/>' +
        '  <text x="262" y="149" text-anchor="middle" fill="#fff" font-size="12" font-weight="900">✅ صح (+100)</text>' +
        '  <rect x="26" y="124" width="144" height="40" rx="11" fill="#1e293b" stroke="#94a3b8"/>' +
        '  <text x="98" y="149" text-anchor="middle" fill="#e2e8f0" font-size="12" font-weight="800">⏭️ تخطي</text>' +
        '</svg>'
      );
    },
    "charades-step-4": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="احتساب النقاط وتبادل الأدوار في من غير كلام">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0a1226" stroke="#fbbf24" stroke-opacity="0.45"/>' +
        '  <text x="180" y="30" text-anchor="middle" fill="#fde68a" font-size="11.5" font-weight="900">🏆 ملخص الدور وتبادل الأدوار</text>' +
        '  <rect x="192" y="48" width="140" height="72" rx="13" fill="#0f2942" stroke="#38bdf8" stroke-width="1.8"/>' +
        '  <text x="262" y="72" text-anchor="middle" fill="#7dd3fc" font-size="10.5" font-weight="800">الفريق الأول</text>' +
        '  <text x="262" y="102" text-anchor="middle" fill="#fff" font-size="22" font-weight="900">400</text>' +
        '  <rect x="28" y="48" width="140" height="72" rx="13" fill="#2c1d0f" stroke="#fbbf24" stroke-width="1.8"/>' +
        '  <text x="98" y="72" text-anchor="middle" fill="#fde68a" font-size="10.5" font-weight="800">الفريق الثاني</text>' +
        '  <text x="98" y="102" text-anchor="middle" fill="#fff" font-size="22" font-weight="900">300</text>' +
        '  <rect x="74" y="136" width="212" height="32" rx="11" fill="#ec4899"/>' +
        '  <text x="180" y="156" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">🔄 الدور التالي ← الفريق الثاني</text>' +
        '</svg>'
      );
    },

    /* ---------------- 6) تحدي الصوت ---------------- */
    "audio-challenge-step-1": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="إعداد طور تحدي الصوت">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0b1026" stroke="#6366f1" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#a5b4fc" font-size="11.5" font-weight="900">🎵 إعداد طور «تحدي الصوت»</text>' +
        '  <rect x="26" y="44" width="308" height="46" rx="11" fill="#171e3a" stroke="#6366f1" stroke-opacity="0.45"/>' +
        '  <text x="180" y="64" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="800">اختر المقاطع الصوتية من البنك أو من جهازك</text>' +
        '  <text x="180" y="81" text-anchor="middle" fill="#94a3b8" font-size="9">أصوات مشهورة • شارات مسلسلات • مؤثرات • أغاني</text>' +
        '  <rect x="190" y="106" width="144" height="58" rx="11" fill="#0f253a" stroke="#22d3ee"/>' +
        '  <text x="262" y="130" text-anchor="middle" fill="#67e8f9" font-size="10.5" font-weight="900">🔊 سماعات واضحة</text>' +
        '  <text x="262" y="148" text-anchor="middle" fill="#cbd5e1" font-size="9">تدرّج 3ث ← 6ث ← 10ث</text>' +
        '  <rect x="26" y="106" width="144" height="58" rx="11" fill="#2e1065" stroke="#a855f7"/>' +
        '  <text x="98" y="130" text-anchor="middle" fill="#d8b4fe" font-size="10.5" font-weight="900">🔔 جرس الهواتف</text>' +
        '  <text x="98" y="148" text-anchor="middle" fill="#cbd5e1" font-size="9">أو اللعب على جهاز واحد</text>' +
        '</svg>'
      );
    },
    "audio-challenge-step-2": function () {
      var bars = [14, 28, 46, 22, 54, 38, 62, 30, 50, 42, 60, 26, 48, 34, 52, 20, 36, 16];
      var barsSvg = bars
        .map(function (h, i) {
          var x = 44 + i * 15;
          var y = 96 - h / 2;
          var fill = i < 11 ? "#22d3ee" : "#475569";
          return '<rect x="' + x + '" y="' + y + '" width="8" height="' + h + '" rx="4" fill="' + fill + '"/>';
        })
        .join("");
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="موجات الصوت والمؤقت الزمني في تحدي الصوت">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#070d20" stroke="#22d3ee" stroke-opacity="0.5"/>' +
        '  <rect x="22" y="16" width="316" height="28" rx="9" fill="#13223f"/>' +
        '  <text x="276" y="34" text-anchor="middle" fill="#67e8f9" font-size="10" font-weight="900">🎧 استمع جيداً!</text>' +
        '  <text x="80" y="34" text-anchor="middle" fill="#fbbf24" font-size="12" font-weight="900">⏱️ 00:15</text>' +
        '  <rect x="24" y="54" width="312" height="84" rx="14" fill="#0b1530" stroke="#6366f1" stroke-opacity="0.55"/>' +
        barsSvg +
        '  <rect x="122" y="146" width="116" height="28" rx="14" fill="#6366f1"/>' +
        '  <text x="180" y="164" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="900">▶ تشغيل المقطع</text>' +
        '</svg>'
      );
    },
    "audio-challenge-step-3": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="الضغط على الجرس وتخمين الصوت">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#0b1026" stroke="#fbbf24" stroke-opacity="0.5"/>' +
        '  <text x="180" y="28" text-anchor="middle" fill="#fde68a" font-size="11.5" font-weight="900">🔔 اضغط الجرس فور معرفتك للصوت!</text>' +
        '  <circle cx="180" cy="94" r="46" fill="#4f46e5" stroke="#22d3ee" stroke-width="3.5"/>' +
        '  <text x="180" y="92" text-anchor="middle" fill="#fff" font-size="24">🔔</text>' +
        '  <text x="180" y="114" text-anchor="middle" fill="#e0f2fe" font-size="10.5" font-weight="900">أعرف الإجابة!</text>' +
        '  <rect x="52" y="150" width="256" height="24" rx="8" fill="#064e3b" stroke="#34d399"/>' +
        '  <text x="180" y="166" text-anchor="middle" fill="#a7f3d0" font-size="9.8" font-weight="800">⚡ كلما خمّنت من ثوانٍ أقل كسبت نقاطاً أعلى!</text>' +
        '</svg>'
      );
    },
    "audio-challenge-step-4": function () {
      return (
        '<svg viewBox="0 0 360 190" class="htp-svg-mockup" role="img" aria-label="كشف الإجابة واحتساب النقاط في تحدي الصوت">' +
        '  <rect x="6" y="6" width="348" height="178" rx="16" fill="#091024" stroke="#10b981" stroke-opacity="0.5"/>' +
        '  <rect x="26" y="22" width="308" height="58" rx="12" fill="#064e3b" stroke="#34d399" stroke-width="1.6"/>' +
        '  <text x="180" y="44" text-anchor="middle" fill="#a7f3d0" font-size="9.5" font-weight="800">✅ الإجابة الصحيحة</text>' +
        '  <text x="180" y="68" text-anchor="middle" fill="#fff" font-size="14" font-weight="900">شارة مسلسل «باب الحارة»</text>' +
        '  <rect x="190" y="96" width="144" height="36" rx="10" fill="#059669"/>' +
        '  <text x="262" y="119" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">🏆 +300 للفريق 1</text>' +
        '  <rect x="26" y="96" width="144" height="36" rx="10" fill="#1e293b" stroke="#475569"/>' +
        '  <text x="98" y="119" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="800">المقطع التالي ←</text>' +
        '  <text x="180" y="160" text-anchor="middle" fill="#94a3b8" font-size="9.5">أعلى مجموع نقاط بنهاية المقاطع يفوز بالجولة</text>' +
        '</svg>'
      );
    }
  };

  /* =========================================================
     بيانات شرح الألعاب الست بالتفصيل الكامل
     ========================================================= */
  var GAMES_DATA = [
    {
      id: "seen-jeem",
      title: "سين جيم",
      subtitle: "التحدي الثقافي — لوحة الفئات الكلاسيكية",
      icon: "🎯",
      accent: "cyan",
      launchAction: "seen-jeem",
      ctaLabel: "🎯 ابدأ لعب سين جيم الآن",
      quickInfo: [
        { icon: "👥", label: "عدد اللاعبين", value: "2 إلى 4 فرق (أي عدد)" },
        { icon: "⏱️", label: "المدة التقريبية", value: "20 – 35 دقيقة" },
        { icon: "📺", label: "طريقة اللعب", value: "شاشة واحدة (+ جرس هواتف اختياري)" },
        { icon: "🔄", label: "اتجاه الشاشة", value: "أفقي Landscape (16:9)" }
      ],
      steps: [
        {
          num: 1,
          guideKey: "seen-jeem-step-1",
          title: "اختر 6 فئات من البنك",
          desc: "تصفّح الفئات الرئيسية والفرعية (الدول، التاريخ، السينما، التحديات البصرية، الرياضة، وغيرها) واختر 6 فئات تلائم اهتمامات الجلسة."
        },
        {
          num: 2,
          guideKey: "seen-jeem-step-2",
          title: "قسّم اللاعبين إلى فريقين وسمّهما",
          desc: "أدخل أسماء الفريقين (ويمكنك اللعب حتى 4 فرق) واختر إعدادات المؤقت ووسائل المساعدة ثم اضغط ابدأ المباراة."
        },
        {
          num: 3,
          guideKey: "seen-jeem-step-3",
          title: "لوحة الأسئلة ومستويات الصعوبة",
          desc: "تظهر لوحة عرضية من 6 فئات، تحت كل فئة أسئلة بدرجات صعوبة متدرجة: 200 (سهل)، 400 (متوسط)، و600 (صعب). يختار الفريق صاحب الدور الفئة والقيمة."
        },
        {
          num: 4,
          guideKey: "seen-jeem-step-4",
          title: "وسائل المساعدة واحتساب النقاط",
          desc: "يظهر السؤال مع مؤقت زمني ووسائل مساعدة تكتيكية (دبل النقاط ×2، تبديل السؤال، سرقة السؤال). بعد الإجابة تُمنح النقاط تلقائياً ويُعلن الفائز بنهاية اللوحة أو الجولة النهائية."
        }
      ],
      scoringRules: [
        "السؤال السهل = 200 نقطة، المتوسط = 400 نقطة، الصعب = 600 نقطة.",
        "وسيلة «دبل النقاط ×2» تضاعف قيمة السؤال الحالي (تُفعَّل قبل كشف الإجابة).",
        "وسيلة «تبديل السؤال» تستبدل السؤال بسؤال بديل من نفس المستوى، و«سرقة السؤال» تتيح للخصم خطف النقاط عند خطأ الفريق صاحب الدور.",
        "في حالة التعادل أو نهاية اللوحة يمكن تفعيل جولة الرهان النهائي الحاسمة."
      ],
      tips: [
        "احتفظ بوسيلة «دبل النقاط ×2» لأسئلة الـ 600 في الفئة التي يتقنها فريقك.",
        "نوّع بين الفئات البصرية والثقافية لإشراك جميع أفراد الجلسة.",
        "استخدم زر «شاشة العرض TV» إذا كان لديكم تلفزيون ولابتوب لتجربة برامج مسابقات حقيقية."
      ]
    },
    {
      id: "family-feud",
      title: "فاميلي فيود",
      subtitle: "تحدي الجمهور — أشهر إجابات الناس",
      icon: "🎤",
      accent: "gold",
      launchAction: "family-feud",
      ctaLabel: "🎤 ابدأ لعب فاميلي فيود الآن",
      quickInfo: [
        { icon: "👥", label: "عدد اللاعبين", value: "فريقان (4 – 12 لاعباً)" },
        { icon: "⏱️", label: "المدة التقريبية", value: "15 – 25 دقيقة" },
        { icon: "📺", label: "طريقة اللعب", value: "شاشة واحدة أو هواتف للجرس والمقدّم" },
        { icon: "🔄", label: "اتجاه الشاشة", value: "أفقي Landscape (16:9)" }
      ],
      steps: [
        {
          num: 1,
          guideKey: "family-feud-step-1",
          title: "تخمين الإجابات الأكثر شيوعاً",
          desc: "فكرة اللعبة مبنية على استطلاعات حقيقية للجمهور: هدف فريقك ليس الإجابة العلمية الوحيدة، بل الإجابات الأكثر تكراراً على ألسنة الناس."
        },
        {
          num: 2,
          guideKey: "family-feud-step-2",
          title: "جولة المواجهة السريعة (Face-Off)",
          desc: "يتقدم لاعب من كل فريق للضغط على الجرس (عبر الهاتف أو مفاتيح A / L). صاحب الإجابة الأعلى ترتيباً يفوز بالمواجهة ويختار «العب الجولة» أو «مرّر للخصم»."
        },
        {
          num: 3,
          guideKey: "family-feud-step-3",
          title: "كشف لوحة الإجابات وجمع الرصيد",
          desc: "يتناوب أعضاء الفريق صاحب الدور على تخمين باقي الإجابات المخفية على اللوحة. كل إجابة صحيحة تنقلب بطاقتها وتُضاف نقاطها إلى رصيد الجولة."
        },
        {
          num: 4,
          guideKey: "family-feud-step-4",
          title: "الأخطاء الثلاثة (3 Strikes) وسرقة النقاط",
          desc: "كل إجابة غير موجودة تُسجِّل علامة X حمراء (Strike). عند الوصول إلى 3 أخطاء (✕ ✕ ✕) ينتقل الدور للفريق المنافس في محاولة واحدة لـ «سرقة» كامل نقاط الجولة!"
        }
      ],
      scoringRules: [
        "كل إجابة على اللوحة تحمل عدد نقاط يساوي نسبة من اختاروها في الاستطلاع.",
        "مضاعفات الجولات: الجولتان 1 و 2 (×1)، الجولة 3 (×2)، الجولة 4 فأكثر (×3).",
        "عند 3 أخطاء (Strikes): إذا نجح الفريق المنافس في تخمين أي إجابة متبقية يسرق كامل رصيد الجولة، وإلا يحتفظ بها الفريق الأصلي.",
        "تشمل اللعبة جولة «Fast Money» النهائية السريعة لجمع 200 نقطة خلال 25 ثانية."
      ],
      tips: [
        "فكّر مثل أغلبية الناس لا بالإجابات النادرة — أول ما يخطر بالبال غالباً هو الأعلى نقاطاً!",
        "أثناء دور الخصم، تشاور مع فريقك بهدوء لتحضير إجابة قوية في حال وصلوا إلى 3 أخطاء.",
        "جرّب «وضع المقدّم المنفصل» عبر QR لتظهر الإجابات على هاتف المقدّم وتبقى اللوحة نظيفة للجمهور."
      ]
    },
    {
      id: "mafia",
      title: "المافيا",
      subtitle: "لعبة الغموض والليل والنهار — الراوي الآلي",
      icon: "🕶️",
      accent: "purple",
      launchAction: "mafia",
      ctaLabel: "🕶️ ابدأ لعب المافيا الآن",
      quickInfo: [
        { icon: "👥", label: "عدد اللاعبين", value: "4 إلى 16 لاعباً" },
        { icon: "⏱️", label: "المدة التقريبية", value: "15 – 30 دقيقة" },
        { icon: "📱", label: "طريقة اللعب", value: "هاتف لكل لاعب (عبر رمز QR)" },
        { icon: "📱", label: "اتجاه الشاشة", value: "عمودي / مرن على الهاتف" }
      ],
      steps: [
        {
          num: 1,
          guideKey: "mafia-step-1",
          title: "الانضمام عبر رمز الـ QR",
          desc: "يُنشئ المضيف الغرفة فيظهر رمز QR وكود الغرفة. يمسح كل لاعب الكود بهاتفه ويكتب اسمه لينضم فوراً دون تحميل أي تطبيق."
        },
        {
          num: 2,
          guideKey: "mafia-step-2",
          title: "توزيع الأدوار السرية على كل هاتف",
          desc: "يقوم الراوي الآلي بتوزيع الأدوار بسرية تامة على هاتف كل لاعب: المافيا (🕶️)، الطبيب (🩺)، المحقق (🔎)، والمواطنون (🏘️)."
        },
        {
          num: 3,
          guideKey: "mafia-step-3",
          title: "مرحلة الليل (المهام السرية)",
          desc: "يُغمض الجميع أعينهم ويُنفّذ أصحاب الأدوار مهامهم سراً من هواتفهم: المافيا تختار ضحية، الطبيب يحمي لاعباً، والمحقق يفحص هوية أحد المشتبه بهم."
        },
        {
          num: 4,
          guideKey: "mafia-step-4",
          title: "مرحلة النهار (النقاش والتصويت)",
          desc: "يستيقظ الجميع ويُعلن الراوي أحداث الليلة. يبدأ النقاش والشك وتبادل الاتهامات، ثم يصوّت الجميع من هواتفهم لطرد المشتبه به الأكثر أصواتاً."
        }
      ],
      scoringRules: [
        "شروط فوز المواطنين 🏘️: كشف وطرد جميع أفراد المافيا قبل أن يسيطروا على المدينة.",
        "شروط فوز المافيا 🕶️: أن يصبح عدد أفراد المافيا مساوياً لعدد المواطنين الأحياء أو أكثر منهم.",
        "الطبيب يمكنه إنقاذ الضحية إذا طابق اختياره اختيار المافيا في نفس الليلة.",
        "الراوي الآلي يضيف شاشة تمويه للمواطنين ليلاً حتى لا ينكشف من يستخدم هاتفه!"
      ],
      tips: [
        "إذا كنت محققاً، لا تكشف دورك مبكراً قبل أن تجمع دليلاً قوياً على أحد أفراد المافيا.",
        "إذا كنت من المافيا، شارك في النقاش بشكل طبيعي ولا تدافع بحماس مبالغ فيه عن زميلك.",
        "انتبه لتناقض القصص وسرعة توجيه الاتهامات دون سبب واضح في مرحلة النهار."
      ]
    },
    {
      id: "bara-salfa",
      title: "برا السالفة",
      subtitle: "اكشف المتسلّل بينكم بالأسئلة الذكية",
      icon: "🕵️",
      accent: "emerald",
      launchAction: "bara-salfa",
      ctaLabel: "🕵️ ابدأ لعب برا السالفة الآن",
      quickInfo: [
        { icon: "👥", label: "عدد اللاعبين", value: "3 إلى 12 لاعباً" },
        { icon: "⏱️", label: "المدة التقريبية", value: "10 – 15 دقيقة" },
        { icon: "📱", label: "طريقة اللعب", value: "هاتف لكل لاعب (QR) أو تمرير جهاز واحد" },
        { icon: "📱", label: "اتجاه الشاشة", value: "عمودي / مرن على الهاتف" }
      ],
      steps: [
        {
          num: 1,
          guideKey: "bara-salfa-step-1",
          title: "اختيار الفئة وإضافة اللاعبين",
          desc: "اختر إحدى الفئات الـ 12 المدمجة (أكلات، حيوانات، دول، مسلسلات، مهن...) وأضف اللاعبين سواء بتمرير هاتف واحد أو عبر هواتفهم برمز QR."
        },
        {
          num: 2,
          guideKey: "bara-salfa-step-2",
          title: "توزيع الكلمة السرية",
          desc: "تظهر نفس الكلمة السرية على هواتف جميع اللاعبين (مثلاً: الشاورما)، باستثناء لاعب واحد فقط يظهر له «أنت برا السالفة!» دون معرفة الكلمة."
        },
        {
          num: 3,
          guideKey: "bara-salfa-step-3",
          title: "جولة الأسئلة غير المباشرة",
          desc: "يسأل كل لاعب لاعباً آخر سؤالاً ذكياً وغير مباشر حول الكلمة. يجب أن تثبت للآخرين أنك تعرف الكلمة دون أن تُسهّل على «برا السالفة» اكتشافها!"
        },
        {
          num: 4,
          guideKey: "bara-salfa-step-4",
          title: "التصويت والفرصة الأخيرة للتخمين",
          desc: "يصوّت الجميع على من يعتقدون أنه «برا السالفة». وبعد كشفه، يحصل «برا السالفة» على فرصة أخيرة لتخمين الكلمة الصحيحة من بين الخيارات لخطف النقاط!"
        }
      ],
      scoringRules: [
        "كل لاعب يُصوّت بشكل صحيح على الشخص «برا السالفة» يكسب +100 نقطة.",
        "إذا نجح «برا السالفة» في تخمين الكلمة السرية من الخيارات في النهاية يكسب +100 نقطة حتى لو تم كشفه!",
        "إذا أفلت «برا السالفة» من التصويت ولم يكشفه الأغلبية يكسب نقاط التمويه بنجاح."
      ],
      tips: [
        "إذا كنت داخل السالفة، لا تطرح أسئلة مباشرة جداً (مثل: هل تُلف بالخبز؟) وإلا سيعرفها المتسلّل فوراً.",
        "إذا كنت «برا السالفة»، استمع جيداً لتفاصيل إجابات الآخرين وأجب بثقة وبعبارات عامة ذكية.",
        "راقب اللاعب الذي يطرح أسئلة عامة جداً مثل «هل تحبها؟» أو يتأخر في الإجابة!"
      ]
    },
    {
      id: "charades",
      title: "من غير كلام",
      subtitle: "التمثيل الصامت وتخمين الكلمات",
      icon: "🎭",
      accent: "pink",
      launchAction: "charades",
      ctaLabel: "🎭 ابدأ لعب من غير كلام الآن",
      quickInfo: [
        { icon: "👥", label: "عدد اللاعبين", value: "فريقان أو أكثر (4+ لاعبين)" },
        { icon: "⏱️", label: "المدة التقريبية", value: "10 – 20 دقيقة" },
        { icon: "📱", label: "طريقة اللعب", value: "شاشة واحدة / هاتف بيد الممثّل" },
        { icon: "📱", label: "اتجاه الشاشة", value: "عمودي / مرن على الهاتف" }
      ],
      steps: [
        {
          num: 1,
          guideKey: "charades-step-1",
          title: "اختر الفئة وإعدادات الجولة",
          desc: "اختر الفئة المناسبة للجلسة (أفلام، مسلسلات، أمثال شعبية، مهن، أكلات، حيوانات...) وحدّد عدد الفرق ومدة كل جولة."
        },
        {
          num: 2,
          guideKey: "charades-step-2",
          title: "قواعد التمثيل الصامت وشاشة الكلمة",
          desc: "يرى الممثّل الكلمة السرية وحده ويبدأ المؤقت. ممنوع الكلام أو الهمس أو تحريك الشفاه بالحروف أو الإشارة لأشياء تحمل الاسم؛ مسموح فقط بالإيماءات وتحديد عدد الكلمات بالأصابع."
        },
        {
          num: 3,
          guideKey: "charades-step-3",
          title: "التمثيل والتخمين قبل انتهاء الوقت",
          desc: "يمثّل اللاعب الكلمة أو الفكرة بحركات واضحة بينما يحاول فريقه تخمينها قبل وصول المؤقت إلى الصفر."
        },
        {
          num: 4,
          guideKey: "charades-step-4",
          title: "احتساب النقاط وتبادل الأدوار",
          desc: "عند التخمين الصحيح اضغط «صح» لإضافة النقاط والانتقال لكلمة جديدة (أو «تخطي» لتبديلها)، ثم ينتقل الدور للفريق الآخر حتى إعلان الفائز."
        }
      ],
      scoringRules: [
        "كل كلمة يُخمّنها الفريق بنجاح قبل انتهاء المؤقت تمنح +100 نقطة.",
        "زر «تخطي» ينتقل لكلمة جديدة بدون نقاط لتفادي إضاعة الوقت على كلمة صعبة.",
        "إذا نطق الممثّل بأي كلمة أو همس بها تُلغى البطاقة الحالية فوراً."
      ],
      tips: [
        "ابدأ دائماً بالإشارة بأصابعك لعدد الكلمات (مثلاً 3 أصابع = 3 كلمات) ثم ابدأ بأسهل كلمة فيها.",
        "قسّم الكلمات الصعبة إلى مقاطع أو استخدم المتضادات والإيماءات المشهورة (مثل إشارة الكاميرا للأفلام).",
        "لا تضيّع أكثر من 20 ثانية على كلمة لم يفهمها فريقك — استخدم «تخطي» لجمع نقاط أسرع."
      ]
    },
    {
      id: "audio-challenge",
      title: "تحدي الصوت",
      subtitle: "خمّن المقطع الصوتي وتحدّى سرعة الفرق",
      icon: "🎵",
      accent: "indigo",
      launchAction: "audio-challenge",
      ctaLabel: "🎵 ابدأ لعب تحدي الصوت الآن",
      quickInfo: [
        { icon: "👥", label: "عدد اللاعبين", value: "2 إلى 4 فرق أو فردي" },
        { icon: "⏱️", label: "المدة التقريبية", value: "10 – 20 دقيقة" },
        { icon: "📱", label: "طريقة اللعب", value: "شاشة واحدة + سماعات (+ جرس QR اختياري)" },
        { icon: "📱", label: "اتجاه الشاشة", value: "عمودي / مرن على الهاتف" }
      ],
      steps: [
        {
          num: 1,
          guideKey: "audio-challenge-step-1",
          title: "اختيار المقاطع الصوتية والفرق",
          desc: "اختر مصدر المقاطع الصوتية (من بنك تعليلة، فئاتك الخاصة، أو ملفات جهازك) وحدّد أسماء الفرق، مع إمكانية تفعيل جرس الهواتف عبر QR."
        },
        {
          num: 2,
          guideKey: "audio-challenge-step-2",
          title: "تشغيل الصوت والتدرّج الزمني",
          desc: "اضغط تشغيل للاستماع إلى المقطع الصوتي مع موجات الصوت والمؤقت الزمني. يمكنك الاستماع لمقطع قصير أولاً ثم زيادة المدة إذا لم يعرفه أحد."
        },
        {
          num: 3,
          guideKey: "audio-challenge-step-3",
          title: "جرس السرعة وتخمين الصوت",
          desc: "أول فريق يتعرّف على الصوت أو الشارة أو ينفّذ التحدي الصوتي يضغط الجرس بأسرع وقت قبل انتهاء المؤقت لتقديم إجابته."
        },
        {
          num: 4,
          guideKey: "audio-challenge-step-4",
          title: "كشف الإجابة واحتساب النقاط",
          desc: "يكشف المقدّم الإجابة الصحيحة ويمنح النقاط للفريق الفائز بالجولة. الفريق صاحب أعلى مجموع نقاط بنهاية المقاطع يتوّج بالمركز الأول."
        }
      ],
      scoringRules: [
        "التخمين الصحيح من أول ثوانٍ يمنح أعلى نقاط، وتقل النقاط مع كشف مدة أطول من المقطع.",
        "في حال تفعيل جرس الهواتف (QR)، يُسجَّل أسرع ضاغط بالميلي ثانية لمنع الخلاف.",
        "يمكن إضافة مقاطع صوتية مخصصة من جهازك عبر «فئاتي الخاصة» لمضاعفة المتعة."
      ],
      tips: [
        "ارفع صوت الجهاز أو وصّله بسماعة بلوتوث قبل بدء الجولة ليسمع الجميع بوضوح.",
        "تذكّر التأكد من عدم كتم صوت الهاتف (الوضع الصامت على آيفون) قبل تشغيل المقاطع.",
        "لا تتعجّل بالضغط على الجرس قبل أن تتأكد، فالإجابة الخاطئة تمنح الفرصة للفريق المنافس!"
      ]
    }
  ];

  /* =========================================================
     بناء وعرض مكوّن HowToPlayPage
     ========================================================= */
  var containerEl = null;
  var activeGameId = "seen-jeem";
  var isOpenFlag = false;

  function renderGuideVisual(guideKey, altText) {
    var customImg = GUIDE_IMAGES[guideKey] || (window.MEEDAN_GUIDE_IMAGES && window.MEEDAN_GUIDE_IMAGES[guideKey]);
    var mockupFn = MOCKUPS[guideKey];
    var mockupHtml = typeof mockupFn === "function" ? mockupFn() : "";

    if (customImg) {
      var src = /^(https?:|data:|\/|public\/|images\/)/i.test(customImg) ? customImg : GUIDE_IMAGE_BASE + customImg;
      return (
        '<div class="htp-visual-frame" data-guide-key="' + escapeHtml(guideKey) + '">' +
        '  <img class="htp-guide-photo" src="' + escapeHtml(src) + '" alt="' + escapeHtml(altText) + '" loading="lazy" ' +
        '       onerror="this.hidden=true;if(this.nextElementSibling)this.nextElementSibling.hidden=false;" />' +
        '  <div class="htp-mockup-fallback" hidden>' + mockupHtml + "</div>" +
        "</div>"
      );
    }

    return (
      '<div class="htp-visual-frame" data-guide-key="' + escapeHtml(guideKey) + '">' +
      mockupHtml +
      "</div>"
    );
  }

  function renderGameContent(game) {
    var idx = GAMES_DATA.findIndex(function (g) { return g.id === game.id; });
    var prevGame = GAMES_DATA[(idx - 1 + GAMES_DATA.length) % GAMES_DATA.length];
    var nextGame = GAMES_DATA[(idx + 1) % GAMES_DATA.length];

    var quickCardsHtml = game.quickInfo
      .map(function (item) {
        return (
          '<div class="htp-meta-pill">' +
          '  <span class="htp-meta-icon" aria-hidden="true">' + item.icon + "</span>" +
          '  <div class="htp-meta-text">' +
          '    <span class="htp-meta-label">' + escapeHtml(item.label) + "</span>" +
          '    <strong class="htp-meta-value">' + escapeHtml(item.value) + "</strong>" +
          "  </div>" +
          "</div>"
        );
      })
      .join("");

    var stepsHtml = game.steps
      .map(function (step) {
        return (
          '<article class="htp-step-card">' +
          '  <div class="htp-step-visual">' +
          renderGuideVisual(step.guideKey, game.title + " - " + step.title) +
          "  </div>" +
          '  <div class="htp-step-body">' +
          '    <div class="htp-step-head">' +
          '      <span class="htp-step-num" aria-hidden="true">' + step.num + "</span>" +
          '      <h3 class="htp-step-title">' + escapeHtml(step.title) + "</h3>" +
          "    </div>" +
          '    <p class="htp-step-desc">' + escapeHtml(step.desc) + "</p>" +
          "  </div>" +
          "</article>"
        );
      })
      .join("");

    var scoringHtml = game.scoringRules
      .map(function (r) {
        return "<li>" + escapeHtml(r) + "</li>";
      })
      .join("");

    var tipsHtml = game.tips
      .map(function (t) {
        return "<li>" + escapeHtml(t) + "</li>";
      })
      .join("");

    return (
      '<div class="htp-game-panel htp-accent-' + escapeHtml(game.accent) + '" role="tabpanel" aria-labelledby="htp-tab-' + escapeHtml(game.id) + '">' +
      '  <header class="htp-game-hero">' +
      '    <div class="htp-game-hero-title-row">' +
      '      <span class="htp-game-hero-icon" aria-hidden="true">' + game.icon + "</span>" +
      "      <div>" +
      '        <h2 class="htp-game-hero-title">' + escapeHtml(game.title) + "</h2>" +
      '        <p class="htp-game-hero-sub">' + escapeHtml(game.subtitle) + "</p>" +
      "      </div>" +
      "    </div>" +
      '    <div class="htp-meta-grid">' + quickCardsHtml + "</div>" +
      "  </header>" +
      '  <section class="htp-steps-section" aria-label="خطوات اللعب">' +
      '    <h3 class="htp-section-heading"><span>🧭</span> خطوات اللعب بالتفصيل</h3>' +
      '    <div class="htp-steps-grid">' + stepsHtml + "</div>" +
      "  </section>" +
      '  <div class="htp-rules-tips-grid">' +
      '    <section class="htp-info-box htp-rules-box">' +
      '      <h3 class="htp-info-box-title"><span>🏆</span> قواعد النقاط ووسائل المساعدة</h3>' +
      '      <ul class="htp-bullet-list">' + scoringHtml + "</ul>" +
      "    </section>" +
      '    <section class="htp-info-box htp-tips-box">' +
      '      <h3 class="htp-info-box-title"><span>💡</span> نصائح للفوز</h3>' +
      '      <ul class="htp-bullet-list">' + tipsHtml + "</ul>" +
      "    </section>" +
      "  </div>" +
      '  <div class="htp-game-cta-bar">' +
      '    <button type="button" class="btn btn-primary btn-lg htp-launch-game-btn" data-htp-launch="' + escapeHtml(game.launchAction) + '">' +
      escapeHtml(game.ctaLabel) +
      "    </button>" +
      '    <div class="htp-quick-switch-row">' +
      '      <button type="button" class="btn btn-secondary btn-sm htp-switch-btn" data-htp-tab="' + escapeHtml(prevGame.id) + '">' +
      "        → السابق: " + prevGame.icon + " " + escapeHtml(prevGame.title) +
      "      </button>" +
      '      <button type="button" class="btn btn-secondary btn-sm htp-switch-btn" data-htp-tab="' + escapeHtml(nextGame.id) + '">' +
      "        التالي: " + nextGame.icon + " " + escapeHtml(nextGame.title) + " ←" +
      "      </button>" +
      "    </div>" +
      "  </div>" +
      "</div>"
    );
  }

  function renderFullPage() {
    if (!containerEl) return;
    var activeGame = GAMES_DATA.find(function (g) { return g.id === activeGameId; }) || GAMES_DATA[0];

    var tabsHtml = GAMES_DATA.map(function (g) {
      var isSelected = g.id === activeGame.id;
      return (
        '<button type="button" role="tab" id="htp-tab-' + escapeHtml(g.id) + '"' +
        ' class="htp-tab-pill' + (isSelected ? " is-active" : "") + '"' +
        ' aria-selected="' + (isSelected ? "true" : "false") + '"' +
        ' data-htp-tab="' + escapeHtml(g.id) + '">' +
        '  <span class="htp-tab-icon" aria-hidden="true">' + g.icon + "</span>" +
        '  <span>' + escapeHtml(g.title) + "</span>" +
        "</button>"
      );
    }).join("");

    containerEl.innerHTML =
      '<div class="htp-shell">' +
      '  <div class="htp-top-nav">' +
      '    <button type="button" id="btn-htp-back-home" class="btn btn-secondary btn-sm htp-back-btn">' +
      "      <span>⬅️</span><span>العودة للرئيسية</span>" +
      "    </button>" +
      '    <div class="htp-page-badge">📖 دليل تعليلة التفاعلي</div>' +
      "  </div>" +
      '  <section class="htp-intro-card" aria-label="كيف تبدأ في تعليلة">' +
      '    <div class="htp-intro-header">' +
      '      <h2 class="htp-main-title">كيف تبدأ في <span class="brand-highlight">تعليلة</span>؟</h2>' +
      '      <p class="htp-main-subtitle">كل ما تحتاجه لتشغيل ألعاب الجمعات في ثوانٍ — على شاشة واحدة أو بهواتف جميع اللاعبين عبر رمز QR.</p>' +
      "    </div>" +
      '    <div class="htp-modes-compare">' +
      '      <div class="htp-compare-box">' +
      '        <div class="htp-compare-head"><span aria-hidden="true">📺</span><strong>اللعب على شاشة واحدة (تلفزيون / لابتوب)</strong></div>' +
      '        <p>ضع الشاشة أمام الجميع واختر اللعبة مباشرة. مثالي لألعاب اللوحة العرضية مثل <strong>سين جيم</strong>، <strong>فاميلي فيود</strong>، و<strong>من غير كلام</strong>.</p>' +
      "      </div>" +
      '      <div class="htp-compare-box">' +
      '        <div class="htp-compare-head"><span aria-hidden="true">📱</span><strong>الهواتف كأدوات تحكم عبر رمز QR</strong></div>' +
      '        <p>يمسح كل لاعب رمز الـ QR بهاتفه ليحصل على دوره السري أو جرس السرعة أو شاشة التصويت دون الحاجة لتحميل تطبيق. مثالي لـ <strong>المافيا</strong>، <strong>برا السالفة</strong>، و<strong>جرس فاميلي فيود</strong>.</p>' +
      "      </div>" +
      "    </div>" +
      '    <div class="htp-intro-visual">' +
      renderGuideVisual("intro-qr-flow", "خطوات الاتصال: إنشاء الغرفة ثم رمز QR ثم انضمام اللاعبين من هواتفهم") +
      "    </div>" +
      "  </section>" +
      '  <nav class="htp-tabs-sticky" aria-label="اختر اللعبة لقراءة شرحها">' +
      '    <div class="htp-tabs-scroller" role="tablist">' + tabsHtml + "</div>" +
      "  </nav>" +
      '  <div id="htp-active-game-slot" class="htp-active-game-slot">' +
      renderGameContent(activeGame) +
      "  </div>" +
      '  <div class="htp-bottom-home-row">' +
      '    <button type="button" class="btn btn-ghost btn-sm" data-htp-home="true">🏠 العودة إلى بوابة الألعاب الرئيسية</button>' +
      "  </div>" +
      "</div>";
  }

  function selectGameTab(gameId, shouldScrollToPanel) {
    var exists = GAMES_DATA.some(function (g) { return g.id === gameId; });
    if (!exists) return;
    activeGameId = gameId;

    if (!containerEl) return;
    var tabButtons = containerEl.querySelectorAll(".htp-tab-pill");
    tabButtons.forEach(function (btn) {
      var isMatch = btn.getAttribute("data-htp-tab") === gameId;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", isMatch ? "true" : "false");
      if (isMatch && typeof btn.scrollIntoView === "function") {
        try {
          btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        } catch (_e) {}
      }
    });

    var slot = containerEl.querySelector("#htp-active-game-slot");
    var game = GAMES_DATA.find(function (g) { return g.id === gameId; });
    if (slot && game) {
      slot.innerHTML = renderGameContent(game);
      if (shouldScrollToPanel && typeof slot.scrollIntoView === "function") {
        try {
          slot.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (_e) {}
      }
    }
  }

  function launchGameFromGuide(launchAction) {
    close({ updateHistory: true, scrollTop: false });

    // استدعاء نفس مسار إطلاق اللعبة المعتمد في التطبيق مباشرة
    if (launchAction === "seen-jeem") {
      var sjBtn = document.getElementById("btn-launch-seen-jeem");
      if (sjBtn) sjBtn.click();
      return;
    }
    if (launchAction === "family-feud") {
      if (window.SeenJeemFamilyFeud && typeof window.SeenJeemFamilyFeud.open === "function") {
        window.SeenJeemFamilyFeud.open();
      } else {
        var ffBtn = document.getElementById("btn-launch-family-feud");
        if (ffBtn) ffBtn.click();
      }
      return;
    }
    if (launchAction === "mafia") {
      if (window.SeenJeemMafia && typeof window.SeenJeemMafia.open === "function") {
        window.SeenJeemMafia.open();
      } else {
        var mafiaBtn = document.getElementById("btn-launch-mafia");
        if (mafiaBtn) mafiaBtn.click();
      }
      return;
    }
    if (launchAction === "bara-salfa") {
      if (window.SeenJeemBaraSalfa && typeof window.SeenJeemBaraSalfa.open === "function") {
        window.SeenJeemBaraSalfa.open();
      } else {
        var baraBtn = document.getElementById("btn-launch-bara-salfa");
        if (baraBtn) baraBtn.click();
      }
      return;
    }
    if (launchAction === "charades") {
      var charBtn = document.getElementById("btn-launch-charades-mode");
      if (charBtn) charBtn.click();
      return;
    }
    if (launchAction === "audio-challenge") {
      if (window.SeenJeemAudioChallengeMode && typeof window.SeenJeemAudioChallengeMode.open === "function") {
        window.SeenJeemAudioChallengeMode.open();
      } else {
        var audioBtn = document.getElementById("btn-launch-audio-challenge");
        if (audioBtn) audioBtn.click();
      }
    }
  }

  function open(options) {
    var opts = options && typeof options === "object" ? options : {};
    ensureContainer();
    if (!containerEl) return;

    if (opts.gameId && GAMES_DATA.some(function (g) { return g.id === opts.gameId; })) {
      activeGameId = opts.gameId;
    }

    // إظهار شاشة setup-screen (القائمة غير المقفولة) لضمان التمرير الطبيعي وعدم تفعيل game-lock أو LandscapeGuard
    var setupScreen = document.getElementById("setup-screen");
    var gameScreen = document.getElementById("game-screen");
    if (gameScreen) gameScreen.classList.remove("active");
    if (setupScreen) setupScreen.classList.add("active");

    var hub = document.getElementById("game-hub-view");
    var sj = document.getElementById("seen-jeem-setup-view");
    var dock = document.getElementById("setup-action-dock");
    if (hub) hub.hidden = true;
    if (sj) sj.hidden = true;
    if (dock) dock.hidden = true;

    renderFullPage();
    containerEl.hidden = false;
    isOpenFlag = true;
    document.title = "طريقة اللعب | تعليلة";

    // التأكد من عدم وجود game-lock أو LandscapeGuard على صفحة طريقة اللعب
    document.documentElement.classList.remove("game-lock");
    document.body.classList.remove("game-lock", "is-stage16x9-active", "is-landscape-guard-blocked");
    if (window.AlMaidanLandscapeGuard && typeof window.AlMaidanLandscapeGuard.refresh === "function") {
      window.AlMaidanLandscapeGuard.refresh();
    }

    // تحديث العنوان داخلياً عبر History API بدون أي Redirect خارجي
    if (opts.updateHistory !== false && window.history && typeof window.history.pushState === "function") {
      try {
        var currentPath = String(window.location.pathname || "");
        if (currentPath !== "/how-to-play" && window.location.protocol !== "file:") {
          window.history.pushState({ view: "how-to-play", gameId: activeGameId }, "", "/how-to-play");
        }
      } catch (_err) {}
    }

    if (opts.scrollTop !== false) {
      try {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (_err) {
        window.scrollTo(0, 0);
      }
    }
  }

  function close(options) {
    var opts = options && typeof options === "object" ? options : {};
    if (containerEl) {
      containerEl.hidden = true;
    }
    isOpenFlag = false;
    document.title = "تعليلة | منصة ألعاب الجمعات والتحدي";

    var hub = document.getElementById("game-hub-view");
    var sj = document.getElementById("seen-jeem-setup-view");
    var dock = document.getElementById("setup-action-dock");
    if (hub) hub.hidden = false;
    if (sj) sj.hidden = true;
    if (dock) dock.hidden = true;

    if (opts.updateHistory !== false && window.history && typeof window.history.replaceState === "function") {
      try {
        if (String(window.location.pathname || "") === "/how-to-play" && window.location.protocol !== "file:") {
          window.history.replaceState({ view: "hub" }, "", "/");
        }
      } catch (_err) {}
    }

    if (opts.scrollTop !== false) {
      try {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (_err) {
        window.scrollTo(0, 0);
      }
    }
  }

  function ensureContainer() {
    if (containerEl && document.body.contains(containerEl)) return containerEl;
    containerEl = document.getElementById("how-to-play-view");
    if (!containerEl) {
      var setupContainer = document.querySelector("#setup-screen > .setup-container");
      if (!setupContainer) return null;
      containerEl = document.createElement("section");
      containerEl.id = "how-to-play-view";
      containerEl.className = "how-to-play-view";
      containerEl.setAttribute("aria-label", "دليل طريقة اللعب");
      containerEl.hidden = true;
      setupContainer.appendChild(containerEl);
    }

    if (!containerEl.dataset.htpBound) {
      containerEl.dataset.htpBound = "1";
      containerEl.addEventListener("click", function (ev) {
        var target = ev.target && ev.target.closest ? ev.target.closest("button") : null;
        if (!target) return;

        if (target.id === "btn-htp-back-home" || target.getAttribute("data-htp-home") === "true") {
          close();
          return;
        }

        var tabId = target.getAttribute("data-htp-tab");
        if (tabId) {
          var isBottomSwitch = target.classList.contains("htp-switch-btn");
          selectGameTab(tabId, isBottomSwitch);
          return;
        }

        var launchAction = target.getAttribute("data-htp-launch");
        if (launchAction) {
          launchGameFromGuide(launchAction);
        }
      });
    }
    return containerEl;
  }

  function bindGlobalTriggers() {
    ensureContainer();

    var triggerIds = [
      "btn-header-how-to-play",
      "btn-open-how-to-play",
      "btn-footer-how-to-play"
    ];

    triggerIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.dataset.htpTriggerBound) return;
      el.dataset.htpTriggerBound = "1";
      el.addEventListener("click", function (ev) {
        if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
        open();
      });
    });

    // معالجة زر الرجوع في المتصفح (Back/Forward) بسلاسة
    window.addEventListener("popstate", function () {
      var path = String(window.location.pathname || "").replace(/\/+$/, "");
      if (path === "/how-to-play" || window.location.hash === "#how-to-play") {
        open({ updateHistory: false });
      } else if (isOpenFlag) {
        close({ updateHistory: false });
      }
    });

    // فتح الصفحة تلقائياً إذا دخل المستخدم مباشرة على /how-to-play أو #how-to-play
    var initPath = String(window.location.pathname || "").replace(/\/+$/, "");
    if (initPath === "/how-to-play" || window.location.hash === "#how-to-play") {
      open({ updateHistory: false, scrollTop: false });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindGlobalTriggers);
  } else {
    bindGlobalTriggers();
  }

  var api = {
    open: open,
    close: close,
    selectGame: selectGameTab,
    isOpen: function () {
      return isOpenFlag;
    },
    getGames: function () {
      return GAMES_DATA.slice();
    },
    registerGuideImages: function (map) {
      if (map && typeof map === "object") {
        Object.keys(map).forEach(function (k) {
          GUIDE_IMAGES[k] = map[k];
        });
        if (isOpenFlag) renderFullPage();
      }
    }
  };

  window.HowToPlayPage = api;
  window.AlMaidanHowToPlay = api;
})();
