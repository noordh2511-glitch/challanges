/**
 * مكتبة وسائط اللعبة الدائمة (Game Media Library Service — منصة تعليلة / ميدان)
 * - ترفع الصور ومقاطع الفيديو إلى Firebase Storage وتفهرسها في Realtime Database تحت admin/mediaLibrary/{mediaId}
 * - مسارات التخزين المعتمدة:
 *   • الصور:      mediaLibrary/images/{categoryId}/{timestamp}_{filename}
 *   • الفيديوهات: mediaLibrary/videos/{categoryId}/{timestamp}_{filename}
 * - معالجة ذكية على جهاز الأدمن قبل الرفع:
 *   • ضغط الصور تلقائياً إلى WebP (عرض أقصى 1280px وجودة 0.82)
 *   • استخراج صورة مصغّرة (Thumbnail) ومدة الفيديو تلقائياً من أول ثانية في الفيديو (MP4 / WebM)
 *   • تنبيه لطيف إذا تجاوز حجم الفيديو 10MB + شريط تقدّم حقيقي عبر uploadBytesResumable
 * - دمج تلقائي مع الوسائط المحلية داخل المشروع عبر /assets/media/manifest.json
 */
(function () {
  "use strict";

  const RTDB_MEDIA_PATH = "admin/mediaLibrary";
  const LOCAL_MANIFEST_PATHS = ["/assets/media/manifest.json", "assets/media/manifest.json"];
  const MAX_IMAGE_WIDTH = 1280;
  const IMAGE_WEBP_QUALITY = 0.82;
  const THUMB_MAX_WIDTH = 480;
  const VIDEO_WARN_BYTES = 10 * 1024 * 1024; // 10 MB

  let _cachedItems = null;
  let _cachedAt = 0;

  function sanitizePathSegment(raw, fallback = "general") {
    const cleaned = String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    return cleaned || fallback;
  }

  function sanitizeFileBaseName(rawName, fallback = "media") {
    const noExt = String(rawName || "")
      .trim()
      .replace(/\.[^.]+$/, "");
    const ascii = noExt
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 44);
    return ascii || fallback;
  }

  function makeMediaId(type) {
    const prefix = type === "video" ? "vid" : "img";
    return `ml_${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return "0 KB";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function detectMediaType(file) {
    if (!file) return null;
    const mime = String(file.type || "").toLowerCase();
    const name = String(file.name || "").toLowerCase();
    if (mime.startsWith("video/") || /\.(mp4|webm)$/i.test(name)) {
      return "video";
    }
    if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(name)) {
      return "image";
    }
    return null;
  }

  function isOversizedVideo(file) {
    if (!file) return false;
    return detectMediaType(file) === "video" && Number(file.size || 0) > VIDEO_WARN_BYTES;
  }

  function parseTags(rawTags) {
    if (Array.isArray(rawTags)) {
      return rawTags.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 12);
    }
    return String(rawTags || "")
      .split(/[,،#]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
  }

  /**
   * ضغط الصورة تلقائياً قبل الرفع إلى صيغة WebP (عرض أقصى 1280px وجودة 0.82)
   */
  function compressImageToWebp(file, { maxWidth = MAX_IMAGE_WIDTH, quality = IMAGE_WEBP_QUALITY } = {}) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error("يرجى اختيار ملف صورة صالح."));
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("تعذّر قراءة ملف الصورة المختار."));
      };
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width || maxWidth;
          const origH = img.naturalHeight || img.height || maxWidth;
          let targetW = origW;
          let targetH = origH;
          if (origW > maxWidth) {
            targetW = maxWidth;
            targetH = Math.max(1, Math.round((origH * maxWidth) / origW));
          }

          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("Canvas غير مدعوم في هذا المتصفح."));
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const finish = (blob, ext, contentType) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              reject(new Error("تعذّر ضغط الصورة قبل الرفع."));
              return;
            }
            resolve({
              blob,
              ext,
              contentType,
              width: targetW,
              height: targetH,
              sizeBytes: blob.size
            });
          };

          if (typeof canvas.toBlob === "function") {
            canvas.toBlob(
              (webpBlob) => {
                if (webpBlob && webpBlob.type === "image/webp") {
                  finish(webpBlob, "webp", "image/webp");
                } else {
                  canvas.toBlob(
                    (jpgBlob) => finish(jpgBlob, "jpg", "image/jpeg"),
                    "image/jpeg",
                    quality
                  );
                }
              },
              "image/webp",
              quality
            );
          } else {
            const dataUrl = canvas.toDataURL("image/webp", quality);
            const isWebp = dataUrl.startsWith("data:image/webp");
            const fallbackUrl = isWebp ? dataUrl : canvas.toDataURL("image/jpeg", quality);
            const arr = fallbackUrl.split(",");
            const bstr = atob(arr[1] || "");
            let n = bstr.length;
            const u8 = new Uint8Array(n);
            while (n--) u8[n] = bstr.charCodeAt(n);
            const mime = isWebp ? "image/webp" : "image/jpeg";
            finish(new Blob([u8], { type: mime }), isWebp ? "webp" : "jpg", mime);
          }
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.src = objectUrl;
    });
  }

  /**
   * استخراج مدة الفيديو وصورة مصغّرة (Thumbnail) تلقائياً من أول ثانية في الفيديو
   */
  function extractVideoMetadataAndThumbnail(file) {
    return new Promise((resolve) => {
      const fallback = { durationSec: 0, width: 0, height: 0, thumbBlob: null, thumbDataUrl: "" };
      if (!file || typeof document === "undefined") {
        resolve(fallback);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.crossOrigin = "anonymous";

      let settled = false;
      const cleanup = () => {
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch (_e) {}
        URL.revokeObjectURL(objectUrl);
      };
      const done = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        cleanup();
        resolve(result);
      };

      const timeoutId = setTimeout(() => done(fallback), 8000);

      video.onerror = () => done(fallback);

      video.onloadedmetadata = () => {
        const dur = Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : 0;
        const seekTarget = dur > 0 ? Math.min(1, Math.max(0.1, dur * 0.2)) : 0.2;
        try {
          video.currentTime = seekTarget;
        } catch (_e) {
          done({ ...fallback, durationSec: dur, width: video.videoWidth || 0, height: video.videoHeight || 0 });
        }
      };

      video.onseeked = () => {
        const dur = Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : 0;
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 360;
        try {
          const scale = vw > THUMB_MAX_WIDTH ? THUMB_MAX_WIDTH / vw : 1;
          const tw = Math.max(1, Math.round(vw * scale));
          const th = Math.max(1, Math.round(vh * scale));
          const canvas = document.createElement("canvas");
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            done({ ...fallback, durationSec: dur, width: vw, height: vh });
            return;
          }
          ctx.drawImage(video, 0, 0, tw, th);
          let thumbDataUrl = "";
          try {
            thumbDataUrl = canvas.toDataURL("image/webp", 0.72);
            if (!thumbDataUrl.startsWith("data:image/webp")) {
              thumbDataUrl = canvas.toDataURL("image/jpeg", 0.72);
            }
          } catch (_e) {}

          if (typeof canvas.toBlob === "function") {
            canvas.toBlob(
              (blob) => {
                done({
                  durationSec: dur,
                  width: vw,
                  height: vh,
                  thumbBlob: blob || null,
                  thumbDataUrl
                });
              },
              "image/webp",
              0.76
            );
          } else {
            done({ durationSec: dur, width: vw, height: vh, thumbBlob: null, thumbDataUrl });
          }
        } catch (_e) {
          done({ ...fallback, durationSec: dur, width: vw, height: vh });
        }
      };

      video.src = objectUrl;
    });
  }

  async function fetchLocalManifestItems() {
    for (let i = 0; i < LOCAL_MANIFEST_PATHS.length; i++) {
      try {
        const res = await fetch(`${LOCAL_MANIFEST_PATHS[i]}?t=${Date.now()}`, { cache: "no-cache" });
        if (!res.ok) continue;
        const json = await res.json();
        const rawItems = Array.isArray(json) ? json : Array.isArray(json && json.items) ? json.items : [];
        return rawItems
          .filter((it) => it && typeof it === "object" && typeof it.url === "string" && it.url.trim())
          .map((it, idx) => {
            const url = String(it.url).trim();
            const inferredType =
              it.type === "video" || /\.(mp4|webm)(\?|#|$)/i.test(url) ? "video" : "image";
            return {
              id: String(it.id || `local_media_${idx + 1}`).trim(),
              title: String(it.title || it.name || url.split("/").pop() || `ملف محلي #${idx + 1}`).trim(),
              type: inferredType,
              categoryId: String(it.categoryId || "general").trim(),
              url,
              storagePath: "",
              thumbnailUrl: String(it.thumbnailUrl || (inferredType === "image" ? url : "")).trim(),
              sizeBytes: Number(it.sizeBytes) || 0,
              durationSec: Number(it.durationSec) || 0,
              tags: parseTags(it.tags),
              createdAt: Number(it.createdAt) || 0,
              source: "local"
            };
          });
      } catch (_err) {
        // جرّب المسار التالي
      }
    }
    return [];
  }

  async function fetchFirebaseMediaItems() {
    const p = window.AlMaidanPlatform;
    if (!p || typeof p.ensureReady !== "function") return [];
    try {
      const { sdk, db } = await p.ensureReady({ requireAuth: false });
      const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, RTDB_MEDIA_PATH));
      const val = snap && snap.exists() ? snap.val() : null;
      if (!val || typeof val !== "object") return [];
      return Object.keys(val)
        .map((key) => {
          const it = val[key];
          if (!it || typeof it !== "object" || !it.url) return null;
          return {
            id: String(it.id || key).trim(),
            title: String(it.title || "وسيط بدون عنوان").trim(),
            type: it.type === "video" ? "video" : "image",
            categoryId: String(it.categoryId || "general").trim(),
            url: String(it.url).trim(),
            storagePath: String(it.storagePath || "").trim(),
            thumbnailUrl: String(it.thumbnailUrl || (it.type === "image" ? it.url : "")).trim(),
            thumbnailStoragePath: String(it.thumbnailStoragePath || "").trim(),
            sizeBytes: Number(it.sizeBytes) || 0,
            durationSec: Number(it.durationSec) || 0,
            tags: parseTags(it.tags),
            createdAt: Number(it.createdAt) || 0,
            source: "firebase"
          };
        })
        .filter(Boolean);
    } catch (_err) {
      return [];
    }
  }

  async function listMedia({ forceRefresh = false } = {}) {
    if (!forceRefresh && Array.isArray(_cachedItems) && Date.now() - _cachedAt < 20000) {
      return _cachedItems.slice();
    }
    const [fbItems, localItems] = await Promise.all([
      fetchFirebaseMediaItems(),
      fetchLocalManifestItems()
    ]);
    const seen = new Set();
    const merged = [];
    [...fbItems, ...localItems].forEach((item) => {
      if (!item || !item.id || seen.has(item.id)) return;
      seen.add(item.id);
      merged.push(item);
    });
    merged.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    _cachedItems = merged;
    _cachedAt = Date.now();
    return merged.slice();
  }

  function invalidateCache() {
    _cachedItems = null;
    _cachedAt = 0;
  }

  /**
   * رفع صورة أو مقطع فيديو إلى Firebase Storage وفهرسته في admin/mediaLibrary/{mediaId}
   */
  async function uploadMedia({ file, title = "", categoryId = "general", tags = "", onProgress = null } = {}) {
    const p = window.AlMaidanPlatform;
    if (!p || typeof p.isAdmin !== "function" || !p.isAdmin()) {
      throw new Error("🔒 الرفع إلى مكتبة الوسائط متاح لحساب الأدمن فقط.");
    }
    if (!file) {
      throw new Error("يرجى اختيار ملف صورة أو فيديو للرفع.");
    }

    const mediaType = detectMediaType(file);
    if (!mediaType) {
      throw new Error("صيغة الملف غير مدعومة. الصيغ المدعومة: صور (PNG/JPG/WebP) وفيديو (MP4/WebM).");
    }

    const reportProgress = (pct, label) => {
      if (typeof onProgress === "function") {
        onProgress({
          percent: Math.min(100, Math.max(0, Math.round(pct))),
          label: label || ""
        });
      }
    };

    const safeCat = sanitizePathSegment(categoryId, "general");
    const baseName = sanitizeFileBaseName(file.name, mediaType === "video" ? "clip" : "image");
    const timestamp = Date.now();
    const mediaId = makeMediaId(mediaType);
    const cleanTitle =
      String(title || "").trim() ||
      String(file.name || "")
        .replace(/\.[^.]+$/, "")
        .trim() ||
      (mediaType === "video" ? "مقطع مشهد" : "صورة سؤال");
    const cleanTags = parseTags(tags);

    const { sdk, db, storageMod, storage } = await p.ensureStorageReady({ requireAuth: true });

    let uploadBlob = file;
    let storagePath = "";
    let contentType = file.type || (mediaType === "video" ? "video/mp4" : "image/webp");
    let sizeBytes = Number(file.size) || 0;
    let durationSec = 0;
    let thumbBlob = null;
    let thumbDataUrl = "";

    if (mediaType === "image") {
      reportProgress(8, "🗜️ جاري ضغط الصورة تلقائياً إلى WebP (1280px)...");
      const compressed = await compressImageToWebp(file, {
        maxWidth: MAX_IMAGE_WIDTH,
        quality: IMAGE_WEBP_QUALITY
      });
      uploadBlob = compressed.blob;
      contentType = compressed.contentType;
      sizeBytes = compressed.sizeBytes;
      storagePath = `mediaLibrary/images/${safeCat}/${timestamp}_${baseName}.${compressed.ext}`;
    } else {
      const lowerName = String(file.name || "").toLowerCase();
      const ext = lowerName.endsWith(".webm") || contentType.includes("webm") ? "webm" : "mp4";
      contentType = ext === "webm" ? "video/webm" : "video/mp4";
      storagePath = `mediaLibrary/videos/${safeCat}/${timestamp}_${baseName}.${ext}`;

      reportProgress(5, "🎞️ جاري استخراج الصورة المصغّرة ومدة المقطع...");
      const meta = await extractVideoMetadataAndThumbnail(file);
      durationSec = meta.durationSec || 0;
      thumbBlob = meta.thumbBlob || null;
      thumbDataUrl = meta.thumbDataUrl || "";
    }

    reportProgress(12, mediaType === "video" ? "⬆️ جاري رفع الفيديو إلى Firebase Storage..." : "⬆️ جاري رفع الصورة إلى Firebase Storage...");

    const fileRef = storageMod.ref(storage, storagePath);
    const uploadTask = storageMod.uploadBytesResumable(fileRef, uploadBlob, {
      contentType,
      cacheControl: "public, max-age=31536000"
    });

    await new Promise((resolve, reject) => {
      uploadTask.on(
        "state_changed",
        (snapshot) => {
          const total = snapshot.totalBytes || sizeBytes || 1;
          const ratio = snapshot.bytesTransferred / total;
          const mapped = mediaType === "video" ? 12 + ratio * 76 : 15 + ratio * 75;
          reportProgress(
            mapped,
            `⬆️ جاري الرفع... ${Math.round(ratio * 100)}% (${formatBytes(snapshot.bytesTransferred)} / ${formatBytes(total)})`
          );
        },
        (err) => {
          const code = String((err && err.code) || "");
          if (code.includes("unauthorized") || code.includes("permission")) {
            reject(
              new Error(
                "❌ تم رفض الرفع من Firebase Storage (unauthorized): تأكد من نشر ملف storage.rules وتسجيل الدخول بحساب الأدمن."
              )
            );
          } else {
            reject(new Error(`❌ فشل رفع الملف إلى Firebase Storage: ${(err && err.message) || "خطأ غير متوقع"}`));
          }
        },
        () => resolve()
      );
    });

    const downloadUrl = await storageMod.getDownloadURL(fileRef);

    let thumbnailUrl = mediaType === "image" ? downloadUrl : "";
    let thumbnailStoragePath = "";

    if (mediaType === "video" && thumbBlob) {
      try {
        reportProgress(91, "🖼️ جاري حفظ الصورة المصغّرة للفيديو...");
        thumbnailStoragePath = `mediaLibrary/videos/${safeCat}/${timestamp}_${baseName}_thumb.webp`;
        const thumbRef = storageMod.ref(storage, thumbnailStoragePath);
        await storageMod.uploadBytesResumable(thumbRef, thumbBlob, {
          contentType: thumbBlob.type || "image/webp",
          cacheControl: "public, max-age=31536000"
        });
        thumbnailUrl = await storageMod.getDownloadURL(thumbRef);
      } catch (_thumbErr) {
        thumbnailStoragePath = "";
        thumbnailUrl = thumbDataUrl || "";
      }
    } else if (mediaType === "video" && thumbDataUrl) {
      thumbnailUrl = thumbDataUrl;
    }

    reportProgress(96, "💾 جاري حفظ الفهرس في قاعدة البيانات...");

    const record = {
      id: mediaId,
      title: cleanTitle,
      type: mediaType,
      categoryId: safeCat,
      url: downloadUrl,
      storagePath,
      thumbnailUrl,
      thumbnailStoragePath,
      sizeBytes,
      durationSec,
      tags: cleanTags,
      createdAt: timestamp
    };

    await sdk.dbMod.set(sdk.dbMod.ref(db, `${RTDB_MEDIA_PATH}/${mediaId}`), record);

    const fullItem = { ...record, source: "firebase" };
    if (Array.isArray(_cachedItems)) {
      _cachedItems = [fullItem, ..._cachedItems.filter((x) => x.id !== mediaId)];
      _cachedAt = Date.now();
    }

    reportProgress(100, "✅ تم الرفع والحفظ في مكتبة اللعبة بنجاح!");
    return fullItem;
  }

  /**
   * فحص ما إذا كان الملف مستخدماً حالياً في أي سؤال داخل البنك أو التعديلات الحية
   */
  function findMediaUsages(mediaItem) {
    if (!mediaItem) return [];
    const targetId = String(mediaItem.id || "").trim();
    const targetUrl = String(mediaItem.url || "").trim();
    if (!targetId && !targetUrl) return [];

    const usages = [];
    const seen = new Set();

    const checkQuestion = (q, catId, catName) => {
      if (!q || typeof q !== "object") return;
      const qid = String(q.id || "").trim();
      const matched =
        (targetId && String(q.mediaId || "").trim() === targetId) ||
        (targetUrl &&
          (String(q.videoUrl || "").trim() === targetUrl ||
            String(q.questionImage || "").trim() === targetUrl ||
            String(q.answerImage || "").trim() === targetUrl ||
            (Array.isArray(q.images) && q.images.some((u) => String(u || "").trim() === targetUrl))));
      if (matched) {
        const key = `${catId}|${qid || q.question}`;
        if (!seen.has(key)) {
          seen.add(key);
          usages.push({
            categoryId: catId || "",
            categoryName: catName || catId || "",
            questionId: qid,
            questionText: String(q.question || "").slice(0, 90)
          });
        }
      }
    };

    const bridge = window.SeenJeemHostBridge;
    const allCats = bridge && typeof bridge.getAllCategories === "function" ? bridge.getAllCategories() : [];
    allCats.forEach((cat) => {
      if (!cat || !Array.isArray(cat.questions)) return;
      cat.questions.forEach((q) => checkQuestion(q, cat.id, cat.name));
    });

    const p = window.AlMaidanPlatform;
    if (p && typeof p.getPerQuestionOverridesList === "function") {
      p.getPerQuestionOverridesList().forEach((pq) => {
        if (pq && pq.deleted !== true) checkQuestion(pq, pq.categoryId, pq.categoryId);
      });
    }

    return usages;
  }

  /**
   * حذف ملف من Firebase Storage وقاعدة البيانات معاً
   */
  async function deleteMedia(mediaItem) {
    const p = window.AlMaidanPlatform;
    if (!p || typeof p.isAdmin !== "function" || !p.isAdmin()) {
      throw new Error("🔒 حذف الوسائط متاح لحساب الأدمن فقط.");
    }
    if (!mediaItem || !mediaItem.id) {
      throw new Error("معرّف الملف غير صالح.");
    }
    if (mediaItem.source === "local") {
      throw new Error("هذا الملف محلي ضمن مجلد المشروع (/assets/media/) ولا يمكن حذفه من السحابة.");
    }

    const { sdk, db, storageMod, storage } = await p.ensureStorageReady({ requireAuth: true });

    const safeDeleteStorage = async (path) => {
      if (!path) return;
      try {
        await storageMod.deleteObject(storageMod.ref(storage, path));
      } catch (err) {
        const code = String((err && err.code) || "");
        if (!code.includes("object-not-found")) {
          throw err;
        }
      }
    };

    await safeDeleteStorage(mediaItem.storagePath);
    if (mediaItem.thumbnailStoragePath) {
      await safeDeleteStorage(mediaItem.thumbnailStoragePath).catch(() => {});
    }

    await sdk.dbMod.remove(sdk.dbMod.ref(db, `${RTDB_MEDIA_PATH}/${mediaItem.id}`));

    if (Array.isArray(_cachedItems)) {
      _cachedItems = _cachedItems.filter((x) => x.id !== mediaItem.id);
    }

    return { ok: true, id: mediaItem.id };
  }

  window.AlMaidanMediaLibrary = {
    VIDEO_WARN_BYTES,
    MAX_IMAGE_WIDTH,
    IMAGE_WEBP_QUALITY,
    formatBytes,
    formatDuration,
    detectMediaType,
    isOversizedVideo,
    parseTags,
    compressImageToWebp,
    extractVideoMetadataAndThumbnail,
    listMedia,
    invalidateCache,
    uploadMedia,
    deleteMedia,
    findMediaUsages
  };
})();
