# 능선의 깃발 배경 음악 — 직접 작곡한 곡을 MIDI로 만듦 (FluidSynth로 오케스트라 렌더링)
# 곡: title(처음 화면) · battle(아군 턴) · enemy(적 턴) · victory(승리) · defeat(패배)
import random, sys, mido

random.seed(625)
TPB = 480
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def n(s):
    """'D4', 'Bb3', 'C#5' → MIDI 번호"""
    base = NOTE[s[0]]
    i = 1
    while i < len(s) and s[i] in '#b':
        base += 1 if s[i] == '#' else -1
        i += 1
    return base + 12 * (int(s[i:]) + 1)


# 화음: 근음 + 구성음 (음이름)
CH = {
    'Dm': ['D', 'F', 'A'], 'Bb': ['Bb', 'D', 'F'], 'A': ['A', 'C#', 'E'], 'Gm': ['G', 'Bb', 'D'],
    'C': ['C', 'E', 'G'], 'F': ['F', 'A', 'C'], 'Eb': ['Eb', 'G', 'Bb'], 'D': ['D', 'F#', 'A'],
    'G': ['G', 'B', 'D'], 'Asus': ['A', 'D', 'E'], 'Gm/Bb': ['Bb', 'D', 'G'],
}


def pc(name):
    base = NOTE[name[0]]
    for c in name[1:]:
        base += 1 if c == '#' else -1
    return base % 12


def voice(chord, lo, count):
    """lo 이상에서 화음 구성음을 count개 쌓음"""
    pcs = [pc(x) for x in CH[chord]]
    out, m = [], lo
    while len(out) < count:
        if m % 12 in pcs:
            out.append(m)
        m += 1
    return out


def root(chord, octave):
    return pc(CH[chord][0]) + 12 * (octave + 1)


class Song:
    # 악기: (채널, GM 프로그램, 볼륨, 팬, 잔향)
    INST = {
        'vln': (0, 48, 100, 40, 80), 'vla': (1, 49, 92, 58, 80), 'vc': (2, 42, 100, 84, 70), 'cb': (3, 43, 104, 96, 70),
        'hn': (4, 60, 104, 50, 85), 'tpt': (5, 56, 92, 74, 70), 'tbn': (6, 57, 96, 86, 70), 'tba': (7, 58, 96, 78, 65),
        'timp': (8, 47, 112, 56, 75), 'perc': (9, 48, 100, 64, 55), 'choir': (10, 52, 84, 64, 100), 'trem': (11, 44, 96, 46, 80),
        'pizz': (12, 45, 96, 70, 60), 'brass': (13, 61, 90, 70, 75), 'fl': (14, 73, 80, 36, 85),
    }

    def __init__(self, bpm):
        self.bpm = bpm
        self.ev = []  # (tick, 순서, 채널, 메시지)

    def t(self, beat):
        return int(round(beat * TPB))

    def note(self, inst, beat, dur, pitch, vel, hum=True):
        ch = self.INST[inst][0]
        if isinstance(pitch, str):
            pitch = n(pitch)
        jit = random.randint(-8, 8) if hum and ch != 9 else 0
        v = max(1, min(127, vel + (random.randint(-6, 6) if hum else 0)))
        st = max(0, self.t(beat) + jit)
        en = max(st + 10, self.t(beat + dur) - 6)
        self.ev.append((st, 1, ch, mido.Message('note_on', channel=ch, note=pitch, velocity=v)))
        self.ev.append((en, 0, ch, mido.Message('note_off', channel=ch, note=pitch, velocity=0)))

    def chord(self, inst, beat, dur, pitches, vel):
        for p in pitches:
            self.note(inst, beat, dur, p, vel)

    def cc(self, inst, beat, num, val):
        ch = self.INST[inst][0]
        self.ev.append((self.t(beat), -1, ch, mido.Message('control_change', channel=ch, control=num, value=int(max(0, min(127, val))))))

    def swell(self, inst, beat, dur, a, b, steps=16):
        for i in range(steps + 1):
            self.cc(inst, beat + dur * i / steps, 11, a + (b - a) * i / steps)

    def roll(self, beat, dur, pitch, v0, v1, step=0.125):
        """팀파니 트레몰로(롤) — 점점 세게"""
        k = int(dur / step)
        for i in range(k):
            self.note('timp', beat + i * step, step, pitch, int(v0 + (v1 - v0) * i / max(1, k - 1)), hum=False)

    def save(self, path, beats):
        mid = mido.MidiFile(ticks_per_beat=TPB)
        tr = mido.MidiTrack()
        mid.tracks.append(tr)
        head = [mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(self.bpm))]
        for name, (ch, prog, vol, pan, rev) in self.INST.items():
            if ch == 9:
                head.append(mido.Message('program_change', channel=9, program=prog))
            else:
                head.append(mido.Message('program_change', channel=ch, program=prog))
            head += [mido.Message('control_change', channel=ch, control=7, value=vol),
                     mido.Message('control_change', channel=ch, control=10, value=pan),
                     mido.Message('control_change', channel=ch, control=91, value=rev),
                     mido.Message('control_change', channel=ch, control=93, value=0),
                     mido.Message('control_change', channel=ch, control=11, value=110)]
        for m in head:
            tr.append(m.copy(time=0))
        evs = sorted(self.ev, key=lambda e: (e[0], e[1]))
        now = 0
        for tick, _, _, msg in evs:
            tr.append(msg.copy(time=tick - now))
            now = tick
        end = self.t(beats)
        tr.append(mido.MetaMessage('end_of_track', time=max(0, end - now)))
        mid.save(path)


