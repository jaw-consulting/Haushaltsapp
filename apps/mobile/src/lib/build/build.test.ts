import { describe, expect, it } from 'vitest';
import { addVersion, cleanBuild, currentBuild, jobExpired, MAX_VERSIONS, nameFromAsk, newJob, readBuild, writeBuild, type BuildDoc, type BuildPart } from './model';
import kiAntworten from './ki-antworten.json';
import { sampleBuild } from './sample';
import { buildCuts, buildSize, buildStl, inFace, looseParts, projectAt, sceneOf, separation, solidOf, viewDir, visibleFaces, type Solid, type V3 } from './solid';

const part = (over: Partial<BuildPart> = {}): BuildPart => ({
  name: 'Brett', material: 'Fichte', tone: 'wood', shape: 'box', axis: 'z', x: 0, y: 0, z: 0, w: 10, d: 10, h: 10, tilt_axis: 'x', tilt: 0, step: 1, ...over,
});
const of = (parts: BuildPart[]) => cleanBuild({ title: 'T', parts, steps: ['a', 'b'], extras: [], tools: [], note: '' })!;

describe('Prüfung', () => {
  it('wirft Unbrauchbares weg und begrenzt den Rest', () => {
    expect(cleanBuild(null)).toBeNull();
    expect(cleanBuild({ parts: [{ ...part(), w: 0 }, { ...part(), x: 'a' }, { ...part(), h: 99999 }] })).toBeNull();
    const b = cleanBuild({ title: 'x'.repeat(200), parts: [{ ...part(), tone: 'pink', shape: 'kugel', step: 9, tilt: 365 }], steps: ['eins', '', 3] })!;
    expect(b.title).toHaveLength(80);
    expect(b.parts[0]).toMatchObject({ tone: 'wood', shape: 'box', step: 1, tilt: 5 });
    expect(b.steps).toEqual(['eins']);
  });
  it('speichert und liest Versionen, zurück verliert nichts', () => {
    let d: BuildDoc = { head: { t: 'build', at: 0, busy: newJob(' Regal ', null), err: null }, versions: [] };
    d = readBuild(JSON.parse(JSON.stringify(writeBuild(d))))!;
    expect(d.head.busy?.ask).toBe('Regal');
    expect(currentBuild(d)).toBeNull();
    d = addVersion(addVersion(d, 'eins', of([part()])), 'zwei', of([part({ w: 20 })]));
    d.head.at = 0;
    d = addVersion(readBuild(writeBuild(d))!, 'drei', of([part({ w: 30 })]));
    expect(d.versions.map((v) => v.ask)).toEqual(['eins', 'zwei', 'drei']);
    expect(currentBuild(d)!.parts[0].w).toBe(30);
    for (let i = 0; i < 20; i++) d = addVersion(d, String(i), of([part()]));
    expect(d.versions).toHaveLength(MAX_VERSIONS);
    expect(readBuild([{ t: 'space' }])).toBeNull();
  });
  it('erkennt hängengebliebene Aufträge und bildet Projektnamen', () => {
    const j = newJob('x', null);
    expect(jobExpired(j)).toBe(false);
    expect(jobExpired({ ...j, since: '2020-01-01' })).toBe(true);
    expect(jobExpired({ ...j, since: 'quatsch' })).toBe(true);
    expect(nameFromAsk('Ein Schuhregal, 80 cm breit')).toBe('Ein Schuhregal');
    expect(nameFromAsk('Ich möchte gerne ein sehr grosses Regal für den ganzen Keller').length).toBeLessThanOrEqual(40);
  });
});

