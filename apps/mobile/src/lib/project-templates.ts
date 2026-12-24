/** Bauplaner (spec 23): fertige Projektstarts und «Wichtig vor dem Start» je Kategorie. */
import { tr } from '../i18n';
import { defaultSpace, makeItem, type Item, type Plan, type ProjectCategory, type Space } from './planner';

type PhaseSeed = { title: string; days: number; tasks: string[] };
export type ProjectTemplate = {
  key: string;
  category: ProjectCategory;
  title: string;
  hint: string;
  /** Vorschlag für die Masse, vor dem Anlegen änderbar */
  space: Space;
  /** Einrichtung passend zu den gewählten Massen */
  layout: (s: Space) => Item[];
  phases: PhaseSeed[];
  /** Nur diese «Wichtig vor dem Start»-Hinweise (Schlüssel aus CHECKS); ohne Angabe alle der Kategorie */
  checks?: string[];
  /** Material aus den Massen vorgeschlagen (Nutzertest R2 E15) */
  materials?: (s: Space) => MaterialSeed[];
};
export type MaterialSeed = { title: string; quantity: number; unit: string };

/** Wandfarbe für zwei Anstriche, ca. 8 m² pro Liter, Fenster und Tür nicht abgezogen (Reserve). */
export function paintLiters(s: Pick<Space, 'w' | 'd' | 'h'>): number {
  const wall = (2 * (s.w + s.d) * s.h) / 10000;
  return Math.ceil((wall * 2) / 8);
}
const paintMaterials = (s: Space): MaterialSeed[] => [
  { title: tr('Wandfarbe (2 Anstriche)'), quantity: paintLiters(s), unit: 'l' },
  { title: tr('Abdeckband'), quantity: 2, unit: tr('Stk') },
  { title: tr('Farbroller mit Wanne'), quantity: 1, unit: tr('Stk') },
  { title: tr('Abdeckfolie'), quantity: 1, unit: tr('Pack') },
  { title: tr('Spachtelmasse'), quantity: 1, unit: tr('Stk') },
];

/** Nutzertest R9 E33: Camper-Material aus den Massen. Innenfläche von Wänden und Dach (ohne Boden), 10 % Verschnitt. */
export function vanSurface(s: Pick<Space, 'w' | 'd' | 'h'>): number {
  return Math.ceil(((2 * s.w * s.h + 2 * s.d * s.h + s.w * s.d) / 10000) * 1.1);
}
const camperMaterials = (s: Space): MaterialSeed[] => [
  { title: tr('Isoliermatte selbstklebend'), quantity: vanSurface(s), unit: 'm²' },
  { title: tr('Sperrholz 4 mm für die Verkleidung'), quantity: vanSurface(s), unit: 'm²' },
  { title: tr('Bodenplatte Sperrholz 15 mm'), quantity: Math.ceil(((s.w * s.d) / 10000) * 1.1), unit: 'm²' },
  { title: tr('Rostschutzfarbe'), quantity: 1, unit: tr('Stk') },
  { title: tr('Montagekleber / Dichtmasse'), quantity: 4, unit: tr('Stk') },
  { title: tr('Dachlüfter'), quantity: 1, unit: tr('Stk') },
];
const miniCamperMaterials = (s: Space): MaterialSeed[] => [
  { title: tr('Sperrholz 15 mm für Bett und Auszug'), quantity: Math.ceil(((s.w * Math.min(120, s.d)) / 10000) * 1.6), unit: 'm²' },
  { title: tr('Schwerlast-Auszüge (Paar)'), quantity: 1, unit: tr('Stk') },
  { title: tr('Matratze oder Schaumstoff'), quantity: 1, unit: tr('Stk') },
  { title: tr('Spanngurte'), quantity: 2, unit: tr('Stk') },
];

const room = (w: number, d: number, h = 240, extra: Partial<Space> = {}): Space => ({ ...defaultSpace('house'), w, d, h, ...extra });
const garden = (w: number, d: number): Space => ({ ...defaultSpace('garden'), w, d });
const min = Math.min;

const furniturePhases: PhaseSeed[] = [
  { title: tr('Planen'), days: 3, tasks: [tr('Alles ausmessen und in den Plan eintragen'), tr('Prüfen, woran man befestigen kann (Balken, Ständer, Beton)')] },
  { title: tr('Material besorgen'), days: 4, tasks: [tr('Zuschnittliste prüfen und Platten zuschneiden lassen')] },
  { title: tr('Bauen'), days: 3, tasks: [tr('Teile vorbohren und zusammenbauen'), tr('An der Wand befestigen')] },
  { title: tr('Einräumen'), days: 1, tasks: [] },
];

