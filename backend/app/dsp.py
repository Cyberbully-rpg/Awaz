"""Deterministic audio preprocessing and feature extraction."""

import io

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

from . import config

SR = config.SAMPLE_RATE
TOP_DB = 25
FRAME_LENGTH = 512
HOP_LENGTH = 160
MAX_PAUSE_SAMPLES = int(0.200 * SR)
KEPT_PAUSE_SAMPLES = int(0.120 * SR)
TARGET_RMS = 0.1
PEAK_LIMIT = 0.98
# Anything whose loudest 32 ms frame is below this is treated as silence.
SILENCE_RMS = 0.003
_HIGH_PASS = butter(2, 60, btype="highpass", fs=SR, output="sos")


class AudioError(ValueError):
    """Raised for audio the user needs to record again."""


def load_wav(data: bytes) -> np.ndarray:
    try:
        audio, sample_rate = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
    except Exception as exc:  # libsndfile raises several unrelated types
        raise AudioError("Could not read the audio. Please send a WAV file.") from exc
    mono = audio.mean(axis=1)
    if len(mono) / sample_rate > config.MAX_RAW_SECONDS:
        raise AudioError("Recording too long")
    if len(mono) / sample_rate < config.MIN_RAW_SECONDS:
        raise AudioError("Recording too short")
    if not np.all(np.isfinite(mono)):
        raise AudioError("The audio is corrupted. Please record again.")
    if sample_rate != SR:
        mono = librosa.resample(mono, orig_sr=sample_rate, target_sr=SR)
    return np.asarray(mono, dtype=np.float32)


def compress_pauses(y: np.ndarray) -> np.ndarray:
    """Shorten internal silences longer than 200 ms to 120 ms."""
    intervals = librosa.effects.split(y, top_db=TOP_DB, frame_length=FRAME_LENGTH, hop_length=HOP_LENGTH)
    if len(intervals) == 0:
        return y
    pieces = []
    previous_end = None
    for start, end in intervals:
        if previous_end is not None:
            if start - previous_end > MAX_PAUSE_SAMPLES:
                pieces.append(np.zeros(KEPT_PAUSE_SAMPLES, dtype=y.dtype))
            else:
                pieces.append(y[previous_end:start])
        pieces.append(y[start:end])
        previous_end = end
    return np.concatenate(pieces)


def normalize_rms(y: np.ndarray) -> np.ndarray:
    rms = float(np.sqrt(np.mean(y**2)))
    if rms > 0:
        y = y * (TARGET_RMS / rms)
    return np.clip(y, -PEAK_LIMIT, PEAK_LIMIT).astype(np.float32)


def preprocess_array(y: np.ndarray, min_speech: float = config.MIN_SPEECH_SECONDS) -> np.ndarray:
    # Remove DC offset and low rumble so they are not mistaken for sound.
    y = sosfiltfilt(_HIGH_PASS, y).astype(np.float32)
    frame_rms = librosa.feature.rms(y=y, frame_length=FRAME_LENGTH, hop_length=HOP_LENGTH)
    if float(frame_rms.max()) < SILENCE_RMS:
        raise AudioError("No speech heard. Please speak closer to the microphone.")
    trimmed, _ = librosa.effects.trim(y, top_db=TOP_DB, frame_length=FRAME_LENGTH, hop_length=HOP_LENGTH)
    if len(trimmed) < min_speech * SR:
        raise AudioError("Recording too short")
    return normalize_rms(compress_pauses(trimmed))


def preprocess(data: bytes, min_speech: float = config.MIN_SPEECH_SECONDS) -> np.ndarray:
    return preprocess_array(load_wav(data), min_speech)


def extract_features(y: np.ndarray) -> np.ndarray:
    """13 MFCCs plus deltas, normalised per utterance. Shape (26, T)."""
    mfcc = librosa.feature.mfcc(y=y, sr=SR, n_mfcc=13, n_fft=512, hop_length=HOP_LENGTH, win_length=400)
    delta = librosa.feature.delta(mfcc, mode="nearest")
    features = np.vstack([mfcc, delta])
    mean = features.mean(axis=1, keepdims=True)
    std = features.std(axis=1, keepdims=True)
    return ((features - mean) / (std + 1e-8)).astype(np.float32)


def to_wav_bytes(y: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    sf.write(buffer, y, SR, format="WAV", subtype="PCM_16")
    return buffer.getvalue()
