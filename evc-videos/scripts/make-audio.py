# Original procedural audio for EVC Academy videos (no copyright issues).
# usage: python3 make-audio.py <outdir>
import numpy as np, wave, sys, os
SR = 44100
rng = np.random.default_rng(3)
OUT = sys.argv[1]

def midi(m): return 440 * 2 ** ((m - 69) / 12)
def T(d): return np.arange(int(d * SR)) / SR
def lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.empty_like(x); p = 0.0
    for k in range(len(x)): p = (1 - a) * x[k] + a * p; y[k] = p
    return y
def hp(x, fc): return x - lp(x, fc)
def write(name, st):
    st = np.atleast_2d(st)
    if st.shape[0] != 2: st = np.stack([st[0], st[0]])
    st = st.T / (np.abs(st).max() / 0.89)
    with wave.open(os.path.join(OUT, name), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype('<i2').tobytes())

class Track:
    def __init__(s, dur): s.N = int(dur * SR); s.L = np.zeros(s.N); s.R = np.zeros(s.N); s.dur = dur
    def add(s, t0, sig, g=1.0, pan=0.0):
        i = int(t0 * SR)
        if i >= s.N: return
        sig = sig[: s.N - i]
        s.L[i:i + len(sig)] += sig * g * (1 - pan); s.R[i:i + len(sig)] += sig * g * (1 + pan)
    def done(s, drive=1.2):
        m = np.tanh(np.stack([s.L, s.R]) * drive)
        f = int(2 * SR); m[:, -f:] *= np.linspace(1, 0, f); m[:, :int(.3*SR)] *= np.linspace(0, 1, int(.3*SR))
        return m

# ---------- sound effects ----------
def sfx():
    t = T(0.06)  # soft clock tick
    tick = lp(hp(rng.standard_normal(len(t)), 1500), 5000) * np.exp(-t * 160) * 0.6
    tick += np.sin(2 * np.pi * 1100 * t) * np.exp(-t * 120) * 0.5
    write('tick.wav', tick)
    t = T(1.6)  # bell "ding"
    f0 = midi(84)
    bell = sum(a * np.sin(2 * np.pi * f0 * r * t) * np.exp(-t * d) for r, a, d in
               [(1, 1, 3), (2.0, .5, 4.5), (2.76, .35, 6), (5.4, .15, 9)])
    bell += 0.6 * np.sin(2 * np.pi * midi(79) * t) * np.exp(-t * 3.5)
    write('ding.wav', bell * np.minimum(1, t * 400))
    t = T(0.6)  # whoosh: noise with sweeping filter
    n = rng.standard_normal(len(t)); out = np.empty_like(n); p = 0.0
    for k in range(len(n)):
        fc = 300 + 5000 * np.sin(np.pi * k / len(n)) ** 2
        a = np.exp(-2 * np.pi * fc / SR); p = (1 - a) * n[k] + a * p; out[k] = p
    write('whoosh.wav', out * np.sin(np.pi * t / 0.6) ** 2)

# ---------- 1. Lo-fi révision (calme, studieux) ----------
def lofi(dur=51):
    tr = Track(dur); bpm = 80; b = 60 / bpm
    def ep(m, d):  # electric-piano-ish
        t = T(d); f = midi(m)
        s = np.sin(2*np.pi*f*t) + .25*np.sin(2*np.pi*2*f*t)*np.exp(-t*6) + .1*np.sin(2*np.pi*3.01*f*t)*np.exp(-t*9)
        return s * np.exp(-t * 1.2) * np.minimum(1, t * 300) * (1 + .15*np.sin(2*np.pi*4.5*t))
    chords = [[50,53,57,60,64],[43,53,57,59,64],[48,52,55,59,62],[45,52,55,60,64]]  # Dm9 G13 Cmaj9 Am9
    bar = 4 * b; cache = {}
    for i in range(int(dur / bar) + 1):
        t0 = i * bar; ch = chords[i % 4]
        for j, m in enumerate(ch):
            key = (m, 'c')
            if key not in cache: cache[key] = lp(ep(m, bar * 1.1), 2200)
            tr.add(t0 + j * 0.025, cache[key], .16, pan=(j - 2) * .15)
        bt = T(bar); tr.add(t0, np.sin(2*np.pi*midi(ch[0]-12)*bt) * np.minimum(1, bt*20) * np.exp(-bt*.8), .35)
        if i == 0: continue
        for q in [0, 2.5]:  # soft kick
            t = T(.3); k = np.sin(2*np.pi*np.cumsum(45 + 60*np.exp(-t*30))/SR) * np.exp(-t*12)
            tr.add(t0 + q*b, k, .5)
        for q in [1, 3]:  # brushed snare
            t = T(.18); s = lp(rng.standard_normal(len(t)), 3500) * np.exp(-t*22)
            tr.add(t0 + q*b, s, .14)
        for e in range(8):
            t = T(.04); h = hp(rng.standard_normal(len(t)), 6000) * np.exp(-t*120)
            tr.add(t0 + e*b/2 + (0.04 if e % 2 else 0), h, .05, pan=.3)
    crackle = np.zeros(tr.N); idx = rng.integers(0, tr.N, int(dur * 6)); crackle[idx] = rng.uniform(-.3, .3, len(idx))
    tr.L += lp(crackle, 4000) * .5; tr.R += lp(crackle, 4000) * .5
    return tr.done(1.0)