export const TEMPLATES: ProjectTemplate[] = [
  {
    key: 'camper',
    category: 'car',
    title: tr('Camper-Ausbau'),
    hint: tr('Bett, Küche und Stauraum im Kastenwagen'),
    space: defaultSpace('car'),
    layout: (s) => {
      const cross = s.d >= 180; // quer schlafen geht erst ab etwa 1.80 m Breite
      const low = s.h < 165;
      const bedH = low ? 45 : 75;
      const bed = cross ? makeItem('vanbed', { w: 130, d: s.d, h: bedH, x: s.w - 130, y: 0 }) : makeItem('vanbed', { w: min(190, s.w), d: min(115, s.d - 50), h: 45, x: s.w - min(190, s.w), y: s.d - min(115, s.d - 50) });
      const free = cross ? s.w - 130 : s.w;
      // Schrank und Küche stehen vor dem Radkasten, wenn der Platz reicht
      const front = s.arch ? min(free, s.arch.x) : free;
      const kw = min(100, free - 10);
      const closet = cross && front >= kw + 50;
      const kx = closet ? 50 : Math.max(0, front - kw);
      const items = [bed, makeItem('vankitchen', { x: kx, y: 0, w: kw, h: min(90, s.h) })];
      if (closet) items.push(makeItem('vancloset', { x: 0, y: 0, h: min(170, s.h) }));
      if (!low) items.push(makeItem('overhead', { x: kx, y: 0, w: kw, z: s.h - 45 }));
      if (cross) items.push(makeItem('vanbench', { x: 5, y: s.d - 45, w: min(60, free) }), makeItem('slidedoor', { x: Math.max(0, free - 115), y: s.d - 4, w: min(115, free), h: min(170, s.h - 10) }));
      return items;
    },
    phases: [
      { title: tr('Planen'), days: 14, tasks: [tr('Laderaum genau ausmessen'), tr('Beim Strassenverkehrsamt anfragen, was eingetragen werden muss'), tr('Leergewicht und Zuladung im Fahrzeugausweis nachsehen')] },
      { title: tr('Vorbereiten'), days: 5, tasks: [tr('Laderaum leeren und reinigen'), tr('Rost behandeln')] },
      { title: tr('Fenster und Lüftung'), days: 3, tasks: [tr('Ausschnitte anzeichnen, zweimal messen, einmal schneiden'), tr('Schnittkanten gegen Rost streichen und abdichten')] },
      { title: tr('Boden und Isolation'), days: 7, tasks: [tr('Boden, Wände und Dach isolieren'), tr('Bodenplatte einpassen')] },
      { title: tr('Strom und Wasser'), days: 7, tasks: [tr('Kabel ziehen, bevor die Verkleidung kommt'), tr('Sicherungen und Batterie einbauen')] },
      { title: tr('Verkleidung und Möbel'), days: 14, tasks: [tr('Wände und Dach verkleiden'), tr('Bett, Küche und Schränke bauen und fest verschrauben')] },
      { title: tr('Prüfen und Probenacht'), days: 7, tasks: [tr('Fahrzeug wiegen'), tr('Termin beim Strassenverkehrsamt'), tr('Eine Nacht vor der Haustür testen')] },
    ],
    materials: camperMaterials,
  },
  {
    key: 'minicamper',
    category: 'car',
    title: tr('Mini-Camper mit Heckküche'),
    hint: tr('Auszug und Bett, die man wieder ausbauen kann'),
    space: { ...defaultSpace('car'), w: 180, d: 161, h: 127, arch: { x: 72, l: 80, w: 21, h: 28 } },
    layout: (s) => [
      makeItem('drawer', { x: s.w - min(90, s.w), y: Math.round((s.d - 110) / 2), w: min(90, s.w), d: 55, h: 30 }),
      makeItem('fridge', { x: s.w - 60, y: Math.round((s.d - 110) / 2) + 60, h: 30, name: tr('Kühlbox') }),
      makeItem('vanbed', { x: 0, y: Math.round((s.d - min(120, s.d)) / 2), w: s.w, d: min(120, s.d), h: 24, z: 32 }),
    ],
    phases: [
      { title: tr('Planen'), days: 5, tasks: [tr('Kofferraum ausmessen, auch zwischen den Radkästen')] },
      { title: tr('Material besorgen'), days: 5, tasks: [tr('Platten zuschneiden lassen'), tr('Schwerlast-Auszüge bestellen')] },
      { title: tr('Bauen'), days: 5, tasks: [tr('Auszug bauen und testen'), tr('An den Zurrösen befestigen')] },
      { title: tr('Probenacht'), days: 1, tasks: [] },
    ],
    materials: miniCamperMaterials,
  },
  {
    key: 'cargo',
    category: 'car',
    title: tr('Ordnung im Laderaum'),
    hint: tr('Regale und Kisten für Werkzeug oder Sport'),
    space: defaultSpace('car'),
    layout: (s) => [
      makeItem('vancloset', { x: 0, y: 0, w: min(120, s.w), d: 40, h: min(120, s.h), name: tr('Regal') }),
      makeItem('crate', { x: min(125, s.w - 60), y: 0 }),
      makeItem('bike', { x: 0, y: s.d - 65 }),
    ],
    phases: furniturePhases,
  },
  {
    key: 'attic',
    category: 'house',
    title: tr('Estrich nutzen'),
    hint: tr('Stauraum unter der Dachschräge'),
    space: room(500, 350, 230, { slope: { side: 'back', knee: 90, run: 180 } }),
    layout: (s) => [
      makeItem('shoes', { x: 0, y: 0, w: min(200, s.w), h: 60 }),
      makeItem('shelf', { x: 0, y: Math.max(0, s.d - 110), w: 50, d: 100, r: 3, h: min(200, s.h) }),
      makeItem('hooks', { x: 0, y: Math.max(0, s.d - 215), w: 8, d: 95, r: 3 }),
      makeItem('door', { x: min(200, s.w - 90), y: s.d - 6 }),
    ],
    phases: furniturePhases,
  },
  {
    key: 'shelf',
    category: 'house',
    title: tr('Regal nach Mass'),
    hint: tr('Mit fertiger Zuschnittliste'),
    space: room(300, 250),
    layout: (s) => [makeItem('shelf', { x: 0, y: 0, w: min(140, s.w), h: min(200, s.h) }), makeItem('shelf', { x: min(140, s.w - 100), y: 0, h: min(120, s.h) })],
    phases: furniturePhases,
  },
  {
    key: 'roomreno',
    category: 'house',
    title: tr('Zimmer neu gestalten'),
    hint: tr('Streichen, Boden, Möbel stellen'),
    space: room(400, 350),
    layout: (s) => [
      makeItem('bed', { x: 0, y: 40 }),
      makeItem('closet', { x: s.w - 120, y: 0 }),
      makeItem('dresser', { x: s.w - 45, y: min(160, s.d - 120), w: 45, d: 120, r: 1 }),
      makeItem('window', { x: Math.round(s.w / 2) - 60, y: 0 }),
      makeItem('door', { x: s.w - 110, y: s.d - 6 }),
    ],
    checks: ['rent', 'power'],
    materials: paintMaterials,
    phases: [
      { title: tr('Planen'), days: 5, tasks: [tr('Farben und Boden aussuchen, Muster an die Wand halten')] },
      { title: tr('Vorbereiten'), days: 2, tasks: [tr('Zimmer leeren und abdecken'), tr('Löcher spachteln und schleifen')] },
      { title: tr('Streichen'), days: 3, tasks: [tr('Decke, dann Wände zweimal streichen')] },
      { title: tr('Boden'), days: 3, tasks: [tr('Boden verlegen'), tr('Sockelleisten montieren')] },
      { title: tr('Einrichten'), days: 2, tasks: [] },
    ],
  },
  {
    key: 'kidsroom',
    category: 'house',
    title: tr('Kinderzimmer einrichten'),
    hint: tr('Bett, Pult, Regal, frische Farbe'),
    space: room(350, 300),
    layout: (s) => [
      makeItem('bed', { x: 0, y: 30, w: 90, d: 200 }),
      makeItem('table', { x: s.w - 120, y: 0, w: 120, d: 60 }),
      makeItem('chair', { x: s.w - 80, y: 65 }),
      makeItem('shelf', { x: min(120, s.w - 220), y: 0, w: 80, d: 35, h: 160 }),
      makeItem('closet', { x: s.w - 100, y: s.d - 60, w: 100 }),
      makeItem('window', { x: Math.round(s.w / 2) - 60, y: 0 }),
      makeItem('door', { x: 10, y: s.d - 6 }),
    ],
    checks: ['rent', 'power'],
    materials: paintMaterials,
    phases: [
      { title: tr('Planen'), days: 3, tasks: [tr('Mit dem Kind Farbe und Möbel aussuchen')] },
      { title: tr('Streichen'), days: 2, tasks: [tr('Zimmer leeren und abdecken'), tr('Wände zweimal streichen')] },
      { title: tr('Einrichten'), days: 2, tasks: [tr('Regal und Schrank an der Wand befestigen (Kippschutz)')] },
    ],
  },
  {
    // R14 E57 (Familie Graf): zwei Kinder in einem Zimmer
    key: 'siblingsroom',
    category: 'house',
    title: tr('Geschwisterzimmer einrichten'),
    hint: tr('Etagenbett, zwei Pulte, je ein eigener Platz'),
    space: room(380, 320),
    layout: (s) => [
      makeItem('bunkbed', { x: 0, y: 30, w: 100, d: 205 }),
      makeItem('table', { x: s.w - 120, y: 0, w: 120, d: 60 }),
      makeItem('chair', { x: s.w - 80, y: 65 }),
      makeItem('table', { x: s.w - 60, y: 130, w: 60, d: 120 }),
      makeItem('chair', { x: s.w - 110, y: 170 }),
      makeItem('shelf', { x: min(120, s.w - 240), y: 0, w: 80, d: 35, h: 160 }),
      makeItem('closet', { x: 110, y: s.d - 60, w: 120 }),
      makeItem('window', { x: Math.round(s.w / 2) - 60, y: 0 }),
      makeItem('door', { x: s.w - 100, y: s.d - 6 }),
    ],
    checks: ['rent', 'power'],
    materials: paintMaterials,
    phases: [
      { title: tr('Planen'), days: 3, tasks: [tr('Mit beiden Kindern Farbe und Ecken aussuchen'), tr('Wer schläft oben? Ab etwa 6 Jahren')] },
      { title: tr('Streichen'), days: 2, tasks: [tr('Zimmer leeren und abdecken'), tr('Wände zweimal streichen')] },
      {
        title: tr('Einrichten'),
        days: 2,
        tasks: [tr('Etagenbett mit Absturzsicherung aufbauen und an der Wand befestigen'), tr('Regal und Schrank an der Wand befestigen (Kippschutz)')],
      },
    ],
  },
  {
    key: 'bathroom',
    category: 'house',
    title: tr('Bad umbauen'),
    hint: tr('Dusche, Lavabo und WC neu anordnen'),
    space: room(260, 210),
    layout: (s) => [
      makeItem('shower', { x: 0, y: 0, h: min(200, s.h) }),
      makeItem('sink', { x: 110, y: 0 }),
      makeItem('wc', { x: s.w - 55, y: 20, w: 55, d: 38, r: 1 }),
      makeItem('door', { x: s.w - 100, y: s.d - 6 }),
    ],
    phases: [
      { title: tr('Planen'), days: 21, tasks: [tr('Drei Offerten einholen'), tr('Klären, wo Leitungen und Abläufe liegen')] },
      { title: tr('Rückbau'), days: 4, tasks: [tr('Alte Platten vor dem Abschlagen auf Asbest prüfen lassen')] },
      { title: tr('Leitungen'), days: 5, tasks: [tr('Sanitär und Elektrikerin koordinieren')] },
      { title: tr('Abdichten und Platten'), days: 8, tasks: [tr('Nassbereich abdichten und trocknen lassen')] },
      { title: tr('Montage'), days: 3, tasks: [] },
    ],
  },
  {
    key: 'terrace',
    category: 'garden',
    title: tr('Terrasse bauen'),
    hint: tr('Mit Dielen, Tisch und Schatten'),
    space: garden(900, 700),
    layout: (s) => [
      makeItem('terrace', { x: 50, y: 50, w: min(450, s.w - 50), d: min(350, s.d - 50) }),
      makeItem('table', { x: 180, y: 160 }),
      makeItem('chair', { x: 200, y: 110 }),
      makeItem('chair', { x: 275, y: 110 }),
      makeItem('chair', { x: 200, y: 250, r: 2 }),
      makeItem('chair', { x: 275, y: 250, r: 2 }),
      makeItem('tree', { x: s.w - 260, y: 30 }),
      makeItem('raised', { x: s.w - 260, y: s.d - 160 }),
    ],
    phases: [
      { title: tr('Planen'), days: 14, tasks: [tr('Bei der Gemeinde nach Bewilligung und Abstand fragen')] },
      { title: tr('Untergrund'), days: 4, tasks: [tr('Fläche abstecken und ausheben'), tr('Kies einbringen und verdichten')] },
      { title: tr('Unterkonstruktion'), days: 2, tasks: [tr('Mit 1 bis 2 % Gefälle vom Haus weg ausrichten')] },
      { title: tr('Dielen verlegen'), days: 3, tasks: [tr('Dielen mit Fugen verschrauben')] },
      { title: tr('Möbel und Pflanzen'), days: 2, tasks: [] },
    ],
  },
  {
    key: 'raisedbed',
    category: 'garden',
    title: tr('Hochbeet'),
    hint: tr('Gemüse ohne Bücken'),
    space: garden(600, 400),
    layout: () => [makeItem('raised', { x: 50, y: 50 }), makeItem('raised', { x: 330, y: 50 }), makeItem('path', { x: 50, y: 170, w: 480, d: 60 }), makeItem('person', { x: 160, y: 260 })],
    phases: [
      { title: tr('Planen'), days: 2, tasks: [tr('Sonnigen Platz wählen')] },
      { title: tr('Material besorgen'), days: 3, tasks: [tr('Bretter, Noppenfolie und Mäusegitter kaufen')] },
      { title: tr('Bauen'), days: 2, tasks: [tr('Rahmen bauen und Gitter einlegen'), tr('Schichten einfüllen: Äste, Laub, Kompost, Erde')] },
      { title: tr('Bepflanzen'), days: 1, tasks: [] },
    ],
  },
  {
    key: 'shed',
    category: 'garden',
    title: tr('Gartenhaus'),
    hint: tr('Platz für Velos und Geräte'),
    space: garden(1000, 700),
    layout: (s) => [
      makeItem('shed', { x: 60, y: 60 }),
      makeItem('path', { x: 130, y: 320, w: 100, d: min(380, s.d - 320) }),
      makeItem('hedge', { x: s.w - 60, y: 30, w: 60, d: 300, r: 1 }),
      makeItem('shrub', { x: 420, y: 80 }),
    ],
    phases: [
      { title: tr('Planen'), days: 21, tasks: [tr('Bei der Gemeinde nach Bewilligung und Abstand fragen'), tr('Nachbarn früh informieren')] },
      { title: tr('Fundament'), days: 5, tasks: [tr('Fundament setzen und genau ausnivellieren')] },
      { title: tr('Aufbauen'), days: 4, tasks: [tr('Wände, Dach und Dachpappe montieren')] },
      { title: tr('Streichen und Einräumen'), days: 3, tasks: [] },
    ],
  },
  {
    key: 'gardenplan',
    category: 'garden',
    title: tr('Garten neu gestalten'),
    hint: tr('Alles auf einem Plan: Beete, Wege, Spielplatz'),
    space: garden(1500, 1000),
    layout: (s) => [
      makeItem('terrace', { x: 0, y: 0, w: 450, d: 300 }),
      makeItem('lounge', { x: 60, y: 30 }),
      makeItem('path', { x: 180, y: 300, w: 90, d: s.d - 300 }),
      makeItem('sandbox', { x: 350, y: 420 }),
      makeItem('bedding', { x: 600, y: 40, w: 400 }),
      makeItem('tree', { x: s.w - 300, y: 100 }),
      makeItem('fire', { x: s.w - 400, y: s.d - 300 }),
      makeItem('hedge', { x: 400, y: s.d - 60, w: s.w - 400 }),
    ],
    phases: [
      { title: tr('Planen'), days: 14, tasks: [tr('Garten ausmessen und Sonne beobachten'), tr('Leitungen im Boden abklären')] },
      { title: tr('Wege und Plätze'), days: 10, tasks: [] },
      { title: tr('Bauen'), days: 10, tasks: [] },
      { title: tr('Bepflanzen'), days: 5, tasks: [tr('Pflanzen im Frühling oder Herbst setzen')] },
    ],
  },
];
export function templatesFor(c: ProjectCategory): ProjectTemplate[] {
  return TEMPLATES.filter((t) => t.category === c);
}
export function templateByKey(key: string | null | undefined): ProjectTemplate | null {
  return TEMPLATES.find((t) => t.key === key) ?? null;
}
export function planFrom(template: ProjectTemplate | null, space: Space): Plan {
  return { space: template ? { ...space, tpl: template.key } : space, items: template ? template.layout(space) : [] };
}

