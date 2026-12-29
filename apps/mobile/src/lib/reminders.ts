// Motivierende Erinnerungen (spec 36): Texte und Regeln für Morgen, Mittag und Abend.
// Ohne Importe, weil die gleiche Datei zweimal gebraucht wird: in der App (lokale Mitteilungen, Vorschau) und in der
// Edge Function "notify" (Kopie supabase/functions/notify/reminders.ts, reminders.test.ts prüft, dass beide gleich sind).
// Nach jeder Änderung hier: cp src/lib/reminders.ts ../../supabase/functions/notify/reminders.ts
//
// Was dahinter steckt: konkrete Aufgabe statt «es gibt Neues», nächster Schritt gleich dabei, Menschen statt App
// («Papi zählt auf dich»), Belohnung vor Augen, jeden Tag ein anderer Spruch. Schuldgefühl nur leicht und nie bei Kindern.

export type Slot = 'morning' | 'midday' | 'evening';
export type Tone = 'kind' | 'cheeky' | 'straight';
export type ReminderLang = 'de' | 'fr' | 'en';
export type Reminder = { title: string; body: string; data: { url: string } };

export type ReminderTask = {
  id: string;
  title: string;
  household_id: string;
  due_on: string | null;
  priority?: number | null;
  category: string;
  repeat_unit: string;
  repeat_every: number;
  assignment: string;
  assignee_id: string | null;
  rotation_ids: string[] | null;
  created_by?: string | null;
};
export type ReminderItem = { title: string; household_id: string; online: boolean; claimed_by: string | null; created_at: string };
export type ReminderMember = { id: string; household_id: string; display_name: string; share_weight: number; age_band?: string | null };
export type ReminderAbsence = { member_id: string; starts_on: string; ends_on: string };

export type ReminderContext = {
  /** Meine Mitgliedschaften (meist eine) */
  me: ReminderMember[];
  /** Alle Mitglieder dieser Haushalte, auch ich */
  members: ReminderMember[];
  /** Offene Ämtli dieser Haushalte */
  tasks: ReminderTask[];
  /** Offene Einträge der Einkaufsliste; leer, wenn die Einkaufs-Erinnerung aus ist */
  items: ReminderItem[];
  absences: ReminderAbsence[];
  /** Wie viele Prio-1-Ämtli ich heute schon erledigt habe (fürs Lob am Abend) */
  importantDone: number;
  lang: ReminderLang;
  tone: Tone;
};

// --- Texte -----------------------------------------------------------------------------------------------------------
// «Titel|Text». {t} Ämtli in Anführungszeichen, {n} eine andere erwachsene Person im Haushalt, {l} Einkaufsliste.
// ! am Anfang = spielt mit dem schlechten Gewissen: bekommen Kinder nie. + = nur, wenn mehrere im Haushalt wohnen.
// ~ = nur, wenn genau ein Ämtli offen ist.

type Kind = Slot | 'late' | 'done' | 'normal' | 'shop' | 'shopMine';
type Pool = Record<Tone, string[]>;

