/**
 * scripts/batch4/batch4Data.mjs
 *
 * Handcrafted, 1-to-1 curated visual asset specifications for Batch 4 (4 multi-image categories = 200 questions = 450 image slots):
 *   1. sh16-link-city  (50 questions × 2 = 100 images)
 *   2. sh16-link-inv   (50 questions × 2 = 100 images)
 *   3. sh16-link-word  (50 questions × 2 = 100 images)
 *   4. sh16-link-3pic  (50 questions × 3 = 150 images)
 *
 * Source types:
 *   - { copy: "assets/..." }                           : Reuse already-verified local PNG (re-encoded to 600x600 palette PNG if needed)
 *   - { flag: "iso2" }                                 : Official national flag from flagcdn.com/w640/{iso2}.png on dark navy card
 *   - { wiki: ["Exact Title", ...], crop?, allowMap? } : Official Wikipedia REST API /page/summary or Wikidata P18 photo (>= 400px, no SVG)
 *   - { icon: "simpleIconSlug" }                       : Official brand/symbol vector from simple-icons
 *   - { svg: { type, ... } }                           : Clean universal graphic for colors, numbers, formulas, geometric/universal symbols
 *   - { missing: "reason" }                            : Intentionally omitted (copyrighted fictional character / restricted photo)
 */