# ───────── 주제 선율 (직접 작곡) — (박, 길이, 음)
THEME_A = [  # 8마디, 4/4 — 무겁고 비장한 주제
    (0, 1, 'D4'), (1, 2, 'A4'), (3, 1, 'G4'),
    (4, 1, 'F4'), (5, .5, 'E4'), (5.5, .5, 'F4'), (6, 2, 'D4'),
    (8, 1, 'Bb3'), (9, 2, 'F4'), (11, 1, 'E4'),
    (12, 4, 'A4'),
    (16, 1, 'D5'), (17, 1, 'C5'), (18, 1, 'Bb4'), (19, 1, 'A4'),
    (20, 2, 'G4'), (22, 1, 'Bb4'), (23, 1, 'A4'),
    (24, 1, 'F4'), (25, 1, 'E4'), (26, 1, 'D4'), (27, 1, 'C#4'),
    (28, 4, 'D4'),
]
HARM_A = ['Dm', 'Dm', 'Bb', 'A', 'Bb', 'Gm', 'A', 'Dm']
THEME_B = [  # 8마디 — 다시 일어서는 희망 (F장조 쪽)
    (0, 1, 'F4'), (1, 1, 'A4'), (2, 2, 'C5'),
    (4, 1, 'Bb4'), (5, 1, 'A4'), (6, 2, 'G4'),
    (8, 1, 'A4'), (9, 1, 'C5'), (10, 2, 'F5'),
    (12, 1, 'E5'), (13, 1, 'D5'), (14, 2, 'C5'),
    (16, 2, 'D5'), (18, 1, 'Bb4'), (19, 1, 'G4'),
    (20, 2, 'C5'), (22, 1, 'A4'), (23, 1, 'F4'),
    (24, 1, 'G4'), (25, 1, 'A4'), (26, 1, 'Bb4'), (27, 1, 'E4'),
    (28, 2, 'F4'), (30, 2, 'A4'),
]
HARM_B = ['F', 'Gm', 'F', 'C', 'Bb', 'F', 'Gm', 'A']


def melody(s, inst, start, theme, vel, scale=1.0, octave=0, cresc=0):
    for b, d, p in theme:
        v = vel + int(cresc * b / 32)
        s.note(inst, start + b * scale, d * scale, n(p) + 12 * octave, v)


def pad(s, inst, start, harm, bar, lo, count, vel):
    for i, c in enumerate(harm):
        s.chord(inst, start + i * bar, bar, voice(c, lo, count), vel)


