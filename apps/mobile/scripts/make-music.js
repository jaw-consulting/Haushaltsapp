// Musik und Klänge für Belohnungen im Kindermodus, selbst komponiert und erzeugt (keine fremden Rechte).
// node scripts/make-music.js  -> assets/sounds/*.mp3 (stereo, 44,1 kHz; braucht ffmpeg)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SR = 44100;
const OUT = path.join(__dirname, '..', 'assets', 'sounds');
const TAU = Math.PI * 2;
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const buf = (sec) => new Float64Array(Math.ceil(sec * SR));
/** Tonhöhe: 60 = mittleres C */
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

// Instrumente
/** Marimba: warmer Holzton */
function marimba(n, sec = 0.9) {
  const b = buf(sec);
  const f = hz(n);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    b[i] = Math.min(1, t / 0.003) * (Math.sin(TAU * f * t) * Math.exp(-5.5 * t) + 0.28 * Math.sin(TAU * f * 3.95 * t) * Math.exp(-22 * t) + 0.08 * Math.sin(TAU * f * 9.2 * t) * Math.exp(-60 * t));
  }
  return b;
}
/** Glockenspiel: heller Glanz obendrauf */
function glock(n, sec = 1.4) {
  const b = buf(sec);
  const f = hz(n);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    b[i] = Math.min(1, t / 0.002) * (Math.sin(TAU * f * t) * Math.exp(-3.6 * t) + 0.22 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-11 * t));
  }
  return b;
}
/** Gezupfte Saite (Ukulele), Karplus-Strong mit weichem Anschlag */
function pluck(n, sec = 1.1) {
  const len = Math.floor(SR / hz(n));
  // Die Saite klingt nur auf ganze Schritte genau, darum danach auf die richtige Tonhöhe ziehen
  const ratio = (hz(n) * (len + 0.5)) / SR;
  const raw = buf(sec * ratio + 0.01);
  const b = buf(sec);
  let lp = 0;
  const ring = Float64Array.from({ length: len }, () => (lp += 0.35 * (rnd() - lp)));
  for (let i = 0; i < raw.length; i++) {
    const j = i % len;
    raw[i] = ring[j] * 2.2;
    ring[j] = 0.4975 * (ring[j] + ring[(j + 1) % len]);
  }
  for (let i = 0; i < b.length; i++) {
    const at = i * ratio;
    const k = Math.floor(at);
    b[i] = (raw[k] + ((raw[k + 1] ?? 0) - raw[k]) * (at - k)) * Math.min(1, (b.length - i) / 400);
  }
  return b;
}
function bass(n, sec = 0.5) {
  const b = buf(sec);
  const f = hz(n);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    b[i] = Math.min(1, t / 0.008) * Math.min(1, (sec - t) / 0.05) * Math.exp(-3 * t) * (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t));
  }
  return b;
}
/** Weicher Klangteppich */
function pad(n, sec) {
  const b = buf(sec);
  const f = hz(n);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.25) * Math.min(1, (sec - t) / 0.5);
    b[i] = env * (Math.sin(TAU * f * t + 0.6 * Math.sin(TAU * 4.5 * t)) + 0.5 * Math.sin(TAU * f * 1.004 * t) + 0.2 * Math.sin(TAU * f * 2 * t));
  }
  return b;
}
function noise(sec, decay, bright) {
  const b = buf(sec);
  let lp = 0;
  for (let i = 0; i < b.length; i++) {
    const x = rnd();
    lp += bright * (x - lp);
    b[i] = (x - lp) * Math.min(1, i / SR / 0.004) * Math.exp((-decay * i) / SR);
  }
  return b;
}
const shaker = () => noise(0.09, 45, 0.6);
function clap() {
  const b = buf(0.25);
  [0, 0.011, 0.023].forEach((at, k) => mix(b, noise(0.2, k === 2 ? 24 : 120, 0.25), at, 1));
  return b;
}

