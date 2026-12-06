// Wandelt die FAQ-Dateien (claude/support/faq.md, faq-fr.md, faq-en.md) in SQL-Einträge für public.support_faq um.
// Aufruf: node scripts/faq-to-sql.js de=faq.md fr=faq-fr.md en=faq-en.md  > ausgabe.sql
// "Knopf:" bleibt in allen Sprachen der deutsche Schlüssel (die App übersetzt die Beschriftung).
const fs = require('fs');
const q = (s) => (s == null || s === '' ? 'null' : `'${s.replace(/'/g, "''")}'`);
const rows = [];
const counts = [];
for (const arg of process.argv.slice(2)) {
  const [lang, file] = arg.includes('=') ? arg.split('=') : ['de', arg];
  const src = fs.readFileSync(file, 'utf8').split('\n');
  let section = '';
  let n = 0;
  for (const line of src) {
    const h = line.match(/^## (.+)$/);
    if (h) { section = h[1].trim(); continue; }
    const m = line.match(/^(\d+)\. \*\*(.+?)\*\* · (.*)$/);
    if (!m) continue;
    const parts = m[3].split(' · ');
    const keywords = parts[0].trim();
    let answer = (parts[1] || '').trim();
    const knopf = (parts[2] || '').replace(/^Knopf:\s*/, '').trim();
    // spec 17 V8: "Punkte" gibt es nicht mehr, nur XP
    if (lang === 'de') answer = answer.replace(/die vollen Punkte/g, 'die vollen XP').replace(/die Punkte/g, 'die XP');
    rows.push(`(${q(lang)}, ${Number(m[1])}, ${q(section)}, ${q(m[2].trim())}, ${q(keywords)}, ${q(answer)}, ${q(knopf || null)})`);
    n++;
  }
  counts.push(`${lang}: ${n}`);
}
console.log('-- Erzeugt aus claude/support/faq*.md mit scripts/faq-to-sql.js');
console.log('insert into public.support_faq (lang, nr, section, question, keywords, answer, button) values');
console.log(rows.join(',\n'));
console.log('on conflict (lang, nr) do update set section = excluded.section, question = excluded.question, keywords = excluded.keywords,');
console.log('  answer = excluded.answer, button = excluded.button;');
console.error(counts.join(', ') + ' Fragen');
