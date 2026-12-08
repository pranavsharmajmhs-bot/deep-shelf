"""Voice lines for the voiced skits (huss.html), with Kokoro TTS (open weights, Apache-2.0).

    python3 social/tts.py <out-dir> '<json: [[voice, speed, text], ...]>'

Writes <out-dir>/l0.wav, l1.wav ... (silence trimmed) and prints [[file, seconds], ...].
Needs `pip install kokoro-onnx soundfile` and the two model files in $KOKORO_DIR (default
/tmp/kokoro); they are fetched from the kokoro-onnx GitHub release the first time (about 350 MB).
"""
import json, os, sys, urllib.request

DIR = os.environ.get("KOKORO_DIR", "/tmp/kokoro")
REL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
FILES = ["kokoro-v1.0.onnx", "voices-v1.0.bin"]


def main():
    out, spec = sys.argv[1], json.loads(sys.argv[2])
    os.makedirs(DIR, exist_ok=True)
    for f in FILES:
        p = os.path.join(DIR, f)
        if not os.path.exists(p):
            urllib.request.urlretrieve(REL + f, p + ".part")
            os.replace(p + ".part", p)
    import numpy as np, soundfile as sf
    from kokoro_onnx import Kokoro
    k = Kokoro(os.path.join(DIR, FILES[0]), os.path.join(DIR, FILES[1]))
    res = []
    for i, (voice, speed, text) in enumerate(spec):
        s, sr = k.create(text, voice=voice, speed=speed, lang="en-us")
        idx = np.where(np.abs(s) > 0.01)[0]
        if len(idx):
            s = s[max(0, idx[0] - 240): idx[-1] + 2400]
        f = os.path.join(out, f"l{i}.wav")
        sf.write(f, s, sr)
        res.append([f, len(s) / sr])
    print(json.dumps(res))


main()
