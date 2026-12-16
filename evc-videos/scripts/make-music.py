# Original procedural background track: 120 BPM, A minor (Am-F-C-G), quiz/tension vibe
import numpy as np, wave, sys
SR = 44100; BPM = 120; BEAT = 60 / BPM; BAR = 4 * BEAT
DUR = 51.0
N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)

def midi(m): return 440 * 2 ** ((m - 69) / 12)
def add(buf, start, sig, gain=1.0):
    i = int(start * SR)
    if i >= N: return
    sig = sig[: N - i]
    buf[i:i + len(sig)] += sig * gain

def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR); y = np.zeros_like(x); p = 0.0
    for k in range(len(x)):
        p = (1 - a) * x[k] + a * p; y[k] = p
    return y

def kick():
    t = np.arange(int(0.35 * SR)) / SR
    f = 50 + 90 * np.exp(-t * 35)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)

def hat():
    t = np.arange(int(0.05 * SR)) / SR
    n = rng.standard_normal(len(t)); n = n - np.concatenate([[0], n[:-1]])
    return n * np.exp(-t * 90) * 0.5

def pluck(m, d=0.22):
    t = np.arange(int(d * SR)) / SR
    f = midi(m)
    s = np.sign(np.sin(2 * np.pi * f * t)) * 0.4 + np.sin(2 * np.pi * f * t)
    return lowpass(s, 2600) * np.exp(-t * 14)

def bass(m, d):
    t = np.arange(int(d * SR)) / SR
    f = midi(m)
    saw = 2 * ((f * t) % 1) - 1
    env = np.minimum(1, t * 200) * np.exp(-t * 3)
    return lowpass(saw, 380) * env

def pad(notes, d):
    t = np.arange(int(d * SR)) / SR
    s = sum(np.sin(2 * np.pi * midi(m) * t) + 0.3 * np.sin(2 * np.pi * midi(m) * 2.003 * t) for m in notes)
    env = np.minimum(1, t / 0.4) * np.minimum(1, (d - t) / 0.4)
    return s * env / len(notes)

chords = [  # (bass root, chord tones)
    (45, [57, 60, 64]),  # Am
    (41, [53, 57, 60]),  # F
    (48, [55, 60, 64]),  # C
    (43, [55, 59, 62]),  # G
]
bars = int(DUR / BAR) + 1
cache = {}
for b in range(bars):
    t0 = b * BAR
    root, tones = chords[b % 4]
    intro = b == 0
    # pad
    p = pad(tones, BAR); add(L, t0, p, 0.12); add(R, t0, p, 0.12)
    # arpeggio 16ths
    pattern = [0, 1, 2, 1, 2, 0, 1, 2]
    for s in range(16):
        m = tones[pattern[s % 8]] + 12
        key = m
        if key not in cache: cache[key] = pluck(m)
        pan = 0.35 if s % 2 else -0.35
        add(L, t0 + s * BEAT / 4, cache[key], 0.11 * (1 - pan))
        add(R, t0 + s * BEAT / 4, cache[key], 0.11 * (1 + pan))
    if intro: continue
    # drums
    k = kick(); h = hat()
    for q in range(4):
        add(L, t0 + q * BEAT, k, 0.55); add(R, t0 + q * BEAT, k, 0.55)
        add(L, t0 + q * BEAT + BEAT / 2, h, 0.22); add(R, t0 + q * BEAT + BEAT / 2, h, 0.28)
    # bass 8ths
    for e in range(8):
        bs = bass(root if e % 4 != 3 else root + 12, BEAT / 2)
        add(L, t0 + e * BEAT / 2, bs, 0.32); add(R, t0 + e * BEAT / 2, bs, 0.32)

mix = np.stack([L, R], 1)
mix = np.tanh(mix * 1.3)
fade = int(2.0 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
mix /= np.abs(mix).max() / 0.89
pcm = (mix * 32767).astype('<i2')
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('ok')