def bass(s, start, harm, bar, vel, oct_cb=1, oct_vc=2):
    for i, c in enumerate(harm):
        s.note('cb', start + i * bar, bar, root(c, oct_cb), vel)
        s.note('vc', start + i * bar, bar, root(c, oct_vc), vel - 6)


# ───────── 1) 처음 화면 — 느리고 비장함 (72bpm, 32마디)
def title():
    s = Song(72)
    # 도입 4마디: 낮은 현 + 팀파니 롤 + 북소리
    s.swell('vla', 0, 8, 40, 100)
    s.chord('vla', 0, 8, [n('D3'), n('A3'), n('D4')], 70)
    s.note('cb', 0, 8, 'D2', 80); s.note('vc', 0, 8, 'D3', 70)
    s.roll(4, 3.5, n('D2'), 40, 100)
    for b in range(8, 16, 4):
        s.note('perc', b, 1, 36, 70, hum=False)
    s.chord('vla', 8, 8, [n('C#3'), n('E3'), n('A3')], 70)
    s.note('cb', 8, 8, 'A1', 84); s.note('vc', 8, 8, 'A2', 74)
    s.chord('choir', 8, 8, [n('A3'), n('E4')], 60); s.swell('choir', 8, 8, 30, 90)
    s.roll(14, 1.9, n('A1'), 50, 110)
    # A 주제: 호른 솔로 (마디 5~12)
    A0 = 16
    pad(s, 'vla', A0, HARM_A, 4, n('F3'), 3, 64)
    bass(s, A0, HARM_A, 4, 76)
    melody(s, 'hn', A0, THEME_A, 92, cresc=12)
    for i in range(8):
        s.note('timp', A0 + i * 4, 1, root(HARM_A[i], 2) if root(HARM_A[i], 2) <= n('F3') else root(HARM_A[i], 1), 70, hum=False)
    # B 주제: 현 전체 + 합창 (마디 13~20)
    B0 = A0 + 32
    s.swell('vln', B0, 32, 70, 115)
    melody(s, 'vln', B0, THEME_B, 90, octave=0, cresc=20)
    melody(s, 'fl', B0 + 16, THEME_B[12:], 70, octave=1)
    pad(s, 'vla', B0, HARM_B, 4, n('C3'), 3, 70)
    pad(s, 'choir', B0, HARM_B, 4, n('F3'), 3, 66)
    bass(s, B0, HARM_B, 4, 82)
    for i in range(8):
        s.note('perc', B0 + i * 4, 1, 36, 60 + i * 4, hum=False)
    s.roll(B0 + 30, 2, n('A1'), 50, 118)
    # A 주제 다시: 트럼펫·호른 전체 + 북 행진 (마디 21~28)
    C0 = B0 + 32
    s.note('perc', C0, 4, 49, 100, hum=False)
    melody(s, 'tpt', C0, THEME_A, 100, cresc=14)
    melody(s, 'hn', C0, THEME_A, 96, octave=-1)
    melody(s, 'vln', C0, THEME_A, 88, octave=1)
    pad(s, 'tbn', C0, HARM_A, 4, n('D3'), 3, 80)
    pad(s, 'choir', C0, HARM_A, 4, n('A3'), 3, 74)
    for i, c in enumerate(HARM_A):
        s.note('tba', C0 + i * 4, 4, root(c, 1), 86)
    bass(s, C0, HARM_A, 4, 90)
    for bar in range(8):
        b0 = C0 + bar * 4
        s.note('timp', b0, 1, root(HARM_A[bar], 1), 100, hum=False)
        s.note('timp', b0 + 2, 1, root(HARM_A[bar], 1) + 7 if root(HARM_A[bar], 1) + 7 <= n('A2') else root(HARM_A[bar], 1), 84, hum=False)
        for k, v in [(0, 96), (1.5, 58), (1.75, 64), (2, 86), (3, 70), (3.5, 60), (3.75, 70)]:
            s.note('perc', b0 + k, .25, 38, v, hum=False)
    # 끝 4마디: 딸림화음(A)에 머물다 처음으로 이어짐
    E0 = C0 + 32
    s.chord('vla', E0, 16, [n('A2'), n('E3'), n('A3'), n('C#4')], 76); s.swell('vla', E0, 16, 100, 50)
    s.note('cb', E0, 16, 'A1', 80); s.note('vc', E0, 16, 'A2', 72)
    s.note('hn', E0, 6, 'E4', 80); s.note('hn', E0 + 6, 2, 'D4', 74); s.note('hn', E0 + 8, 8, 'C#4', 70)
    s.roll(E0 + 12, 3.9, n('A1'), 40, 96)
    total = E0 + 16
    return s, total


