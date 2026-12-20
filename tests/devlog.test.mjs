// Kör: node tests/devlog.test.mjs   (inga beroenden). Kollar utkast, ordning och HTML-escapning i site/gen-devlog.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPosts, mdToHtml, listHtml, pageHtml, parseFrontmatter, monthLabel } from '../site/gen-devlog.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devlog-'));
const put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
put('2026-10.md', '---\ntitle: October\nmonth: 2026-10\nsummary: Older\nprojects: [A, B]\n---\nHello');
put('2026-12.md', '---\ntitle: "December <b>"\nmonth: 2026-12\nsummary: Newest & best\nprojects:\n  - C\n---\nText');
put('2026-11.md', '---\ntitle: November\nmonth: 2026-11\ndraft: true\n---\nSecret');
put('_template.md', '---\ntitle: T\nmonth: 2026-01\n---\n');
put('2027-13.md', '---\ntitle: Bad month\nmonth: 2027-13\n---\n');

const { posts, problems } = loadPosts(dir);
assert.deepEqual(posts.map(p => p.slug), ['2026-12', '2026-10'], 'nyast först, utkast och mall borta');
assert.equal(problems.length, 1, 'ogiltig månad rapporteras');
assert.deepEqual(posts[1].projects, ['A', 'B']);
assert.deepEqual(posts[0].projects, ['C'], 'lista med bindestreck');
assert.ok(!listHtml(posts).includes('Secret') && !listHtml(posts).includes('November'));

const list = listHtml(posts);
assert.ok(list.includes('December &lt;b&gt;') && !list.includes('<b>'), 'titel escapas');
assert.ok(list.includes('Newest &amp; best'));
assert.ok(list.indexOf('2026-12') < list.indexOf('2026-10'));

const html = mdToHtml('# Head\n\nSome **bold** and *it* <script>alert(1)</script>\n\n- one\n- [two](https://example.com)\n\n[bad](javascript:alert(1)) ![pic](assets/devlog/img/a.jpg)');
assert.ok(html.includes('<h2>Head</h2>') && html.includes('<strong>bold</strong>') && html.includes('<em>it</em>'));
assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'), 'rå HTML escapas');
assert.ok(!/href="javascript/i.test(html), 'javascript-länkar blockeras');
assert.ok(html.includes('<ul><li>one</li><li><a href="https://example.com"'));
assert.ok(html.includes('<img src="assets/devlog/img/a.jpg" alt="pic"'));
assert.ok(mdToHtml('"quote" `<x>`').includes('<code>&lt;x&gt;</code>'));
assert.ok(pageHtml(posts[0]).includes('<title>December &lt;b&gt; |'));
// Helskärmssidan: Back/Home, förra/nästa månad, bildtext, ingen dialog.
const page = pageHtml(posts[0], posts[1], undefined);
assert.ok(page.includes('href="site/index.html#devlog"') && page.includes('>Home<'), 'Back och Home finns');
assert.ok(page.includes('rel="prev"') && page.includes('posts/2026-10.html') && !page.includes('rel="next"'), 'bara äldre grannen');
assert.ok(pageHtml(posts[1], undefined, posts[0]).includes('rel="next"'));
assert.ok(!pageHtml(posts[0]).includes('devlog-pager'), 'ingen pager utan grannar');
assert.ok(page.includes('<h1 class="display">December &lt;b&gt;</h1>') && page.includes('Newest &amp; best'));
assert.ok(!page.includes('<script') && !page.includes('<dialog'), 'sidan funkar utan JS');
assert.ok(mdToHtml('![A cat](assets/devlog/img/a.jpg)').includes('<figure><img src="assets/devlog/img/a.jpg" alt="A cat" loading="lazy"><figcaption>A cat</figcaption></figure>'), 'ensam bild blir figur');
assert.ok(mdToHtml('Text ![pic](assets/a.jpg) mer').startsWith('<p>'), 'bild i löpande text förblir stycke');
assert.equal(monthLabel('2026-12'), 'December 2026');
assert.equal(parseFrontmatter('no frontmatter').body, 'no frontmatter');
console.log('devlog: alla tester gick bra');
