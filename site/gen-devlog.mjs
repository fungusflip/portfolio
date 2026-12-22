// Kör: node site/gen-devlog.mjs   (funkar från vilken mapp som helst, repots rot hittas via skriptets egen plats)
// Gör om assets/devlog/ÅÅÅÅ-MM.md till (1) en färdig helskärmssida assets/devlog/posts/ÅÅÅÅ-MM.html,
// (2) listan site/parts/devlog-list.html och (3) kör sedan gen-pages så att listan hamnar i båda startsidorna.
// Inga beroenden. Filer som börjar med _ (mallen) och inlägg med "draft: true" hoppas över.
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const SITE = 'https://filip.renemark.se';
const DEFAULT_OG_IMAGE = `${SITE}/assets/images/preview.jpg?v=3`;

// Allt som kommer från en md-fil går genom esc() innan det hamnar i HTML.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// "2026-12" -> "December 2026"
export function monthLabel(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(month || '');
  if (!m || +m[2] < 1 || +m[2] > 12) return month || '';
  return `${MONTHS[+m[2] - 1]} ${m[1]}`;
}

// ---------- Frontmatter ----------
// Bara "projects" är en lista (inline [a, b] eller "- a"-rader). Alla andra nycklar är vanlig text,
// så "title: [fill in]" förblir text. Tål BOM, CRLF, citattecken med komma i och avslutande "# kommentar".
const LIST_KEYS = new Set(['projects']);