const DE: Record<Kind, Pool> = {
  morning: {
    kind: [
      'Heute wichtig ☀️|{t}. Am besten gleich als Erstes, dann ist der Kopf frei.',
      '{n} zählt heute auf dich 💛|{t} steht an. Du schaffst das.',
      'Guten Morgen ☕|Wenn du heute nur eines machst, dann {t}.',
      'Kleine Sache, grosse Wirkung|{t} heute erledigen, und zu Hause läuft es rund.',
      'Schon einen Moment im Kopf?|Überleg dir kurz, wann du heute {t} machst. Dann klappt es fast von allein.',
    ],
    cheeky: [
      '~Nur ein Ämtli zwischen dir und einem freien Abend|{t}. Mehr will ich heute gar nicht.',
      '{t} ist schon wach ☕|Und wartet auf dich. Ganz entspannt. Noch.',
      '!Vergiss heute bitte nicht: {t}|Sonst schaut {n} heute Abend so 🥺',
      'Dein Plan für heute|1. Kaffee. 2. {t}. 3. Applaus.',
      'Heute Held oder Heldin sein?|{t} würde schon reichen. Umhang optional.',
      '{n} zählt auf dich|{t} macht sich leider nicht selbst. Wir haben es versucht.',
    ],
    straight: [
      'Heute zählt: {t}|Plan jetzt fix ein, wann du es machst.',
      '!Vergiss heute bitte nicht: {t}|Sonst wird {n} enttäuscht sein.',
      '{n} verlässt sich auf dich|{t} muss heute sein.',
      'Keine Ausreden heute|{t}. Erledigt ist erledigt.',
      '!Wer macht es, wenn nicht du?|{t} bleibt sonst an {n} hängen.',
    ],
  },
  midday: {
    kind: [
      'Kurz durchatmen 🌿|Und dann vielleicht {t}? Danach ist der Nachmittag deiner.',
      'Halbzeit!|{t} ist noch offen. Heute klappt das noch gut.',
      '{n} freut sich bestimmt 💛|Wenn {t} heute noch erledigt ist.',
      'Kleine Mittagserinnerung|{t} wartet noch. Wann passt es dir heute?',
    ],
    cheeky: [
      '{t} ist noch da 👀|Sagt nichts. Schaut nur.',
      'Mittagspause? Verdient.|{t} hatte leider den ganzen Morgen Pause.',
      'Halbzeitstand: {t} führt 1:0|In der zweiten Hälfte drehst du das.',
      'Du scrollst gerade, gell?|Perfekter Moment, um {t} einzuplanen.',
      '!Psst, {n} muss es ja nicht erfahren 🤫|{t} ist noch offen. Mach es jetzt, und es bleibt unter uns.',
    ],
    straight: [
      'Noch offen: {t}|Der halbe Tag ist um. Wann machst du es?',
      '!{n} rechnet damit|{t} ist immer noch offen. Lass {n} heute nicht hängen.',
      'Jetzt oder heute Abend?|{t} geht nicht von selbst weg. Entscheide dich kurz.',
      '{t} ist wichtig|Darum melde ich mich. Heute noch, bitte.',
    ],
  },
  evening: {
    kind: [
      '~Fast geschafft 🌙|Nur noch {t}, dann ist Feierabend.',
      '{n} würde sich freuen 💛|{t} ist noch offen. Schaffst du es vor dem Sofa?',
      'Schenk dir einen ruhigen Morgen|{t} noch heute, und morgen startest du leicht.',
      'Noch ein kleiner Schritt|{t}, danach gehört der Abend dir.',
    ],
    cheeky: [
      'Das Sofa ruft. {t} auch.|{t} war zuerst da.',
      'Letzte Chance für heute 🌙|{t} und du. Kurz und schmerzlos.',
      '!Stell dir das Gesicht von {n} vor 😍|Wenn {t} heute noch erledigt ist. Und jetzt das andere Gesicht.',
      'Dein Ich von morgen hat angerufen|Es möchte, dass du {t} noch heute machst.',
      '!{n} sagt ja nichts …|Aber {t} ist noch offen. Und das 🥺 stellst du dir gerade selbst vor.',
      'Bonusrunde!|{t} jetzt, dann Füsse hoch mit gutem Gewissen.',
    ],
    straight: [
      '!{t} ist noch offen|Heute noch. Sonst ist {n} morgen enttäuscht, und das zu Recht.',
      'Der Tag ist fast vorbei|{t} fehlt noch. Mach es jetzt, dann ist Ruhe.',
      '!Du hast es in der Hand|Entweder du machst {t} jetzt, oder {n} ärgert sich morgen.',
      'Letzte Erinnerung für heute|{t}. Danach lasse ich dich in Ruhe.',
    ],
  },
  late: {
    kind: ['Passt {t} gerade nicht?|Kein Problem. Verschieb es oder frag, ob jemand hilft.', '{t} wartet schon ein paar Tage|Heute machen, verschieben oder abgeben? Alles ist gut.'],
    cheeky: ['{t} wohnt jetzt offiziell hier|Heute rauswerfen, verschieben oder jemandem abgeben?', 'Du und {t}, das ist kompliziert|Zeit für ein klärendes Gespräch: machen, verschieben oder abgeben?'],
    straight: ['{t} ist seit Tagen offen|Mach es heute, verschieb es oder gib es ab. Aber entscheide dich.', 'Seit Tagen offen: {t}|Such dir jetzt einen Termin dafür aus oder gib es ab.'],
  },
  done: {
    kind: ['Alles Wichtige erledigt 🎉|Schöner Abend, den hast du dir verdient.', 'Danke, das war stark 💛|Alles Wichtige ist gemacht. Geniess den Abend.'],
    cheeky: ['Sofa-Freigabe erteilt 🛋️|Alles Wichtige ist erledigt. Bitte sofort hinsetzen.', 'Nichts zu meckern|Alles Wichtige erledigt. Ich bin fast ein bisschen arbeitslos.', 'Stark! 💪|Alles Wichtige ist weg. Dein Ich von morgen klatscht.'],
    straight: ['Erledigt. Sauber.|Alles Wichtige ist gemacht. Feierabend.', 'Verlass auf dich 👍|Alles Wichtige ist heute erledigt.'],
  },
  normal: {
    kind: ['Guten Morgen ☀️|Heute steht an: {l}.', 'Dein Tag zu Hause|{l}. Eins nach dem anderen.'],
    cheeky: ['Heute im Programm 🎬|{l}. Eintritt frei.', 'Guten Morgen ☕|Heute auf der Karte: {l}.', 'Nichts Dramatisches heute|Nur: {l}.'],
    straight: ['Heute zu tun|{l}.', 'Dein Tag|{l}. Am besten früh erledigen.'],
  },
  shop: {
    kind: [
      'Auf dem Heimweg? 🛒|Auf der Liste: {l}. Ein kurzer Halt genügt.',
      '+Wer geht heute einkaufen? 🧺|Es fehlt: {l}. Tippe auf «Ich hole es», dann wissen es alle.',
      'Kleiner Umweg, volle Küche|Auf der Liste: {l}.',
    ],
    cheeky: [
      'Der Kühlschrank lässt grüssen 🧊|Er vermisst: {l}.',
      'Heute Abend gibt es … Luft?|Auf der Liste: {l}. Noch kannst du es retten.',
      '+Wer opfert sich? 🛒|Es fehlt: {l}. Wer zuerst «Ich hole es» tippt, hat gewonnen.',
      '!Stell dir {n} vor dem leeren Kühlschrank vor|Es fehlt: {l}. Rettest du den Abend?',
    ],
    straight: ['Einkauf offen 🛒|Es fehlt: {l}. Geh heute noch vorbei.', '!Sonst fehlt es heute Abend|{l}. {n} zählt darauf, dass jemand geht.', 'Nicht ohne Einkauf nach Hause|{l}.'],
  },
  shopMine: {
    kind: ['Denkst du daran? 🛒|Du wolltest mitbringen: {l}.', '+Dein Einkauf für heute|{l}. Alle freuen sich, wenn du damit heimkommst.'],
    cheeky: ['+Du hast es versprochen 😏|Mitbringen: {l}.', 'Mission Einkauf 🕵️|Dein Auftrag: {l}. Diese Nachricht zerstört sich nicht selbst.', '!Ohne dich fehlt heute etwas|{l}. {n} verlässt sich auf dich.'],
    straight: ['Du hast zugesagt 🛒|Bring heute mit: {l}.', '!{n} verlässt sich darauf|Du holst: {l}. Bitte nicht ohne nach Hause.'],
  },
};

