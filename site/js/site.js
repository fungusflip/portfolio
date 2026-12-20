// Den vanliga portfolion: grid, filter, förhandsvideo, projektdialog, reveal.
// Används av både site/index.html och index.html (3D-startsidan med webbplatsen under).
import { PROJECTS } from './projects-data.js';
import { getSeason, getSeasonConfig, seasonActive } from '../../js/season.js';
import { createSeasonMenu } from '../../js/seasonmenu.js';

// Sökvägarna i projects-data.js (../assets/...) räknas från site/-mappen. Här görs de om till
// adresser som stämmer oavsett vilken sida som laddar skriptet.
const SITE_BASE = new URL('../', import.meta.url);
const R = (path) => (path ? new URL(path, SITE_BASE).href : path);

const $ = (s, r = document) => r.querySelector(s);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

// ---------- Grid ----------
// Varje kort har två knappar: "Preview" spelar en tyst förhandsvideo direkt i kortet (funkar också på
// touch, där hover inte finns) och "Open" öppnar hela write-upen i dialogen. Bara ett kort spelar i taget.
const grid = $('#grid');
let playing = null; // { stop } för kortet som spelar just nu
const cards = PROJECTS.map(p => {
  const li = el('li', 'card reveal' + (p.phone ? ' phone' : ''));
  li.dataset.category = p.category;
  const inner = el('div', 'card-inner');

  const media = el('div', 'card-media');
  const posterSrc = R(p.poster || p.still);
  if (posterSrc) {
    const img = el('img');
    img.src = posterSrc;
    img.alt = ''; // Titeln står i texten under; bilden är dekor.
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 640; img.height = 400;
    media.append(img);
  }
  if (p.featured) media.append(el('span', 'badge', 'Featured'));
  if (p.freelance) media.append(el('span', 'badge star', '★ Freelance'));

  const text = el('div', 'card-text');
  text.append(el('span', 'card-cat', p.category), el('h3', 'card-title', p.title));
  const tags = el('span', 'tags tags-sm');
  p.tags.slice(0, 3).forEach(t => tags.append(el('span', 'tag', t)));
  text.append(tags);

  const actions = el('div', 'card-actions');
  const open = el('button', 'card-btn card-btn-open', 'Open project');
  open.type = 'button';
  open.setAttribute('aria-haspopup', 'dialog');
  open.setAttribute('aria-label', 'Open ' + p.title);
  open.addEventListener('click', () => openProject(p, open));
  if (p.video) {
    const prev = el('button', 'card-btn card-btn-preview');
    prev.type = 'button';
    prev.setAttribute('aria-pressed', 'false');
    prev.setAttribute('aria-label', 'Preview ' + p.title);
    prev.append(el('span', 'card-btn-icon'), el('span', 'card-btn-label', 'Preview'));
    attachPreview(prev, media, R(p.video), posterSrc);
    actions.append(prev);
  }
  actions.append(open);

  // Bilden och texten är också klickbara med mus, utan att bli extra tabbstopp.
  [media, text].forEach(n => n.addEventListener('click', e => { if (!e.target.closest('button, a')) open.click(); }));

  inner.append(media, text, actions);
  li.append(inner);
  grid.append(li);
  return { p, li };
});

// Videon skapas först vid första klicket på Preview, så inget laddas i förväg.
function attachPreview(btn, media, src, poster) {
  let video = null, on = false;
  const label = btn.querySelector('.card-btn-label');
  const stop = () => {
    if (!on) return;
    on = false;
    if (video) { video.pause(); video.classList.remove('on'); }
    btn.setAttribute('aria-pressed', 'false');
    btn.classList.remove('is-on');
    label.textContent = 'Preview';
    if (playing && playing.stop === stop) playing = null;
  };
  const start = () => {
    if (playing) playing.stop();
    if (!video) {
      video = el('video');
      video.muted = true; video.loop = true; video.playsInline = true;
      video.preload = 'none';
      video.setAttribute('aria-hidden', 'true');
      video.tabIndex = -1;
      if (poster) video.poster = poster;
      video.src = src;
      video.addEventListener('playing', () => video.classList.add('on'));
      media.insertBefore(video, media.querySelector('.badge'));
    }
    on = true;
    playing = { stop };
    btn.setAttribute('aria-pressed', 'true');
    btn.classList.add('is-on');
    label.textContent = 'Stop';
    const pr = video.play();
    if (pr) pr.catch(() => stop());
  };
  btn.addEventListener('click', () => (on ? stop() : start()));
}

// ---------- Filter ----------
const chips = [...document.querySelectorAll('.chip')];
const status = $('#filterStatus');
function applyFilter(f) {
  let n = 0;
  cards.forEach(({ p, li }) => {
    const show = f === 'all' || p.category === f;
    li.hidden = !show;
    if (show) { n++; li.classList.add('in'); }
  });
  chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.filter === f)));
  status.textContent = `${n} project${n === 1 ? '' : 's'} shown`;
}
chips.forEach(c => c.addEventListener('click', () => applyFilter(c.dataset.filter)));

