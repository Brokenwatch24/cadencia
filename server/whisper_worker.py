"""Transcribe un WAV mono 16 kHz con faster-whisper y escribe palabras con tiempos.

Uso: python -I whisper_worker.py <audio16k.wav> <salida.json>
Salida: [{"w": "hola", "s": 0.42, "e": 0.71}, ...]
Variables: CADENCIA_WHISPER_MODEL (por defecto large-v3-turbo), CADENCIA_LANG (por defecto es).
"""
import json
import os
import site
import sys
import wave

import numpy as np


def cuda_dlls():
    # en Windows, las DLL de CUDA instaladas con pip deben estar en el PATH
    for sp in site.getsitepackages():
        for sub in ("nvidia/cublas/bin", "nvidia/cudnn/bin"):
            for p in (os.path.join(sp, sub), os.path.join(sp, "Lib", "site-packages", sub)):
                if os.path.isdir(p):
                    os.add_dll_directory(p)
                    os.environ["PATH"] = p + os.pathsep + os.environ["PATH"]


def main():
    src, out = sys.argv[1], sys.argv[2]
    cuda_dlls()
    from faster_whisper import WhisperModel

    name = os.environ.get("CADENCIA_WHISPER_MODEL", "large-v3-turbo")
    try:
        model = WhisperModel(name, device="cuda", compute_type="float16")
    except Exception:
        model = WhisperModel(name, device="cpu", compute_type="int8")

    w = wave.open(src)
    audio = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    segments, _ = model.transcribe(
        audio,
        language=os.environ.get("CADENCIA_LANG", "es"),
        word_timestamps=True,
        vad_filter=False,
        condition_on_previous_text=False,
    )
    words = []
    for seg in segments:
        for wd in seg.words or []:
            words.append({"w": wd.word.strip(), "s": round(wd.start, 3), "e": round(wd.end, 3)})
    with open(out, "w", encoding="utf-8") as f:
        json.dump(words, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