const FR: Record<Kind, Pool> = {
  morning: {
    kind: [
      'Important aujourd’hui ☀️|{t}. Le mieux est de commencer par ça, et l’esprit est libre.',
      '{n} compte sur toi aujourd’hui 💛|Au programme : {t}. Tu vas y arriver.',
      'Bonjour ☕|Si tu ne fais qu’une chose aujourd’hui, que ce soit {t}.',
      'Tu sais déjà quand ?|Choisis un moment pour {t}. Ensuite, ça se fait presque tout seul.',
    ],
    cheeky: [
      '~Une seule tâche te sépare d’une soirée libre|{t}. Je n’en demande pas plus.',
      '{t} est déjà debout ☕|Et t’attend. Tranquillement. Pour l’instant.',
      '!N’oublie pas aujourd’hui : {t}|Sinon {n} fera cette tête ce soir 🥺',
      'Ton plan du jour|1. Café. 2. {t}. 3. Applaudissements.',
      '{n} compte sur toi|{t} ne se fera pas tout seul. On a essayé.',
    ],
    straight: [
      'Ce qui compte aujourd’hui : {t}|Décide maintenant à quel moment tu le fais.',
      '!N’oublie pas aujourd’hui : {t}|Sinon, gare à la déception de {n}.',
      '{n} compte sur toi|{t}, c’est pour aujourd’hui.',
      'Pas d’excuses aujourd’hui|{t}. Ce qui est fait est fait.',
    ],
  },
  midday: {
    kind: ['On respire 🌿|Et ensuite, peut-être {t} ? L’après-midi sera à toi.', 'Mi-temps !|Reste à faire : {t}. Tu as encore largement le temps.', 'Petit rappel de midi|{t} t’attend encore. Quand est-ce que ça t’arrange ?'],
    cheeky: [
      '{t} est toujours là 👀|Ne dit rien. Regarde, c’est tout.',
      'Pause de midi ? Méritée.|{t} a fait la pause toute la matinée.',
      'Score à la mi-temps : {t} mène 1:0|Tu vas renverser le match.',
      '!Chut, {n} n’a pas besoin de le savoir 🤫|Reste à faire : {t}. Si tu t’y mets maintenant, ça reste entre nous.',
    ],
    straight: ['À faire : {t}|La moitié de la journée est passée. Tu le fais quand ?', '!{n} y compte|Toujours à faire : {t}. Ne laisse pas tomber {n} aujourd’hui.', '{t}, c’est important|D’où ce rappel. Aujourd’hui, s’il te plaît.'],
  },
  evening: {
    kind: ['~Presque fini 🌙|Plus que {t}, et la soirée commence.', 'Ça ferait plaisir à {n} 💛|Reste à faire : {t}. Avant le canapé ?', 'Offre-toi un matin tranquille|{t} ce soir, et demain commence en douceur.'],
    cheeky: [
      'Le canapé t’appelle. {t} aussi.|{t} était là avant.',
      'Dernière chance pour aujourd’hui 🌙|{t} et toi. Vite fait, bien fait.',
      'Ton toi de demain a appelé|Il voudrait que tu fasses {t} ce soir.',
      '!{n} ne dit rien …|Mais il reste {t}. Et ce 🥺, c’est toi qui l’imagines.',
      'Tour bonus !|{t} maintenant, puis les pieds en l’air.',
    ],
    straight: ['!Toujours à faire : {t}|Encore aujourd’hui. Sinon, gare à la déception de {n} demain.', 'La journée est presque finie|Il manque {t}. Fais-le maintenant et c’est réglé.', 'Dernier rappel du jour|{t}. Après, je te laisse tranquille.'],
  },
  late: {
    kind: ['{t}, pas le bon moment ?|Pas de souci. Reporte ou demande un coup de main.', '{t} attend depuis quelques jours|Faire aujourd’hui, reporter ou confier ? Tout est permis.'],
    cheeky: ['{t} habite officiellement ici|On le fait aujourd’hui, on reporte ou on le confie ?', 'Toi et {t}, c’est compliqué|Il est temps d’en parler : faire, reporter ou confier ?'],
    straight: ['{t} traîne depuis des jours|Fais-le aujourd’hui, reporte ou confie-le. Mais décide-toi.'],
  },
  done: {
    kind: ['Tout l’important est fait 🎉|Belle soirée, tu l’as bien méritée.', 'Merci, bravo 💛|Tout l’important est fait. Profite de ta soirée.'],
    cheeky: ['Canapé autorisé 🛋️|Tout l’important est fait. Assieds-toi immédiatement.', 'Rien à redire|Tout l’important est fait. Je suis presque au chômage.'],
    straight: ['Fait. Propre.|Tout l’important est réglé. Bonne soirée.', 'On peut compter sur toi 👍|Tout l’important est fait aujourd’hui.'],
  },
  normal: {
    kind: ['Bonjour ☀️|Au programme aujourd’hui : {l}.', 'Ta journée à la maison|{l}. Une chose après l’autre.'],
    cheeky: ['Au programme aujourd’hui 🎬|{l}. Entrée libre.', 'Rien de dramatique aujourd’hui|Juste : {l}.'],
    straight: ['À faire aujourd’hui|{l}.', 'Ta journée|{l}. Le plus tôt sera le mieux.'],
  },
  shop: {
    kind: ['Sur le chemin du retour ? 🛒|Sur la liste : {l}. Un petit arrêt suffit.', '+Qui fait les courses ? 🧺|Il manque : {l}. Touche « Je m’en charge » et tout le monde le sait.'],
    cheeky: ['Le frigo te salue 🧊|Il lui manque : {l}.', 'Ce soir au menu : … de l’air ?|Sur la liste : {l}. Tu peux encore sauver le repas.', '!Imagine {n} devant le frigo vide|Il manque : {l}. Tu sauves la soirée ?'],
    straight: ['Courses à faire 🛒|Il manque : {l}. Passe au magasin aujourd’hui.', 'Ne rentre pas sans les courses|{l}.'],
  },
  shopMine: {
    kind: ['Tu y penses ? 🛒|Tu voulais ramener : {l}. Merci !', '+Tes courses du jour|{l}. Tout le monde sera ravi.'],
    cheeky: ['+Tu l’as promis 😏|À ramener : {l}.', 'Mission courses 🕵️|Ton ordre de mission : {l}. Ce message ne s’autodétruira pas.'],
    straight: ['Tu as dit oui 🛒|À ramener aujourd’hui : {l}.', '!{n} compte dessus|Tu ramènes : {l}. Ne rentre pas sans, s’il te plaît.'],
  },
};

