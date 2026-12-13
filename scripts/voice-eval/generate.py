"""Synthesise the voice bench's conversations and cut them into browser-like chunks.

    /tmp/rtools/venv/bin/python3 -I scripts/voice-eval/generate.py [--out /tmp/voice-eval] [--scenario s03-child-father]

Each turn of scripts/voice-eval/scenarios.json is spoken by an edge-tts voice (needs the network), decoded by
ffmpeg to 16 kHz mono, trimmed, levelled, and joined to the next turn with a seeded gap. A faint seeded noise
floor stands in for the room. The conversation is then cut the way src/voice/cloud.ts createChunkRecorder cuts
the microphone in conversation mode (src/consult/voice.ts: a cut after 1000 ms of silence that follows speech,
never shorter than 1.5 s, a hard cap of 12 s, a chunk with under 250 ms of speech is dropped), so some chunks
hold several voices and some turns are split. A consent scenario's turns are separate clips, cut like
listenOnceCloud (900 ms of silence, 300 ms minimum, first chunk only).

Writes <out>/<scenario>/chunk-NN.wav, full.wav and truth.json (each chunk's turns with overlap fractions, each
turn's offsets), and <out>/index.json. Audio stays outside the repo. Synthetic voices and fictional people only.
"""

import argparse
import asyncio
import hashlib
import json
import math
import os
import subprocess
import sys
from pathlib import Path

import edge_tts
import numpy as np
import soundfile as sf

RATE = 16_000
# The browser's ScriptProcessor frame is 4096 samples at 48 kHz (85.3 ms); the same length at 16 kHz.
FRAME = round(4096 * RATE / 48_000)
QUIET = 0.005
CONVERSATION = {"silenceMs": 1000, "minChunkMs": 1500, "maxChunkMs": 12_000}
CONSENT = {"silenceMs": 900, "minChunkMs": 300, "maxChunkMs": 15_000}
LEAD_MS = 600
TRAIL_MS = 1600
HERE = Path(__file__).resolve().parent
DEFAULT_FFMPEG = "/tmp/rtools/ffmpeg-7.0.2-amd64-static/ffmpeg"


def ms(n: int) -> float:
    return n / RATE * 1000


def percentile(values: list[float], p: float) -> float:
    """Nearest rank, as src/voice/level.ts percentile()."""
    if not values:
        return 0.0
    s = sorted(values)
    i = min(len(s) - 1, max(0, math.ceil(p * len(s)) - 1))
    return s[i]


class VoiceGate:
    """src/voice/level.ts createVoiceGate: speech is a frame well above the 20th percentile of the last ~3 s."""

    def __init__(self, window: int):
        self.window = window
        self.ring = [QUIET] * min(8, window)

    def is_speech(self, rms: float) -> bool:
        self.ring.append(rms)
        while len(self.ring) > self.window:
            self.ring.pop(0)
        floor = percentile(self.ring, 0.2)
        return rms > max(0.012, floor * 2.2, floor + 0.008)


def cut_chunks(audio: np.ndarray, silence_ms: int, min_chunk_ms: int, max_chunk_ms: int) -> list[tuple[int, int]]:
    """createChunkRecorder's onAudio + emit, frame by frame; returns [start, end) sample ranges that are sent."""
    gate = VoiceGate(round(3 * RATE / FRAME))
    out: list[tuple[int, int]] = []
    buffers: list[tuple[int, int]] = []  # (start, length) of each frame held
    samples = voiced = silence = 0

    def emit() -> None:
        nonlocal buffers, samples, voiced, silence
        if not buffers:
            return
        had_speech = ms(voiced) >= 250
        start = buffers[0][0]
        end = buffers[-1][0] + buffers[-1][1]
        buffers, samples, voiced, silence = [], 0, 0, 0
        if had_speech:
            out.append((start, end))

    for pos in range(0, len(audio), FRAME):
        frame = audio[pos : pos + FRAME]
        if len(frame) == 0:
            break
        rms = float(np.sqrt(np.mean(frame.astype(np.float64) ** 2)))
        speaking = gate.is_speech(rms)
        buffers.append((pos, len(frame)))
        samples += len(frame)
        if speaking:
            voiced += len(frame)
            silence = 0
        else:
            silence += len(frame)
        if voiced == 0 and ms(samples) > 1500:
            # Only silence so far: keep a short pre-roll so the first word is not clipped.
            while len(buffers) > 2:
                samples -= buffers.pop(0)[1]
            continue
        length = ms(samples)
        if length >= max_chunk_ms or (voiced > 0 and ms(silence) >= silence_ms and length >= min_chunk_ms):
            emit()
    emit()  # stop(): the last chunk, if it has speech
    return out


