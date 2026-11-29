"""Zero-key clean-up of a Hindi or Hinglish transcript: fillers and stutters."""

import re

# A lone "आ" is left alone because it is also a real word ("आ जाओ").
FILLERS = {
    "um", "umm", "ummm", "uh", "uhh", "hmm", "hmmm", "er", "erm",
    "अं", "अम्", "अम्म", "उम", "उम्", "उम्म", "हम्म", "हम्म्म", "एम्म", "आआ", "आआआ",
}
# Hindi doubles these on purpose ("धीरे धीरे"), so a repeat is not a stutter.
DOUBLED_ON_PURPOSE = {
    "धीरे", "थोड़ा", "थोड़ी", "जल्दी", "अभी", "कभी", "बार", "अलग", "साथ", "कुछ", "क्या", "कौन",
    "dheere", "thoda", "thodi", "jaldi", "abhi", "kabhi", "baar", "alag", "saath", "kuch", "kya", "kaun",
}
_PUNCTUATION = ".,!?…।॥\"'“”‘’-–—"


def _key(word: str) -> str:
    return re.sub("‌|‍", "", word).strip(_PUNCTUATION).lower()


def clean(text: str) -> dict:
    words = text.split()
    kept: list[str] = []
    for word in words:
        key = _key(word)
        if not key or key in FILLERS:
            continue
        if kept and _key(kept[-1]) == key and key not in DOUBLED_ON_PURPOSE:
            kept[-1] = word  # keep the later copy, which carries any punctuation
            continue
        kept.append(word)
    return {"text": " ".join(kept), "removed": len(words) - len(kept)}