const EN: Record<Kind, Pool> = {
  morning: {
    kind: [
      'Important today ☀️|{t}. Do it first and your mind is free.',
      '{n} is counting on you today 💛|{t} is up. You’ve got this.',
      'Good morning ☕|If you only do one thing today, make it {t}.',
      'Know when you’ll do it?|Pick a moment for {t}. After that it almost does itself.',
    ],
    cheeky: [
      '~One chore between you and a free evening|{t}. That’s all I ask today.',
      '{t} is already up ☕|And waiting for you. Calmly. For now.',
      '!Please don’t forget today: {t}|Or {n} will look at you like this tonight 🥺',
      'Your plan for today|1. Coffee. 2. {t}. 3. Applause.',
      '{n} is counting on you|{t} won’t do itself. We tried.',
    ],
    straight: [
      'What counts today: {t}|Decide now when you’ll do it.',
      '!Please don’t forget today: {t}|Otherwise {n} will be disappointed.',
      '{n} is relying on you|{t} has to happen today.',
      'No excuses today|{t}. Done is done.',
    ],
  },
  midday: {
    kind: ['Take a breath 🌿|And then maybe {t}? After that the afternoon is yours.', 'Half-time!|{t} is still open. Plenty of time today.', 'Little midday reminder|{t} is still waiting. When suits you today?'],
    cheeky: [
      '{t} is still here 👀|Not saying anything. Just looking.',
      'Lunch break? Well deserved.|{t} has been on a break all morning.',
      'Half-time score: {t} leads 1–0|You’ll turn this around.',
      '!Psst, {n} doesn’t need to know 🤫|{t} is still open. Do it now and it stays between us.',
    ],
    straight: ['Still open: {t}|Half the day is gone. When will you do it?', '!{n} is expecting it|{t} is still open. Don’t let {n} down today.', '{t} matters|That’s why I’m asking. Today, please.'],
  },
  evening: {
    kind: ['~Almost there 🌙|Just {t}, then you’re off duty.', '{n} would be happy 💛|{t} is still open. Can you fit it in before the sofa?', 'Give yourself a calm morning|{t} tonight, and tomorrow starts easy.'],
    cheeky: [
      'The sofa is calling. So is {t}.|{t} called first.',
      'Last chance today 🌙|You and {t}. Quick and painless.',
      'Tomorrow’s you just called|They’d like you to do {t} tonight.',
      '!{n} isn’t saying anything …|But {t} is still open. And that 🥺 is all in your head.',
      'Bonus round!|{t} now, then feet up with a clear conscience.',
    ],
    straight: ['!{t} is still open|Tonight, please. Otherwise {n} will be disappointed tomorrow, and rightly so.', 'The day is nearly over|{t} is still missing. Do it now and it’s settled.', 'Last reminder for today|{t}. After that I’ll leave you alone.'],
  },
  late: {
    kind: ['Not a good time for {t}?|No problem. Move it or ask someone to help.', '{t} has been waiting a few days|Do it today, move it or hand it over? All fine.'],
    cheeky: ['{t} officially lives here now|Kick it out today, move it or hand it over?', 'You and {t}: it’s complicated|Time for the talk: do it, move it or hand it over?'],
    straight: ['{t} has been open for days|Do it today, move it or hand it over. But decide.'],
  },
  done: {
    kind: ['Everything important is done 🎉|Enjoy the evening, you’ve earned it.', 'Thank you, well done 💛|Everything important is done. Enjoy your evening.'],
    cheeky: ['Sofa clearance granted 🛋️|Everything important is done. Please sit down immediately.', 'Nothing to complain about|Everything important is done. I’m practically unemployed.'],
    straight: ['Done. Clean.|Everything important is sorted. Evening off.', 'You can be relied on 👍|Everything important got done today.'],
  },
  normal: {
    kind: ['Good morning ☀️|On for today: {l}.', 'Your day at home|{l}. One thing at a time.'],
    cheeky: ['Now showing 🎬|{l}. Free entry.', 'Nothing dramatic today|Just: {l}.'],
    straight: ['To do today|{l}.', 'Your day|{l}. Best done early.'],
  },
  shop: {
    kind: ['On your way home? 🛒|On the list: {l}. A quick stop will do.', '+Who’s going shopping today? 🧺|Missing: {l}. Tap “I’ll get it” so everyone knows.'],
    cheeky: ['The fridge says hi 🧊|It misses: {l}.', 'Tonight’s menu: … air?|On the list: {l}. You can still save dinner.', '!Picture {n} in front of an empty fridge|Missing: {l}. Will you save the evening?'],
    straight: ['Shopping still open 🛒|Missing: {l}. Drop by the shop today.', 'Don’t go home without the shopping|{l}.'],
  },
  shopMine: {
    kind: ['Remember? 🛒|You wanted to bring: {l}. Thank you!', '+Your shopping for today|{l}. Everyone will be happy to see it.'],
    cheeky: ['+You promised 😏|Bring home: {l}.', 'Mission: shopping 🕵️|Your orders: {l}. This message will not self-destruct.'],
    straight: ['You said you would 🛒|Bring home today: {l}.', '!{n} is relying on it|You’re getting: {l}. Please don’t come home without it.'],
  },
};