// ---------- Projektdialog ----------
const dlg = $('#projectDialog');
let lastFocus = null;
async function openProject(p, opener, fromHash) {
  lastFocus = opener || null;
  dlg.dataset.id = p.id;
  $('#dlgCat').textContent = p.category + (p.freelance ? ' · ★ Freelance' : '');
  $('#dlgTitle').textContent = p.title;
  const tags = $('#dlgTags'); tags.replaceChildren();
  p.tags.forEach(t => tags.append(el('li', '', t)));
  const link = $('#dlgLink'); link.href = p.url; link.style.display = p.url ? '' : 'none';
  const body = $('#dlgBody'); body.replaceChildren(el('p', 'dlg-error', 'Loading…'));
  body.scrollTop = 0;
  if (!dlg.open) dlg.showModal();
  if (!fromHash) history.replaceState(null, '', (p.devlog ? '#post=' : '#project=') + (p.devlog || p.id));

  // Huvudbild/-video överst; videon laddas först här, med kontroller.
  const hero = el('figure', 'dlg-hero' + (p.phone ? ' phone' : ''));
  // Bara stillbilden överst: texten under har egna videor, som laddas först när de spelas.
  if (p.poster || p.still) {
    const i = el('img'); i.src = R(p.still || p.poster); i.alt = p.title + ' preview'; hero.append(i);
  }
  try {
    const res = await fetch(R(p.content));
    if (!res.ok) throw new Error(res.status);
    const tpl = document.createElement('template');
    const text = await res.text();
    // Devlog-inlägg är hela sidor (fungerar utan JS): här tas bara texten i #postBody.
    tpl.innerHTML = p.devlog ? new DOMParser().parseFromString(text, 'text/html').getElementById('postBody').innerHTML : text;
    // Egna media i innehållet pekar relativt repo-roten (assets/...), så de funkar i 3D-spelet; här görs de om på samma sätt som projects-data (../assets/...).
    tpl.content.querySelectorAll('[src^="assets/"], [poster^="assets/"]').forEach(n => {
      ['src', 'poster'].forEach(a => { const v = n.getAttribute(a); if (v && v.startsWith('assets/')) n.setAttribute(a, R('../' + v)); });
    });
    // Spara data: inga videor/bilder laddas före scroll, och inga autoplay.
    tpl.content.querySelectorAll('video').forEach(v => { v.preload = 'none'; v.removeAttribute('autoplay'); });
    tpl.content.querySelectorAll('img, iframe').forEach(i => { i.loading = 'lazy'; if (!i.hasAttribute('alt') && i.tagName === 'IMG') i.alt = ''; });
    if (dlg.dataset.id !== p.id) return; // Hann bytas/stängas under laddning.
    body.replaceChildren(hero, tpl.content);
  } catch (e) {
    body.replaceChildren(hero, el('p', 'dlg-error', 'Could not load the write-up. Use the button below to open the full page.'));
  }
}
// ---------- Devlog: länken går till en riktig sida (funkar utan JS); med JS öppnas den i samma dialog ----------
function openPost(li, opener, fromHash) {
  const slug = li.dataset.post;
  openProject({
    id: 'devlog-' + slug, devlog: slug,
    category: 'Devlog · ' + li.querySelector('.card-cat').textContent,
    title: li.querySelector('.card-title').textContent,
    tags: [...li.querySelectorAll('.tags li')].map(t => t.textContent),
    url: li.querySelector('a.devlog-read').href,
    content: '../assets/devlog/posts/' + slug + '.html',
  }, opener, fromHash);
}
document.querySelectorAll('.devlog-item').forEach(li => {
  const a = li.querySelector('a.devlog-read');
  a.setAttribute('aria-haspopup', 'dialog');
  a.addEventListener('click', e => { e.preventDefault(); openPost(li, a); });
});

function closeDialog() {
  dlg.querySelectorAll('video').forEach(v => v.pause());
  dlg.close();
}
$('#dlgClose').addEventListener('click', closeDialog);
$('#dlgClose2').addEventListener('click', closeDialog);
// Klick på bakgrunden (utanför kortet) stänger.
dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(); });
dlg.addEventListener('close', () => {
  dlg.querySelectorAll('video').forEach(v => v.pause());
  if (/^#(project|post)=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if (lastFocus) lastFocus.focus();
});
function fromHash() {
  const post = location.hash.match(/^#post=([\w-]+)/);
  const li = post && document.querySelector(`.devlog-item[data-post="${post[1]}"]`);
  if (li) { openPost(li, null, true); return; }
  const m = location.hash.match(/^#project=([\w-]+)/);
  const p = m && PROJECTS.find(x => x.id === m[1]);
  if (p) openProject(p, null, true);
}

// ---------- Meny (mobil) ----------
const nav = $('#siteNav'), toggle = $('#navToggle');
toggle.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(open));
});
nav.addEventListener('click', e => { if (e.target.closest('a')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
});

// ---------- Reveal + aktiv menylänk ----------
const reveals = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !reduceMotion) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  reveals.forEach(r => io.observe(r));
} else reveals.forEach(r => r.classList.add('in'));