# ───────── 2) 아군 턴 — 긴박한 현 오스티나토 + 행진 북 (112bpm, 36마디)
def battle():
    s = Song(112)

    def ostinato(b0, bars, harm, vel):
        for i in range(bars):
            c = harm[i % len(harm)]
            r = root(c, 2)
            low = r if r <= n('G2') else r - 12
            pat = [0, 0, 0, 0, 3, 3, 2, 2] if c in ('Dm', 'Gm') else [0, 0, 0, 0, 0, 0, 0, 0]
            for k in range(8):
                s.note('vc', b0 + i * 4 + k * .5, .4, low + 12 + (pat[k] if pat[k] in (0,) else [0, 0, 2, 3][pat[k]]), vel - (0 if k % 2 == 0 else 14))
                s.note('cb', b0 + i * 4 + k * .5, .4, low, vel - 10 - (0 if k % 2 == 0 else 14))
            # 바이올린 16분 음형
            tones = voice(c, n('A4'), 3)
            seq = [tones[0], tones[1], tones[2], tones[1]]
            for k in range(16):
                s.note('vln', b0 + i * 4 + k * .25, .22, seq[k % 4], vel - 22 + (12 if k % 4 == 0 else 0))

    def drums(b0, bars, intense):
        for i in range(bars):
            b = b0 + i * 4
            s.note('perc', b, 1, 36, 100 if intense else 84, hum=False)
            s.note('perc', b + 2, 1, 36, 84 if intense else 70, hum=False)
            pat = [(0, 90), (.75, 55), (1, 70), (1.5, 60), (1.75, 66), (2, 86), (2.75, 55), (3, 72), (3.25, 58), (3.5, 74), (3.75, 80)]
            for k, v in pat:
                s.note('perc', b + k, .25, 38, v - (0 if intense else 18), hum=False)

    def timp(b0, harm, vel):
        for i, c in enumerate(harm):
            r = root(c, 1)
            r = r if r >= n('F1') else r + 12
            s.note('timp', b0 + i * 4, 1, r, vel, hum=False)
            s.note('timp', b0 + i * 4 + 1.5, .5, r, vel - 20, hum=False)
            s.note('timp', b0 + i * 4 + 2, 1, r, vel - 8, hum=False)

    # 도입 4마디
    H0 = ['Dm', 'Dm', 'Dm', 'A']
    ostinato(0, 4, H0, 84)
    s.swell('vc', 0, 16, 60, 110); s.swell('vln', 0, 16, 40, 100)
    s.roll(12, 3.9, n('A1'), 50, 112)
    # A: 금관 화음 찌르기 8마디
    HA = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Bb', 'A']
    A0 = 16
    ostinato(A0, 8, HA, 96)
    drums(A0, 8, False)
    timp(A0, HA, 100)
    s.note('perc', A0, 4, 49, 104, hum=False)
    for i, c in enumerate(HA):
        b = A0 + i * 4
        s.chord('tbn', b, .6, voice(c, n('D3'), 3), 104)
        s.chord('tbn', b + 2.5, .4, voice(c, n('D3'), 3), 90)
        s.chord('tbn', b + 3, .9, voice(c, n('D3'), 3), 98)
        s.note('tba', b, .8, root(c, 1), 100)
        s.chord('hn', b, 4, voice(c, n('F3'), 2), 70)
    # C: 주제를 호른으로 (16마디, 2배 느린 값)
    C0 = A0 + 32
    HC = []
    for c in HARM_A:
        HC += [c, c]
    ostinato(C0, 16, HC, 92)
    drums(C0, 16, True)
    timp(C0, HC, 104)
    s.note('perc', C0, 4, 49, 110, hum=False)
    melody(s, 'hn', C0, THEME_A, 104, scale=2, cresc=10)
    melody(s, 'tpt', C0 + 32, THEME_A[11:], 100, scale=2)
    pad(s, 'tbn', C0, HC, 4, n('A2'), 3, 76)
    pad(s, 'choir', C0 + 32, HC[8:], 4, n('A3'), 3, 70)
    for i, c in enumerate(HC):
        s.note('tba', C0 + i * 4, 4, root(c, 1), 82)
    # B: 트레몰로 현 + 북 고조 (8마디)
    B0 = C0 + 64
    HB = ['Gm', 'Gm', 'Dm', 'Dm', 'Bb', 'C', 'Asus', 'A']
    for i, c in enumerate(HB):
        b = B0 + i * 4
        s.chord('trem', b, 4, voice(c, n('D4'), 4), 70 + i * 5)
        s.note('cb', b, 4, root(c, 1) if c != 'Asus' else n('A1'), 90)
        s.note('vc', b, 4, root(c, 2), 84)
        s.chord('brass', b, 4, voice(c, n('F3'), 3), 60 + i * 5)
    s.swell('trem', B0, 32, 70, 120)
    drums(B0, 8, True)
    for i in range(8):
        for k in range(8):
            s.note('timp', B0 + i * 4 + k * .5, .5, n('D2') if i < 6 else n('A1'), 60 + i * 6 + k * 2, hum=False)
    s.roll(B0 + 28, 3.9, n('A1'), 70, 124)
    s.note('perc', B0 + 28, 4, 49, 96, hum=False)
    total = B0 + 32
    return s, total