function mix(out, src, at, gain) {
  const o = Math.floor(at * SR);
  for (let i = 0; i < src.length && i + o < out.length; i++) out[i + o] += src[i] * gain;
}

/** Bühne mit Links/Rechts und kleinem Raumhall */
class Stage {
  constructor(sec) {
    this.l = buf(sec);
    this.r = buf(sec);
  }
  add(src, at, gain = 1, pan = 0) {
    mix(this.l, src, at, gain * Math.cos(((pan + 1) * Math.PI) / 4));
    mix(this.r, src, at, gain * Math.sin(((pan + 1) * Math.PI) / 4));
  }
  done(wet = 0.16) {
    for (const [ch, shift] of [[this.l, 0], [this.r, 23]]) {
      const dry = Float64Array.from(ch);
      const sum = new Float64Array(ch.length);
      for (const d of [1557, 1617, 1491, 1422, 1277]) {
        const n = 2 * (d + shift);
        const line = new Float64Array(n);
        let lp = 0;
        for (let i = 0; i < ch.length; i++) {
          const y = line[i % n];
          lp += 0.45 * (y - lp);
          line[i % n] = dry[i] + lp * 0.72;
          sum[i] += y;
        }
      }
      for (let i = 0; i < ch.length; i++) ch[i] = dry[i] + sum[i] * wet * 0.4;
    }
    return this;
  }
}

/** Fröhliches Stück: Ukulele, Bass, Marimba-Melodie, Rassel und Klatschen. */
function tune({ bpm, chords, melody, tail, lead = true }) {
  const beat = 60 / bpm;
  const s = new Stage(chords.length * 2 * beat + tail);
  chords.forEach(([root, ...notes], c) => {
    const at = c * 2 * beat;
    const last = c === chords.length - 1;
    s.add(bass(root), at, 0.5);
    if (!last) s.add(bass(root + 7), at + beat, 0.36);
    // Schlagmuster: runter, runter, rauf
    (last ? [0] : [0, 1, 1.5]).forEach((b, k) => notes.forEach((n, i) => s.add(pluck(n, last ? 2 : 0.7), at + b * beat + (k === 2 ? notes.length - 1 - i : i) * 0.012, k ? 0.24 : 0.32, -0.35)));
    if (last) return;
    for (let k = 0; k < 4; k++) s.add(shaker(), at + (k * beat) / 2, k % 2 ? 0.1 : 0.05, 0.5);
    s.add(clap(), at + beat, 0.16, 0.15);
  });
  melody.forEach(([b, n]) => {
    s.add(marimba(n), b * beat, 0.5, 0.2);
    if (lead) s.add(glock(n + 12), b * beat, 0.13, 0.45);
  });
  return s;
}
const C = [36, 60, 64, 67, 72];
const F = [41, 60, 65, 69, 72];
const G = [43, 59, 62, 67, 71];
const Am = [45, 60, 64, 69, 72];
const sparkle = (s, at, notes, step = 0.055) => notes.forEach((n, i) => s.add(glock(n, 0.9), at + i * step, 0.16, i % 2 ? 0.7 : -0.7));