const TEXTS: Record<ReminderLang, Record<Kind, Pool>> = { de: DE, fr: FR, en: EN };
const QUOTE: Record<ReminderLang, (s: string) => string> = { de: (s) => `«${s}»`, fr: (s) => `« ${s} »`, en: (s) => `“${s}”` };
const MORE: Record<ReminderLang, { and: string; more: (n: number) => string; also: (n: number) => string; shop: (l: string) => string }> = {
  de: { and: ' und ', more: (n) => `${n} mehr`, also: (n) => (n === 1 ? ' Dazu noch 1 weiteres.' : ` Dazu noch ${n} weitere.`), shop: (l) => ` 🛒 Einkauf: ${l}.` },
  fr: { and: ' et ', more: (n) => `${n} de plus`, also: (n) => (n === 1 ? ' Et 1 autre tâche.' : ` Et ${n} autres tâches.`), shop: (l) => ` 🛒 Courses : ${l}.` },
  en: { and: ' and ', more: (n) => `${n} more`, also: (n) => ` Plus ${n} more.`, shop: (l) => ` 🛒 Shopping: ${l}.` },
};

export function reminderTexts(lang: ReminderLang) {
  return TEXTS[lang];
}

// --- Regeln ----------------------------------------------------------------------------------------------------------

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
/** 0 = Sonntag */
const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Wie suggestPriority in lib/priority.ts (reminders.test.ts vergleicht beide). */
const MATTERS = ['pets', 'children', 'waste', 'planning'];
export function isImportant(t: Pick<ReminderTask, 'priority' | 'category' | 'repeat_unit' | 'repeat_every'>): boolean {
  if (t.priority === 1 || t.priority === 2 || t.priority === 3) return t.priority === 1;
  const rare = t.repeat_unit === 'year' || (t.repeat_unit === 'month' && t.repeat_every >= 2);
  return !rare && MATTERS.includes(t.category);
}

