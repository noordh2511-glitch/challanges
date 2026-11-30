/**
 * Curated 1-to-1 mappings for Batch 3 (4 categories = 250 questions):
 *   1. sh16-blur-car   (50 car logos via simple-icons + exact BMW/Mercedes geometric vectors)
 *   2. sh16-zoom-car   (50 exact Wikipedia car model articles)
 *   3. sh16-blur-celeb (50 exact Wikipedia celebrity biographies)
 *   4. sh16-mem-scene  (100 exact scene sources: official local asset reuse, flagcdn, Wikipedia/Wikidata P18, or null if manual required)
 */

export const BLUR_CAR_SLUGS = {
  "01.png": "toyota",
  "02.png": "mercedes",
  "03.png": "bmw",
  "04.png": "audi",
  "05.png": "volkswagen",
  "06.png": "hyundai",
  "07.png": "kia",
  "08.png": "ford",
  "09.png": "chevrolet",
  "10.png": "nissan",
  "11.png": "honda",
  "12.png": "ferrari",
  "13.png": "lamborghini",
  "14.png": "porsche",
  "15.png": "tesla",
  "16.png": "jeep",
  "17.png": "mitsubishi",
  "18.png": null, // lexus (not in simple-icons -> manual)
  "19.png": "mazda",
  "20.png": "subaru",
  "21.png": "suzuki",
  "22.png": "volvo",
  "23.png": "peugeot",
  "24.png": "renault",
  "25.png": "fiat",
  "26.png": null, // jaguar
  "27.png": null, // landrover
  "28.png": "bentley",
  "29.png": "rollsroyce",
  "30.png": "astonmartin",
  "31.png": "maserati",
  "32.png": null, // alfaromeo
  "33.png": "cadillac",
  "34.png": null, // dodge
  "35.png": "bugatti",
  "36.png": "mclaren",
  "37.png": "koenigsegg",
  "38.png": null, // pagani
  "39.png": "opel",
  "40.png": "skoda",
  "41.png": "seat",
  "42.png": "citroen",
  "43.png": "infiniti",
  "44.png": "acura",
  "45.png": null, // genesis
  "46.png": null, // changan
  "47.png": null, // byd
  "48.png": "mg",
  "49.png": null, // geely
  "50.png": null  // lotus
};

export const ZOOM_CAR_WIKI = {
  "01.png": ["BMW 3 Series (G20)", "BMW 3 Series"],
  "02.png": ["Jeep Wrangler (JL)", "Jeep Wrangler"],
  "03.png": ["Mercedes-Benz G-Class"],
  "04.png": ["Porsche 911"],
  "05.png": ["Audi A8", "Audi R8"],
  "06.png": ["Spirit of Ecstasy", "Rolls-Royce Phantom VIII"],
  "07.png": ["Ford Mustang"],
  "08.png": ["Lamborghini Aventador", "Lamborghini Huracán"],
  "09.png": ["Mini Hatch"],
  "10.png": ["Tesla Cybertruck"],
  "11.png": ["Volvo XC90"],
  "12.png": ["Bugatti Chiron"],
  "13.png": ["Alfa Romeo Giulia (952)", "Alfa Romeo Stelvio"],
  "14.png": ["Nissan GT-R"],
  "15.png": ["Volkswagen Beetle"],
  "16.png": ["Lexus LC", "Lexus LS"],
  "17.png": ["Kia Stinger", "Kia K5"],
  "18.png": ["Dodge Charger (2006)", "Dodge Charger"],
  "19.png": ["Maserati GranTurismo"],
  "20.png": ["Bentley Continental GT"],
  "21.png": ["Aston Martin DB11", "Aston Martin Vantage"],
  "22.png": ["Peugeot 508", "Peugeot 208"],
  "23.png": ["Ferrari 458"],
  "24.png": ["Chevrolet Corvette (C8)", "Chevrolet Corvette"],
  "25.png": ["Range Rover"],
  "26.png": ["Hyundai Ioniq 5"],
  "27.png": ["Mercedes-Benz SLS AMG", "Mercedes-Benz 300 SL"],
  "28.png": ["Tesla Model X"],
  "29.png": ["McLaren 720S", "McLaren P1"],
  "30.png": ["Pagani Huayra", "Pagani Zonda"],
  "31.png": ["Rolls-Royce Ghost", "Rolls-Royce Phantom VIII"],
  "32.png": ["Ford GT"],
  "33.png": ["Porsche Taycan", "Porsche 911 (992)"],
  "34.png": ["Mini (marque)", "Mini Hatch"],
  "35.png": ["Bugatti Veyron", "Bugatti Chiron"],
  "36.png": ["Pagani Zonda", "Pagani Huayra"],
  "37.png": ["Koenigsegg Jesko", "Koenigsegg Agera"],
  "38.png": ["Lexus LFA"],
  "39.png": ["Audi R8"],
  "40.png": ["BMW 5 Series", "Hofmeister kink"],
  "41.png": ["Mercedes-Benz S-Class", "Mercedes-Benz E-Class"],
  "42.png": ["Bentley Flying Spur", "Bentley Continental GT"],
  "43.png": ["Ferrari 488", "Ferrari F8"],
  "44.png": ["Lamborghini Huracán", "Lamborghini Revuelto"],
  "45.png": ["Rivian R1T", "Rivian R1S"],
  "46.png": ["DMC DeLorean"],
  "47.png": ["Mazda MX-5 (NA)", "Mazda MX-5"],
  "48.png": ["Land Rover Defender"],
  "49.png": ["Subaru Impreza WRX STI", "Subaru WRX"],
  "50.png": ["Honda Civic Type R"]
};

