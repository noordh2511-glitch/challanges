#!/usr/bin/env node
/**
 * أداة حصر وتصدير جميع أسئلة الفيديو في وضع سين جيم (Taaleelah)
 * تُخرج ملفين في data/seen-jeem/:
 *   1) video-questions-audit.json
 *   2) video-questions-audit.csv (UTF-8 مع BOM لفتح العربية بسلاسة في Excel)
 */
const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const categoriesDir = path.join(rootDir, "data", "seen-jeem", "categories");
const outJsonPath = path.join(rootDir, "data", "seen-jeem", "video-questions-audit.json");
const outCsvPath = path.join(rootDir, "data", "seen-jeem", "video-questions-audit.csv");

function csvEscape(val) {
  if (val === undefined || val === null) return "";
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function main() {
  const files = fs
    .readdirSync(categoriesDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const items = [];
  const byCategory = {};
  const byMode = {};

  for (const file of files) {
    const fullPath = path.join(categoriesDir, file);
    const raw = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    const questions = Array.isArray(raw) ? raw : raw.questions || raw.items || [];
    const categoryId = String(raw.id || file.replace(/\.json$/i, "")).trim();
    const categoryName = String(raw.title || raw.name || categoryId).trim();

    for (const q of questions) {
      if (!q || typeof q !== "object") continue;
      const isVideo =
        String(q.visualType || "").toLowerCase() === "video" ||
        Boolean(
          q.videoUrl ||
            q.videoId ||
            q.videoType ||
            q.videoMode ||
            q.questionEndTime !== undefined ||
            q.stopBeforeAnswer !== undefined
        );
      if (!isVideo) continue;

      const videoType = String(q.videoType || (q.videoId ? "youtube" : "mp4")).trim().toLowerCase();
      const videoId = String(q.videoId || "").trim();
      const videoUrl =
        String(q.videoUrl || "").trim() ||
        (videoType === "youtube" && videoId ? `https://www.youtube.com/watch?v=${videoId}` : "");
      const videoMode = String(q.videoMode || "scene-question").trim().toLowerCase();
      const startTime = Number.isFinite(Number(q.startTime)) ? Number(q.startTime) : 0;
      const endTime =
        q.endTime !== undefined && q.endTime !== null && q.endTime !== "" && Number.isFinite(Number(q.endTime))
          ? Number(q.endTime)
          : null;
      const explicitQuestionEnd =
        q.questionEndTime !== undefined &&
        q.questionEndTime !== null &&
        q.questionEndTime !== "" &&
        Number.isFinite(Number(q.questionEndTime))
          ? Number(q.questionEndTime)
          : q.stopBeforeAnswer !== undefined &&
              q.stopBeforeAnswer !== null &&
              q.stopBeforeAnswer !== "" &&
              Number.isFinite(Number(q.stopBeforeAnswer))
            ? Number(q.stopBeforeAnswer)
            : null;
      const answerEndTime =
        q.answerEndTime !== undefined &&
        q.answerEndTime !== null &&
        q.answerEndTime !== "" &&
        Number.isFinite(Number(q.answerEndTime))
          ? Number(q.answerEndTime)
          : q.revealEndTime !== undefined &&
              q.revealEndTime !== null &&
              q.revealEndTime !== "" &&
              Number.isFinite(Number(q.revealEndTime))
            ? Number(q.revealEndTime)
            : null;

      const effectiveStop = explicitQuestionEnd !== null ? explicitQuestionEnd : endTime;
      const currentDurationSec =
        effectiveStop !== null && effectiveStop > startTime ? Number((effectiveStop - startTime).toFixed(2)) : null;

      byCategory[categoryId] = {
        categoryId,
        categoryName,
        categoryFile: file,
        count: (byCategory[categoryId] ? byCategory[categoryId].count : 0) + 1
      };
      byMode[videoMode] = (byMode[videoMode] || 0) + 1;

      items.push({
        categoryId,
        categoryName,
        categoryFile: file,
        questionId: String(q.id || "").trim(),
        points: Number(q.points) || 200,
        videoMode,
        videoType,
        question: String(q.question || "").trim(),
        answer: String(q.answer || "").trim(),
        videoUrl,
        videoId,
        startTime,
        questionEndTime: explicitQuestionEnd,
        endTime,
        answerEndTime,
        currentDurationSec,
        disabled: q.disabled === true
      });
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    sourceDir: "data/seen-jeem/categories",
    totalCategoryFilesScanned: files.length,
    totalVideoCategories: Object.keys(byCategory).length,
    totalVideoQuestions: items.length,
    byMode,
    categoriesSummary: Object.values(byCategory).sort((a, b) => b.count - a.count || a.categoryId.localeCompare(b.categoryId)),
    questions: items
  };

  fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2) + "\n", "utf8");

  const headers = [
    "categoryId",
    "categoryName",
    "categoryFile",
    "questionId",
    "points",
    "videoMode",
    "videoType",
    "question",
    "answer",
    "videoUrl",
    "videoId",
    "startTime",
    "questionEndTime",
    "endTime",
    "answerEndTime",
    "currentDurationSec",
    "disabled"
  ];
  const csvLines = [headers.join(",")];
  for (const row of items) {
    csvLines.push(headers.map((h) => csvEscape(row[h])).join(","));
  }
  fs.writeFileSync(outCsvPath, "\uFEFF" + csvLines.join("\r\n") + "\r\n", "utf8");

  console.log(`Exported ${items.length} video questions across ${Object.keys(byCategory).length} categories.`);
  console.log(`JSON: ${outJsonPath}`);
  console.log(`CSV : ${outCsvPath}`);
}

main();
