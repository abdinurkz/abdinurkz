"""
Writes the score and renders it to public/music.

The theme starts on A, B flat and D: the first letters of Abdinur, with B as the Germans spell it.
Five parts share one loop of sixteen bars, so the site can fade between them as the story moves on.

Needs Python with numpy, scipy, mido and soundfile, the `fluidsynth` and `ffmpeg` programs, and a General MIDI
soundfont. The published files use MuseScore General (MIT licence):

    python scripts/music/score.py /usr/share/sounds/sf2/MuseScore_General_Full.sf2
"""
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import mido
import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

RATE = 44100
BEAT = 30870  # samples: 0.7 seconds exactly, so that every pass is the same to the sample
BARS = 16
LOOP = BARS * 4 * BEAT
PASSES = 3  # the middle one is kept, so that every echo wraps around the loop
LEAD = 0.25  # seconds of the loop before its start, and after its end
OUT = Path(__file__).parents[2] / "public" / "music"

NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def key(name):
    """The number of a key, from a name such as Bb4 or C#3."""
    shift = {"b": -1, "#": 1}.get(name[1], 0)
    return NAMES[name[0]] + shift + 12 * (int(name[-1]) + 1)


THEME = """
A4 1.5 Bb4 .5 D5 2 | C5 1.5 Bb4 .5 A4 1 F4 1 | G4 1.5 A4 .5 Bb4 1 G4 1 | A4 4
A4 1.5 Bb4 .5 D5 2 | F5 1.5 E5 .5 D5 1 C5 1 | D5 1.5 C5 .5 Bb4 1 C5 1 | D5 4
F5 2 E5 1 D5 1 | E5 1.5 D5 .5 C5 2 | D5 2 C5 1 Bb4 1 | C5 1.5 Bb4 .5 A4 2
Bb4 1.5 C5 .5 D5 1 Bb4 1 | A4 1.5 G4 .5 F4 1 G4 1 | A4 1 G4 1 E4 2 | D4 4
"""
# One chord for each bar: its bass, and its notes around middle C.
CHORDS = [
    ("D2", "D4 F4 A4"), ("F2", "C4 F4 A4"), ("G2", "D4 G4 Bb4"), ("D2", "D4 F4 A4"),
    ("D2", "D4 F4 A4"), ("Bb1", "D4 F4 Bb4"), ("G2", "D4 G4 Bb4"), ("D2", "D4 F4 A4"),
    ("Bb1", "D4 F4 Bb4"), ("C2", "C4 E4 G4"), ("G2", "D4 G4 Bb4"), ("A1", "C4 F4 A4"),
    ("Bb1", "D4 F4 Bb4"), ("D2", "D4 F4 A4"), ("A1", "C#4 E4 A4"), ("D2", "D4 F4 A4"),
]
CHORDS = [(key(bass), [key(n) for n in notes.split()]) for bass, notes in CHORDS]


def theme():
    """The melody as a list of (beat, key, length)."""
    at, notes = 0.0, []
    words = THEME.replace("|", " ").split()
    for name, length in zip(words[::2], words[1::2]):
        notes.append((at, key(name), float(length)))
        at += float(length)
    assert at == BARS * 4
    return notes


class Track:
    """One player: a list of notes, and swells."""

    def __init__(self, program, gain=1.0, pan=0.0, room=0.3, low=None, high=None, drums=False):
        self.program, self.gain, self.pan, self.room, self.low, self.high, self.drums = program, gain, pan, room, low, high, drums
        self.notes, self.swells = [], []
        self.rnd = np.random.default_rng(int(program * 31 + pan * 100) & 0xFFFF)

    def play(self, at, pitch, length, force, loose=0.012):
        self.notes.append((at + self.rnd.normal(0, loose), int(pitch), length, int(np.clip(force + self.rnd.normal(0, 3), 1, 127))))
        return self

    def swell(self, at, length, start, top, end):
        """Louder and then softer, like a bow or a breath."""
        steps = max(4, int(length * 8))
        for i in range(steps + 1):
            t = i / steps
            level = start + (top - start) * np.sin(min(t / 0.55, 1) * np.pi / 2) if t < 0.55 else end + (top - end) * np.cos((t - 0.55) / 0.45 * np.pi / 2)
            self.swells.append((at + t * length, int(np.clip(level, 1, 127))))
        return self

    def midi(self):
        """The track, played as many times as there are passes."""
        file = mido.MidiFile(ticks_per_beat=480)
        line = mido.MidiTrack()
        file.tracks.append(line)
        channel = 9 if self.drums else 0
        events = [(0, 0, mido.MetaMessage("set_tempo", tempo=round(BEAT / RATE * 1e6))), (0, 1, mido.Message("program_change", channel=channel, program=self.program))]
        for n in range(PASSES):
            base = n * BARS * 4
            for at, pitch, length, force in self.notes:
                start = max(0, base + at)
                events.append((start, 3, mido.Message("note_on", channel=channel, note=pitch, velocity=force)))
                events.append((base + at + length, 2, mido.Message("note_off", channel=channel, note=pitch)))
            for at, level in self.swells:
                events.append((base + at, 1, mido.Message("control_change", channel=channel, control=11, value=level)))
        events.append(((PASSES * BARS + 1) * 4, 4, mido.Message("note_off", channel=channel, note=0)))
        now = 0
        for at, _, message in sorted(events, key=lambda e: (e[0], e[1])):
            tick = round(at * 480)
            line.append(message.copy(time=max(0, tick - now)))
            now = max(now, tick)
        return file