export type Check = { key: string; title: string; text: string; url?: string };
/** Bewusst vorsichtig formuliert: Regeln unterscheiden sich je Kanton und Gemeinde. */
export const CHECKS: Record<ProjectCategory, Check[]> = {
  car: [
    { key: 'mfk', title: tr('Umbau beim Strassenverkehrsamt abklären'), text: tr('Der Umbau zum Wohnmobil muss gemeldet und geprüft werden. Frag vor dem Bauen nach, was dein Kanton verlangt.'), url: 'https://www.zh.ch/content/dam/zhweb/bilder-dokumente/themen/mobilitaet/fahrzeuge-kontrollschilder/fahrzeugtechnik/asa%20Merkblatt%2025%20Umbau%20zum%20Wohnmobil_Camper.pdf' },
    { key: 'weight', title: tr('Zuladung und Gewicht prüfen'), text: tr('Leergewicht und Gesamtgewicht stehen im Fahrzeugausweis. Rechne Personen, Wasser und Gepäck dazu und trage die Zuladung im Plan ein.') },
    { key: 'fix', title: tr('Alles crashsicher befestigen'), text: tr('Möbel müssen auch bei einer Vollbremsung halten. Festzurren gilt nicht als fest eingebaut.') },
    { key: 'gas', title: tr('Gas nur geprüft'), text: tr('Eine Gasanlage braucht eine Fachperson und eine Prüfung. Einfacher ist ein Kocher, den du draussen benutzt.') },
    { key: 'air', title: tr('Lüftung und CO-Melder einplanen'), text: tr('Wer im Auto schläft, kocht oder heizt, braucht frische Luft und einen Kohlenmonoxid-Melder.') },
  ],
  house: [
    { key: 'rent', title: tr('Eigentum oder Miete klären'), text: tr('In der Miete braucht ein Umbau das schriftliche Ja der Vermietung. Im Stockwerkeigentum kann die Gemeinschaft mitreden.') },
    { key: 'permit', title: tr('Baubewilligung abklären'), text: tr('Aussenwände, Dachfenster, neue Wohnräume und Umnutzungen brauchen oft eine Bewilligung. Die Gemeinde gibt Auskunft.') },
    { key: 'asbestos', title: tr('Baujahr vor 1990? Asbest prüfen'), text: tr('Alte Bodenbeläge, Plattenkleber und Isolationen können Asbest enthalten. Vor dem Bohren oder Abschlagen eine Probe untersuchen lassen.'), url: 'https://www.suva.ch/asbest' },
    { key: 'load', title: tr('Tragende Wände und Lasten'), text: tr('Vor einem Durchbruch oder schweren Lasten im Estrich eine Fachperson für Statik fragen.') },
    { key: 'power', title: tr('Strom und Wasser den Profis'), text: tr('Feste Elektroinstallationen gehören in die Hände einer Fachperson oder müssen von ihr kontrolliert werden. Vor dem Bohren Leitungen suchen.') },
  ],
  garden: [
    { key: 'permit', title: tr('Bewilligung bei der Gemeinde abklären'), text: tr('Ob Gartenhaus, Pergola, Pool oder Mauer eine Bewilligung brauchen, hängt von Kanton, Gemeinde und Grösse ab.') },
    { key: 'border', title: tr('Grenzabstand einhalten'), text: tr('Für Bauten, Hecken und Bäume gelten Abstände zum Nachbargrundstück. Ein Gespräch über den Zaun erspart viel Ärger.') },
    { key: 'lines', title: tr('Leitungen im Boden suchen'), text: tr('Vor dem Graben Pläne für Strom, Gas, Wasser und Telefon bei den Werken anfragen.') },
    { key: 'water', title: tr('Wasser ableiten'), text: tr('Terrassen und Wege mit leichtem Gefälle vom Haus weg bauen.') },
    { key: 'kids', title: tr('Kinder schützen'), text: tr('Pool und Teich sichern, bei Spielgeräten auf weichen Boden und genug Abstand achten.') },
  ],
};
