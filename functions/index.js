"use strict";

const crypto = require("crypto");
const { onRequest } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const { GoogleGenAI, Type } = require("@google/genai");
const textToSpeech = require("@google-cloud/text-to-speech");

const PROJECT_ID = "seen-jeem-ad984";
const VERTEX_LOCATION = "us-central1";
const MODEL_NAME = "gemini-2.5-flash";
const DATABASE_URL = "https://seen-jeem-ad984-default-rtdb.europe-west1.firebasedatabase.app";
const STORAGE_BUCKET = "seen-jeem-ad984.firebasestorage.app";
const DAILY_LIMIT = 5;

const TTS_DAILY_LIMIT = 120;
const TTS_MIN_TEXT_LENGTH = 2;
const TTS_MAX_TEXT_LENGTH = 350;
const TTS_MAX_RAW_TEXT_LENGTH = 2000;
const TTS_STUDIO_VOICE = "ar-XA-Chirp3-HD-Charon";
const TTS_CLASSIC_VOICE = "ar-XA-Wavenet-B";
const TTS_CLASSIC_SPEAKING_RATE = 0.98;
const TTS_CACHE_PREFIX = "tts-cache";

const ALLOWED_ORIGINS = [
  "https://meedanplay.app",
  "http://localhost:5173",
  "http://127.0.0.1:5500"
];

const GAME_MODE_CONFIG = Object.freeze({
  jeopardy: { defaultCount: 18, minCount: 5, maxCount: 30, icon: "🎯" },
  feud: { defaultCount: 15, minCount: 5, maxCount: 30, icon: "👥" },
  bara_salfa: { defaultCount: 24, minCount: 8, maxCount: 30, icon: "🕵️" },
  blitz: { defaultCount: 20, minCount: 5, maxCount: 30, icon: "⚡" }
});

if (!admin.apps.length) {
  admin.initializeApp({
    databaseURL: process.env.FIREBASE_DATABASE_URL || DATABASE_URL,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || STORAGE_BUCKET
  });
}

const ai = new GoogleGenAI({
  vertexai: true,
  project: PROJECT_ID,
  location: VERTEX_LOCATION
});

let ttsClient = null;
function getTtsClient() {
  if (!ttsClient) {
    ttsClient = new textToSpeech.TextToSpeechClient({
      projectId: PROJECT_ID
    });
  }
  return ttsClient;
}