def render(track, font, folder):
    """Plays a track with the soundfont, without any effects."""
    name = Path(folder) / f"{id(track)}"
    track.midi().save(f"{name}.mid")
    subprocess.run(["fluidsynth", "-ni", "-q", "-F", f"{name}.wav", "-r", str(RATE), "-R", "0", "-C", "0", "-g", "0.7", font, f"{name}.mid"], check=True, capture_output=True)
    sound, _ = sf.read(f"{name}.wav", dtype="float32", always_2d=True)
    whole = np.zeros((PASSES * LOOP, 2), np.float32)
    size = min(len(whole), len(sound))
    whole[:size] = sound[:size]
    return whole


# The dombra ------------------------------------------------------------------


def pluck(pitch, seconds, force, rnd):
    """A gut string, plucked near the bridge: a burst of noise that goes round a loop and loses its edge."""
    freq = 440 * 2 ** ((pitch - 69) / 12)
    size = int(seconds * RATE)
    period = RATE / freq
    whole, part = int(period), period % 1
    burst = rnd.uniform(-1, 1, whole + 2)
    burst = lfilter([0.24 + 0.4 * force], [1, -(0.76 - 0.4 * force)], burst)
    burst -= np.roll(burst, int(whole * 0.17)) * 0.8
    source = np.zeros(size)
    source[: len(burst)] = burst - burst.mean()
    ring = 10 ** (-3 / (freq * (0.75 + 0.5 * (57 / pitch)) * 1.25))
    soft = 0.3
    taps = np.convolve([soft / 2, 1 - soft, soft / 2], [1 - part, part]) * ring
    loop = np.zeros(whole + 3)
    loop[0] = 1
    loop[whole - 1 : whole + 3] -= taps
    sound = lfilter([1], loop, source)
    return sound * np.minimum(1, np.arange(size)[::-1] / 900) * force


def body(sound):
    """The hollow wooden body."""
    out = sound * 0.5
    for freq, width, level in [(185, 40, 0.9), (330, 60, 0.7), (560, 90, 0.5), (980, 170, 0.42), (2100, 700, 0.3)]:
        sos = butter(2, [freq - width, freq + width], "band", fs=RATE, output="sos")
        out = out + sosfilt(sos, sound) * level
    return out


def dombra(strums, gain, pan=0.0):
    """Two strings under one hand. Each strum is (beat, low key, high key, force)."""
    rnd = np.random.default_rng(5)
    whole = np.zeros(LOOP * PASSES)
    single = np.zeros(LOOP + 4 * RATE)
    for at, low, high, force in strums:
        start = int((at + rnd.normal(0, 0.006)) * BEAT) if at else 0
        down = rnd.uniform(0.004, 0.011)
        for i, pitch in enumerate((low, high)):
            if pitch is None:
                continue
            sound = pluck(pitch, 1.9, np.clip(force * (0.82 if i == 0 else 1) + rnd.normal(0, 0.03), 0.08, 1), rnd)
            s = max(0, start + int(i * down * RATE))
            single[s : s + len(sound)] += sound
    single = body(single)
    for n in range(PASSES):
        part = single[: min(len(single), len(whole) - n * LOOP)]
        whole[n * LOOP : n * LOOP + len(part)] += part
    whole /= np.abs(whole).max()
    left, right = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    return np.stack([whole * left, whole * right], 1).astype(np.float32) * gain


# The room --------------------------------------------------------------------


