// Kör från repots rot:  node site/gen-pages.mjs
// Webbplatsens sektioner (Work ... Contact), sidfot och projektdialog finns bara på ETT
// ställe (site/parts/*.html). Skriptet kopierar in dem mellan markörerna i både
// site/index.html (fristående sida) och index.html (3D-startsidan med webbplatsen under).
// {{DEVLOG_LIST}} fylls från site/parts/devlog-list.html (skrivs av node site/gen-devlog.mjs).
// {{ROOT}} blir ../ på den fristående sidan och tomt i index.html (länkar till assets/devlog/...).
// {{DRIVE}} blir ../index.html på den fristående sidan och #top i index.html (där JS startar spelet).
import fs from 'fs';

const devlogFile = 'site/parts/devlog-list.html';
const devlogList = fs.existsSync(devlogFile) ? fs.readFileSync(devlogFile, 'utf8').trimEnd()
  : '          <li class="devlog-empty">The first post is coming soon.</li>';
const parts = {
  sections: fs.readFileSync('site/parts/sections.html', 'utf8').replace('{{DEVLOG_LIST}}', () => devlogList).trimEnd(),
  footer: fs.readFileSync('site/parts/footer.html', 'utf8').trimEnd(),
};
const targets = [
  { file: 'site/index.html', drive: '../index.html', root: '../' },
  { file: 'index.html', drive: '#top', root: '' },
];
for (const { file, drive, root } of targets) {
  let html = fs.readFileSync(file, 'utf8');
  for (const [name, body] of Object.entries(parts)) {
    const re = new RegExp(`(<!-- @${name}[^>]*-->)[\\s\\S]*?(<!-- @/${name} -->)`);
    if (!re.test(html)) { console.error(`Markör @${name} saknas i ${file}`); process.exit(1); }
    html = html.replace(re, (_, a, b) => `${a}\n${body.replaceAll('{{DRIVE}}', drive).replaceAll('{{ROOT}}', root)}\n${b}`);
  }
  fs.writeFileSync(file, html);
  console.log('Uppdaterade', file);
}