export const BATCH4_SPECS = {
  // =========================================================================
  // 1) sh16-link-city (50 questions × 2 = 100 images)
  // =========================================================================
  "sh16-link-city": {
    "01a.png": { copy: "assets/sh16-blur-land/01.png" }, // برج إيفل
    "01b.png": { flag: "fr" }, // فرنسا
    "02a.png": { copy: "assets/sh16-blur-land/02.png" }, // أهرامات الجيزة
    "02b.png": { flag: "eg" }, // مصر
    "03a.png": { copy: "assets/sh16-blur-land/03.png" }, // الخزنة في البتراء
    "03b.png": { flag: "jo" }, // الأردن
    "04a.png": { copy: "assets/sh16-blur-land/05.png" }, // تاج محل
    "04b.png": { flag: "in" }, // الهند
    "05a.png": { copy: "assets/sh16-blur-land/08.png" }, // الكولوسيوم
    "05b.png": { flag: "it" }, // إيطاليا
    "06a.png": { copy: "assets/sh16-blur-land/06.png" }, // برج خليفة
    "06b.png": { flag: "ae" }, // الإمارات
    "07a.png": { copy: "assets/sh16-blur-land/04.png" }, // تمثال الحرية
    "07b.png": { flag: "us" }, // الولايات المتحدة
    "08a.png": { copy: "assets/sh16-blur-land/10.png" }, // ساعة بيغ بن
    "08b.png": { flag: "gb" }, // بريطانيا
    "09a.png": { copy: "assets/sh16-blur-land/13.png" }, // قبة الصخرة
    "09b.png": { flag: "ps" }, // فلسطين
    "10a.png": { copy: "assets/sh16-blur-land/07.png" }, // سور الصين العظيم
    "10b.png": { flag: "cn" }, // الصين
    "11a.png": { copy: "assets/sh16-blur-land/11.png" }, // دار أوبرا سيدني
    "11b.png": { flag: "au" }, // أستراليا
    "12a.png": { copy: "assets/sh16-blur-land/19.png" }, // قصر الحمراء
    "12b.png": { flag: "es" }, // إسبانيا
    "13a.png": { copy: "assets/sh16-blur-land/09.png" }, // برج بيزا المائل
    "13b.png": { flag: "it" }, // إيطاليا
    "14a.png": { copy: "assets/sh16-blur-land/17.png" }, // آيا صوفيا
    "14b.png": { flag: "tr" }, // تركيا
    "15a.png": { copy: "assets/sh16-blur-land/21.png" }, // معبد البارثينون
    "15b.png": { flag: "gr" }, // اليونان
    "16a.png": { copy: "assets/sh16-blur-land/12.png" }, // تمثال المسيح الفادي
    "16b.png": { flag: "br" }, // البرازيل
    "17a.png": { copy: "assets/sh16-blur-land/18.png" }, // ماتشو بيتشو
    "17b.png": { flag: "pe" }, // بيرو
    "18a.png": { wiki: ["Bibliotheca Alexandrina"] }, // مكتبة الإسكندرية
    "18b.png": { flag: "eg" }, // مصر
    "19a.png": { copy: "assets/sh16-zoom-land/25.png" }, // المسجد الأموي الكبير
    "19b.png": { flag: "sy" }, // سوريا
    "20a.png": { copy: "assets/sh16-blur-land/43.png" }, // المئذنة الملوية
    "20b.png": { flag: "iq" }, // العراق
    "21a.png": { copy: "assets/sh16-blur-land/40.png" }, // قلعة عجلون
    "21b.png": { flag: "jo" }, // الأردن
    "22a.png": { copy: "assets/sh16-zoom-land/35.png" }, // مدائن صالح / الحجر
    "22b.png": { flag: "sa" }, // السعودية
    "23a.png": { copy: "assets/sh16-blur-land/20.png" }, // ساجرادا فاميليا
    "23b.png": { flag: "es" }, // إسبانيا
    "24a.png": { copy: "assets/sh16-blur-land/30.png" }, // بوابة براندنبورغ
    "24b.png": { flag: "de" }, // ألمانيا
    "25a.png": { copy: "assets/sh16-blur-land/16.png" }, // جسر البوابة الذهبية
    "25b.png": { flag: "us" }, // الولايات المتحدة
    "26a.png": { copy: "assets/sh16-blur-land/28.png" }, // برج العرب
    "26b.png": { flag: "ae" }, // الإمارات
    "27a.png": { copy: "assets/sh16-blur-land/39.png" }, // مسجد الحسن الثاني
    "27b.png": { flag: "ma" }, // المغرب
    "28a.png": { copy: "assets/sh16-zoom-land/38.png" }, // جامع القيروان الكبير
    "28b.png": { flag: "tn" }, // تونس
    "29a.png": { copy: "assets/sh16-zoom-land/31.png" }, // بعلبك الأثرية
    "29b.png": { flag: "lb" }, // لبنان
    "30a.png": { copy: "assets/sh16-blur-land/34.png" }, // أنغكور وات
    "30b.png": { flag: "kh" }, // كمبوديا
    "31a.png": { copy: "assets/sh16-blur-land/15.png" }, // جبل فوجي
    "31b.png": { flag: "jp" }, // اليابان
    "32a.png": { wiki: ["Moscow Kremlin"] }, // قصر الكرملين
    "32b.png": { flag: "ru" }, // روسيا
    "33a.png": { copy: "assets/sh16-blur-land/35.png" }, // ستونهنج
    "33b.png": { flag: "gb" }, // بريطانيا
    "34a.png": { copy: "assets/sh16-blur-land/22.png" }, // برجا بتروناس
    "34b.png": { flag: "my" }, // ماليزيا
    "35a.png": { copy: "assets/sh16-blur-land/37.png" }, // تمثال المواي
    "35b.png": { flag: "cl" }, // تشيلي
    "36a.png": { copy: "assets/sh16-zoom-land/49.png" }, // كنائس لاليبيلا الصخرية
    "36b.png": { flag: "et" }, // إثيوبيا
    "37a.png": { wiki: ["Tikal"] }, // أطلال تيكال
    "37b.png": { flag: "gt" }, // غواتيمالا
    "38a.png": { wiki: ["Registan"] }, // ساحة ريجستان
    "38b.png": { flag: "uz" }, // أوزبكستان
    "39a.png": { copy: "assets/sh16-blur-land/36.png" }, // قلعة نويشفانشتاين
    "39b.png": { flag: "de" }, // ألمانيا
    "40a.png": { wiki: ["Charles Bridge"] }, // جسر تشارلز التاريخي
    "40b.png": { flag: "cz" }, // التشيك
    "41a.png": { wiki: ["Bagan"] }, // معبد باغان
    "41b.png": { flag: "mm" }, // ميانمار
    "42a.png": { wiki: ["Borobudur"] }, // معبد بوروبودور
    "42b.png": { flag: "id" }, // إندونيسيا
    "43a.png": { wiki: ["Alamut Castle"] }, // قلعة ألاموت
    "43b.png": { flag: "ir" }, // إيران
    "44a.png": { wiki: ["Timgad"] }, // مدينة تيمقاد الأثرية
    "44b.png": { flag: "dz" }, // الجزائر
    "45a.png": { wiki: ["Leptis Magna"] }, // مدينة لبدة الكبرى
    "45b.png": { flag: "ly" }, // ليبيا
    "46a.png": { wiki: ["Meroë", "Nubian pyramids"] }, // أهرامات مروي
    "46b.png": { flag: "sd" }, // السودان
    "47a.png": { wiki: ["Bahla Fort"] }, // قلعة بهلاء
    "47b.png": { flag: "om" }, // سلطنة عمان
    "48a.png": { wiki: ["Guggenheim Museum Bilbao"] }, // متحف غوغنهايم بلباو
    "48b.png": { flag: "es" }, // إسبانيا
    "49a.png": { wiki: ["Bosphorus Bridge"] }, // جسر البوسفور
    "49b.png": { flag: "tr" }, // تركيا
    "50a.png": { wiki: ["Paro Taktsang"] }, // دير تاكتسانغ / عش النمر
    "50b.png": { flag: "bt" } // بوتان
  },

  // =========================================================================
  // 2) sh16-link-inv (50 questions × 2 = 100 images)
  // =========================================================================
  "sh16-link-inv": {
    "01a.png": { wiki: ["Alexander Graham Bell"], crop: "top" },
    "01b.png": { wiki: ["Telephone", "Rotary dial"] },
    "02a.png": { wiki: ["Thomas Edison"], crop: "top" },
    "02b.png": { copy: "assets/sh16-zoom-obj/11.png" }, // المصباح الكهربائي
    "03a.png": { wiki: ["Wright brothers"], crop: "attention" },
    "03b.png": { wiki: ["Wright Flyer"] },
    "04a.png": { wiki: ["Johannes Gutenberg"], crop: "top" },
    "04b.png": { wiki: ["Printing press"] },
    "05a.png": { wiki: ["Alexander Fleming"], crop: "top" },
    "05b.png": { wiki: ["Penicillin", "Penicillium"] },
    "06a.png": { wiki: ["Tim Berners-Lee"], crop: "top" },
    "06b.png": { wiki: ["NeXT Computer", "World Wide Web", "CERN"] },
    "07a.png": { wiki: ["Nikola Tesla"], crop: "top" },
    "07b.png": { wiki: ["Tesla coil", "Alternating current"] },
    "08a.png": { wiki: ["Carl Benz"], crop: "top" },
    "08b.png": { wiki: ["Benz Patent-Motorwagen"] },
    "09a.png": { wiki: ["Alfred Nobel"], crop: "top" },
    "09b.png": { wiki: ["Dynamite"] },
    "10a.png": { wiki: ["Louis Pasteur"], crop: "top" },
    "10b.png": { wiki: ["Pasteurization", "Milk"] },
    "11a.png": { wiki: ["Guglielmo Marconi"], crop: "top" },
    "11b.png": { wiki: ["Radio receiver", "Antique radio", "Radio"] },
    "12a.png": { wiki: ["James Watt"], crop: "top" },
    "12b.png": { wiki: ["Watt steam engine", "Steam engine"] },
    "13a.png": { wiki: ["Louis Braille"], crop: "top" },
    "13b.png": { wiki: ["Braille"] },
    "14a.png": { wiki: ["Ibn al-Haytham"], crop: "top" },
    "14b.png": { wiki: ["Camera obscura", "Book of Optics"] },
    "15a.png": { wiki: ["Steve Jobs"], crop: "top" },
    "15b.png": { wiki: ["IPhone (1st generation)", "IPhone"] },
    "16a.png": { wiki: ["Wilhelm Röntgen"], crop: "top" },
    "16b.png": { wiki: ["X-ray", "Radiography"] },
    "17a.png": { wiki: ["Nicéphore Niépce"], crop: "top" },
    "17b.png": { wiki: ["View from the Window at Le Gras"] },
    "18a.png": { wiki: ["Ismail al-Jazari"], crop: "top" },
    "18b.png": { wiki: ["Elephant clock"] },
    "19a.png": { wiki: ["Marie Curie"], crop: "top" },
    "19b.png": { wiki: ["Radium", "Uraninite"] },
    "20a.png": { wiki: ["Alessandro Volta"], crop: "top" },
    "20b.png": { wiki: ["Voltaic pile"] },
    "21a.png": { wiki: ["Samuel Morse"], crop: "top" },
    "21b.png": { wiki: ["Electrical telegraph", "Telegraph key"] },
    "22a.png": { wiki: ["John Logie Baird"], crop: "top" },
    "22b.png": { wiki: ["Mechanical television", "Television set"] },
    "23a.png": { wiki: ["László Bíró"], crop: "top" },
    "23b.png": { copy: "assets/sh16-zoom-obj/14.png" }, // قلم الحبر الجاف
    "24a.png": { wiki: ["Willis Carrier"], crop: "top" },
    "24b.png": { wiki: ["Air conditioning"] },
    "25a.png": { wiki: ["Percy Spencer"], crop: "top" },
    "25b.png": { wiki: ["Microwave oven"] },
    "26a.png": { wiki: ["Charles Babbage"], crop: "top" },
    "26b.png": { wiki: ["Analytical engine", "Difference engine"] },
    "27a.png": { wiki: ["Edward Jenner"], crop: "top" },
    "27b.png": { wiki: ["Smallpox vaccine", "Vaccine"] },
    "28a.png": { wiki: ["Rudolf Diesel"], crop: "top" },
    "28b.png": { wiki: ["Diesel engine"] },
    "29a.png": { wiki: ["Galileo Galilei"], crop: "top" },
    "29b.png": { wiki: ["Refracting telescope", "Telescope"] },
    "30a.png": { wiki: ["Elisha Otis"], crop: "top" },
    "30b.png": { wiki: ["Elevator"] },
    "31a.png": { wiki: ["Auguste and Louis Lumière"], crop: "attention" },
    "31b.png": { wiki: ["Cinematograph"] },
    "32a.png": { wiki: ["Martin Cooper (inventor)"], crop: "top" },
    "32b.png": { wiki: ["Motorola DynaTAC"] },
    "33a.png": { wiki: ["Frederick Banting"], crop: "top" },
    "33b.png": { wiki: ["Insulin (medication)", "Insulin"] },
    "34a.png": { wiki: ["George de Mestral"], crop: "top" },
    "34b.png": { copy: "assets/sh16-zoom-obj/21.png" }, // شريط الفيلكرو
    "35a.png": { wiki: ["Hedy Lamarr"], crop: "top" },
    "35b.png": { wiki: ["Wireless router", "Wi-Fi", "Radio wave"] },
    "36a.png": { wiki: ["Nils Bohlin"], crop: "top" },
    "36b.png": { wiki: ["Seat belt"] },
    "37a.png": { wiki: ["Douglas Engelbart"], crop: "top" },
    "37b.png": { copy: "assets/sh16-zoom-obj/13.png" }, // فأرة الحاسوب
    "38a.png": { wiki: ["Ernő Rubik"], crop: "top" },
    "38b.png": { wiki: ["Rubik's Cube"] },
    "39a.png": { wiki: ["Cai Lun"], crop: "top" },
    "39b.png": { wiki: ["Papermaking", "Paper"] },
    "40a.png": { wiki: ["Christiaan Huygens"], crop: "top" },
    "40b.png": { wiki: ["Pendulum clock", "Longcase clock", "Mantel clock"] },
    "41a.png": { wiki: ["René Laennec"], crop: "top" },
    "41b.png": { copy: "assets/sh16-zoom-obj/32.png" }, // السماعة الطبية
    "42a.png": { wiki: ["Philo Farnsworth"], crop: "top" },
    "42b.png": { wiki: ["Television set", "Cathode-ray tube"] },
    "43a.png": { wiki: ["Stephanie Kwolek"], crop: "top" },
    "43b.png": { wiki: ["Kevlar", "Bulletproof vest"] },
    "44a.png": { wiki: ["George Eastman"], crop: "top" },
    "44b.png": { wiki: ["Roll film", "Photographic film"] },
    "45a.png": { wiki: ["Robert Watson-Watt"], crop: "top" },
    "45b.png": { wiki: ["Radar"] },
    "46a.png": { wiki: ["Jack Kilby", "Robert Noyce"], crop: "top" },
    "46b.png": { wiki: ["Integrated circuit"] },
    "47a.png": { wiki: ["Shuji Nakamura"], crop: "top" },
    "47b.png": { wiki: ["Light-emitting diode"] },
    "48a.png": { wiki: ["Mary Anderson (inventor)"], crop: "top" },
    "48b.png": { wiki: ["Windscreen wiper"] },
    "49a.png": { wiki: ["Elias Howe", "Isaac Singer"], crop: "top" },
    "49b.png": { wiki: ["Sewing machine"] },
    "50a.png": { wiki: ["Alan Turing"], crop: "top" },
    "50b.png": { wiki: ["Enigma machine"] }
  },

  // =========================================================================
  // 3) sh16-link-word (50 questions × 2 = 100 images)
  // =========================================================================
  "sh16-link-word": {
    "01a.png": { wiki: ["Ball", "Beach ball"] }, // كرة
    "01b.png": { wiki: ["Foot", "Human foot"] }, // قدم
    "02a.png": { wiki: ["Alarm clock", "Clock"] }, // ساعة
    "02b.png": { wiki: ["Sand"] }, // رمل
    "03a.png": { wiki: ["Horse"] }, // فرس
    "03b.png": { wiki: ["River"] }, // نهر
    "04a.png": { wiki: ["Star"] }, // نجم
    "04b.png": { wiki: ["Sea", "Ocean"] }, // بحر
    "05a.png": { wiki: ["Ball", "Beach ball"] }, // كرة
    "05b.png": { wiki: ["Basket"] }, // سلة
    "06a.png": { wiki: ["Bamboo", "Reed (plant)"] }, // قصب
    "06b.png": { wiki: ["Sugar cube", "Sugar"] }, // مكعبات سكر
    "07a.png": { wiki: ["Walnut"] }, // جوز
    "07b.png": { flag: "in" }, // علم الهند
    "08a.png": { wiki: ["Leaf"] }, // ورقة
    "08b.png": { copy: "assets/sh16-zoom-food/16.png" }, // عنب
    "09a.png": { wiki: ["Man"], crop: "top" }, // رجل
    "09b.png": { wiki: ["Snow"] }, // ثلج
    "10a.png": { copy: "assets/sh16-zoom-obj/17.png" }, // نظارة
    "10b.png": { wiki: ["Sun"] }, // شمس
    "11a.png": { wiki: ["Paintbrush", "Brush"] }, // فرشاة
    "11b.png": { wiki: ["Human tooth", "Tooth"] }, // أسنان
    "12a.png": { wiki: ["Airplane"] }, // طائرة
    "12b.png": { wiki: ["Paper"] }, // ورق
    "13a.png": { wiki: ["Easel", "Canvas"] }, // لوحة رسم
    "13b.png": { copy: "assets/sh16-zoom-obj/05.png" }, // مفاتيح
    "14a.png": { wiki: ["House"] }, // بيت
    "14b.png": { wiki: ["Spider"] }, // عنكبوت
    "15a.png": { wiki: ["Drop (liquid)", "Water"] }, // قطرة ماء
    "15b.png": { wiki: ["Rose"] }, // وردة
    "16a.png": { wiki: ["Horse"] }, // حصان
    "16b.png": { wiki: ["Sea", "Ocean"] }, // بحر
    "17a.png": { copy: "assets/sh16-zoom-obj/11.png" }, // مصباح
    "17b.png": { wiki: ["Road", "Street"] }, // شارع/طريق
    "18a.png": { wiki: ["Human eye", "Eye"] }, // عين
    "18b.png": { copy: "assets/sh16-zoom-ani/24.png" }, // جمل
    "19a.png": { wiki: ["Tongue"] }, // لسان
    "19b.png": { wiki: ["House sparrow", "European robin"] }, // عصفور
    "20a.png": { wiki: ["Human head", "Bust (sculpture)"], crop: "top" }, // رأس
    "20b.png": { wiki: ["Banknote", "Money"] }, // نقود ومال
    "21a.png": { wiki: ["Tears", "Crying"], crop: "attention" }, // دموع
    "21b.png": { copy: "assets/sh16-zoom-ani/10.png" }, // تمساح
    "22a.png": { wiki: ["Lantern", "Oil lamp"] }, // قنديل إضاءة
    "22b.png": { wiki: ["Sea", "Ocean"] }, // بحر
    "23a.png": { wiki: ["Boxing glove", "Boxing"] }, // قفاز ملاكمة يضرب
    "23b.png": { wiki: ["Sun"] }, // شمس
    "24a.png": { wiki: ["Roundabout"] }, // دوار مروري
    "24b.png": { wiki: ["Sun"] }, // شمس
    "25a.png": { wiki: ["Highway", "Road"] }, // طريق/سكة
    "25b.png": { wiki: ["Iron"] }, // معدن الحديد
    "26a.png": { wiki: ["Tail", "Horsehair"] }, // ذيل
    "26b.png": { wiki: ["Horse"] }, // حصان
    "27a.png": { wiki: ["Washing machine"] }, // غسالة
    "27b.png": { wiki: ["Plate (dishware)", "Tableware"] }, // صحون وأطباق
    "28a.png": { wiki: ["Persian carpet", "Carpet"] }, // سجادة
    "28b.png": { svg: { type: "colorSwatch", color: "#DC2626", border: "#FCA5A5" } }, // لون أحمر
    "29a.png": { copy: "assets/sh16-zoom-obj/46.png" }, // قلم
    "29b.png": { wiki: ["Lead"] }, // معدن الرصاص
    "30a.png": { wiki: ["Cardboard box", "Wooden box", "Box"] }, // صندوق
    "30b.png": { wiki: ["Envelope"] }, // رسالة/ظرف بريد
    "31a.png": { wiki: ["Table (furniture)"] }, // طاولة
    "31b.png": { wiki: ["Racket (sports equipment)", "Tennis"] }, // مضرب تنس
    "32a.png": { wiki: ["Rice"] }, // أرز
    "32b.png": { wiki: ["Milk"] }, // كوب حليب
    "33a.png": { copy: "assets/sh16-zoom-ani/30.png" }, // سمكة قرش
    "33b.png": { wiki: ["Claw hammer", "Hammer"] }, // مطرقة
    "34a.png": { wiki: ["Rock (geology)", "Boulder"] }, // حجر
    "34b.png": { svg: { type: "rightAngle" } }, // زاوية هندسية
    "35a.png": { wiki: ["Mother"], crop: "top" }, // أم
    "35b.png": { svg: { type: "badge", text: "44", bg: "#1E293B", fg: "#F8FAFC", accent: "#38BDF8" } }, // الرقم 44
    "36a.png": { wiki: ["Neck"], crop: "attention" }, // رقبة/عنق
    "36b.png": { wiki: ["Glass bottle", "Bottle"] }, // زجاجة
    "37a.png": { wiki: ["Straw"] }, // قشّة
    "37b.png": { copy: "assets/sh16-zoom-ani/24.png" }, // جمل/بعير
    "38a.png": { wiki: ["Heel"] }, // كعب قدم
    "38b.png": { wiki: ["Hoplite", "Achilles"], crop: "top" }, // محارب إغريقي
    "39a.png": { wiki: ["House sparrow", "European robin"] }, // عصفور
    "39b.png": { wiki: ["Botanical garden", "Garden"] }, // بستان/جنة
    "40a.png": { wiki: ["Trojan Horse"] }, // حصان خشبي
    "40b.png": { svg: { type: "cyberVirus" } }, // فيروس حاسوب
    "41a.png": { wiki: ["Matterhorn", "Mountain"] }, // جبل
    "41b.png": { wiki: ["Ice cube"] }, // مكعب جليد
    "42a.png": { wiki: ["Sword"] }, // سيف
    "42b.png": { svg: { type: "twoWayArrows" } }, // سهمين باتجاهين متعاكسين
    "43a.png": { svg: { type: "fingerprint" } }, // بصمة إصبع
    "43b.png": { svg: { type: "elementTile", number: "6", symbol: "C" } }, // رمز الكربون C
    "44a.png": { wiki: ["Sinkhole", "Pit"] }, // ثقب/حفرة
    "44b.png": { svg: { type: "colorSwatch", color: "#05070B", border: "#475569" } }, // لون أسود
    "45a.png": { wiki: ["Prison cell", "Prison"] }, // قضبان سجن
    "45b.png": { copy: "assets/sh16-zoom-obj/22.png" }, // ميزان حرارة مرتفع
    "46a.png": { wiki: ["Alarm clock", "Clock"] }, // ساعة
    "46b.png": { svg: { type: "atomModel" } }, // ذرة كيميائية
    "47a.png": { wiki: ["Combat helmet", "M1 helmet"] }, // خوذة حرب
    "47b.png": { wiki: ["Snowflake"] }, // رقاقة ثلج باردة
    "48a.png": { wiki: ["Highway", "Road"] }, // طريق طويل
    "48b.png": { wiki: ["Silk"] }, // قماش حرير
    "49a.png": { wiki: ["Walking stick", "Twig"] }, // عصا
    "49b.png": { svg: { type: "wizardHat" } }, // قبعة ساحر ونجوم
    "50a.png": { wiki: ["Sea", "Ocean"] }, // بحر
    "50b.png": { copy: "assets/sh16-signs/01.png" } // علامة توقف
  },

  // =========================================================================
  // 4) sh16-link-3pic (50 questions × 3 = 150 images)
  // =========================================================================
  "sh16-link-3pic": {
    "01a.png": { copy: "assets/sh16-blur-land/01.png" }, // برج إيفل
    "01b.png": { copy: "assets/sh16-zoom-food/24.png" }, // كرواسون
    "01c.png": { copy: "assets/sh16-mem-scene/51.png" }, // لوحة الموناليزا
    "02a.png": { copy: "assets/sh16-blur-land/03.png" }, // البتراء
    "02b.png": { copy: "assets/sh16-zoom-food/10.png" }, // المنسف
    "02c.png": { wiki: ["Dead Sea"] }, // البحر الميت
    "03a.png": { copy: "assets/sh16-blur-land/02.png" }, // أهرامات الجيزة
    "03b.png": { wiki: ["Nile"] }, // نهر النيل
    "03c.png": { wiki: ["Koshary"] }, // الكشري
    "04a.png": { copy: "assets/sh16-zoom-food/08.png" }, // البيتزا
    "04b.png": { copy: "assets/sh16-blur-land/08.png" }, // الكولوسيوم
    "04c.png": { wiki: ["Ferrari 488", "Ferrari F8", "Ferrari"] }, // سيارة فيراري
    "05a.png": { copy: "assets/sh16-zoom-food/22.png" }, // السوشي
    "05b.png": { copy: "assets/sh16-blur-land/15.png" }, // جبل فوجي
    "05c.png": { missing: "شخصية بيكاتشو (محمية بحقوق النشر لشركة نينتندو/بوكيمون)" },
    "06a.png": { icon: "apple" }, // تفاحة مقضومة
    "06b.png": { wiki: ["IPhone (1st generation)", "IPhone"] }, // هاتف آيفون
    "06c.png": { wiki: ["Steve Jobs"], crop: "top" }, // ستيف جوبز
    "07a.png": { wiki: ["Ball (association football)"] }, // كرة قدم
    "07b.png": { wiki: ["Football boot"] }, // حذاء رياضي
    "07c.png": { svg: { type: "redCard" } }, // بطاقة حمراء
    "08a.png": { wiki: ["Lunar phase", "Moon"] }, // هلال
    "08b.png": { wiki: ["Fanous", "Lantern"] }, // فانوس
    "08c.png": { copy: "assets/sh16-zoom-food/41.png" }, // تمر
    "09a.png": { copy: "assets/sh16-zoom-ani/25.png" }, // الكنغر
    "09b.png": { copy: "assets/sh16-zoom-ani/18.png" }, // الكوالا
    "09c.png": { copy: "assets/sh16-blur-land/11.png" }, // دار أوبرا سيدني
    "10a.png": { wiki: ["Scarlet macaw", "Parrot"] }, // ببغاء
    "10b.png": { wiki: ["Eyepatch"], crop: "top" }, // رقعة عين سوداء
    "10c.png": { wiki: ["Chest (furniture)", "Treasure"] }, // صندوق كنز
    "11a.png": { wiki: ["Gavel"] }, // مطرقة خشبية
    "11b.png": { wiki: ["Weighing scale", "Lady Justice"] }, // ميزان ذو كفتين
    "11c.png": { wiki: ["Court dress", "Academic dress"], crop: "top" }, // رداء أسود
    "12a.png": { copy: "assets/sh16-zoom-obj/32.png" }, // سماعة طبية
    "12b.png": { wiki: ["White coat"], crop: "top" }, // معطف أبيض
    "12c.png": { wiki: ["Syringe"] }, // حقنة
    "13a.png": { wiki: ["Sand dune", "Sahara"] }, // رمل
    "13b.png": { copy: "assets/sh16-zoom-ani/24.png" }, // جمل
    "13c.png": { wiki: ["Oasis"] }, // نخلة وواحة
    "14a.png": { copy: "assets/sh16-blur-land/05.png" }, // تاج محل
    "14b.png": { wiki: ["Bollywood", "Film City, Mumbai", "Raj Mandir Cinema"] }, // أفلام بوليوود
    "14c.png": { wiki: ["Curry powder", "Spice"] }, // بهارات الكاري
    "15a.png": { wiki: ["Saturn"] }, // كوكب زحل
    "15b.png": { wiki: ["Buzz Aldrin", "Astronaut"], crop: "top" }, // رائد فضاء
    "15c.png": { wiki: ["Saturn V", "Rocket"] }, // صاروخ إطلاق
    "16a.png": { wiki: ["World map", "Atlas"], allowMap: true }, // خريطة
    "16b.png": { copy: "assets/sh16-zoom-obj/23.png" }, // بوصلة
    "16c.png": { wiki: ["Suitcase", "Passport"] }, // حقيبة سفر وجواز
    "17a.png": { wiki: ["Popcorn"] }, // فشار
    "17b.png": { wiki: ["Anaglyph 3D", "3D film"] }, // نظارة ثلاثية الأبعاد
    "17c.png": { wiki: ["Movie projector", "Movie camera"] }, // كاميرا عرض فيلم
    "18a.png": { wiki: ["Apple"] }, // تفاحة
    "18b.png": { wiki: ["Dispersive prism", "Prism"] }, // منشور زجاجي يفرق الضوء
    "18c.png": { svg: { type: "formula", text: "F = m·a" } }, // قانون F=ma
    "19a.png": { wiki: ["Bosphorus Bridge"] }, // جسر البوسفور
    "19b.png": { copy: "assets/sh16-blur-land/17.png" }, // آيا صوفيا
    "19c.png": { copy: "assets/sh16-zoom-food/14.png" }, // البقلاوة التركية
    "20a.png": { wiki: ["Basmati", "Rice"] }, // أرز بسمتي
    "20b.png": { wiki: ["Samosa"] }, // سمبوسة
    "20c.png": { wiki: ["Arabic coffee", "Dallah"] }, // حبة هيل وقهوة عربية
    "21a.png": { wiki: ["Seismometer"] }, // جهاز قياس الزلازل
    "21b.png": { wiki: ["Volcano", "Mount Etna"] }, // جبل بركاني
    "21c.png": { wiki: ["Plate tectonics"], allowMap: true }, // صفائح الأرض المتصادمة
    "22a.png": { wiki: ["Olive"] }, // شجرة زيتون
    "22b.png": { wiki: ["Domestic pigeon", "Columbidae"] }, // حمامة بيضاء
    "22c.png": { wiki: ["Nobel Peace Prize"] }, // جائزة نوبل
    "23a.png": { svg: { type: "olympicRings" } }, // حلقات خمس متشابكة
    "23b.png": { wiki: ["Olympic flame"] }, // شعلة نارية
    "23c.png": { wiki: ["Olympic medal", "Gold medal"] }, // ميدالية ذهبية
    "24a.png": { wiki: ["Chessboard"] }, // لوحة شطرنج
    "24b.png": { wiki: ["Chess clock"] }, // ساعة توقيت مزدوجة
    "24c.png": { wiki: ["Chess piece", "Knight (chess)"] }, // قطعة الحصان والملك
    "25a.png": { wiki: ["Theobroma cacao", "Cocoa bean"] }, // نبات الكاكاو
    "25b.png": { copy: "assets/sh16-zoom-obj/02.png" }, // ساعة يد فاخرة
    "25c.png": { wiki: ["Swiss Alps", "Matterhorn"] }, // جبال الألب الثلجية
    "26a.png": { copy: "assets/sh16-zoom-ani/05.png" }, // دب الباندا
    "26b.png": { copy: "assets/sh16-blur-land/07.png" }, // سور حجري طويل
    "26c.png": { wiki: ["Chinese dragon", "Paper lantern"] }, // فانوس أحمر وتنين
    "27a.png": { wiki: ["Bat", "Megabat"] }, // خفاش
    "27b.png": { wiki: ["Batmobile"] }, // سيارة سوداء مدرعة
    "27c.png": { missing: "مدينة غوثام المظلمة (موقع خيالي محمي بحقوق النشر لـ DC Comics)" },
    "28a.png": { wiki: ["Lightning"] }, // برق
    "28b.png": { missing: "شخصية هاري بوتر بنظارة دائرية (محمية بحقوق النشر)" },
    "28c.png": { wiki: ["Snowy owl"] }, // بومة بيضاء
    "29a.png": { wiki: ["Spanish Fighting Bull", "Bullfighting"] }, // ثور
    "29b.png": { flag: "es" }, // علم إسبانيا
    "29c.png": { wiki: ["Santiago Bernabéu Stadium"] }, // ملعب سانتياغو برنابيو
    "30a.png": { wiki: ["Coffee bean"] }, // بن القهوة
    "30b.png": { wiki: ["Amazon River"] }, // نهر الأمازون
    "30c.png": { svg: { type: "brazil10Jersey" } }, // قميص أصفر رقم 10
    "31a.png": { wiki: ["Maple leaf", "Acer rubrum"] }, // ورقة قيقب حمراء
    "31b.png": { copy: "assets/sh16-blur-land/33.png" }, // شلالات نياغارا
    "31c.png": { wiki: ["Ice hockey"] }, // لعبة هوكي الجليد
    "32a.png": { wiki: ["Black Stone"] }, // حجر أسود
    "32b.png": { wiki: ["Maqam Ibrahim"] }, // مقام إبراهيم
    "32c.png": { wiki: ["Zamzam Well"] }, // بئر زمزم
    "33a.png": { wiki: ["Spider web"] }, // شبكة عنكبوت
    "33b.png": { wiki: ["Single-lens reflex camera", "Camera"] }, // كاميرا تصوير صحفي
    "33c.png": { wiki: ["Empire State Building", "Midtown Manhattan"] }, // ناطحة سحاب في نيويورك
    "34a.png": { icon: "x" }, // حرف X
    "34b.png": { svg: { type: "badge", text: "#", bg: "#0F172A", fg: "#38BDF8", accent: "#38BDF8" } }, // رمز الهاشتاغ #
    "34c.png": { copy: "assets/sh16-blur-celeb/26.png" }, // إيلون ماسك
    "35a.png": { wiki: ["Self-Portrait with Bandaged Ear"], crop: "contain" }, // أذن مقطوعة (فان غوخ)
    "35b.png": { wiki: ["Sunflowers (Van Gogh series)"], crop: "contain" }, // زهرة دوار الشمس
    "35c.png": { copy: "assets/sh16-mem-scene/30.png" }, // سماء ليلية دوارة بالنجوم
    "36a.png": { copy: "assets/sh16-mem-scene/51.png" }, // الموناليزا
    "36b.png": { wiki: ["Leonardo's aerial screw"], crop: "contain" }, // مخطوطة مروحية طائرة
    "36c.png": { wiki: ["Vitruvian Man"], crop: "contain" }, // رسم الرجل الفيتروفي
    "37a.png": { wiki: ["Titanic"] }, // سفينة ضخمة
    "37b.png": { wiki: ["Iceberg"] }, // جبل جليدي
    "37c.png": { svg: { type: "badge", text: "1912", bg: "#0F172A", fg: "#F8FAFC", accent: "#F59E0B" } }, // عام 1912
    "38a.png": { wiki: ["Trojan Horse"] }, // حصان خشبي عملاق
    "38b.png": { wiki: ["Heel"] }, // كعب قدم
    "38c.png": { wiki: ["Homer"], crop: "top" }, // الشاعر الأعمى هوميروس
    "39a.png": { wiki: ["Periodic table"], allowMap: true, crop: "contain" }, // جدول مربعات ملونة
    "39b.png": { svg: { type: "elementTile", number: "101", symbol: "?" } }, // العنصر الذري رقم 101
    "39c.png": { wiki: ["Dmitri Mendeleev"], crop: "top" }, // عالم روسي ذو لحية بيضاء
    "40a.png": { missing: "ساعة تنحني (لوحة سلفادور دالي محمية بحقوق النشر)" },
    "40b.png": { missing: "صورة أينشتاين وهو يمد لسانه 1951 (محمية بحقوق النشر)" },
    "40c.png": { svg: { type: "formula", text: "E = mc²" } }, // معادلة E=mc²
    "41a.png": { wiki: ["Galápagos Islands"] }, // جزيرة غالاباغوس
    "41b.png": { wiki: ["Darwin's finches"] }, // عصافير بمناقير مختلفة
    "41c.png": { wiki: ["HMS Beagle"] }, // سفينة بيغل
    "42a.png": { wiki: ["Domestic canary", "Atlantic canary"] }, // عصفور أصفر
    "42b.png": { wiki: ["Coal mining", "Underground mining (soft rock)"] }, // منجم فحم مظلم
    "42c.png": { svg: { type: "toxicGas" } }, // غاز سام غير مرئي
    "43a.png": { svg: { type: "trafficColors" } }, // ثلاثة ألوان: أحمر وأصفر وأخضر
    "43b.png": { wiki: ["Street light", "Utility pole"] }, // عمود معدني
    "43c.png": { wiki: ["Intersection (road)"] }, // تقاطع طرق
    "44a.png": { wiki: ["One Ring", "Ring (jewellery)"] }, // خاتم ذهبي
    "44b.png": { wiki: ["Mount Ngauruhoe", "Volcano"] }, // بركان ثائر
    "44c.png": { missing: "شخصية الهوبيت بقدمين مشعرتين (محمية بحقوق النشر)" },
    "45a.png": { wiki: ["Tigris", "Euphrates"] }, // نهر دجلة والفرات
    "45b.png": { wiki: ["Cuneiform"] }, // لوح طيني بالخط المسماري
    "45c.png": { wiki: ["Code of Hammurabi"] }, // مسلة حجرية سوداء
    "46a.png": { wiki: ["Oil lamp"] }, // مصباح زيتي قديم
    "46b.png": { wiki: ["Persian carpet"] }, // بساط طائر
    "46c.png": { missing: "شخصية الجني الأزرق (محمية بحقوق النشر)" },
    "47a.png": { wiki: ["Papyrus"] }, // أوراق بردي
    "47b.png": { wiki: ["Rosetta Stone"] }, // حجر أسود مكتوب بثلاث لغات
    "47c.png": { wiki: ["Jean-François Champollion"], crop: "top" }, // عالم فرنسي شاب
    "48a.png": { wiki: ["Snow globe"] }, // كرة زجاجية بثلج
    "48b.png": { wiki: ["Chimney"] }, // مدخنة منزل
    "48c.png": { wiki: ["Reindeer"] }, // غزلان الرنة
    "49a.png": { wiki: ["Coffea arabica", "Coffee bean"] }, // حبة بن خضراء
    "49b.png": { wiki: ["Goat"] }, // ماعز
    "49c.png": { wiki: ["Ethiopian Highlands", "Simien Mountains"] }, // مرتفعات إثيوبيا
    "50a.png": { icon: "audi" }, // أربع حلقات متداخلة
    "50b.png": { svg: { type: "badge", text: "quattro", bg: "#0F172A", fg: "#F8FAFC", accent: "#EF4444" } }, // كلمة كواترو
    "50c.png": { wiki: ["Ingolstadt"] } // مدينة إنغولشتات الألمانية
  }
};
