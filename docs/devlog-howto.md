# Devlog: add a post in 3 steps

One post per month, one markdown file per month.

1. Run `node site/new-devlog.mjs` (next month) or `node site/new-devlog.mjs 2027-01` (a specific month). It creates `assets/devlog/2027-01.md` from the template with the month and title filled in. It never overwrites an existing file. The new post is a draft (`draft: true`), so it stays hidden until you delete that line.
2. Fill in the file. The template asks for: Shipped (one line per project, a verb and an outcome), Proof (one screenshot, clip or number, with alt text), Stuck on, Learned, Next month (two bullets), optional Time spent, and one `Off-screen:` line. Rule for that line: nothing about health, money or other people. Delete the `draft: true` line when it is ready.
3. Run `node site/gen-devlog.mjs` (works from any folder). It writes `assets/devlog/posts/2027-01.html`, updates the list, runs `node site/gen-pages.mjs` for you and prints which drafts are still hidden. Open `site/index.html`, check the Devlog section, then commit the `.md`, the generated `.html` files and the two start pages.

## Top block

```
---
title: "A title"          # quote it if it has a colon or " #"
month: 2027-01            # must match the file name
summary: One sentence.    # shown on the card and when the link is shared; empty = first paragraph
projects: [Project one, "Name, with comma"]
cover: assets/devlog/img/2027-01.jpg      # optional, path from the repo root
coverAlt: What the cover picture shows     # needed if there is a cover
draft: true               # true or yes hides the post
---
```

Only `projects` is a list (`[a, b]` or `- a` lines). Everything else is plain text. A missing title or month, or a month that differs from the file name, stops the generator with an error. A `#` comment after a value is ignored.

## Supported markdown

- `##` headings (a `#` heading also becomes h2), paragraphs, `---` rule.
- `-` and `1.` lists, one level or more nested by indenting two or more spaces.
- `**bold**`, `*italic*`, `` `code` ``, `[text](url)`, `![alt](assets/devlog/img/pic.jpg)`.
- Fenced code blocks with three backticks (optionally a language). Nothing inside is formatted.
- `> quote`.
- Simple tables: a header row, a `|---|---|` row, then rows. Use `:--` or `--:` for alignment.
- Video: `![What the clip shows](assets/devlog/img/clip.mp4)` (or `.webm`) becomes a video with controls, muted, loading only its metadata. The alt text is the caption.
- A paragraph that only holds an image or video becomes a wide figure with the alt text as caption.
- `<!-- comments -->` are removed. Other raw HTML is shown as text on purpose.
- Links may contain one level of parentheses. Only `http(s):`, `mailto:`, relative paths and `#anchors` are allowed. Links starting with `//` or `javascript:` are dropped.
- Not supported: footnotes, images inside links, tables inside lists.

Put images and clips in `assets/devlog/img/` and always write an alt text.

## What the generator adds

- A reading time ("4 min read") on the card and in the post header.
- The cover as a wide image under the header and a thumbnail on the card.
- Project chips that link to the Work section.
- A table of contents when a post has 4 or more `##` headings.
- Year headings in the list once there are more than 6 posts.
- A "Copy link" button (needs JavaScript, hidden otherwise), a month label and a reading progress line in the top bar (also JavaScript only; both stay still with reduced motion).
- Canonical link, Open Graph and Twitter card tags. The share image is the cover, or the site preview picture.
- Previous and next month links at the bottom.

Each post opens as its own full-screen reading page (`assets/devlog/posts/YYYY-MM.html`), a plain link that works without JavaScript. Newest post is listed first.

Nothing is tracked. The only thing loaded from another site is the Bungee font from Google Fonts, the same as on the rest of the site. Tests: `node tests/devlog.test.mjs`.