describe('Geometrie', () => {
  it('Flächen zeigen nach aussen, Volumen stimmt', () => {
    const vol = (p: BuildPart) => {
      const s = solidOf(p);
      let v = 0;
      for (const { idx } of s.faces)
        for (let i = 1; i < idx.length - 1; i++) {
          const [a, b, c] = [idx[0], idx[i], idx[i + 1]].map((k) => s.verts[k]);
          v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
        }
      return v;
    };
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(vol(part({ axis, tilt: 30 }))).toBeCloseTo(1000, 3);
      expect(vol(part({ shape: 'cylinder', axis, tilt: 20, tilt_axis: 'y' })) / (Math.PI * 250)).toBeCloseTo(0.984, 2);
    }
    expect(vol(part({ shape: 'prism', axis: 'x' }))).toBeCloseTo(500, 3);
    expect(vol(part({ shape: 'prism', axis: 'y' }))).toBeCloseTo(500, 3);
  });
  it('trennt gekippte Körper und findet lose Teile', () => {
    const a = solidOf(part());
    expect(separation(a, solidOf(part({ x: 12 })))).toEqual({ gap: 2, n: [1, 0, 0] });
    expect(separation(a, solidOf(part({ x: 5 }))).gap).toBeCloseTo(-5);
    // Ecke an Fläche: Hüllquader überlappen, Körper nicht
    expect(separation(a, solidOf(part({ x: 12.2, z: 12.2, tilt_axis: 'y', tilt: 45 }))).gap).toBeGreaterThan(0);
    expect(looseParts(of([part(), part({ x: 10 }), part({ x: 30 })]))).toEqual([2]);
  });
  // Zuoberst gezeichnet = was ein Sehstrahl zuerst trifft. Modelle: echte KI-Antworten vom Live-Test am 2026-12-27.
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const hit = (s: Solid, from: V3, eye: V3, min = 0.3) => {
    // Strecke entlang des Strahls, die im Körper liegt; Rückgabe: Stelle, die dem Auge am nächsten ist
    let [near, far] = [Infinity, -Infinity];
    for (const f of s.faces) {
      const k = dot(f.n, eye);
      const d = dot(f.n, s.verts[f.idx[0]]) - dot(f.n, from);
      if (Math.abs(k) < 1e-9) {
        if (d < 0) return null;
      } else if (k > 0) near = Math.min(near, d / k);
      else far = Math.max(far, d / k);
    }
    return near - far > min ? near : null;
  };
  it.each(Object.entries(kiAntworten))('zeichnet richtig verdeckt: %s', (_name, parts) => {
    const solids = (parts as BuildPart[]).map((p) => solidOf(p));
    const scene = sceneOf(solids);
    let [checked, wrong] = [0, 0];
    for (const cam of [{ az: 0.6, el: 0.5 }, { az: 2.4, el: 0.2 }, { az: 4.1, el: 1.1 }]) {
      const pr = projectAt(cam, [0, 0]);
      const eye = viewDir(cam);
      const [ca, sa] = [Math.cos(cam.az), Math.sin(cam.az)];
      const faces = visibleFaces(scene, cam).map((f) => ({ part: f.part, poly: f.face.pts.map(pr) })).reverse();
      for (let x = -150; x <= 250; x += 5.3)
        for (let y = -250; y <= 200; y += 5.7) {
          const drawn = faces.find((f) => inFace([x, y], f.poly))?.part;
          // Punkt im Raum, der auf (x, y) abgebildet wird
          const [Y, z] = [y * Math.sin(cam.el), -y * Math.cos(cam.el)];
          const from: V3 = [x * ca + Y * sa, -x * sa + Y * ca, z];
          const near = solids.map((s) => hit(s, from, eye) ?? -Infinity);
          const max = Math.max(...near);
          if (max === -Infinity || drawn === undefined) continue;
          checked++;
          // Gleichauf liegende Flächen (bündig oder leicht überlappend) zählen beide als richtig
          if ((hit(solids[drawn], from, eye, -0.1) ?? -Infinity) < max - 0.4) wrong++;
        }
    }
    expect(checked).toBeGreaterThan(500);
    expect(wrong).toBe(0);
  });
});

describe('Beispiel', () => {
  const m = cleanBuild(sampleBuild())!;
  it('hängt zusammen und nichts steckt ineinander', () => {
    expect(looseParts(m)).toEqual([]);
    const s = m.parts.map((p) => solidOf(p));
    for (let a = 0; a < s.length; a++) for (let b = a + 1; b < s.length; b++) expect(separation(s[a], s[b]).gap, `${m.parts[a].name}/${m.parts[b].name}`).toBeGreaterThan(-0.15);
    expect(buildSize(m).d).toBeCloseTo(31, 0);
  });
  it('fasst gleiche Teile zusammen und schreibt STL in mm', () => {
    const cuts = buildCuts(m);
    expect(cuts.find((c) => c.name === 'Seitenwand')).toMatchObject({ count: 2, mm: [200, 162, 18] });
    expect(cuts.find((c) => c.round)).toMatchObject({ mm: [80, 12] });
    const stl = buildStl(of([part()]), 0.1);
    expect(stl.match(/facet normal/g)).toHaveLength(12);
    expect(stl).toContain('vertex 10 10 10');
  });
});