/** spec 35: Betrifft das Ämtli eine dieser Mitgliedschaften? Gemeinsame ohne Liste gelten für alle Erwachsenen. */
export function remindsAnyOf(
  t: { household_id: string; assignment: string; assignee_id: string | null; rotation_ids: string[] | null },
  me: { id: string; household_id: string; share_weight: number }[],
): boolean {
  return me.some((m) =>
    m.household_id !== t.household_id
      ? false
      : t.assignment === 'all'
        ? t.rotation_ids?.length
          ? t.rotation_ids.includes(m.id)
          : m.share_weight > 0
        : t.assignee_id === m.id,
  );
}

/** Ämtli ohne Person: Wichtiges geht an alle Erwachsenen, der Rest nur, wenn man allein zuständig ist. */
function concerns(t: ReminderTask, c: ReminderContext): boolean {
  if (remindsAnyOf(t, c.me)) return true;
  if (t.assignment === 'all' || t.assignee_id) return false;
  const m = c.me.find((x) => x.household_id === t.household_id);
  if (!m || m.share_weight <= 0) return false;
  return isImportant(t) || c.members.filter((x) => x.household_id === m.household_id && x.share_weight > 0).length === 1;
}

const isKid = (m: ReminderMember) => m.share_weight <= 0 || !!m.age_band;
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function joined(titles: string[], lang: ReminderLang, quote: boolean): string {
  const max = titles.length > 4 ? 3 : 4;
  const parts = titles.slice(0, max).map((x) => (quote ? QUOTE[lang](cut(x, 30)) : cut(x, 24)));
  if (titles.length > max) parts.push(MORE[lang].more(titles.length - max));
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + MORE[lang].and + parts[parts.length - 1];
}