def hall(seconds=2.7):
    rnd = np.random.default_rng(11)
    size = int(seconds * RATE)
    t = np.arange(size) / RATE
    out = np.zeros((size, 2))
    for lo, hi, decay in [(90, 500, 2.5), (500, 2000, 2.1), (2000, 5500, 1.35), (5500, 11000, 0.75)]:
        sos = butter(2, [lo, hi], "band", fs=RATE, output="sos")
        for side in range(2):
            out[:, side] += sosfilt(sos, rnd.normal(0, 1, size)) * 10 ** (-3 * t / decay)
    out *= np.minimum(1, t / 0.018)[:, None]
    out = np.concatenate([np.zeros((int(0.022 * RATE), 2)), out])
    return out / np.sqrt((out**2).sum(0).mean())


HALL = hall()


def mix(tracks, extras, font, folder, loud):
    """Renders a part, puts it in the hall, and keeps the middle pass."""
    dry = np.zeros((PASSES * LOOP, 2))
    wet = np.zeros_like(dry)
    with ThreadPoolExecutor(4) as pool:
        sounds = list(pool.map(lambda t: render(t, font, folder), tracks))
    for track, sound in zip(tracks, sounds):
        if track.low:
            sound = sosfilt(butter(2, track.low, "high", fs=RATE, output="sos"), sound, axis=0)
        if track.high:
            sound = sosfilt(butter(1, track.high, "low", fs=RATE, output="sos"), sound, axis=0)
        level = np.sqrt((sound**2).mean()) or 1
        sound = sound / level * 0.05 * track.gain
        sound = sound * [min(1, 1 - track.pan), min(1, 1 + track.pan)]
        dry += sound * (1 - track.room * 0.45)
        wet += sound * track.room
    for sound, room in extras:
        dry += sound * (1 - room * 0.45)
        wet += sound * room
    echo = np.stack([fftconvolve(wet[:, side], HALL[:, side])[: len(dry)] for side in range(2)], 1)
    whole = dry + echo
    whole = sosfilt(butter(2, 32, "high", fs=RATE, output="sos"), whole, axis=0)
    lead = int(LEAD * RATE)
    kept = whole[LOOP - lead : 2 * LOOP + lead]
    kept = kept * 10 ** (loud / 20) / np.sqrt((kept**2).mean())
    return np.tanh(kept * 1.05) / 1.05


# The parts -------------------------------------------------------------------

GALLOP = [0, 0.75, 1.5, 2, 2.75, 3.5]
MELODY = theme()