# ---------- 2. Suspense bloc op (battement cardiaque) ----------
def suspense(dur=51):
    tr = Track(dur); bpm = 72; b = 60 / bpm
    t = T(dur)
    drone = (np.sin(2*np.pi*midi(33)*t) + .5*np.sin(2*np.pi*midi(40)*t*1.001)) * (.6 + .4*np.sin(2*np.pi*t/8))
    tr.add(0, drone, .22)
    def strings(notes, d):
        tt = T(d); s = 0
        for m in notes:
            for det in (-0.004, 0, 0.005):
                f = midi(m) * (1 + det); s = s + (2 * ((f * tt) % 1) - 1)
        return lp(s, 1400) * np.minimum(1, tt / 1.5) * np.minimum(1, (d - tt) / 1.5) / (3 * len(notes))
    seq = [[57,60,64],[57,60,65],[55,59,62],[56,59,64]]  # Am, Dm/A, G, E/G#
    bar = 4 * b
    for i in range(int(dur / bar) + 1):
        tr.add(i * bar, strings(seq[i % 4], bar + .5), .35)
    def thump(f, d=.25):
        tt = T(d); return np.sin(2*np.pi*np.cumsum(f + 40*np.exp(-tt*25))/SR) * np.exp(-tt*14)
    lub, dub = thump(55), thump(48)
    for k in range(int(dur / b)):
        tr.add(k * b, lub, .7); tr.add(k * b + .22, dub, .45)
    for k in range(int(dur / (b / 2))):  # pulsing 8ths
        tt = T(b / 2 * .9); f = midi(57)
        p = lp(2 * ((f * tt) % 1) - 1, 700) * np.exp(-tt * 8)
        if k * b / 2 > 2 * bar: tr.add(k * b / 2, p, .09, pan=.25 if k % 2 else -.25)
    return tr.done(1.1)

# ---------- 3. Positif / motivant ----------
def positive(dur=51):
    tr = Track(dur); bpm = 108; b = 60 / bpm; bar = 4 * b
    def piano(m, d=.9):
        tt = T(d); f = midi(m)
        s = sum(a*np.sin(2*np.pi*f*h*tt)*np.exp(-tt*(2+h*2)) for h, a in [(1,1),(2,.4),(3,.2),(4,.1)])
        return s * np.minimum(1, tt * 500)
    prog = [(48,[60,64,67]),(43,[59,62,67]),(45,[60,64,69]),(41,[60,65,69])]  # C G Am F
    cache = {}
    for i in range(int(dur / bar) + 1):
        t0 = i * bar; root, ch = prog[i % 4]
        patt = [0, 2, 1, 2, 0, 2, 1, 2]
        for e in range(8):
            m = ch[patt[e]] + (12 if e in (3, 7) else 0)
            if m not in cache: cache[m] = piano(m)
            tr.add(t0 + e * b / 2, cache[m], .16, pan=-.2 if e % 2 else .2)
        bt = T(b * .95)
        for q in range(4):
            tr.add(t0 + q*b, np.sin(2*np.pi*midi(root-12)*bt)*np.exp(-bt*2.5)*np.minimum(1, bt*200), .4)
        if i == 0: continue
        for q in range(4):
            tt = T(.3); tr.add(t0 + q*b, np.sin(2*np.pi*np.cumsum(50+70*np.exp(-tt*35))/SR)*np.exp(-tt*10), .45)
        for q in (1, 3):  # clap
            tt = T(.15); c = lp(hp(rng.standard_normal(len(tt)), 900), 6000) * np.exp(-tt*25)
            for off in (0, .01, .022): tr.add(t0 + q*b + off, c, .12)
        for s16 in range(16):  # shaker
            tt = T(.05); sh = hp(rng.standard_normal(len(tt)), 7000) * np.exp(-tt*70)
            tr.add(t0 + s16*b/4, sh, .05 if s16 % 2 else .03, pan=.4)
    return tr.done(1.1)

os.makedirs(OUT, exist_ok=True)
sfx()
write('music-lofi.wav', lofi())
write('music-suspense.wav', suspense())
write('music-positif.wav', positive())
print('ok')
