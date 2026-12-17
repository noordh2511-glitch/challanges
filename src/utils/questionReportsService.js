/**
 * خدمة بلاغات أخطاء الأسئلة الموحّدة لمنصة «تعليلة» (TaaleelahQuestionReports)
 * - تحفظ البلاغات في Firebase RTDB ضمن المسار questionReports/{reportId} (مع fallback آمن إلى flaggedQuestions + التخزين المحلي)
 * - تدعم منع التكرار في نفس الجلسة (anti-spam / debounce)
 * - توفّر محرّك التجميع، التصفية، التصدير للتعديل (question_reports_fix_batch)،
 *   والمعاينة والمقارنة (Preview & Diff) وإعادة الرفع وتحديث مصدر بيانات الأسئلة مباشرة.
 */
(function () {
  "use strict";

  const LOCAL_REPORTS_KEY = "taaleelah_question_reports_v1";
  const SESSION_SUBMITTED_KEY = "taaleelah_qrep_session_v1";
  const DEBOUNCE_MS = 1800;

  const REPORT_REASONS = Object.freeze([
    { id: "wrong_answer", label: "خطأ في الإجابة الصحيحة", icon: "❌" },
    { id: "typo", label: "خطأ إملائي أو لغوي", icon: "✏️" },
    { id: "inaccurate", label: "معلومة غير دقيقة / قديمة", icon: "⚠️" },
    { id: "broken_media", label: "مشكلة في الصورة أو الفيديو", icon: "🖼️" },
    { id: "answer_leak", label: "تسريب الإجابة داخل السؤال", icon: "🕵️" },
    { id: "duplicate", label: "سؤال مكرر", icon: "♻️" },
    { id: "other", label: "أخرى", icon: "📝" }
  ]);

  const LEGACY_REASON_MAP = Object.freeze({
    "wrong-answer": "wrong_answer",
    "broken-media": "broken_media",
    "broken-image": "broken_media",
    "wrong-info": "inaccurate",
    unclear: "typo",
    difficulty: "other"
  });

  const GAMES_META = Object.freeze({
    "seen-jeem": { id: "seen-jeem", name: "التحدي الثقافي (سين جيم)", icon: "🎯" },
    "audience-challenge": { id: "audience-challenge", name: "تحدي الجمهور", icon: "🎤" },
    lightning: { id: "lightning", name: "جولة البرق", icon: "⚡" },
    "audio-challenge": { id: "audio-challenge", name: "تحدي الصوت", icon: "🎵" },
    tournament: { id: "tournament", name: "تحدي الكل", icon: "🏁" },
    "custom-ai": { id: "custom-ai", name: "فئات مخصصة / ذكاء اصطناعي", icon: "✨" },
    charades: { id: "charades", name: "من غير كلام", icon: "🎭" },
    "tv-trivia": { id: "seen-jeem", name: "التحدي الثقافي (تعليلة TV)", icon: "📺" }
  });

  const FIELD_LABELS = Object.freeze({
    question: "نص السؤال",
    answer: "الإجابة الصحيحة",
    hint: "التلميح",
    explanation: "الشرح / التوضيح",
    points: "النقاط",
    questionImage: "رابط الصورة",
    answerImage: "صورة الإجابة",
    videoUrl: "رابط الفيديو",
    videoId: "معرّف فيديو يوتيوب",
    audioUrl: "رابط الصوت",
    answers: "إجابات الجمهور"
  });

  let _lastSubmitTs = 0;

  function sanitizeKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$/[\]\s]+/g, "_")
      .slice(0, 110);
  }

  function makeReportId(questionId) {
    const cleanQ = sanitizeKey(questionId || "q").slice(0, 42);
    const rand = Math.random().toString(36).slice(2, 7);
    return `qr_${cleanQ}_${Date.now().toString(36)}_${rand}`;
  }

  function normalizeArabicSearch(str) {
    return String(str || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .toLowerCase()
      .trim();
  }

  function normalizeReasonId(raw) {
    const s = String(raw || "").trim();
    if (REPORT_REASONS.some((r) => r.id === s)) return s;
    if (LEGACY_REASON_MAP[s]) return LEGACY_REASON_MAP[s];
    return "other";
  }

  function getReasonMeta(reasonId) {
    const id = normalizeReasonId(reasonId);
    return REPORT_REASONS.find((r) => r.id === id) || REPORT_REASONS[REPORT_REASONS.length - 1];
  }

  function normalizeStatus(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (s === "fixed" || s === "reviewed" || s === "resolved") return "fixed";
    if (s === "rejected" || s === "dismissed" || s === "ignored") return "rejected";
    return "pending";
  }

  function resolveGameMeta(gameId, gameName) {
    const id = String(gameId || "seen-jeem").trim().toLowerCase();
    const mapped =
      id === "family_feud" || id === "feud" || id === "audience_challenge"
        ? GAMES_META["audience-challenge"]
        : id === "blitz"
          ? GAMES_META.lightning
          : id === "quiz_race" || id === "quiz-race"
            ? GAMES_META.tournament
            : id === "audio" || id === "audio_challenge"
              ? GAMES_META["audio-challenge"]
              : id === "trivia" || id === "jeopardy" || id === "speed" || id === "mix"
                ? GAMES_META["seen-jeem"]
                : GAMES_META[id] || { id: id || "seen-jeem", name: gameName || "التحدي الثقافي", icon: "🎯" };
    return {
      id: mapped.id,
      name: String(gameName || mapped.name || "التحدي الثقافي").trim(),
      icon: mapped.icon || "🎯"
    };
  }

  function cleanQuestionSnapshot(rawSnap) {
    if (!rawSnap || typeof rawSnap !== "object") return {};
    const snap = {};
    const copyStr = (k, max = 800) => {
      if (rawSnap[k] !== undefined && rawSnap[k] !== null && String(rawSnap[k]).trim() !== "") {
        snap[k] = String(rawSnap[k]).trim().slice(0, max);
      }
    };
    const copyNum = (k) => {
      if (rawSnap[k] !== undefined && rawSnap[k] !== null && rawSnap[k] !== "" && Number.isFinite(Number(rawSnap[k]))) {
        snap[k] = Number(rawSnap[k]);
      }
    };

    copyStr("id", 120);
    copyStr("question", 1000);
    copyStr("answer", 600);
    copyStr("hint", 500);
    copyStr("explanation", 800);
    copyStr("visualType", 40);
    copyStr("questionImage", 800);
    copyStr("image", 800);
    copyStr("imageUrl", 800);
    copyStr("answerImage", 800);
    copyStr("videoType", 32);
    copyStr("videoUrl", 800);
    copyStr("videoId", 64);
    copyStr("videoMode", 40);
    copyStr("audioUrl", 800);
    copyStr("pack", 80);
    copyStr("categoryId", 100);
    copyStr("categoryName", 140);
    copyStr("source", 60);

    copyNum("points");
    copyNum("startTime");
    copyNum("questionEndTime");
    copyNum("stopBeforeAnswer");
    copyNum("endTime");
    copyNum("answerEndTime");
    copyNum("revealEndTime");
    copyNum("audioStart");
    copyNum("audioEnd");
    copyNum("blurLevel");
    copyNum("zoomLevel");

    if (rawSnap.isCustom === true) snap.isCustom = true;
    if (rawSnap.isAi === true) snap.isAi = true;

    if (Array.isArray(rawSnap.images) && rawSnap.images.length > 0) {
      snap.images = rawSnap.images.slice(0, 8);
    }
    if (Array.isArray(rawSnap.clues) && rawSnap.clues.length > 0) {
      snap.clues = rawSnap.clues.slice(0, 6).map((c) => String(c || "").trim()).filter(Boolean);
    }
    if (Array.isArray(rawSnap.options) && rawSnap.options.length > 0) {
      snap.options = rawSnap.options.slice(0, 6).map((o) => String(o || "").trim()).filter(Boolean);
    }
    if (Array.isArray(rawSnap.answers) && rawSnap.answers.length > 0) {
      snap.answers = rawSnap.answers
        .slice(0, 12)
        .map((a) => {
          if (!a || typeof a !== "object") return null;
          const out = {
            text: String(a.text || "").trim().slice(0, 160),
            points: Number(a.points) || 0
          };
          if (Array.isArray(a.aliases) && a.aliases.length > 0) {
            out.aliases = a.aliases.slice(0, 12).map((x) => String(x || "").trim()).filter(Boolean);
          }
          return out.text ? out : null;
        })
        .filter(Boolean);
    }
    return snap;
  }

  function normalizeReportRecord(raw, extraMeta = {}) {
    if (!raw || typeof raw !== "object") return null;
    const questionId = String(raw.questionId || (raw.questionSnapshot && raw.questionSnapshot.id) || "").trim();
    if (!questionId) return null;

    const createdAt =
      Number.isFinite(Number(raw.createdAt || raw.flaggedAt || raw.reportedAt)) &&
      Number(raw.createdAt || raw.flaggedAt || raw.reportedAt) > 0
        ? Math.floor(Number(raw.createdAt || raw.flaggedAt || raw.reportedAt))
        : Date.now();
    const reportId = String(raw.reportId || raw.id || makeReportId(questionId)).trim();
    const gMeta = resolveGameMeta(raw.gameId || (raw.questionSnapshot && raw.questionSnapshot.answers ? "audience-challenge" : "seen-jeem"), raw.gameName);
    const snap = cleanQuestionSnapshot(
      raw.questionSnapshot && typeof raw.questionSnapshot === "object"
        ? raw.questionSnapshot
        : {
            id: questionId,
            question: raw.questionText || raw.question || "",
            answer: raw.answerText || raw.answer || "",
            points: Number(raw.points) || 200,
            categoryId: raw.categoryId || "",
            categoryName: raw.categoryName || ""
          }
    );

    const record = {
      reportId,
      createdAt,
      status: normalizeStatus(raw.status),
      gameId: gMeta.id,
      gameName: gMeta.name,
      categoryId: String(raw.categoryId || snap.categoryId || snap.pack || "").trim(),
      categoryName: String(raw.categoryName || snap.categoryName || raw.categoryId || "غير مصنّف").trim(),
      questionId,
      points: Number.isFinite(Number(raw.points ?? snap.points)) ? Number(raw.points ?? snap.points) : 200,
      reason: normalizeReasonId(raw.reason),
      note: String(raw.note || "").trim().slice(0, 300),
      sourceMode: raw.sourceMode === "tv" ? "tv" : "normal",
      reporterUid: String(raw.reporterUid || raw.uid || "guest").trim(),
      questionSnapshot: snap,
      fixedAt: Number.isFinite(Number(raw.fixedAt || raw.reviewedAt)) ? Number(raw.fixedAt || raw.reviewedAt) : null,
      rejectedAt: Number.isFinite(Number(raw.rejectedAt)) ? Number(raw.rejectedAt) : null,
      _rtdbNode: extraMeta.rtdbNode || raw._rtdbNode || "questionReports",
      _source: extraMeta.source || raw._source || "firebase"
    };
    return record;
  }

  /* =========================================================
     تخزين الجلسة (Anti-spam) والتخزين المحلي الاحتياطي
     ========================================================= */
  function readSessionSubmittedSet() {
    try {
      const raw = sessionStorage.getItem(SESSION_SUBMITTED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch (_e) {
      return new Set();
    }
  }

  function writeSessionSubmittedSet(set) {
    try {
      sessionStorage.setItem(SESSION_SUBMITTED_KEY, JSON.stringify(Array.from(set).slice(-120)));
    } catch (_e) {}
  }

  function buildSessionDedupeKey(questionId, reason) {
    return `${String(questionId || "").trim()}::${normalizeReasonId(reason)}`;
  }

  function hasSubmittedInSession(questionId, reason) {
    if (!questionId) return false;
    const set = readSessionSubmittedSet();
    return set.has(buildSessionDedupeKey(questionId, reason));
  }

  function hasAnyReportInSessionForQuestion(questionId) {
    if (!questionId) return false;
    const prefix = `${String(questionId).trim()}::`;
    const set = readSessionSubmittedSet();
    for (const k of set) {
      if (k.startsWith(prefix)) return true;
    }
    return false;
  }

  function markSubmittedInSession(questionId, reason) {
    const set = readSessionSubmittedSet();
    set.add(buildSessionDedupeKey(questionId, reason));
    writeSessionSubmittedSet(set);
  }

  function readLocalReports() {
    try {
      const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((r) => normalizeReportRecord(r, { source: "local" })).filter(Boolean) : [];
    } catch (_e) {
      return [];
    }
  }

  function writeLocalReports(list) {
    try {
      localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify((Array.isArray(list) ? list : []).slice(0, 400)));
    } catch (_e) {}
  }

  function upsertLocalReport(record) {
    const list = readLocalReports();
    const idx = list.findIndex((x) => x.reportId === record.reportId);
    if (idx !== -1) list[idx] = record;
    else list.unshift(record);
    writeLocalReports(list);
  }

  /* =========================================================
     إرسال بلاغ جديد من اللاعب/الهوست
     ========================================================= */
  async function submitReport(payload = {}) {
    const now = Date.now();
    if (now - _lastSubmitTs < DEBOUNCE_MS) {
      return { ok: false, code: "debounced", error: "يرجى الانتظار لحظة قبل إرسال بلاغ آخر." };
    }

    const questionId = String(payload.questionId || (payload.questionSnapshot && payload.questionSnapshot.id) || "").trim();
    if (!questionId) {
      return { ok: false, code: "missing_id", error: "تعذّر تحديد معرّف السؤال." };
    }

    const reason = normalizeReasonId(payload.reason);
    if (hasSubmittedInSession(questionId, reason)) {
      return {
        ok: false,
        code: "duplicate_session",
        error: "تم إرسال نفس البلاغ لهذا السؤال مسبقاً في هذه الجلسة."
      };
    }

    _lastSubmitTs = now;
    const reportId = makeReportId(questionId);
    const gMeta = resolveGameMeta(payload.gameId, payload.gameName);
    const snapshot = cleanQuestionSnapshot(payload.questionSnapshot || {});
    if (!snapshot.id) snapshot.id = questionId;

    let reporterUid = "guest";
    let savedNode = "local";
    let syncedCloud = false;

    const record = {
      reportId,
      createdAt: now,
      status: "pending",
      gameId: gMeta.id,
      gameName: gMeta.name,
      categoryId: String(payload.categoryId || snapshot.categoryId || snapshot.pack || "").trim().slice(0, 100),
      categoryName: String(payload.categoryName || snapshot.categoryName || payload.categoryId || "غير مصنّف").trim().slice(0, 140),
      questionId: questionId.slice(0, 120),
      points: Number.isFinite(Number(payload.points ?? snapshot.points)) ? Number(payload.points ?? snapshot.points) : 200,
      reason,
      note: String(payload.note || "").trim().slice(0, 300),
      sourceMode: payload.sourceMode === "tv" ? "tv" : "normal",
      reporterUid,
      questionSnapshot: snapshot
    };

    const platform = window.AlMaidanPlatform;
    const syncToCloud = async () => {
      if (!platform || typeof platform.ensureReady !== "function") return;
      try {
        const { sdk, db, uid } = await platform.ensureReady({ requireAuth: true });
        if (uid) {
          reporterUid = uid;
          record.reporterUid = uid;
        }
        try {
          await sdk.dbMod.set(sdk.dbMod.ref(db, `questionReports/${reportId}`), record);
          savedNode = "questionReports";
          syncedCloud = true;
        } catch (errPrimary) {
          // Fallback آمن إلى المسار القائم flaggedQuestions في حال لم تُنشر القواعد الجديدة بعد
          try {
            await sdk.dbMod.set(sdk.dbMod.ref(db, `flaggedQuestions/${reportId}`), {
              ...record,
              id: reportId,
              uid: reporterUid,
              questionText: String(snapshot.question || "").slice(0, 500),
              answerText: String(snapshot.answer || "").slice(0, 260)
            });
            savedNode = "flaggedQuestions";
            syncedCloud = true;
          } catch (_errFallback) {
            console.warn("[QuestionReports] Firebase sync failed, saved locally:", errPrimary);
          }
        }
      } catch (errAuth) {
        console.warn("[QuestionReports] Auth/DB unavailable, saved locally:", errAuth);
      }
    };

    // انتظار سريع لـ Firebase (بحد أقصى 2.5 ثانية) حتى لا تتعطل نافذة اللعب أبداً على الشبكات البطيئة
    await Promise.race([
      syncToCloud(),
      new Promise((resolve) => setTimeout(resolve, 2500))
    ]);

    const storedRecord = { ...record, _rtdbNode: savedNode, _source: syncedCloud ? "firebase" : "local" };
    upsertLocalReport(storedRecord);
    markSubmittedInSession(questionId, reason);

    // تحديث مخزن المراجعة المحلي للتوافق مع الأجزاء القديمة
    if (window.SeenJeemFlaggedStore && typeof window.SeenJeemFlaggedStore.flagQuestion === "function") {
      try {
        window.SeenJeemFlaggedStore.flagQuestion({
          reportId,
          questionId: record.questionId,
          categoryId: record.categoryId,
          categoryName: record.categoryName,
          points: record.points,
          questionText: snapshot.question || "",
          answerText: snapshot.answer || "",
          reason,
          note: record.note || undefined,
          sheetSyncStatus: syncedCloud ? "sent" : "pending"
        });
      } catch (_e) {}
    }

    // تحديث عداد لوحة الأدمن إن كانت مفتوحة
    if (window.TaaleelahQuestionReportsAdmin && typeof window.TaaleelahQuestionReportsAdmin.refreshBadge === "function") {
      window.TaaleelahQuestionReportsAdmin.refreshBadge();
    }

    return { ok: true, report: storedRecord, syncedCloud, savedNode };
  }

  /* =========================================================
     قراءة وتحديث وحذف البلاغات (لوحة الأدمن)
     ========================================================= */
  async function loadAllReports() {
    const byId = new Map();
    const addList = (rawObj, rtdbNode, source) => {
      if (!rawObj || typeof rawObj !== "object") return;
      Object.keys(rawObj).forEach((k) => {
        const norm = normalizeReportRecord({ id: k, reportId: k, ...(rawObj[k] || {}) }, { rtdbNode, source });
        if (norm && !byId.has(norm.reportId)) {
          byId.set(norm.reportId, norm);
        }
      });
    };

    const platform = window.AlMaidanPlatform;
    if (platform && typeof platform.ensureReady === "function" && typeof platform.isAdmin === "function" && platform.isAdmin()) {
      try {
        const { sdk, db } = await platform.ensureReady({ requireAuth: true });
        const [qRepSnap, flagSnap] = await Promise.all([
          sdk.dbMod.get(sdk.dbMod.ref(db, "questionReports")).catch(() => null),
          sdk.dbMod.get(sdk.dbMod.ref(db, "flaggedQuestions")).catch(() => null)
        ]);
        if (qRepSnap && qRepSnap.exists()) {
          addList(qRepSnap.val(), "questionReports", "firebase");
        }
        if (flagSnap && flagSnap.exists()) {
          addList(flagSnap.val(), "flaggedQuestions", "firebase");
        }
      } catch (err) {
        console.warn("[QuestionReports] loadAllReports Firebase error:", err);
      }
    }

    // دمج السجلات المحلية غير الموجودة سحابياً
    readLocalReports().forEach((loc) => {
      if (loc && !byId.has(loc.reportId)) {
        byId.set(loc.reportId, loc);
      }
    });

    if (window.SeenJeemFlaggedStore && typeof window.SeenJeemFlaggedStore.getAll === "function") {
      window.SeenJeemFlaggedStore.getAll().forEach((oldItem) => {
        const rid = String(oldItem.reportId || oldItem.questionId || "").trim();
        if (!rid || byId.has(rid)) return;
        const alreadySameQ = Array.from(byId.values()).some(
          (r) => r.questionId === oldItem.questionId && Math.abs(r.createdAt - (oldItem.flaggedAt || 0)) < 5000
        );
        if (alreadySameQ) return;
        const norm = normalizeReportRecord(
          {
            reportId: rid,
            questionId: oldItem.questionId,
            categoryId: oldItem.categoryId,
            categoryName: oldItem.categoryName,
            points: oldItem.points,
            questionText: oldItem.questionText,
            answerText: oldItem.answerText,
            reason: oldItem.reason,
            note: oldItem.note,
            status: "pending",
            createdAt: oldItem.flaggedAt || oldItem.reportedAt
          },
          { rtdbNode: "local", source: "local" }
        );
        if (norm) byId.set(norm.reportId, norm);
      });
    }

    return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  async function updateReportsStatus(reportsList, nextStatus) {
    const cleanStatus = normalizeStatus(nextStatus);
    const now = Date.now();
    const list = (Array.isArray(reportsList) ? reportsList : []).filter(Boolean);
    if (list.length === 0) return { ok: true, count: 0 };

    const patch = {
      status: cleanStatus,
      updatedAt: now
    };
    if (cleanStatus === "fixed") patch.fixedAt = now;
    if (cleanStatus === "rejected") patch.rejectedAt = now;

    const platform = window.AlMaidanPlatform;
    if (platform && typeof platform.ensureReady === "function" && typeof platform.isAdmin === "function" && platform.isAdmin()) {
      try {
        const { sdk, db } = await platform.ensureReady({ requireAuth: true });
        await Promise.all(
          list.map(async (rep) => {
            const rid = sanitizeKey(rep.reportId || rep.id);
            if (!rid) return;
            const node = rep._rtdbNode === "flaggedQuestions" ? "flaggedQuestions" : "questionReports";
            if (rep._source === "firebase" || node === "questionReports" || node === "flaggedQuestions") {
              await sdk.dbMod.update(sdk.dbMod.ref(db, `${node}/${rid}`), patch).catch(() => {});
            }
          })
        );
      } catch (err) {
        console.warn("[QuestionReports] updateReportsStatus error:", err);
      }
    }

    const idSet = new Set(list.map((r) => r.reportId));
    const local = readLocalReports().map((r) => (idSet.has(r.reportId) ? { ...r, ...patch } : r));
    writeLocalReports(local);

    if (cleanStatus === "fixed" && window.SeenJeemFlaggedStore) {
      list.forEach((r) => {
        if (r.questionId) window.SeenJeemFlaggedStore.unflagQuestion(r.questionId);
      });
    }

    return { ok: true, count: list.length, status: cleanStatus };
  }

  async function deleteReports(reportsList) {
    const list = (Array.isArray(reportsList) ? reportsList : []).filter(Boolean);
    if (list.length === 0) return { ok: true, count: 0 };

    const platform = window.AlMaidanPlatform;
    if (platform && typeof platform.ensureReady === "function" && typeof platform.isAdmin === "function" && platform.isAdmin()) {
      try {
        const { sdk, db } = await platform.ensureReady({ requireAuth: true });
        await Promise.all(
          list.map(async (rep) => {
            const rid = sanitizeKey(rep.reportId || rep.id);
            if (!rid) return;
            await sdk.dbMod.remove(sdk.dbMod.ref(db, `questionReports/${rid}`)).catch(() => {});
            await sdk.dbMod.remove(sdk.dbMod.ref(db, `flaggedQuestions/${rid}`)).catch(() => {});
          })
        );
      } catch (err) {
        console.warn("[QuestionReports] deleteReports error:", err);
      }
    }

    const idSet = new Set(list.map((r) => r.reportId));
    const local = readLocalReports().filter((r) => !idSet.has(r.reportId));
    writeLocalReports(local);

    if (window.SeenJeemFlaggedStore) {
      list.forEach((r) => {
        if (r.questionId) window.SeenJeemFlaggedStore.unflagQuestion(r.questionId);
      });
    }

    return { ok: true, count: list.length };
  }

  /* =========================================================
     تجميع البلاغات حسب السؤال والبحث عن السؤال الحي في البنك
     ========================================================= */
  function groupReportsByQuestion(reports) {
    const map = new Map();
    (Array.isArray(reports) ? reports : []).forEach((rep) => {
      if (!rep || !rep.questionId) return;
      const gKey = `${rep.gameId || "seen-jeem"}::${rep.categoryId || ""}::${rep.questionId}`;
      if (!map.has(gKey)) {
        map.set(gKey, {
          groupKey: gKey,
          gameId: rep.gameId,
          gameName: rep.gameName,
          categoryId: rep.categoryId,
          categoryName: rep.categoryName,
          questionId: rep.questionId,
          points: rep.points,
          sourceModes: new Set(),
          reports: [],
          reportIds: [],
          reasonCounts: {},
          notes: [],
          latestAt: rep.createdAt,
          questionSnapshot: rep.questionSnapshot || {},
          status: rep.status
        });
      }
      const g = map.get(gKey);
      g.reports.push(rep);
      g.reportIds.push(rep.reportId);
      g.sourceModes.add(rep.sourceMode || "normal");
      g.reasonCounts[rep.reason] = (g.reasonCounts[rep.reason] || 0) + 1;
      if (rep.note) {
        g.notes.push({
          text: rep.note,
          reason: rep.reason,
          createdAt: rep.createdAt,
          sourceMode: rep.sourceMode
        });
      }
      if (rep.createdAt > g.latestAt) {
        g.latestAt = rep.createdAt;
        if (rep.questionSnapshot && Object.keys(rep.questionSnapshot).length > 0) {
          g.questionSnapshot = { ...g.questionSnapshot, ...rep.questionSnapshot };
        }
      }
    });

    const groups = Array.from(map.values()).map((g) => {
      const hasPending = g.reports.some((r) => r.status === "pending");
      const hasFixed = g.reports.some((r) => r.status === "fixed");
      g.status = hasPending ? "pending" : hasFixed ? "fixed" : "rejected";
      g.pendingCount = g.reports.filter((r) => r.status === "pending").length;
      g.reportCount = g.reports.length;
      g.sourceModesList = Array.from(g.sourceModes);
      g.reasonsList = Object.keys(g.reasonCounts);
      return g;
    });

    return groups.sort((a, b) => {
      if ((a.status === "pending") !== (b.status === "pending")) return a.status === "pending" ? -1 : 1;
      if (b.reportCount !== a.reportCount) return b.reportCount - a.reportCount;
      return b.latestAt - a.latestAt;
    });
  }

  function findLiveQuestion(gameId, categoryId, questionId) {
    const qid = String(questionId || "").trim();
    const cid = String(categoryId || "").trim();
    if (!qid) return null;

    if (gameId === "audience-challenge") {
      const bank = window.SeenJeemFamilyFeudBank;
      if (bank && typeof bank.getAllQuestions === "function") {
        const all = bank.getAllQuestions();
        const found = all.find((q) => q && String(q.id) === qid);
        if (found) {
          return {
            question: found,
            categoryId: found.pack || cid || "daily_life",
            categoryName: found.pack || cid || "تحدي الجمهور",
            gameId: "audience-challenge",
            isStaticCategory: true
          };
        }
      }
      return null;
    }

    // البحث في بنك سين جيم / التحدي الثقافي (يشمل البرق، السباق، تحدي الصوت، الفئات المخصصة والذكاء الاصطناعي)
    const listsToSearch = [];
    try {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function") {
        listsToSearch.push(window.SeenJeemHostBridge.getAllCategories());
      }
    } catch (_e) {}
    try {
      if (window.AlMaidanStudioAdapters && typeof window.AlMaidanStudioAdapters.loadGameCatalog === "function") {
        const loaded = window.AlMaidanStudioAdapters.loadGameCatalog("seen-jeem");
        if (loaded && Array.isArray(loaded.categories)) listsToSearch.push(loaded.categories);
      }
    } catch (_e) {}
    if (window.SEEN_JEEM_DATA && Array.isArray(window.SEEN_JEEM_DATA.categories)) {
      listsToSearch.push(window.SEEN_JEEM_DATA.categories);
    }

    for (let l = 0; l < listsToSearch.length; l++) {
      const cats = listsToSearch[l];
      if (!Array.isArray(cats)) continue;
      // أولوية الفئة المطابقة
      if (cid) {
        const exactCat = cats.find((c) => c && String(c.id) === cid);
        if (exactCat && Array.isArray(exactCat.questions)) {
          const foundQ = exactCat.questions.find((q) => q && String(q.id) === qid);
          if (foundQ) {
            return {
              question: foundQ,
              category: exactCat,
              categoryId: exactCat.id,
              categoryName: exactCat.name || exactCat.id,
              gameId: gameId || "seen-jeem",
              isStaticCategory: !exactCat.isCustom && !exactCat.isAi
            };
          }
        }
      }
      // بحث شامل بكل الفئات
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        if (!c || !Array.isArray(c.questions)) continue;
        const foundQ = c.questions.find((q) => q && String(q.id) === qid);
        if (foundQ) {
          return {
            question: foundQ,
            category: c,
            categoryId: c.id,
            categoryName: c.name || c.id,
            gameId: gameId || "seen-jeem",
            isStaticCategory: !c.isCustom && !c.isAi
          };
        }
      }
    }

    // التحقق من per-question overrides في Firebase مباشرة
    const p = window.AlMaidanPlatform;
    if (p && typeof p.getPerQuestionOverridesMap === "function") {
      const ov = p.getPerQuestionOverridesMap().get(qid);
      if (ov) {
        return {
          question: ov,
          categoryId: ov.categoryId || cid,
          categoryName: cid || ov.categoryId || "",
          gameId: gameId || "seen-jeem",
          isStaticCategory: true
        };
      }
    }

    return null;
  }

  /* =========================================================
     التصدير للتعديل (JSON Export) + المعاينة والمقارنة (Preview & Diff) + التطبيق
     ========================================================= */
  function buildFixBatchExport(groupedItems) {
    const groups = Array.isArray(groupedItems) ? groupedItems : [];
    const items = groups.map((g) => {
      const live = findLiveQuestion(g.gameId, g.categoryId, g.questionId);
      const q = (live && live.question) || g.questionSnapshot || {};
      const isFeud = g.gameId === "audience-challenge" || Array.isArray(q.answers);

      const entry = {
        reportIds: Array.isArray(g.reportIds) ? g.reportIds.slice() : [],
        gameId: g.gameId || "seen-jeem",
        categoryId: (live && live.categoryId) || g.categoryId || "",
        categoryName: (live && live.categoryName) || g.categoryName || "",
        questionId: g.questionId,
        question: String(q.question || "").trim(),
        answer: String(q.answer || "").trim(),
        hint: String(q.hint || "").trim(),
        explanation: String(q.explanation || "").trim(),
        points: Number.isFinite(Number(q.points ?? g.points)) ? Number(q.points ?? g.points) : 200,
        questionImage: String(q.questionImage || q.image || q.imageUrl || "").trim(),
        videoUrl: String(q.videoUrl || (q.videoId ? `https://www.youtube.com/watch?v=${q.videoId}` : "") || "").trim()
      };

      if (q.answerImage) entry.answerImage = String(q.answerImage).trim();
      if (q.audioUrl) entry.audioUrl = String(q.audioUrl).trim();
      if (isFeud) {
        entry.answers = Array.isArray(q.answers)
          ? q.answers.map((a) => ({
              text: String(a.text || "").trim(),
              points: Number(a.points) || 0,
              aliases: Array.isArray(a.aliases) ? a.aliases.slice() : []
            }))
          : [];
      }

      entry._reportMeta = {
        reasons: (g.reasonsList || []).map((rid) => getReasonMeta(rid).label),
        reasonIds: g.reasonsList || [],
        notes: (g.notes || []).map((n) => n.text),
        reportCount: Number(g.reportCount) || (g.reportIds ? g.reportIds.length : 1)
      };

      return entry;
    });

    return {
      schemaVersion: 1,
      exportType: "question_reports_fix_batch",
      exportedAt: new Date().toISOString(),
      count: items.length,
      items
    };
  }

  function downloadJsonFile(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return filename;
  }

  function downloadFixBatchJson(groupedItems) {
    const batch = buildFixBatchExport(groupedItems);
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `taaleelah-reported-questions-${dateStr}.json`;
    downloadJsonFile(batch, filename);
    return { filename, batch };
  }

  function stableValueStr(val) {
    if (val === undefined || val === null) return "";
    if (typeof val === "object") {
      try {
        return JSON.stringify(val);
      } catch (_e) {
        return String(val);
      }
    }
    return String(val).trim();
  }

  function previewFixBatchImport(parsedJson, allReports = []) {
    const rawItems = Array.isArray(parsedJson)
      ? parsedJson
      : parsedJson && Array.isArray(parsedJson.items)
        ? parsedJson.items
        : null;

    if (!rawItems) {
      return {
        ok: false,
        error: "صيغة الملف غير صالحة: يجب أن يحتوي الملف على مصفوفة items أو قائمة أسئلة JSON."
      };
    }

    const reportsById = new Map();
    const reportsByQId = new Map();
    (Array.isArray(allReports) ? allReports : []).forEach((r) => {
      if (!r) return;
      reportsById.set(r.reportId, r);
      if (!reportsByQId.has(r.questionId)) reportsByQId.set(r.questionId, []);
      reportsByQId.get(r.questionId).push(r);
    });

    const changed = [];
    const unchanged = [];
    const invalid = [];

    rawItems.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== "object") {
        invalid.push({ index: idx, questionId: "", reason: "عنصر غير صالح (ليس كائناً)." });
        return;
      }
      const questionId = String(rawItem.questionId || rawItem.id || "").trim();
      if (!questionId) {
        invalid.push({ index: idx, questionId: "", reason: "معرّف السؤال (questionId) مفقود." });
        return;
      }
      const gameId = resolveGameMeta(rawItem.gameId, "").id;
      const categoryId = String(rawItem.categoryId || rawItem.pack || "").trim();
      const live = findLiveQuestion(gameId, categoryId, questionId);

      // مطابقة إضافية مع البلاغات إن لم يُوجد السؤال في البنك المحلي بعد
      const linkedReportsMap = new Map();
      if (Array.isArray(rawItem.reportIds)) {
        rawItem.reportIds.forEach((rid) => {
          const r = reportsById.get(String(rid || "").trim());
          if (r) linkedReportsMap.set(r.reportId, r);
        });
      }
      (reportsByQId.get(questionId) || []).forEach((r) => {
        if (r.status === "pending") linkedReportsMap.set(r.reportId, r);
      });
      const linkedReports = Array.from(linkedReportsMap.values());

      if (!live && linkedReports.length === 0) {
        invalid.push({ index: idx, questionId, reason: "السؤال غير مطابق لأي سؤال في البنك أو البلاغات." });
        return;
      }

      const baseQ = (live && live.question) || (linkedReports[0] && linkedReports[0].questionSnapshot) || {};
      const resolvedCatId = (live && live.categoryId) || categoryId || (linkedReports[0] && linkedReports[0].categoryId) || "";
      const resolvedCatName = (live && live.categoryName) || rawItem.categoryName || (linkedReports[0] && linkedReports[0].categoryName) || resolvedCatId;

      if (!resolvedCatId) {
        invalid.push({ index: idx, questionId, reason: "معرّف الفئة (categoryId) مفقود." });
        return;
      }

      const isFeud = gameId === "audience-challenge" || Array.isArray(rawItem.answers) || Array.isArray(baseQ.answers);
      const nextQuestionText = rawItem.question !== undefined ? String(rawItem.question).trim() : String(baseQ.question || "").trim();
      if (!nextQuestionText) {
        invalid.push({ index: idx, questionId, reason: "نص السؤال فارغ." });
        return;
      }

      if (isFeud) {
        const nextAnswers = Array.isArray(rawItem.answers) ? rawItem.answers : baseQ.answers || [];
        if (nextAnswers.length < 2) {
          invalid.push({ index: idx, questionId, reason: "سؤال تحدي الجمهور يجب أن يحتوي على إجابتين على الأقل." });
          return;
        }
      } else {
        const nextAnsText = rawItem.answer !== undefined ? String(rawItem.answer).trim() : String(baseQ.answer || "").trim();
        if (!nextAnsText) {
          invalid.push({ index: idx, questionId, reason: "الإجابة الصحيحة فارغة." });
          return;
        }
      }

      const editableFields = isFeud
        ? ["question", "answers"]
        : ["question", "answer", "hint", "explanation", "points", "questionImage", "answerImage", "videoUrl", "audioUrl"];

      const changes = [];
      const mergedQ = { ...baseQ, id: questionId, categoryId: resolvedCatId };

      editableFields.forEach((field) => {
        if (rawItem[field] === undefined) return;
        let beforeVal = baseQ[field];
        if (field === "questionImage") beforeVal = baseQ.questionImage || baseQ.image || baseQ.imageUrl || "";
        if (field === "videoUrl") beforeVal = baseQ.videoUrl || (baseQ.videoId ? `https://www.youtube.com/watch?v=${baseQ.videoId}` : "");

        let afterVal = rawItem[field];
        if (field === "points") {
          const pNum = Number(afterVal);
          afterVal = Number.isFinite(pNum) && pNum > 0 ? pNum : Number(baseQ.points) || 200;
        } else if (field === "answers" && Array.isArray(afterVal)) {
          afterVal = afterVal
            .map((a) => ({
              text: String((a && a.text) || "").trim(),
              points: Number(a && a.points) || 0,
              aliases: Array.isArray(a && a.aliases) ? a.aliases.map((x) => String(x || "").trim()).filter(Boolean) : []
            }))
            .filter((a) => a.text);
        } else if (typeof afterVal === "string") {
          afterVal = afterVal.trim();
        }

        if (stableValueStr(beforeVal) !== stableValueStr(afterVal)) {
          changes.push({
            field,
            label: FIELD_LABELS[field] || field,
            before: beforeVal === undefined || beforeVal === null ? "" : beforeVal,
            after: afterVal
          });
        }
        mergedQ[field] = afterVal;
      });

      // تحديث videoId تلقائياً عند تغيير videoUrl
      if (!isFeud && rawItem.videoUrl !== undefined) {
        const ytExtract =
          window.AlMaidanVideoScenePlayer && typeof window.AlMaidanVideoScenePlayer.extractYouTubeId === "function"
            ? window.AlMaidanVideoScenePlayer.extractYouTubeId
            : () => "";
        const vid = ytExtract(mergedQ.videoUrl);
        if (vid) {
          mergedQ.videoId = vid;
          mergedQ.videoType = "youtube";
          mergedQ.visualType = "video";
        } else if (mergedQ.videoUrl) {
          mergedQ.videoType = "mp4";
          mergedQ.visualType = "video";
        }
      }

      const itemSummary = {
        index: idx,
        gameId: isFeud ? "audience-challenge" : gameId,
        categoryId: resolvedCatId,
        categoryName: resolvedCatName,
        questionId,
        isFeud,
        isStaticCategory: Boolean(!live || live.isStaticCategory),
        baseQuestion: baseQ,
        mergedQuestion: mergedQ,
        changes,
        linkedReports
      };

      if (changes.length > 0) {
        changed.push(itemSummary);
      } else {
        unchanged.push(itemSummary);
      }
    });

    return {
      ok: true,
      totalInFile: rawItems.length,
      matchedCount: changed.length + unchanged.length,
      changed,
      unchanged,
      invalid
    };
  }

  async function applySingleQuestionEdit({ gameId, categoryId, questionObj, linkedReports = [] }) {
    const platform = window.AlMaidanPlatform;
    if (!platform || typeof platform.isAdmin !== "function" || !platform.isAdmin()) {
      throw new Error("هذه العملية متاحة لإدارة المنصة فقط.");
    }
    const isFeud = gameId === "audience-challenge" || Array.isArray(questionObj.answers);
    const cid = String(categoryId || questionObj.categoryId || questionObj.pack || "").trim();
    const qid = String(questionObj.id || "").trim();
    if (!cid || !qid) throw new Error("معرّف الفئة والسؤال مطلوبان.");

    if (isFeud) {
      const existingOv =
        typeof platform.getAdminQuestionOverride === "function"
          ? platform.getAdminQuestionOverride(cid) || {}
          : {};
      const nextEdited = { ...(existingOv.edited || {}) };
      nextEdited[qid] = {
        id: qid,
        pack: cid,
        question: String(questionObj.question || "").trim(),
        answers: Array.isArray(questionObj.answers) ? questionObj.answers : []
      };
      await platform.saveAdminQuestionOverride(
        cid,
        {
          gameMode: "family_feud",
          added: Array.isArray(existingOv.added) ? existingOv.added : [],
          edited: nextEdited,
          deleted: existingOv.deleted || {}
        },
        { bumpVersion: true }
      );
    } else {
      await platform.saveAdminPerQuestionOverride(
        {
          ...questionObj,
          id: qid,
          categoryId: cid
        },
        { bumpVersion: true, action: "updated" }
      );
    }

    if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.invalidateBankCache === "function") {
      window.TaaleelahTvRoomSync.invalidateBankCache();
    }

    if (Array.isArray(linkedReports) && linkedReports.length > 0) {
      await updateReportsStatus(linkedReports, "fixed");
    }

    return { ok: true, categoryId: cid, questionId: qid, gameId: isFeud ? "audience-challenge" : gameId };
  }

  async function applyFixBatch(previewResult, { onProgress = null } = {}) {
    if (!previewResult || !previewResult.ok || !Array.isArray(previewResult.changed)) {
      throw new Error("لا توجد معاينة صالحة لتطبيق التعديلات.");
    }
    const platform = window.AlMaidanPlatform;
    if (!platform || typeof platform.isAdmin !== "function" || !platform.isAdmin()) {
      throw new Error("اعتماد التعديلات متاح لإدارة المنصة فقط.");
    }

    const toApply = previewResult.changed;
    const touchedCategories = new Map();
    const reportsToFix = new Map();
    const errors = [];
    let appliedCount = 0;

    for (let i = 0; i < toApply.length; i++) {
      const item = toApply[i];
      if (typeof onProgress === "function") {
        onProgress(i + 1, toApply.length, item);
      }
      try {
        const cid = item.categoryId;
        const qid = item.questionId;
        if (item.isFeud) {
          const existingOv =
            typeof platform.getAdminQuestionOverride === "function"
              ? platform.getAdminQuestionOverride(cid) || {}
              : {};
          const nextEdited = { ...(existingOv.edited || {}) };
          nextEdited[qid] = {
            id: qid,
            pack: cid,
            question: String(item.mergedQuestion.question || "").trim(),
            answers: Array.isArray(item.mergedQuestion.answers) ? item.mergedQuestion.answers : []
          };
          await platform.saveAdminQuestionOverride(
            cid,
            {
              gameMode: "family_feud",
              added: Array.isArray(existingOv.added) ? existingOv.added : [],
              edited: nextEdited,
              deleted: existingOv.deleted || {}
            },
            { bumpVersion: false }
          );
        } else {
          await platform.saveAdminPerQuestionOverride(
            { ...item.mergedQuestion, id: qid, categoryId: cid },
            { bumpVersion: false, action: "updated" }
          );
        }
        appliedCount += 1;
        touchedCategories.set(`${item.gameId}::${cid}`, {
          gameId: item.gameId,
          categoryId: cid,
          categoryName: item.categoryName || cid,
          isStaticCategory: item.isStaticCategory
        });
        (item.linkedReports || []).forEach((r) => {
          if (r && r.reportId) reportsToFix.set(r.reportId, r);
        });
      } catch (err) {
        errors.push({
          questionId: item.questionId,
          message: (err && err.message) || "فشل حفظ التعديل"
        });
      }
    }

    if (appliedCount > 0) {
      if (typeof platform.bumpBankVersion === "function") {
        await platform.bumpBankVersion().catch(() => {});
      }
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        try {
          window.SeenJeemHostBridge.refreshCustomPacks();
        } catch (_e) {}
      }
      if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.invalidateBankCache === "function") {
        window.TaaleelahTvRoomSync.invalidateBankCache();
      }
    }

    const fixedReportsArr = Array.from(reportsToFix.values());
    if (fixedReportsArr.length > 0) {
      await updateReportsStatus(fixedReportsArr, "fixed");
    }

    return {
      ok: errors.length === 0,
      appliedCount,
      fixedReportsCount: fixedReportsArr.length,
      touchedCategories: Array.from(touchedCategories.values()),
      errors
    };
  }

  function downloadUpdatedCategoryJson(categoryId, gameId = "seen-jeem") {
    const cid = String(categoryId || "").trim();
    if (!cid) return null;

    if (gameId === "audience-challenge") {
      const bank = window.SeenJeemFamilyFeudBank;
      const qs = bank && typeof bank.getQuestionsByPack === "function" ? bank.getQuestionsByPack(cid) : [];
      const payload = {
        id: cid,
        gameId: "audience-challenge",
        exportedAt: new Date().toISOString(),
        questions: qs
      };
      return downloadJsonFile(payload, `${cid}.json`);
    }

    let targetCat = null;
    if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function") {
      targetCat = window.SeenJeemHostBridge.getAllCategories().find((c) => c && String(c.id) === cid) || null;
    }
    if (!targetCat) return null;

    const cleanCat = {
      id: targetCat.id,
      name: targetCat.name,
      icon: targetCat.icon,
      color: targetCat.color,
      group: targetCat.group || targetCat.groupId || "",
      description: targetCat.description || "",
      questions: Array.isArray(targetCat.questions) ? targetCat.questions : []
    };
    return downloadJsonFile(cleanCat, `${cid}.json`);
  }

  window.TaaleelahQuestionReports = {
    REPORT_REASONS,
    GAMES_META,
    FIELD_LABELS,
    normalizeReasonId,
    getReasonMeta,
    normalizeStatus,
    resolveGameMeta,
    normalizeArabicSearch,
    hasSubmittedInSession,
    hasAnyReportInSessionForQuestion,
    submitReport,
    loadAllReports,
    updateReportsStatus,
    deleteReports,
    groupReportsByQuestion,
    findLiveQuestion,
    buildFixBatchExport,
    downloadFixBatchJson,
    previewFixBatchImport,
    applySingleQuestionEdit,
    applyFixBatch,
    downloadUpdatedCategoryJson
  };
})();