/** Jeden Tag der nächste Spruch: wiederholt sich erst, wenn alle passenden dran waren. */
function pick(kind: Kind, date: string, c: ReminderContext, values: { t?: string; l?: string; n?: string | null; more?: number }): { title: string; body: string } {
  const kid = c.me.some(isKid);
  const tone: Tone = kid && c.tone === 'straight' ? 'cheeky' : c.tone;
  const pool = TEXTS[c.lang][kind][tone].filter((x) => (!/^\+|\{n\}/.test(x) || !!values.n) && !(kid && x.startsWith('!')) && !(values.more && x.startsWith('~')));
  const raw = pool[(dayNumber(date) + hash(`${c.me[0]?.id}:${kind}`)) % pool.length];
  const [title, body] = raw
    .replace(/^[!+~]/, '')
    .split('|')
    .map((x) => x.replace(/\{([tln])\}/g, (_, k: 't' | 'l' | 'n') => values[k] ?? ''));
  return { title, body };
}

/** Einkauf melden: was ich versprochen habe immer; sonst ab drei Sachen oder wenn etwas frisch dazukam. */
function shopping(date: string, c: ReminderContext): { kind: 'shop' | 'shopMine'; titles: string[] } | null {
  const mine = c.items.filter((i) => !i.online && c.me.some((m) => m.id === i.claimed_by)).map((i) => i.title);
  if (mine.length) return { kind: 'shopMine', titles: mine };
  if (c.me.every(isKid)) return null;
  const age = (i: ReminderItem) => dayNumber(date) - dayNumber(i.created_at.slice(0, 10));
  const open = c.items.filter((i) => !i.online && !i.claimed_by && c.me.some((m) => m.household_id === i.household_id) && age(i) <= 14);
  return open.length >= 3 || open.some((i) => age(i) <= 1) ? { kind: 'shop', titles: open.map((i) => i.title) } : null;
}