// Ett värde utan lista: "citerat" eller okciterat, avslutande " # kommentar" tas bort.
function parseScalar(raw) {
  const v = raw.trim();
  const q = v[0];
  if (q === '"' || q === "'") {
    for (let i = 1; i < v.length; i++) {
      if (q === '"' && v[i] === '\\') { i++; continue; }
      if (q === "'" && v[i] === "'" && v[i + 1] === "'") { i++; continue; }
      if (v[i] === q) {
        const inner = v.slice(1, i);
        return q === '"' ? inner.replace(/\\(["\\])/g, '$1') : inner.replace(/''/g, "'");
      }
    }
  }
  return v.replace(/\s+#.*$/, '').trim();
}

// "[a, "b, c", d]  # kommentar" -> ['a', 'b, c', 'd'], eller null om värdet inte är en hel hakparentes-lista.
function parseInlineList(val) {
  if (val[0] !== '[') return null;
  const items = [];
  let cur = '', q = null;
  for (let i = 1; i < val.length; i++) {
    const ch = val[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if ((ch === '"' || ch === "'") && cur.trim() === '') { q = ch; cur += ch; continue; } // citat öppnas bara i början av ett element
    if (ch === ',') { items.push(cur); cur = ''; continue; }
    if (ch === ']') { items.push(cur); return items.map(parseScalar).filter(Boolean); }
    cur += ch;
  }
  return null;
}

export function parseFrontmatter(src) {
  const text = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)([\s\S]*)$/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  let listKey = null;
  for (const line of (m[1] || '').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) { meta[listKey].push(parseScalar(item[1])); continue; }
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, raw] = kv;
    const val = raw.trim();
    listKey = null;
    if (LIST_KEYS.has(key)) {
      const inline = parseInlineList(val);
      if (inline) meta[key] = inline;
      else if (parseScalar(val) === '') { meta[key] = []; listKey = key; }
      else meta[key] = [parseScalar(val)]; // "projects: Ett projekt" utan hakparenteser
    } else meta[key] = parseScalar(val);
  }
  meta.draft = /^(true|yes)$/i.test(String(meta.draft ?? '')); // true/yes, med eller utan citattecken, vilken skiftläge som helst
  return { meta, body: m[2] };
}

// ---------- Liten markdown ----------
// Rubriker, stycken, listor (nästlade), kodblock, citat, enkla tabeller, länkar, bilder, video, fet och kursiv.
// Rå HTML i md-filen släpps aldrig igenom: allt escapas först, sedan görs markdown om till taggar.
// HTML-kommentarer <!-- ... --> tas bort (mallen använder dem för tips).

// En URL är ok om den är relativ, ett ankare, http(s) eller mailto. Aldrig javascript:, data:, //värd eller \\värd.
export function safeUrl(u) {
  // Styrtecken (C0/C1), nollbredd och blanksteg tas bort först: webbläsare ignorerar dem i schemat ("java\tscript:").
  const t = String(u).replace(/[\u0000-\u0020\u007f-\u009f\u200b-\u200f\ufeff]/g, '');
  if (!t || /^[/\\]{2}/.test(t) || /^[/\\][/\\]/.test(t)) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return /^(https?:|mailto:)/i.test(t);
  return true;
}
// En nivå parenteser tillåts i URL:en, t.ex. Foo_(bar).png
// Valfri titel efter URL:en: [text](url "titel"). Texten är redan escapad, så citattecknen är &quot;.
const URL_RE = '((?:[^()\\s]|\\([^()\\s]*\\))+)(?:\\s+&quot;((?:(?!&quot;).)*)&quot;)?';
const VIDEO_RE = /\.(mp4|webm)(?:[?#].*)?$/i;

const titleAttr = (t) => (t ? ` title="${t}"` : '');
const mediaHtml = (alt, url, title) => VIDEO_RE.test(url)
  ? `<video controls muted playsinline preload="metadata" src="${url}" aria-label="${alt}"${titleAttr(title)}></video>`
  : `<img src="${url}" alt="${alt}"${titleAttr(title)} loading="lazy">`;

// anchorBase: sidans egen sökväg, så att "#ankare" i texten inte pekar på <base> (repots rot).
export function inline(raw, opts = {}) {
  const codes = [];
  let s = esc(raw).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(new RegExp(`!\\[([^\\]]*)\\]\\(${URL_RE}\\)`, 'g'), (all, alt, url, title) => safeUrl(url) ? mediaHtml(alt, url, title) : all);
  s = s.replace(new RegExp(`\\[([^\\]]+)\\]\\(${URL_RE}\\)`, 'g'), (all, t, url, title) => {
    if (!safeUrl(url)) return all;
    const ext = /^https?:/i.test(url);
    const href = url.startsWith('#') && opts.anchorBase ? opts.anchorBase + url : url;
    return `<a href="${href}"${titleAttr(title)}${ext ? ' target="_blank" rel="noopener"' : ''}>${t}${ext ? '<span class="visually-hidden"> (opens in a new tab)</span>' : ''}</a>`;
  });
  s = s.replace(/\*\*((?:[^*]|\*(?!\*))+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\*)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// Rubrikens id: små bokstäver, siffror och bindestreck. Unikt per sida.
function headingId(text, used) {
  const base = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
  let id = base, n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}
const plain = (s) => s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '');

const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$|^\s*\|\s*:?-+:?\s*\|?\s*$/;
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim());

// Nästlade listor: items = [{ indent, tag, text }] i radordning.
function renderList(items, opts) {
  let i = 0;
  const level = (indent) => {
    const tag = items[i].tag;
    let html = `<${tag}>`;
    while (i < items.length && items[i].indent >= indent && !(items[i].indent === indent && items[i].tag !== tag)) {
      const cur = items[i++];
      let li = inline(cur.text, opts);
      if (i < items.length && items[i].indent > cur.indent) li += level(items[i].indent);
      html += `<li>${li}</li>`;
    }
    return `${html}</${tag}>`;
  };
  let out = '';
  while (i < items.length) out += level(items[i].indent);
  return out;
}

// Ger { html, headings } där headings = [{ level, text, id }] i ordning.
export function renderMarkdown(md, opts = {}) {
  const track = opts.headings !== false;
  const headings = [], used = new Set();
  const out = [];
  let prevLevel = 1; // sidans egen rubrik är h1
  let para = [], list = null;
  const flushPara = () => {
    if (!para.length) return;
    // Valfri storlek efter bilden: ![alt](url){.wide} | {.small} | {.half}. Utan klass är figuren läsbredd.
    let text = para.join(' '), figClass = '';
    const cm = /\s*\{\.([a-z-]+)\}$/.exec(text);
    if (cm && /^!\[/.test(text)) { figClass = cm[1]; text = text.slice(0, cm.index); }
    const html = inline(text, opts);
    // Ett stycke som bara är en bild eller video blir en figur med alt-texten som bildtext.
    const fig = /^<(?:img|video) [^>]*?(?:alt|aria-label)="([^"]*)"[^>]*>(?:<\/video>)?$/.exec(html);
    out.push(fig ? `<figure${figClass ? ` class="${figClass}"` : ''}>${html}${fig[1] ? `<figcaption>${fig[1]}</figcaption>` : ''}</figure>` : `<p>${html}</p>`);
    para = [];
  };
  const flushList = () => { if (list) { out.push(renderList(list, opts)); list = null; } };
  const flush = () => { flushPara(); flushList(); };

  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  let inComment = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i], m;
    // Kodstaket först: allt inuti är ren text, ingen markdown och inga kommentarer.
    if ((m = /^\s*(```+|~~~+)\s*([\w+-]*)/.exec(line)) && !inComment) {
      flush();
      const fence = m[1][0].repeat(m[1].length), lang = m[2];
      const code = [];
      for (i++; i < lines.length && !new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`).test(lines[i]); i++) code.push(lines[i]);
      out.push(`<pre tabindex="0"><code${lang ? ` class="language-${lang}"` : ''}>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    // ::compare gif=... lit=... unlit=... wire=... | bildtext  ->  en GIF som loopar, och med JS tre knappar (Lit/Unlit/Wireframe).
    if ((m = /^::compare\s+(.*)$/.exec(line)) && !inComment) {
      flush();
      const [attrs, cap = ''] = m[1].split(/\s+\|\s+/);
      const a = Object.fromEntries([...attrs.matchAll(/(\w+)=(\S+)/g)].map(x => [x[1], esc(x[2])]));
      const c = esc(cap.trim());
      out.push(`<figure class="wide compare" data-compare data-lit="${a.lit}" data-unlit="${a.unlit}" data-wire="${a.wire}" data-gif="${a.gif}">
<picture><source media="(prefers-reduced-motion: reduce)" srcset="${a.lit}"><img src="${a.gif}" alt="${c}" width="1600" height="900" loading="lazy"></picture>
<figcaption>${c}</figcaption>
</figure>`);
      continue;
    }
    // ::more Rubrik ... ::end  ->  en hopfällbar <details> för den som vill veta mer. Innehållet är vanlig markdown.
    if ((m = /^::more\s+(.+)$/.exec(line)) && !inComment) {
      flush();
      const inner = [];
      for (i++; i < lines.length && !/^::end\s*$/.test(lines[i]); i++) inner.push(lines[i]);
      out.push(`<details class="more"><summary>${inline(m[1].trim(), opts)}</summary>${renderMarkdown(inner.join('\n'), { ...opts, headings: false }).html}</details>`);
      continue;
    }
    // HTML-kommentarer: hela eller delar av rader, även över flera rader.
    if (inComment) {
      const end = line.indexOf('-->');
      if (end < 0) continue;
      inComment = false; line = line.slice(end + 3);
    }
    line = line.replace(/<!--.*?-->/g, '');
    const open = line.indexOf('<!--');
    if (open >= 0) { inComment = true; line = line.slice(0, open); }

    if (!line.trim()) {
      flushPara();
      // En tom rad mellan två punkter hör fortfarande till samma lista.
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (!(list && j < lines.length && /^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[j]))) flushList();
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) { flush(); out.push('<hr>'); continue; }
    if ((m = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(line))) { // bara ett avslutande " ##" tas bort, så "C#" i slutet överlever
      flush();
      // Brödtexten börjar på h2, går bara till h3 (#### blir h3) och hoppar aldrig över en nivå.
      const n = Math.min(Math.max(2, Math.min(3, m[1].length)), prevLevel + 1);
      prevLevel = n;
      if (!track) { out.push(`<p><strong>${inline(m[2], opts)}</strong></p>`); continue; } // rubrik i citat blir fet text
      const id = headingId(plain(m[2]), used);
      headings.push({ level: n, text: plain(m[2]), id });
      out.push(`<h${n} id="${id}">${inline(m[2], opts)}</h${n}>`);
    } else if (/^\s*>/.test(line)) {
      flush();
      const quote = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ''));
      i--;
      out.push(`<blockquote>${renderMarkdown(quote.join('\n'), { ...opts, headings: false }).html}</blockquote>`);
    } else if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('|')) {
      flush();
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]).map(c => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : ''));
      const cell = (tag, c, k) => `<${tag}${tag === 'th' ? ' scope="col"' : ''}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(c, opts)}</${tag}>`;
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(splitRow(lines[i]));
      i--;
      out.push(`<div class="devlog-table" tabindex="0"><table><thead><tr>${head.map((c, k) => cell('th', c, k)).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${head.map((_, k) => cell('td', r[k] ?? '', k)).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(line))) {
      flushPara();
      (list ||= []).push({ indent: m[1].replace(/\t/g, '    ').length, tag: 'ul', text: m[2] });
    } else if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(line))) {
      flushPara();
      (list ||= []).push({ indent: m[1].replace(/\t/g, '    ').length, tag: 'ol', text: m[2] });
    } else { flushList(); para.push(line.trim()); }
  }
  flush();
  // Två figurer med klassen half i rad hamnar bredvid varandra.
  for (let k = 0; k + 1 < out.length; k++) {
    if (out[k].startsWith('<figure class="half">') && out[k + 1].startsWith('<figure class="half">')) {
      out.splice(k, 2, `<div class="fig-pair">${out[k]}${out[k + 1]}</div>`);
    }
  }
  return { html: out.join('\n'), headings };
}
export const mdToHtml = (md, opts) => renderMarkdown(md, opts).html;

