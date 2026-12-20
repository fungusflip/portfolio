// Kör: node tests/devlog.test.mjs   (inga beroenden). Kollar utkast, ordning, markdown, HTML-escapning, SEO och sidans delar.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPosts, mdToHtml, renderMarkdown, listHtml, pageHtml, parseFrontmatter, monthLabel, readingTime, firstParagraph, safeUrl } from '../site/gen-devlog.mjs';
import { applyParts } from '../site/gen-pages.mjs';
import { createPost, nextMonth } from '../site/new-devlog.mjs';

const newDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'devlog-'));
const dir = newDir();
const put = (name, text, d = dir) => fs.writeFileSync(path.join(d, name), text);
put('2026-10.md', '---\ntitle: October\nmonth: 2026-10\nsummary: Older\nprojects: [A, B]\n---\nHello');
put('2026-12.md', '---\ntitle: "December <b>"\nmonth: 2026-12\nsummary: Newest & best\nprojects:\n  - C\n---\nText');
put('2026-11.md', '---\ntitle: November\nmonth: 2026-11\ndraft: true\n---\nSecret');
put('_template.md', '---\ntitle: T\nmonth: 2026-01\n---\n');
put('2027-13.md', '---\ntitle: Bad month\nmonth: 2027-13\n---\n');

const { posts, problems, drafts } = loadPosts(dir);
assert.deepEqual(posts.map(p => p.slug), ['2026-12', '2026-10'], 'nyast först, utkast och mall borta');
assert.equal(problems.length, 1, 'ogiltig månad rapporteras');
assert.deepEqual(drafts, ['2026-11'], 'dolda utkast listas');
assert.deepEqual(posts[1].projects, ['A', 'B']);
assert.deepEqual(posts[0].projects, ['C'], 'lista med bindestreck');
assert.ok(!listHtml(posts).includes('Secret') && !listHtml(posts).includes('November'));

const list = listHtml(posts);
assert.ok(list.includes('December &lt;b&gt;') && !list.includes('<b>'), 'titel escapas');
assert.ok(list.includes('Newest &amp; best'));
assert.ok(list.indexOf('2026-12') < list.indexOf('2026-10'));
assert.ok(list.includes('href="#work">A</a>'), 'projektchips länkar till Work');
assert.ok(!list.includes('devlog-year'), 'inga årsrubriker med få inlägg');

