"""Environment settings, tunable matching thresholds and default phrases."""

import os
from pathlib import Path


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, "") or default)
    except ValueError:
        return default


DATA_DIR = Path(os.getenv("AWAZ_DATA_DIR") or "/app/data/profile")

SAMPLE_RATE = 16000
MIN_RAW_SECONDS = 0.30
MIN_SPEECH_SECONDS = 0.20
# A single "हाँ" can be very short once silence is trimmed.
MIN_CONFIRM_SPEECH_SECONDS = 0.12
MAX_RAW_SECONDS = 20.0
MAX_UPLOAD_BYTES = 4 * 1024 * 1024

# Tier 1 gates (cosine DTW cost per path step; lower is closer). Each phrase
# gets its own threshold from how similar its two takes were, kept between the
# floor and DIST_THRESHOLD, so a very consistent speaker gets a stricter gate.
DIST_THRESHOLD = _float("DIST_THRESHOLD", 0.42)
DIST_THRESHOLD_FLOOR = _float("DIST_THRESHOLD_FLOOR", 0.20)
MARGIN_THRESHOLD = _float("MARGIN_THRESHOLD", 0.04)
# Live speech length relative to the enrolled takes. The upper bound stops
# subsequence DTW from accepting a long new sentence that merely contains a
# saved phrase.
MIN_LENGTH_RATIO = _float("MIN_LENGTH_RATIO", 0.60)
MAX_LENGTH_RATIO = _float("MAX_LENGTH_RATIO", 1.60)
# Extra live speech allowed on top of the ratio, for a leading "umm".
LENGTH_SLACK_SECONDS = _float("LENGTH_SLACK_SECONDS", 0.60)

# "हाँ" gates. The threshold adapts to how consistent the two takes are and is
# clamped between the floor and the ceiling.
CONFIRM_THRESHOLD_FLOOR = _float("CONFIRM_THRESHOLD_FLOOR", 0.32)
CONFIRM_THRESHOLD_CEILING = _float("CONFIRM_THRESHOLD_CEILING", 0.50)
CONFIRM_MIN_LENGTH_RATIO = _float("CONFIRM_MIN_LENGTH_RATIO", 0.50)
CONFIRM_MAX_LENGTH_RATIO = _float("CONFIRM_MAX_LENGTH_RATIO", 3.00)

# Phrases in the place the user picked (Hospital, Shop, Home) get this much
# off their distance when ranking, so a look-alike phrase from another place
# is less likely to win or to block a match.
CONTEXT_BONUS = _float("CONTEXT_BONUS", 0.03)

MIN_PHRASES_TO_UNLOCK = 3
TAKES_REQUIRED = 2
# Learning from confirmed sentences: the two setup takes are always kept, and
# learned recordings fill the remaining slots, replacing the oldest learned one.
MAX_TAKES = max(TAKES_REQUIRED, int(_float("MAX_TAKES", 4)))
# New sentences stop being learned once the phrasebook is this large.
MAX_PHRASES = int(_float("MAX_PHRASES", 50))

CONTEXTS = ("hospital", "shop", "home")
CONFIRM_ID = "confirm"


def gemini_api_key() -> str:
    return (os.getenv("GEMINI_API_KEY") or "").strip()


def gemini_model() -> str:
    return (os.getenv("GEMINI_MODEL") or "").strip() or "gemini-3.5-flash-lite"


def _phrase(pid: str, hindi: str, hinglish: str, context: str) -> dict:
    return {"id": pid, "hindi": hindi, "hinglish": hinglish, "context": context}


DEFAULT_PHRASES = [
    _phrase(CONFIRM_ID, "हाँ", "Haan (Confirm)", "home"),
    _phrase("p1", "मुझे डॉक्टर से मिलना है", "Mujhe doctor se milna hai", "hospital"),
    _phrase("p2", "मुझे बहुत दर्द हो रहा है", "Mujhe bahut dard ho raha hai", "hospital"),
    _phrase("p3", "कृपया थोड़ा पानी दीजिए", "Kripya thoda paani dijiye", "hospital"),
    _phrase("p4", "यह दवाई कब लेनी है?", "Yeh dawai kab leni hai?", "hospital"),
    _phrase("p5", "यह कितने का है?", "Yeh kitne ka hai?", "shop"),
    _phrase("p6", "क्या मैं यूपीआई से पैसे दे सकता हूँ?", "Kya main UPI se paise de sakta hoon?", "shop"),
    _phrase("p7", "कृपया मेरे परिवार को फोन कीजिए", "Kripya mere parivar ko phone kijiye", "home"),
    _phrase("p8", "मुझे मदद चाहिए", "Mujhe madad chahiye", "home"),
]
