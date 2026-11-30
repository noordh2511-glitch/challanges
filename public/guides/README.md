# دليل صور شرح الألعاب (`public/guides/`)

يمكنك استبدال أي رسم توضيحي (SVG Visual Mockup) داخل صفحة **طريقة اللعب** (`HowToPlayPage`) بصورة حقيقية (PNG أو WebP أو JPG) عبر وضعها في هذا المجلد وتسجيل اسمها في `window.MEEDAN_GUIDE_IMAGES` (أو داخل `GUIDE_IMAGES` في `src/js/howToPlayPage.js`).

## أسماء المفاتيح المدعومة

### المقدمة
- `intro-qr-flow` — رسم خطوات إنشاء الغرفة ← رمز QR ← انضمام الهواتف

### سين جيم (`seen-jeem`)
- `seen-jeem-step-1` — اختيار 6 فئات
- `seen-jeem-step-2` — تسمية الفريقين
- `seen-jeem-step-3` — لوحة الأسئلة (200 / 400 / 600)
- `seen-jeem-step-4` — وسائل المساعدة واحتساب النقاط

### فاميلي فيود (`family-feud`)
- `family-feud-step-1` — إعداد الفريقين واختيار الحزمة
- `family-feud-step-2` — جولة المواجهة السريعة (Face-off)
- `family-feud-step-3` — لوحة الإجابات الأكثر شيوعاً
- `family-feud-step-4` — الأخطاء الثلاثة (3 Strikes) والسرقة

### المافيا (`mafia`)
- `mafia-step-1` — الانضمام عبر رمز QR
- `mafia-step-2` — بطاقات الأدوار السرية (مافيا، طبيب، محقق، مواطن)
- `mafia-step-3` — مرحلة الليل والمهام السرية
- `mafia-step-4` — مرحلة النهار والنقاش والتصويت

### برا السالفة (`bara-salfa`)
- `bara-salfa-step-1` — اختيار الفئة وإضافة اللاعبين
- `bara-salfa-step-2` — شاشتا اللاعب العادي واللاعب برا السالفة
- `bara-salfa-step-3` — جولة الأسئلة غير المباشرة
- `bara-salfa-step-4` — التصويت وتخمين الكلمة السرية

### من غير كلام (`charades`)
- `charades-step-1` — اختيار الفئة والفرق
- `charades-step-2` — شاشة الكلمة والمؤقت وقواعد التمثيل الصامت
- `charades-step-3` — التمثيل وتخمين الفريق قبل انتهاء الوقت
- `charades-step-4` — احتساب النقاط وتبادل الأدوار

### تحدي الصوت (`audio-challenge`)
- `audio-challenge-step-1` — اختيار المقاطع الصوتية والفرق
- `audio-challenge-step-2` — موجات الصوت والمؤقت الزمني
- `audio-challenge-step-3` — جرس السرعة وتخمين الصوت
- `audio-challenge-step-4` — كشف الإجابة واحتساب النقاط
