// Kör från vilken mapp som helst:  node site/gen-pages.mjs
// Webbplatsens sektioner (Work ... Contact), sidfot och projektdialog finns bara på ETT
// ställe (site/parts/*.html). Skriptet kopierar in dem mellan markörerna i både
// site/index.html (fristående sida) och index.html (3D-startsidan med webbplatsen under).
// {{DEVLOG_LIST}} fylls från site/parts/devlog-list.html (skrivs av node site/gen-devlog.mjs).
// {{ROOT}} blir ../ på den fristående sidan och tomt i index.html (länkar till assets/devlog/...).
// {{DRIVE}} blir ../index.html på den fristående sidan och #top i index.html (där JS startar spelet).
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const TARGETS = [
  { file: 'site/index.html', drive: '../index.html', root: '../' },
  { file: 'index.html', drive: '#top', root: '' },
];

// Läser delarna (relativt till root) och ger { sections, footer } med {{DEVLOG_LIST}} ifylld.
export function loadParts(root) {
  const devlogFile = path.join(root, 'site/parts/devlog-list.html');
  const devlogList = fs.existsSync(devlogFile) ? fs.readFileSync(devlogFile, 'utf8').trimEnd()
    : '          <li class="devlog-empty">The first post is coming soon.</li>';
  return {
    sections: fs.readFileSync(path.join(root, 'site/parts/sections.html'), 'utf8').replace('{{DEVLOG_LIST}}', () => devlogList).trimEnd(),
    footer: fs.readFileSync(path.join(root, 'site/parts/footer.html'), 'utf8').trimEnd(),
  };
}

// Fyller in delarna i en sidas html mellan markörerna. Kastar fel om en markör saknas.
export function applyParts(html, parts, { drive, root }, label = 'sidan') {
  for (const [name, body] of Object.entries(parts)) {
    const re = new RegExp(`(<!-- @${name}[^>]*-->)[\\s\\S]*?(<!-- @/${name} -->)`);
    if (!re.test(html)) throw new Error(`Markör @${name} saknas i ${label}`);
    html = html.replace(re, (_, a, b) => `${a}\n${body.replaceAll('{{DRIVE}}', drive).replaceAll('{{ROOT}}', root)}\n${b}`);
  }
  return html;
}

export function run(root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const parts = loadParts(root);
  for (const t of TARGETS) {
    const file = path.join(root, t.file);
    try { fs.writeFileSync(file, applyParts(fs.readFileSync(file, 'utf8'), parts, t, t.file)); }
    catch (e) { console.error(e.message); process.exit(1); }
    console.log('Uppdaterade', t.file);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