def sung(track, octave, force, swell=(50, 104, 60), overlap=0.06, bars=None):
    """Gives the melody to a player, phrase by phrase."""
    for at, pitch, length in MELODY:
        if bars and int(at // 4) not in bars:
            continue
        track.play(at, pitch + 12 * octave, length + overlap, force + (6 if at % 4 == 0 else 0))
    for bar in range(0, BARS, 2):
        if bars and bar not in bars:
            continue
        track.swell(bar * 4, 7.8, *swell)
    return track


def held(track, voices, force, swell, step=1):
    """Long chords. `voices` picks notes from (bass, chord) for each bar."""
    for bar in range(0, BARS, step):
        for pitch in voices(bar, *CHORDS[bar]):
            track.play(bar * 4, pitch, 4 * step + 0.12, force)
        track.swell(bar * 4, 4 * step - 0.1, *swell(bar) if callable(swell) else swell)
    return track


def steppe():
    """Dusk: a drone, a bowed voice that sings the theme, and a quiet dombra."""
    bass = held(Track(43, 0.9, -0.1, 0.35), lambda b, low, _: [low if low > 32 else low + 12], 58, (56, 88, 58))
    fifth = held(Track(42, 0.62, 0.15, 0.4), lambda b, low, _: [low + 12, low + 19], 46, (40, 78, 44))
    pad = held(Track(49, 0.5, 0, 0.6, low=180), lambda b, low, chord: chord, 38, (34, 72, 38))
    voice = sung(Track(42, 1.05, -0.12, 0.5), -1, 74)
    pipe = Track(73, 0.42, 0.3, 0.75)
    for bar, run in [(3, "E5 F5 G5 A5"), (7, "A5 G5 F5 A5"), (11, "C6 Bb5 A5 F5"), (15, "A5 F5 E5 D5")]:
        for i, name in enumerate(run.split()):
            pipe.play(bar * 4 + [1, 1.5, 2, 2.5][i], key(name), [0.5, 0.5, 0.5, 1.6][i], 62)
        pipe.swell(bar * 4 + 0.9, 3.3, 40, 96, 30)
    strums = []
    for at, pitch, length in MELODY:
        bar = int(at // 4)
        low = CHORDS[bar][0] + 12
        low = low if low >= 48 else low + 12
        strums.append((at, low, pitch - 12, 0.62 if at % 4 == 0 else 0.5))
        for extra in np.arange(1, length, 1):
            strums.append((at + extra, None, low + 12 if extra % 2 else low + 7, 0.26))
        if length >= 2:
            strums.append((at + length - 0.5, None, pitch - 12, 0.3))
    return [bass, fifth, pad, voice, pipe], [(dombra(strums, 0.2, 0.25), 0.3)]


def road():
    """The walk: running cellos, low drums and a galloping dombra."""
    cello = Track(48, 1, -0.25, 0.25, low=90)
    solo = Track(42, 0.6, -0.1, 0.25)
    bass = Track(43, 0.8, 0.1, 0.2)
    for bar in range(BARS):
        low, chord = CHORDS[bar]
        root = low + 12 if low < 45 else low
        third = min((n for n in chord if (n - low) % 12 in (3, 4)), default=root + 3)
        while third - root > 12:
            third -= 12
        shape = [root, root, root + 7, root, third, root, root + 7, root + 12]
        for i in range(8):
            accent = i in (0, 3, 6)
            cello.play(bar * 4 + i / 2, shape[i], 0.24, 92 if accent else 66, 0.006)
            solo.play(bar * 4 + i / 2, shape[i], 0.2, 84 if accent else 58, 0.006)
        for beat in (0, 1.5, 3):
            bass.play(bar * 4 + beat, low if low > 28 else low + 12, 0.55, 88 if beat == 0 else 70)
    deep = Track(116, 1.15, 0, 0.4)
    skin = Track(117, 0.45, 0.35, 0.35)
    for bar in range(BARS):
        for beat, force in [(0, 104), (1.5, 74), (2, 86), (3.5, 66)]:
            deep.play(bar * 4 + beat, 38 if beat in (0, 2) else 41, 0.8, force)
        for i in range(16):
            if i % 4 == 0:
                continue
            skin.play(bar * 4 + i / 4, 55 if i % 2 else 52, 0.2, 58 if i in (3, 6, 11, 14) else 34, 0.008)
        if bar % 4 == 3:
            for i, force in enumerate((70, 80, 92, 104)):
                deep.play(bar * 4 + 3 + i / 4, 45 - i, 0.4, force)
    strums = []
    for bar in range(BARS):
        low, chord = CHORDS[bar]
        root = low + 12 if low + 12 >= 48 else low + 24
        for beat in range(4):
            high = [chord[1], chord[2], chord[1], chord[2]][beat]
            strums += [(bar * 4 + beat, root, high, 0.72 if beat in (0, 2) else 0.55), (bar * 4 + beat + 0.5, root, high, 0.38), (bar * 4 + beat + 0.75, None, high, 0.44)]
    return [cello, solo, bass, deep, skin], [(dombra(strums, 0.17, 0.3), 0.18)]


def fire():
    """Each lit beacon: the theme in high strings, horns beneath it, and great drums."""
    first = sung(Track(48, 1.05, -0.3, 0.45), 0, 96, (74, 118, 84))
    second = sung(Track(48, 0.62, -0.1, 0.5), 1, 74, (64, 108, 74))
    violas = held(Track(44, 0.42, 0.2, 0.45, low=160), lambda b, low, chord: chord, 62, (60, 98, 66))
    horns = Track(60, 0.95, 0.25, 0.55)
    for bar in range(BARS):
        low, chord = CHORDS[bar]
        horns.play(bar * 4, chord[0], 2.4, 88).play(bar * 4, chord[2] - 12, 2.4, 80)
        horns.play(bar * 4 + 2.5, chord[1], 1.5, 80).play(bar * 4 + 2.5, chord[2] - 12, 1.5, 74)
        horns.swell(bar * 4, 3.9, 66, 112, 70)
    basses = held(Track(43, 0.8, 0.1, 0.25), lambda b, low, _: [low if low > 28 else low + 12], 88, (80, 110, 86))
    great = Track(116, 1.2, -0.1, 0.55)
    for bar in range(BARS):
        for beat, force in [(0, 118), (0.75, 82), (1.5, 96), (2, 108), (2.75, 80), (3.5, 92)]:
            great.play(bar * 4 + beat, 36 if beat in (0, 2) else 40, 1, force)
        if bar % 8 == 7:
            for i in range(8):
                great.play(bar * 4 + 2 + i / 4, 36 + (7 - i) % 4 * 2, 0.4, 70 + i * 7)
    kettle = Track(47, 0.7, 0.15, 0.5)
    for bar in range(BARS):
        low = CHORDS[bar][0]
        kettle.play(bar * 4, low + 12 if low < 38 else low, 1.4, 96)
        if bar % 4 == 3:
            for i in range(12):
                kettle.play(bar * 4 + 2.5 + i / 8, 45 if bar != 15 else 38, 0.2, 48 + i * 5, 0.004)
    crash = Track(48, 0.35, 0.2, 0.6, low=300, drums=True)
    for bar, force in [(0, 96), (8, 104)]:
        crash.play(bar * 4, 49, 4, force)
    return [first, second, violas, horns, basses, great, kettle, crash], []


def dawn():
    """Sunrise: a choir and brass take the theme."""
    high = sung(Track(52, 1.05, -0.12, 0.6), 0, 96, (78, 122, 88))
    choir = held(Track(52, 0.8, 0.12, 0.6), lambda b, low, chord: [chord[0] - 12, chord[1], chord[2] - 12, low + 12], 84, (70, 112, 76))
    trumpets = sung(Track(56, 0.5, 0.2, 0.55, high=6500), 0, 84, (60, 112, 70), bars=range(8, 16))
    bones = held(Track(57, 0.7, 0.28, 0.45), lambda b, low, chord: [low + 12, low + 19, chord[1] - 12 if chord[1] - 12 > low + 12 else chord[1]], 86, (66, 108, 70))
    tuba = held(Track(58, 0.5, 0, 0.35), lambda b, low, _: [low if low > 32 else low + 12], 82, (70, 100, 74))
    shine = Track(48, 0.55, -0.35, 0.6, low=400)
    for bar in range(BARS):
        _, chord = CHORDS[bar]
        for i, n in enumerate([0, 1, 2, 1, 2, 1, 0, 1]):
            shine.play(bar * 4 + i / 2, chord[n] + 24, 0.52, 64 if i % 2 else 76)
    bells = Track(14, 0.34, 0.35, 0.7)
    for bar in range(0, BARS, 2):
        bells.play(bar * 4, CHORDS[bar][1][0] + 12, 6, 84)
    crash = Track(48, 0.4, -0.2, 0.6, low=300, drums=True)
    for bar, force in [(0, 104), (4, 76), (8, 112), (12, 80)]:
        crash.play(bar * 4, 57, 5, force)
    return [high, choir, trumpets, bones, tuba, shine, bells, crash], []


def hearth():
    """The yurt and the stars over it: harp, soft voices and the dombra alone."""
    harp = Track(46, 0.95, 0.2, 0.55)
    for bar in range(BARS):
        low, chord = CHORDS[bar]
        root = low + 12
        line = [root, root + 7, chord[0], chord[1], chord[2], chord[1] + 12, chord[2], chord[1]]
        for i, n in enumerate(line):
            harp.play(bar * 4 + i / 2, n, 1.6, 66 if i == 0 else 50, 0.01)
    voices = held(Track(53, 0.62, -0.1, 0.7), lambda b, low, chord: chord, 56, (40, 86, 46))
    strings = held(Track(49, 0.55, 0.1, 0.6, high=5000), lambda b, low, chord: [low + 12, chord[1], chord[2] - 12], 48, (40, 80, 46))
    stars = Track(8, 0.24, 0.4, 0.8)
    for bar in range(BARS):
        _, chord = CHORDS[bar]
        for beat, n in [(1.5, 2), (2.5, 1), (3.5, 0)] if bar % 2 else [(0.5, 0), (2, 2)]:
            stars.play(bar * 4 + beat, chord[n] + 24, 1, 56, 0.02)
    strums = []
    for at, pitch, length in MELODY:
        strums.append((at, CHORDS[int(at // 4)][0] + 24 if at % 4 == 0 else None, pitch - 12, 0.5 if at % 4 == 0 else 0.42))
        if length >= 2:
            for extra in (0.75, 1, 1.5):
                strums.append((at + extra, None, pitch - 12, 0.22))
    return [harp, voices, strings, stars], [(dombra(strums, 0.17, -0.2), 0.4)]


PARTS = {"steppe": (steppe, -21), "road": (road, -21), "fire": (fire, -19), "dawn": (dawn, -19), "hearth": (hearth, -21.5)}

if __name__ == "__main__":
    font = sys.argv[1]
    wanted = sys.argv[2:] or list(PARTS)
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        for name in wanted:
            write, loud = PARTS[name]
            tracks, extras = write()
            sound = mix(tracks, extras, font, folder, loud)
            wav = f"{folder}/{name}.wav"
            sf.write(wav, sound, RATE, subtype="PCM_16")
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "96k", "-joint_stereo", "1", OUT / f"{name}.mp3"], check=True)
            print(f"{name}.mp3: {len(sound) / RATE:.2f} s, peak {np.abs(sound).max():.2f}, {(OUT / f'{name}.mp3').stat().st_size / 1024:.0f} KB")