export const BLUR_CELEB_WIKI = {
  "01.png": ["Cristiano Ronaldo"],
  "02.png": ["Lionel Messi"],
  "03.png": ["Mohamed Salah"],
  "04.png": ["Adel Emam"],
  "05.png": ["Umm Kulthum"],
  "06.png": ["Fairuz"],
  "07.png": ["Amr Diab"],
  "08.png": ["Michael Jackson"],
  "09.png": ["Albert Einstein"],
  "10.png": ["Leonardo DiCaprio"],
  "11.png": ["Tom Cruise"],
  "12.png": ["Jackie Chan"],
  "13.png": ["Will Smith"],
  "14.png": ["Dwayne Johnson"],
  "15.png": ["Kadim Al Sahir"],
  "16.png": ["Nancy Ajram"],
  "17.png": ["Tamer Hosny"],
  "18.png": ["Abdel Halim Hafez"],
  "19.png": ["Shah Rukh Khan"],
  "20.png": ["Charlie Chaplin"],
  "21.png": ["Brad Pitt"],
  "22.png": ["Johnny Depp"],
  "23.png": ["Robert Downey Jr."],
  "24.png": ["Angelina Jolie"],
  "25.png": ["Michael Jordan"],
  "26.png": ["Elon Musk"],
  "27.png": ["Steve Jobs"],
  "28.png": ["Bill Gates"],
  "29.png": ["Muhammad Ali"],
  "30.png": ["Tom Hanks"],
  "31.png": ["Morgan Freeman"],
  "32.png": ["Al Pacino"],
  "33.png": ["Kylian Mbappé"],
  "34.png": ["Taylor Swift"],
  "35.png": ["Mohammed Abdu (singer)"],
  "36.png": ["Hussain Al Jassmi"],
  "37.png": ["George Wassouf"],
  "38.png": ["Omar Al-Abdallat"],
  "39.png": ["Musa Al-Taamari"],
  "40.png": ["Omar Sharif"],
  "41.png": ["Nelson Mandela"],
  "42.png": ["Mahatma Gandhi"],
  "43.png": ["Nikola Tesla"],
  "44.png": ["Leonardo da Vinci"],
  "45.png": ["Roger Federer"],
  "46.png": ["Usain Bolt"],
  "47.png": ["MrBeast"],
  "48.png": ["Zinedine Zidane"],
  "49.png": ["Rowan Atkinson"],
  "50.png": ["Stephen Hawking"]
};

/**
 * sh16-mem-scene (100 items):
 * Supported exact source types:
 *   - { type: "copy", from: "assets/..." }           -> copy verified Batch 1/2 local asset (resized to 600x600)
 *   - { type: "flag", iso: "sa" }                    -> official flagcdn.com/w640/<iso>.png centered on dark card (contain, no cropping!)
 *   - { type: "wiki", titles: [...], contain?: true } -> official Wikipedia REST summary / Wikidata P18 photo
 *   - { type: "icon", slug: "android", bg: "#fff" }  -> official simple-icons vector
 *   - null                                           -> strictly left empty for manual upload (copyrighted/specific scene detail)
 */
