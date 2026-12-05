// Auftrag 16: Übersetzungen (scripts/i18n/*.tsv: Deutsch<TAB>Französisch<TAB>Englisch) -> src/i18n/fr.ts und en.ts.
// Prüft Platzhalter {0} … und listet Texte ohne Übersetzung. Ablauf: node scripts/i18n-extract.js && node scripts/i18n-build.js
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'i18n');
const fr = {}, en = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.tsv')).sort()) {
  for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const [de, f1, e1] = line.split('\t');
    if (f1 === undefined || e1 === undefined) { console.error('Zeile kaputt', f, line); process.exitCode = 1; continue; }
    fr[de] = f1; en[de] = e1;
  }
}
// HTML-Vorlagen (PDF-Export): nur die Wörter darin ersetzen
const html = {
  fr: [['lang="de-CH"', 'lang="fr-CH"'], ['lang="de"', 'lang="fr"'], ['Keine Einträge', 'Aucune entrée'], ['Export vom', 'Export du'], ['Monatsabschluss', 'Bouclement du mois'], ['Haushaltskasse', 'Caisse du ménage'], ['Bilanz pro Person', 'Bilan par personne'], ['<th>Person</th>', '<th>Personne</th>'], ['Eingezahlt', 'Versé'], ['Bezahlt von', 'Payé par'], ['Bezahlt', 'Payé'], ['Anteil', 'Part'], ['Saldo', 'Solde'], ['Stand', 'État'], ['Ausgleich ausserhalb der App (TWINT, Überweisung)', 'Équilibrage en dehors de l’app (TWINT, virement)'], ['Ausgleich', 'Équilibrage'], ['Ausgaben nach Kategorie', 'Dépenses par catégorie'], ['Alle Ausgaben', 'Toutes les dépenses'], ['Datum', 'Date'], ['<th>Was</th>', '<th>Quoi</th>'], ['Kategorie', 'Catégorie'], ['Betrag', 'Montant'], ['Nur von Hand erfasst.', 'Saisi à la main uniquement.']],
  en: [['lang="de-CH"', 'lang="en"'], ['lang="de"', 'lang="en"'], ['Keine Einträge', 'No entries'], ['Export vom', 'Exported on'], ['Monatsabschluss', 'Month-end'], ['Haushaltskasse', 'Household fund'], ['Bilanz pro Person', 'Balance per person'], ['<th>Person</th>', '<th>Person</th>'], ['Eingezahlt', 'Deposited'], ['Bezahlt von', 'Paid by'], ['Bezahlt', 'Paid'], ['Anteil', 'Share'], ['Saldo', 'Balance'], ['Stand', 'Status'], ['Ausgleich ausserhalb der App (TWINT, Überweisung)', 'Settle up outside the app (TWINT, bank transfer)'], ['Ausgleich', 'Settle up'], ['Ausgaben nach Kategorie', 'Expenses by category'], ['Alle Ausgaben', 'All expenses'], ['Datum', 'Date'], ['<th>Was</th>', '<th>What</th>'], ['Kategorie', 'Category'], ['Betrag', 'Amount'], ['Nur von Hand erfasst.', 'Entered by hand only.']],
};
const keys = Object.keys(JSON.parse(fs.readFileSync('/tmp/i18n-keys.json', 'utf8')));
const de = fs.readFileSync(path.join(__dirname, '..', 'src/i18n/de-CH.ts'), 'utf8').match(/: '([^']+)'/g).map((x) => x.slice(3, -1));
const lib = [...fs.readFileSync(path.join(__dirname, '..', 'src/lib/library-data.ts'), 'utf8').matchAll(/title: '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
const all = [...new Set([...keys, ...de, ...lib])];
const missing = [];
for (const k of all) {
  if (k.includes('<')) { for (const l of ['fr', 'en']) { let s = k; for (const [a, b] of html[l]) s = s.split(a).join(b); (l === 'fr' ? fr : en)[k] = s; } continue; }
  if (!(k in fr)) missing.push(k);
}
const ph = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
for (const [k, v] of Object.entries(fr)) if (ph(k) !== ph(v) || ph(k) !== ph(en[k])) { console.error('Platzhalter passen nicht:', k); process.exitCode = 1; }
const out = (name, d, doc) => `/** ${doc} Schlüssel = deutscher Text. Erzeugt mit scripts/i18n-build.js aus scripts/i18n/*.tsv. */\nexport const ${name}: Record<string, string> = ${JSON.stringify(d, null, 1)};\n`;
const used = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => all.includes(k)));
fs.writeFileSync(path.join(__dirname, '..', 'src/i18n/fr.ts'), out('fr', used(fr), 'Français (Suisse romande).'));
fs.writeFileSync(path.join(__dirname, '..', 'src/i18n/en.ts'), out('en', used(en), 'English.'));
console.log('Texte', all.length, 'übersetzt', Object.keys(used(fr)).length, 'ohne Übersetzung', missing.length);
if (missing.length) console.log(missing.map((m) => '  ' + JSON.stringify(m)).join('\n'));