// ---------- Hjälpare för inlägg ----------
const stripComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '');

// Lästid: ca 200 ord i minuten, minst en minut. Kodstaket räknas inte.
export function readingTime(body) {
  const text = stripComments(body).replace(/```[\s\S]*?```/g, ' ');
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  return `${Math.max(1, Math.round(words / 200))} min read`;
}

// Första riktiga stycket som ren text (till beskrivning när summary saknas), högst ca 160 tecken.
export function firstParagraph(body) {
  const text = stripComments(body).replace(/\r\n?/g, '\n').replace(/```[\s\S]*?```/g, '\n\n');
  for (const block of text.split(/\n\s*\n/)) {
    const b = block.trim();
    if (!b || /^(#|[-*+]\s|\d+[.)]\s|>|\||!\[|(-{3,}|\*{3,})$)/.test(b)) continue;
    const t = plain(b.replace(/\s*\n\s*/g, ' ')).trim();
    if (t.length <= 160) return t;
    return t.slice(0, 160).replace(/\s+\S*$/, '') + '...';
  }
  return '';
}

// ---------- Inlägg ----------
// Läser alla md-filer i mappen och ger { posts (nyast först, utan utkast), problems (fel), warnings, drafts (dolda) }.
export function loadPosts(dir, root = path.resolve(dir, '..', '..')) {
  const posts = [], problems = [], warnings = [], drafts = [];
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_'))) {
    const slug = file.replace(/\.md$/, '');
    const { meta, body } = parseFrontmatter(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (meta.draft) { drafts.push(slug); continue; }
    const month = meta.month || '';
    if (!meta.title) { problems.push(`${file}: title saknas`); continue; }
    if (!month) { problems.push(`${file}: month saknas`); continue; }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) { problems.push(`${file}: month ska vara ÅÅÅÅ-MM`); continue; }
    if (month !== slug) { problems.push(`${file}: month (${month}) måste vara samma som filnamnet (${slug})`); continue; }
    // Platshållare från mallen får inte publiceras.
    const left = [['title', meta.title], ['summary', meta.summary || ''], ['projects', (Array.isArray(meta.projects) ? meta.projects : []).join(' ')]]
      .filter(([, v]) => /\[fill in|Project one/i.test(v)).map(([k]) => k);
    if (left.length) { problems.push(`${file}: ${left.join(', ')} har fortfarande mallens platshållare ("[fill in" / "Project one"); fyll i eller sätt draft: true`); continue; }
    let cover = meta.cover || '';
    if (cover && (!safeUrl(cover) || !/\.(jpe?g|png|webp|avif|gif|svg)(?:[?#].*)?$/i.test(cover))) {
      warnings.push(`${file}: cover ignoreras (ska vara en bildfil, inte "${cover}")`); cover = '';
    }
    if (cover && !/^(https?:|\/)/i.test(cover) && !fs.existsSync(path.join(root, cover.split(/[?#]/)[0]))) warnings.push(`${file}: cover-filen finns inte (${cover})`);
    if (cover && !meta.coverAlt) warnings.push(`${file}: cover saknar coverAlt (alt-text)`);
    posts.push({
      slug, month, title: meta.title, summary: meta.summary || '',
      blurb: meta.summary || firstParagraph(body), // till kort, description och og:description
      projects: Array.isArray(meta.projects) ? meta.projects : [],
      cover, coverAlt: meta.coverAlt || '', minutes: readingTime(body), body,
    });
  }
  posts.sort((a, b) => b.month.localeCompare(a.month) || b.slug.localeCompare(a.slug));
  return { posts, problems, warnings, drafts };
}

// Bildens adress: http(s) och / lämnas, annars räknas den från repots rot (prefix = '../' på fristående startsidan).
const coverSrc = (cover, prefix) => (/^(https?:|\/)/i.test(cover) ? cover : prefix + cover);

// Listan på startsidorna. {{ROOT}} blir ../ på den fristående sidan och tomt i index.html (gen-pages byter).
// Årsrubriker visas först när det finns fler än 6 inlägg.
export function listHtml(posts) {
  if (!posts.length) return '          <li class="devlog-empty">The first post is coming soon.</li>';
  const years = posts.length > 6;
  const hn = years ? 'h4' : 'h3';
  let lastYear = '';
  return posts.map(p => {
    const year = p.month.slice(0, 4);
    const yearRow = years && year !== lastYear ? `          <li class="devlog-year"><h3 class="devlog-year-title">${esc(year)}</h3></li>\n` : '';
    lastYear = year;
    const thumb = p.cover ? `\n              <img class="devlog-thumb" src="${esc(coverSrc(p.cover, '{{ROOT}}'))}" alt="" loading="lazy">` : '';
    const tags = p.projects.length ? `\n              <ul class="tags tags-sm" aria-label="Projects this month">${p.projects.map(t => `<li><a href="#work">${esc(t)}</a></li>`).join('')}</ul>` : '';
    return `${yearRow}          <li class="devlog-item reveal" data-post="${esc(p.slug)}">
            <article>${thumb}
              <p class="card-cat">${esc(monthLabel(p.month))} &middot; ${esc(p.minutes)}</p>
              <${hn} class="card-title">${esc(p.title)}</${hn}>${p.blurb ? `\n              <p class="devlog-summary">${esc(p.blurb)}</p>` : ''}${tags}
              <a class="btn btn-ghost devlog-read" href="{{ROOT}}assets/devlog/posts/${esc(p.slug)}.html">Read post<span class="visually-hidden">: ${esc(p.title)}</span></a>
            </article>
          </li>`;
  }).join('\n');
}

// Det lilla skriptet i inläggssidan (utan beroenden). Utan JS är månadstexten osynlig, strecket 0 bred och knappen dold.
// Med prefers-reduced-motion stängs övergångarna av i CSS.
const PAGE_SCRIPT = `(function () {
  var bar = document.querySelector('.devlog-bar');
  var line = document.querySelector('.devlog-progress span');
  var busy = false;
  function update() {
    busy = false;
    var y = window.pageYOffset || document.documentElement.scrollTop;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (line) line.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0) + ')';
    if (bar) bar.classList.toggle('is-scrolled', y > 240);
  }
  window.addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener('resize', update);
  update();
  var btn = document.querySelector('.devlog-copy');
  var status = document.querySelector('.devlog-copy-status');
  // Innehållsförteckningen: det avsnitt som är i bild får aria-current. Ingen rörelse, bara en markering.
  var tocLinks = document.querySelectorAll('.devlog-toc a');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var heads = [], seen = {};
    Array.prototype.forEach.call(tocLinks, function (a) {
      var h = document.getElementById(a.getAttribute('href').split('#')[1]);
      if (h) heads.push({ el: h, link: a });
    });
    var mark = function () {
      var cur = null;
      heads.forEach(function (h) { if (!cur && seen[h.el.id]) cur = h; });
      if (!cur) return;
      heads.forEach(function (h) { if (h === cur) h.link.setAttribute('aria-current', 'location'); else h.link.removeAttribute('aria-current'); });
    };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
      mark();
    }, { rootMargin: '-80px 0px -60% 0px' });
    heads.forEach(function (h) { io.observe(h.el); });
  }
  // Lit/Unlit/Wireframe: GIF loopar utan JS. Med JS kommer knappar, och med reducerad rörelse börjar det på Lit utan loop.
  Array.prototype.forEach.call(document.querySelectorAll('[data-compare]'), function (fig) {
    var img = fig.querySelector('img'), pic = fig.querySelector('picture');
    var still = { lit: fig.dataset.lit, unlit: fig.dataset.unlit, wire: fig.dataset.wire };
    var labels = [['lit', 'Lit'], ['unlit', 'Unlit'], ['wire', 'Wireframe']];
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) labels.push(['loop', 'Loop']);
    var row = document.createElement('div');
    row.className = 'compare-bar'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'View mode');
    var btns = {};
    function pick(k) {
      if (pic) { var s = pic.querySelector('source'); if (s) s.remove(); }
      img.src = k === 'loop' ? fig.dataset.gif : still[k];
      Object.keys(btns).forEach(function (n) { btns[n].setAttribute('aria-pressed', String(n === k)); });
    }
    labels.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = l[1]; b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () { pick(l[0]); });
      btns[l[0]] = b; row.appendChild(b);
    });
    fig.insertBefore(row, fig.querySelector('figcaption'));
    Object.keys(btns).forEach(function (n) { btns[n].setAttribute('aria-pressed', String(reduce ? n === 'lit' : n === 'loop')); });
  });
  if (btn && navigator.clipboard) {
    btn.hidden = false;
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(location.href.split('#')[0]).then(function () {
        btn.textContent = 'Link copied';
        if (status) status.textContent = 'Link copied';
        setTimeout(function () { btn.textContent = 'Copy link'; if (status) status.textContent = ''; }, 2000);
      }).catch(function () {
        if (status) status.textContent = 'Could not copy the link';
      });
    });
  }
})();`;

// Bildens mått (jpg/png) läses ur filhuvudet så att <img> får width/height och sidan inte hoppar när bilden laddas.
export function imageSize(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i + 9 < b.length;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* filen saknas: ingen storlek */ }
  return null;
}
export function addImageSizes(html, root = '.') {
  return html.replace(/<img src="(assets\/[^"]+\.(?:jpe?g|png))"(?![^>]*\bwidth=)/gi, (all, src) => {
    const d = imageSize(path.join(root, src));
    return d ? `<img width="${d.w}" height="${d.h}"${/\.png$/i.test(src) ? ` style="max-width:${d.w}px"` : ''} src="${src}"` : all;
  });
}

// Hela sidan i helskärm (funkar utan JS, "Read post" är en vanlig länk hit). <base> gör att assets/... i texten stämmer,
// därför är ankarlänkar skrivna med hela sökvägen (assets/devlog/posts/ÅÅÅÅ-MM.html#...).
// older/newer är grannarna i listan (eller undefined) och blir länkar längst ner. cssV = cache-numret för site.css.
export function pageHtml(p, older, newer, cssV = '') {
  const self = `assets/devlog/posts/${p.slug}.html`;
  const { html: rawBody, headings } = renderMarkdown(p.body, { anchorBase: self });
  const bodyHtml = addImageSizes(rawBody);
  const toc = headings.filter(h => h.level === 2);
  const tocHtml = toc.length >= 4 ? `
      <nav class="devlog-toc" aria-label="In this post">
        <p class="devlog-toc-title">In this post</p>
        <ol>${toc.map(h => `<li><a href="${self}#${h.id}">${esc(h.text)}</a></li>`).join('')}</ol>
      </nav>` : '';
  const tags = p.projects.length ? `<ul class="tags" aria-label="Projects this month">${p.projects.map(t => `<li><a href="site/index.html#work">${esc(t)}</a></li>`).join('')}</ul>` : '';
  const cover = p.cover ? `
      <figure class="devlog-cover"><img src="${esc(coverSrc(p.cover, ''))}" alt="${esc(p.coverAlt)}">${p.coverAlt ? `<figcaption>${esc(p.coverAlt)}</figcaption>` : ''}</figure>` : '';
  const nb = (q, cls, label) => q ? `<a class="devlog-nav-${cls}" href="assets/devlog/posts/${esc(q.slug)}.html" rel="${cls === 'prev' ? 'prev' : 'next'}"><span class="devlog-nav-label">${label}</span><span class="devlog-nav-month">${esc(monthLabel(q.month))}</span><span class="devlog-nav-title">${esc(q.title)}</span></a>` : '';
  const pager = (older || newer) ? `
    <nav class="devlog-pager" aria-label="Other devlog posts">
      ${nb(older, 'prev', 'Older post')}
      ${nb(newer, 'next', 'Newer post')}
    </nav>` : '';
  const desc = p.blurb ?? p.summary ?? '';
  const url = `${SITE}/${self}`;
  const ogImage = p.cover ? (/^https?:/i.test(p.cover) ? p.cover : `${SITE}/${p.cover.replace(/^\//, '')}`) : DEFAULT_OG_IMAGE;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <base href="../../../">
  <title>${esc(p.title)} | Devlog | Filip Renemark</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="article">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:title" content="${esc(p.title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${esc(ogImage)}">${p.cover && p.coverAlt ? `\n  <meta property="og:image:alt" content="${esc(p.coverAlt)}">` : ''}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#3d3358" media="(prefers-color-scheme: dark)">
  <meta name="theme-color" content="#fff3d6" media="(prefers-color-scheme: light)">
  <link rel="icon" type="image/svg+xml" href="assets/images/favicon.svg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bungee&display=swap">
  <link rel="stylesheet" href="site/css/site.css${cssV ? `?v=${cssV}` : ''}">
</head>
<body class="site-root devlog-page">
  <a class="skip-link" href="${self}#postBody">Skip to the post</a>
  <header class="devlog-bar">
    <nav class="devlog-bar-row" aria-label="Devlog">
      <a href="site/index.html#devlog">&larr; Back to devlog</a>
      <span class="devlog-bar-month" aria-hidden="true">${esc(monthLabel(p.month))}</span>
      <a href="site/index.html">Home</a>
    </nav>
    <div class="devlog-progress" aria-hidden="true"><span></span></div>
  </header>
  <main class="devlog-post">
    <article>
      <header class="devlog-head">
        <p class="eyebrow"><time datetime="${esc(p.month)}">${esc(monthLabel(p.month))}</time><span class="devlog-read-time">${esc(p.minutes)}</span><button type="button" class="devlog-copy" hidden>Copy link</button><span class="visually-hidden devlog-copy-status" role="status"></span></p>
        <h1 class="display">${esc(p.title)}</h1>
        ${p.summary ? `<p class="devlog-lede">${esc(p.summary)}</p>\n        ` : ''}${tags}
      </header>${cover}
      <div id="postBody" class="devlog-body${tocHtml ? ' has-toc' : ''}" tabindex="-1">${tocHtml}
${bodyHtml}
      </div>
    </article>${pager}
    <p class="devlog-end"><a href="site/index.html#devlog">&larr; Back to devlog</a> <a href="site/index.html">Home</a></p>
  </main>
  <script>${PAGE_SCRIPT}</script>
</body>
</html>
`;
}

// Cache-numret för site.css tas från startsidan, så att sidorna alltid laddar samma version.
export function cssVersion(root) {
  const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
  return (/site\.css\?v=(\d+)/.exec(html) || [, '1'])[1];
}

// ---------- Körning ----------
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  process.chdir(REPO_ROOT);
  const dir = 'assets/devlog', outDir = path.join(dir, 'posts');
  const { posts, problems, warnings, drafts } = loadPosts(dir);
  problems.forEach(p => console.error('FEL:', p));
  warnings.forEach(w => console.warn('VARNING:', w));
  fs.mkdirSync(outDir, { recursive: true });
  const keep = new Set(posts.map(p => p.slug + '.html'));
  for (const f of fs.readdirSync(outDir)) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(outDir, f)); // utkast och borttagna inlägg
  const v = cssVersion('.');
  // posts är nyast först: nästa index är en äldre månad.
  posts.forEach((p, i) => fs.writeFileSync(path.join(outDir, p.slug + '.html'), pageHtml(p, posts[i + 1], posts[i - 1], v)));
  fs.writeFileSync('site/parts/devlog-list.html', listHtml(posts) + '\n');
  console.log(posts.length, 'inlägg publicerade');
  console.log(drafts.length ? `Dolda utkast (${drafts.length}): ${drafts.sort().join(', ')}` : 'Inga dolda utkast');
  // Startsidorna byggs alltid om, även vid fel, så att de aldrig ligger efter listan. Felaktiga inlägg är redan utelämnade.
  (await import('./gen-pages.mjs')).run();
  if (problems.length) process.exit(1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
