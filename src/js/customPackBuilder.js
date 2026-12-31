/**
 * صانع الفئات الخاصة البصري والصوتي (Custom Pack Builder — Pack 12)
 * - يدعم إنشاء وتعديل فئات خاصة مع جميع أنواع الأسئلة:
 *   normal | blur | zoom | memory | differences (أوجد الفروقات) | audio (تحدي صوتي) | multi-image
 * - يدعم حقل answerImage اختياري لكل أنواع الأسئلة (رفع مضغوط عبر compressImageFile أو رابط + معاينة + حذف)
 * - يدعم رفع ملفات صوتية (≤ 2MB DataURL) أو لصق رابط مباشر مع audioStart/audioEnd وزر «▶️ اختبار المقطع»
 * - يدعم تصدير/استيراد الفئات المنفردة (JSON) والاندماج الكامل مع IndexedDB و backupManager.js
 */
(function () {
  "use strict";

  const GENERATE_AI_CATEGORY_ENDPOINT =
    "https://europe-west1-seen-jeem-ad984.cloudfunctions.net/generateAiCategory";

  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderIcon(name, className = "cpb-ui-icon") {
    if (window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function") {
      return window.TaaleelahIcons.getIcon(name, className);
    }
    return "";
  }

  function makeQuestionDraft() {
    return {
      id: `cq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      points: 200,
      visualType: "normal",
      question: "",
      answer: "",
      hint: "",
      explanation: "",
      questionImage: "",
      answerImage: "",
      differencesCount: 5,
      blurLevel: 18,
      zoomLevel: 3.8,
      zoomOrigin: "center",
      memorySeconds: 10,
      audioUrl: "",
      audioStart: "",
      audioEnd: ""
    };
  }

  function makePackDraft() {
    return {
      id: `custom_${Date.now().toString(36)}`,
      name: "",
      icon: "✨",
      color: "#06b6d4",
      description: "",
      group: "general",
      questions: []
    };
  }

  class CustomPackBuilder {
    constructor() {
      this.modalEl = null;
      this.bodyEl = null;
      this.isOpenFlag = false;
      this.view = "list"; // "list" | "editor" | "ai"
      this.packs = [];
      this.draftPack = makePackDraft();
      this.draftQ = makeQuestionDraft();
      this.editingQuestionIdx = -1;
      this.previewPlayer = null;
      this.previewPlaying = false;
      this.feedback = { type: "", text: "" };
      this.aiState = {
        gameMode: "jeopardy",
        actionType: "new",
        categoryName: "",
        targetCategoryId: "",
        count: 20,
        rawJson: "",
        validation: null,
        submitForPublic: true,
        saving: false,
        generating: false,
        usage: null,
        manualOpen: false
      };
    }

    init() {
      this.modalEl = document.getElementById("custom-pack-builder-modal");
      this.bodyEl = document.getElementById("custom-pack-builder-body");
      document.getElementById("btn-close-custom-pack-builder")?.addEventListener("click", () => this.close());
      if (this.modalEl) {
        this.modalEl.addEventListener("click", (e) => {
          if (e.target === this.modalEl) this.close();
        });
      }
    }

    _toast(msg, kind = "info") {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
        window.SeenJeemHostBridge.showToast(msg, kind);
      }
    }

    _stopPreviewAudio() {
      if (this.previewPlayer) {
        try {
          this.previewPlayer.stop();
        } catch (_err) {}
      }
      this.previewPlaying = false;
    }

    async open(editPackId = null) {
      if (!this.modalEl) this.init();
      if (!this.modalEl) return;
      const store = window.SeenJeemCustomPacksStore;
      this.packs = store ? await store.getAll() : [];
      this.feedback = { type: "", text: "" };
      if (editPackId) {
        const found = this.packs.find((p) => p.id === editPackId);
        if (found) {
          this.draftPack = JSON.parse(JSON.stringify(found));
          this.draftQ = makeQuestionDraft();
          this.editingQuestionIdx = -1;
          this.view = "editor";
        } else {
          this.view = "list";
        }
      } else {
        this.view = "list";
      }
      this.isOpenFlag = true;
      this.modalEl.classList.add("open");
      this.modalEl.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      this._render();
    }

    close() {
      this._stopPreviewAudio();
      this.isOpenFlag = false;
      if (this.modalEl) {
        this.modalEl.classList.remove("open");
        this.modalEl.setAttribute("aria-hidden", "true");
      }
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) document.body.style.overflow = "";
    }

    _notifyAppPacksChanged() {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        window.SeenJeemHostBridge.refreshCustomPacks();
      }
    }

    _setFeedback(type, text) {
      this.feedback = { type, text };
      const box = this.bodyEl && this.bodyEl.querySelector("#cpb-feedback-box");
      if (box) {
        box.hidden = !text;
        box.className = `bank-feedback-box ${type ? `is-${type}` : ""}`;
        box.textContent = text;
      }
    }

    _render() {
      if (!this.bodyEl) return;
      if (this.view === "list") {
        this._renderListView();
      } else if (this.view === "ai") {
        this._renderAiStudioView();
      } else {
        this._renderEditorView();
      }
    }

    _renderListView() {
      const studio = window.AlMaidanAICategoryStudio;
      const aiCats =
        studio && studio.manager && typeof studio.manager.getPrivateCategories === "function"
          ? studio.manager.getPrivateCategories()
          : [];

      const aiCatsHtml =
        aiCats.length === 0
          ? ""
          : `
            <div class="cpb-section-head" style="margin-top:14px;">
              <strong>🤖 فئاتي المولّدة بالذكاء الاصطناعي (${aiCats.length})</strong>
              <span class="platform-muted-note">تظهر فوراً في لعبتك مع شارة «فئتي الخاصة»</span>
            </div>
            <div class="cpb-packs-list">
              ${aiCats
                .map((c) => {
                  const gm = studio.getGameModeMeta(c.gameMode);
                  const actionLabel = c.actionType === "expand" ? "توسيع فئة" : "فئة جديدة";
                  const statusBadge =
                    c.submissionStatus === "pending"
                      ? `<span class="cpb-ai-pill is-pending">⏳ مُقترحة للنشر العام</span>`
                      : `<span class="cpb-ai-pill is-private">🔒 خاص بحسابي</span>`;
                  return `
                    <article class="cpb-pack-card" style="border-right:4px solid ${escapeHtml(c.color || gm.color)}">
                      <div class="cpb-pack-info">
                        <div class="cpb-pack-title">
                          ${escapeHtml(c.icon || gm.icon)} <strong>${escapeHtml(c.categoryName)}</strong>
                          <span class="cpb-ai-pill">${escapeHtml(gm.icon)} ${escapeHtml(gm.shortLabel)}</span>
                          ${statusBadge}
                        </div>
                        <div class="cpb-pack-meta">
                          <span>${(c.questions || []).length} ${escapeHtml(gm.unitLabel)}</span>
                          <span>•</span>
                          <span>${actionLabel}</span>
                          ${c.targetCategoryId ? `<span>•</span><code>${escapeHtml(c.targetCategoryId)}</code>` : ""}
                        </div>
                      </div>
                      <div class="cpb-pack-actions">
                        ${
                          c.submissionStatus !== "pending"
                            ? `<button type="button" class="btn btn-gold-outline btn-xs" data-cpb-ai-submit="${escapeHtml(c.id)}">🌍 اقتراح للعامة</button>`
                            : ""
                        }
                        <button type="button" class="btn btn-danger-outline btn-xs" data-cpb-ai-del="${escapeHtml(c.id)}">🗑️</button>
                      </div>
                    </article>
                  `;
                })
                .join("")}
            </div>
          `;

      const packsHtml =
        this.packs.length === 0 && aiCats.length === 0
          ? `<div class="empty-inline-note">لا توجد فئات خاصة منشأة بعد. اضغط «🤖 توليد أسئلة بالذكاء الاصطناعي» لتجهيز فئة كاملة في ثوانٍ، أو «➕ إنشاء فئة يدوياً»!</div>`
          : this.packs.length === 0
            ? ""
            : `
              <div class="cpb-section-head" style="margin-top:14px;">
                <strong>🛠️ فئاتي اليدوية (البصرية والصوتية) (${this.packs.length})</strong>
              </div>
              <div class="cpb-packs-list">
                ${this.packs
                  .map(
                    (p) => `
                  <article class="cpb-pack-card" style="border-right:4px solid ${escapeHtml(p.color || "#06b6d4")}">
                    <div class="cpb-pack-info">
                      <div class="cpb-pack-title">${escapeHtml(p.icon || "✨")} <strong>${escapeHtml(p.name)}</strong></div>
                      <div class="cpb-pack-meta">
                        <span>${(p.questions || []).length} سؤال</span>
                        <span>•</span>
                        <span>معرّف: <code>${escapeHtml(p.id)}</code></span>
                      </div>
                    </div>
                    <div class="cpb-pack-actions">
                      <button type="button" class="btn btn-secondary btn-xs" data-cpb-edit="${escapeHtml(p.id)}">✏️ تعديل</button>
                      <button type="button" class="btn btn-gold-outline btn-xs" data-cpb-export="${escapeHtml(p.id)}">⬇️ تصدير الفئة</button>
                      <button type="button" class="btn btn-danger-outline btn-xs" data-cpb-del="${escapeHtml(p.id)}">🗑️</button>
                    </div>
                  </article>
                `
                  )
                  .join("")}
              </div>
            `;

      this.bodyEl.innerHTML = `
        <div class="cpb-toolbar">
          <button type="button" id="cpb-btn-ai-studio" class="btn btn-ai-glow btn-sm">🤖 توليد أسئلة بالذكاء الاصطناعي</button>
          <button type="button" id="cpb-btn-new-pack" class="btn btn-primary btn-sm">➕ إنشاء فئة خاصة يدوياً</button>
          <label for="cpb-import-file" class="btn btn-secondary btn-sm cpb-file-label">⬆️ استيراد فئة خاصة</label>
          <input type="file" id="cpb-import-file" accept=".json,application/json" hidden />
        </div>
        <div id="cpb-feedback-box" class="bank-feedback-box ${this.feedback.type ? `is-${this.feedback.type}` : ""}" ${this.feedback.text ? "" : "hidden"}>${escapeHtml(this.feedback.text)}</div>
        ${aiCatsHtml}
        ${packsHtml}
      `;

      this.bodyEl.querySelector("#cpb-btn-ai-studio")?.addEventListener("click", () => {
        this.feedback = { type: "", text: "" };
        this.aiState.validation = null;
        this.view = "ai";
        this._render();
      });

      this.bodyEl.querySelectorAll("[data-cpb-ai-del]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.cpbAiDel;
          if (!studio || !studio.manager) return;
          await studio.manager.deletePrivateCategory(id);
          this._notifyAppPacksChanged();
          this._toast("🗑️ تم حذف الفئة الخاصة من حسابك.", "info");
          this._render();
        });
      });

      this.bodyEl.querySelectorAll("[data-cpb-ai-submit]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.cpbAiSubmit;
          const found = aiCats.find((c) => c.id === id);
          if (!found || !studio || !studio.manager) return;
          btn.disabled = true;
          try {
            const res = await studio.manager.savePrivateCategory(found, { submitForPublic: true });
            if (res.submissionResult && res.submissionResult.requiresLogin) {
              this._setFeedback("warning", "🔐 لاقتراح الفئة للنشر العام، يرجى تسجيل الدخول بحساب جوجل أولاً من الزر أعلى الشاشة.");
              this._toast("🔐 سجّل الدخول بحساب جوجل لاقتراح الفئة للعامة", "warning");
            } else if (res.submissionResult && res.submissionResult.ok) {
              this._setFeedback("success", `🌍 تم إرسال فئة «${found.categoryName}» إلى لوحة الإدارة للمراجعة والنشر العام!`);
              this._toast("✅ تم إرسال الفئة للمراجعة العامة!", "success");
            }
          } catch (err) {
            this._setFeedback("error", `❌ ${(err && err.message) || "تعذّر إرسال الطلب."}`);
          }
          this._render();
        });
      });

      this.bodyEl.querySelector("#cpb-btn-new-pack")?.addEventListener("click", () => {
        this.draftPack = makePackDraft();
        this.draftQ = makeQuestionDraft();
        this.editingQuestionIdx = -1;
        this.feedback = { type: "", text: "" };
        this.view = "editor";
        this._render();
      });

      this.bodyEl.querySelector("#cpb-import-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const list = Array.isArray(parsed)
            ? parsed
            : parsed && parsed.pack
              ? [parsed.pack]
              : parsed && parsed.id
                ? [parsed]
                : [];
          const store = window.SeenJeemCustomPacksStore;
          const res = store ? await store.importPacks(list, "merge") : { ok: false, error: "المخزن غير متاح" };
          if (res.ok) {
            this.packs = await store.getAll();
            this._notifyAppPacksChanged();
            this._render();
            this._setFeedback("success", `✅ تم استيراد ${res.importedCount} فئة خاصة بنجاح!`);
            this._toast(`✅ تم استيراد الفئة الخاصة بنجاح`, "success");
          } else {
            this._setFeedback("error", `❌ ${res.error || "تعذّر استيراد الملف."}`);
          }
        } catch (_err) {
          this._setFeedback("error", "❌ الملف المختار غير صالح.");
        }
        e.target.value = "";
      });

      this.bodyEl.querySelectorAll("[data-cpb-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = this.packs.find((p) => p.id === btn.dataset.cpbEdit);
          if (!found) return;
          this.draftPack = JSON.parse(JSON.stringify(found));
          this.draftQ = makeQuestionDraft();
          this.editingQuestionIdx = -1;
          this.feedback = { type: "", text: "" };
          this.view = "editor";
          this._render();
        });
      });

      this.bodyEl.querySelectorAll("[data-cpb-export]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const store = window.SeenJeemCustomPacksStore;
          if (store && store.downloadPackJson(btn.dataset.cpbExport)) {
            this._toast("⬇️ تم تنزيل ملف الفئة الخاصة", "success");
          }
        });
      });

      this.bodyEl.querySelectorAll("[data-cpb-del]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const store = window.SeenJeemCustomPacksStore;
          if (!store) return;
          await store.deletePack(btn.dataset.cpbDel);
          this.packs = await store.getAll();
          this._notifyAppPacksChanged();
          this._render();
          this._toast("🗑️ تم حذف الفئة الخاصة", "info");
        });
      });
    }

    _syncPackMetaFromInputs() {
      const nameEl = this.bodyEl && this.bodyEl.querySelector("#cpb-pack-name");
      const iconEl = this.bodyEl && this.bodyEl.querySelector("#cpb-pack-icon");
      const colorEl = this.bodyEl && this.bodyEl.querySelector("#cpb-pack-color");
      const descEl = this.bodyEl && this.bodyEl.querySelector("#cpb-pack-desc");
      if (nameEl) this.draftPack.name = nameEl.value.trim();
      if (iconEl) this.draftPack.icon = iconEl.value.trim() || "✨";
      if (colorEl) this.draftPack.color = colorEl.value || "#06b6d4";
      if (descEl) this.draftPack.description = descEl.value.trim();
    }

    _syncQuestionDraftFromInputs() {
      const q = this.draftQ;
      const g = (sel) => this.bodyEl && this.bodyEl.querySelector(sel);
      if (g("#cpb-q-points")) q.points = Number(g("#cpb-q-points").value) || 200;
      if (g("#cpb-q-vtype")) q.visualType = g("#cpb-q-vtype").value || "normal";
      if (g("#cpb-q-text")) q.question = g("#cpb-q-text").value;
      if (g("#cpb-q-answer")) q.answer = g("#cpb-q-answer").value;
      if (g("#cpb-q-hint")) q.hint = g("#cpb-q-hint").value;
      if (g("#cpb-q-exp")) q.explanation = g("#cpb-q-exp").value;
      if (g("#cpb-q-img-url")) q.questionImage = g("#cpb-q-img-url").value.trim();
      if (g("#cpb-a-img-url")) q.answerImage = g("#cpb-a-img-url").value.trim();
      if (g("#cpb-q-diff-count")) q.differencesCount = Math.min(20, Math.max(1, Number(g("#cpb-q-diff-count").value) || 5));
      if (g("#cpb-q-audio-url")) q.audioUrl = g("#cpb-q-audio-url").value.trim();
      if (g("#cpb-q-audio-start")) q.audioStart = g("#cpb-q-audio-start").value.trim();
      if (g("#cpb-q-audio-end")) q.audioEnd = g("#cpb-q-audio-end").value.trim();
    }

    _renderEditorView() {
      const p = this.draftPack;
      const q = this.draftQ;
      const vt = q.visualType || "normal";
      const isDiff = vt === "differences";
      const isAudio = vt === "audio";

      const vtLabels = {
        normal: "📝 نصي / صورة عادية",
        differences: "🔍 أوجد الفروقات (differences)",
        audio: "🎵 تحدي صوتي (audio)",
        blur: "🌫️ صورة مغبّشة (blur)",
        zoom: "🔎 صورة مُقرّبة (zoom)",
        memory: "🧠 اختبار ذاكرة (memory)"
      };

      const questionsListHtml =
        p.questions.length === 0
          ? `<div class="empty-inline-note">أضف أسئلة للفئة أدناه (يُفضّل 6 أسئلة على الأقل: 2×200، 2×400، 2×600 للّوح الكامل).</div>`
          : p.questions
              .map(
                (item, idx) => `
              <div class="cpb-q-row${idx === this.editingQuestionIdx ? " is-editing" : ""}">
                <div class="cpb-q-row-info">
                  <span class="q-points-pill pts-${item.points}">${item.points}</span>
                  <span class="cpb-q-type-tag">${escapeHtml(vtLabels[item.visualType] || item.visualType || "normal")}</span>
                  <strong class="cpb-q-row-text">${escapeHtml(item.question)}</strong>
                  ${item.answerImage ? `<span class="cpb-mini-badge">🖼️ صورة إجابة</span>` : ""}
                  ${item.visualType === "differences" && item.differencesCount ? `<span class="cpb-mini-badge">🔍 ${item.differencesCount} فروقات</span>` : ""}
                  ${item.visualType === "audio" && item.audioUrl ? `<span class="cpb-mini-badge">🎵 مقطع صوتي</span>` : ""}
                </div>
                <div class="cpb-q-row-actions">
                  <button type="button" class="btn btn-ghost btn-xxs" data-cpb-q-edit="${idx}">✏️</button>
                  <button type="button" class="btn btn-danger-outline btn-xxs" data-cpb-q-del="${idx}">✕</button>
                </div>
              </div>
            `
              )
              .join("");

      this.bodyEl.innerHTML = `
        <div class="cpb-editor-top">
          <button type="button" id="cpb-btn-back" class="btn btn-ghost btn-xs">↩️ العودة لقائمة الفئات</button>
          <div class="cpb-editor-top-actions">
            <button type="button" id="cpb-btn-save-pack" class="btn btn-primary btn-sm">💾 حفظ الفئة في البنك</button>
          </div>
        </div>

        <div id="cpb-feedback-box" class="bank-feedback-box ${this.feedback.type ? `is-${this.feedback.type}` : ""}" ${this.feedback.text ? "" : "hidden"}>${escapeHtml(this.feedback.text)}</div>

        <section class="cpb-section">
          <h3 class="cpb-section-title">1️⃣ بيانات الفئة</h3>
          <div class="cpb-meta-grid">
            <div>
              <label for="cpb-pack-name" class="input-label">اسم الفئة *</label>
              <input type="text" id="cpb-pack-name" class="text-input" value="${escapeHtml(p.name)}" placeholder="مثال: تحديات صوتية وفروقات" maxlength="40" />
            </div>
            <div>
              <label for="cpb-pack-icon" class="input-label">الأيقونة</label>
              <input type="text" id="cpb-pack-icon" class="text-input" value="${escapeHtml(p.icon || "✨")}" maxlength="6" />
            </div>
            <div>
              <label for="cpb-pack-color" class="input-label">اللون</label>
              <input type="color" id="cpb-pack-color" class="cpb-color-input" value="${escapeHtml(p.color || "#06b6d4")}" />
            </div>
            <div class="cpb-span-full">
              <label for="cpb-pack-desc" class="input-label">وصف مختصر (اختياري)</label>
              <input type="text" id="cpb-pack-desc" class="text-input" value="${escapeHtml(p.description || "")}" placeholder="وصف قصير للفئة..." maxlength="100" />
            </div>
          </div>
        </section>

        <section class="cpb-section">
          <h3 class="cpb-section-title">${this.editingQuestionIdx >= 0 ? "✏️ تعديل السؤال المحدد" : "2️⃣ إضافة سؤال جديد"}</h3>
          <div class="cpb-q-form-grid">
            <div>
              <label for="cpb-q-vtype" class="input-label">نوع السؤال</label>
              <select id="cpb-q-vtype" class="text-input">
                <option value="normal"${vt === "normal" ? " selected" : ""}>📝 نصي / صورة عادية (normal)</option>
                <option value="differences"${vt === "differences" ? " selected" : ""}>🔍 أوجد الفروقات (differences)</option>
                <option value="audio"${vt === "audio" ? " selected" : ""}>🎵 تحدي صوتي (audio)</option>
                <option value="blur"${vt === "blur" ? " selected" : ""}>🌫️ صورة مغبّشة (blur)</option>
                <option value="zoom"${vt === "zoom" ? " selected" : ""}>🔎 صورة مُقرّبة (zoom)</option>
                <option value="memory"${vt === "memory" ? " selected" : ""}>🧠 اختبار ذاكرة (memory)</option>
              </select>
            </div>
            <div>
              <label for="cpb-q-points" class="input-label">النقاط</label>
              <select id="cpb-q-points" class="text-input">
                <option value="200"${Number(q.points) === 200 ? " selected" : ""}>200 نقطة</option>
                <option value="400"${Number(q.points) === 400 ? " selected" : ""}>400 نقطة</option>
                <option value="600"${Number(q.points) === 600 ? " selected" : ""}>600 نقطة</option>
              </select>
            </div>
            <div class="cpb-span-full">
              <label for="cpb-q-text" class="input-label">نص السؤال *</label>
              <input type="text" id="cpb-q-text" class="text-input" value="${escapeHtml(q.question)}" placeholder="اكتب السؤال هنا..." maxlength="240" />
            </div>
            <div>
              <label for="cpb-q-answer" class="input-label">الإجابة الصحيحة *</label>
              <input type="text" id="cpb-q-answer" class="text-input" value="${escapeHtml(q.answer)}" placeholder="الإجابة الصحيحة..." maxlength="180" />
            </div>
            <div>
              <label for="cpb-q-hint" class="input-label">تلميح اختياري</label>
              <input type="text" id="cpb-q-hint" class="text-input" value="${escapeHtml(q.hint || "")}" placeholder="تلميح يظهر عند الطلب..." maxlength="180" />
            </div>
            <div class="cpb-span-full">
              <label for="cpb-q-exp" class="input-label">توضيح إضافي بعد الكشف (اختياري)</label>
              <input type="text" id="cpb-q-exp" class="text-input" value="${escapeHtml(q.explanation || "")}" placeholder="معلومة إضافية أو شرح أماكن الفروقات..." maxlength="240" />
            </div>

            ${
              isDiff
                ? `
              <div class="cpb-special-box cpb-span-full">
                <div class="cpb-special-head">
                  <strong>🔍 إعدادات جولة «أوجد الفروقات»</strong>
                  <span>💡 نصيحة: ارفع صورة اللغز في «صورة السؤال» وصورة الحل المعلّمة بالدوائر في «صورة الإجابة».</span>
                </div>
                <div class="cpb-diff-input-row">
                  <label for="cpb-q-diff-count" class="input-label">عدد الفروقات المطلوب إيجادها (1–20):</label>
                  <input type="number" id="cpb-q-diff-count" class="text-input cpb-num-input" min="1" max="20" value="${Number(q.differencesCount) || 5}" />
                </div>
              </div>
            `
                : ""
            }

            ${
              isAudio
                ? `
              <div class="cpb-special-box cpb-span-full">
                <div class="cpb-special-head">
                  <strong>🎵 إعدادات التحدي الصوتي (MP3 / OGG / M4A / WAV)</strong>
                  <span>الحد الأقصى للملف المرفوع من الجهاز: 2MB (أو الصق رابطاً مباشراً).</span>
                </div>
                <div class="cpb-media-input-row">
                  <input type="text" id="cpb-q-audio-url" class="text-input" dir="ltr" value="${escapeHtml(q.audioUrl || "")}" placeholder="https://example.com/clip.mp3 أو ارفع ملفاً صوتياً..." />
                  <label for="cpb-q-audio-file" class="btn btn-secondary btn-xs cpb-file-label">📁 رفع صوت (≤2MB)</label>
                  <input type="file" id="cpb-q-audio-file" accept="audio/*,.mp3,.wav,.ogg,.m4a" hidden />
                  ${q.audioUrl ? `<button type="button" id="cpb-btn-clear-audio" class="btn btn-danger-outline btn-xxs">✕ حذف</button>` : ""}
                </div>
                <div class="cpb-audio-trim-row">
                  <div>
                    <label for="cpb-q-audio-start" class="input-label">بداية المقطع بالثواني (audioStart)</label>
                    <input type="number" id="cpb-q-audio-start" class="text-input" min="0" step="0.5" value="${escapeHtml(String(q.audioStart !== undefined ? q.audioStart : ""))}" placeholder="0" />
                  </div>
                  <div>
                    <label for="cpb-q-audio-end" class="input-label">نهاية المقطع بالثواني (audioEnd)</label>
                    <input type="number" id="cpb-q-audio-end" class="text-input" min="0" step="0.5" value="${escapeHtml(String(q.audioEnd !== undefined ? q.audioEnd : ""))}" placeholder="15" />
                  </div>
                  <div class="cpb-audio-test-wrap">
                    <button type="button" id="cpb-btn-test-audio" class="btn btn-amber btn-xs" ${q.audioUrl ? "" : "disabled"}>
                      ${this.previewPlaying ? "⏹️ إيقاف المعاينة" : "▶️ اختبار المقطع"}
                    </button>
                  </div>
                </div>
              </div>
            `
                : ""
            }

            ${
              !isAudio
                ? `
              <div class="cpb-media-box cpb-span-full">
                <label for="cpb-q-img-url" class="input-label">🖼️ صورة السؤال (اختياري — رابط أو رفع من الجهاز):</label>
                <div class="cpb-media-input-row">
                  <input type="text" id="cpb-q-img-url" class="text-input" dir="ltr" value="${escapeHtml(q.questionImage || "")}" placeholder="https://... أو ارفع صورة مضغوطة..." />
                  <label for="cpb-q-img-file" class="btn btn-secondary btn-xs cpb-file-label">📁 رفع صورة</label>
                  <input type="file" id="cpb-q-img-file" accept="image/*" hidden />
                  ${q.questionImage ? `<button type="button" id="cpb-btn-clear-qimg" class="btn btn-danger-outline btn-xxs">✕ حذف</button>` : ""}
                </div>
                ${q.questionImage ? `<div class="cpb-img-preview"><img src="${escapeHtml(q.questionImage)}" alt="معاينة صورة السؤال" loading="lazy" decoding="async" onerror="this.hidden=true;if(this.nextElementSibling)this.nextElementSibling.hidden=false;" /><span class="img-fallback-inline" hidden>تعذّر تحميل الصورة حالياً</span></div>` : ""}
              </div>
            `
                : ""
            }

            <!-- حقل صورة الإجابة (answerImage) متاح اختيارياً لكل أنواع الأسئلة -->
            <div class="cpb-media-box cpb-span-full is-answer-media">
              <label for="cpb-a-img-url" class="input-label">✅ صورة الإجابة (اختياري وتظهر عند الكشف فقط):</label>
              <div class="cpb-media-input-row">
                <input type="text" id="cpb-a-img-url" class="text-input" dir="ltr" value="${escapeHtml(q.answerImage || "")}" placeholder="رابط صورة الإجابة أو الحل المعلّم..." />
                <label for="cpb-a-img-file" class="btn btn-gold-outline btn-xs cpb-file-label">📁 رفع صورة إجابة</label>
                <input type="file" id="cpb-a-img-file" accept="image/*" hidden />
                ${q.answerImage ? `<button type="button" id="cpb-btn-clear-aimg" class="btn btn-danger-outline btn-xxs">✕ حذف</button>` : ""}
              </div>
              ${q.answerImage ? `<div class="cpb-img-preview"><img src="${escapeHtml(q.answerImage)}" alt="معاينة صورة الإجابة" loading="lazy" decoding="async" onerror="this.hidden=true;if(this.nextElementSibling)this.nextElementSibling.hidden=false;" /><span class="img-fallback-inline" hidden>تعذّر تحميل الصورة حالياً</span></div>` : ""}
            </div>
          </div>

          <div class="cpb-q-form-actions">
            <button type="button" id="cpb-btn-commit-q" class="btn btn-steal-win btn-sm">
              ${this.editingQuestionIdx >= 0 ? "✔️ حفظ تعديل السؤال" : "➕ إضافة السؤال للفئة"}
            </button>
            ${
              this.editingQuestionIdx >= 0
                ? `<button type="button" id="cpb-btn-cancel-q-edit" class="btn btn-ghost btn-xs">إلغاء التعديل</button>`
                : ""
            }
          </div>
        </section>

        <section class="cpb-section">
          <h3 class="cpb-section-title">3️⃣ أسئلة الفئة (${p.questions.length})</h3>
          <div class="cpb-questions-list">${questionsListHtml}</div>
        </section>
      `;

      this._bindEditorEvents();
    }

    _bindEditorEvents() {
      const utils = window.SeenJeemCustomPacksUtils;

      this.bodyEl.querySelector("#cpb-btn-back")?.addEventListener("click", () => {
        this._stopPreviewAudio();
        this.view = "list";
        this._render();
      });

      this.bodyEl.querySelector("#cpb-q-vtype")?.addEventListener("change", () => {
        this._stopPreviewAudio();
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        this._render();
      });

      this.bodyEl.querySelector("#cpb-q-img-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !utils) return;
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        try {
          this.draftQ.questionImage = await utils.compressImageFile(file);
          this._render();
          this._setFeedback("success", "✅ تم ضغط وإرفاق صورة السؤال بنجاح.");
        } catch (err) {
          this._setFeedback("error", `❌ ${(err && err.message) || "تعذّر رفع الصورة."}`);
        }
      });

      this.bodyEl.querySelector("#cpb-a-img-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !utils) return;
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        try {
          this.draftQ.answerImage = await utils.compressImageFile(file);
          this._render();
          this._setFeedback("success", "✅ تم ضغط وإرفاق صورة الإجابة بنجاح.");
        } catch (err) {
          this._setFeedback("error", `❌ ${(err && err.message) || "تعذّر رفع صورة الإجابة."}`);
        }
      });

      this.bodyEl.querySelector("#cpb-q-audio-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !utils) return;
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        try {
          this.draftQ.audioUrl = await utils.readAudioFileAsDataUrl(file);
          this._render();
          this._setFeedback("success", `✅ تم إرفاق المقطع الصوتي (${(file.size / 1024).toFixed(0)}KB) بنجاح!`);
        } catch (err) {
          this._setFeedback("error", `❌ ${(err && err.message) || "تعذّر رفع الملف الصوتي."}`);
        }
      });

      this.bodyEl.querySelector("#cpb-btn-clear-qimg")?.addEventListener("click", () => {
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        this.draftQ.questionImage = "";
        this._render();
      });

      this.bodyEl.querySelector("#cpb-btn-clear-aimg")?.addEventListener("click", () => {
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        this.draftQ.answerImage = "";
        this._render();
      });

      this.bodyEl.querySelector("#cpb-btn-clear-audio")?.addEventListener("click", () => {
        this._stopPreviewAudio();
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        this.draftQ.audioUrl = "";
        this._render();
      });

      this.bodyEl.querySelector("#cpb-q-audio-url")?.addEventListener("input", () => {
        const val = this.bodyEl.querySelector("#cpb-q-audio-url").value.trim();
        this.draftQ.audioUrl = val;
        const btn = this.bodyEl.querySelector("#cpb-btn-test-audio");
        if (btn) btn.disabled = !val;
      });

      this.bodyEl.querySelector("#cpb-btn-test-audio")?.addEventListener("click", async () => {
        this._syncQuestionDraftFromInputs();
        const acUtils = window.SeenJeemAudioChallengeUtils;
        if (!acUtils || !this.draftQ.audioUrl) return;
        if (this.previewPlaying) {
          this._stopPreviewAudio();
          const btn = this.bodyEl.querySelector("#cpb-btn-test-audio");
          if (btn) btn.textContent = "▶️ اختبار المقطع";
          return;
        }
        if (!this.previewPlayer) {
          this.previewPlayer = new acUtils.AudioChallengePlayer();
          this.previewPlayer.onChange((st) => {
            this.previewPlaying = st.playing;
            const btn = this.bodyEl && this.bodyEl.querySelector("#cpb-btn-test-audio");
            if (btn) btn.textContent = st.playing ? "⏹️ إيقاف المعاينة" : "▶️ اختبار المقطع";
          });
        }
        this.previewPlayer.load(this.draftQ.audioUrl, {
          start: this.draftQ.audioStart !== "" ? Number(this.draftQ.audioStart) : 0,
          end: this.draftQ.audioEnd !== "" ? Number(this.draftQ.audioEnd) : null,
          questionId: "preview"
        });
        const res = await this.previewPlayer.play();
        if (!res.ok) {
          this._setFeedback("warning", "⚠️ تعذّر تشغيل المعاينة — تأكد من صلاحية رابط/ملف الصوت.");
        }
      });

      this.bodyEl.querySelector("#cpb-btn-commit-q")?.addEventListener("click", () => {
        this._stopPreviewAudio();
        this._syncPackMetaFromInputs();
        this._syncQuestionDraftFromInputs();
        const q = this.draftQ;
        if (!q.question.trim() || !q.answer.trim()) {
          this._setFeedback("warning", "⚠️ يرجى إدخال نص السؤال والإجابة الصحيحة أولاً.");
          return;
        }
        if (q.visualType === "audio" && !q.audioUrl) {
          this._setFeedback("warning", "⚠️ يرجى لصق رابط صوتي أو رفع ملف صوتي لسؤال التحدي الصوتي.");
          return;
        }
        const entry = {
          id: q.id || `cq_${Date.now().toString(36)}`,
          categoryId: this.draftPack.id,
          points: Number(q.points) || 200,
          visualType: q.visualType || "normal",
          question: q.question.trim(),
          answer: q.answer.trim(),
          ...(q.hint.trim() ? { hint: q.hint.trim() } : {}),
          ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {}),
          ...(q.questionImage && q.visualType !== "audio" ? { questionImage: q.questionImage } : {}),
          ...(q.answerImage ? { answerImage: q.answerImage } : {}),
          ...(q.visualType === "differences" ? { differencesCount: Number(q.differencesCount) || 5 } : {}),
          ...(q.visualType === "audio"
            ? {
                audioUrl: q.audioUrl,
                ...(q.audioStart !== "" && Number.isFinite(Number(q.audioStart)) ? { audioStart: Number(q.audioStart) } : {}),
                ...(q.audioEnd !== "" && Number.isFinite(Number(q.audioEnd)) ? { audioEnd: Number(q.audioEnd) } : {})
              }
            : {})
        };

        if (this.editingQuestionIdx >= 0) {
          this.draftPack.questions[this.editingQuestionIdx] = entry;
          this.editingQuestionIdx = -1;
          this._setFeedback("success", "✔️ تم حفظ تعديل السؤال.");
        } else {
          this.draftPack.questions.push(entry);
          this._setFeedback("success", `✅ تمت إضافة السؤال (${this.draftPack.questions.length} سؤال في الفئة).`);
        }
        this.draftQ = makeQuestionDraft();
        this._render();
      });

      this.bodyEl.querySelector("#cpb-btn-cancel-q-edit")?.addEventListener("click", () => {
        this._stopPreviewAudio();
        this.editingQuestionIdx = -1;
        this.draftQ = makeQuestionDraft();
        this._render();
      });

      this.bodyEl.querySelectorAll("[data-cpb-q-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._stopPreviewAudio();
          const idx = Number(btn.dataset.cpbQEdit);
          const item = this.draftPack.questions[idx];
          if (!item) return;
          this.editingQuestionIdx = idx;
          this.draftQ = {
            ...makeQuestionDraft(),
            ...JSON.parse(JSON.stringify(item)),
            audioStart: item.audioStart !== undefined ? String(item.audioStart) : "",
            audioEnd: item.audioEnd !== undefined ? String(item.audioEnd) : ""
          };
          this._render();
        });
      });

      this.bodyEl.querySelectorAll("[data-cpb-q-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.cpbQDel);
          this.draftPack.questions.splice(idx, 1);
          if (this.editingQuestionIdx === idx) {
            this.editingQuestionIdx = -1;
            this.draftQ = makeQuestionDraft();
          }
          this._render();
        });
      });

      this.bodyEl.querySelector("#cpb-btn-save-pack")?.addEventListener("click", async () => {
        this._stopPreviewAudio();
        this._syncPackMetaFromInputs();
        if (!this.draftPack.name.trim()) {
          this._setFeedback("warning", "⚠️ يرجى كتابة اسم الفئة أولاً.");
          return;
        }
        if (this.draftPack.questions.length === 0) {
          this._setFeedback("warning", "⚠️ أضف سؤالاً واحداً على الأقل قبل حفظ الفئة.");
          return;
        }
        const store = window.SeenJeemCustomPacksStore;
        if (!store) return;
        const res = await store.savePack(this.draftPack);
        if (res.ok) {
          this.packs = await store.getAll();
          this._notifyAppPacksChanged();
          this.view = "list";
          this._render();
          this._setFeedback("success", `✅ تم حفظ الفئة «${res.pack.name}» (${res.pack.questions.length} سؤال) في البنك بنجاح!`);
          this._toast(`✅ تم حفظ الفئة الخاصة «${res.pack.name}»!`, "success");
        } else {
          this._setFeedback("error", `❌ ${res.error || "تعذّر حفظ الفئة."}`);
        }
      });
    }

    /* =========================================================
       واجهة استوديو الذكاء الاصطناعي (التوليد الفوري + النسخ اليدوي الاحتياطي)
       ========================================================= */
    async _getAuthenticatedFirebaseUser() {
      const pickUser = (u) =>
        u && !u.isAnonymous && u.uid && typeof u.getIdToken === "function" ? u : null;

      const cloud = window.SeenJeemCloudSync;
      const platform = window.AlMaidanPlatform;

      let fbUser =
        pickUser(cloud && cloud._user) ||
        pickUser(cloud && cloud._auth && cloud._auth.currentUser) ||
        pickUser(platform && platform._auth && platform._auth.currentUser);
      if (fbUser) return fbUser;

      if (platform && typeof platform.ensureReady === "function") {
        try {
          const ready = await platform.ensureReady({ requireAuth: false });
          fbUser = pickUser(ready && ready.auth && ready.auth.currentUser);
          if (fbUser) return fbUser;
        } catch (_err) {}
      }

      if (cloud && typeof cloud._ensureFirebase === "function") {
        try {
          const ready = await cloud._ensureFirebase();
          if (ready && ready.auth && typeof ready.auth.authStateReady === "function") {
            await ready.auth.authStateReady();
          }
          fbUser = pickUser(ready && ready.auth && ready.auth.currentUser) || pickUser(cloud._user);
          if (fbUser) return fbUser;
        } catch (_err) {}
      }

      return null;
    }

    async _handleInstantAiGenerate() {
      const studio = window.AlMaidanAICategoryStudio;
      if (!studio) return;
      const st = this.aiState;
      if (st.generating) return;

      const catInput = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-catname");
      const targetSelect = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-target");
      const countSelect = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-count");
      if (catInput) st.categoryName = catInput.value;
      if (targetSelect) st.targetCategoryId = targetSelect.value;
      if (countSelect) st.count = Number(countSelect.value) || st.count;

      const existingCats = studio.getExistingCategoriesForGame(st.gameMode);
      const selectedTarget = existingCats.find((c) => c.id === st.targetCategoryId) || null;
      const modeMeta = studio.getGameModeMeta(st.gameMode);

      const topic =
        st.actionType === "expand"
          ? String((selectedTarget && selectedTarget.name) || st.categoryName || "").trim()
          : String(st.categoryName || "").trim();

      if (st.actionType === "expand" && !st.targetCategoryId) {
        this._setFeedback("warning", "يرجى اختيار الفئة المراد توسيعها قبل بدء التوليد الفوري.");
        return;
      }

      if (topic.length < 2 || topic.length > 80) {
        this._setFeedback("warning", "يرجى كتابة موضوع أو اسم الفئة (بين حرفين و80 حرفاً) قبل التوليد.");
        if (catInput) catInput.focus();
        return;
      }

      const rawCount = Math.floor(Number(st.count) || modeMeta.defaultCount || 15);
      const minCount = st.gameMode === "bara_salfa" && st.actionType === "new" ? 8 : 5;
      const count = Math.max(minCount, Math.min(30, rawCount));

      // التحقق من وجود مستخدم مسجّل دخول في Firebase Auth وجلب idToken
      const fbUser = await this._getAuthenticatedFirebaseUser();
      if (!fbUser) {
        this.feedback = {
          type: "warning",
          text: "يرجى تسجيل الدخول بحساب Google أولاً لاستخدام التوليد الفوري بالذكاء الاصطناعي."
        };
        this._render();
        this._toast("يرجى تسجيل الدخول أولاً لاستخدام التوليد الفوري", "warning");
        return;
      }

      let idToken = "";
      try {
        idToken = await fbUser.getIdToken();
      } catch (_tokenErr) {
        this.feedback = {
          type: "error",
          text: "تعذّر التحقق من جلسة تسجيل الدخول. يرجى تسجيل الدخول مجدداً ثم المحاولة."
        };
        this._render();
        return;
      }

      if (!idToken) {
        this.feedback = {
          type: "warning",
          text: "يرجى تسجيل الدخول بحساب Google أولاً لاستخدام التوليد الفوري بالذكاء الاصطناعي."
        };
        this._render();
        return;
      }

      st.generating = true;
      this.feedback = {
        type: "info",
        text: "جاري توليد الأسئلة بالذكاء الاصطناعي... يرجى الانتظار بضع ثوانٍ."
      };
      this._render();

      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 65000) : null;

      try {
        const requestBody = {
          gameMode: st.gameMode,
          actionType: st.actionType,
          topic,
          count
        };
        if (st.actionType === "expand") {
          requestBody.targetCategoryId = st.targetCategoryId;
        }

        const resp = await fetch(GENERATE_AI_CATEGORY_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify(requestBody),
          ...(controller ? { signal: controller.signal } : {})
        });

        if (timeoutId) clearTimeout(timeoutId);

        let payload = null;
        try {
          payload = await resp.json();
        } catch (_jsonErr) {
          payload = null;
        }

        if (payload && payload.usage && typeof payload.usage === "object") {
          st.usage = {
            used: Number(payload.usage.used) || 0,
            limit: Number(payload.usage.limit) || 5,
            remaining: Math.max(0, Number(payload.usage.remaining) || 0),
            date: String(payload.usage.date || "")
          };
        }

        if (!resp.ok) {
          if (resp.status === 401) {
            this.feedback = {
              type: "warning",
              text: "انتهت صلاحية جلسة الدخول أو لم يتم تسجيل الدخول. يرجى تسجيل الدخول بحساب Google ثم إعادة المحاولة."
            };
          } else if (resp.status === 429) {
            const limitVal = (st.usage && st.usage.limit) || 5;
            if (!st.usage) {
              st.usage = { used: limitVal, limit: limitVal, remaining: 0, date: "" };
            }
            this.feedback = {
              type: "warning",
              text: `لقد استنفدت الحد اليومي للتوليد الفوري (${limitVal} محاولات يومياً). يمكنك المحاولة مجدداً غداً أو استخدام طريقة النسخ اليدوي أدناه.`
            };
          } else if (resp.status === 400) {
            this.feedback = {
              type: "error",
              text: (payload && payload.error) || "تحقّق من بيانات الفئة وعدد الأسئلة ثم أعد المحاولة."
            };
          } else {
            this.feedback = {
              type: "error",
              text:
                (payload && payload.error) ||
                "حدث خطأ مؤقت في خدمة التوليد الفوري. يرجى المحاولة مرة أخرى بعد لحظات."
            };
          }
          st.generating = false;
          this._render();
          return;
        }

        if (!payload || !Array.isArray(payload.questions)) {
          this.feedback = {
            type: "error",
            text: "استجابة غير مكتملة من خدمة التوليد. يرجى إعادة المحاولة."
          };
          st.generating = false;
          this._render();
          return;
        }

        const normalizedPayload = {
          meta: payload.meta || {
            gameMode: st.gameMode,
            actionType: st.actionType,
            categoryName: topic,
            targetCategoryId: st.actionType === "expand" ? st.targetCategoryId : ""
          },
          questions: payload.questions
        };

        st.rawJson = JSON.stringify(normalizedPayload, null, 2);
        const valRes = this._runAiValidation();
        st.generating = false;

        if (valRes && valRes.ok) {
          const d = valRes.data;
          const gm = studio.getGameModeMeta(d.gameMode);
          const remText =
            st.usage && Number.isFinite(st.usage.remaining)
              ? ` • المتبقي اليوم: ${st.usage.remaining} من ${st.usage.limit}`
              : "";
          this.feedback = {
            type: "success",
            text: `تم توليد «${d.categoryName}» (${d.questions.length} ${gm.unitLabel}) وفحصها بنجاح — راجع المعاينة واضغط حفظ للّعب فوراً${remText}.`
          };
          this._toast(`تم توليد فئة «${d.categoryName}» بنجاح`, "success");
        } else {
          this.feedback = {
            type: "warning",
            text: "تم استلام النتيجة مع بعض الملاحظات في الفحص. راجع التفاصيل أدناه."
          };
        }

        this._render();
        const resultEl = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-result-card");
        if (resultEl && typeof resultEl.scrollIntoView === "function") {
          resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      } catch (err) {
        if (timeoutId) clearTimeout(timeoutId);
        st.generating = false;
        if (err && err.name === "AbortError") {
          this.feedback = {
            type: "error",
            text: "استغرق التوليد وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى أو تقليل عدد الأسئلة."
          };
        } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
          this.feedback = {
            type: "error",
            text: "لا يوجد اتصال بالإنترنت حالياً. تحقّق من الشبكة ثم أعد المحاولة."
          };
        } else {
          this.feedback = {
            type: "error",
            text: "تعذّر الاتصال بخدمة التوليد الفوري. تحقّق من اتصالك بالإنترنت ثم أعد المحاولة."
          };
        }
        this._render();
      }
    }

    _renderAiStudioView() {
      const studio = window.AlMaidanAICategoryStudio;
      if (!studio) {
        this.bodyEl.innerHTML = `<div class="bank-feedback-box is-error">تعذّر تحميل وحدة الذكاء الاصطناعي.</div>`;
        return;
      }

      const st = this.aiState;
      const modeMeta = studio.getGameModeMeta(st.gameMode);
      const existingCats = studio.getExistingCategoriesForGame(st.gameMode);
      if (st.actionType === "expand" && !st.targetCategoryId && existingCats.length > 0) {
        st.targetCategoryId = existingCats[0].id;
      }
      const selectedTarget = existingCats.find((c) => c.id === st.targetCategoryId) || null;

      const generatedPrompt = studio.buildPrompt({
        gameMode: st.gameMode,
        actionType: st.actionType,
        categoryName: st.categoryName,
        targetCategoryId: st.targetCategoryId,
        targetCategoryName: selectedTarget ? selectedTarget.name : "",
        count: st.count
      });

      const platform = window.AlMaidanPlatform;
      const curUser = platform && typeof platform.getCurrentUser === "function" ? platform.getCurrentUser() : null;
      const isSignedInGoogle = Boolean(curUser && !curUser.isAnonymous && curUser.uid);

      const usage = st.usage;
      const usagePillHtml = usage
        ? `
          <span class="cpb-ai-usage-pill${usage.remaining <= 0 ? " is-exhausted" : ""}">
            ${renderIcon("clock", "cpb-ui-icon")}
            <span>المتبقي اليوم: <strong>${usage.remaining}</strong> من ${usage.limit} محاولات</span>
          </span>
        `
        : "";

      const val = st.validation;
      let validationHtml = "";
      if (val) {
        if (!val.ok) {
          validationHtml = `
            <div class="cpb-ai-val-box is-error">
              <strong class="cpb-ai-inline-heading">${renderIcon("alert-triangle", "cpb-ui-icon")}<span>توجد أخطاء في البيانات (${val.errors.length}):</span></strong>
              <ul class="cpb-ai-err-list">
                ${val.errors.slice(0, 12).map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
                ${val.errors.length > 12 ? `<li>...و ${val.errors.length - 12} أخطاء أخرى.</li>` : ""}
              </ul>
            </div>
          `;
        } else {
          const d = val.data;
          const gm = studio.getGameModeMeta(d.gameMode);
          const previewSamples = d.questions.slice(0, 3).map((q, i) => {
            if (d.gameMode === "bara_salfa") {
              return `<li><strong>#${i + 1}:</strong> ${escapeHtml(q.word)}</li>`;
            }
            if (d.gameMode === "feud") {
              const sum = (q.answers || []).reduce((s, a) => s + Number(a.points || 0), 0);
              return `<li><strong>#${i + 1}:</strong> ${escapeHtml(q.question)} <span class="platform-muted-note">(${q.answers.length} إجابات • المجموع=${sum})</span></li>`;
            }
            return `<li><strong>#${i + 1} (${q.points}ن):</strong> ${escapeHtml(q.question)} — <em>${escapeHtml(q.answer)}</em></li>`;
          });

          validationHtml = `
            <div class="cpb-ai-val-box is-success">
              <div class="cpb-ai-preview-head">
                <strong class="cpb-ai-inline-heading">${renderIcon("check-circle", "cpb-ui-icon")}<span>جاهز للحفظ! تم التحقق من ${d.questions.length} ${escapeHtml(gm.unitLabel)} بدون أخطاء</span></strong>
                <span class="cpb-ai-pill">${escapeHtml(gm.shortLabel)} • ${d.actionType === "expand" ? "توسيع فئة موجودة" : "فئة جديدة"}</span>
              </div>
              <div class="platform-muted-note cpb-ai-preview-meta">
                الاسم: <strong>${escapeHtml(d.categoryName)}</strong>
                ${d.targetCategoryId ? ` • الفئة المستهدفة: <code>${escapeHtml(d.targetCategoryId)}</code>` : ""}
              </div>
              <ul class="cpb-ai-sample-list">${previewSamples.join("")}</ul>
              ${d.questions.length > 3 ? `<div class="platform-muted-note cpb-ai-more-note">...و ${d.questions.length - 3} عناصر إضافية جاهزة للعب فوراً.</div>` : ""}
            </div>
          `;
        }
      }

      const showResultCard = Boolean(val || (st.rawJson && st.rawJson.trim()));

      this.bodyEl.innerHTML = `
        <div class="cpb-editor-topbar cpb-ai-topbar">
          <button type="button" id="cpb-ai-back" class="btn btn-secondary btn-xs cpb-ai-icon-btn">
            ${renderIcon("arrow-right", "cpb-ui-icon")}
            <span>العودة لقائمة فئاتي الخاصة</span>
          </button>
          <span class="cpb-editor-heading cpb-ai-inline-heading">
            ${renderIcon("sparkles", "cpb-ui-icon")}
            <span>استوديو الذكاء الاصطناعي</span>
          </span>
        </div>

        <div id="cpb-feedback-box" class="bank-feedback-box ${this.feedback.type ? `is-${this.feedback.type}` : ""}" ${this.feedback.text ? "" : "hidden"}>${escapeHtml(this.feedback.text)}</div>

        <section class="cpb-ai-step-card cpb-ai-studio-primary">
          <div class="cpb-ai-studio-head">
            <div class="cpb-ai-step-title cpb-ai-step-title-compact">
              <span class="cpb-ai-step-badge">${renderIcon("sparkles", "cpb-ui-icon")}</span>
              <div class="cpb-ai-title-copy">
                <strong>إنشاء وتوليد فئة كاملة بضغطة واحدة</strong>
                <p class="platform-muted-note cpb-ai-subcopy">حدّد اللعبة وموضوع الفئة وعدد العناصر ثم اضغط «توليد فوري بالذكاء الاصطناعي» لتجهيزها ومعاينتها فوراً.</p>
              </div>
            </div>
            ${usagePillHtml}
          </div>

          <div class="cpb-ai-grid">
            <div class="platform-field">
              <label for="cpb-ai-game" class="input-label cpb-ai-field-label">${renderIcon("gamepad-2", "cpb-ui-icon")} <span>اللعبة المستهدفة</span></label>
              <select id="cpb-ai-game" class="text-input" ${st.generating ? "disabled" : ""}>
                ${studio.GAME_MODES.map(
                  (m) => `<option value="${escapeHtml(m.id)}"${st.gameMode === m.id ? " selected" : ""}>${escapeHtml(m.label)}</option>`
                ).join("")}
              </select>
            </div>

            <div class="platform-field">
              <label for="cpb-ai-action" class="input-label cpb-ai-field-label">${renderIcon("layers", "cpb-ui-icon")} <span>نوع الإضافة</span></label>
              <select id="cpb-ai-action" class="text-input" ${st.generating ? "disabled" : ""}>
                <option value="new"${st.actionType === "new" ? " selected" : ""}>إنشاء فئة جديدة بالكامل</option>
                <option value="expand"${st.actionType === "expand" ? " selected" : ""}>توسيع فئة موجودة أصلاً</option>
              </select>
            </div>

            ${
              st.actionType === "expand"
                ? `
                  <div class="platform-field">
                    <label for="cpb-ai-target" class="input-label cpb-ai-field-label">${renderIcon("folder", "cpb-ui-icon")} <span>الفئة المراد توسيعها (${existingCats.length})</span></label>
                    <select id="cpb-ai-target" class="text-input" ${st.generating ? "disabled" : ""}>
                      ${
                        existingCats.length === 0
                          ? `<option value="">لا توجد فئات متاحة حالياً</option>`
                          : existingCats
                              .map(
                                (c) =>
                                  `<option value="${escapeHtml(c.id)}"${st.targetCategoryId === c.id ? " selected" : ""}>${escapeHtml(c.name)}</option>`
                              )
                              .join("")
                      }
                    </select>
                  </div>
                `
                : `
                  <div class="platform-field">
                    <label for="cpb-ai-catname" class="input-label cpb-ai-field-label">${renderIcon("type", "cpb-ui-icon")} <span>موضوع أو اسم الفئة الجديدة</span></label>
                    <input type="text" id="cpb-ai-catname" class="text-input" maxlength="80" placeholder="مثال: مسلسلات التسعينات، أكلات أردنية، ألغاز تاريخية..." value="${escapeHtml(st.categoryName)}" ${st.generating ? "disabled" : ""} />
                  </div>
                `
            }

            <div class="platform-field">
              <label for="cpb-ai-count" class="input-label cpb-ai-field-label">${renderIcon("hash", "cpb-ui-icon")} <span>${st.gameMode === "bara_salfa" ? "عدد الكلمات المطلوبة" : "عدد الأسئلة المطلوبة"}</span></label>
              <select id="cpb-ai-count" class="text-input" ${st.generating ? "disabled" : ""}>
                ${[10, 15, 20, 30]
                  .map((n) => `<option value="${n}"${Number(st.count) === n ? " selected" : ""}>${n} ${escapeHtml(modeMeta.unitLabel)}</option>`)
                  .join("")}
              </select>
            </div>
          </div>

          <div class="cpb-ai-instant-bar">
            <button
              type="button"
              id="cpb-ai-instant-gen"
              class="btn cpb-ai-instant-btn${st.generating ? " is-loading" : ""}"
              ${st.generating ? "disabled aria-busy=\"true\"" : ""}
            >
              ${renderIcon(st.generating ? "refresh-cw" : "sparkles", st.generating ? "cpb-ui-icon cpb-spin-icon" : "cpb-ui-icon")}
              <span>${st.generating ? "جاري التوليد بالذكاء الاصطناعي..." : "توليد فوري بالذكاء الاصطناعي"}</span>
            </button>
            <div class="cpb-ai-instant-hint">
              ${
                st.generating
                  ? `<span class="cpb-ai-inline-note">${renderIcon("clock", "cpb-ui-icon")} <span>يتم الآن بناء الأسئلة والتحقق من صيغتها تلقائياً...</span></span>`
                  : `<span class="cpb-ai-inline-note">${renderIcon("zap", "cpb-ui-icon")} <span>توليد مباشر ومجاني حتى 5 محاولات يومياً لحسابك المسجّل.</span></span>`
              }
            </div>
          </div>

          ${
            !isSignedInGoogle
              ? `
                <div class="cpb-ai-auth-banner">
                  <div class="cpb-ai-auth-copy">
                    ${renderIcon("lock", "cpb-ui-icon")}
                    <span>التوليد الفوري يتطلب تسجيل الدخول بحساب Google أولاً.</span>
                  </div>
                  <button type="button" id="cpb-ai-instant-login" class="btn btn-secondary btn-xs cpb-ai-icon-btn">
                    ${renderIcon("user", "cpb-ui-icon")}
                    <span>تسجيل الدخول</span>
                  </button>
                </div>
              `
              : ""
          }
        </section>

        ${
          showResultCard
            ? `
              <section id="cpb-ai-result-card" class="cpb-ai-step-card cpb-ai-result-card">
                <div class="cpb-ai-step-title cpb-ai-step-title-compact">
                  <span class="cpb-ai-step-badge is-result">${renderIcon("check-circle", "cpb-ui-icon")}</span>
                  <div class="cpb-ai-title-copy">
                    <strong>المعاينة والحفظ الفوري</strong>
                    <p class="platform-muted-note cpb-ai-subcopy">راجع الأسئلة المولّدة واحفظها لتظهر مباشرةً في قائمة الفئات.</p>
                  </div>
                </div>

                ${validationHtml}

                <div class="cpb-ai-submit-opt">
                  <label class="cpb-ai-check-row">
                    <input type="checkbox" id="cpb-ai-pub-check" ${st.submitForPublic ? "checked" : ""} />
                    <span>
                      <strong class="cpb-ai-inline-heading">${renderIcon("globe", "cpb-ui-icon")} <span>اقتراح الفئة للنشر العام ليراها جميع اللاعبين</span></strong>
                      <small class="platform-muted-note cpb-ai-check-desc">
                        تُحفظ الفئة فوراً في حسابك الخاص لتلعب بها مباشرةً، وعند تفعيل هذا الخيار تُرسل نسخة لمراجعة الإدارة قبل نشرها للجميع.
                      </small>
                    </span>
                  </label>
                  ${
                    !isSignedInGoogle && st.submitForPublic
                      ? `
                        <div class="cpb-ai-auth-banner is-compact">
                          <div class="cpb-ai-auth-copy">
                            ${renderIcon("lock", "cpb-ui-icon")}
                            <span>أنت تلعب كزائر حالياً: ستُحفظ الفئة في متصفحك فوراً، ولاقتراحها للعامة يرجى تسجيل الدخول.</span>
                          </div>
                          <button type="button" id="cpb-ai-google-login" class="btn btn-primary btn-xs cpb-ai-icon-btn">
                            ${renderIcon("user", "cpb-ui-icon")}
                            <span>تسجيل الدخول بجوجل</span>
                          </button>
                        </div>
                      `
                      : ""
                  }
                </div>

                <div class="cpb-ai-save-bar">
                  <button type="button" id="cpb-ai-save-btn" class="btn btn-primary btn-md cpb-ai-icon-btn" ${st.saving || st.generating ? "disabled" : ""}>
                    ${renderIcon(st.saving ? "refresh-cw" : "save", st.saving ? "cpb-ui-icon cpb-spin-icon" : "cpb-ui-icon")}
                    <span>${st.saving ? "جاري الحفظ..." : "حفظ في حسابي واللعب بها فوراً"}</span>
                  </button>
                </div>
              </section>
            `
            : ""
        }

        <details id="cpb-ai-manual-details" class="cpb-ai-manual-details"${st.manualOpen ? " open" : ""}>
          <summary class="cpb-ai-manual-summary">
            <span class="cpb-ai-manual-summary-title">
              ${renderIcon("file-text", "cpb-ui-icon")}
              <span>طريقة النسخ اليدوي (بديل احتياطي)</span>
            </span>
            <span class="cpb-ai-manual-chevron" aria-hidden="true">${renderIcon("chevron-down", "cpb-ui-icon")}</span>
          </summary>

          <div class="cpb-ai-manual-body">
            <p class="platform-muted-note cpb-ai-manual-note">
              يمكنك نسخ الأمر الجاهز ولصقه في Gemini أو ChatGPT أو Claude، ثم لصق رد الـ JSON هنا أو رفع ملف <bdi dir="ltr">.json</bdi>.
            </p>

            <div class="cpb-ai-prompt-wrap">
              <div class="cpb-ai-prompt-bar">
                <span class="cpb-ai-inline-heading">${renderIcon("copy", "cpb-ui-icon")} <span>الأمر الجاهز للنسخ (ببنية مطابقة للعبة)</span></span>
                <button type="button" id="cpb-ai-copy-prompt" class="btn btn-secondary btn-xs cpb-ai-icon-btn">
                  ${renderIcon("copy", "cpb-ui-icon")}
                  <span>نسخ الأمر</span>
                </button>
              </div>
              <textarea id="cpb-ai-prompt-out" class="text-input cpb-ai-prompt-ta" rows="6" dir="ltr" style="text-align:left;" readonly>${escapeHtml(generatedPrompt)}</textarea>
            </div>

            <div class="cpb-ai-manual-import">
              <div class="cpb-ai-import-bar">
                <label for="cpb-ai-json-file" class="btn btn-secondary btn-xs cpb-file-label cpb-ai-icon-btn">
                  ${renderIcon("folder", "cpb-ui-icon")}
                  <span>رفع ملف <bdi dir="ltr">.json</bdi></span>
                </label>
                <input type="file" id="cpb-ai-json-file" accept=".json,application/json,text/plain" hidden />
                <button type="button" id="cpb-ai-validate-btn" class="btn btn-amber btn-xs cpb-ai-icon-btn">
                  ${renderIcon("search", "cpb-ui-icon")}
                  <span>فحص ومعاينة الأسئلة</span>
                </button>
                ${
                  st.rawJson
                    ? `<button type="button" id="cpb-ai-clear-json" class="btn btn-ghost btn-xs cpb-ai-icon-btn">${renderIcon("trash-2", "cpb-ui-icon")}<span>مسح النص</span></button>`
                    : ""
                }
              </div>

              <textarea id="cpb-ai-json-input" class="text-input cpb-ai-json-ta" rows="7" dir="ltr" style="text-align:left;" placeholder='Paste AI JSON response here... { "meta": { ... }, "questions": [ ... ] }'>${escapeHtml(st.rawJson)}</textarea>
            </div>
          </div>
        </details>
      `;

      // أحداث الترويسة والإعدادات
      this.bodyEl.querySelector("#cpb-ai-back")?.addEventListener("click", () => {
        if (st.generating) return;
        this.view = "list";
        this.feedback = { type: "", text: "" };
        this._render();
      });

      this.bodyEl.querySelector("#cpb-ai-game")?.addEventListener("change", (e) => {
        st.gameMode = e.target.value;
        st.targetCategoryId = "";
        st.validation = null;
        this._render();
      });

      this.bodyEl.querySelector("#cpb-ai-action")?.addEventListener("change", (e) => {
        st.actionType = e.target.value;
        st.validation = null;
        this._render();
      });

      this.bodyEl.querySelector("#cpb-ai-target")?.addEventListener("change", (e) => {
        st.targetCategoryId = e.target.value;
        this._updateAiPromptTextarea();
      });

      this.bodyEl.querySelector("#cpb-ai-catname")?.addEventListener("input", (e) => {
        st.categoryName = e.target.value;
        this._updateAiPromptTextarea();
      });

      this.bodyEl.querySelector("#cpb-ai-count")?.addEventListener("change", (e) => {
        st.count = Number(e.target.value) || 20;
        this._updateAiPromptTextarea();
      });

      // زر التوليد الفوري بالذكاء الاصطناعي
      this.bodyEl.querySelector("#cpb-ai-instant-gen")?.addEventListener("click", () => {
        this._handleInstantAiGenerate();
      });

      // زر تسجيل الدخول من شريط التوليد الفوري أو شريط النشر العام
      const bindGoogleLogin = (selector) => {
        this.bodyEl.querySelector(selector)?.addEventListener("click", async () => {
          const cloud = window.SeenJeemCloudSync;
          if (cloud && typeof cloud.signInWithGoogle === "function") {
            try {
              await cloud.signInWithGoogle();
              this._toast("تم تسجيل الدخول بحساب Google بنجاح", "success");
              this.feedback = { type: "", text: "" };
              this._render();
            } catch (_err) {
              this._toast("لم يكتمل تسجيل الدخول.", "warning");
            }
          }
        });
      };
      bindGoogleLogin("#cpb-ai-instant-login");
      bindGoogleLogin("#cpb-ai-google-login");

      // تتبع حالة فتح/طي قسم النسخ اليدوي
      this.bodyEl.querySelector("#cpb-ai-manual-details")?.addEventListener("toggle", (e) => {
        st.manualOpen = Boolean(e.currentTarget && e.currentTarget.open);
      });

      // أحداث قسم النسخ اليدوي الاحتياطي
      this.bodyEl.querySelector("#cpb-ai-copy-prompt")?.addEventListener("click", async (e) => {
        const promptTa = this.bodyEl.querySelector("#cpb-ai-prompt-out");
        const text = promptTa ? promptTa.value : generatedPrompt;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          } else if (promptTa) {
            promptTa.select();
            document.execCommand("copy");
          }
          const btn = e.currentTarget;
          btn.innerHTML = `${renderIcon("check", "cpb-ui-icon")}<span>تم النسخ</span>`;
          this._toast("تم نسخ الأمر — الصقه في Gemini أو ChatGPT أو Claude", "success");
          setTimeout(() => {
            if (btn && btn.isConnected) {
              btn.innerHTML = `${renderIcon("copy", "cpb-ui-icon")}<span>نسخ الأمر</span>`;
            }
          }, 2200);
        } catch (_err) {
          this._toast("حدّد النص واضغط Ctrl+C للنسخ.", "warning");
        }
      });

      const jsonTa = this.bodyEl.querySelector("#cpb-ai-json-input");
      jsonTa?.addEventListener("input", (e) => {
        st.rawJson = e.target.value;
      });

      this.bodyEl.querySelector("#cpb-ai-json-file")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          st.rawJson = await file.text();
          this._runAiValidation();
          this._render();
          const resultEl = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-result-card");
          if (resultEl && typeof resultEl.scrollIntoView === "function") {
            resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        } catch (_err) {
          this._setFeedback("error", "تعذّر قراءة الملف المختار.");
        }
        e.target.value = "";
      });

      this.bodyEl.querySelector("#cpb-ai-clear-json")?.addEventListener("click", () => {
        st.rawJson = "";
        st.validation = null;
        this._render();
      });

      this.bodyEl.querySelector("#cpb-ai-validate-btn")?.addEventListener("click", () => {
        if (jsonTa) st.rawJson = jsonTa.value;
        this._runAiValidation();
        this._render();
        const resultEl = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-result-card");
        if (resultEl && typeof resultEl.scrollIntoView === "function") {
          resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });

      this.bodyEl.querySelector("#cpb-ai-pub-check")?.addEventListener("change", (e) => {
        st.submitForPublic = Boolean(e.target.checked);
        this._render();
      });

      this.bodyEl.querySelector("#cpb-ai-save-btn")?.addEventListener("click", async () => {
        if (jsonTa) st.rawJson = jsonTa.value;
        const valRes = this._runAiValidation();
        if (!valRes || !valRes.ok) {
          this._render();
          return;
        }

        st.saving = true;
        this._render();

        try {
          const saveRes = await studio.manager.savePrivateCategory(valRes.data, {
            submitForPublic: Boolean(st.submitForPublic)
          });
          this._notifyAppPacksChanged();
          st.saving = false;
          st.rawJson = "";
          st.validation = null;
          this.view = "list";

          const d = saveRes.entry;
          const gm = studio.getGameModeMeta(d.gameMode);
          let msg = `تم حفظ «${d.categoryName}» (${d.questions.length} ${gm.unitLabel}) في حسابك الخاص وهي جاهزة للعب فوراً في ${gm.shortLabel}.`;
          if (st.submitForPublic) {
            if (saveRes.submissionResult && saveRes.submissionResult.ok) {
              msg += " كما تم إرسالها لإدارة تعليلة لمراجعتها ونشرها للجميع.";
            } else if (saveRes.submissionResult && saveRes.submissionResult.requiresLogin) {
              msg += " (ملاحظة: لاقتراحها للنشر العام، سجّل الدخول بحساب Google ثم اضغط «اقتراح للعامة» بجانب الفئة).";
            }
          }
          this.feedback = { type: "success", text: msg };
          this._toast(`تم حفظ الفئة «${d.categoryName}» بنجاح`, "success");
          this._render();
        } catch (err) {
          st.saving = false;
          this.feedback = { type: "error", text: (err && err.message) || "تعذّر حفظ الفئة." };
          this._render();
        }
      });
    }

    _updateAiPromptTextarea() {
      const studio = window.AlMaidanAICategoryStudio;
      const promptTa = this.bodyEl && this.bodyEl.querySelector("#cpb-ai-prompt-out");
      if (!studio || !promptTa) return;
      const st = this.aiState;
      const existingCats = studio.getExistingCategoriesForGame(st.gameMode);
      const selectedTarget = existingCats.find((c) => c.id === st.targetCategoryId) || null;
      promptTa.value = studio.buildPrompt({
        gameMode: st.gameMode,
        actionType: st.actionType,
        categoryName: st.categoryName,
        targetCategoryId: st.targetCategoryId,
        targetCategoryName: selectedTarget ? selectedTarget.name : "",
        count: st.count
      });
    }

    _runAiValidation() {
      const studio = window.AlMaidanAICategoryStudio;
      if (!studio) return null;
      const st = this.aiState;
      const existingCats = studio.getExistingCategoriesForGame(st.gameMode);
      const selectedTarget = existingCats.find((c) => c.id === st.targetCategoryId) || null;
      const res = studio.parseAndValidateAICategoryJSON(st.rawJson, {
        gameMode: st.gameMode,
        actionType: st.actionType,
        categoryName: st.categoryName,
        targetCategoryId: st.targetCategoryId,
        targetCategoryName: selectedTarget ? selectedTarget.name : ""
      });
      st.validation = res;
      return res;
    }
  }

  window.SeenJeemCustomPackBuilder = new CustomPackBuilder();
})();