if ('IntersectionObserver' in window) {
  const links = new Map([...nav.querySelectorAll('ul a')].map(a => [a.getAttribute('href').slice(1), a]));
  const spy = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { links.forEach(a => a.classList.remove('active')); const a = links.get(e.target.id); if (a) a.classList.add('active'); }
  }), { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((a, id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
}

// ---------- Rubriken: tre länkar överst, resten dyker upp när man scrollar ----------
// Länkar med data-more göms på toppen (css) och visas när man har scrollat förbi första skärmen.
const header = $('.site-header');
if (header) {
  const update = () => header.classList.toggle('is-scrolled', scrollY > innerHeight * 0.5);
  addEventListener('scroll', update, { passive: true });
  update();
}

// ---------- Höstlöv i hero (billigt: CSS-animation, 12 stycken) ----------
const box = $('#leaves'); // Finns bara på den fristående sidan.
if (!reduceMotion && box) {
  const colors = ['var(--leaf-1)', 'var(--leaf-2)', 'var(--leaf-3)'];
  for (let i = 0; i < 12; i++) {
    const l = el('span', 'leaf');
    l.style.cssText = `left:${Math.round(Math.random() * 100)}%;--s:${10 + Math.round(Math.random() * 12)}px;--c:${colors[i % 3]};--d:${9 + Math.round(Math.random() * 8)}s;--delay:${-Math.round(Math.random() * 14)}s;--sway:${Math.round(Math.random() * 120 - 60)}px`;
    box.append(l);
  }
}

// ---------- "Selected work" uppe till höger på startskärmen (bara i index.html) ----------
const peek = $('#peek'), peekList = $('#peekList');
if (peek && peekList) {
  PROJECTS.filter(p => p.featured).slice(0, 3).forEach(p => {
    const li = el('li');
    const b = el('button', 'peek-item');
    b.type = 'button';
    b.setAttribute('aria-haspopup', 'dialog');
    const thumb = el('span', 'peek-thumb');
    const src = R(p.poster || p.still);
    if (src) { const i = el('img'); i.src = src; i.alt = ''; i.width = 96; i.height = 60; i.decoding = 'async'; thumb.append(i); }
    const txt = el('span', 'peek-text');
    txt.append(el('span', 'peek-cat', p.category), el('span', 'peek-name', p.title));
    b.append(thumb, txt);
    b.addEventListener('click', () => openProject(p, b));
    li.append(b);
    peekList.append(li);
  });
  peek.hidden = false;
}

applyFilter('all');
fromHash();
addEventListener('hashchange', fromHash);

// ---------- Säsong (js/season.js): samma kalender som i 3D-spelet ----------
// Utan en regel som ändrar något händer ingenting här. ?season=NAMN och ?date=ÅÅÅÅ-MM-DD funkar likadant.
const seasonConfig = getSeasonConfig();
if (seasonActive()) {
  const root = document.documentElement;
  root.dataset.season = getSeason();
  const look = seasonConfig.site;
  if (look && look.accent) root.style.setProperty('--season-accent', look.accent);
  if (seasonConfig.banner) showSeasonToast(seasonConfig.banner);
}

// Hälsning på särskilda dagar: en liten läsbar pill högst upp i mitten. Väntar tills sidan har laddat klart (3D-världen tar en stund),
// tonar in, ligger kvar ca 5 s och tonar ut. Går att stänga med krysset.
function showSeasonToast(message) {
  const toast = el('div', 'season-banner');
  toast.setAttribute('role', 'status');
  toast.append(el('span', 'season-banner-text', message));
  const close = el('button', 'season-banner-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close greeting');
  toast.append(close);
  let done = false;
  const leave = () => {
    if (done) return;
    done = true;
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 450);
  };
  close.addEventListener('click', leave);
  const show = () => {
    document.body.append(toast);
    requestAnimationFrame(() => toast.classList.add('is-shown'));
    setTimeout(leave, 5000);
  };
  const started = Date.now();
  const wait = () => (document.body.classList.contains('loading') && Date.now() - started < 180000 ? setTimeout(wait, 400) : show());
  wait();
}

// ---------- Knappen "Season": prova alla säsongslooks (js/seasonmenu.js) ----------
// I rubriken på båda sidorna, och (bara i 3D-sidan) som flytande knapp medan man kör.
const seasonSlot = $('#seasonSlot'); // Finns bara i 3D-sidan: knappen sitter då på startskärmen, inte i rubriken.
if (seasonSlot) seasonSlot.append(createSeasonMenu('header'));
else document.querySelectorAll('.site-header .header-row').forEach((row) => row.append(createSeasonMenu('header')));
if (document.getElementById('backButton')) document.body.append(createSeasonMenu('game'));
