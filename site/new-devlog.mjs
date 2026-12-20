// Kör: node site/new-devlog.mjs [ÅÅÅÅ-MM]   (från vilken mapp som helst)
// Skapar nästa månads inlägg från mallen assets/devlog/_template.md, med month och title ifyllda.
// Utan argument: månaden efter det senaste inlägget (utkast räknas med), eller denna månad om det inte finns något.
// Skriver aldrig över en befintlig fil. Nya inlägg är utkast (draft: true) tills du tar bort raden.
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { monthLabel } from './gen-devlog.mjs';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// Månaden efter den sista i listan av ÅÅÅÅ-MM (eller `now` om listan är tom).
export function nextMonth(slugs, now = new Date()) {
  const last = slugs.filter(s => MONTH_RE.test(s)).sort().pop();
  const [y, m] = last ? last.split('-').map(Number) : [now.getFullYear(), now.getMonth()];
  const t = new Date(Date.UTC(y, m, 1)); // m är 1-baserad här, så detta blir månaden efter
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Skapar filen och ger sökvägen. Kastar fel om månaden är ogiltig, mallen saknas eller filen redan finns.
export function createPost(dir, month) {
  if (!MONTH_RE.test(month)) throw new Error(`"${month}" är inte en månad. Skriv ÅÅÅÅ-MM, till exempel 2027-01.`);
  const target = path.join(dir, `${month}.md`);
  if (fs.existsSync(target)) throw new Error(`${target} finns redan. Jag skriver inte över den.`);
  const tpl = fs.readFileSync(path.join(dir, '_template.md'), 'utf8').replace(/\r\n?/g, '\n');
  const text = tpl
    .replace(/^title:.*$/m, `title: ${monthLabel(month)} [fill in a title]`)
    .replace(/^month:.*$/m, `month: ${month}`);
  fs.writeFileSync(target, text);
  return target;
}

function main() {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'devlog');
  const slugs = fs.readdirSync(dir).filter(f => /\.md$/.test(f) && !f.startsWith('_')).map(f => f.replace(/\.md$/, ''));
  try {
    const month = process.argv[2] || nextMonth(slugs);
    const file = createPost(dir, month);
    console.log('Skapade', file);
    console.log('Obs: inlägget är ett utkast (draft: true) och syns inte på sidan förrän du tar bort den raden.');
    console.log('Fyll i, ta bort draft-raden och kör sedan: node site/gen-devlog.mjs');
  } catch (e) {
    console.error('FEL:', e.message);
    process.exit(1);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
