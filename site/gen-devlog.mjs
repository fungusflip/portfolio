// Kör från repots rot:  node site/gen-devlog.mjs
// Gör om assets/devlog/ÅÅÅÅ-MM.md till (1) en färdig sida assets/devlog/posts/ÅÅÅÅ-MM.html,
// (2) listan site/parts/devlog-list.html och (3) kör sedan gen-pages så att listan hamnar i båda startsidorna.
// Inga beroenden. Filer som börjar med _ (mallen) och inlägg med "draft: true" hoppas över.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Allt som kommer från en md-fil går genom esc() innan det hamnar i HTML.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// "2026-12" -> "December 2026"
export function monthLabel(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(month || '');
  if (!m || +m[2] < 1 || +m[2] > 12) return month || '';
  return `${MONTHS[+m[2] - 1]} ${m[1]}`;
}

// ---------- Frontmatter: title: text, projects: [a, b] eller en "- a"-lista ----------
export function parseFrontmatter(src) {
  const text = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  let listKey = null;
  for (const line of m[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) { meta[listKey].push(unquote(item[1])); continue; }
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, raw] = kv;
    const val = raw.trim();
    listKey = null;
    if (val === '') { meta[key] = []; listKey = key; }
    else if (val.startsWith('[') && val.endsWith(']')) meta[key] = val.slice(1, -1).split(',').map(unquote).filter(Boolean);
    else if (val === 'true' || val === 'false') meta[key] = val === 'true';
    else meta[key] = unquote(val);
  }
  return { meta, body: m[2] };
}
const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');

// ---------- Liten markdown: rubriker, stycken, listor, länkar, bilder, fet och kursiv ----------
// Rå HTML i md-filen släpps aldrig igenom: allt escapas först, sedan görs markdown om till taggar.
const safeUrl = (u) => /^(https?:|mailto:|#|\/|\.|[\w-]+\/|[\w-]+\.[\w]+$)/i.test(u) && !/^(javascript|data|vbscript):/i.test(u.trim());

export function inline(raw) {
  const codes = [];
  let s = esc(raw).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (all, alt, url) => safeUrl(url) ? `<img src="${url}" alt="${alt}" loading="lazy">` : all);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, t, url) => {
    if (!safeUrl(url)) return all;
    const ext = /^https?:/i.test(url);
    return `<a href="${url}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}${ext ? '<span class="visually-hidden"> (opens in a new tab)</span>' : ''}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\*)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

export function mdToHtml(md) {
  const out = [];
  let para = [], list = null; // list = { tag, items }
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    let m;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line))) {
      flushPara(); flushList();
      const n = Math.max(2, m[1].length); // sidans egen rubrik är h1, så brödtexten börjar på h2
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
    } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
      flushPara();
      if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
      list.items.push(m[1]);
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      flushPara();
      if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
      list.items.push(m[1]);
    } else { flushList(); para.push(line.trim()); }
  }
  flushPara(); flushList();
  return out.join('\n');
}

// ---------- Inlägg ----------
// Läser alla md-filer i mappen och ger { posts (nyast först, utan utkast), problems }.
export function loadPosts(dir) {
  const posts = [], problems = [];
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_'))) {
    const slug = file.replace(/\.md$/, '');
    const { meta, body } = parseFrontmatter(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (meta.draft === true) continue;
    const month = meta.month || slug;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) { problems.push(`${file}: month ska vara ÅÅÅÅ-MM`); continue; }
    if (!meta.title) { problems.push(`${file}: title saknas`); continue; }
    posts.push({ slug, month, title: meta.title, summary: meta.summary || '', projects: Array.isArray(meta.projects) ? meta.projects : [], body });
  }
  posts.sort((a, b) => b.month.localeCompare(a.month) || b.slug.localeCompare(a.slug));
  return { posts, problems };
}

// Ett listkort. {{ROOT}} blir ../ på den fristående sidan och tomt i index.html (gen-pages byter).
export function listHtml(posts) {
  if (!posts.length) return '          <li class="devlog-empty">The first post is coming soon.</li>';
  return posts.map(p => {
    const tags = p.projects.length ? `\n              <ul class="tags tags-sm" aria-label="Projects this month">${p.projects.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    return `          <li class="devlog-item reveal" data-post="${esc(p.slug)}">
            <article>
              <p class="card-cat">${esc(monthLabel(p.month))}</p>
              <h3 class="card-title">${esc(p.title)}</h3>${p.summary ? `\n              <p class="devlog-summary">${esc(p.summary)}</p>` : ''}${tags}
              <a class="btn btn-ghost devlog-read" href="{{ROOT}}assets/devlog/posts/${esc(p.slug)}.html">Read post<span class="visually-hidden">: ${esc(p.title)}</span></a>
            </article>
          </li>`;
  }).join('\n');
}

// Hela sidan (funkar utan JS). <base> gör att assets/... i texten stämmer både här och i dialogen.
export function pageHtml(p) {
  const tags = p.projects.length ? `<ul class="tags tags-sm" aria-label="Projects this month">${p.projects.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <base href="../../../">
  <title>${esc(p.title)} | Devlog | Filip Renemark</title>
  <meta name="description" content="${esc(p.summary)}">
  <link rel="stylesheet" href="site/css/site.css">
</head>
<body class="site-root devlog-page">
  <main class="wrap devlog-post">
    <p><a href="site/index.html#devlog">&larr; All devlog posts</a></p>
    <p class="eyebrow">${esc(monthLabel(p.month))}</p>
    <h1 class="display">${esc(p.title)}</h1>
    ${tags}
    <div id="postBody" class="dlg-body devlog-body">
${mdToHtml(p.body)}
    </div>
  </main>
</body>
</html>
`;
}

// ---------- Körning ----------
function main() {
  const dir = 'assets/devlog', outDir = path.join(dir, 'posts');
  const { posts, problems } = loadPosts(dir);
  problems.forEach(p => console.error('FEL:', p));
  fs.mkdirSync(outDir, { recursive: true });
  const keep = new Set(posts.map(p => p.slug + '.html'));
  for (const f of fs.readdirSync(outDir)) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(outDir, f)); // utkast och borttagna inlägg
  for (const p of posts) fs.writeFileSync(path.join(outDir, p.slug + '.html'), pageHtml(p));
  fs.writeFileSync('site/parts/devlog-list.html', listHtml(posts) + '\n');
  console.log(posts.length, 'inlägg publicerade');
  if (problems.length) process.exit(1);
  return import('./gen-pages.mjs');
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
