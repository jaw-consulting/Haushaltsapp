// Auftrag 25 (spec 22, T8): alle Geräusche des Kindermodus selbst erzeugt, ohne fremde Aufnahmen oder Lizenzen.
// node scripts/make-sounds.js  -> assets/sounds/*.wav (mono, 16 Bit, 22,05 kHz)
const fs = require('fs');
const path = require('path');

const SR = 22050;
const OUT = path.join(__dirname, '..', 'assets', 'sounds');
const TAU = Math.PI * 2;

// Fester Zufall, damit die Dateien bei jedem Lauf gleich sind
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const buf = (sec) => new Float64Array(Math.ceil(sec * SR));

/** Kurve durch Stützpunkte [[t, wert], …], weich verbunden. */
const curve = (pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [t1, v1] = pts[i];
    const [t0, v0] = pts[i - 1];
    if (t <= t1) {
      const x = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * (x * x * (3 - 2 * x));
    }
  }
  return pts[pts.length - 1][1];
};

function mix(out, src, at = 0, gain = 1) {
  const o = Math.floor(at * SR);
  for (let i = 0; i < src.length && i + o < out.length; i++) out[i + o] += src[i] * gain;
  return out;
}

/** Glockenton (Glockenspiel): Grundton mit zwei schnell verklingenden Obertönen. */
function bell(f, sec = 0.9) {
  const b = buf(sec);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const on = Math.min(1, t / 0.004);
    b[i] = on * (Math.sin(TAU * f * t) * Math.exp(-5 * t) + 0.35 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-14 * t) + 0.2 * Math.sin(TAU * f * 2 * t) * Math.exp(-8 * t));
  }
  return b;
}

/** Tierstimme: obertonreicher Klang (Stimmbänder) durch zwei bewegliche Resonanzen (Maul). */
function voice({ sec, pitch, f1, f2, amp, noise = 0, wobble = 0, wobbleHz = 0, q = 7 }) {
  const b = buf(sec);
  let phase = 0;
  const st = [0, 0, 0, 0];
  const res = (x, f, k) => {
    // Zustandsfilter (Bandpass), zweifach abgetastet und dadurch stabil
    const g = 2 * Math.sin((Math.PI * Math.min(f, SR / 5)) / (SR * 2));
    for (let n = 0; n < 2; n++) {
      st[k] += g * st[k + 1];
      st[k + 1] += g * (x - st[k] - st[k + 1] / q);
    }
    return st[k + 1];
  };
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const p = pitch(t) * (1 + wobble * Math.sin(TAU * wobbleHz * t));
    phase += p / SR;
    let src = 0;
    for (let h = 1; h <= 14 && p * h < SR / 2.2; h++) src += Math.sin(TAU * phase * h) / h;
    src = src * (1 - noise) + rnd() * noise * 1.4;
    b[i] = (res(src, f1(t), 0) + 0.7 * res(src, f2(t), 2) + src * 0.12) * amp(t);
  }
  return b;
}
const k = (v) => () => v;

