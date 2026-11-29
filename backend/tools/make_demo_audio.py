"""Regenerate the computer-made Hindi sample voice used by the demo buttons.

Development tool only. The WAV files it writes are committed, so Docker never runs it.

    pip install espeakng-loader numpy scipy soundfile
    python backend/tools/make_demo_audio.py
"""

import ctypes
import json
from pathlib import Path

import espeakng_loader
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

OUT = Path(__file__).resolve().parents[1] / "app" / "demo_audio"
SR = 16000

lib = ctypes.CDLL(str(espeakng_loader.get_library_path()))
CALLBACK = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)
_chunks: list[np.ndarray] = []


@CALLBACK
def _collect(samples, count, _events):
    if samples and count > 0:
        _chunks.append(np.ctypeslib.as_array(samples, shape=(count,)).copy())
    return 0


rate = lib.espeak_Initialize(2, 0, str(espeakng_loader.get_data_path()).encode(), 0)  # synchronous output
if rate <= 0:
    raise SystemExit("eSpeak could not start")
lib.espeak_SetSynthCallback(_collect)
if lib.espeak_SetVoiceByName(b"hi") != 0:
    raise SystemExit("eSpeak has no Hindi voice")


def say(text: str, speed: int, pitch: int) -> np.ndarray:
    _chunks.clear()
    lib.espeak_SetParameter(1, speed, 0)
    lib.espeak_SetParameter(3, pitch, 0)
    data = text.encode("utf-8")
    lib.espeak_Synth(data, ctypes.c_size_t(len(data) + 1), 0, 1, 0, 1, None, None)  # 1 = UTF-8
    lib.espeak_Synchronize()
    audio = np.concatenate(_chunks).astype(np.float32) / 32768
    return resample_poly(audio, SR, rate).astype(np.float32)


def silence(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * SR), dtype=np.float32)


def write(name: str, *parts: np.ndarray) -> str:
    audio = np.concatenate([silence(0.25), *parts, silence(0.25)])
    sf.write(OUT / name, audio * (0.8 / max(1e-6, float(np.abs(audio).max()))), SR, subtype="PCM_16")
    return name


PHRASES = [
    ("confirm", "हाँ", "Haan (Confirm)", "home"),
    ("p1", "मुझे डॉक्टर से मिलना है", "Mujhe doctor se milna hai", "hospital"),
    ("p3", "कृपया थोड़ा पानी दीजिए", "Kripya thoda paani dijiye", "hospital"),
    ("p5", "यह कितने का है?", "Yeh kitne ka hai?", "shop"),
    ("p8", "मुझे मदद चाहिए", "Mujhe madad chahiye", "home"),
]
TEXT = {pid: hindi for pid, hindi, _, _ in PHRASES}
NEW_SENTENCE = "हम्म मुझे मुझे गरम चाय चाहिए"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    phrases = []
    for pid, hindi, hinglish, context in PHRASES:
        takes = [write(f"{pid}_1.wav", say(hindi, 145, 50)), write(f"{pid}_2.wav", say(hindi, 132, 54))]
        phrases.append({"id": pid, "hindi": hindi, "hinglish": hinglish, "context": context, "takes": takes})

    # "Live" clips differ from the saved takes: slower, with a filler or pause.
    write("sample_doctor.wav", say("हम्म", 110, 46), silence(0.45), say(TEXT["p1"], 120, 47))
    write("sample_water.wav", say(TEXT["p3"], 124, 48))
    write("sample_new.wav", say("हम्म", 110, 46), silence(0.35), say("मुझे मुझे गरम चाय चाहिए", 128, 48))
    write("sample_haan.wav", say(TEXT["confirm"], 138, 49))

    manifest = {
        "phrases": phrases,
        "samples": [
            {"id": "doctor", "label": "Doctor, with “umm”", "file": "sample_doctor.wav", "script": "हम्म " + TEXT["p1"]},
            {"id": "water", "label": "Water", "file": "sample_water.wav", "script": TEXT["p3"]},
            {"id": "new", "label": "Unsaved sentence", "file": "sample_new.wav", "script": NEW_SENTENCE},
            {"id": "haan", "label": "Haan", "file": "sample_haan.wav", "script": TEXT["confirm"]},
        ],
    }
    (OUT / "demo.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), "utf-8")
    print(f"Wrote {len(list(OUT.glob('*.wav')))} clips to {OUT}")


if __name__ == "__main__":
    main()
