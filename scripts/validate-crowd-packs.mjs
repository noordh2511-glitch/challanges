#!/usr/bin/env node
/**
 * scripts/validate-crowd-packs.mjs
 *
 * Validates ALL 14 unified Crowd Challenge ("تحدي الجمهور") packs and 420 questions:
 * - Legacy merged pack `sports_arts` is completely removed
 * - Total 14 thematic packs (+ 'all' = 15) — all modularized in src/data/crowd-packs/
 * - Every single one of the 14 thematic packs has EXACTLY 30 questions (14 × 30 = 420)
 * - Every single one of the 420 questions has 6–8 answers sorted descending summing to EXACTLY 100
 * - Every answer across all 420 questions has a non-empty `aliases` array
 * - Zero duplicate question IDs or duplicate question texts across ALL 420 questions
 * - Every pack cover photo exists on disk
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const PACK_FILES = [
  "src/data/crowd-packs/daily_life.js",
  "src/data/crowd-packs/food_kitchen.js",
  "src/data/crowd-packs/habits_awkward.js",
  "src/data/crowd-packs/family_challenge.js",
  "src/data/crowd-packs/crowd-work-uni.js",
  "src/data/crowd-packs/crowd-tech-social.js",
  "src/data/crowd-packs/crowd-cars-driving.js",
  "src/data/crowd-packs/crowd-travel-airport.js",
  "src/data/crowd-packs/crowd-shopping-money.js",
  "src/data/crowd-packs/crowd-weddings-events.js",
  "src/data/crowd-packs/crowd-nostalgia-childhood.js",
  "src/data/crowd-packs/crowd-hangouts-cafes.js",
  "src/data/crowd-packs/crowd-sports.js",
  "src/data/crowd-packs/crowd-entertainment.js"
];

function normAr(s) {
  return String(s || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/^سالنا 100 شخص[:：]?\s*/i, "")
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

const sandbox = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, console };
for (const rel of PACK_FILES) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox);
}
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "src/data/familyFeudQuestions.js"), "utf8"), sandbox);

const bank = sandbox.window.SeenJeemFamilyFeudBank;
const packs = bank.getPackList();
const allQs = bank.getAllQuestions();
const errors = [];

console.log(`Loaded packs: ${packs.length} (${packs.length - 1} thematic + 'all') | Total questions: ${allQs.length}`);

// Ensure legacy `sports_arts` is fully removed
if (packs.some((p) => p.id === "sports_arts")) {
  errors.push("Legacy pack `sports_arts` still exists in FEUD_PACKS!");
}
if (allQs.some((q) => q.pack === "sports_arts")) {
  errors.push("Legacy questions with pack `sports_arts` still exist!");
}
if (packs.length !== 15) {
  errors.push(`Expected 15 total pack entries (14 thematic + 'all'), got ${packs.length}`);
}
if (allQs.length !== 420) {
  errors.push(`Expected 420 total questions (14 × 30), got ${allQs.length}`);
}

const expectedPackIds = [
  "daily_life",
  "food_kitchen",
  "habits_awkward",
  "family_challenge",
  "crowd-work-uni",
  "crowd-tech-social",
  "crowd-cars-driving",
  "crowd-travel-airport",
  "crowd-shopping-money",
  "crowd-weddings-events",
  "crowd-nostalgia-childhood",
  "crowd-hangouts-cafes",
  "crowd-sports",
  "crowd-entertainment"
];

for (const pid of expectedPackIds) {
  const meta = packs.find((p) => p.id === pid);
  if (!meta) {
    errors.push(`Missing pack in FEUD_PACKS: ${pid}`);
    continue;
  }
  const qs = bank.getQuestionsByPack(pid);
  if (qs.length !== 30) {
    errors.push(`Pack ${pid} has ${qs.length} questions (expected 30)`);
  }
  if (!meta.coverPhoto || !fs.existsSync(path.join(ROOT, meta.coverPhoto))) {
    errors.push(`Missing coverPhoto on disk for ${pid}: ${meta.coverPhoto}`);
  }
  qs.forEach((q) => {
    if (q.answers.length < 6 || q.answers.length > 8) {
      errors.push(`${q.id}: has ${q.answers.length} answers (expected 6–8)`);
    }
    const sum = q.answers.reduce((acc, a) => acc + Number(a.points || 0), 0);
    if (sum !== 100) {
      errors.push(`${q.id}: points sum = ${sum} (expected 100)`);
    }
    for (let i = 1; i < q.answers.length; i++) {
      if (q.answers[i].points > q.answers[i - 1].points) {
        errors.push(`${q.id}: answers not sorted descending at index ${i}`);
      }
    }
    q.answers.forEach((a, idx) => {
      if (!Array.isArray(a.aliases) || a.aliases.length === 0) {
        errors.push(`${q.id} answer #${idx + 1}: missing aliases`);
      }
    });
  });
  console.log(`OK | ${pid.padEnd(26)} | ${qs.length} questions | cover=${meta.coverPhoto}`);
}

// Verify cover photo on 'all' pack as well
const allMeta = packs.find((p) => p.id === "all");
if (!allMeta || !allMeta.coverPhoto || !fs.existsSync(path.join(ROOT, allMeta.coverPhoto))) {
  errors.push(`Missing coverPhoto on disk for 'all': ${allMeta?.coverPhoto}`);
}

// Check uniqueness across ALL 420 questions
const seenIds = new Set();
const seenNormTexts = new Map();
for (const q of allQs) {
  if (seenIds.has(q.id)) errors.push(`Duplicate ID: ${q.id}`);
  seenIds.add(q.id);
  const n = normAr(q.question);
  if (seenNormTexts.has(n)) {
    errors.push(`Duplicate question text: ${q.id} duplicates ${seenNormTexts.get(n)} ("${q.question}")`);
  } else {
    seenNormTexts.set(n, q.id);
  }
}

// Verify backward-compatible IDs & legacy sports_arts mapping
for (const id of ["daily_life", "food_kitchen", "habits_awkward", "family_challenge"]) {
  if (bank.normalizePackId(id) !== id) {
    errors.push(`normalizePackId('${id}') returned '${bank.normalizePackId(id)}' instead of '${id}'`);
  }
}
if (bank.normalizePackId("sports_arts") === "sports_arts") {
  errors.push("normalizePackId('sports_arts') still returns 'sports_arts'!");
}

if (errors.length > 0) {
  console.error(`\nVALIDATION FAILED (${errors.length} errors):`);
  errors.forEach((e) => console.error("  - " + e));
  process.exit(1);
} else {
  console.log(`\nALL CHECKS PASSED! 14 unified packs × 30 questions = ${allQs.length} unique questions, 100% sum=100, 100% aliases, 0 duplicates, all covers verified on disk!`);
}
