/**
 * scripts/batch6/batch6Data.mjs
 *
 * Curated 1-to-1 specifications for Batch 6 (Final 3 visual categories = 150 questions = 200 image slots):
 *   1. sh16-blur-club (50 football club badges via TheSportsDB API)
 *   2. sh16-blur-cart (50 cartoon/anime characters via Jikan MyAnimeList API + TMDB API)
 *   3. sh16-link-cart (50 multi-image cartoon character + series pairs via Jikan + TMDB + reuse from sh16-blur-cart)
 */

// ---------------------------------------------------------------------------
// 1) sh16-blur-club (50 clubs: 01.png .. 50.png)
// ---------------------------------------------------------------------------
export const BLUR_CLUB_50 = {
  "01.png": { queries: ["Real Madrid"], match: /^Real Madrid$/i },
  "02.png": { queries: ["Barcelona"], match: /^(FC )?Barcelona$/i },
  "03.png": { queries: ["Liverpool"], match: /^Liverpool( FC)?$/i },
  "04.png": { queries: ["Manchester United"], match: /^Manchester United$/i },
  "05.png": { queries: ["Manchester City"], match: /^Manchester City$/i },
  "06.png": { queries: ["Chelsea"], match: /^Chelsea( FC)?$/i },
  "07.png": { queries: ["Arsenal"], match: /^Arsenal( FC)?$/i },
  "08.png": { queries: ["Bayern Munich"], match: /^(FC )?Bayern Munich$/i },
  "09.png": { queries: ["AC Milan"], match: /^AC Milan$/i },
  "10.png": { queries: ["Juventus"], match: /^Juventus( FC)?$/i },
  "11.png": { queries: ["Paris Saint-Germain", "Paris SG"], match: /^Paris (SG|Saint-Germain)$/i, country: "France", wikiLogo: { lang: "en", title: "Paris Saint-Germain F.C." } },
  "12.png": { queries: ["Al Ahly", "Al-Ahly Cairo"], match: /^Al[- ]?Ahly( SC| Cairo)?$/i, country: "Egypt" },
  "13.png": { queries: ["Al-Hilal", "Al Hilal"], match: /^Al[- ]?Hilal/i, country: "Saudi Arabia", wikiLogo: { lang: "en", title: "Al Hilal SFC" } },
  "14.png": { queries: ["Al-Nassr", "Al Nassr"], match: /^Al[- ]?Nassr/i, country: "Saudi Arabia" },
  "15.png": { queries: ["Al-Faisaly Amman", "Al-Faisaly", "Al Faisaly"], match: /^Al[- ]?Faisaly/i, country: "Jordan", countryLookup: "Jordan" },
  "16.png": { queries: ["Al-Wehdat", "Al Wehdat"], match: /^Al[- ]?Wehdat/i },
  "17.png": { queries: ["Borussia Dortmund"], match: /^Borussia Dortmund$/i },
  "18.png": { queries: ["Inter", "Inter Milan"], match: /^(Inter|Inter Milan|Internazionale)$/i },
  "19.png": { queries: ["Atletico Madrid", "Atlético Madrid"], match: /^Atl[eé]tico Madrid$/i },
  "20.png": { queries: ["Tottenham", "Tottenham Hotspur"], match: /^Tottenham( Hotspur)?$/i },
  "21.png": { queries: ["Zamalek"], match: /^Zamalek/i },
  "22.png": { queries: ["Al-Ittihad", "Al Ittihad"], match: /^Al[- ]?Ittihad/i, country: "Saudi Arabia", wikiFile: { lang: "en", file: "File:Al-Ittihad Club (Jeddah) logo.svg" } },
  "23.png": { queries: ["Al-Ahli", "Al Ahli Jeddah", "Al-Ahli Saudi"], match: /^Al[- ]?Ahli/i, country: "Saudi Arabia" },
  "24.png": { queries: ["Roma", "AS Roma"], match: /^(AS )?Roma$/i },
  "25.png": { queries: ["Napoli"], match: /^(SSC )?Napoli$/i },
  "26.png": { queries: ["Ajax"], match: /^(AFC )?Ajax$/i },
  "27.png": { queries: ["Benfica"], match: /^(SL )?Benfica$/i },
  "28.png": { queries: ["FC Porto", "Porto"], match: /^(FC )?Porto$/i },
  "29.png": { queries: ["Esperance de Tunis", "Espérance de Tunis", "Esperance Tunis"], match: /^Esp[eé]rance/i },
  "30.png": { queries: ["Raja Casablanca", "Raja Club Athletic"], match: /^Raja/i },
  "31.png": { queries: ["Wydad Casablanca", "Wydad AC"], match: /^Wydad/i },
  "32.png": { queries: ["Al Ain", "Al-Ain"], match: /^Al[- ]?Ain/i },
  "33.png": { queries: ["Al Sadd", "Al-Sadd"], match: /^Al[- ]?Sadd/i },
  "34.png": { queries: ["Newcastle", "Newcastle United"], match: /^Newcastle( United)?$/i },
  "35.png": { queries: ["Valencia"], match: /^Valencia( CF)?$/i },
  "36.png": { queries: ["Sevilla"], match: /^Sevilla( FC)?$/i },
  "37.png": { queries: ["Bayer Leverkusen"], match: /^Bayer( 04)? Leverkusen$/i },
  "38.png": { queries: ["West Ham", "West Ham United"], match: /^West Ham( United)?$/i },
  "39.png": { queries: ["Leicester", "Leicester City"], match: /^Leicester( City)?$/i },
  "40.png": { queries: ["Everton"], match: /^Everton( FC)?$/i },
  "41.png": { queries: ["Celtic"], match: /^Celtic( FC)?$/i, country: "Scotland" },
  "42.png": { queries: ["Galatasaray"], match: /^Galatasaray/i },
  "43.png": { queries: ["Fenerbahce", "Fenerbahçe"], match: /^Fenerbah[cç]e/i },
  "44.png": { queries: ["Boca Juniors"], match: /^Boca Juniors$/i },
  "45.png": { queries: ["River Plate"], match: /^River Plate$/i, country: "Argentina" },
  "46.png": { queries: ["Flamengo"], match: /^(CR )?Flamengo$/i },
  "47.png": { queries: ["Inter Miami"], match: /^Inter Miami/i },
  "48.png": { queries: ["Atalanta"], match: /^Atalanta( BC)?$/i },
  "49.png": { queries: ["Marseille", "Olympique de Marseille"], match: /^(Olympique de )?Marseille$/i },
  "50.png": { queries: ["Al-Hussein", "Al Hussein Irbid", "Al-Hussein SC"], match: /^Al[- ]?Hussein/i }
};

