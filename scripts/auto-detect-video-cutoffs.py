#!/usr/bin/env python3
"""
خط أتمتة قابل للاستئناف لضبط questionEndTime و answerEndTime لأسئلة الفيديو في سين جيم (Taaleelah).

الاستخدام:
  1) اختبار عينة أولية (15 سؤالاً تشمل إجبارياً مشهد نجيب وعادل في الفصول الأربعة):
     python scripts/auto-detect-video-cutoffs.py --pilot 15

  2) التشغيل الكامل على جميع أسئلة scene-question (405 أسئلة، قابل للاستئناف):
     python scripts/auto-detect-video-cutoffs.py

  3) التطبيق الآمن (HIGH + الـ 122 سؤال complete-scene الموحّدة) وتصدير قائمة المراجعة اليدوية:
     python scripts/auto-detect-video-cutoffs.py --apply
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import glob
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_AUDIT_FILE = ROOT_DIR / "data" / "seen-jeem" / "video-questions-audit.json"
DEFAULT_PROGRESS_FILE = ROOT_DIR / "work" / "video-cutoffs-progress.json"
CATEGORIES_DIR = ROOT_DIR / "data" / "seen-jeem" / "categories"
MANUAL_REVIEW_JSON = ROOT_DIR / "data" / "seen-jeem" / "video-cutoffs-manual-review.json"
MANUAL_REVIEW_CSV = ROOT_DIR / "data" / "seen-jeem" / "video-cutoffs-manual-review.csv"
MODELS_DIR = ROOT_DIR / "work" / "models"
WHISPER_GGML_MODELS = {
    "tiny": ("ggml-tiny-q5_1.bin", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin"),
    "base": ("ggml-base-q5_1.bin", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin"),
    "small": ("ggml-small-q5_1.bin", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin"),
    "medium": ("ggml-medium-q5_0.bin", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium-q5_0.bin"),
}
SILERO_VAD_MODEL = (
    "ggml-silero-v5.1.2.bin",
    "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin",
)

MANDATORY_PILOT_IDS = [
    "sh21-sy-social-vid-19",  # مشهد نجيب وعادل في الفصول الأربعة: «خارج الدائرة كلها»
    "sh21-sy-fosool-vid-02",  # نجيب في الفصول الأربعة (scene-question)
    "sh21-sy-fosool-vid-03",  # نجيب في الفصول الأربعة: حرب أكتوبر 1973 (scene-question)
    "sh21-sy-social-vid-21",  # نجيب ونزار قباني (scene-question)
]

# كلمات التوقف العربية الشائعة (لا تكفي وحدها كمطابقة HIGH)
AR_STOPWORDS = {
    "في", "من", "الي", "علي", "عن", "مع", "هذا", "هذه", "ذلك", "تلك", "هولاء",
    "هو", "هي", "هم", "هن", "انا", "انت", "نحن", "ان", "انها", "انه", "انهم",
    "كان", "كانت", "كانوا", "يكون", "تكون", "ليس", "ليست", "ما", "لا", "لم", "لن",
    "قد", "لقد", "كل", "بعض", "غير", "عند", "بعد", "قبل", "بين", "حتي", "او", "ام",
    "ثم", "كما", "لكن", "بل", "اي", "التي", "الذي", "الذين", "اللواتي", "اللاتي",
    "حيث", "كيف", "متي", "اين", "لماذا", "ماذا", "منه", "منها", "فيه", "فيها",
    "عليه", "عليها", "له", "لها", "لهم", "به", "بها", "بهم", "اليها", "اليه",
    "فقط", "ايضا", "جدا", "هنا", "هناك", "لان", "لانه", "لانها", "عندما", "حين",
    "اثناء", "خلال", "ضد", "نحو", "فوق", "تحت", "امام", "خلف", "داخل", "حول",
    "ال", "و", "ف", "ب", "ل", "ك", "يا", "لو", "اذا", "انما", "انه", "كانه",
    "مش", "مو", "يعني", "بس", "ده", "دي", "شو", "ايش", "ليش", "وين", "هيك",
    "انه", "عليك", "عشان", "علشان", "اللي", "يلي", "اللي", "كده", "كدا",
    "شي", "شيء", "احد", "واحد", "واحده", "شخص", "الناس", "العالم", "المشهد",
    "عام", "سنه", "يوم", "وقت", "مره", "اول", "ثاني", "اخر", "اكثر", "اقل",
}

AR_NUM_ALIASES = {
    "0": ["صفر"],
    "1": ["واحد", "وحده", "واحده"],
    "2": ["اثنين", "اتنين", "اثنان", "تنين"],
    "3": ["ثلاثه", "تلاته", "ثلاث", "تلات"],
    "4": ["اربعه", "اربع"],
    "5": ["خمسه", "خمس"],
    "6": ["سته", "ست"],
    "7": ["سبعه", "سبع"],
    "8": ["ثمانيه", "تمانيه", "ثمان", "تمان"],
    "9": ["تسعه", "تسع"],
    "10": ["عشره", "عشر"],
    "12": ["اثنا", "اطنعش", "اتناشر", "اثني"],
    "15": ["خمستاشر", "خمسطعش"],
    "20": ["عشرين", "عشرون"],
    "30": ["ثلاثين", "تلاتين"],
    "40": ["اربعين"],
    "50": ["خمسين"],
    "60": ["ستين"],
    "70": ["سبعين"],
    "80": ["ثمانين", "تمانين"],
    "90": ["تسعين"],
    "100": ["ميه", "مايه", "مائه", "مئه"],
    "500": ["خمسميه", "خمسمائه"],
    "1000": ["الف"],
    "2000": ["الفين", "الفان"],
    "1973": ["ثلاثه وسبعين", "تلاته وسبعين", "سبعين", "تشرين", "اكتوبر"],
}

AR_DIACRITICS_RE = re.compile(r"[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")
NON_WORD_RE = re.compile(r"[^\w\s\u0600-\u06FF]", re.UNICODE)
WHITESPACE_RE = re.compile(r"\s+")
AR_DIGITS_TRANS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def find_ffmpeg_dir() -> Optional[str]:
    """يعثر على مجلد ffmpeg سواء في PATH أو ضمن تثبيت winget المحلي."""
    ff = shutil.which("ffmpeg")
    if ff:
        return str(Path(ff).parent)
    local_app = os.environ.get("LOCALAPPDATA", "")
    candidates = []
    if local_app:
        candidates.extend(glob.glob(os.path.join(local_app, "Microsoft", "WinGet", "Packages", "*FFmpeg*", "**", "ffmpeg.exe"), recursive=True))
        candidates.extend(glob.glob(os.path.join(local_app, "Microsoft", "WinGet", "Links", "ffmpeg.exe")))
    candidates.extend(glob.glob(r"C:\ffmpeg\**\ffmpeg.exe", recursive=True))
    for c in candidates:
        if os.path.isfile(c):
            return str(Path(c).parent)
    return None


def detect_ffmpeg_whisper_support(ffmpeg_dir: Optional[str]) -> bool:
    """يتحقق مما إذا كان ffmpeg المثبّت يحتوي فلتر whisper المدمج (FFmpeg 8+/9+)."""
    ff_bin = os.path.join(ffmpeg_dir, "ffmpeg.exe") if ffmpeg_dir else (shutil.which("ffmpeg") or "ffmpeg")
    try:
        r = subprocess.run([ff_bin, "-hide_banner", "-filters"], capture_output=True, text=True, timeout=10)
        return " whisper " in (r.stdout or "")
    except Exception:
        return False


def ensure_ggml_model(model_name: str) -> Tuple[Path, Optional[Path]]:
    """يتأكد من وجود نموذج whisper.cpp (ggml) ونموذج Silero VAD داخل work/models/."""
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    fname, url = WHISPER_GGML_MODELS.get(model_name, WHISPER_GGML_MODELS["small"])
    m_path = MODELS_DIR / fname
    if not m_path.exists() or m_path.stat().st_size < 1_000_000:
        print(f"[setup] Downloading whisper.cpp model {fname}...", flush=True)
        urllib.request.urlretrieve(url, m_path)

    vad_fname, vad_url = SILERO_VAD_MODEL
    vad_path = MODELS_DIR / vad_fname
    if not vad_path.exists() or vad_path.stat().st_size < 100_000:
        try:
            print(f"[setup] Downloading Silero VAD model {vad_fname}...", flush=True)
            urllib.request.urlretrieve(vad_url, vad_path)
        except Exception:
            vad_path = None
    return m_path, (vad_path if vad_path and vad_path.exists() else None)


def ensure_dependencies(install_missing: bool = True) -> Dict[str, Any]:
    """يتحقق من توفر yt-dlp و ffmpeg و faster-whisper (أو ffmpeg whisper.cpp المدمج) و youtube-transcript-api."""
    status: Dict[str, Any] = {}
    ffmpeg_dir = find_ffmpeg_dir()
    if ffmpeg_dir and ffmpeg_dir not in os.environ.get("PATH", ""):
        os.environ["PATH"] = ffmpeg_dir + os.pathsep + os.environ.get("PATH", "")
    status["ffmpeg_dir"] = ffmpeg_dir
    status["ffmpeg_whisper"] = detect_ffmpeg_whisper_support(ffmpeg_dir)

    for mod_name, pip_name in [("yt_dlp", "yt-dlp"), ("youtube_transcript_api", "youtube-transcript-api")]:
        try:
            __import__(mod_name)
            status[pip_name] = "ok"
        except ImportError:
            if not install_missing:
                status[pip_name] = "missing"
                continue
            print(f"[setup] Installing {pip_name} via pip...", flush=True)
            subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet", pip_name])
            status[pip_name] = "installed"

    # اختبار faster-whisper (مع بديل تلقائي لـ ffmpeg whisper.cpp إذا حجبت سياسة ويندوز DLLs)
    try:
        from faster_whisper import WhisperModel  # noqa: F401
        status["whisper_backend"] = "faster_whisper"
    except Exception as exc:
        if status["ffmpeg_whisper"]:
            status["whisper_backend"] = "ffmpeg_whisper_cpp"
            status["faster_whisper_note"] = f"fallback_to_ffmpeg_whisper ({type(exc).__name__})"
        else:
            status["whisper_backend"] = "unavailable"
            status["faster_whisper_note"] = str(exc)[:160]

    return status


def normalize_ar(text: str) -> str:
    """تطبيع النص العربي للمطابقة الدقيقة."""
    if not text:
        return ""
    s = str(text).translate(AR_DIGITS_TRANS)
    s = AR_DIACRITICS_RE.sub("", s)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ٱ", "ا")
    s = s.replace("ة", "ه").replace("ى", "ي").replace("ئ", "ي").replace("ؤ", "و")
    # توحيد الهمزات الوسطية الشائعة في اللهجات (دائرة -> دايره)
    s = NON_WORD_RE.sub(" ", s)
    s = WHITESPACE_RE.sub(" ", s).strip().lower()
    return s


def stem_ar_token(tok: str) -> str:
    """إزالة السوابق واللواحق العربية البسيطة للمقارنة (بما فيها الضمائر المتصلة مثل ابنته/بنتي)."""
    if not tok or len(tok) <= 3:
        return tok
    t = tok
    for pref in ("وال", "فال", "بال", "كال", "لل", "ال"):
        if t.startswith(pref) and len(t) - len(pref) >= 3:
            t = t[len(pref):]
            break
    else:
        for p in ("و", "ف", "ب", "ل"):
            if t.startswith(p) and len(t) >= 5:
                t = t[1:]
                break
    # توحيد همزة الوصل في الكلمات الشائعة (ابنته -> بنته، ابنه -> بنه، اسمه -> سمه)
    if t.startswith("ابن") and len(t) >= 4:
        t = t[1:]
    # إزالة الضمائر المتصلة الشائعة في نهاية الكلمة (ه، ها، ي، نا، هم، هن، كم) إذا بقي جذر >= 3 أحرف
    for suf in ("هم", "هن", "كم", "نا", "ها"):
        if t.endswith(suf) and len(t) - len(suf) >= 3:
            t = t[:-len(suf)]
            break
    else:
        if len(t) >= 4 and t[-1] in ("ه", "ي", "ك"):
            t = t[:-1]
    return t


def token_similarity(a: str, b: str) -> float:
    """درجة تشابه بين كلمتين عربيتين مع مراعاة السوابق واختلافات اللهجة (مثل الدائرة/الدايرة)."""
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    sa, sb = stem_ar_token(a), stem_ar_token(b)
    if sa == sb:
        return 0.96
    # تسامح مع أرقام / مرادفات رقمية
    if a in AR_NUM_ALIASES and (b in AR_NUM_ALIASES[a] or sb in AR_NUM_ALIASES[a]):
        return 0.94
    if b in AR_NUM_ALIASES and (a in AR_NUM_ALIASES[b] or sa in AR_NUM_ALIASES[b]):
        return 0.94
    # مقارنة شبه جذرية (دائرة/دايرة -> دايره/دائره)
    if len(sa) >= 3 and len(sb) >= 3:
        if sa in sb or sb in sa:
            ratio_sub = min(len(sa), len(sb)) / max(len(sa), len(sb))
            if ratio_sub >= 0.72:
                return 0.88
    return SequenceMatcher(None, sa, sb).ratio()


def build_answer_variants(answer: str, question: str) -> Dict[str, Any]:
    """يستخرج عبارات الجواب وكلماته المفتاحية المميزة (مع استبعاد كلمات السؤال المتكررة)."""
    raw_ans = str(answer or "").strip()
    q_norm = normalize_ar(question or "")
    q_stems = {stem_ar_token(t) for t in q_norm.split() if len(t) >= 2}

    # استخراج نصوص داخل الأقواس كبدائل (مثل: حرب أكتوبر (تشرين) 1973)
    paren_parts = re.findall(r"\(([^)]+)\)", raw_ans)
    without_parens = re.sub(r"\([^)]*\)", " ", raw_ans)

    # تقسيم البدائل عند الفاصلة أو «أو» أو «/»
    candidate_phrases: List[str] = []
    for base in [without_parens, raw_ans] + paren_parts:
        for chunk in re.split(r"[/،,|؛—–-]", base):
            c_norm = normalize_ar(chunk)
            if c_norm and c_norm not in candidate_phrases:
                candidate_phrases.append(c_norm)

    # الكلمات المفتاحية المميزة في الجواب
    all_ans_tokens = [t for t in normalize_ar(raw_ans).split() if len(t) >= 2]
    content_tokens: List[str] = []
    distinctive_tokens: List[str] = []
    seen_stems = set()
    for t in all_ans_tokens:
        st = stem_ar_token(t)
        if t in AR_STOPWORDS or st in AR_STOPWORDS:
            continue
        if st in seen_stems:
            continue
        seen_stems.add(st)
        content_tokens.append(t)
        if st not in q_stems:
            distinctive_tokens.append(t)

    # إضافة المرادفات الرقمية للبحث
    expanded_phrases = list(candidate_phrases)
    for tok in distinctive_tokens:
        if tok in AR_NUM_ALIASES:
            for alias in AR_NUM_ALIASES[tok]:
                if alias not in expanded_phrases:
                    expanded_phrases.append(alias)

    return {
        "normalized_answer": normalize_ar(raw_ans),
        "phrases": expanded_phrases,
        "content_tokens": content_tokens,
        "distinctive_tokens": distinctive_tokens if distinctive_tokens else content_tokens,
        "question_stems": q_stems,
    }


def match_answer_in_words(
    words: List[Dict[str, Any]],
    answer: str,
    question: str,
    start_time: float,
    end_time: float,
) -> Dict[str, Any]:
    """
    يطابق الجواب داخل قائمة كلمات ذات طوابع زمنية:
    words = [{"word": str, "norm": str, "start": float (absolute sec), "end": float}]
    يُرجع تصنيف الثقة والتوقيت المقترح.
    """
    if not words:
        return {
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "no_speech_detected",
            "answerSpokenAt": None,
            "questionEndTime": None,
            "matchedText": "",
            "matchScore": 0.0,
        }

    variants = build_answer_variants(answer, question)
    phrases = variants["phrases"]
    distinctive = variants["distinctive_tokens"]
    content_tokens = variants["content_tokens"]

    # تصفية الكلمات ضمن [start_time - 0.5, end_time + 1.5]
    clip_words = [
        w for w in words
        if w.get("norm") and (w["start"] >= start_time - 0.5) and (w["start"] <= end_time + 1.5)
    ]
    if not clip_words:
        return {
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "no_speech_in_clip_window",
            "answerSpokenAt": None,
            "questionEndTime": None,
            "matchedText": "",
            "matchScore": 0.0,
        }

    best_phrase_match: Optional[Dict[str, Any]] = None

    # 1) مطابقة العبارات متعددة الكلمات (sliding window مع تسامح كلمات فجوة <= 2)
    for phrase in phrases:
        p_tokens = [t for t in phrase.split() if len(t) >= 2 and t not in AR_STOPWORDS]
        if len(p_tokens) < 2:
            continue
        m = len(p_tokens)
        # بحث عن أفضل تطابق مرتب (أو شبه مرتب) ضمن نافذة بطول m + 3 كلمات
        for i in range(len(clip_words)):
            first_sim = token_similarity(p_tokens[0], clip_words[i]["norm"])
            if first_sim < 0.78:
                continue
            window_end = min(len(clip_words), i + m + 4)
            matched_indices = [i]
            sims = [first_sim]
            cursor = i + 1
            for pt in p_tokens[1:]:
                best_j = -1
                best_s = 0.0
                for j in range(cursor, min(window_end, cursor + 4)):
                    s = token_similarity(pt, clip_words[j]["norm"])
                    if s > best_s:
                        best_s = s
                        best_j = j
                if best_j >= 0 and best_s >= 0.78:
                    matched_indices.append(best_j)
                    sims.append(best_s)
                    cursor = best_j + 1
            hit_count = len(matched_indices)
            coverage = hit_count / m
            span_sec = clip_words[matched_indices[-1]]["start"] - clip_words[matched_indices[0]]["start"]
            if hit_count >= 2 and coverage >= 0.5 and span_sec <= 6.5:
                avg_sim = sum(sims) / len(sims)
                # تحقق كم كلمة مميزة (ليست من السؤال) طابقت
                non_q_hits = sum(
                    1 for idx_pos, k_idx in enumerate(matched_indices)
                    if stem_ar_token(clip_words[k_idx]["norm"]) not in variants["question_stems"]
                )
                score = avg_sim * 0.5 + coverage * 0.35 + min(1.0, hit_count / 3.0) * 0.15
                if non_q_hits == 0:
                    score *= 0.65
                cand = {
                    "type": "phrase",
                    "score": round(score, 3),
                    "hit_count": hit_count,
                    "non_q_hits": non_q_hits,
                    "coverage": round(coverage, 3),
                    "start": clip_words[matched_indices[0]]["start"],
                    "end": clip_words[matched_indices[-1]]["end"],
                    "matchedText": " ".join(clip_words[k]["word"] for k in range(matched_indices[0], matched_indices[-1] + 1)),
                }
                if best_phrase_match is None or cand["score"] > best_phrase_match["score"] or (
                    abs(cand["score"] - best_phrase_match["score"]) < 0.03 and cand["start"] < best_phrase_match["start"]
                ):
                    best_phrase_match = cand

    # 2) مطابقة مجموعة الكلمات المفتاحية المميزة ضمن نافذة زمنية (حتى لو اختل الترتيب قليلاً بالعامية)
    best_bag_match: Optional[Dict[str, Any]] = None
    if len(distinctive) >= 1:
        hits_by_tok: List[Tuple[str, List[Tuple[int, float]]]] = []
        for dt_tok in distinctive:
            tok_hits = []
            for idx, w in enumerate(clip_words):
                s = token_similarity(dt_tok, w["norm"])
                if s >= 0.80:
                    tok_hits.append((idx, s))
            if tok_hits:
                hits_by_tok.append((dt_tok, tok_hits))

        # نبحث عن عنقود زمني (<= 6 ثوانٍ) يحتوي أكبر عدد من الكلمات المميزة
        all_hit_indices = sorted({idx for _, hl in hits_by_tok for idx, _ in hl})
        for anchor_idx in all_hit_indices:
            anchor_t = clip_words[anchor_idx]["start"]
            matched_distinct = []
            matched_sims = []
            cluster_indices = []
            for dt_tok, hl in hits_by_tok:
                in_win = [(idx, s) for idx, s in hl if 0 <= (clip_words[idx]["start"] - anchor_t) <= 6.0]
                if in_win:
                    best_i, best_s = max(in_win, key=lambda x: x[1])
                    matched_distinct.append(dt_tok)
                    matched_sims.append(best_s)
                    cluster_indices.append(best_i)
            if not cluster_indices:
                continue
            unique_hits = len(matched_distinct)
            cov = unique_hits / max(1, len(distinctive))
            avg_s = sum(matched_sims) / len(matched_sims)
            first_i = min(cluster_indices)
            last_i = max(cluster_indices)
            # حساب تكرار الكلمة المفردة إذا كان التطابق كلمة واحدة فقط
            single_repeat_count = 0
            if unique_hits == 1:
                single_repeat_count = sum(1 for _, hl in hits_by_tok if any(idx == first_i for idx, _ in hl) for _ in hl)
            score = avg_s * 0.45 + cov * 0.4 + min(1.0, unique_hits / 3.0) * 0.15
            cand = {
                "type": "keywords",
                "score": round(score, 3),
                "hit_count": unique_hits,
                "total_distinctive": len(distinctive),
                "coverage": round(cov, 3),
                "avg_sim": round(avg_s, 3),
                "single_repeat_count": single_repeat_count,
                "start": clip_words[first_i]["start"],
                "end": clip_words[last_i]["end"],
                "matchedText": " ".join(clip_words[k]["word"] for k in range(first_i, min(len(clip_words), last_i + 1))),
            }
            if best_bag_match is None or cand["score"] > best_bag_match["score"]:
                best_bag_match = cand

    # اختيار أفضل تطابق بين العبارة والعنقود
    chosen = None
    if best_phrase_match and (best_bag_match is None or best_phrase_match["score"] >= best_bag_match["score"] - 0.05):
        chosen = best_phrase_match
    elif best_bag_match:
        chosen = best_bag_match

    if not chosen:
        return {
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "no_answer_match",
            "answerSpokenAt": None,
            "questionEndTime": None,
            "matchedText": "",
            "matchScore": 0.0,
        }

    answer_spoken_at = round(float(chosen["start"]), 2)
    q_end_time = math.floor(answer_spoken_at - 1.2)

    # فحص قيود الأمان الزمنية
    if answer_spoken_at >= end_time:
        return {
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "answer_after_clip_end",
            "answerSpokenAt": answer_spoken_at,
            "questionEndTime": None,
            "suggestedQuestionEndTime": q_end_time,
            "matchedText": chosen["matchedText"],
            "matchScore": chosen["score"],
        }

    if q_end_time < start_time + 4:
        return {
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "answer_spoken_too_early",
            "answerSpokenAt": answer_spoken_at,
            "questionEndTime": None,
            "suggestedQuestionEndTime": q_end_time,
            "matchedText": chosen["matchedText"],
            "matchScore": chosen["score"],
        }

    # تحديد مستوى الثقة HIGH vs MEDIUM
    is_high = False
    if chosen["type"] == "phrase":
        if chosen["hit_count"] >= 2 and chosen["non_q_hits"] >= 1 and chosen["score"] >= 0.72:
            is_high = True
    else:
        total_d = chosen.get("total_distinctive", len(distinctive))
        hits = chosen["hit_count"]
        avg_s = chosen.get("avg_sim", 0.0)
        # تطابق كلمتين مميزتين أو أكثر بوضوح
        if hits >= 2 and avg_s >= 0.84 and chosen["score"] >= 0.72:
            is_high = True
        # إجابة قصيرة جداً من كلمة أو كلمتين (مثل: الراديو، 2000 جنيه، نزار قباني) وطابقت بدقة عالية وبلا تكرار ملتبس
        elif hits == 1 and total_d <= 2 and len(content_tokens) <= 2 and avg_s >= 0.90 and chosen.get("single_repeat_count", 1) <= 2:
            is_high = True

    if is_high:
        return {
            "confidence": "HIGH",
            "reason": f"strong_{chosen['type']}_match",
            "answerSpokenAt": answer_spoken_at,
            "questionEndTime": int(q_end_time),
            "suggestedQuestionEndTime": int(q_end_time),
            "matchedText": chosen["matchedText"],
            "matchScore": chosen["score"],
        }

    return {
        "confidence": "MEDIUM",
        "reason": f"partial_{chosen['type']}_match",
        "answerSpokenAt": answer_spoken_at,
        "questionEndTime": None,
        "suggestedQuestionEndTime": int(q_end_time),
        "matchedText": chosen["matchedText"],
        "matchScore": chosen["score"],
    }


def detect_clip_language(q: Dict[str, Any]) -> str:
    """يحدد لغة المقطع (ar افتراضياً، أو en للمقاطع الأجنبية/الإنجليزية)."""
    cid = str(q.get("categoryId") or "").lower()
    if cid.startswith("sh22-en-") or cid in ("sh17-heroes", "sh17-horror", "sh17-tv-world", "sh6-cinema", "sh17-disney"):
        return "en"
    ans = str(q.get("answer") or "")
    # إذا احتوت الإجابة على نص إنجليزي واضح في سؤال أجنبي
    if re.search(r"[A-Za-z]{4,}", ans) and any(k in cid for k in ("en", "world", "cinema", "heroes", "horror", "disney")):
        return "en"
    return "ar"


def fetch_youtube_info_and_json3(
    video_id: str, start_time: float, end_time: float, lang: str = "ar"
) -> Tuple[Optional[List[Dict[str, Any]]], Optional[Dict[str, Any]], Optional[str]]:
    """
    استدعاء واحد فقط لـ yt-dlp.extract_info يجلب:
      1) ترجمة يوتيوب (العربية أو الإنجليزية حسب لغة المقطع) json3 مع توقيت الكلمات إن وُجدت.
      2) رابط البث الصوتي المباشر + الترويسات لتمريره فوراً لـ ffmpeg عند الحاجة دون إعادة استعلام.
    يُرجع: (words, audio_stream_info, error_code)
    """
    import yt_dlp

    lang_prefs = (
        ["en", "en-US", "en-GB", "en-orig", "ar"]
        if lang == "en"
        else ["ar", "ar-SA", "ar-EG", "ar-JO", "ar-SY", "ar-orig"]
    )
    ydl_opts = {
        "skip_download": True,
        "writesubtitles": True,
        "writeautomaticsub": True,
        "subtitleslangs": lang_prefs,
        "subtitlesformat": "json3",
        "format": "bestaudio[ext=m4a]/bestaudio/best",
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 15,
        "retries": 1,
    }
    url = f"https://www.youtube.com/watch?v={video_id}"
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as exc:
        msg = str(exc).lower()
        if any(k in msg for k in ("unavailable", "private", "removed", "deleted", "terminated", "copyright", "not available", "sign in to confirm", "members-only", "video is no longer")):
            return None, None, f"youtube_unavailable: {str(exc)[:180]}"
        return None, None, None

    if not info:
        return None, None, "youtube_unavailable: empty info"

    # استخراج رابط البث الصوتي المباشر (مفضل m4a/https لسرعة الـ seek في ffmpeg)
    audio_info = None
    fmts = info.get("formats") or []
    audio_fmts = [
        f for f in fmts
        if f.get("url")
        and f.get("acodec") not in (None, "none")
        and f.get("vcodec") in (None, "none")
        and f.get("protocol") in ("https", "http")
    ]
    if audio_fmts:
        # تفضيل m4a متوسط البت ريت لسرعة التنزيل والـ seek
        audio_fmts.sort(key=lambda f: (0 if f.get("ext") == "m4a" else 1, abs((f.get("abr") or 96) - 64)))
        chosen_fmt = audio_fmts[0]
        audio_info = {
            "url": chosen_fmt["url"],
            "headers": chosen_fmt.get("http_headers") or info.get("http_headers") or {},
        }
    elif info.get("url"):
        audio_info = {
            "url": info["url"],
            "headers": info.get("http_headers") or {},
        }

    sub_url = None
    for bucket_name in ("subtitles", "automatic_captions"):
        bucket = info.get(bucket_name) or {}
        for lang_key in lang_prefs:
            entries = bucket.get(lang_key)
            if not entries:
                continue
            for entry in entries:
                if entry.get("ext") == "json3" and entry.get("url"):
                    sub_url = entry["url"]
                    break
            if sub_url:
                break
        if sub_url:
            break

    if not sub_url:
        return None, audio_info, None

    try:
        req = urllib.request.Request(sub_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except Exception:
        return None, audio_info, None

    events = data.get("events") or []
    words: List[Dict[str, Any]] = []
    has_word_offsets = False

    for ev in events:
        t_start_ms = ev.get("tStartMs")
        segs = ev.get("segs")
        if t_start_ms is None or not segs:
            continue
        d_dur_ms = ev.get("dDurationMs") or 2000
        ev_start_sec = t_start_ms / 1000.0
        ev_end_sec = (t_start_ms + d_dur_ms) / 1000.0
        if ev_end_sec < start_time - 2.0 or ev_start_sec > end_time + 2.0:
            continue

        for idx, seg in enumerate(segs):
            raw_txt = str(seg.get("utf8") or "").strip()
            if not raw_txt or raw_txt == "\n":
                continue
            offset_ms = seg.get("tOffsetMs")
            if offset_ms is not None and offset_ms > 0:
                has_word_offsets = True
            seg_start = (t_start_ms + (offset_ms or 0)) / 1000.0
            if idx + 1 < len(segs) and segs[idx + 1].get("tOffsetMs") is not None:
                seg_end = (t_start_ms + segs[idx + 1]["tOffsetMs"]) / 1000.0
            else:
                seg_end = max(seg_start + 0.35, ev_end_sec)

            sub_tokens = raw_txt.split()
            if len(sub_tokens) == 1:
                n = normalize_ar(sub_tokens[0])
                if n:
                    words.append({"word": sub_tokens[0], "norm": n, "start": seg_start, "end": seg_end})
            else:
                dur = max(0.2, seg_end - seg_start)
                step = dur / max(1, len(sub_tokens))
                for k, tok in enumerate(sub_tokens):
                    n = normalize_ar(tok)
                    if n:
                        words.append({
                            "word": tok,
                            "norm": n,
                            "start": seg_start + k * step,
                            "end": seg_start + (k + 1) * step,
                        })

    if not words:
        return None, audio_info, None
    if not has_word_offsets:
        distinct_starts = len({round(w["start"], 1) for w in words})
        if distinct_starts < max(2, len(words) // 6):
            return None, audio_info, None

    return words, audio_info, None


def parse_ffmpeg_whisper_json(out_json: str, sec_start: float) -> Tuple[List[Dict[str, Any]], str]:
    words: List[Dict[str, Any]] = []
    full_texts: List[str] = []
    with open(out_json, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                ev = json.loads(line)
            except Exception:
                continue
            raw_txt = str(ev.get("text") or "").strip()
            if not raw_txt:
                continue
            st_sec = sec_start + float(ev.get("start", 0)) / 1000.0
            en_sec = sec_start + float(ev.get("end", 0)) / 1000.0
            full_texts.append(raw_txt)
            toks = raw_txt.split()
            if len(toks) == 1:
                n = normalize_ar(toks[0])
                if n:
                    words.append({"word": toks[0], "norm": n, "start": round(st_sec, 2), "end": round(en_sec, 2)})
            else:
                step = max(0.05, (en_sec - st_sec) / max(1, len(toks)))
                for k, tk in enumerate(toks):
                    n = normalize_ar(tk)
                    if n:
                        words.append({
                            "word": tk,
                            "norm": n,
                            "start": round(st_sec + k * step, 2),
                            "end": round(st_sec + (k + 1) * step, 2),
                        })
    return words, " ".join(full_texts).strip()


def transcribe_wav_with_ffmpeg_whisper(
    input_source: str,
    sec_start: float,
    model_path: Path,
    ffmpeg_dir: Optional[str],
    tmp_dir: str,
    seek_args: Optional[List[str]] = None,
    lang: str = "ar",
) -> Tuple[Optional[List[Dict[str, Any]]], str, Optional[str]]:
    """يفرّغ الصوت عبر فلتر whisper.cpp المدمج في FFmpeg 9+ بتمريرة واحدة سريعة."""
    ff_bin = os.path.join(ffmpeg_dir, "ffmpeg.exe") if ffmpeg_dir else (shutil.which("ffmpeg") or "ffmpeg")
    out_json = os.path.join(tmp_dir, "whisper_out.json")
    rel_model = os.path.relpath(str(model_path), str(ROOT_DIR)).replace("\\", "/")
    rel_out = os.path.relpath(out_json, str(ROOT_DIR)).replace("\\", "/")

    # تمريرة واحدة queue=30 + max_len=1 لتوقيت كل كلمة بدقة وسرعة عالية (~0.5x realtime)
    w_lang = "en" if lang == "en" else "ar"
    af = f"aresample=16000,aformat=channel_layouts=mono,whisper=model={rel_model}:language={w_lang}:format=json:destination={rel_out}:queue=30:max_len=1:use_gpu=false"
    cmd = [ff_bin, "-hide_banner", "-loglevel", "error"]
    if seek_args:
        cmd.extend(seek_args)
    cmd.extend(["-i", input_source, "-vn", "-af", af, "-f", "null", "-"])

    proc = subprocess.run(
        cmd,
        cwd=str(ROOT_DIR),
        capture_output=True,
        text=True,
        timeout=150,
    )
    if proc.returncode != 0 or not os.path.exists(out_json):
        return None, "", f"ffmpeg_whisper_failed: {(proc.stderr or '')[:220]}"

    words, full_txt = parse_ffmpeg_whisper_json(out_json, sec_start)
    return words, full_txt, None


def transcribe_clip_with_whisper(
    whisper_ctx: Dict[str, Any],
    video_id: str,
    start_time: float,
    end_time: float,
    ffmpeg_dir: Optional[str],
    audio_info: Optional[Dict[str, Any]] = None,
    lang: str = "ar",
) -> Tuple[Optional[List[Dict[str, Any]]], str, Optional[str]]:
    """
    يفرّغ نطاق الصوت [startTime, endTime] مباشرة عبر البث الصوتي إن أمكن أو عبر yt-dlp --download-sections
    (مع بديل القص المحلي للـ DASH) ويحذف أي ملف مؤقت فوراً.
    """
    work_tmp_base = ROOT_DIR / "work" / "tmp"
    work_tmp_base.mkdir(parents=True, exist_ok=True)
    tmp_dir = tempfile.mkdtemp(prefix="aud_", dir=str(work_tmp_base))
    out_tpl = os.path.join(tmp_dir, "clip.%(ext)s")
    url = f"https://www.youtube.com/watch?v={video_id}"
    sec_start = max(0, int(math.floor(float(start_time))))
    sec_end = max(sec_start + 1, int(math.ceil(float(end_time))))
    clip_dur = max(1, sec_end - sec_start)
    backend = whisper_ctx.get("backend")

    try:
        # المسار السريع 1: بث مباشر داخل ffmpeg دون كتابة WAV مؤقت
        run_lock = whisper_ctx.get("run_lock")
        if backend == "ffmpeg_whisper_cpp" and audio_info and audio_info.get("url"):
            ua = (audio_info.get("headers") or {}).get("User-Agent") or "Mozilla/5.0"
            seek_args = ["-user_agent", ua, "-ss", str(sec_start), "-t", str(clip_dur)]
            if run_lock:
                with run_lock:
                    w_res, w_txt, w_err = transcribe_wav_with_ffmpeg_whisper(
                        audio_info["url"],
                        sec_start,
                        whisper_ctx["ggml_model_path"],
                        ffmpeg_dir,
                        tmp_dir,
                        seek_args=seek_args,
                        lang=lang,
                    )
            else:
                w_res, w_txt, w_err = transcribe_wav_with_ffmpeg_whisper(
                    audio_info["url"],
                    sec_start,
                    whisper_ctx["ggml_model_path"],
                    ffmpeg_dir,
                    tmp_dir,
                    seek_args=seek_args,
                    lang=lang,
                )
            if w_res is not None:
                return w_res, w_txt, None

        # المسار 2: yt-dlp --download-sections -x --audio-format wav
        base_cmd = [
            sys.executable, "-m", "yt_dlp",
            "--download-sections", f"*{sec_start}-{sec_end}",
            "-f", "bestaudio[ext=m4a]/bestaudio",
            "-x", "--audio-format", "wav",
            "--postprocessor-args", "ffmpeg:-ar 16000 -ac 1",
            "--no-playlist",
            "--quiet",
            "--no-warnings",
            "--socket-timeout", "20",
            "--retries", "1",
            "-o", out_tpl,
            url,
        ]
        if ffmpeg_dir:
            base_cmd.extend(["--ffmpeg-location", ffmpeg_dir])

        proc = subprocess.run(base_cmd, capture_output=True, text=True, timeout=65)
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "").strip()
            low = err.lower()
            if any(k in low for k in ("unavailable", "private", "removed", "deleted", "terminated", "copyright", "not available", "members-only", "account associated", "video is no longer")):
                return None, "", f"youtube_unavailable: {err[:220]}"
            # المسار 3 الاحتياطي: تنزيل أصغر صوت ثم قصه محلياً بـ ffmpeg (يحل أخطاء DASH seek)
            raw_tpl = os.path.join(tmp_dir, "full.%(ext)s")
            fb_cmd = [
                sys.executable, "-m", "yt_dlp",
                "-f", "worstaudio[ext=m4a]/worstaudio/bestaudio",
                "--no-playlist", "--quiet", "--no-warnings",
                "--socket-timeout", "20", "--retries", "1",
                "-o", raw_tpl,
                url,
            ]
            if ffmpeg_dir:
                fb_cmd.extend(["--ffmpeg-location", ffmpeg_dir])
            proc2 = subprocess.run(fb_cmd, capture_output=True, text=True, timeout=85)
            if proc2.returncode != 0:
                err2 = (proc2.stderr or proc2.stdout or err).strip()
                low2 = err2.lower()
                if any(k in low2 for k in ("unavailable", "private", "removed", "deleted", "terminated", "copyright", "not available", "members-only", "account associated", "video is no longer")):
                    return None, "", f"youtube_unavailable: {err2[:220]}"
                return None, "", f"download_failed: {err2[:220]}"
            raw_files = [f for f in glob.glob(os.path.join(tmp_dir, "full.*")) if not f.endswith(".part")]
            if not raw_files:
                return None, "", f"download_failed: {err[:220]}"
            ff_bin = os.path.join(ffmpeg_dir, "ffmpeg.exe") if ffmpeg_dir else (shutil.which("ffmpeg") or "ffmpeg")
            sliced_wav = os.path.join(tmp_dir, "clip.wav")
            s_proc = subprocess.run(
                [ff_bin, "-hide_banner", "-loglevel", "error", "-y", "-ss", str(sec_start), "-to", str(sec_end), "-i", raw_files[0], "-ar", "16000", "-ac", "1", sliced_wav],
                capture_output=True, text=True, timeout=45,
            )
            if s_proc.returncode != 0 or not os.path.exists(sliced_wav):
                return None, "", f"slice_failed: {(s_proc.stderr or '')[:200]}"

        wav_files = glob.glob(os.path.join(tmp_dir, "*.wav"))
        if not wav_files:
            return None, "", "download_failed: no wav produced"
        wav_path = wav_files[0]

        if backend == "ffmpeg_whisper_cpp":
            if run_lock:
                with run_lock:
                    return transcribe_wav_with_ffmpeg_whisper(
                        wav_path,
                        sec_start,
                        whisper_ctx["ggml_model_path"],
                        ffmpeg_dir,
                        tmp_dir,
                        lang=lang,
                    )
            return transcribe_wav_with_ffmpeg_whisper(
                wav_path,
                sec_start,
                whisper_ctx["ggml_model_path"],
                ffmpeg_dir,
                tmp_dir,
                lang=lang,
            )

        whisper_model = whisper_ctx.get("model")
        segments, _info = whisper_model.transcribe(
            wav_path,
            language="en" if lang == "en" else "ar",
            word_timestamps=True,
            vad_filter=True,
            beam_size=2,
            condition_on_previous_text=False,
        )

        words: List[Dict[str, Any]] = []
        full_texts: List[str] = []
        for seg in segments:
            seg_txt = (seg.text or "").strip()
            if seg_txt:
                full_texts.append(seg_txt)
            if seg.words:
                for w in seg.words:
                    raw_w = (w.word or "").strip()
                    n = normalize_ar(raw_w)
                    if not n:
                        continue
                    parts = raw_w.split()
                    if len(parts) == 1:
                        words.append({
                            "word": raw_w,
                            "norm": n,
                            "start": round(sec_start + float(w.start), 2),
                            "end": round(sec_start + float(w.end), 2),
                        })
                    else:
                        step = max(0.05, (float(w.end) - float(w.start)) / len(parts))
                        for k, pt in enumerate(parts):
                            np = normalize_ar(pt)
                            if np:
                                words.append({
                                    "word": pt,
                                    "norm": np,
                                    "start": round(sec_start + float(w.start) + k * step, 2),
                                    "end": round(sec_start + float(w.start) + (k + 1) * step, 2),
                                })

        return words, " ".join(full_texts).strip(), None
    except subprocess.TimeoutExpired:
        return None, "", "download_timeout"
    except Exception as exc:
        return None, "", f"whisper_error: {str(exc)[:220]}"
    finally:
        # حذف الملفات المؤقتة فوراً دون ترك أي مخلفات
        shutil.rmtree(tmp_dir, ignore_errors=True)


def load_progress(path: Path) -> Dict[str, Any]:
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {
        "updatedAt": None,
        "model": None,
        "results": {},
    }


def save_progress(path: Path, data: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data["updatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat()
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def select_pilot_questions(all_questions: List[Dict[str, Any]], count: int) -> List[Dict[str, Any]]:
    by_id = {q["questionId"]: q for q in all_questions}
    chosen: List[Dict[str, Any]] = []
    chosen_ids = set()

    for mid in MANDATORY_PILOT_IDS:
        if mid in by_id and mid not in chosen_ids:
            chosen.append(by_id[mid])
            chosen_ids.add(mid)

    # انتقاء عينة متنوعة من scene-question من فئات مختلفة
    scene_qs = [q for q in all_questions if q.get("videoMode") == "scene-question" and q["questionId"] not in chosen_ids]
    seen_cats = {q["categoryId"] for q in chosen}
    # أولاً فئات مختلفة لإعطاء تغطية متنوعة
    for q in scene_qs:
        if len(chosen) >= count:
            break
        if q["categoryId"] not in seen_cats:
            chosen.append(q)
            chosen_ids.add(q["questionId"])
            seen_cats.add(q["categoryId"])
    # إكمال العدد إن لزم
    for q in scene_qs:
        if len(chosen) >= count:
            break
        if q["questionId"] not in chosen_ids:
            chosen.append(q)
            chosen_ids.add(q["questionId"])

    return chosen[:count]


def process_single_question(
    q: Dict[str, Any],
    whisper_model_holder: Dict[str, Any],
    model_name: str,
    ffmpeg_dir: Optional[str],
    use_whisper: bool = True,
) -> Dict[str, Any]:
    qid = q["questionId"]
    vid = q["videoId"]
    start_t = float(q["startTime"])
    # لـ complete-scene الذي يُفحص ضمن العينة (مثل نجيب وعادل) نفحص النطاق الكامل حتى answerEndTime لنتأكد أين يُنطق الجواب بدقة!
    end_t = float(q["answerEndTime"]) if (q.get("videoMode") == "complete-scene" and q.get("answerEndTime")) else float(q["endTime"])
    orig_end_t = float(q["endTime"])

    source_used = "none"
    transcript_text = ""
    yt_error = None
    words: Optional[List[Dict[str, Any]]] = None

    # أ) استعلام واحد يجلب ترجمة يوتيوب json3 (عربية/إنجليزية) + رابط البث الصوتي المباشر
    clip_lang = detect_clip_language(q)
    yt_words, audio_info, yt_err = fetch_youtube_info_and_json3(vid, start_t, end_t, lang=clip_lang)
    if yt_err and yt_err.startswith("youtube_unavailable"):
        return {
            "questionId": qid,
            "categoryId": q["categoryId"],
            "categoryName": q["categoryName"],
            "categoryFile": q["categoryFile"],
            "videoMode": q["videoMode"],
            "videoId": vid,
            "videoUrl": q["videoUrl"],
            "question": q["question"],
            "answer": q["answer"],
            "startTime": start_t,
            "origEndTime": orig_end_t,
            "origAnswerEndTime": q.get("answerEndTime"),
            "source": "youtube_check",
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "youtube_unavailable",
            "error": yt_err,
            "videoUnavailable": True,
            "transcript": "",
            "matchedText": "",
            "matchScore": 0.0,
            "answerSpokenAt": None,
            "questionEndTime": None,
            "answerEndTime": None,
            "suggestedQuestionEndTime": None,
        }

    best_match = None
    if yt_words:
        source_used = "youtube_json3"
        transcript_text = " ".join(w["word"] for w in yt_words)
        best_match = match_answer_in_words(yt_words, q["answer"], q["question"], start_t, end_t)

    # ب) إذا لم تتوفر ترجمة دقيقة أو لم تعطِ نتيجة حاسمة (أو نصاً غنياً واضحاً بلا أي تطابق)، نفرّغ الصوت بـ Whisper
    yt_rich_no_match = bool(yt_words and len(yt_words) >= 12 and best_match and best_match["confidence"] == "NEEDS_MANUAL_REVIEW" and best_match.get("reason") == "no_answer_match")
    yt_is_decisive = bool(
        best_match
        and (
            best_match["confidence"] == "HIGH"
            or (best_match.get("reason") == "answer_spoken_too_early" and best_match.get("matchScore", 0) >= 0.65)
            or yt_rich_no_match
        )
    )
    if use_whisper and not yt_is_decisive:
        init_lock = whisper_model_holder.get("init_lock")
        if init_lock:
            init_lock.acquire()
        try:
            if not whisper_model_holder.get("ready"):
                backend = whisper_model_holder.get("backend", "faster_whisper")
                if backend == "ffmpeg_whisper_cpp":
                    m_path, v_path = ensure_ggml_model(model_name)
                    whisper_model_holder["ggml_model_path"] = m_path
                    whisper_model_holder["vad_model_path"] = v_path
                    whisper_model_holder["ready"] = True
                    print(f"[whisper] Using FFmpeg native whisper.cpp ({m_path.name}, single-pass)", flush=True)
                else:
                    from faster_whisper import WhisperModel
                    print(f"[whisper] Loading faster-whisper model '{model_name}' (int8, cpu_threads=4)...", flush=True)
                    whisper_model_holder["model"] = WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=4)
                    whisper_model_holder["ready"] = True
        finally:
            if init_lock:
                init_lock.release()

        w_words, w_text, w_err = transcribe_clip_with_whisper(
            whisper_model_holder, vid, start_t, end_t, ffmpeg_dir, audio_info=audio_info, lang=clip_lang
        )
        if w_err and w_err.startswith("youtube_unavailable"):
            return {
                "questionId": qid,
                "categoryId": q["categoryId"],
                "categoryName": q["categoryName"],
                "categoryFile": q["categoryFile"],
                "videoMode": q["videoMode"],
                "videoId": vid,
                "videoUrl": q["videoUrl"],
                "question": q["question"],
                "answer": q["answer"],
                "startTime": start_t,
                "origEndTime": orig_end_t,
                "origAnswerEndTime": q.get("answerEndTime"),
                "source": "whisper_download",
                "confidence": "NEEDS_MANUAL_REVIEW",
                "reason": "youtube_unavailable",
                "error": w_err,
                "videoUnavailable": True,
                "transcript": "",
                "matchedText": "",
                "matchScore": 0.0,
                "answerSpokenAt": None,
                "questionEndTime": None,
                "answerEndTime": None,
                "suggestedQuestionEndTime": None,
            }
        if w_words is not None:
            w_match = match_answer_in_words(w_words, q["answer"], q["question"], start_t, end_t)
            # تفضيل Whisper إذا أعطى ثقة أعلى أو درجة أعلى أو لم تكن هناك ترجمة يوتيوب
            rank = {"HIGH": 3, "MEDIUM": 2, "NEEDS_MANUAL_REVIEW": 1}
            if (
                best_match is None
                or rank[w_match["confidence"]] > rank[best_match["confidence"]]
                or (rank[w_match["confidence"]] == rank[best_match["confidence"]] and w_match["matchScore"] >= best_match["matchScore"])
            ):
                source_used = whisper_model_holder.get("backend", "faster_whisper")
                transcript_text = w_text or " ".join(w["word"] for w in w_words)
                best_match = w_match
        elif best_match is None:
            yt_error = w_err

    if best_match is None:
        best_match = {
            "confidence": "NEEDS_MANUAL_REVIEW",
            "reason": "transcription_failed",
            "answerSpokenAt": None,
            "questionEndTime": None,
            "suggestedQuestionEndTime": None,
            "matchedText": "",
            "matchScore": 0.0,
        }

    final_q_end = best_match.get("questionEndTime") if best_match["confidence"] == "HIGH" else None
    final_a_end = int(end_t) if final_q_end is not None else None

    return {
        "questionId": qid,
        "categoryId": q["categoryId"],
        "categoryName": q["categoryName"],
        "categoryFile": q["categoryFile"],
        "videoMode": q["videoMode"],
        "videoId": vid,
        "videoUrl": q["videoUrl"],
        "question": q["question"],
        "answer": q["answer"],
        "startTime": start_t,
        "origEndTime": orig_end_t,
        "origAnswerEndTime": q.get("answerEndTime"),
        "source": source_used,
        "confidence": best_match["confidence"],
        "reason": best_match["reason"],
        "error": yt_error,
        "videoUnavailable": False,
        "transcript": transcript_text,
        "matchedText": best_match.get("matchedText", ""),
        "matchScore": best_match.get("matchScore", 0.0),
        "answerSpokenAt": best_match.get("answerSpokenAt"),
        "questionEndTime": final_q_end,
        "answerEndTime": final_a_end,
        "suggestedQuestionEndTime": best_match.get("suggestedQuestionEndTime"),
    }


def apply_results_and_export_manual_review(audit_data: Dict[str, Any], progress: Dict[str, Any]) -> Dict[str, Any]:
    """
    1) يوحّد جميع أسئلة complete-scene الصالحة (revealEndTime > endTime > startTime) -> questionEndTime=endTime, answerEndTime=revealEndTime.
    2) يطبّق فقط نتائج HIGH من scene-question على ملفات data/seen-jeem/categories/*.json.
    3) لا يلمس MEDIUM أو NEEDS_MANUAL_REVIEW ويصدّرها في data/seen-jeem/video-cutoffs-manual-review.{json,csv}.
    """
    results_map: Dict[str, Dict[str, Any]] = progress.get("results") or {}
    all_questions: List[Dict[str, Any]] = audit_data.get("questions") or []

    # تجميع التعديلات المعتمدة حسب الملف
    updates_by_file: Dict[str, Dict[str, Dict[str, Any]]] = {}
    manual_items: List[Dict[str, Any]] = []

    counts = {
        "complete_scene_unified": 0,
        "complete_scene_anomalies": 0,
        "scene_question_high": 0,
        "scene_question_medium": 0,
        "scene_question_manual": 0,
        "broken_youtube_links": 0,
    }

    for q in all_questions:
        qid = q["questionId"]
        cfile = q["categoryFile"]
        vmode = q["videoMode"]
        st = q["startTime"]
        et = q["endTime"]
        rev_end = q.get("answerEndTime")  # هذا هو revealEndTime من audit

        if vmode == "complete-scene":
            # إن كان فُحص في العينة (مثل نجيب وعادل) ووجدنا أن الجواب يُنطق قبل endTime الأصلي بوضوح، نحترمه أيضاً!
            res = results_map.get(qid)
            if rev_end is not None and et is not None and rev_end > et and et > st:
                target_q_end = et
                target_a_end = rev_end
                # فحص أمان خاص لمشهد نجيب وعادل وأي complete-scene فُحص صوتياً وكُشف أن endTime متأخر عن النطق!
                if res and res.get("confidence") == "HIGH" and res.get("questionEndTime") is not None:
                    detected_q_end = res["questionEndTime"]
                    if detected_q_end < et and detected_q_end >= st + 4:
                        target_q_end = detected_q_end
                updates_by_file.setdefault(cfile, {})[qid] = {
                    "questionEndTime": target_q_end,
                    "answerEndTime": target_a_end,
                }
                counts["complete_scene_unified"] += 1
            else:
                counts["complete_scene_anomalies"] += 1
                manual_items.append({
                    "categoryId": q["categoryId"],
                    "categoryName": q["categoryName"],
                    "categoryFile": cfile,
                    "questionId": qid,
                    "videoMode": vmode,
                    "videoId": q["videoId"],
                    "videoUrl": q["videoUrl"],
                    "question": q["question"],
                    "answer": q["answer"],
                    "startTime": st,
                    "endTime": et,
                    "revealEndTime": rev_end,
                    "confidence": "NEEDS_MANUAL_REVIEW",
                    "reason": "complete_scene_timing_anomaly",
                    "videoUnavailable": False,
                    "suggestedQuestionEndTime": None,
                    "answerSpokenAt": None,
                    "matchedText": "",
                    "transcript": "",
                })
        else:
            # scene-question
            res = results_map.get(qid)
            if res and res.get("confidence") == "HIGH" and res.get("questionEndTime") is not None:
                q_end = res["questionEndTime"]
                if q_end >= st + 4 and q_end < et:
                    updates_by_file.setdefault(cfile, {})[qid] = {
                        "questionEndTime": q_end,
                        "answerEndTime": et,
                    }
                    counts["scene_question_high"] += 1
                    continue

            conf = (res or {}).get("confidence", "NEEDS_MANUAL_REVIEW")
            if conf == "MEDIUM":
                counts["scene_question_medium"] += 1
            else:
                conf = "NEEDS_MANUAL_REVIEW"
                counts["scene_question_manual"] += 1
            if (res or {}).get("videoUnavailable"):
                counts["broken_youtube_links"] += 1

            manual_items.append({
                "categoryId": q["categoryId"],
                "categoryName": q["categoryName"],
                "categoryFile": cfile,
                "questionId": qid,
                "videoMode": vmode,
                "videoId": q["videoId"],
                "videoUrl": q["videoUrl"],
                "question": q["question"],
                "answer": q["answer"],
                "startTime": st,
                "endTime": et,
                "revealEndTime": rev_end,
                "confidence": conf,
                "reason": (res or {}).get("reason", "not_processed"),
                "videoUnavailable": bool((res or {}).get("videoUnavailable")),
                "suggestedQuestionEndTime": (res or {}).get("suggestedQuestionEndTime") if conf == "MEDIUM" else None,
                "answerSpokenAt": (res or {}).get("answerSpokenAt"),
                "matchedText": (res or {}).get("matchedText", ""),
                "transcript": (res or {}).get("transcript", ""),
            })

    # تطبيق التعديلات على ملفات JSON مع الحفاظ على التنسيق النظيف
    files_modified = 0
    questions_updated = 0
    for cfile, q_updates in sorted(updates_by_file.items()):
        full_path = CATEGORIES_DIR / cfile
        if not full_path.exists():
            continue
        raw = json.loads(full_path.read_text(encoding="utf-8"))
        q_list = raw if isinstance(raw, list) else (raw.get("questions") or [])
        changed = False
        for item in q_list:
            if not isinstance(item, dict):
                continue
            upd = q_updates.get(str(item.get("id") or "").strip())
            if not upd:
                continue
            if item.get("questionEndTime") != upd["questionEndTime"] or item.get("answerEndTime") != upd["answerEndTime"]:
                item["questionEndTime"] = upd["questionEndTime"]
                item["answerEndTime"] = upd["answerEndTime"]
                changed = True
                questions_updated += 1
        if changed:
            full_path.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            files_modified += 1

    # تصدير قائمة المراجعة اليدوية (JSON + CSV)
    manual_report = {
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "summary": {
            **counts,
            "totalManualReviewItems": len(manual_items),
            "filesModified": files_modified,
            "questionsUpdated": questions_updated,
        },
        "items": manual_items,
    }
    MANUAL_REVIEW_JSON.write_text(json.dumps(manual_report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    csv_headers = [
        "confidence",
        "reason",
        "videoUnavailable",
        "categoryId",
        "categoryName",
        "categoryFile",
        "questionId",
        "videoMode",
        "videoUrl",
        "startTime",
        "endTime",
        "suggestedQuestionEndTime",
        "answerSpokenAt",
        "question",
        "answer",
        "matchedText",
        "transcript",
    ]
    with MANUAL_REVIEW_CSV.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=csv_headers, extrasaction="ignore")
        writer.writeheader()
        for row in manual_items:
            writer.writerow(row)

    return {
        **counts,
        "filesModified": files_modified,
        "questionsUpdated": questions_updated,
        "manualReviewTotal": len(manual_items),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Auto-detect Zero-Leak video question cutoffs.")
    parser.add_argument("--audit-file", type=Path, default=DEFAULT_AUDIT_FILE)
    parser.add_argument("--progress-file", type=Path, default=DEFAULT_PROGRESS_FILE)
    parser.add_argument("--pilot", type=int, default=0, help="Run pilot on N questions (includes Najeeb & Adel scene).")
    parser.add_argument("--ids", type=str, default="", help="Comma-separated question IDs to process.")
    parser.add_argument("--model", type=str, default="base", help="Whisper model (tiny, base, small, medium).")
    parser.add_argument("--limit", type=int, default=0, help="Optional max items to process in this invocation.")
    parser.add_argument("--force", action="store_true", help="Re-process questions already present in progress file.")
    parser.add_argument("--no-whisper", action="store_true", help="Skip faster-whisper fallback (YouTube captions only).")
    parser.add_argument("--workers", type=int, default=2, help="Number of concurrent workers (default 2).")
    parser.add_argument("--apply", action="store_true", help="Apply HIGH + unified complete-scene cutoffs and export manual review.")
    args = parser.parse_args()

    audit_data = json.loads(args.audit_file.read_text(encoding="utf-8"))
    all_questions: List[Dict[str, Any]] = audit_data.get("questions") or []
    progress = load_progress(args.progress_file)

    if args.apply:
        summary = apply_results_and_export_manual_review(audit_data, progress)
        print("=== APPLY & MANUAL REVIEW SUMMARY ===")
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return 0

    dep_status = ensure_dependencies(install_missing=True)
    ffmpeg_dir = dep_status.get("ffmpeg_dir")
    print(f"[env] Dependencies: {json.dumps(dep_status)}", flush=True)
    if not ffmpeg_dir and not args.no_whisper:
        print("[ERROR] ffmpeg not found! Install ffmpeg first.", file=sys.stderr)
        return 1

    if args.ids.strip():
        wanted = [x.strip() for x in args.ids.split(",") if x.strip()]
        by_id = {q["questionId"]: q for q in all_questions}
        queue = [by_id[i] for i in wanted if i in by_id]
    elif args.pilot > 0:
        queue = select_pilot_questions(all_questions, args.pilot)
    else:
        # جميع أسئلة scene-question (405) + المشهد الإلزامي لنجيب وعادل للتأكد منه
        queue = [q for q in all_questions if q.get("videoMode") == "scene-question" or q["questionId"] == "sh21-sy-social-vid-19"]

    results_map: Dict[str, Dict[str, Any]] = progress.setdefault("results", {})
    progress["model"] = args.model

    pending = [q for q in queue if args.force or q["questionId"] not in results_map]
    if args.limit > 0:
        pending = pending[: args.limit]

    total_queue = len(queue)
    already_done = total_queue - len(pending)
    print(f"[run] Queue={total_queue} | AlreadyDone={already_done} | ToProcess={len(pending)} | Model={args.model}", flush=True)

    whisper_holder: Dict[str, Any] = {
        "backend": dep_status.get("whisper_backend", "faster_whisper"),
        "ready": False,
        "model": None,
        "init_lock": threading.Lock(),
        "run_lock": threading.Lock(),
    }
    progress_lock = threading.Lock()
    done_counter = {"n": 0}
    t_start_all = time.time()

    def run_one(q_item: Dict[str, Any]) -> None:
        t0 = time.time()
        res = process_single_question(
            q_item,
            whisper_holder,
            model_name=args.model,
            ffmpeg_dir=ffmpeg_dir,
            use_whisper=not args.no_whisper,
        )
        elapsed = time.time() - t0
        with progress_lock:
            results_map[q_item["questionId"]] = res
            save_progress(args.progress_file, progress)
            done_counter["n"] += 1
            cur_idx = already_done + done_counter["n"]
            print(
                f"[{cur_idx}/{total_queue}] {q_item['questionId']} | {res['confidence']:19s} | "
                f"src={res['source']:18s} | st={res['startTime']}s -> qEnd={res['questionEndTime']} "
                f"(spoken={res['answerSpokenAt']}, end={res['origEndTime']}) | {res['reason']} | {elapsed:.1f}s",
                flush=True,
            )

    workers = max(1, min(4, int(args.workers or 1)))
    if workers == 1 or len(pending) <= 1:
        for q in pending:
            run_one(q)
    else:
        with ThreadPoolExecutor(max_workers=workers) as ex:
            futs = [ex.submit(run_one, q) for q in pending]
            for fut in as_completed(futs):
                fut.result()

    # طباعة ملخص العينة أو الدفعة
    stats = {"HIGH": 0, "MEDIUM": 0, "NEEDS_MANUAL_REVIEW": 0, "broken_youtube": 0}
    for q in queue:
        r = results_map.get(q["questionId"])
        if not r:
            continue
        c = r.get("confidence", "NEEDS_MANUAL_REVIEW")
        stats[c] = stats.get(c, 0) + 1
        if r.get("videoUnavailable"):
            stats["broken_youtube"] += 1

    print(f"\n=== BATCH COMPLETE ({time.time() - t_start_all:.1f}s) ===", flush=True)
    print(json.dumps(stats, ensure_ascii=False, indent=2), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