/**
 * Die Erinnerung für einen Tagesabschnitt, oder null, wenn es nichts zu sagen gibt.
 * Morgen: was heute ansteht. Mittag: nur Wichtiges (Prio 1), das noch offen ist. Abend: Wichtiges, Einkauf oder ein Lob.
 */
export function reminderFor(slot: Slot, date: string, c: ReminderContext): Reminder | null {
  if (c.me.length === 0) return null;
  if (c.me.every((m) => c.absences.some((a) => a.member_id === m.id && a.starts_on <= date && a.ends_on >= date))) return null;

  const mine = c.tasks.filter((t) => t.due_on && t.due_on <= date && concerns(t, c));
  const late = (t: ReminderTask) => dayNumber(date) - dayNumber(t.due_on!);
  // Älteste zuerst; nach drei Tagen Drängeln hilft nur noch ein Angebot, nach einer Woche Ruhe
  const important = mine.filter((t) => isImportant(t) && late(t) <= 2).sort((a, b) => a.due_on!.localeCompare(b.due_on!) || a.id.localeCompare(b.id));
  const stuck = mine.filter((t) => isImportant(t) && late(t) >= 3 && late(t) <= 7);
  const normal = mine.filter((t) => !isImportant(t) && late(t) <= 1);

  const weekday = weekdayOf(date);
  // Unter der Woche auf dem Heimweg, samstags am Morgen für den Wocheneinkauf, sonntags nie
  const shopNow = (slot === 'evening' && weekday >= 1 && weekday <= 5) || (slot === 'morning' && weekday === 6);
  const shop = shopNow ? shopping(date, c) : null;
  const shopText = shop ? joined(shop.titles, c.lang, false) : '';

  /** Am liebsten die Person, die das Ämtli eingetragen hat, sonst eine andere erwachsene Person im Haushalt. */
  const nameIn = (household: string, preferred?: string | null): string | null => {
    const adults = c.members.filter((m) => m.household_id === household && m.share_weight > 0 && !isKid(m) && !c.me.some((x) => x.id === m.id));
    return (adults.find((m) => m.id === preferred) ?? adults[0])?.display_name ?? null;
  };
  const about = (kind: Kind, t: ReminderTask, more: number): Reminder => {
    const m = pick(kind, date, c, { t: QUOTE[c.lang](cut(t.title, 40)), n: nameIn(t.household_id, t.created_by), more });
    const extra = (more > 0 ? MORE[c.lang].also(more) : '') + (shop ? MORE[c.lang].shop(shopText) : '');
    return { title: m.title, body: m.body + extra, data: { url: more > 0 ? '/' : `/task/${t.id}` } };
  };

  if (slot === 'midday') return important.length ? about('midday', important[0], important.length - 1) : null;
  if (important.length) return about(slot, important[0], important.length - 1 + (slot === 'morning' ? normal.length : 0));
  if (slot === 'morning') {
    if (stuck.length) return about('late', stuck[0], stuck.length - 1 + normal.length);
    if (normal.length) {
      const m = pick('normal', date, c, { l: joined(normal.map((t) => t.title), c.lang, true) });
      return { title: m.title, body: m.body + (shop ? MORE[c.lang].shop(shopText) : ''), data: { url: '/' } };
    }
  }
  if (shop) return { ...pick(shop.kind, date, c, { l: shopText, n: nameIn(c.me[0].household_id) }), data: { url: '/shopping' } };
  if (slot === 'evening' && c.importantDone > 0) return { ...pick('done', date, c, {}), data: { url: '/' } };
  return null;
}
