// Nivåvisaren i projektdialogen: gör <div class="levels"><ol> (kapitelkort) till en stor bild med
// text, en remsa med miniatyrer och klick-för-att-förstora. Utan skriptet ligger korten kvar som rutnät.

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const button = (cls, label, text) => {
  const b = el('button', cls, text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  return b;
};
// Vänster/höger (och svep) byter nivå.
function arrowsAndSwipe(node, step) {
  node.addEventListener('keydown', e => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    step(d);
  });
  let x = null, y = 0;
  node.addEventListener('touchstart', e => { x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  node.addEventListener('touchend', e => {
    if (x === null) return;
    const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
    x = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  }, { passive: true });
}

export function enhanceLevels(root) {
  root.querySelectorAll('.levels').forEach(build);
}

function build(wrap) {
  const levels = [...wrap.querySelectorAll('.level')].map(li => ({
    img: li.querySelector('img')?.getAttribute('src') || '',
    num: li.querySelector('.level-num').textContent,
    name: li.querySelector('.level-name').textContent,
    text: [...li.querySelectorAll('p')].map(p => p.textContent),
  }));
  if (!levels.length) return;
  const pictures = levels.map((l, i) => (l.img ? i : -1)).filter(i => i >= 0);
  let current = 0;

  const view = el('div', 'lv');

  // Stora bilden
  const stage = el('div', 'lv-stage');
  const zoom = button('lv-zoom');
  const img = el('img');
  img.width = 1920; img.height = 1080;
  zoom.append(img, el('span', 'lv-hint', 'Enlarge'));
  const card = el('div', 'lv-card'); // Nivån utan egen bild (havet: bilden ligger överst på sidan).
  const prev = button('lv-arrow lv-prev', 'Previous level', '\u2039');
  const next = button('lv-arrow lv-next', 'Next level', '\u203a');
  stage.append(zoom, card, prev, next);

  const info = el('div', 'lv-info');
  info.setAttribute('aria-live', 'polite');
  const count = el('span', 'lv-count');
  const name = el('b', 'lv-name');
  const text = el('div', 'lv-text');
  info.append(count, name, text);

  // Miniatyrerna
  const strip = el('div', 'lv-strip');
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Choose a level');
  const thumbs = levels.map((l, i) => {
    const b = button('lv-thumb', `Level ${i + 1}: ${l.name}`);
    b.title = l.name;
    if (l.img) {
      const t = el('img');
      t.src = l.img; t.alt = ''; t.loading = 'lazy'; t.decoding = 'async'; t.width = 1920; t.height = 1080;
      b.append(t);
    } else b.append(el('span', 'lv-thumb-fill', 'Sea'));
    const label = el('span', 'lv-thumb-label');
    label.append(el('span', 'lv-thumb-num', l.num), ' ' + l.name);
    b.append(label);
    b.addEventListener('click', () => show(i));
    strip.append(b);
    return b;
  });

  // Förstorad bild: en egen <dialog> ovanpå projektdialogen, så Esc stänger bara den.
  const box = el('dialog', 'lv-box');
  box.setAttribute('aria-label', 'Enlarged level picture');
  const big = el('img');
  const caption = el('p', 'lv-box-cap');
  caption.setAttribute('aria-live', 'polite');
  const bar = el('div', 'lv-box-bar');
  const boxPrev = button('lv-arrow', 'Previous picture', '\u2039');
  const boxNext = button('lv-arrow', 'Next picture', '\u203a');
  const close = button('lv-close', 'Close picture', '\u00d7');
  bar.append(boxPrev, caption, boxNext);
  box.append(close, big, bar);

  function show(i) {
    current = (i + levels.length) % levels.length;
    const l = levels[current];
    zoom.hidden = !l.img;
    card.hidden = !!l.img;
    if (l.img) {
      img.src = l.img;
      img.alt = l.name;
      zoom.setAttribute('aria-label', 'Enlarge picture of ' + l.name);
      big.src = l.img;
      big.alt = l.name;
      caption.textContent = `${l.num}  ${l.name}`;
    } else card.textContent = l.name;
    count.textContent = `Level ${current + 1} of ${levels.length}`;
    name.textContent = l.name;
    text.replaceChildren(...l.text.map(t => el('p', '', t)));
    thumbs.forEach((b, n) => b.setAttribute('aria-current', String(n === current)));
  }
  // I förstoringen hoppar man över nivån utan bild.
  const stepBig = d => show(pictures[(pictures.indexOf(current) + d + pictures.length) % pictures.length]);

  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  zoom.addEventListener('click', () => box.showModal());
  close.addEventListener('click', () => box.close());
  boxPrev.addEventListener('click', () => stepBig(-1));
  boxNext.addEventListener('click', () => stepBig(1));
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  arrowsAndSwipe(box, stepBig);
  arrowsAndSwipe(stage, d => show(current + d));
  arrowsAndSwipe(strip, d => {
    const at = thumbs.indexOf(document.activeElement); // Utgå från miniatyren med fokus.
    show((at < 0 ? current : at) + d);
    thumbs[current].focus();
  });

  view.append(stage, info, strip, box);
  show(0);
  wrap.replaceChildren(view);
}