function sanitizeTtsText(rawText) {
  return String(rawText || "")
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/gi, " ")
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\uFE0F\uFEFF]/g, " ")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[*_`~#|\\^{}\[\]<>@$=]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function synthesizeArabicSpeech(text, voiceStyle) {
  const client = getTtsClient();

  const synthesizeWithClassic = async () => {
    const [response] = await client.synthesizeSpeech({
      input: { text },
      voice: {
        languageCode: "ar-XA",
        name: TTS_CLASSIC_VOICE
      },
      audioConfig: {
        audioEncoding: "MP3",
        speakingRate: TTS_CLASSIC_SPEAKING_RATE
      }
    });
    if (!response || !response.audioContent || response.audioContent.length === 0) {
      throw new Error("Empty audioContent returned from classic TTS voice.");
    }
    return {
      audioContent: response.audioContent,
      voiceUsed: TTS_CLASSIC_VOICE
    };
  };

  if (voiceStyle === "classic") {
    return synthesizeWithClassic();
  }

  try {
    const [response] = await client.synthesizeSpeech({
      input: { text },
      voice: {
        languageCode: "ar-XA",
        name: TTS_STUDIO_VOICE
      },
      audioConfig: {
        audioEncoding: "MP3"
      }
    });
    if (!response || !response.audioContent || response.audioContent.length === 0) {
      throw new Error("Empty audioContent returned from studio TTS voice.");
    }
    return {
      audioContent: response.audioContent,
      voiceUsed: TTS_STUDIO_VOICE
    };
  } catch (studioErr) {
    logger.warn("Studio TTS voice failed; falling back to classic voice", {
      studioVoice: TTS_STUDIO_VOICE,
      fallbackVoice: TTS_CLASSIC_VOICE,
      error: studioErr.message
    });
    return synthesizeWithClassic();
  }
}

function getTodayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeJeopardyPoints(raw, index) {
  const n = Number(raw);
  if (n === 200 || n === 400 || n === 600) return n;
  if (Number.isFinite(n) && n > 0) {
    if (n <= 300) return 200;
    if (n <= 500) return 400;
    return 600;
  }
  const cycle = [200, 400, 600];
  return cycle[index % 3];
}

function normalizeFeudPointsTo100(answers) {
  const items = answers
    .map((a) => ({
      text: String((a && a.text) || "").trim().slice(0, 120),
      points: Math.max(1, Math.round(Number(a && a.points) || 1)),
      aliases: Array.isArray(a && a.aliases)
        ? Array.from(new Set(a.aliases.map((x) => String(x || "").trim()).filter(Boolean))).slice(0, 8)
        : []
    }))
    .filter((a) => a.text.length > 0)
    .slice(0, 8);

  if (items.length < 4) return null;

  items.forEach((a) => {
    if (a.aliases.length === 0) a.aliases.push(a.text);
  });

  items.sort((a, b) => b.points - a.points);

  let sum = items.reduce((acc, a) => acc + a.points, 0);
  if (sum !== 100) {
    // Scale proportionally while keeping each answer >= 1
    const scaled = items.map((a) => Math.max(1, Math.round((a.points / sum) * 100)));
    let diff = 100 - scaled.reduce((acc, v) => acc + v, 0);

    // Adjust largest/smallest entries to hit exactly 100
    let guard = 0;
    while (diff !== 0 && guard < 200) {
      guard += 1;
      if (diff > 0) {
        scaled[0] += 1;
        diff -= 1;
      } else {
        // Subtract from the largest item that is still > 1
        let bestIdx = -1;
        for (let i = 0; i < scaled.length; i += 1) {
          if (scaled[i] > 1 && (bestIdx === -1 || scaled[i] > scaled[bestIdx])) {
            bestIdx = i;
          }
        }
        if (bestIdx === -1) break;
        scaled[bestIdx] -= 1;
        diff += 1;
      }
    }

    for (let i = 0; i < items.length; i += 1) {
      items[i].points = scaled[i];
    }
    items.sort((a, b) => b.points - a.points);
  }

  const finalSum = items.reduce((acc, a) => acc + a.points, 0);
  return finalSum === 100 ? items : null;
}

function buildResponseSchema(gameMode) {
  const metaSchema = {
    type: Type.OBJECT,
    properties: {
      gameMode: { type: Type.STRING },
      actionType: { type: Type.STRING },
      categoryName: { type: Type.STRING },
      targetCategoryId: { type: Type.STRING },
      icon: { type: Type.STRING },
      description: { type: Type.STRING }
    },
    required: ["gameMode", "actionType", "categoryName", "icon", "description"]
  };

  if (gameMode === "feud") {
    return {
      type: Type.OBJECT,
      properties: {
        meta: metaSchema,
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              answers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    points: { type: Type.INTEGER },
                    aliases: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING }
                    }
                  },
                  required: ["text", "points", "aliases"]
                }
              }
            },
            required: ["question", "answers"]
          }
        }
      },
      required: ["meta", "questions"]
    };
  }

  if (gameMode === "bara_salfa") {
    return {
      type: Type.OBJECT,
      properties: {
        meta: metaSchema,
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING }
            },
            required: ["word"]
          }
        }
      },
      required: ["meta", "questions"]
    };
  }

  if (gameMode === "blitz") {
    return {
      type: Type.OBJECT,
      properties: {
        meta: metaSchema,
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              answer: { type: Type.STRING },
              hint: { type: Type.STRING }
            },
            required: ["question", "answer", "hint"]
          }
        }
      },
      required: ["meta", "questions"]
    };
  }

  // jeopardy (default)
  return {
    type: Type.OBJECT,
    properties: {
      meta: metaSchema,
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            points: { type: Type.INTEGER },
            question: { type: Type.STRING },
            answer: { type: Type.STRING },
            hint: { type: Type.STRING }
          },
          required: ["points", "question", "answer", "hint"]
        }
      }
    },
    required: ["meta", "questions"]
  };
}

function buildGenerationPrompt({ gameMode, actionType, topic, targetCategoryId, count }) {
  const taskLine =
    actionType === "expand"
      ? `المهمة: توسيع فئة موجودة بعنوان «${topic}» (معرّفها: ${targetCategoryId}) بإضافة ${count} عنصراً جديداً ومبتكراً دون تكرار.`
      : `المهمة: إنشاء فئة جديدة كاملة بعنوان «${topic}» تحتوي على ${count} عنصراً فريداً وممتعاً.`;

  const common = [
    `أنت خبير تصميم محتوى ألعاب مسابقات عربية لمنصة «تعليلة» (أسلوب عربي وأردني واضح وممتع ودقيق 100%).`,
    taskLine,
    `أعد كائن JSON صالحاً فقط يحتوي على "meta" و"questions" بدون أي نص إضافي.`,
    `اجعل meta.gameMode = "${gameMode}"، meta.actionType = "${actionType}"، meta.categoryName = "${topic}"، meta.targetCategoryId = "${targetCategoryId}"، واختر meta.icon إيموجي مناسباً واحداً وmeta.description وصفاً مختصراً بالعربية (أقل من 120 حرفاً).`
  ];

  if (gameMode === "feud") {
    return [
      ...common,
      `اللعبة: «تحدي الجمهور — سألنا 100 شخص» (Family Feud).`,
      `- ابدأ كل سؤال بصيغة طبيعية مثل: «سألنا 100 شخص: ...».`,
      `- كل سؤال يحتوي على 6 إلى 8 إجابات داخل "answers" مرتّبة تنازلياً من الأعلى نقاطاً إلى الأقل.`,
      `- مجموع "points" للإجابات داخل كل سؤال يجب أن يساوي 100 بالضبط.`,
      `- أضف لكل إجابة مصفوفة "aliases" تضم 2 إلى 5 مرادفات بالفصحى والعامية الأردنية/العربية.`,
      `- أنشئ ${count} سؤالاً مختلفاً بالضبط داخل "questions".`
    ].join("\n");
  }

  if (gameMode === "bara_salfa") {
    return [
      ...common,
      `اللعبة: «برا السالفة» (Out of the Loop).`,
      `- المطلوب ${count} كلمة عربية مألوفة وملموسة ومختلفة تماماً عن بعضها (بدون تكرار)، مناسبة لوصفها بأسئلة غير مباشرة.`,
      `- كل عنصر داخل "questions" هو كائن {"word": "الكلمة"} بطول أقل من 40 حرفاً.`
    ].join("\n");
  }

  if (gameMode === "blitz") {
    return [
      ...common,
      `اللعبة: «البرق السريع» (جولة 60 ثانية).`,
      `- الأسئلة قصيرة ومباشرة وسريعة القراءة (سطر واحد)، وإجاباتها مختصرة (1 إلى 4 كلمات) وصحيحة 100%.`,
      `- كل سؤال يحتوي على "question" و"answer" و"hint" (تلميح مختصر).`,
      `- أنشئ ${count} سؤالاً مختلفاً بالضبط داخل "questions".`
    ].join("\n");
  }

  // jeopardy
  return [
    ...common,
    `اللعبة: «التحدي الثقافي — لوحة الأسئلة» (Jeopardy).`,
    `- وزّع الأسئلة بالتساوي تقريباً بين مستويات النقاط الثلاثة فقط: 200 (سهل)، 400 (متوسط)، 600 (صعب).`,
    `- يجب أن تكون قيمة "points" حصراً أحد الأرقام: 200 أو 400 أو 600.`,
    `- كل سؤال يحتوي على "points" و"question" (نص واضح بدون تكرار) و"answer" (إجابة محددة وصحيحة 100%) و"hint" (تلميح مختصر).`,
    `- أنشئ ${count} سؤالاً مختلفاً بالضبط داخل "questions".`
  ].join("\n");
}

function sanitizeAndValidateGeneratedPayload(rawObj, { gameMode, actionType, topic, targetCategoryId }) {
  if (!rawObj || typeof rawObj !== "object") {
    throw new Error("استجابة النموذج ليست كائن JSON صالحاً.");
  }

  const rawQuestions = Array.isArray(rawObj.questions) ? rawObj.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error("لم يُنتج النموذج أي أسئلة.");
  }

  const modeMeta = GAME_MODE_CONFIG[gameMode];
  const rawMeta = rawObj.meta && typeof rawObj.meta === "object" ? rawObj.meta : {};

  const meta = {
    gameMode,
    actionType,
    categoryName: topic,
    targetCategoryId: actionType === "expand" ? targetCategoryId : "",
    icon:
      typeof rawMeta.icon === "string" && rawMeta.icon.trim()
        ? rawMeta.icon.trim().slice(0, 8)
        : modeMeta.icon,
    description: String(rawMeta.description || "").trim().slice(0, 200)
  };

  const questions = [];
  const seen = new Set();

  if (gameMode === "jeopardy" || gameMode === "blitz") {
    rawQuestions.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const q = String(item.question || "").trim().slice(0, 320);
      const a = String(item.answer || "").trim().slice(0, 200);
      const hint = String(item.hint || "").trim().slice(0, 240);
      if (q.length < 4 || !a) return;

      const key = q.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);

      if (gameMode === "jeopardy") {
        questions.push({
          points: normalizeJeopardyPoints(item.points, idx),
          question: q,
          answer: a,
          hint
        });
      } else {
        questions.push({
          question: q,
          answer: a,
          hint
        });
      }
    });
  } else if (gameMode === "feud") {
    rawQuestions.forEach((item) => {
      if (!item || typeof item !== "object") return;
      const q = String(item.question || "").trim().slice(0, 260);
      if (q.length < 6 || !Array.isArray(item.answers)) return;

      const key = q.toLowerCase();
      if (seen.has(key)) return;

      const normalizedAnswers = normalizeFeudPointsTo100(item.answers);
      if (!normalizedAnswers) return;

      seen.add(key);
      questions.push({
        question: q,
        answers: normalizedAnswers
      });
    });
  } else if (gameMode === "bara_salfa") {
    rawQuestions.forEach((item) => {
      const word =
        typeof item === "string"
          ? item.trim()
          : item && typeof item === "object"
            ? String(item.word || "").trim()
            : "";
      if (!word || word.length > 48) return;
      const key = word.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      questions.push({ word });
    });

    if (actionType === "new" && questions.length < 8) {
      throw new Error("عدد الكلمات الصالحة المولّدة أقل من الحد الأدنى المطلوب (8 كلمات).");
    }
  }

  if (questions.length === 0) {
    throw new Error("تعذّر استخراج أسئلة صالحة من رد النموذج.");
  }

  return { meta, questions };
}

async function decrementUsageSafely(usageRef) {
  try {
    await usageRef.transaction((current) => {
      const val = typeof current === "number" && Number.isFinite(current) ? current : 0;
      return val > 0 ? val - 1 : 0;
    });
  } catch (err) {
    logger.warn("Failed to refund aiUsage counter after generation error", { error: err.message });
  }
}

exports.generateAiCategory = onRequest(
  {
    region: "europe-west1",
    maxInstances: 5,
    timeoutSeconds: 60,
    memory: "256MiB",
    cors: ALLOWED_ORIGINS
  },
  async (req, res) => {
    if (req.method !== "POST") {
      return res.status(405).json({
        ok: false,
        error: "Method not allowed. Use POST."
      });
    }

    // 1) Verify Firebase Auth ID Token
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        ok: false,
        error: "مطلوب تسجيل الدخول (Authorization Bearer token مفقود)."
      });
    }

    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      return res.status(401).json({
        ok: false,
        error: "رمز التحقق غير صالح."
      });
    }

    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (authErr) {
      logger.warn("Invalid Firebase ID token", { error: authErr.message });
      return res.status(401).json({
        ok: false,
        error: "رمز الدخول منتهي الصلاحية أو غير صالح."
      });
    }

    const uid = decodedToken.uid;

    // 2) Validate request body
    const body = req.body && typeof req.body === "object" ? req.body : {};

    const rawGameMode =
      body.gameMode === undefined || body.gameMode === null || body.gameMode === ""
        ? "jeopardy"
        : String(body.gameMode).trim().toLowerCase();

    if (!Object.prototype.hasOwnProperty.call(GAME_MODE_CONFIG, rawGameMode)) {
      return res.status(400).json({
        ok: false,
        error: "قيمة gameMode غير صالحة. القيم المسموحة: jeopardy, feud, bara_salfa, blitz."
      });
    }
    const gameMode = rawGameMode;
    const modeConfig = GAME_MODE_CONFIG[gameMode];

    const rawActionType =
      body.actionType === undefined || body.actionType === null || body.actionType === ""
        ? "new"
        : String(body.actionType).trim().toLowerCase();

    if (rawActionType !== "new" && rawActionType !== "expand") {
      return res.status(400).json({
        ok: false,
        error: "قيمة actionType غير صالحة. القيم المسموحة: new, expand."
      });
    }
    const actionType = rawActionType;

    const rawTopic =
      typeof body.topic === "string"
        ? body.topic
        : typeof body.categoryName === "string"
          ? body.categoryName
          : "";
    const topic = rawTopic.trim();

    if (topic.length < 2 || topic.length > 80) {
      return res.status(400).json({
        ok: false,
        error: "يجب أن يكون موضوع الفئة (topic) بين 2 و80 حرفاً."
      });
    }

    const targetCategoryId =
      actionType === "expand" ? String(body.targetCategoryId || "").trim() : "";
    if (actionType === "expand" && (targetCategoryId.length < 1 || targetCategoryId.length > 80)) {
      return res.status(400).json({
        ok: false,
        error: "معرّف الفئة المستهدفة (targetCategoryId) مطلوب عند التوسيع."
      });
    }

    const minAllowedCount = gameMode === "bara_salfa" && actionType === "expand" ? 5 : modeConfig.minCount;
    const maxAllowedCount = modeConfig.maxCount;

    let count;
    if (body.count === undefined || body.count === null || body.count === "") {
      count = modeConfig.defaultCount;
    } else {
      const parsedCount = Number(body.count);
      if (!Number.isInteger(parsedCount) || parsedCount < minAllowedCount || parsedCount > maxAllowedCount) {
        return res.status(400).json({
          ok: false,
          error: `عدد العناصر (count) يجب أن يكون رقماً صحيحاً بين ${minAllowedCount} و${maxAllowedCount}.`
        });
      }
      count = parsedCount;
    }

    // 3) Daily rate limit check in RTDB: aiUsage/{uid}/{YYYY-MM-DD} <= 5
    const todayKey = getTodayUtcKey();
    const usageRef = admin.database().ref(`aiUsage/${uid}/${todayKey}`);

    let usedCount;
    try {
      const tx = await usageRef.transaction((current) => {
        const currentVal = typeof current === "number" && Number.isFinite(current) ? current : 0;
        if (currentVal >= DAILY_LIMIT) {
          return; // Abort transaction when daily limit is reached
        }
        return currentVal + 1;
      });

      if (!tx.committed) {
        return res.status(429).json({
          ok: false,
          error: `تم الوصول إلى الحد اليومي (${DAILY_LIMIT} محاولات يومياً). يرجى المحاولة مجدداً غداً.`,
          code: "DAILY_LIMIT_EXCEEDED",
          usage: {
            used: DAILY_LIMIT,
            limit: DAILY_LIMIT,
            remaining: 0,
            date: todayKey
          }
        });
      }

      usedCount = tx.snapshot.val();
    } catch (dbErr) {
      logger.error("Failed to check/update aiUsage in RTDB", { uid, error: dbErr.message });
      return res.status(500).json({
        ok: false,
        error: "تعذّر التحقق من رصيد الاستخدام اليومي. حاول مجدداً لاحقاً."
      });
    }

    // 4) Generate structured JSON via Vertex AI (@google/genai)
    try {
      const prompt = buildGenerationPrompt({
        gameMode,
        actionType,
        topic,
        targetCategoryId,
        count
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: buildResponseSchema(gameMode),
          temperature: 0.7
        }
      });

      const rawText = typeof response.text === "string" ? response.text.trim() : "";
      if (!rawText) {
        throw new Error("أعاد النموذج استجابة فارغة.");
      }

      let parsedJson;
      try {
        parsedJson = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error(`فشل تحليل JSON من النموذج: ${parseErr.message}`);
      }

      const validated = sanitizeAndValidateGeneratedPayload(parsedJson, {
        gameMode,
        actionType,
        topic,
        targetCategoryId
      });

      return res.status(200).json({
        meta: validated.meta,
        questions: validated.questions,
        usage: {
          used: usedCount,
          limit: DAILY_LIMIT,
          remaining: Math.max(0, DAILY_LIMIT - usedCount),
          date: todayKey
        }
      });
    } catch (genErr) {
      logger.error("Vertex AI category generation failed", {
        uid,
        gameMode,
        topic,
        count,
        error: genErr.message
      });

      await decrementUsageSafely(usageRef);

      return res.status(502).json({
        ok: false,
        error: "تعذّر توليد الفئة عبر الذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى."
      });
    }
  }
);

exports.speakTvQuestion = onRequest(
  {
    region: "europe-west1",
    maxInstances: 5,
    timeoutSeconds: 30,
    memory: "256MiB",
    cors: ALLOWED_ORIGINS
  },
  async (req, res) => {
    if (req.method !== "POST") {
      return res.status(405).json({
        ok: false,
        error: "Method not allowed. Use POST."
      });
    }

    // 1) Verify Firebase Auth ID Token (supports all authenticated users including TV sessions)
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        ok: false,
        error: "مطلوب تسجيل الدخول (Authorization Bearer token مفقود)."
      });
    }

    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      return res.status(401).json({
        ok: false,
        error: "رمز التحقق غير صالح."
      });
    }

    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (authErr) {
      logger.warn("Invalid Firebase ID token for speakTvQuestion", { error: authErr.message });
      return res.status(401).json({
        ok: false,
        error: "رمز الدخول منتهي الصلاحية أو غير صالح."
      });
    }

    const uid = decodedToken.uid;

    // 2) Validate and sanitize inputs
    const body = req.body && typeof req.body === "object" ? req.body : {};

    if (typeof body.text !== "string") {
      return res.status(400).json({
        ok: false,
        error: "حقل النص (text) مطلوب ويجب أن يكون نصاً صالحاً."
      });
    }

    if (body.text.length > TTS_MAX_RAW_TEXT_LENGTH) {
      return res.status(400).json({
        ok: false,
        error: `النص طويل جداً. الحد الأقصى المسموح به بعد التنظيف هو ${TTS_MAX_TEXT_LENGTH} حرفاً.`
      });
    }

    const cleanText = sanitizeTtsText(body.text);
    if (cleanText.length < TTS_MIN_TEXT_LENGTH || cleanText.length > TTS_MAX_TEXT_LENGTH) {
      return res.status(400).json({
        ok: false,
        error: `يجب أن يكون النص بعد التنظيف بين ${TTS_MIN_TEXT_LENGTH} و${TTS_MAX_TEXT_LENGTH} حرفاً.`
      });
    }

    const rawVoiceStyle =
      body.voiceStyle === undefined || body.voiceStyle === null || body.voiceStyle === ""
        ? "studio"
        : String(body.voiceStyle).trim().toLowerCase();

    if (rawVoiceStyle !== "studio" && rawVoiceStyle !== "classic") {
      return res.status(400).json({
        ok: false,
        error: "قيمة voiceStyle غير صالحة. القيم المسموحة: studio, classic."
      });
    }
    const voiceStyle = rawVoiceStyle;

    // 3) Check permanent Cloud Storage TTS cache BEFORE rate-limit deduction or synthesis
    const todayKey = getTodayUtcKey();
    const usageRef = admin.database().ref(`ttsUsage/${uid}/${todayKey}`);

    const cacheHash = crypto
      .createHash("sha256")
      .update(`${voiceStyle}:${cleanText}`, "utf8")
      .digest("hex");
    const cachePath = `${TTS_CACHE_PREFIX}/${voiceStyle}/${cacheHash}.mp3`;
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET || STORAGE_BUCKET;

    let cacheFile = null;
    try {
      cacheFile = admin.storage().bucket(bucketName).file(cachePath);
    } catch (bucketInitErr) {
      logger.warn("Failed to initialize Cloud Storage handle for TTS cache", {
        bucket: bucketName,
        cachePath,
        error: bucketInitErr.message
      });
    }

    if (cacheFile) {
      try {
        const [exists] = await cacheFile.exists();
        if (exists) {
          const [[audioBuffer], metaResult, usageSnap] = await Promise.all([
            cacheFile.download(),
            cacheFile.getMetadata().catch(() => null),
            usageRef.once("value").catch(() => null)
          ]);

          if (audioBuffer && audioBuffer.length > 0) {
            const fileMeta = Array.isArray(metaResult) ? metaResult[0] : null;
            const customMeta = fileMeta && fileMeta.metadata ? fileMeta.metadata : null;
            const voiceUsed =
              (customMeta && typeof customMeta.voiceUsed === "string" && customMeta.voiceUsed) ||
              (voiceStyle === "classic" ? TTS_CLASSIC_VOICE : TTS_STUDIO_VOICE);

            const rawUsed = usageSnap && typeof usageSnap.val === "function" ? usageSnap.val() : 0;
            const usedCount =
              typeof rawUsed === "number" && Number.isFinite(rawUsed) && rawUsed >= 0 ? rawUsed : 0;
            const remaining = Math.max(0, TTS_DAILY_LIMIT - usedCount);

            return res.status(200).json({
              ok: true,
              audioBase64: audioBuffer.toString("base64"),
              mimeType: "audio/mpeg",
              voiceUsed,
              cached: true,
              remaining,
              usage: {
                used: usedCount,
                limit: TTS_DAILY_LIMIT,
                remaining,
                date: todayKey
              }
            });
          }
        }
      } catch (cacheReadErr) {
        logger.warn("TTS Cloud Storage cache lookup failed; falling back to TTS synthesis", {
          bucket: bucketName,
          cachePath,
          code: cacheReadErr && cacheReadErr.code,
          error: cacheReadErr && cacheReadErr.message
        });
      }
    }

    // 4) Cache Miss: Daily rate limit check in RTDB: ttsUsage/{uid}/{YYYY-MM-DD} <= 120
    let usedCount;
    try {
      const tx = await usageRef.transaction((current) => {
        const currentVal = typeof current === "number" && Number.isFinite(current) ? current : 0;
        if (currentVal >= TTS_DAILY_LIMIT) {
          return; // Abort transaction when daily limit is reached
        }
        return currentVal + 1;
      });

      if (!tx.committed) {
        return res.status(429).json({
          ok: false,
          error: `تم الوصول إلى الحد اليومي للقراءة الصوتية (${TTS_DAILY_LIMIT} قراءة يومياً). يرجى المحاولة مجدداً غداً.`,
          code: "TTS_DAILY_LIMIT_EXCEEDED",
          remaining: 0,
          usage: {
            used: TTS_DAILY_LIMIT,
            limit: TTS_DAILY_LIMIT,
            remaining: 0,
            date: todayKey
          }
        });
      }

      usedCount = tx.snapshot.val();
    } catch (dbErr) {
      logger.error("Failed to check/update ttsUsage in RTDB", { uid, error: dbErr.message });
      return res.status(500).json({
        ok: false,
        error: "تعذّر التحقق من رصيد القراءة الصوتية اليومي. حاول مجدداً لاحقاً."
      });
    }

    // 5) Synthesize Arabic MP3 speech via Google Cloud Text-to-Speech and cache to Cloud Storage
    try {
      const { audioContent, voiceUsed } = await synthesizeArabicSpeech(cleanText, voiceStyle);

      const audioBuffer = Buffer.isBuffer(audioContent)
        ? audioContent
        : typeof audioContent === "string"
          ? Buffer.from(audioContent, "base64")
          : Buffer.from(audioContent);

      const audioBase64 =
        typeof audioContent === "string" ? audioContent : audioBuffer.toString("base64");

      if (cacheFile && audioBuffer.length > 0) {
        try {
          await cacheFile.save(audioBuffer, {
            resumable: false,
            contentType: "audio/mpeg",
            metadata: {
              contentType: "audio/mpeg",
              cacheControl: "public, max-age=31536000",
              metadata: {
                voiceStyle,
                voiceUsed
              }
            }
          });
        } catch (cacheWriteErr) {
          logger.warn("Failed to write TTS audio to Cloud Storage cache; continuing with synthesized response", {
            bucket: bucketName,
            cachePath,
            code: cacheWriteErr && cacheWriteErr.code,
            error: cacheWriteErr && cacheWriteErr.message
          });
        }
      }

      const remaining = Math.max(0, TTS_DAILY_LIMIT - usedCount);

      return res.status(200).json({
        ok: true,
        audioBase64,
        mimeType: "audio/mpeg",
        voiceUsed,
        cached: false,
        remaining,
        usage: {
          used: usedCount,
          limit: TTS_DAILY_LIMIT,
          remaining,
          date: todayKey
        }
      });
    } catch (ttsErr) {
      logger.error("Google Cloud TTS synthesis failed", {
        uid,
        voiceStyle,
        textLength: cleanText.length,
        error: ttsErr.message
      });

      await decrementUsageSafely(usageRef);

      return res.status(502).json({
        ok: false,
        error: "تعذّر تحويل النص إلى صوت حالياً. يرجى المحاولة مرة أخرى."
      });
    }
  }
);
