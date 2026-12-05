/**
 * مكتبة وسائط اللعبة الدائمة عبر Cloudinary المجاني + Firebase Realtime Database (Spark Plan)
 * - بدون أي اعتماد على Firebase Storage (خطة Spark المجانية 100%)
 * - رفع مباشر للصور ومقاطع الفيديو إلى Cloudinary Unsigned Upload API عبر XMLHttpRequest مع شريط تقدّم حقيقي:
 *   POST https://api.cloudinary.com/v1_1/${cloudName}/auto/upload
 *   FormData: file + upload_preset + folder ("meedan-library/" + categoryId)
 * - ضغط الصور تلقائياً على جهاز العميل إلى WebP (عرض أقصى 1280px وجودة 0.82) قبل الرفع
 * - توليد صورة مصغّرة (Thumbnail) تلقائياً لمقاطع الفيديو من Cloudinary عبر /so_1/ وتحويل الامتداد إلى .jpg
 * - حفظ فهرس المكتبة في Firebase Realtime Database تحت admin/mediaLibrary/{mediaId}
 * - حفظ إعدادات Cloudinary (cloudName, uploadPreset) تحت config/cloudinary في Realtime Database
 * - دمج تلقائي مع الوسائط المحلية داخل المشروع عبر /assets/media/manifest.json
 */
