# Edition Sieve

A browser extension for the Amazon Kindle store and Amazon book search. It separates real, edited editions of classic books from low-effort public-domain uploads.

Search "Pride and Prejudice" on Kindle and you get dozens of $0.99 uploads labeled "(Annotated)" or "Illustrated" mixed in with the Penguin, Oxford and Norton editions. Those publisher editions come with introductions, notes and real editing. Edition Sieve reads each result's publisher and contributor credits, gives the edition a score, labels it, and can hide or demote the junk.

## What it does

- **Labels every search result** with a small console-style badge:
  - **Scholarly:** a trusted imprint, usually with an introduction, notes or an editor.
  - **Publisher:** a real edition from a known house.
  - **Unverified:** an unfamiliar publisher with no warning signs.
  - **Low-effort:** a self-publishing platform, no publisher at all, or spam signals in the title.
- **Click a badge** to see the reasons behind the label, for example "+4 Trusted publisher: Penguin Classics, +2 Introduction by Tony Tanner."
- **Flags AI-generated editions** with a purple **AI** tag and lowers their score (see below).
- **Hides low-effort editions** by default. You can also hide unverified or AI-flagged ones, or sort the best editions to the top.
- **Product pages** get the same breakdown under the author line.
- **Publisher lists are editable** on the options page, along with the title spam words.

## How it works

Amazon's search results don't show the publisher, so the extension opens each result's product page in the background, two at a time with a short pause between them. It reads three things:

- the **Publisher** and **Series** fields from the product details, and
- the **byline**, where Amazon lists credits such as "(Introduction)," "(Editor)" and "(Translator)."

Each lookup is saved for 30 days, so repeat searches are instant. If Amazon shows a robot check, the extension stops immediately and tells you. Solve the check on any product page, then press **Resume**.

Nothing leaves your browser. There is no server, no analytics, and no account. The only permission is local storage on Amazon's own domains.

### Scoring

| Signal | Points |
|---|---|
| Publisher or series on the Trusted list | +4 |
| Publisher on the Reprint list (Dover, Wordsworth, Delphi…) | +1 |
| Publisher is a self-publishing platform (Independently published, CreateSpace, KDP…) | −4 |
| No publisher listed, or the publisher is just the author's name | −2 |
| Introduction, editor, notes, foreword or afterword credit | +2 each |
| Translator or illustrator credit | +1 each |
| Spam words in the title ("Annotated," "Illustrated," "Original Classic Edition"…) | −1 each, max −2 |
| Price of $0.99 / £0.99 / €0.99 or less | −1 |
| Title, description or credits say AI made it ("AI-illustrated," "ChatGPT," "Midjourney"…) | −3 · AI |
| Description reads like chatbot text: 3–4 stock phrases ("delve," "rich tapestry," "testament to"…) / 5 or more | −1 / −2 · AI |
| Audiobook edition uses Amazon's AI narration (Virtual Voice) | −1 · AI |

Credits cap at +4. Title, price and the softer AI signals (chatbot phrasing, Virtual Voice) are skipped for trusted publishers, since real publishers write florid blurbs too. An outright AI disclosure counts against everyone. Totals: **4+** Scholarly, **1 to 3** Publisher, **−1 to 0** Unverified, **−2 or less** Low-effort.

### AI detection

Amazon asks self-publishers whether a book is AI-generated but doesn't show the answer to shoppers, so the extension looks for visible hallmarks instead: listings that say outright they used AI, AI tools credited as contributors, descriptions stacked with stock chatbot phrasing or emoji, and AI-narrated audiobook editions. One or two stock phrases aren't enough, because human copywriters use them too. Any AI signal adds the AI tag. Both word lists are editable on the options page.

This catches the obvious cases, not all of them. An AI-written book with a plain description and no disclosure will get through.

Supported stores are amazon.com, .ca, .co.uk, .com.au, .in and .ie.

## Install

### Chrome, Edge, Brave, Arc

1. Download `edition-sieve-<version>.zip` from [Releases](../../releases) and unzip it, or clone this repo.
2. Go to `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder, the one that contains `manifest.json`.

Chrome only installs packaged extensions from the Chrome Web Store, so GitHub users have to load it unpacked. Chrome may show a developer-mode reminder at startup.

### Firefox (desktop 140+, Android 142+)

- **For testing:** go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and pick `manifest.json`. The add-on stays installed until Firefox restarts.
- **For a permanent install from GitHub:** the `.xpi` has to be signed by Mozilla. Signing is free and automated for self-distributed ("unlisted") add-ons: `npx web-ext sign --channel=unlisted --api-key=… --api-secret=…`. Attach the signed `.xpi` to a GitHub release, and anyone can install it by clicking the file.

### Safari (Mac, iPhone, iPad)

Safari needs the extension wrapped in an app with `xcrun safari-web-extension-converter`, built in Xcode, and distributed through Apple. Not done yet.

## Development

There is no build step. The extension is plain files:

```
manifest.json
src/rules.js      scoring, AI hallmarks + default word lists (pure functions)
src/parse.js      reads Amazon's product and search markup
src/content.js    badges, background lookups, cache, floating panel
src/content.css   badge styles
src/panel.css     floating panel styles (shadow DOM)
ui/               popup and options page
fonts/            Archivo Narrow + Space Mono (SIL Open Font License)
test/             jsdom tests against trimmed Amazon markup
```

Run the tests:

```
cd test && npm install && cd .. && node test/run.js
```

To package a release, zip everything except `test/`.

### When Amazon changes its pages

The parser tries Amazon's current layout first, then older ones, then a plain-text search of the product details. If badges start reading **Unreadable** or every publisher comes back empty, save a product page (File → Save Page As), trim it into `test/fixtures.js`, and update `src/parse.js` until the tests pass.

## License

MIT. Fonts are under the SIL Open Font License 1.1 (see `fonts/`).
