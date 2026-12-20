# Devlog: add a post in 3 steps

One post per month, one markdown file per month.

1. Copy `assets/devlog/_template.md` to `assets/devlog/2027-01.md` (year-month). Fill in the top block (title, month, summary, projects) and the three sections. Remove the `draft: true` line when it is ready to show. Posts with `draft: true` stay hidden.
2. Run `node site/gen-devlog.mjs` from the repo root. It writes `assets/devlog/posts/2027-01.html`, updates the list, and runs `node site/gen-pages.mjs` for you.
3. Open `site/index.html` (or `index.html`), check the Devlog section, then commit the `.md`, the generated `.html` files and the two start pages.

Markdown supported: `##` headings, paragraphs, `-` lists, `1.` lists, `[text](url)`, `![alt](assets/devlog/img/pic.jpg)`, `**bold**`, `*italic*`. Raw HTML is shown as text on purpose. Put images in `assets/devlog/img/` and always write an alt text.

Each post opens as its own full-screen reading page (`assets/devlog/posts/YYYY-MM.html`), a plain link that works without JavaScript. A paragraph that contains only an image becomes a wide figure with the alt text as caption. Previous and next month links are added at the bottom automatically.

Newest post is listed first. Nothing is tracked and nothing loads from other sites. Test: `node tests/devlog.test.mjs`.
