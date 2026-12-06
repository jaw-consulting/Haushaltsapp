// Wandelt claude/support/faq.md in SQL-Einträge für public.support_faq um.
// Aufruf: node scripts/faq-to-sql.js <faq.md>  > supabase/seed/faq.sql
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').split('\n');
const q = (s) => (s == null || s === '' ? 'null' : `'${s.replace(/'/g, "''")}'`);
let section = '';
const rows = [];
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
  answer = answer.replace(/die vollen Punkte/g, 'die vollen XP').replace(/die Punkte/g, 'die XP');
  rows.push(`(${Number(m[1])}, ${q(section)}, ${q(m[2].trim())}, ${q(keywords)}, ${q(answer)}, ${q(knopf || null)})`);
}
console.log('-- Erzeugt aus claude/support/faq.md mit scripts/faq-to-sql.js');
console.log('insert into public.support_faq (nr, section, question, keywords, answer, button) values');
console.log(rows.join(',\n'));
console.log('on conflict (lang, nr) do update set section = excluded.section, question = excluded.question, keywords = excluded.keywords,');
console.log('  answer = excluded.answer, button = excluded.button;');
console.error(rows.length + ' Fragen');