def tts_key(turn: dict) -> str:
    raw = json.dumps([turn["voice"], turn.get("rate", "+0%"), turn.get("pitch", "+0Hz"), turn["text"]])
    return hashlib.sha1(raw.encode()).hexdigest()[:16]


async def synth_one(turn: dict, path: Path, sem: asyncio.Semaphore) -> None:
    if path.exists() and path.stat().st_size > 0:
        return
    async with sem:
        for attempt in range(4):
            try:
                tmp = path.with_suffix(".part")
                comm = edge_tts.Communicate(
                    turn["text"], turn["voice"], rate=turn.get("rate", "+0%"), pitch=turn.get("pitch", "+0Hz")
                )
                await comm.save(str(tmp))
                if tmp.stat().st_size == 0:
                    raise RuntimeError("empty audio")
                tmp.rename(path)
                return
            except Exception as err:  # network hiccups: retry, then give up loudly
                if attempt == 3:
                    raise RuntimeError(f"edge-tts failed for {turn['voice']}: {turn['text']!r}: {err}") from err
                await asyncio.sleep(1.5 * (attempt + 1))


def decode(ffmpeg: str, path: Path) -> np.ndarray:
    raw = subprocess.run(
        [ffmpeg, "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def trim_and_level(x: np.ndarray) -> np.ndarray:
    """Drops the voice's own leading/trailing silence (10 ms frames under 0.01 RMS), keeps 40 ms, levels to -20 dBFS."""
    win = RATE // 100
    n = len(x) // win
    if n == 0:
        return x
    rms = np.sqrt(np.mean(x[: n * win].reshape(n, win).astype(np.float64) ** 2, axis=1))
    loud = np.nonzero(rms > 0.01)[0]
    if len(loud):
        a = max(0, loud[0] * win - 4 * win)
        b = min(len(x), (loud[-1] + 1) * win + 4 * win)
        x = x[a:b]
    level = float(np.sqrt(np.mean(x.astype(np.float64) ** 2))) or 1.0
    y = x * (0.1 / level)
    peak = float(np.max(np.abs(y))) or 1.0
    if peak > 0.95:
        y = y * (0.95 / peak)
    return y.astype(np.float32)


def overlaps(chunk: tuple[int, int], turns: list[dict]) -> list[dict]:
    cs, ce = chunk
    res = []
    for t in turns:
        ts, te = t["_start"], t["_end"]
        ov = min(ce, te) - max(cs, ts)
        if ov > 0:
            res.append(
                {
                    "index": t["index"],
                    "overlapMs": round(ms(ov)),
                    "ofTurn": round(ov / max(1, te - ts), 3),
                    "ofChunk": round(ov / max(1, ce - cs), 3),
                }
            )
    return res


def write_wav(path: Path, x: np.ndarray) -> None:
    sf.write(str(path), np.clip(x, -1, 1), RATE, subtype="PCM_16")


def build(scn: dict, clips: dict[str, np.ndarray], out: Path, noise_db: float) -> dict:
    rng = np.random.default_rng(scn["seed"])
    folder = out / scn["id"]
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("chunk-*.wav"):
        old.unlink()
    noise_rms = 10 ** (noise_db / 20)
    turns = []
    for i, t in enumerate(scn["turns"]):
        turns.append(
            {
                "index": i,
                "role": t["role"],
                "label": t.get("label"),
                "lang": t["lang"],
                "voice": t["voice"],
                "text": t["text"],
                "english": t["english"],
                "_audio": clips[tts_key(t)],
            }
        )
    chunks = []
    if scn.get("kind") == "consent":
        # One clip per answer, cut like listenOnceCloud; the timeline is the clips back to back.
        parts, pos = [], 0
        for t in turns:
            lead, trail = np.zeros(round(0.4 * RATE), np.float32), np.zeros(round(1.2 * RATE), np.float32)
            clip = np.concatenate([lead, t["_audio"], trail])
            clip = clip + rng.normal(0, noise_rms, len(clip)).astype(np.float32)
            t["_start"], t["_end"] = pos + len(lead), pos + len(lead) + len(t["_audio"])
            cut = cut_chunks(clip, CONSENT["silenceMs"], CONSENT["minChunkMs"], CONSENT["maxChunkMs"])
            if cut:
                a, b = cut[0]
                chunks.append({"range": (pos + a, pos + b), "audio": clip[a:b], "lang": t["lang"], "withVisit": False})
            parts.append(clip)
            pos += len(clip)
        full = np.concatenate(parts)
        chunker = {**CONSENT, "frame": FRAME, "firstChunkOnly": True}
    else:
        lo, hi = scn.get("gapMs", [150, 1200])
        parts = [np.zeros(round(LEAD_MS * RATE / 1000), np.float32)]
        pos = len(parts[0])
        gaps = []
        for i, t in enumerate(turns):
            t["_start"], t["_end"] = pos, pos + len(t["_audio"])
            parts.append(t["_audio"])
            pos += len(t["_audio"])
            gap_ms = int(rng.integers(lo, hi + 1)) if i < len(turns) - 1 else TRAIL_MS
            gaps.append(gap_ms)
            parts.append(np.zeros(round(gap_ms * RATE / 1000), np.float32))
            pos += len(parts[-1])
        full = np.concatenate(parts)
        full = full + rng.normal(0, noise_rms, len(full)).astype(np.float32)
        for a, b in cut_chunks(full, CONVERSATION["silenceMs"], CONVERSATION["minChunkMs"], CONVERSATION["maxChunkMs"]):
            chunks.append({"range": (a, b), "audio": full[a:b], "lang": scn["patient"]["language"], "withVisit": True})
        chunker = {**CONVERSATION, "frame": FRAME, "gapsMs": gaps[:-1]}

    write_wav(folder / "full.wav", full)
    chunk_rows = []
    for k, c in enumerate(chunks, start=1):
        name = f"chunk-{k:02d}.wav"
        write_wav(folder / name, c["audio"])
        a, b = c["range"]
        chunk_rows.append(
            {
                "index": k - 1,
                "file": name,
                "startMs": round(ms(a)),
                "endMs": round(ms(b)),
                "lang": c["lang"],
                "withVisit": c["withVisit"],
                "turns": overlaps(c["range"], turns),
            }
        )
    truth = {
        "id": scn["id"],
        "title": scn["title"],
        "kind": scn.get("kind", "conversation"),
        "patient": scn["patient"],
        "sampleRate": RATE,
        "durationMs": round(ms(len(full))),
        "chunker": chunker,
        "turns": [
            {k: v for k, v in t.items() if not k.startswith("_")}
            | {"startMs": round(ms(t["_start"])), "endMs": round(ms(t["_end"]))}
            for t in turns
        ],
        "chunks": chunk_rows,
    }
    (folder / "truth.json").write_text(json.dumps(truth, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return truth


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenarios", default=str(HERE / "scenarios.json"))
    ap.add_argument("--out", default="/tmp/voice-eval")
    ap.add_argument("--scenario", action="append", help="only this scenario id (repeatable)")
    ap.add_argument("--noise-db", type=float, default=-62.0, help="room noise floor, dBFS RMS")
    ap.add_argument("--concurrency", type=int, default=6)
    ap.add_argument("--ffmpeg", default=os.environ.get("FFMPEG", DEFAULT_FFMPEG))
    args = ap.parse_args()

    spec = json.loads(Path(args.scenarios).read_text(encoding="utf-8"))
    scenarios = [s for s in spec["scenarios"] if not args.scenario or s["id"] in args.scenario]
    if not scenarios:
        sys.exit(f"no scenario matches {args.scenario}")
    out = Path(args.out)
    cache = out / ".tts-cache"
    cache.mkdir(parents=True, exist_ok=True)

    sem = asyncio.Semaphore(args.concurrency)
    todo = {tts_key(t): t for s in scenarios for t in s["turns"]}
    print(f"speaking {len(todo)} distinct turns (cache: {cache})", flush=True)
    await asyncio.gather(*(synth_one(t, cache / f"{k}.mp3", sem) for k, t in todo.items()))
    clips = {k: trim_and_level(decode(args.ffmpeg, cache / f"{k}.mp3")) for k in todo}

    index = []
    for scn in scenarios:
        truth = build(scn, clips, out, args.noise_db)
        multi = sum(1 for c in truth["chunks"] if len(c["turns"]) > 1)
        split = sum(1 for t in truth["turns"] if sum(1 for c in truth["chunks"] if any(x["index"] == t["index"] for x in c["turns"])) > 1)
        print(
            f"{scn['id']:<26} {len(truth['turns']):>2} turns  {len(truth['chunks']):>2} chunks  "
            f"{multi} multi-turn  {split} split turns  {truth['durationMs'] / 1000:.1f} s",
            flush=True,
        )
        index.append({"id": scn["id"], "turns": len(truth["turns"]), "chunks": len(truth["chunks"])})
    if not args.scenario:
        (out / "index.json").write_text(json.dumps({"scenarios": index}, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {sum(i['chunks'] for i in index)} chunks for {len(index)} scenarios under {out}")


if __name__ == "__main__":
    asyncio.run(main())