// ---------------------------------------------------------------------------
// 2) sh16-blur-cart (50 cartoon/anime characters: 01.png .. 50.png)
// Source types:
//   - { jikanChar: "Character Name", match?: RegExp }
//   - { jikanAnime: "Anime Title", year?: number }
//   - { tmdb: { type: "tv"|"movie", query: "...", year?: number } }
//   - { copy: "assets/..." }
// ---------------------------------------------------------------------------
export const BLUR_CART_50 = {
  "01.png": { tmdb: { type: "tv", query: "Mickey Mouse", year: 2013 } }, // ميكي ماوس
  "02.png": { tmdb: { type: "tv", query: "SpongeBob SquarePants", year: 1999 } }, // سبونج بوب
  "03.png": { tmdb: { type: "movie", query: "Tom & Jerry", year: 2021 } }, // توم وجيري
  "04.png": { jikanChar: "Conan Edogawa", match: /Edogawa|Conan/i }, // المحقق كونان
  "05.png": { jikanChar: "Pikachu", match: /^Pikachu$/i }, // بيكاتشو
  "06.png": { tmdb: { type: "tv", query: "The Bugs Bunny Show", year: 1960 } }, // باغز باني
  "07.png": { jikanChar: "Son Goku", match: /Goku/i }, // غوكو
  "08.png": { tmdb: { type: "movie", query: "Winnie the Pooh", year: 2011 } }, // ويني الدبدوب
  "09.png": { jikanChar: "Doraemon", match: /^Doraemon$/i }, // دورايمون
  "10.png": { tmdb: { type: "movie", query: "Sonic the Hedgehog", year: 2020 } }, // سونيك
  "11.png": { copy: "assets/sh16-blur-movie/27.png" }, // شريك
  "12.png": { tmdb: { type: "movie", query: "Minions", year: 2015 } }, // المينيونز
  "13.png": { tmdb: { type: "tv", query: "Quack Pack", year: 1996 } }, // بطوط (Donald Duck)
  "14.png": { tmdb: { type: "movie", query: "The Garfield Movie", year: 2024 } }, // غارفيلد
  "15.png": { tmdb: { type: "movie", query: "Scoob!", year: 2020 } }, // سكوبي دو
  "16.png": { jikanChar: "Monkey D. Luffy", match: /Luffy/i }, // مونكي دي لوفي
  "17.png": { jikanChar: "Naruto Uzumaki", match: /Naruto/i }, // ناروتو
  "18.png": { jikanChar: "Tsubasa Oozora", match: /Tsubasa/i }, // الكابتن ماجد
  "19.png": { tmdb: { type: "tv", query: "Popeye the Sailor", year: 1960 } }, // باباي
  "20.png": { tmdb: { type: "tv", query: "The Smurfs", year: 1981 } }, // بابا سنفور / السنافر
  "21.png": { tmdb: { type: "tv", query: "The Amazing World of Gumball", year: 2011 } }, // غامبول
  "22.png": { tmdb: { type: "tv", query: "The Patrick Star Show", year: 2021 } }, // بسيط نجم
  "23.png": { tmdb: { type: "tv", query: "Ben 10", year: 2005 } }, // بن 10
  "24.png": { tmdb: { type: "tv", query: "The Snoopy Show", year: 2021 } }, // سنوبي
  "25.png": { tmdb: { type: "movie", query: "The Incredibles", year: 2004 } }, // السيد خارق
  "26.png": { tmdb: { type: "tv", query: "The Pink Panther Show", year: 1969 } }, // النمر الوردي
  "27.png": { tmdb: { type: "tv", query: "Teenage Mutant Ninja Turtles", year: 1987 } }, // ليوناردو / سلاحف النينجا
  "28.png": { tmdb: { type: "tv", query: "The Simpsons", year: 1989 } }, // هومر سيمبسون
  "29.png": { copy: "assets/sh16-blur-movie/09.png" }, // وودي (Toy Story)
  "30.png": { tmdb: { type: "movie", query: "Lightyear", year: 2022 } }, // باز يطير
  "31.png": { copy: "assets/sh16-blur-movie/03.png" }, // سيمبا (The Lion King)
  "32.png": { tmdb: { type: "tv", query: "Dora the Explorer", year: 2000 } }, // دورا
  "33.png": { tmdb: { type: "movie", query: "Daffy Duck's Quackbusters", year: 1988 } }, // دافي داك
  "34.png": { tmdb: { type: "movie", query: "Tweety's High-Flying Adventure", year: 2000 } }, // تويتي
  "35.png": { jikanAnime: "Mirai Shounen Conan", year: 1978, useLeadChar: true, charMatch: /^Conan$/i }, // عدنان (عدنان ولينا)
  "36.png": { jikanAnime: "UFO Robo Grendizer", year: 1975 }, // غريندايزر
  "37.png": { jikanChar: "Hanamichi Sakuragi", match: /Sakuragi/i }, // حسان (سلام دانك)
  "38.png": { jikanChar: "Gon Freecss", match: /Gon/i }, // غون فريكس
  "39.png": { jikanChar: "Killua Zoldyck", match: /Killua/i }, // كيلوا زولديك
  "40.png": { tmdb: { type: "tv", query: "Dexter's Laboratory", year: 1996 } }, // دكستر
  "41.png": { tmdb: { type: "tv", query: "Courage the Cowardly Dog", year: 1999 } }, // كوردج الكلب الجبان
  "42.png": { jikanChar: "Kaito Kuroba", match: /Kaito|Kuroba/i }, // كايتو كيد
  "43.png": { tmdb: { type: "tv", query: "The Powerpuff Girls", year: 1998 } }, // بلوسوم / فتيات القوة
  "44.png": { tmdb: { type: "tv", query: "Johnny Bravo", year: 1997 } }, // جوني برافو
  "45.png": { tmdb: { type: "tv", query: "Samurai Jack", year: 2001 } }, // ساموراي جاك
  "46.png": { jikanChar: "Levi", match: /^Levi$/i }, // ليفاي أكرمان
  "47.png": { tmdb: { type: "tv", query: "Baymax!", year: 2022 } }, // بيماكس
  "48.png": { tmdb: { type: "movie", query: "Shaun the Sheep Movie", year: 2015 } }, // شون ذا شيب
  "49.png": { tmdb: { type: "tv", query: "Masha and the Bear", year: 2009 } }, // ماشا
  "50.png": { tmdb: { type: "tv", query: "The Flintstones", year: 1960 } } // فريد فلينستون
};