// ---------- Markdown ----------
const html = mdToHtml('# Head\n\nSome **bold** and *it* <script>alert(1)</script>\n\n- one\n- [two](https://example.com)\n\n[bad](javascript:alert(1)) ![pic](assets/devlog/img/a.jpg)');
assert.ok(html.includes('<h2 id="head">Head</h2>') && html.includes('<strong>bold</strong>') && html.includes('<em>it</em>'));
assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'), 'rå HTML escapas');
assert.ok(!/href="javascript/i.test(html), 'javascript-länkar blockeras');
assert.ok(html.includes('<ul><li>one</li><li><a href="https://example.com"'));
assert.ok(html.includes('<img src="assets/devlog/img/a.jpg" alt="pic"'));
assert.ok(mdToHtml('"quote" `<x>`').includes('<code>&lt;x&gt;</code>'));
assert.ok(mdToHtml('![A cat](assets/devlog/img/a.jpg)').includes('<figure><img src="assets/devlog/img/a.jpg" alt="A cat" loading="lazy"><figcaption>A cat</figcaption></figure>'), 'ensam bild blir figur');
assert.ok(mdToHtml('Text ![pic](assets/a.jpg) mer').startsWith('<p>'), 'bild i löpande text förblir stycke');

// Rubrik som slutar på C# behåller #, men ett avslutande " ##" tas bort.
assert.ok(mdToHtml('## Learned C#').includes('>Learned C#</h2>'), 'C# överlever');
assert.ok(mdToHtml('## Closed ##').includes('>Closed</h2>'), 'avslutande ## tas bort');
// Parentes i URL, och att // och \\ blockeras.
assert.ok(mdToHtml('[w](https://en.wikipedia.org/wiki/Foo_(bar))').includes('href="https://en.wikipedia.org/wiki/Foo_(bar)"'), 'parentes i länk');
assert.ok(mdToHtml('![x](assets/Foo_(1).png)').includes('src="assets/Foo_(1).png"'), 'parentes i bild');
assert.ok(!mdToHtml('[evil](//evil.com/x)').includes('<a '), '//-länk blockeras');
assert.ok(!mdToHtml('![evil](//evil.com/x.png)').includes('<img'), '//-bild blockeras');
assert.ok(!mdToHtml('[evil](data:text/html;base64,AAA)').includes('<a '), 'data: blockeras');
// Kodstaket: ren text, inget markdown, allt escapat.
const fence = mdToHtml('```js\nconst a = "<b>" * 2; // **not bold**\n# not a heading\n```\n\nAfter');
assert.ok(fence.includes('<pre tabindex="0"><code class="language-js">const a = &quot;&lt;b&gt;&quot; * 2; // **not bold**\n# not a heading</code></pre>'), 'kodstaket');
assert.ok(!fence.includes('<h2') && !fence.includes('<strong>') && fence.includes('<p>After</p>'));
// Citat, nästlade listor, tabell, HTML-kommentar, hr.
assert.ok(mdToHtml('> quoted **text**\n> more').includes('<blockquote><p>quoted <strong>text</strong> more</p></blockquote>'), 'citat');
assert.equal(mdToHtml('- a\n  - b\n  - c\n- d'), '<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>', 'nästlad lista');
assert.equal(mdToHtml('1. a\n   - b\n2. c'), '<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>', 'ol med ul inuti');
const table = mdToHtml('| Name | Hours |\n|:-----|------:|\n| A | 3 |\n| B | 5 |');
assert.ok(table.includes('<th scope="col">Name</th>') && table.includes('<td style="text-align:right">5</td>') && table.includes('class="devlog-table"'), 'tabell');
assert.ok(!mdToHtml('Before <!-- hidden tip -->after\n\n<!-- multi\nline -->\n\nEnd').includes('hidden'), 'kommentarer tas bort');
assert.ok(mdToHtml('a\n\n---\n\nb').includes('<hr>'));
// Video.
const vid = mdToHtml('![Clip of the walk cycle](assets/devlog/img/walk.mp4)');
assert.ok(vid.includes('<figure><video controls muted playsinline preload="metadata" src="assets/devlog/img/walk.mp4" aria-label="Clip of the walk cycle"></video><figcaption>Clip of the walk cycle</figcaption></figure>'), 'video blir figur');
assert.ok(mdToHtml('![c](a/b.webm)').includes('<video '), 'webm');
// Ankare i texten skrivs om till hela sidans sökväg (annars pekar de på <base>).
assert.ok(mdToHtml('[up](#top)', { anchorBase: 'assets/devlog/posts/2026-12.html' }).includes('href="assets/devlog/posts/2026-12.html#top"'));

// ---------- Frontmatter ----------
const crlf = parseFrontmatter('\uFEFF---\r\ntitle: Hello\r\nmonth: 2026-12\r\nprojects: [A, B]\r\n---\r\nBody line\r\n');
assert.equal(crlf.meta.title, 'Hello');
assert.deepEqual(crlf.meta.projects, ['A', 'B']);
assert.equal(crlf.body, 'Body line\n', 'CRLF och BOM');
assert.equal(parseFrontmatter('no frontmatter').body, 'no frontmatter');
assert.equal(parseFrontmatter('---\ndraft: "TRUE"\n---\n').meta.draft, true, 'draft med citat och versaler');
assert.equal(parseFrontmatter('---\ndraft: yes\n---\n').meta.draft, true);
assert.equal(parseFrontmatter('---\ndraft: false\n---\n').meta.draft, false);
assert.equal(parseFrontmatter('---\ntitle: [fill in]\n---\n').meta.title, '[fill in]', 'bara projects är lista');
assert.equal(parseFrontmatter('---\ntitle: "A: b # c"  # kommentar\n---\n').meta.title, 'A: b # c', 'kolon, # i citat, kommentar efter');
assert.equal(parseFrontmatter('---\ntitle: Learned C# today\n---\n').meta.title, 'Learned C# today', '# utan mellanslag före är text');
assert.equal(parseFrontmatter("---\ntitle: 'It''s fine'\n---\n").meta.title, "It's fine");
assert.deepEqual(parseFrontmatter('---\nprojects: [A, "B, C", \'D\']  # kommentar\n---\n').meta.projects, ['A', 'B, C', 'D'], 'komma i citat');

// ---------- loadPosts: fel, varningar, sammanfattning, lästid, omslag ----------
const d2 = newDir();
put('2026-05.md', '---\ntitle: Wrong month\nmonth: 2026-06\n---\nx', d2);
put('2026-06.md', '---\nmonth: 2026-06\n---\nx', d2);
put('2026-07.md', '---\ntitle: No month\n---\nx', d2);
put('2026-08.md', '---\ntitle: "Colon: and \\"quotes\\""\nmonth: 2026-08\nsummary:\n---\nFirst **real** paragraph with a [link](https://example.com).\n\n## Second\n\ntext', d2);
put('2026-09.md', '---\ntitle: Cover\nmonth: 2026-09\ncover: assets/devlog/img/c.jpg\ncoverAlt: A red car\nsummary: S\n---\nx', d2);
put('2026-04.md', '---\ntitle: Bad cover\nmonth: 2026-04\ncover: javascript:alert(1)\n---\nx', d2);
const r2 = loadPosts(d2);
assert.deepEqual(r2.posts.map(p => p.slug).sort(), ['2026-04', '2026-08', '2026-09']);
assert.equal(r2.problems.length, 3, 'filnamn/månad olika, title saknas, month saknas');
assert.ok(r2.problems.some(p => /2026-05\.md.*filnamnet/.test(p)), 'månad ≠ filnamn');
assert.ok(r2.problems.some(p => /2026-06\.md.*title/.test(p)));
assert.ok(r2.problems.some(p => /2026-07\.md.*month/.test(p)));
assert.ok(r2.warnings.some(w => /2026-04\.md.*cover/.test(w)), 'otillåten cover varnar');
const p08 = r2.posts.find(p => p.slug === '2026-08');
assert.equal(p08.title, 'Colon: and "quotes"');
assert.equal(p08.summary, '');
assert.equal(p08.blurb, 'First real paragraph with a link.', 'tom summary tar första stycket');
const page08 = pageHtml(p08);
assert.ok(page08.includes('<title>Colon: and &quot;quotes&quot; |') && page08.includes('<meta name="description" content="First real paragraph with a link.">'));
assert.ok(!page08.includes('devlog-lede'), 'ingen lede när summary saknas');
assert.ok(listHtml([p08]).includes('First real paragraph with a link.'));
assert.equal(firstParagraph('<!-- c -->\n\n## H\n\n- l\n\nReal one.\n\nSecond.'), 'Real one.');
assert.ok(firstParagraph('word '.repeat(100)).endsWith('...') && firstParagraph('word '.repeat(100)).length <= 163);

// Lästid
assert.equal(readingTime('word '.repeat(400)), '2 min read');
assert.equal(readingTime('hi'), '1 min read');
assert.equal(readingTime('<!-- ' + 'x '.repeat(2000) + ' -->\nhi'), '1 min read', 'kommentarer räknas inte');
const long = { ...posts[0], body: 'word '.repeat(800), minutes: readingTime('word '.repeat(800)) };
assert.ok(pageHtml(long).includes('4 min read') && listHtml([long]).includes('4 min read'), 'lästid i header och kort');

// Omslag: sidan och kortet
const p09 = r2.posts.find(p => p.slug === '2026-09');
const page09 = pageHtml(p09);
assert.ok(page09.includes('<figure class="devlog-cover"><img src="assets/devlog/img/c.jpg" alt="A red car">'), 'omslag under rubriken');
assert.ok(page09.includes('<meta property="og:image" content="https://filip.renemark.se/assets/devlog/img/c.jpg">'), 'og:image från cover');
assert.ok(listHtml([p09]).includes('<img class="devlog-thumb" src="{{ROOT}}assets/devlog/img/c.jpg" alt=""'), 'miniatyr på kortet');
assert.ok(pageHtml(p08).includes('og:image" content="https://filip.renemark.se/assets/images/preview.jpg'), 'standardbild utan cover');

// ---------- Helskärmssidan ----------
assert.ok(pageHtml(posts[0]).includes('<title>December &lt;b&gt; |'));
const page = pageHtml(posts[0], posts[1], undefined);
assert.ok(page.includes('href="site/index.html#devlog"') && page.includes('>Home<'), 'Back och Home finns');
assert.ok(page.includes('rel="prev"') && page.includes('posts/2026-10.html') && !page.includes('rel="next"'), 'bara äldre grannen');
assert.ok(pageHtml(posts[1], undefined, posts[0]).includes('rel="next"'));
assert.ok(!pageHtml(posts[0]).includes('devlog-pager'), 'ingen pager utan grannar');
assert.ok(page.includes('<h1 class="display">December &lt;b&gt;</h1>') && page.includes('Newest &amp; best'));
assert.ok(!page.includes('<dialog') && !/<script[^>]+src=/.test(page), 'inget dialog-element och inga externa skript');
// Skip-länken måste ha hela sökvägen eftersom <base> pekar på repots rot.
assert.ok(page.includes('<a class="skip-link" href="assets/devlog/posts/2026-12.html#postBody">'), 'skip-länk med full sökväg');
assert.ok(page.includes('id="postBody" class="devlog-body" tabindex="-1">'), 'mål för skip-länken kan få fokus');
assert.ok(!/href="#/.test(page), 'inga bara #-länkar på sidan');
assert.ok(page.includes('<link rel="canonical" href="https://filip.renemark.se/assets/devlog/posts/2026-12.html">'));
for (const tag of ['og:type" content="article"', 'og:title" content="December &lt;b&gt;"', 'og:description" content="Newest &amp; best"', 'name="twitter:card"']) assert.ok(page.includes(tag), tag);
assert.ok(page.includes('class="devlog-copy" hidden'), 'kopiera-länk-knappen är dold utan JS');
assert.ok(page.includes('href="site/index.html#work">C</a>'), 'projektchips länkar till Work på sidan');
// Innehållsförteckning bara vid 4+ h2.
const toc = (n) => pageHtml({ ...posts[0], body: Array.from({ length: n }, (_, i) => `## Part ${i + 1}\n\ntext`).join('\n\n') });
assert.ok(!toc(3).includes('<nav class="devlog-toc"'), 'ingen TOC med 3 h2');
assert.ok(toc(4).includes('<nav class="devlog-toc"') && toc(4).includes('href="assets/devlog/posts/2026-12.html#part-3"') && toc(4).includes('id="part-3"'), 'TOC med 4 h2');
// Dubbla rubriker får unika id.
assert.deepEqual(renderMarkdown('## Same\n\n## Same').headings.map(h => h.id), ['same', 'same-2']);
// Attribut escapas (citattecken i titel, alt, projektnamn).
const evil = { ...posts[0], title: 'A "quoted" <t>', projects: ['P"1'], blurb: 'x" onload="y', summary: 'x" onload="y', cover: 'assets/a.jpg', coverAlt: 'alt" onerror="z' };
const evilPage = pageHtml(evil), evilList = listHtml([evil]);
assert.ok(!/onload="y|onerror="z|P"1/.test(evilPage + evilList), 'inga okapslade attribut');
assert.ok(evilPage.includes('onload=&quot;y') && evilPage.includes('P&quot;1'));

// ---------- Årsrubriker (fler än 6 inlägg) ----------
const many = Array.from({ length: 7 }, (_, i) => ({ ...posts[0], slug: `2026-${String(12 - i).padStart(2, '0')}`, month: i < 6 ? `2026-${String(12 - i).padStart(2, '0')}` : '2025-12' }));
const manyList = listHtml(many);
assert.ok(manyList.includes('<h3 class="devlog-year-title">2026</h3>') && manyList.includes('<h3 class="devlog-year-title">2025</h3>') && manyList.includes('<h4 class="card-title">'), 'årsrubriker och h4-kort');
assert.equal(manyList.match(/devlog-year-title/g).length, 2);

// ---------- {{ROOT}} i båda startsidorna ----------
const shell = '<!-- @sections -->\nold\n<!-- @/sections -->\n<!-- @footer -->\nold\n<!-- @/footer -->';
const parts = { sections: listHtml([p09]) + '\n<a href="{{DRIVE}}">d</a>', footer: 'f' };
const standalone = applyParts(shell, parts, { drive: '../index.html', root: '../' });
const rootPage = applyParts(shell, parts, { drive: '#top', root: '' });
assert.ok(standalone.includes('href="../assets/devlog/posts/2026-09.html"') && standalone.includes('src="../assets/devlog/img/c.jpg"') && !standalone.includes('{{'), 'site/index.html får ../');
assert.ok(rootPage.includes('href="assets/devlog/posts/2026-09.html"') && rootPage.includes('src="assets/devlog/img/c.jpg"') && !rootPage.includes('{{') && !rootPage.includes('href="../assets'), 'index.html får inget prefix');
assert.throws(() => applyParts('<p>no markers</p>', parts, { drive: '', root: '' }), /Markör/);

// ---------- new-devlog ----------
assert.equal(nextMonth(['2026-11', '2026-12']), '2027-01');
assert.equal(nextMonth(['2026-03', 'junk']), '2026-04');
const d3 = newDir();
put('_template.md', fs.readFileSync(new URL('../assets/devlog/_template.md', import.meta.url), 'utf8'), d3);
const made = createPost(d3, '2027-01');
const madeText = fs.readFileSync(made, 'utf8');
assert.ok(/^title: January 2027 /m.test(madeText) && /^month: 2027-01$/m.test(madeText) && /^draft: true$/m.test(madeText), 'mallen fylls i och är utkast');
assert.throws(() => createPost(d3, '2027-01'), /finns redan/, 'skriver inte över');
assert.throws(() => createPost(d3, '2027-1'), /ÅÅÅÅ-MM/);
assert.equal(loadPosts(d3).drafts[0], '2027-01', 'nytt inlägg är ett dolt utkast');
// Själva mallen ska gå att köra genom parsern utan fel.
const tplMeta = parseFrontmatter(fs.readFileSync(new URL('../assets/devlog/_template.md', import.meta.url), 'utf8'));
assert.equal(tplMeta.meta.draft, true);
assert.ok(!mdToHtml(tplMeta.body).includes('&lt;!--'), 'mallens kommentarer visas inte');


// ---------- Runda 2 ----------
// safeUrl: styrtecken, nollbredd och blanksteg i schemat räknas bort före kontrollen.
assert.equal(safeUrl('java\tscript:alert(1)'), false, 'tabb i schemat');
assert.equal(safeUrl('java\u0000script:alert(1)'), false, 'NUL i schemat');
assert.equal(safeUrl('\u200bjavascript:alert(1)'), false, 'nollbredd före schemat');
assert.equal(safeUrl('jav\u200ba\u00adscript:x'.replace('\u00ad', '')), false, 'nollbredd i schemat');
assert.equal(safeUrl('\u0085/\u200b/evil.com'), false, '// med dolda tecken');
assert.equal(safeUrl(' \u200b\ufeff '), false, 'bara dolda tecken är tomt');
assert.equal(safeUrl('assets/a.jpg'), true);
assert.equal(safeUrl('https://example.com/x'), true);
// Titel efter URL:en.
const titled = mdToHtml('[w](https://example.com "Hello there") ![p](assets/a.jpg "A tip")');
assert.ok(titled.includes('<a href="https://example.com" title="Hello there" target="_blank"'), 'länk med titel');
assert.ok(titled.includes('<img src="assets/a.jpg" alt="p" title="A tip"'), 'bild med titel');
assert.ok(mdToHtml('![A cat](assets/a.jpg "Tip")').includes('<figure><img src="assets/a.jpg" alt="A cat" title="Tip" loading="lazy"><figcaption>A cat</figcaption></figure>'), 'bild med titel är fortfarande figur');
// Fet med kursiv inuti.
assert.ok(mdToHtml('**bold *it* x**').includes('<strong>bold <em>it</em> x</strong>'), 'kursiv inuti fet');
assert.equal(mdToHtml('**a** and **b**'), '<p><strong>a</strong> and <strong>b</strong></p>', 'två feta i rad');
// Glesa listor förblir en lista.
assert.equal(mdToHtml('- a\n\n- b\n\n- c'), '<ul><li>a</li><li>b</li><li>c</li></ul>', 'gles lista');
assert.equal(mdToHtml('- a\n\ntext\n\n- b').match(/<ul>/g).length, 2, 'stycke mellan listor delar dem');
// Rubriknivåer.
assert.ok(mdToHtml('## A\n\n#### B').includes('<h3 id="b">B</h3>'), '#### blir h3');
assert.ok(!/<h4/.test(mdToHtml('## A\n\n##### B\n\n###### C')), 'ingen h4 i brödtexten');
assert.ok(mdToHtml('### Start').startsWith('<h2'), 'första rubriken hoppar inte över nivå');
assert.ok(mdToHtml('> ## Inside\n> text').includes('<blockquote><p><strong>Inside</strong></p>'), 'rubrik i citat blir fet');
assert.ok(!/<h\d/.test(mdToHtml('> ## Inside')), 'ingen rubrik i citat');
assert.deepEqual(renderMarkdown('> ## Q\n\n## Real').headings.map(h => h.id), ['real'], 'citatets rubrik hamnar inte i TOC');
// Platshållare och saknad cover.
const d4 = newDir();
const root4 = newDir();
fs.mkdirSync(path.join(root4, 'assets/devlog/img'), { recursive: true });
fs.writeFileSync(path.join(root4, 'assets/devlog/img/ok.jpg'), 'x');
put('2026-01.md', '---\ntitle: January [fill in]\nmonth: 2026-01\n---\nx', d4);
put('2026-02.md', '---\ntitle: Feb\nmonth: 2026-02\nsummary: [fill in one sentence]\n---\nx', d4);
put('2026-03.md', '---\ntitle: Mar\nmonth: 2026-03\nprojects: [Project one, Real]\n---\nx', d4);
put('2026-04.md', '---\ntitle: "[fill in]"\nmonth: 2026-04\ndraft: true\n---\nx', d4);
put('2026-05.md', '---\ntitle: May\nmonth: 2026-05\ncover: assets/devlog/img/missing.jpg\ncoverAlt: a\n---\nx', d4);
put('2026-06.md', '---\ntitle: Jun\nmonth: 2026-06\ncover: assets/devlog/img/ok.jpg\ncoverAlt: a\n---\nx', d4);
const r4 = loadPosts(d4, root4);
assert.deepEqual(r4.posts.map(p => p.slug).sort(), ['2026-05', '2026-06'], 'platshållare publiceras inte, utkast med platshållare är ok');
assert.equal(r4.problems.length, 3, 'title, summary och projects med platshållare');
assert.ok(r4.problems.some(p => /2026-01\.md.*title/.test(p)) && r4.problems.some(p => /2026-02\.md.*summary/.test(p)) && r4.problems.some(p => /2026-03\.md.*projects/.test(p)));
assert.ok(r4.warnings.some(w => /2026-05\.md.*finns inte/.test(w)), 'saknad cover-fil varnar');
assert.ok(!r4.warnings.some(w => /2026-06\.md/.test(w)), 'befintlig cover varnar inte');
// Pager, kopiera-länk, TOC i rutnätet.
const pg = pageHtml(posts[1], undefined, posts[0]);
assert.ok(pg.includes('>Newer post<') && !/Next month|Previous month/.test(pg));
assert.ok(page.includes('>Older post<'));
assert.ok(page.includes('class="visually-hidden devlog-copy-status" role="status"'), 'statusyta för kopiera-länk');
assert.ok(/clipboard\.writeText[\s\S]*\.catch\(/.test(page) && page.includes("'Link copied'"), 'kopiera-länk har catch och meddelande');
assert.ok(page.includes('IntersectionObserver') && page.includes('aria-current'), 'TOC markerar nuvarande avsnitt');
const t4 = toc(4);
const bodyAt = t4.indexOf('id="postBody"'), navAt = t4.indexOf('<nav class="devlog-toc"'), endAt = t4.indexOf('</nav>', navAt);
assert.ok(t4.includes('class="devlog-body has-toc"') && bodyAt >= 0 && navAt > bodyAt && t4.indexOf('<h2', bodyAt) > endAt, 'TOC är första barnet i rutnätet');
assert.equal(t4.match(/class="devlog-toc"/g).length, 1, 'bara en TOC i koden');
assert.ok(!toc(3).includes('has-toc') && toc(3).includes('class="devlog-body"'), 'ingen has-toc utan TOC');

assert.equal(monthLabel('2026-12'), 'December 2026');
console.log('devlog: alla tester gick bra');