# ───────── 3) 적 턴 — 낮고 불길한 반음 동기 + 큰북 (92bpm, 24마디)
def enemy():
    s = Song(92)
    H = ['Dm', 'Eb', 'Dm', 'Eb', 'Dm', 'Bb', 'Gm', 'A']
    for rep in range(3):
        b0 = rep * 32
        lv = rep * 10
        for i, c in enumerate(H):
            b = b0 + i * 4
            s.note('cb', b, 4, 'D2' if c in ('Dm', 'Eb') else root(c, 1), 84 + lv)
            s.chord('trem', b, 4, voice(c, n('A3'), 3), 56 + lv)
            s.chord('choir', b, 4, voice(c, n('D3'), 2), 50 + lv)
            # 3-3-2 북
            for k, v in [(0, 104), (1.5, 80), (3, 90)]:
                s.note('perc', b + k, .5, 36, v - 10 + lv, hum=False)
            s.note('timp', b, 1, n('D2') if c != 'A' else n('A1'), 90 + lv, hum=False)
            s.note('timp', b + 3, .5, n('D2'), 70 + lv, hum=False)
            s.note('pizz', b + 0.5, .5, n('D3'), 70, hum=False)
            s.note('pizz', b + 2.5, .5, n('Eb3') if c == 'Eb' else n('F3'), 64, hum=False)
        # 낮은 금관 동기: D–Eb–D ... A (반음으로 조여 옴)
        mot = [(0, 1.5, 'D3'), (1.5, .5, 'Eb3'), (2, 2, 'D3'), (4, 1.5, 'D3'), (5.5, .5, 'Eb3'), (6, 1, 'F3'), (7, 1, 'Eb3'),
               (8, 3, 'D3'), (11, 1, 'C#3'), (12, 4, 'D3')]
        if rep >= 1:
            for b, d, p in mot:
                s.note('tbn', b0 + 16 + b, d, n(p), 92 + lv)
                s.note('tba', b0 + 16 + b, d, n(p) - 12, 84 + lv)
        if rep == 2:
            for b, d, p in mot:
                s.note('hn', b0 + b, d, n(p) + 12, 88)
        s.swell('trem', b0, 32, 60, 100)
    s.roll(92, 3.9, n('A1'), 60, 118)
    total = 96
    return s, total