export const MEM_SCENE_SOURCES = {
  "01.png": { type: "copy", from: "assets/sh16-mem-logo/03.png" }, // Olympic rings
  "02.png": { type: "copy", from: "assets/sh16-mem-logo/01.png" }, // Apple logo
  "03.png": { type: "copy", from: "assets/sh16-signs/13.png" },    // Vertical traffic light
  "04.png": { type: "copy", from: "assets/sh16-mem-logo/04.png" }, // Google G
  "05.png": { type: "copy", from: "assets/sh16-mem-logo/13.png" }, // Pepsi wave
  "06.png": { type: "flag", iso: "sa" },                           // Saudi Arabia flag
  "07.png": null, // Mickey Mouse shoes (copyrighted character -> manual)
  "08.png": { type: "wiki", titles: ["Chessboard"] },
  "09.png": { type: "copy", from: "assets/sh16-mem-logo/02.png" }, // Audi 4 rings
  "10.png": { type: "copy", from: "assets/sh16-zoom-land/03.png" }, // Great Sphinx
  "11.png": { type: "copy", from: "assets/sh16-mem-logo/30.png" }, // Instagram icon
  "12.png": { type: "copy", from: "assets/sh16-mem-logo/45.png" }, // TikTok note
  "13.png": { type: "copy", from: "assets/sh16-mem-logo/27.png" }, // WhatsApp icon
  "14.png": { type: "flag", iso: "eg" },                           // Egypt flag
  "15.png": null, // Super Mario cap (copyrighted -> manual)
  "16.png": { type: "copy", from: "assets/sh16-blur-land/10.png" }, // Big Ben
  "17.png": { type: "wiki", titles: ["Rubik's Cube"] },
  "18.png": { type: "copy", from: "assets/sh16-mem-logo/24.png" }, // FedEx
  "19.png": null, // Toblerone bear (manual)
  "20.png": { type: "copy", from: "assets/sh16-mem-logo/14.png" }, // Baskin-Robbins 31
  "21.png": { type: "copy", from: "assets/sh16-mem-logo/06.png" }, // Amazon A->Z
  "22.png": null, // Domino's logo (manual)
  "23.png": null, // NBC peacock (manual)
  "24.png": { type: "copy", from: "assets/sh16-mem-logo/11.png" }, // Starbucks siren
  "25.png": null, // UNESCO temple logo (manual)
  "26.png": { type: "flag", iso: "ca" },                           // Canada maple leaf flag
  "27.png": { type: "copy", from: "assets/sh16-blur-land/04.png" }, // Statue of Liberty
  "28.png": null, // WHO logo (manual)
  "29.png": { type: "wiki", titles: ["Wikipedia logo", "Wikipedia"] },
  "30.png": { type: "wiki", titles: ["The Starry Night"], contain: true },
  "31.png": null, // Mickey Mouse shorts buttons (manual)
  "32.png": { type: "icon", slug: "carrefour", bg: "#ffffff" },
  "33.png": { type: "copy", from: "assets/sh16-mem-logo/48.png" }, // Mitsubishi 3 diamonds
  "34.png": { type: "icon", slug: "android", bg: "#ffffff" },
  "35.png": { type: "copy", from: "assets/sh16-mem-logo/25.png" }, // Google wordmark with green l
  "36.png": null, // PlayStation DualShock colored buttons (manual)
  "37.png": { type: "copy", from: "assets/sh16-mem-logo/09.png" }, // Microsoft / Windows 4 squares
  "38.png": { type: "copy", from: "assets/sh16-mem-logo/05.png" }, // Mastercard orange overlap
  "39.png": { type: "icon", slug: "dell", bg: "#ffffff" },
  "40.png": null, // Pixar lamp I (manual)
  "41.png": null, // Rolex crown (manual)
  "42.png": { type: "copy", from: "assets/sh16-zoom-car/02.png" }, // Jeep 7-slot grille
  "43.png": { type: "icon", slug: "nintendoswitch", bg: "#ffffff" },
  "44.png": { type: "flag", iso: "br" },                           // Brazil flag
  "45.png": null, // UN emblem (manual)
  "46.png": { type: "flag", iso: "us" },                           // USA flag
  "47.png": { type: "wiki", titles: ["The Last Supper (Leonardo)"], contain: true },
  "48.png": { type: "wiki", titles: ["The Persistence of Memory"], contain: true },
  "49.png": { type: "wiki", titles: ["The Thinker"] },
  "50.png": { type: "wiki", titles: ["The Scream"], contain: true },
  "51.png": { type: "wiki", titles: ["Mona Lisa"], contain: true },
  "52.png": { type: "copy", from: "assets/sh16-blur-land/04.png" }, // Statue of Liberty torch
  "53.png": { type: "copy", from: "assets/sh16-signs/13.png" },    // Traffic light
  "54.png": { type: "wiki", titles: ["Chessboard"] },
  "55.png": { type: "wiki", titles: ["Clock face", "Analog watch"] },
  "56.png": { type: "wiki", titles: ["QWERTY"] },
  "57.png": { type: "flag", iso: "jo" },                           // Jordan flag
  "58.png": { type: "flag", iso: "jo" },                           // Jordan flag 7-point star
  "59.png": { type: "wiki", titles: ["Football pitch", "Association football pitch"] },
  "60.png": { type: "wiki", titles: ["Rainbow"] },
  "61.png": { type: "copy", from: "assets/sh16-mem-logo/03.png" }, // Olympic flag white bg
  "62.png": { type: "wiki", titles: ["Saturn"] },
  "63.png": { type: "copy", from: "assets/sh16-blur-land/02.png" }, // Giza pyramids
  "64.png": null, // Telephone keypad / Jordanian coin hybrid prompt (manual)
  "65.png": { type: "wiki", titles: ["Dice"] },
  "66.png": { type: "wiki", titles: ["Playing card"] },
  "67.png": { type: "wiki", titles: ["World map"] },
  "68.png": { type: "wiki", titles: ["The Starry Night"], contain: true },
  "69.png": { type: "wiki", titles: ["The Scream"], contain: true },
  "70.png": null, // Abbey Road copyrighted cover (manual)
  "71.png": { type: "wiki", titles: ["Apollo 11"] },
  "72.png": { type: "copy", from: "assets/sh16-blur-land/03.png" }, // Al-Khazneh Petra
  "73.png": { type: "copy", from: "assets/sh16-blur-land/01.png" }, // Eiffel Tower
  "74.png": { type: "copy", from: "assets/sh16-blur-land/41.png" }, // Mount Rushmore
  "75.png": { type: "wiki", titles: ["The Thinker"] },
  "76.png": { type: "wiki", titles: ["The Last Supper (Leonardo)"], contain: true },
  "77.png": { type: "wiki", titles: ["Basketball court"] },
  "78.png": { type: "copy", from: "assets/sh16-blur-land/13.png" }, // Dome of the Rock
  "79.png": { type: "copy", from: "assets/sh16-blur-land/10.png" }, // Big Ben
  "80.png": { type: "copy", from: "assets/sh16-blur-land/05.png" }, // Taj Mahal
  "81.png": { type: "wiki", titles: ["The Blue Marble"] },
  "82.png": { type: "flag", iso: "gb" },                           // UK Union Jack
  "83.png": { type: "flag", iso: "us" },                           // USA stripes
  "84.png": { type: "wiki", titles: ["Girl with a Pearl Earring"], contain: true },
  "85.png": { type: "wiki", titles: ["The Persistence of Memory"], contain: true },
  "86.png": { type: "wiki", titles: ["The Great Wave off Kanagawa"], contain: true },
  "87.png": { type: "wiki", titles: ["Vitruvian Man"], contain: true },
  "88.png": { type: "copy", from: "assets/sh16-blur-land/41.png" }, // Mount Rushmore Roosevelt
  "89.png": { type: "copy", from: "assets/sh16-blur-land/04.png" }, // Statue of Liberty 7 rays
  "90.png": { type: "wiki", titles: ["The Creation of Adam"], contain: true },
  "91.png": null, // Abbey Road copyrighted cover (manual)
  "92.png": { type: "wiki", titles: ["Al-Aqsa Mosque"] },
  "93.png": { type: "wiki", titles: ["The Night Watch"], contain: true },
  "94.png": { type: "copy", from: "assets/sh16-zoom-cur/02.png" }, // US $1 bill pyramid
  "95.png": { type: "wiki", titles: ["Guernica (Picasso)"], contain: true },
  "96.png": { type: "copy", from: "assets/sh16-blur-land/48.png" }, // Notre-Dame de Paris
  "97.png": { type: "wiki", titles: ["Lunch atop a Skyscraper"], contain: true },
  "98.png": null, // Einstein tongue photo (copyrighted AP/Corbis -> manual)
  "99.png": { type: "wiki", titles: ["The School of Athens"], contain: true },
  "100.png": { type: "wiki", titles: ["Aircraft cabin", "Window"] }
};
