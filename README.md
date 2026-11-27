# Warmup Watcher

A Chrome extension that warms up a social account the way a human would: it opens a feed, watches each clip for a random stretch of time, optionally likes and comments, then moves on to the next one.

Built for TikTok, YouTube Shorts, YouTube long-form, Instagram Reels and Facebook Reels.

Runs entirely in your browser. No server, no account, no telemetry. The only optional network calls go straight from your machine to Google's Gemini API, and only if you turn the AI commenter on and supply your own key.

---

## Table of contents

- [What it does](#what-it-does)
- [Features](#features)
- [Install](#install)
- [Quick start](#quick-start)
- [Settings reference](#settings-reference)
- [Comment modes](#comment-modes)
  - [Random words mode (no API key)](#random-words-mode-no-api-key)
  - [AI mode (Gemini)](#ai-mode-gemini)
  - [Which one should I use](#which-one-should-i-use)
- [YouTube rounds](#youtube-rounds)
- [Auto search](#auto-search)
- [How it works](#how-it-works)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [Debugging tools](#debugging-tools)
- [Updating the selectors](#updating-the-selectors)
- [Privacy](#privacy)
- [Limitations](#limitations)
- [Disclaimer](#disclaimer)
- [Changelog](#changelog)
- [License](#license)

---

## What it does

You press Start. The extension:

1. Opens a feed (or a search result, if auto search is on).
2. Watches the clip for a random duration between your min and max.
3. Optionally likes it and/or posts a comment.
4. Moves to the next clip.
5. Repeats until you press Stop.

That's the whole loop. There's a timer, counters for what it did, and a status line telling you exactly what it's up to at any moment. Nothing is hidden.

The point isn't to farm views. It's to give a new or dormant account a plausible browsing history so the algorithm has something to work with — and to keep that history in a niche you choose instead of whatever the default feed throws at you.

## Features

- **Randomized watch time.** Every clip gets a fresh duration between your min and max, so the pattern isn't a fixed interval.
- **Clip-length awareness.** If a clip is shorter than your minimum, it's watched to the end instead of being skipped early.
- **Five platforms.** TikTok, YouTube Shorts, YouTube long-form, Instagram Reels, Facebook Reels.
- **Auto search with random suffixes.** Rotates your keywords and appends random modifiers ("funny moments", "fails", "clutch moments"...) so you never search the same phrase twice.
- **Seen-video memory.** The last 400 opened videos are remembered and skipped, so auto search doesn't loop back to the same clips.
- **Auto like** with an adjustable chance. Only ever likes, never un-likes.
- **Auto comment in two modes**, mutually exclusive:
  - Local, no API key, builds the comment from the video title.
  - AI, using your own Gemini key.
- **YouTube rounds.** Control how many Shorts and how many long videos to watch, and which type to start with. `0` turns a type off, `99` is unlimited.
- **Live status.** Timer, progress bar, per-clip countdown, and a status line that names every step.
- **Zero dependencies.** Plain JavaScript, no build step, no framework, no bundler.

## Install

This is an unpacked extension. There's no store listing, so you install it manually. It takes about a minute.

1. Download or clone this repository, or grab the ZIP and unpack it into a folder you'll keep.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. The extension appears in your toolbar. Click the puzzle-piece icon and pin it so it stays visible.
6. Open TikTok, YouTube, Instagram or Facebook and **reload that page once**. Content scripts only attach on load, so the tab you already had open won't work until you refresh.

Works in Chrome and other Chromium browsers (Edge, Brave, Vivaldi, Opera). Firefox needs `manifest.json` adjustments and isn't supported as-is.

> After editing any file, go back to `chrome://extensions` and hit the reload arrow on the extension card, then reload your feed tab. Edits don't apply live.

## Quick start

1. Open TikTok, YouTube Shorts, Instagram Reels or Facebook Reels.
2. Click the extension icon.
3. Leave the defaults (15-30 seconds) or set your own range.
4. Turn on **Move to next clip**.
5. Press **Start warmup**.
6. Keep the tab in the foreground — in a separate window is fine, minimized or fully hidden is not (browsers pause video in hidden tabs).

If you press Start while you're not on a supported site, the extension opens YouTube for you.

Press **Stop warmup** at any time. The counters persist, so you can resume later or reset them with **Reset counters**.

## Settings reference

### Watch each clip

- **MIN / MAX** — the random range in seconds, 5 to 120 each. The extension picks a fresh value inside that range for every clip. If a clip is shorter than the chosen time, it's watched to the end instead.
- Keep the range reasonably wide. A fixed 20-20 looks mechanical.

### YouTube rounds

- **SHORTS** and **LONG** — how many of each type to watch before switching.
- `0` = this type is never played. `99` = unlimited, never switches away.
- **Start with Shorts / Start with long** — which type the session begins with. If the chosen type is set to `0`, the other one is used automatically.
- Detailed behavior in [YouTube rounds](#youtube-rounds).

### Move to next clip

On by default. After each watch, the extension tries the site's own next button, then the arrow-down key, then scrolling the feed. If all three fail, the status line says so instead of hanging.

Turn this off if you want to stay on one video and just watch it repeatedly.

### Like videos

YouTube only, with an adjustable chance.

- Only presses Like on videos that aren't already liked (`aria-pressed="false"`).
- Never un-likes.
- Fires at a random moment between 2.5 and 6 seconds into the clip, capped at 70% of the clip length.
- Set the chance below 100 if you don't want a perfectly liked history.

### Auto comment

YouTube only. Two modes that exclude each other — turning one on turns the other off and greys it out.

- **Comment chance** — 0 to 100%, applied to every clip. 60% is a sensible default; lower it if you're hitting API rate limits or want a sparser history.

Full details in [Comment modes](#comment-modes).

### Auto search

When on, every N clips the extension runs a search instead of using the feed.

- **Keywords** — one per line, from your niche.
- **Add random words** — appends a random modifier to the keyword so the phrase is never identical twice.
- **New search every** — how many clips between searches, 1 to 100.

Full details in [Auto search](#auto-search).

## Comment modes

Comments are YouTube only, because the comment UI differs wildly across platforms and YouTube is the one with a stable, scriptable editor.

Both modes respect the comment chance roll and both go through the same five-step flow: open the comment section, click into the box, produce text, type it, submit. They differ only in where the text comes from.

**The modes are mutually exclusive by design.** The popup disables the inactive toggle, and the content script treats AI mode as authoritative, so a stale storage state can't cause a double comment.

### Random words mode (no API key)

Fully offline. No key, no network, no cost.

How it builds a comment:

1. Reads the video title.
2. Strips punctuation, drops words under 3 characters, drops stopwords ("the", "and", "with"...), drops pure numbers, and removes duplicates.
3. Prefers words of 4+ characters, because those tend to be the actual subject rather than filler.
4. Drops a random keyword into one of twelve reaction templates: `"the ___ part got me"`, `"___ never disappoints"`, `"insane ___"`, `"didn't expect that ___"`.
5. If the title yields nothing usable, falls back to a generic tone bank.
6. Shorts get the short, punchy pool. Long videos get a calmer pool ("worth the watch", "quality content").
7. Checks the last 80 comments and picks something not already used.
8. Capitalizes the first letter.

You can supply your own material in the popup:

- **A single word** is treated as a keyword and pushed through a template.
- **A full line** (anything containing a space) is posted verbatim.

So `goated` becomes `"Goated is unreal"`, while `this is actually so good` is posted exactly as written. Mix both.

**Strengths:** free, instant, no rate limits, works with the network off, never repeats within 80 comments.

**Weaknesses:** the templates are finite, so a heavy session will start to sound familiar. Keyword extraction only shines on descriptive titles — on something like "Day 412" it drops straight to the generic pool.

**Make it better:** add ten or twenty phrases in your own voice to the custom box, and extend the `TEMPLATES` array in `content.js`. Both take a minute and lift quality more than anything else you can do to this mode.

### AI mode (Gemini)

Sends the video title, channel name and description to Google's Gemini API and uses the reply as the comment.

Setup:

1. Get a free key at https://aistudio.google.com/apikey
2. Paste it into the popup field.
3. Press **test**. You'll see the generated sample comment or the exact error.
4. Optionally set a style — "short, hyped, gamer slang", "one word only", "ask a question" — and a model.

Notes:

- The key lives in `chrome.storage.local` on your machine. It's never sent anywhere except Google's endpoint.
- The editor is opened and focused **before** the API call fires, so the box is ready when the text arrives.
- Model field: leave it on `auto` unless you have a reason. `gemini-2.5-flash-lite` is the cheapest and has the most headroom on the free tier.
- **If the key is missing, invalid, or rate limited, the extension falls back to a local comment** instead of skipping, and the status line reports the failure. You still get a comment.
- Free-tier limits are per-minute and per-day. On a `429`, drop the comment chance, switch to the lite model, or use random mode.
- Output is capped at 120 characters and stripped of wrapping quotes and newlines.

### Which one should I use

| | Random words | AI |
|---|---|---|
| API key | no | yes |
| Cost | free | free tier, then paid |
| Rate limits | none | yes |
| Sounds unique | limited pool | yes |
| Fits the actual video | only with a descriptive title | yes |
| Works offline | yes | no |
| Setup effort | none | 2 minutes |

Start with random mode. Move to AI if the comments start feeling samey, and keep random mode as the fallback for when you run out of quota.

## YouTube rounds

Rounds let you shape a session into a pattern instead of an endless single feed.

- `Shorts 3`, `Long 5` → three Shorts, then five long videos, then repeat.
- `Shorts 99`, `Long 5` → Shorts forever, never switches.
- `Shorts 0`, `Long 5` → long videos only.
- `Shorts 3`, `Long 0` → Shorts only, and since the other type is off it just keeps going after the round.
- Both `0` → nothing plays, and the popup warns you.

The round counter resets on every switch. Long videos are opened from the YouTube home page's recommendations, so no search is required for them — though if auto search is on, every switch runs a new search instead.

Rounds apply to YouTube only. TikTok, Instagram and Facebook just scroll their feeds.

## Auto search

Off by default. When enabled, every N clips the extension runs a fresh search rather than taking whatever the feed offers.

- Keywords are picked at random from your list.
- With **Add random words** on, a modifier is appended: `"gta 6"` becomes `"gta 6 funny moments"`, `"crazy gta 6 fails"`, `"gta 6 clutch moments"`, and so on. Roughly 70% get a suffix, 30% also get a prefix.
- The last 100 generated queries are remembered so the same phrase isn't reused.
- A random result from the first 15 hits is opened, preferring one not in the seen list. After 12 seconds of nothing new, previously seen videos are allowed.
- If a search yields nothing after 20 seconds, it falls back to the feed.

Tips:

- Use keywords from your actual niche. Generic keywords produce generic history.
- Keep it to a handful of keywords. Fifty keywords spread the signal thin.
- Instagram searches by hashtag, so non-alphanumeric characters are stripped.
- Set the interval sensibly — every 3 clips is aggressive, every 15 is relaxed.

## How it works

A short technical outline, so the code isn't a black box.

`popup.js` owns the configuration and writes it to `chrome.storage.local`. `content.js` reads that storage, watches for changes, and runs the loop on the active tab. `background.js` is a thin service worker: it answers the tab-id handshake and proxies Gemini calls, so the API key never sits in the page context.

The loop is guarded by a monotonically increasing `loop` counter. Every async step re-checks it, so a Stop press or a navigation invalidates in-flight work immediately rather than letting it land on the wrong video.

Watch durations are clamped against `video.duration` so short clips finish naturally. Comments fire at the start of the clip and are awaited (with a 9-second ceiling) before navigation, so the tab never leaves mid-comment.

Likes are matched on buttons whose `aria-label` *starts with* "like this video" — the plain `includes` check also matches "dislike this video" and would hit the wrong button.

Navigation is three-tiered: the site's own next control, then a synthesized `ArrowDown`, then a scroll of the nearest scrollable ancestor. Success is verified by checking whether the video element or its source actually changed.

## Project structure

```
warmup-extension/
├── manifest.json    MV3 manifest, permissions, content script registration
├── background.js    service worker: tab handshake + Gemini proxy
├── content.js       the loop, navigation, likes, comments, local comment engine
├── popup.html       UI markup
├── popup.css        UI styles
├── popup.js         settings, storage, validation
└── README.md
```

Only four permissions: `storage`, plus host access to the four platforms and the Gemini endpoint. No `tabs` permission — the active tab is read from the popup context, which doesn't need it.

## Troubleshooting

**Nothing happens after Start.**
Did you reload the feed tab after installing? Content scripts only attach on page load. Reload and try again.

**Video doesn't play.**
Hidden tabs pause video. Keep the tab visible or in its own window. If autoplay is blocked, the extension retries muted and unmutes later.

**It won't move to the next clip.**
The site changed its DOM. Open the console and run the checks in [Debugging tools](#debugging-tools), then update the selectors per [Updating the selectors](#updating-the-selectors).

**Comments never post.**
Open the console and run `__warmupComment()`. It logs all five steps and names the one that failed. The status line in the popup reports failures too.

**`editor did not open`.**
Usually a stale page. Reload. If it persists on one specific video, that video may have comments disabled — the extension will report it and move on.

**`submit button never enabled`.**
The text landed but YouTube didn't register it as input. Usually the editor wasn't focused. Reload and retry.

**AI always fails with `429`.**
Free-tier quota. Lower the comment chance, switch the model to `gemini-2.5-flash-lite`, or use random mode.

**AI fails with `API key not valid`.**
The key is wrong or was deleted. Get a new one and press **test**.

**Everything stopped working after a YouTube update.**
Expected occasionally. See [Updating the selectors](#updating-the-selectors). The extension is deliberately selector-light, so breakage is usually one or two lines.

## Debugging tools

Open the feed's DevTools console (F12). The extension exposes:

- `__warmupComment()` — runs the full comment flow immediately on the current video, with step-by-step logging.
- `__warmupLocalComment()` — prints a locally generated comment for the current video without touching the DOM. Use this to judge template quality before committing to a session.

Every log line is prefixed `[warmup]`. The code has `L(...)` calls throughout the comment path. They're noisy by design; delete the `L` helper's body if you want them silent.

The popup's **test** button under the API key generates a sample comment from a fixed fake title and prints the result or the error inline.

## Updating the selectors

All brittle DOM knowledge sits in blocks near the top of `content.js`:

- `SELECTORS.next` — per-site next controls.
- `RESULTS` — per-site, per-format result links.
- `RECOMMENDED` — YouTube's related-video containers.
- `SEARCH_URL` — per-site search URL builders.
- `HOME_URL` — per-site feed URLs.

To fix a break, inspect the element on the live site, copy a stable selector (prefer `aria-label`, `data-e2e` or a path segment over generated class names), and replace the entry. Keep each list ordered most-specific first — the first match wins.

Comment selectors are separate, in `qPlaceholder()` and `qEditor()`, scoped to `ytd-comment-simplebox-renderer` with a page-wide fallback.

## Privacy

- No server, no analytics, no accounts.
- Settings, counters and the seen-video list live in `chrome.storage.local` and never leave your machine.
- The API key is stored there too, and is only transmitted to `generativelanguage.googleapis.com`.
- No page content is sent anywhere unless AI commenting is on and firing.
- Uninstalling the extension removes all stored data.

## Limitations

- **Chrome and Chromium only.** MV3 service worker, no Firefox port.
- **Comments are YouTube only.** Other platforms' comment UIs are too inconsistent to target reliably.
- **Likes are YouTube only** for the same reason.
- **Rounds are YouTube only.** Other sites just scroll.
- **Title-based comments need descriptive titles.** Vague titles fall back to the generic pool.
- **Visible tab required.** Hidden tabs pause video, so the loop stalls.
- **Selector drift.** Platform updates will eventually break navigation or commenting. That's a maintenance cost of the approach, not a bug.
- **No CAPTCHA handling.** If a platform challenges you, you handle it by hand.
- **One tab at a time.** Sessions are bound to the tab you started from.

## Disclaimer

Automating a platform can break its terms of service, and accounts that behave like bots get limited or suspended. Use this at your own risk, and not on an account you can't afford to lose.

Moderation matters more than volume. A realistic range, a comment chance under 100%, and a few of your own phrases will always beat a perfectly timed 24/7 run.

## Changelog

### 1.5.0
- Added local comment mode: title-keyword extraction, twelve reaction templates, tone-separated fallback banks, and an 80-comment anti-repeat buffer.
- Comment modes are now mutually exclusive, enforced in both the popup and the content script.
- Custom words and phrases for local mode (single word = keyword, full line = verbatim).
- AI mode now falls back to a local comment on a missing key or failed call instead of skipping.
- Removed the Swipe counter tile; the grid shows Watched, Liked and Comments. The counter still tracks internally.
- Local comment mode needs no key and no network.

### 1.4.0
- AI comments via Gemini, with editable model and style.
- Comment chance slider, comment counter.
- Editor opened before the API call so typing is instant.

### 1.3.0
- YouTube rounds (Shorts / Long, start mode, `0` = off, `99` = unlimited).
- Auto like with chance.

### 1.2.0
- Auto search with random suffixes and seen-video memory.

### 1.1.0
- Clip-length-aware watch durations.

### 1.0.0
- Initial release.

## License

MIT. Do what you want with it.