# ───────── 4) 승리 — D장조 팡파르 (100bpm)
def victory():
    s = Song(100)
    s.note('perc', 0, 6, 49, 110, hum=False)
    for b, d, p in [(0, .333, 'A4'), (.333, .333, 'A4'), (.667, .333, 'A4'), (1, 1, 'D5'), (2, .5, 'A4'), (2.5, .5, 'D5'), (3, 3, 'F#5')]:
        s.note('tpt', b, d, p, 108)
        s.note('hn', b, d, n(p) - 12, 98)
    for b, c in [(0, 'D'), (2, 'G'), (3, 'D')]:
        s.chord('tbn', b, 2 if b < 3 else 3, voice(c, n('D3'), 3), 96)
    s.roll(3, 2.9, n('D2'), 70, 120)
    for b, d, p in [(6, 1, 'G5'), (7, 1, 'F#5'), (8, 1, 'E5'), (9, 1, 'A5'), (10, 6, 'D5')]:
        s.note('tpt', b, d, p, 104)
        s.note('vln', b, d, n(p), 92)
    for b, c, d in [(6, 'G', 2), (8, 'A', 2), (10, 'D', 6)]:
        s.chord('brass', b, d, voice(c, n('D3'), 4), 92)
        s.chord('choir', b, d, voice(c, n('A3'), 3), 80)
        s.note('cb', b, d, root(c, 1), 94); s.note('tba', b, d, root(c, 1), 90)
    s.note('perc', 10, 6, 49, 116, hum=False)
    s.roll(10, 3.5, n('D2'), 80, 124)
    s.note('timp', 13.5, 1, n('D2'), 124, hum=False)
    return s, 17


# ───────── 5) 패배 — 느린 애가 (60bpm)
def defeat():
    s = Song(60)
    H = ['Dm', 'Bb', 'Gm', 'A', 'Dm']
    for i, c in enumerate(H):
        d = 3 if i < 4 else 5
        s.chord('vla', i * 3, d, voice(c, n('D3'), 4), 66)
        s.note('cb', i * 3, d, root(c, 1), 70)
    s.swell('vla', 0, 17, 90, 40)
    for b, d, p in [(0, 1, 'A4'), (1, 1, 'G4'), (2, 1, 'F4'), (3, 2, 'D4'), (5, 1, 'F4'), (6, 1.5, 'G4'), (7.5, .5, 'F4'),
                    (8, 1, 'D4'), (9, 1.5, 'E4'), (10.5, .5, 'C#4'), (11, 1, 'E4'), (12, 5, 'D4')]:
        s.note('hn', b, d, p, 84)
    s.note('timp', 0, 1, n('D2'), 70, hum=False)
    s.roll(12, 2, n('D2'), 30, 60)
    return s, 18


SONGS = {'title': (title, True), 'battle': (battle, True), 'enemy': (enemy, True), 'victory': (victory, False), 'defeat': (defeat, False)}

if __name__ == '__main__':
    out = sys.argv[1]
    import json
    meta = {}
    for name, (fn, loop) in SONGS.items():
        s, beats = fn()
        if loop:
            # 이음매 없는 반복: 두 번 이어 렌더링한 뒤 두 번째 바퀴를 잘라 씀 (잔향 꼬리가 앞에 겹침)
            s2 = Song(s.bpm)
            s2.ev = list(s.ev) + [(e[0] + s.t(beats), e[1], e[2], e[3]) for e in s.ev]
            s2.save(f'{out}/{name}.mid', beats * 2 + 8)
        else:
            s.save(f'{out}/{name}.mid', beats + 4)
        meta[name] = {'bpm': s.bpm, 'beats': beats, 'loop': loop, 'sec': beats * 60 / s.bpm}
    json.dump(meta, open(f'{out}/meta.json', 'w'), indent=1)
    print(json.dumps(meta, indent=1))