const SOUNDS = {
  // Belohnung: aufsteigender Dur-Dreiklang mit Glitzern
  star() {
    const o = buf(1.5);
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => mix(o, bell(f, 1), i * 0.09, 0.8));
    [2637, 3136, 2793, 3520].forEach((f, i) => mix(o, bell(f, 0.4), 0.42 + i * 0.07, 0.22));
    return o;
  },
  // Neues Kleidungsstück oder viele Sterne: kleine Fanfare
  fanfare() {
    const o = buf(2.3);
    [[784, 0], [784, 0.14], [784, 0.28], [1046.5, 0.42], [1318.5, 0.66], [1568, 0.9]].forEach(([f, t]) => {
      mix(o, bell(f, 1.2), t, 0.8);
      mix(o, bell(f / 2, 1), t, 0.4);
    });
    [1046.5, 1318.5, 1568, 2093].forEach((f) => mix(o, bell(f, 1.3), 1.0, 0.45));
    return o;
  },
  pop() {
    const o = buf(0.12);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / SR;
      ph += (420 + 2600 * t) / SR;
      o[i] = Math.sin(TAU * ph) * Math.min(1, t / 0.004) * Math.exp(-28 * t);
    }
    return o;
  },
  // Mampfen: drei knusprige Bisse
  munch() {
    const o = buf(0.95);
    [0, 0.27, 0.54].forEach((at, n) => {
      const b = buf(0.2);
      let lp = 0;
      for (let i = 0; i < b.length; i++) {
        const t = i / SR;
        lp += 0.32 * (rnd() * (rnd() > 0.2 ? 1 : 0.2) - lp);
        b[i] = lp * Math.min(1, t / 0.006) * Math.exp(-20 * t) + 0.3 * Math.sin(TAU * (190 - 260 * t) * t) * Math.exp(-24 * t);
      }
      mix(o, b, at, 1 - n * 0.12);
    });
    return o;
  },
  heart() {
    const o = buf(1.1);
    mix(o, bell(880, 0.8), 0, 0.7);
    mix(o, bell(1174.7, 0.95), 0.14, 0.8);
    return o;
  },
  // Fuchs: zwei helle, kurze Jauchzer
  fox() {
    const o = buf(0.62);
    const yip = () => voice({ sec: 0.2, pitch: curve([[0, 620], [0.06, 1050], [0.2, 560]]), f1: k(1000), f2: k(2300), amp: curve([[0, 0], [0.02, 1], [0.12, 0.8], [0.2, 0]]), noise: 0.08 });
    mix(o, yip(), 0);
    return mix(o, yip(), 0.27, 0.85);
  },
  // Katze: Miau (m-i-a-u)
  cat: () =>
    voice({ sec: 0.85, pitch: curve([[0, 480], [0.22, 760], [0.5, 690], [0.85, 420]]), f1: curve([[0, 350], [0.2, 600], [0.42, 1100], [0.85, 480]]), f2: curve([[0, 1300], [0.2, 2700], [0.45, 1900], [0.85, 950]]), amp: curve([[0, 0], [0.07, 0.5], [0.3, 1], [0.55, 0.8], [0.85, 0]]), wobble: 0.012, wobbleHz: 6 }),
  // Hund: Wuff-wuff
  dog() {
    const o = buf(0.68);
    const w = () => voice({ sec: 0.22, pitch: curve([[0, 210], [0.05, 330], [0.22, 150]]), f1: curve([[0, 400], [0.06, 850], [0.22, 420]]), f2: k(1500), amp: curve([[0, 0], [0.015, 1], [0.09, 0.8], [0.22, 0]]), noise: 0.22 });
    mix(o, w(), 0);
    return mix(o, w(), 0.32, 0.9);
  },
  // Bär: gemütliches Brummen
  bear: () =>
    voice({ sec: 1, pitch: curve([[0, 115], [0.3, 150], [1, 95]]), f1: curve([[0, 320], [0.35, 560], [1, 320]]), f2: k(980), amp: curve([[0, 0], [0.12, 1], [0.6, 0.8], [1, 0]]), noise: 0.12, wobble: 0.05, wobbleHz: 21 }),
  // Panda: weiches Meckern
  panda: () =>
    voice({ sec: 0.75, pitch: curve([[0, 380], [0.15, 460], [0.75, 340]]), f1: k(720), f2: k(1700), amp: (t) => curve([[0, 0], [0.06, 1], [0.5, 0.8], [0.75, 0]])(t) * (0.65 + 0.35 * Math.sin(TAU * 9 * t)), wobble: 0.04, wobbleHz: 9 }),
  // Hase: zwei leise Fieper
  rabbit() {
    const o = buf(0.5);
    const s = () => voice({ sec: 0.15, pitch: curve([[0, 1150], [0.07, 1500], [0.15, 1250]]), f1: k(1400), f2: k(2900), amp: curve([[0, 0], [0.02, 1], [0.15, 0]]) });
    mix(o, s(), 0);
    return mix(o, s(), 0.2, 0.9);
  },
  // Frosch: Quaak-quaak (schnelle Pulse)
  frog() {
    const o = buf(0.9);
    const q = () => voice({ sec: 0.34, pitch: curve([[0, 170], [0.34, 230]]), f1: curve([[0, 500], [0.34, 1150]]), f2: k(1900), amp: (t) => curve([[0, 0], [0.03, 0.7], [0.26, 1], [0.34, 0]])(t) * (0.45 + 0.55 * Math.max(0, Math.sin(TAU * 34 * t))) });
    mix(o, q(), 0);
    return mix(o, q(), 0.45);
  },
  // Löwe: freundliches Brüllen
  lion: () =>
    voice({ sec: 1.25, pitch: curve([[0, 120], [0.35, 215], [1.25, 95]]), f1: curve([[0, 380], [0.4, 820], [1.25, 380]]), f2: curve([[0, 1100], [0.4, 1500], [1.25, 1000]]), amp: curve([[0, 0], [0.25, 1], [0.7, 0.8], [1.25, 0]]), noise: 0.3, wobble: 0.06, wobbleHz: 27 }),
  // Einhorn: Wiehern mit Zauberglitzer
  unicorn() {
    const o = buf(1.4);
    mix(o, voice({ sec: 0.85, pitch: curve([[0, 700], [0.12, 1050], [0.85, 480]]), f1: k(1100), f2: k(2400), amp: curve([[0, 0], [0.05, 1], [0.5, 0.7], [0.85, 0]]), wobble: 0.07, wobbleHz: 11 }), 0, 0.8);
    [1568, 1760, 2093, 2349, 2637, 3136].forEach((f, i) => mix(o, bell(f, 0.6), 0.5 + i * 0.055, 0.25));
    return o;
  },
};

function wav(samples, peak) {
  const max = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples.length * 2, 40);
  // letzte 10 ms ausblenden, damit nichts knackt
  const fade = Math.floor(SR * 0.01);
  samples.forEach((v, i) => b.writeInt16LE(Math.round((v / max) * peak * 32767 * Math.min(1, (samples.length - 1 - i) / fade)), 44 + i * 2));
  return b;
}

fs.mkdirSync(OUT, { recursive: true });
// Kinderohren: höchstens 60 % der vollen Lautstärke, Tippgeräusch leiser
for (const [name, make] of Object.entries(SOUNDS)) fs.writeFileSync(path.join(OUT, `${name}.wav`), wav(make(), name === 'pop' ? 0.35 : 0.6));
console.log(`${Object.keys(SOUNDS).length} Geräusche in ${path.relative(process.cwd(), OUT)}`);