// ---------------------------------------------------------------------------
// 3) sh16-link-cart (50 multi-image pairs = 100 images: Character + Series)
// ---------------------------------------------------------------------------
export const LINK_CART_50 = {
  // 01: كابتن ماجد + كابتن ماجد
  "01a.png": { copy: "assets/sh16-blur-cart/18.png" },
  "01b.png": { jikanAnime: "Captain Tsubasa", year: 1983 },

  // 02: سينشي كودو / كونان + المحقق كونان
  "02a.png": { copy: "assets/sh16-blur-cart/04.png" },
  "02b.png": { jikanAnime: "Meitantei Conan", year: 1996 },

  // 03: توم وجيري + توم وجيري
  "03a.png": { copy: "assets/sh16-blur-cart/03.png" },
  "03b.png": { tmdb: { type: "tv", query: "Tom and Jerry", year: 1940 } },

  // 04: سبونج بوب + سبونج بوب سكوير بانتس
  "04a.png": { copy: "assets/sh16-blur-cart/02.png" },
  "04b.png": { tmdb: { type: "movie", query: "The SpongeBob SquarePants Movie", year: 2004 } },

  // 05: عدنان ولينا + عدنان ولينا
  "05a.png": { copy: "assets/sh16-blur-cart/35.png" },
  "05b.png": { jikanAnime: "Mirai Shounen Conan", year: 1978 },

  // 06: غوكو + دراغون بول
  "06a.png": { copy: "assets/sh16-blur-cart/07.png" },
  "06b.png": { jikanAnime: "Dragon Ball", year: 1986 },

  // 07: ناروتو أوزوماكي + ناروتو
  "07a.png": { copy: "assets/sh16-blur-cart/17.png" },
  "07b.png": { jikanAnime: "Naruto", year: 2002 },

  // 08: لوفي + ون بيس
  "08a.png": { copy: "assets/sh16-blur-cart/16.png" },
  "08b.png": { jikanAnime: "One Piece", year: 1999 },

  // 09: آش كيتشام + بوكيمون
  "09a.png": { jikanChar: "Satoshi", match: /Satoshi|Ash/i },
  "09b.png": { jikanAnime: "Pokemon", year: 1997 },

  // 10: سالي + سالي (Princess Sara)
  "10a.png": { jikanAnime: "Shoukoujo Sara", year: 1985, useLeadChar: true, charMatch: /Sara/i },
  "10b.png": { jikanAnime: "Shoukoujo Sara", year: 1985 },

  // 11: ريمي + دروب ريمي (Ie Naki Ko Remi)
  "11a.png": { jikanAnime: "Ie Naki Ko Remi", year: 1996, useLeadChar: true, charMatch: /Remi/i },
  "11b.png": { jikanAnime: "Ie Naki Ko Remi", year: 1996 },

  // 12: غراندايزر + مغامرات الفضاء غراندايزر
  "12a.png": { jikanAnime: "UFO Robo Grendizer", year: 1975, useLeadChar: true, charMatch: /Duke|Fleed|Daisuke/i },
  "12b.png": { copy: "assets/sh16-blur-cart/36.png" },

  // 13: البؤساء + كوزيت (Les Misérables: Shoujo Cosette)
  "13a.png": { jikanAnime: "Les Miserables: Shoujo Cosette", year: 2007, useLeadChar: true, charMatch: /Cosette/i },
  "13b.png": { jikanAnime: "Les Miserables: Shoujo Cosette", year: 2007 },

  // 14: باباي + باباي البحار
  "14a.png": { copy: "assets/sh16-blur-cart/19.png" },
  "14b.png": { tmdb: { type: "movie", query: "Popeye", year: 1980 } },

  // 15: ماشا والدب + ماشا والدب
  "15a.png": { copy: "assets/sh16-blur-cart/49.png" },
  "15b.png": { tmdb: { type: "tv", query: "Masha's Tales", year: 2012 } },

  // 16: ميكي ماوس + عالم ديزني
  "16a.png": { copy: "assets/sh16-blur-cart/01.png" },
  "16b.png": { tmdb: { type: "tv", query: "Mickey Mouse Clubhouse", year: 2006 } },

  // 17: السنافر + السنافر
  "17a.png": { copy: "assets/sh16-blur-cart/20.png" },
  "17b.png": { tmdb: { type: "movie", query: "The Smurfs", year: 2011 } },

  // 18: حسان + سلام دانك
  "18a.png": { copy: "assets/sh16-blur-cart/37.png" },
  "18b.png": { jikanAnime: "Slam Dunk", year: 1993 },

  // 19: سابق ولاحق + سابق ولاحق (Bakusou Kyoudai Let's & Go)
  "19a.png": { jikanAnime: "Bakusou Kyoudai Let's & Go", year: 1996, useLeadChar: true, charMatch: /Retsu|Go/i },
  "19b.png": { jikanAnime: "Bakusou Kyoudai Let's & Go", year: 1996 },

  // 20: أبطال الديجيتال (أمجد + أبطال الديجيتال)
  "20a.png": { jikanChar: "Taichi Yagami", match: /Taichi|Yagami/i },
  "20b.png": { jikanAnime: "Digimon Adventure", year: 1999 },

  // 21: القناص + غون فريكس
  "21a.png": { copy: "assets/sh16-blur-cart/38.png" },
  "21b.png": { jikanAnime: "Hunter x Hunter", year: 2011 },

  // 22: كابتن رابح (Moero! Top Striker)
  "22a.png": { jikanAnime: "Moero! Top Striker", year: 1991, useLeadChar: true, charMatch: /Hikaru/i },
  "22b.png": { jikanAnime: "Moero! Top Striker", year: 1991 },

  // 23: النمر المقنّع (Tiger Mask)
  "23a.png": { jikanAnime: "Tiger Mask", year: 1969, useLeadChar: true, charMatch: /Naoto|Tiger/i },
  "23b.png": { jikanAnime: "Tiger Mask", year: 1969 },

  // 24: سندباد + مغامرات سندباد
  "24a.png": { jikanAnime: "Arabian Nights: Sindbad no Bouken", year: 1975, useLeadChar: true, charMatch: /Sindbad|Sinbad/i },
  "24b.png": { jikanAnime: "Arabian Nights: Sindbad no Bouken", year: 1975 },

  // 25: جزيرة الكنز + سيلفر (Takarajima)
  "25a.png": { jikanAnime: "Takarajima", year: 1978, useLeadChar: true, charMatch: /Silver|John/i },
  "25b.png": { jikanAnime: "Takarajima", year: 1978 },

  // 26: عهد الأصدقاء + روميو (Romeo no Aoi Sora)
  "26a.png": { jikanAnime: "Romeo no Aoi Sora", year: 1995, useLeadChar: true, charMatch: /Romeo/i },
  "26b.png": { jikanAnime: "Romeo no Aoi Sora", year: 1995 },

  // 27: المحقق غادجيت + المفتش وحيد
  "27a.png": { tmdb: { type: "tv", query: "Inspector Gadget", year: 1983 } },
  "27b.png": { tmdb: { type: "movie", query: "Inspector Gadget", year: 1999 } },

  // 28: بن 10 + بن تينيسون
  "28a.png": { copy: "assets/sh16-blur-cart/23.png" },
  "28b.png": { tmdb: { type: "tv", query: "Ben 10: Alien Force", year: 2008 } },

  // 29: سكوبي دو + سكوبي دو
  "29a.png": { copy: "assets/sh16-blur-cart/15.png" },
  "29b.png": { tmdb: { type: "tv", query: "Scooby-Doo, Where Are You!", year: 1969 } },

  // 30: باغز باني + لوني تونز
  "30a.png": { copy: "assets/sh16-blur-cart/06.png" },
  "30b.png": { tmdb: { type: "tv", query: "Looney Tunes", year: 1930 } },

  // 31: النمر الوردي + النمر الوردي
  "31a.png": { copy: "assets/sh16-blur-cart/26.png" },
  "31b.png": { tmdb: { type: "movie", query: "The Pink Panther", year: 1963 } },

  // 32: هايدي + هايدي (Alps no Shoujo Heidi)
  "32a.png": { jikanAnime: "Alps no Shoujo Heidi", year: 1974, useLeadChar: true, charMatch: /Heidi/i },
  "32b.png": { jikanAnime: "Alps no Shoujo Heidi", year: 1974 },

  // 33: بي بليد + يمان / منصور (Metal Fight Beyblade / Bakuten Shoot Beyblade)
  "33a.png": { jikanChar: "Ginga Hagane", match: /Ginga|Hagane/i },
  "33b.png": { jikanAnime: "Metal Fight Beyblade", year: 2009 },

  // 34: سلاحف النينجا + سلاحف النينجا
  "34a.png": { copy: "assets/sh16-blur-cart/27.png" },
  "34b.png": { tmdb: { type: "movie", query: "Teenage Mutant Ninja Turtles: Mutant Mayhem", year: 2023 } },

  // 35: داي + داي الشجاع
  "35a.png": { jikanAnime: "Dragon Quest: Dai no Daibouken", year: 1991, useLeadChar: true, charMatch: /^Dai$/i },
  "35b.png": { jikanAnime: "Dragon Quest: Dai no Daibouken", year: 1991 },

  // 36: هزيم الرعد + هزيم الرعد (Ginga Sengoku Gunyuuden Rai)
  "36a.png": { jikanAnime: "Ginga Sengoku Gunyuuden Rai", year: 1994, useLeadChar: true, charMatch: /Rai|Ryuga/i },
  "36b.png": { jikanAnime: "Ginga Sengoku Gunyuuden Rai", year: 1994 },

  // 37: إيرين ييغر + هجوم العمالقة
  "37a.png": { jikanChar: "Eren Yeager", match: /Eren|Yeager|Jaeger/i },
  "37b.png": { jikanAnime: "Shingeki no Kyojin", year: 2013 },

  // 38: لايت ياغامي + مذكرة الموت
  "38a.png": { jikanChar: "Light Yagami", match: /Light|Yagami/i },
  "38b.png": { jikanAnime: "Death Note", year: 2006 },

  // 39: إدوارد إلريك + الكيميائي المعدني الكامل
  "39a.png": { jikanChar: "Edward Elric", match: /Edward|Elric/i },
  "39b.png": { jikanAnime: "Fullmetal Alchemist: Brotherhood", year: 2009 },

  // 40: إينيوشا + إينيوشا
  "40a.png": { jikanChar: "Inuyasha", match: /^Inuyasha$/i },
  "40b.png": { jikanAnime: "Inuyasha", year: 2000 },

  // 41: أفاتار آنغ + أفاتار: أسطورة آنغ
  "41a.png": { tmdb: { type: "tv", query: "Avatar: The Last Airbender", year: 2005 } },
  "41b.png": { tmdb: { type: "tv", query: "Avatar: The Last Airbender", year: 2005, useBackdrop: true } },

  // 42: غامبول واترسون + عالم غامبول المدهش
  "42a.png": { copy: "assets/sh16-blur-cart/21.png" },
  "42b.png": { tmdb: { type: "tv", query: "The Amazing World of Gumball", year: 2011, useBackdrop: true } },

  // 43: يوغي موتو + يوغي يو
  "43a.png": { jikanChar: "Yuugi Mutou", match: /Yuugi|Yugi|Mutou/i },
  "43b.png": { jikanAnime: "Yu-Gi-Oh! Duel Monsters", year: 2000 },

  // 44: عامر + أبطال الكرة (Inazuma Eleven)
  "44a.png": { jikanChar: "Mamoru Endou", match: /Endou|Mamoru/i },
  "44b.png": { jikanAnime: "Inazuma Eleven", year: 2008 },

  // 45: باكوغان + دان كوسو
  "45a.png": { jikanChar: "Danma Kuso", match: /Kuso|Danma|Dan/i },
  "45b.png": { jikanAnime: "Bakugan Battle Brawlers", year: 2007 },

  // 46: ليدي أوسكار + ليدي أوسكار (Versailles no Bara)
  "46a.png": { jikanChar: "Oscar François de Jarjayes", match: /Oscar/i },
  "46b.png": { jikanAnime: "Versailles no Bara", year: 1979 },

  // 47: ساسوكي + مغامرات ساسوكي (Manga Sarutobi Sasuke)
  "47a.png": { tmdb: { type: "tv", query: "Manga Sarutobi Sasuke", year: 1979 } },
  "47b.png": { jikanAnime: "Manga Sarutobi Sasuke", year: 1979 },

  // 48: مازنجر زد + كوجي كابوتو
  "48a.png": { jikanChar: "Kouji Kabuto", match: /Kabuto|Kouji/i },
  "48b.png": { jikanAnime: "Mazinger Z", year: 1972 },

  // 49: جودي أبوت + صاحب الظل الطويل (Watashi no Ashinaga Ojisan)
  "49a.png": { jikanChar: "Judy Abbott", match: /Judy|Abbott/i },
  "49b.png": { tmdb: { type: "tv", query: "My Daddy Long Legs", year: 1990 } },

  // 50: ماوكلي + فتى الأدغال ماوكلي (Jungle Book Shounen Mowgli)
  "50a.png": { jikanAnime: "Jungle Book: Shounen Mowgli", year: 1989, useLeadChar: true, charMatch: /Mowgli/i },
  "50b.png": { jikanAnime: "Jungle Book: Shounen Mowgli", year: 1989 }
};