(function () {
  "use strict";

  const RTDB_MEDIA_PATH = "admin/mediaLibrary";
  const RTDB_CLOUDINARY_CONFIG_PATH = "config/cloudinary";
  const LS_CLOUDINARY_CACHE_KEY = "meedan_cloudinary_config_v1";
  const LOCAL_MANIFEST_PATHS = ["/assets/media/manifest.json", "assets/media/manifest.json"];

  const MAX_IMAGE_WIDTH = 1280;
  const IMAGE_WEBP_QUALITY = 0.82;
  const VIDEO_WARN_BYTES = 10 * 1024 * 1024; // 10 MB

  const DEFAULT_CLOUDINARY_CONFIG = Object.freeze({
    cloudName: "YOUR_CLOUD_NAME",
    uploadPreset: "meedan_media"
  });

  let _cachedItems = null;
  let _cachedAt = 0;
  let _cachedCloudinaryCfg = null;
  let _cloudinaryLoadedFromDb = false;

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

  /* ============================================================================
     إدارة إعدادات Cloudinary (config/cloudinary + window.MEEDAN_CLOUDINARY_CONFIG)
     ============================================================================ */
  function sanitizeCloudinaryConfig(raw) {
    const fallbackFile =
      (typeof window !== "undefined" && window.MEEDAN_CLOUDINARY_CONFIG) || DEFAULT_CLOUDINARY_CONFIG;
    const src = raw && typeof raw === "object" ? raw : {};
    const cloudName = String(
      src.cloudName !== undefined ? src.cloudName : fallbackFile.cloudName || DEFAULT_CLOUDINARY_CONFIG.cloudName
    ).trim();
    const uploadPreset = String(
      src.uploadPreset !== undefined
        ? src.uploadPreset
        : fallbackFile.uploadPreset || DEFAULT_CLOUDINARY_CONFIG.uploadPreset
    ).trim();
    return {
      cloudName: cloudName || DEFAULT_CLOUDINARY_CONFIG.cloudName,
      uploadPreset: uploadPreset || DEFAULT_CLOUDINARY_CONFIG.uploadPreset
    };
  }

  function isCloudinaryConfigured(cfg) {
    const clean = sanitizeCloudinaryConfig(cfg || getCloudinaryConfigSync());
    return Boolean(
      clean.cloudName &&
        clean.cloudName !== "YOUR_CLOUD_NAME" &&
        !/\s/.test(clean.cloudName) &&
        clean.uploadPreset &&
        !/\s/.test(clean.uploadPreset)
    );
  }

  function readCachedCloudinaryFromStorage() {
    try {
      const raw = localStorage.getItem(LS_CLOUDINARY_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? sanitizeCloudinaryConfig(parsed) : null;
    } catch (_e) {
      return null;
    }
  }

  function writeCachedCloudinaryToStorage(cfg) {
    try {
      localStorage.setItem(LS_CLOUDINARY_CACHE_KEY, JSON.stringify(sanitizeCloudinaryConfig(cfg)));
    } catch (_e) {}
  }

  function getCloudinaryConfigSync() {
    if (_cachedCloudinaryCfg) return { ..._cachedCloudinaryCfg };
    const fromLs = readCachedCloudinaryFromStorage();
    if (fromLs && isCloudinaryConfigured(fromLs)) {
      _cachedCloudinaryCfg = fromLs;
      return { ...fromLs };
    }
    const fromGlobal = sanitizeCloudinaryConfig(
      typeof window !== "undefined" ? window.MEEDAN_CLOUDINARY_CONFIG : DEFAULT_CLOUDINARY_CONFIG
    );
    return fromGlobal;
  }

  async function loadCloudinaryConfig({ forceRefresh = false } = {}) {
    if (!forceRefresh && _cloudinaryLoadedFromDb && _cachedCloudinaryCfg) {
      return { ..._cachedCloudinaryCfg };
    }
    const p = window.AlMaidanPlatform;
    if (p && typeof p.ensureReady === "function") {
      try {
        const { sdk, db } = await p.ensureReady({ requireAuth: false });
        const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, RTDB_CLOUDINARY_CONFIG_PATH));
        if (snap && snap.exists()) {
          const val = snap.val();
          if (val && typeof val === "object") {
            const clean = sanitizeCloudinaryConfig(val);
            _cachedCloudinaryCfg = clean;
            _cloudinaryLoadedFromDb = true;
            writeCachedCloudinaryToStorage(clean);
            return { ...clean };
          }
        }
      } catch (_err) {
        // Fallback to local cache / window config
      }
    }
    const fallback = getCloudinaryConfigSync();
    _cachedCloudinaryCfg = fallback;
    return { ...fallback };
  }

  async function saveCloudinaryConfig({ cloudName, uploadPreset } = {}) {
    const p = window.AlMaidanPlatform;
    if (!p || typeof p.isAdmin !== "function" || !p.isAdmin()) {
      throw new Error("🔒 تعديل إعدادات Cloudinary متاح لحساب الأدمن فقط.");
    }
    const cleanName = String(cloudName || "").trim();
    const cleanPreset = String(uploadPreset || "").trim();
    if (!cleanName || cleanName === "YOUR_CLOUD_NAME" || /\s/.test(cleanName)) {
      throw new Error("يرجى إدخال Cloud Name صالح من حسابك في Cloudinary (بدون مسافات).");
    }
    if (!cleanPreset || /\s/.test(cleanPreset)) {
      throw new Error("يرجى إدخال Upload Preset صالح (Unsigned) بدون مسافات.");
    }

    const { sdk, db } = await p.ensureReady({ requireAuth: true });
    const payload = {
      cloudName: cleanName,
      uploadPreset: cleanPreset,
      updatedAt: Date.now()
    };
    await sdk.dbMod.set(sdk.dbMod.ref(db, RTDB_CLOUDINARY_CONFIG_PATH), payload);
    _cachedCloudinaryCfg = { cloudName: cleanName, uploadPreset: cleanPreset };
    _cloudinaryLoadedFromDb = true;
    writeCachedCloudinaryToStorage(_cachedCloudinaryCfg);
    return { ..._cachedCloudinaryCfg };
  }

  /* ============================================================================
     توليد الصورة المصغّرة لمقاطع الفيديو تلقائياً عبر Cloudinary (/so_1/...jpg)
     ============================================================================ */
  function buildCloudinaryVideoThumbnailUrl(secureUrl) {
    const raw = String(secureUrl || "").trim();
    if (!raw) return "";
    let out = raw;
    // إدراج لقطة الثانية الأولى (/so_1/) مع تحجيم خفيف بعد /video/upload/
    if (/\/video\/upload\//i.test(out) && !/\/video\/upload\/[^/]*so_/i.test(out)) {
      out = out.replace(/\/video\/upload\//i, "/video/upload/so_1,w_480,c_limit/");
    }
    // تحويل امتداد الفيديو إلى .jpg
    if (/\.(mp4|webm|mov|mkv|ogv|m4v)(\?|#|$)/i.test(out)) {
      out = out.replace(/\.(mp4|webm|mov|mkv|ogv|m4v)(\?|#|$)/i, ".jpg$2");
    } else if (/^https?:\/\/res\.cloudinary\.com\//i.test(out) && !/\.jpg(\?|#|$)/i.test(out)) {
      out = out.replace(/(\?|#|$)/, ".jpg$1");
    }
    return out;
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
   * الرفع المباشر إلى Cloudinary عبر XMLHttpRequest مع شريط تقدّم حقيقي
   */
  function uploadToCloudinaryXHR({ cloudName, uploadPreset, file, fileName, folder, onProgress }) {
    return new Promise((resolve, reject) => {
      const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`;
      const formData = new FormData();
      if (fileName) {
        formData.append("file", file, fileName);
      } else {
        formData.append("file", file);
      }
      formData.append("upload_preset", uploadPreset);
      if (folder) {
        formData.append("folder", folder);
      }

      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);

      xhr.upload.onprogress = (ev) => {
        if (!ev || !ev.lengthComputable) return;
        const ratio = ev.total > 0 ? ev.loaded / ev.total : 0;
        if (typeof onProgress === "function") {
          onProgress({
            loaded: ev.loaded,
            total: ev.total,
            ratio
          });
        }
      };

      xhr.onerror = () => {
        reject(new Error("❌ فشل الاتصال بخادم Cloudinary — تحقّق من الاتصال بالإنترنت ومن صحة Cloud Name."));
      };

      xhr.onabort = () => {
        reject(new Error("تم إلغاء عملية الرفع إلى Cloudinary."));
      };

      xhr.onload = () => {
        let parsed = null;
        try {
          parsed = JSON.parse(xhr.responseText || "{}");
        } catch (_e) {
          parsed = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && parsed && parsed.secure_url) {
          resolve(parsed);
          return;
        }
        const rawErr =
          (parsed && parsed.error && parsed.error.message) ||
          `HTTP ${xhr.status || "Error"}`;
        if (/preset/i.test(rawErr)) {
          reject(
            new Error(
              `❌ تعذّر الرفع إلى Cloudinary: تأكد من إنشاء Unsigned Upload Preset باسم «${uploadPreset}» داخل Cloudinary Settings → Upload (${rawErr}).`
            )
          );
        } else if (/cloud_name|invalid cloud/i.test(rawErr) || xhr.status === 401 || xhr.status === 404) {
          reject(
            new Error(
              `❌ تعذّر الرفع إلى Cloudinary: تحقّق من صحة Cloud Name («${cloudName}») وإعدادات Upload Preset (${rawErr}).`
            )
          );
        } else {
          reject(new Error(`❌ فشل الرفع إلى Cloudinary: ${rawErr}`));
        }
      };

      xhr.send(formData);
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
              publicId: "",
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
          const type = it.type === "video" ? "video" : "image";
          const url = String(it.url).trim();
          const thumb =
            String(it.thumbnailUrl || "").trim() ||
            (type === "video" ? buildCloudinaryVideoThumbnailUrl(url) : url);
          return {
            id: String(it.id || key).trim(),
            title: String(it.title || "وسيط بدون عنوان").trim(),
            type,
            categoryId: String(it.categoryId || "general").trim(),
            url,
            publicId: String(it.publicId || "").trim(),
            thumbnailUrl: thumb,
            sizeBytes: Number(it.sizeBytes) || 0,
            durationSec: Number(it.durationSec) || 0,
            tags: parseTags(it.tags),
            createdAt: Number(it.createdAt) || 0,
            source: "cloudinary"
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
    const [cloudItems, localItems] = await Promise.all([
      fetchFirebaseMediaItems(),
      fetchLocalManifestItems()
    ]);
    const seen = new Set();
    const merged = [];
    [...cloudItems, ...localItems].forEach((item) => {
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
   * رفع صورة أو مقطع فيديو إلى Cloudinary ثم حفظ الفهرس في Firebase Realtime Database (admin/mediaLibrary/{mediaId})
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

    const cloudCfg = await loadCloudinaryConfig();
    if (!isCloudinaryConfigured(cloudCfg)) {
      throw new Error(
        "⚙️ يرجى ضبط إعدادات Cloudinary أولاً (Cloud Name و Upload Preset) من قسم «⚙️ إعدادات Cloudinary» أعلى تبويب مكتبة الوسائط."
      );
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
    const folder = `meedan-library/${safeCat}`;

    let uploadBlob = file;
    let uploadFileName = file.name || `${timestamp}_${baseName}`;
    let fallbackBytes = Number(file.size) || 0;

    if (mediaType === "image") {
      reportProgress(8, "🗜️ جاري ضغط الصورة تلقائياً إلى WebP (1280px)...");
      const compressed = await compressImageToWebp(file, {
        maxWidth: MAX_IMAGE_WIDTH,
        quality: IMAGE_WEBP_QUALITY
      });
      uploadBlob = compressed.blob;
      uploadFileName = `${timestamp}_${baseName}.${compressed.ext}`;
      fallbackBytes = compressed.sizeBytes;
    } else {
      const lowerName = String(file.name || "").toLowerCase();
      const ext = lowerName.endsWith(".webm") ? "webm" : "mp4";
      uploadFileName = `${timestamp}_${baseName}.${ext}`;
    }

    reportProgress(
      14,
      mediaType === "video"
        ? "☁️ جاري رفع الفيديو إلى Cloudinary CDN..."
        : "☁️ جاري رفع الصورة إلى Cloudinary CDN..."
    );

    const cloudRes = await uploadToCloudinaryXHR({
      cloudName: cloudCfg.cloudName,
      uploadPreset: cloudCfg.uploadPreset,
      file: uploadBlob,
      fileName: uploadFileName,
      folder,
      onProgress: ({ loaded, total, ratio }) => {
        const mapped = 14 + ratio * 78;
        reportProgress(
          mapped,
          `☁️ جاري الرفع إلى Cloudinary... ${Math.round(ratio * 100)}% (${formatBytes(loaded)} / ${formatBytes(total)})`
        );
      }
    });

    const secureUrl = String(cloudRes.secure_url || "").trim();
    const publicId = String(cloudRes.public_id || "").trim();
    const sizeBytes = Number(cloudRes.bytes) || fallbackBytes;
    const durationSec =
      mediaType === "video" && Number.isFinite(Number(cloudRes.duration))
        ? Math.round(Number(cloudRes.duration) * 10) / 10
        : 0;
    const thumbnailUrl =
      mediaType === "video" ? buildCloudinaryVideoThumbnailUrl(secureUrl) : secureUrl;

    reportProgress(95, "💾 جاري حفظ الفهرس في Firebase Realtime Database...");

    const { sdk, db } = await p.ensureReady({ requireAuth: true });
    const record = {
      id: mediaId,
      title: cleanTitle,
      type: mediaType,
      categoryId: safeCat,
      url: secureUrl,
      publicId,
      thumbnailUrl,
      sizeBytes,
      durationSec,
      tags: cleanTags,
      createdAt: timestamp
    };

    await sdk.dbMod.set(sdk.dbMod.ref(db, `${RTDB_MEDIA_PATH}/${mediaId}`), record);

    const fullItem = { ...record, source: "cloudinary" };
    if (Array.isArray(_cachedItems)) {
      _cachedItems = [fullItem, ..._cachedItems.filter((x) => x.id !== mediaId)];
      _cachedAt = Date.now();
    }

    reportProgress(100, "✅ تم الرفع عبر Cloudinary وحفظ الفهرس بنجاح!");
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
   * حذف عنصر من فهرس مكتبة الوسائط في Firebase Realtime Database (admin/mediaLibrary/{mediaId})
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

    const { sdk, db } = await p.ensureReady({ requireAuth: true });
    await sdk.dbMod.remove(sdk.dbMod.ref(db, `${RTDB_MEDIA_PATH}/${mediaItem.id}`));

    if (Array.isArray(_cachedItems)) {
      _cachedItems = _cachedItems.filter((x) => x.id !== mediaItem.id);
    }

    return { ok: true, id: mediaItem.id };
  }

  window.AlMaidanMediaLibrary = {
    DEFAULT_CLOUDINARY_CONFIG,
    VIDEO_WARN_BYTES,
    MAX_IMAGE_WIDTH,
    IMAGE_WEBP_QUALITY,
    formatBytes,
    formatDuration,
    detectMediaType,
    isOversizedVideo,
    parseTags,
    sanitizeCloudinaryConfig,
    isCloudinaryConfigured,
    getCloudinaryConfigSync,
    loadCloudinaryConfig,
    saveCloudinaryConfig,
    buildCloudinaryVideoThumbnailUrl,
    compressImageToWebp,
    uploadToCloudinaryXHR,
    listMedia,
    invalidateCache,
    uploadMedia,
    deleteMedia,
    findMediaUsages
  };
})();
