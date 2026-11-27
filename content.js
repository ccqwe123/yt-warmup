(() => {
  if (window.__warmupLoaded) return;
  window.__warmupLoaded = true;

  const host = location.hostname;
  const SITE = host.includes("tiktok") ? "tiktok" : host.includes("youtube") ? "youtube"
    : host.includes("instagram") ? "instagram" : "facebook";

  // ---- If a site changes its layout, edit these selectors/URLs ----
  const SELECTORS = {
    next: {
      tiktok: ['button[data-e2e="arrow-right"]'],
      youtube: ["#navigation-button-down button", 'button[aria-label="Next video"]'],
      instagram: ['[aria-label="Next"]'],
      facebook: ['[aria-label="Next card"]', '[aria-label="Next"]'],
    },
  };
  // search-result links, by site and by format (shorts / long / any)
  const RESULTS = {
    tiktok: { any: ['a[href*="/video/"]'] },
    youtube: { shorts: ['a[href^="/shorts/"]'], long: ['a[href^="/watch?v="]'],
               any: ['a[href^="/shorts/"]', 'a[href^="/watch?v="]'] },
    instagram: { any: ['a[href*="/reel/"]', 'a[href*="/p/"]'] },
    facebook: { shorts: ['a[href*="/reel/"]'], long: ['a[href*="/watch/"]', 'a[href*="/videos/"]'],
                any: ['a[href*="/reel/"]', 'a[href*="/watch/"]', 'a[href*="/videos/"]'] },
  };
  const RECOMMENDED = ['ytd-compact-video-renderer a[href^="/watch"]', 'yt-lockup-view-model a[href^="/watch"]',
    '#related a[href^="/watch"]', 'ytd-watch-next-secondary-results-renderer a[href^="/watch"]'];
  const SEARCH_URL = {
    tiktok: k => `https://www.tiktok.com/search/video?q=${encodeURIComponent(k)}`,
    youtube: k => `https://www.youtube.com/results?search_query=${encodeURIComponent(st.mode === "shorts" ? k + " shorts" : k)}`,
    instagram: k => `https://www.instagram.com/explore/tags/${encodeURIComponent(k.replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase())}/`,
    facebook: k => `https://www.facebook.com/search/videos?q=${encodeURIComponent(k)}`,
  };
  // random words added to your keyword so every search is different
  const SUFFIX = ["funny moments", "crazy moments", "best moments", "highlights", "fails", "insane clips",
    "reaction", "epic moments", "unexpected moments", "scary moments", "compilation", "cringe moments",
    "wild moments", "hilarious clips", "rage moments", "wtf moments", "best clips", "viral moments",
    "gameplay", "challenge", "funniest clips", "shocking moments", "clutch moments", "try not to laugh"];
  const PREFIX = ["funny", "crazy", "best", "insane", "epic", "viral", "unexpected", "hilarious", "wild", "scary"];
  const HOME_URL = {
    tiktok: "https://www.tiktok.com/foryou",
    youtube: "https://www.youtube.com/shorts",
    instagram: "https://www.instagram.com/reels/",
    facebook: "https://www.facebook.com/reel/",
  };
  // ------------------------------------------------------------------

  const DEFAULTS = {
    running: false, tabId: null, minSec: 15, maxSec: 30, moveNext: true,
    autoSearch: false, keywords: "", searchEvery: 8,
    watched: 0, swiped: 0, sinceSearch: 0, kwIndex: 0, pendingOpen: false,
    format: "any", randomWords: true, used: [], seen: [],
    autoLike: false, likeChance: 100, liked: 0,
    autoComment: false, commentChance: 60, commented: 0,
    randomComment: false, randWords: "", commentUsed: [],
    geminiKey: "", geminiModel: "gemini-2.5-flash", commentStyle: "",
    shortsMax: 3, longMax: 5, startMode: "shorts", mode: "shorts", modeCount: 0,
    note: "", clipStart: 0, clipEnd: 0, startedAt: 0, elapsedMs: 0,
  };
  let st = { ...DEFAULTS }, myTab = null, loop = 0, timer = null;
  let openCommentBtn = null, commentTask = null;

  const L = (...a) => console.log("[warmup]", ...a);          // remove these when it works
  const save = patch => { Object.assign(st, patch); return chrome.storage.local.set(patch); };
  const active = () => st.running && myTab !== null && st.tabId === myTab;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const keywords = () => String(st.keywords || "").split("\n").map(s => s.trim()).filter(Boolean);

  async function waitFor(fn, timeout = 6000, gap = 250) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const el = fn();
      if (el) return el;
      await sleep(gap);
    }
    return null;
  }

  // round limits: 0 = this type is off, 99 = unlimited
  const maxOf = m => (m === "shorts" ? st.shortsMax : st.longMax);
  const otherMode = m => (m === "shorts" ? "long" : "shorts");

  const YT_HOME_LONG = "https://www.youtube.com/";
  const pageType = () => location.pathname.startsWith("/shorts") ? "shorts"
    : location.pathname.startsWith("/watch") ? "long" : "other";

  // Get onto a page that matches the current mode (search if enabled, otherwise the feed)
  async function enterMode(id) {
    if (st.autoSearch && keywords().length) return doSearch();
    if (st.mode === "shorts") {
      await save({ pendingOpen: false, note: "Opening YouTube Shorts" });
      location.href = HOME_URL.youtube;
    } else {
      await save({ pendingOpen: true, note: "Opening YouTube" });
      if (location.pathname === "/") return openResult(id);
      location.href = YT_HOME_LONG;
    }
  }
  async function recover(id) {                       // no video after several tries
    if (SITE === "youtube") return enterMode(id);
    if (st.autoSearch && keywords().length) return doSearch();
    await save({ note: "No video here, opening the feed" });
    location.href = HOME_URL[SITE];
  }

  const pick = a => a[Math.floor(Math.random() * a.length)];

  function keyOf(href) {          // same video = same key, whatever the tracking params
    try {
      const u = new URL(href, location.href), v = u.searchParams.get("v");
      return u.hostname + (v ? "/watch?v=" + v : u.pathname.replace(/\/$/, ""));
    } catch { return String(href); }
  }
  function markSeen() {
    const k = keyOf(location.href);
    if (!st.seen.includes(k)) save({ seen: [...st.seen, k].slice(-400) });
  }
  function collectLinks(sels, ignoreSeen) {
    const out = [], keys = new Set();
    for (const sel of sels) for (const a of document.querySelectorAll(sel)) {
      const r = a.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const k = keyOf(a.href);
      if (keys.has(k) || (!ignoreSeen && st.seen.includes(k))) continue;
      keys.add(k); out.push({ a, k });
    }
    return out;
  }
  function makeQuery(base) {
    if (!st.randomWords) return base;
    for (let i = 0; i < 40; i++) {
      const q = Math.random() < 0.7 ? `${base} ${pick(SUFFIX)}` : `${pick(PREFIX)} ${base} ${pick(SUFFIX)}`;
      if (!st.used.includes(q)) return q;
    }
    return `${base} ${pick(SUFFIX)}`;
  }

  // YouTube only: likes the current video (long-form or Short) if it is not liked yet.
  // "like this video" also matches "dislike this video", so the label must START with "like".
  async function tryLike(id) {
    if (id !== loop || !active() || !st.autoLike || SITE !== "youtube") return;
    if (Math.random() * 100 >= st.likeChance) return;
    const btn = [...document.querySelectorAll("button")].find(b => {
      const label = (b.getAttribute("aria-label") || "").toLowerCase();
      if (!label.startsWith("like this video")) return false;
      const r = b.getBoundingClientRect();
      const cy = r.top + r.height / 2;
      return r.width > 0 && r.height > 0 && cy > 0 && cy < innerHeight   // visible on screen
        && b.getAttribute("aria-pressed") === "false";                    // never un-like
    });
    if (!btn) return;
    btn.click();
    await sleep(700);
    if (btn.getAttribute("aria-pressed") === "true") await save({ liked: st.liked + 1 });
  }

  // ---- Comments (YouTube only) -------------------------------------
  // Broad selectors: the Shorts panel and the watch page use different wrappers,
  // so each one is tried scoped first, then page-wide.
  const qPlaceholder = () => document.querySelector("ytd-comment-simplebox-renderer #placeholder-area, #placeholder-area");
  const qEditor = () => document.querySelector("ytd-comment-simplebox-renderer #contenteditable-root, #contenteditable-root");

  function dump() {
    const n = s => document.querySelectorAll(s).length;
    return {
      path: location.pathname,
      simplebox: n("ytd-comment-simplebox-renderer"),
      placeholder: n("#placeholder-area"),
      editor: n("#contenteditable-root"),
      submit: n("#submit-button"),
      actionButtons: [...document.querySelectorAll("#actions button")]
        .map(b => b.getAttribute("aria-label")).filter(Boolean).slice(0, 12),
    };
  }

  function videoInfo() {
    const title = document.title.replace(/\s*[-–—]\s*YouTube\s*$/, "").slice(0, 200);
    const channel = (document.querySelector("#owner #channel-name a, ytd-channel-name a, #channel-name a")
      ?.textContent || "").trim().slice(0, 80);
    const desc = (document.querySelector('meta[name="description"]')?.content || "").slice(0, 500);
    return { title, channel, desc };
  }

  // ---- No-AI comments: title keywords + templates + word bank ------
  // Pure random words fit nothing, so the video title is mined for keywords
  // and dropped into reaction templates. Falls back to a generic tone bank.
  const STOP = new Set(("the a an and or but for with this that from your you my his her its our their of to in on at is are was were be been being it as by not no so if then than too very just can will do does did have has had what when who why how all any some more most other into out up down over under again here there about".split(" ")));
  const TEMPLATES = [
    "{k} never disappoints",
    "the {k} part got me",
    "that {k} was clean",
    "didn't expect that {k}",
    "the {k} at the end 💀",
    "{k} content always hits",
    "insane {k}",
    "{k} is unreal",
    "no way that {k}",
    "this {k} is exactly what i needed",
    "the {k} here 🔥",
    "{k} >>>",
  ];
  const GENERIC = ["this is insane", "no way 😭", "fire 🔥", "underrated", "this goes hard",
    "instant like", "needed this today", "how is this so good", "the algorithm did good",
    "keep them coming", "too good", "this made my day"];
  const GENERIC_LONG = ["great video", "worth the watch", "thanks for making this",
    "quality content", "glad this popped up", "this deserves more views"];

  function titleKeys(title) {
    const seen = new Set(), out = [];
    for (const w of String(title || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)) {
      if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w) || seen.has(w)) continue;
      seen.add(w); out.push(w);
    }
    const long = out.filter(w => w.length >= 4);
    return (long.length ? long : out).slice(0, 6);
  }

  function localComment() {
    const { title } = videoInfo();
    const custom = String(st.randWords || "").split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
    const keys = titleKeys(title);
    const pool = [];
    if (keys.length) for (const t of TEMPLATES) pool.push(t.replace("{k}", pick(keys)));
    pool.push(...(pageType() === "shorts" ? GENERIC : [...GENERIC_LONG, ...GENERIC.slice(0, 6)]));
    for (const c of custom) pool.push(c.includes(" ") ? c : pick(TEMPLATES).replace("{k}", c));

    const used = new Set(st.commentUsed || []);
    const fresh = pool.filter(t => !used.has(t));
    const text = pick(fresh.length ? fresh : pool);
    save({ commentUsed: [...(st.commentUsed || []), text].slice(-80) });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  // ------------------------------------------------------------------

  // Opens the comment panel / scrolls to the comment section. Does NOT open the editor.
  async function openComments(id) {
    openCommentBtn = null;
    L("openComments on", pageType());

    if (pageType() === "shorts") {
      if (qPlaceholder()) { L("box already open"); return true; }
      const cands = [
        ...document.querySelectorAll("ytd-reel-video-renderer[is-active] #comments-button"),
        ...document.querySelectorAll("#comments-button"),
        ...[...document.querySelectorAll("#actions button")]
          .filter(b => /comment/i.test(b.getAttribute("aria-label") || "")),
      ];
      const btn = cands.find(b => b.getBoundingClientRect().width > 0);
      L("comment button:", !!btn, btn && btn.getAttribute("aria-label"));
      if (!btn) { L("no comment button", JSON.stringify(dump())); return false; }
      btn.click();
      openCommentBtn = btn;
      const ok = await waitFor(qPlaceholder, 7000);
      L("panel opened:", !!ok, JSON.stringify(dump()));
      return !!ok;
    }

    document.querySelector("#comments")?.scrollIntoView({ behavior: "smooth", block: "start" });
    for (let i = 0; i < 20; i++) {
      if (qPlaceholder()) { L("placeholder after", i, "scrolls"); return true; }
      if (id !== loop) return false;
      window.scrollBy({ top: 600, behavior: "smooth" });
      await sleep(400);
    }
    L("placeholder never appeared", JSON.stringify(dump()));
    return !!qPlaceholder();
  }

  // Clicks the placeholder and waits for the editor, so the box is open and focused
  // BEFORE the AI call starts.
  async function openEditor() {
    const ph = await waitFor(qPlaceholder, 8000);
    if (!ph) { L("placeholder not found", JSON.stringify(dump())); return null; }
    L("clicking placeholder");
    ph.click();
    const box = await waitFor(qEditor, 6000);
    if (!box) { L("editor not found after click", JSON.stringify(dump())); return null; }
    box.focus();
    box.click();
    await sleep(300);
    L("editor ready");
    return box;
  }

  async function writeComment(box, text) {
    box.focus();
    await sleep(120);
    document.execCommand("insertText", false, text);
    await sleep(400);
    if (!(box.textContent || "").trim()) {
      L("insertText produced nothing, retrying");
      box.focus();
      document.execCommand("insertText", false, text);
      await sleep(400);
    }
    L("box text:", JSON.stringify((box.textContent || "").slice(0, 80)));
    return !!(box.textContent || "").trim();
  }

  async function submitComment() {
    const btn = await waitFor(() => {
      const root = document.querySelector("ytd-comment-simplebox-renderer") || document;
      const b = root.querySelector('button[aria-label="Comment"], #submit-button button, #submit-button');
      return b && !b.disabled && b.getBoundingClientRect().width > 0 ? b : null;
    }, 8000);
    if (!btn) { L("submit button never enabled", JSON.stringify(dump())); return false; }
    L("clicking submit:", btn.getAttribute("aria-label") || btn.id || btn.tagName);
    btn.click();
    await sleep(1200);
    L("submitted");
    return true;
  }

  async function tryComment(id) {
    L("tryComment start", id, loop);
    if (id !== loop || !active()) return L("skip: not active", id, loop, active());
    if (!st.autoComment && !st.randomComment) return L("skip: comment off");
    if (SITE !== "youtube") return L("skip: wrong site", SITE);
    if (pageType() === "other") return L("skip: not a video page", location.pathname);
    if (Math.random() * 100 >= st.commentChance) return L("skip: chance roll");
    const useAi = !!st.autoComment;
    if (useAi && !st.geminiKey) L("no key, will use a local comment");

    L("STEP 1/5 open comment section");
    if (!await openComments(id)) return save({ note: "Auto comment: comment section not found." });
    if (id !== loop || !active()) return L("aborted after step 1");

    L("STEP 2/5 click the box and open the editor");
    const box = await openEditor();
    if (!box) return save({ note: "Auto comment: editor did not open." });
    if (id !== loop || !active()) return L("aborted after step 2");

    L("STEP 3/5 build the comment");
    let text = "", how = "local";
    if (useAi && st.geminiKey) {
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: "aiComment", ...videoInfo() }); }
      catch (e) { L("sendMessage threw:", e.message); }
      L("api:", JSON.stringify(r).slice(0, 200));
      if (r && r.ok) { text = r.text; how = "ai"; }
      else save({ note: "AI failed (" + ((r && r.error) || "no response") + "), using a local comment." });
    }
    if (!text) text = localComment();
    if (id !== loop || !active()) return L("aborted after step 3");

    L("STEP 4/5 type:", text);
    if (!await writeComment(box, text)) return save({ note: "Auto comment: editor rejected the text." });
    if (id !== loop || !active()) return L("aborted after step 4");

    L("STEP 5/5 submit");
    if (!await submitComment()) return save({ note: "Auto comment: submit button never enabled." });

    await save({ commented: st.commented + 1, note: (how === "ai" ? "AI commented: " : "Commented: ") + text.slice(0, 60) });
    L("done:", text);
    if (openCommentBtn && pageType() === "shorts") { openCommentBtn.click(); openCommentBtn = null; }
  }

  // run it by hand from the console: __warmupComment()
  window.__warmupComment = () => tryComment(loop);
  window.__warmupLocalComment = () => localComment();
  // ------------------------------------------------------------------

  function bestVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
      const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      if (w * h > area) { area = w * h; best = v; }
    }
    return best;
  }

  let noVideo = 0;
  async function step(id) {
    await sleep(900);
    if (id !== loop || !active()) return;
    if (SITE === "youtube") {
      if (maxOf("shorts") === 0 && maxOf("long") === 0) {
        save({ note: "Both counters are 0, nothing to play. Set one above 0." });
        timer = setTimeout(() => step(id), 3000);
        return;
      }
      if (maxOf(st.mode) === 0) await save({ mode: otherMode(st.mode), modeCount: 0 });   // this type is off
      if (pageType() !== st.mode) return enterMode(id);
    }
    const v = bestVideo();
    if (!v) {
      if (++noVideo >= 4) { noVideo = 0; return recover(id); }
      save({ note: "Waiting for a video to load..." });
      timer = setTimeout(() => step(id), 2500);
      return;
    }
    noVideo = 0;
    markSeen();
    if (v.paused) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    const lo = Math.min(st.minSec, st.maxSec), hi = Math.max(st.minSec, st.maxSec);
    let ms = rand(lo, hi) * 1000;
    // clips shorter than the chosen time are watched to the end
    if (isFinite(v.duration) && v.duration > 0) {
      ms = Math.min(ms, Math.max(1500, (v.duration - v.currentTime) * 1000 + 300));
    }
    const now = Date.now();
    const lim = maxOf(st.mode);
    const label = SITE === "youtube" ? ` ${st.mode === "shorts" ? "Short" : "long video"} ${st.modeCount + 1}${lim >= 99 ? "" : "/" + lim}` : "";
    save({ clipStart: now, clipEnd: now + ms, note: "Watching" + label });
    if (st.autoLike && SITE === "youtube") setTimeout(() => tryLike(id), Math.min(rand(2500, 6000), ms * 0.7));
    // comment starts right away; afterWatch waits for it before navigating
    if ((st.autoComment || st.randomComment) && SITE === "youtube") {
      L("scheduling comment, clip is", Math.round(ms), "ms");
      commentTask = tryComment(id).finally(() => { commentTask = null; });
    }
    timer = setTimeout(() => afterWatch(id), ms);
  }

  async function afterWatch(id) {
    if (id !== loop || !active()) return;
    if (commentTask) await Promise.race([commentTask, sleep(9000)]);   // never navigate away mid-comment
    if (id !== loop || !active()) return;
    const since = st.sinceSearch + 1, mc = st.modeCount + 1;
    await save({ watched: st.watched + 1, sinceSearch: since, modeCount: mc });
    if (SITE === "youtube") {                         // round finished? (99 = never, other type 0 = stay)
      const lim = maxOf(st.mode), next = otherMode(st.mode);
      if (lim < 99 && mc >= lim) {
        if (maxOf(next) > 0) {
          await save({ mode: next, modeCount: 0, note: `Switching to ${next === "shorts" ? "Shorts" : "long videos"}` });
          return enterMode(id);
        }
        await save({ modeCount: 0 });                 // the other type is off, keep going with this one
      }
    }
    if (st.autoSearch && since >= st.searchEvery && keywords().length) return doSearch();
    if (st.moveNext) {
      const ok = await goNext();
      if (id !== loop || !active()) return;
      if (ok) await save({ swiped: st.swiped + 1 });
      else await save({ note: "Could not move to the next clip. The site layout may have changed." });
    }
    step(id);
  }

  async function goNext() {
    const before = bestVideo();
    const sig = v => (v ? (v.currentSrc || v.src || "") : "") + "|" + location.href;
    const beforeSig = sig(before);
    const moved = () => { const n = bestVideo(); return n !== before || sig(n) !== beforeSig; };

    if (SITE === "youtube" && location.pathname.startsWith("/watch")) {   // long-form video
      const btn = document.querySelector(".ytp-next-button");
      if (btn && btn.offsetParent !== null && !btn.hasAttribute("disabled")) {
        btn.click(); await sleep(1600); if (moved()) return true;
      }
      const rec = collectLinks(RECOMMENDED);
      if (rec.length) { pick(rec.slice(0, 6)).a.click(); await sleep(1600); if (moved()) return true; }
    }
    for (const sel of SELECTORS.next[SITE]) {            // 1) the site's own "next" button
      const b = document.querySelector(sel);
      if (b && !b.disabled) { b.click(); await sleep(1300); if (moved()) return true; break; }
    }
    pressDown(); await sleep(1100);                      // 2) arrow-down key
    if (moved()) return true;
    scrollFeed(before); await sleep(1300);               // 3) scroll the feed
    return moved();
  }

  function pressDown() {
    const t = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
    const o = { key: "ArrowDown", code: "ArrowDown", keyCode: 40, which: 40, bubbles: true, cancelable: true };
    t.dispatchEvent(new KeyboardEvent("keydown", o));
    t.dispatchEvent(new KeyboardEvent("keyup", o));
  }

  function scrollFeed(v) {
    let el = v ? v.parentElement : null;
    while (el && el !== document.body) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 20) {
        el.scrollBy({ top: el.clientHeight, behavior: "smooth" });
        return;
      }
      el = el.parentElement;
    }
    window.scrollBy({ top: innerHeight, behavior: "smooth" });
  }

  async function doSearch() {
    const base = pick(keywords());
    const q = makeQuery(base);
    await save({ used: [...st.used, q].slice(-100), sinceSearch: 0, pendingOpen: true, note: `Searching: ${q}` });
    location.href = SEARCH_URL[SITE](q);
  }

  async function openResult(id) {
    const fmt = SITE === "youtube" ? st.mode : "any";
    const sels = RESULTS[SITE][fmt] || RESULTS[SITE].any;
    const start = Date.now();
    while (Date.now() - start < 20000 && id === loop && active()) {
      const late = Date.now() - start > 12000;     // nothing new? allow videos seen before
      let list = collectLinks(sels, late);
      if (list.length) {
        await sleep(800);                          // let more results render
        list = collectLinks(sels, late);
        const c = pick(list.slice(0, 15));         // random result, never one already watched
        await save({ pendingOpen: false, seen: [...st.seen, c.k].slice(-400), note: "Opening a random result" });
        c.a.click();
        await sleep(1500);
        return step(id);
      }
      await sleep(500);
    }
    if (id === loop && active()) {
      const longHome = SITE === "youtube" && st.mode === "long";
      await save({ pendingOpen: longHome && location.pathname !== "/", note: "No results found, opening the feed" });
      location.href = longHome ? YT_HOME_LONG : HOME_URL[SITE];
    }
  }

  function halt() { loop++; clearTimeout(timer); }
  function begin() {
    halt();
    const id = loop;
    if (st.pendingOpen) openResult(id); else step(id);
  }

  async function init() {
    st = await chrome.storage.local.get(DEFAULTS);
    const me = await chrome.runtime.sendMessage({ type: "whoami" });
    myTab = me && me.tabId != null ? me.tabId : null;
    chrome.storage.onChanged.addListener(ch => {
      const was = active();
      for (const [k, v] of Object.entries(ch)) st[k] = v.newValue;
      if (!was && active()) begin();
      if (was && !active()) halt();
    });
    if (active()) begin();
  }
  init();
})();