const SOUNDS = {
  // Ämtli geschafft: kurzes Stück, rund 4,5 Sekunden
  jingle() {
    const s = tune({
      bpm: 144,
      chords: [C, F, G, C],
      melody: [[0, 76], [0.5, 79], [1, 84], [1.5, 79], [2, 81], [2.5, 84], [3, 81], [4, 79], [4.5, 83], [5, 86], [5.5, 83], [6, 84], [6.01, 76]],
      tail: 1.2,
    });
    sparkle(s, 2.55, [84, 88, 91, 96, 100, 103]);
    return s.done();
  },
  // Belohnung geschafft, neues Kleidungsstück, viele Sterne: kleines Fest, rund 8 Sekunden
  fanfare() {
    const beat = 60 / 138;
    const s = tune({
      bpm: 138,
      chords: [C, Am, F, G, C, F, G, C],
      melody: [[0, 72], [0.5, 76], [1, 79], [1.5, 84], [2, 81], [2.5, 79], [3, 76], [4, 77], [4.5, 81], [5, 84], [5.5, 81], [6, 83], [6.5, 81], [7, 79], [8, 84], [8.5, 84], [9, 79], [9.5, 84], [10, 86], [10.5, 84], [11, 81], [12, 83], [12.5, 86], [13, 91], [13.5, 86], [14, 88], [14.01, 84], [14.02, 79]],
      tail: 1.8,
    });
    [67, 72, 76].forEach((n) => s.add(pad(n, 4 * beat), 8 * beat, 0.05));
    sparkle(s, 14 * beat + 0.05, [84, 88, 91, 96, 100, 103, 108]);
    return s.done(0.2);
  },
  // Herz verschickt: zarte Spieluhr
  heart() {
    const s = new Stage(3.2);
    [60, 64, 67].forEach((n) => s.add(pad(n, 2.6), 0, 0.09));
    [[0, 76], [0.24, 79], [0.48, 84], [0.84, 83], [1.08, 79], [1.44, 84]].forEach(([t, n], i) => s.add(glock(n), t, 0.4, i % 2 ? 0.3 : -0.3));
    return s.done(0.25);
  },
  // Szene fertig oder Rätsel richtig
  star() {
    const s = new Stage(1.7);
    [72, 76, 79, 84].forEach((n, i) => s.add(marimba(n), i * 0.085, 0.5, -0.2));
    [84, 88, 91, 96].forEach((n, i) => s.add(glock(n), 0.09 + i * 0.085, 0.24, 0.35));
    return s.done();
  },
  // Der Stern fliegt herbei: Glitzerspur nach oben
  fly() {
    const s = new Stage(1.5);
    [79, 81, 84, 86, 88, 91, 93, 96, 98, 100].forEach((n, i) => s.add(glock(n, 0.6), i * 0.085, 0.1 + i * 0.016, 0.9 - i * 0.18));
    return s.done(0.25);
  },
  // Gefangen!
  catch() {
    const s = new Stage(1.4);
    s.add(marimba(72, 0.4), 0, 0.5);
    [84, 88, 91].forEach((n) => s.add(glock(n), 0.02, 0.32));
    s.add(glock(96), 0.12, 0.3, 0.3);
    return s.done(0.2);
  },
};
// Mitmach-Szene: Jeder Tipp klingt einen Ton höher, zusammen ergibt es eine kleine Melodie
[72, 74, 76, 79, 81, 84].forEach((n, i) => {
  SOUNDS[`note${i + 1}`] = () => {
    const s = new Stage(0.9);
    s.add(marimba(n, 0.8), 0, 0.6, -0.1);
    s.add(glock(n + 12, 0.7), 0, 0.1, 0.3);
    return s.done(0.1);
  };
});

function save(name, { l, r }, peak) {
  const max = Math.max(l.reduce((m, v) => Math.max(m, Math.abs(v)), 0), r.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  const pcm = Buffer.alloc(l.length * 4);
  const fade = SR * 0.15;
  for (let i = 0; i < l.length; i++) {
    const g = (peak / max) * 32767 * Math.min(1, (l.length - 1 - i) / fade);
    pcm.writeInt16LE(Math.round(l[i] * g), i * 4);
    pcm.writeInt16LE(Math.round(r[i] * g), i * 4 + 2);
  }
  const tmp = path.join(os.tmpdir(), `${name}-${process.pid}.pcm`);
  fs.writeFileSync(tmp, pcm);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 's16le', '-ar', String(SR), '-ac', '2', '-i', tmp, '-b:a', '112k', path.join(OUT, `${name}.mp3`)]);
  fs.unlinkSync(tmp);
}
// Kinderohren: höchstens 60 % der vollen Lautstärke, Töne beim Tippen leiser
for (const [name, make] of Object.entries(SOUNDS)) save(name, make(), name.startsWith('note') ? 0.4 : 0.6);
console.log(`${Object.keys(SOUNDS).length} Klänge in ${path.relative(process.cwd(), OUT)}`);
