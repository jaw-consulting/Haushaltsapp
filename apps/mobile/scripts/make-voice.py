"""Vorlesestimme des Kindermodus: feste Sätze einmal erzeugen, in der App nur noch abspielen (spec 22 T5).

Modell: Supertonic 3 (Supertone, OpenRAIL-M, läuft lokal), Stimme F5 «sanft, ruhig». Die Lizenz verlangt den
Hinweis «mit KI erzeugt», er steht bei den Kindereinstellungen.
  pip install sherpa-onnx soundfile numpy   (dazu ffmpeg)
  python3 scripts/make-voice.py <Ordner des Modells sherpa-onnx-supertonic-3-tts-int8-…> [de|fr|en …]
Neue Sätze: in scripts/voice-lines.json ergänzen («Satz mit {0}|Wort» für Platzhalter). Vorhandene Dateien bleiben.
Klingt ein Satz undeutlich: Datei löschen und mit SPEED=0.8 (langsamer) neu erzeugen.
"""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile

import numpy as np
import sherpa_onnx as so
import soundfile as sf

ROOT = pathlib.Path(__file__).resolve().parent.parent
VOICE_F5 = 4
LANGS = ["de", "fr", "en"]


def dictionary(lang):
    if lang == "de":
        return None
    src = (ROOT / f"src/i18n/{lang}.ts").read_text()
    return {json.loads(a): json.loads(b) for a, b in re.findall(r'^\s*("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),?$', src, re.M)}


def line(entry, words):
    text, *args = entry.split("|")
    if words:
        text, args = words[text], [words[a] for a in args]
    for i, a in enumerate(args):
        text = text.replace("{%d}" % i, a)
    return text


def model(d):
    m = so.OfflineTtsSupertonicModelConfig(
        duration_predictor=f"{d}/duration_predictor.int8.onnx",
        text_encoder=f"{d}/text_encoder.int8.onnx",
        vector_estimator=f"{d}/vector_estimator.int8.onnx",
        vocoder=f"{d}/vocoder.int8.onnx",
        tts_json=f"{d}/tts.json",
        unicode_indexer=f"{d}/unicode_indexer.bin",
        voice_style=f"{d}/voice.bin",
    )
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=m, num_threads=2)))


def tidy(x, sr):
    """Stille am Rand weg, gleiche Lautstärke, weich ein- und ausblenden."""
    loud = np.flatnonzero(np.abs(x) > 0.01)
    x = x[max(0, loud[0] - int(0.04 * sr)) : loud[-1] + int(0.12 * sr)]
    x = x * min(0.13 / np.sqrt(np.mean(x**2)), 0.85 / np.abs(x).max())
    n = int(0.03 * sr)
    x[:n] *= np.linspace(0, 1, n)
    x[-n:] *= np.linspace(1, 0, n)
    return x


def main():
    tts = None
    only = sys.argv[2:] or LANGS
    lines = json.loads((ROOT / "scripts/voice-lines.json").read_text())
    table = {}
    for lang in LANGS:
        words = dictionary(lang)
        out = ROOT / "assets/voice" / lang
        out.mkdir(parents=True, exist_ok=True)
        keep = set()
        for entry in lines:
            text = line(entry, words)
            name = hashlib.md5(text.encode()).hexdigest()[:10] + ".mp3"
            keep.add(name)
            assert table.get(text, (lang,))[0] == lang, f"gleicher Satz in zwei Sprachen: {text}"
            table[text] = (lang, name)
            if lang not in only or (out / name).exists():
                continue
            tts = tts or model(sys.argv[1])
            g = so.GenerationConfig()
            g.sid, g.speed, g.num_steps, g.extra = VOICE_F5, float(os.environ.get("SPEED", 0.92)), 16, {"lang": lang}
            a = tts.generate(text, g)
            with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
                sf.write(tmp.name, tidy(np.array(a.samples), a.sample_rate), a.sample_rate)
                subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tmp.name, "-ac", "1", "-b:a", "64k", str(out / name)], check=True)
        for f in out.glob("*.mp3"):
            if f.name not in keep:
                f.unlink()
    rows = "\n".join(f"  {json.dumps(t, ensure_ascii=False)}: require('../../assets/voice/{l}/{n}')," for t, (l, n) in table.items())
    (ROOT / "src/lib/voice-files.ts").write_text(
        "/** Erzeugt von scripts/make-voice.py, nicht von Hand ändern. Satz in der jeweiligen Sprache -> Aufnahme. */\n"
        f"export const VOICE_FILES: Record<string, number> = {{\n{rows}\n}};\n"
    )
    print(f"{len(table)} Sätze")


main()
