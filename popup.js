const $ = s => document.querySelector(s);
const SITES = {
  tiktok: { name: "TikTok", host: "tiktok.com", home: "https://www.tiktok.com/foryou" },
  youtube: { name: "YouTube Shorts", host: "youtube.com", home: "https://www.youtube.com/shorts" },
  instagram: { name: "Instagram Reels", host: "instagram.com", home: "https://www.instagram.com/reels/" },
  facebook: { name: "Facebook Reels", host: "facebook.com", home: "https://www.facebook.com/reel/" },
};
const DEFAULTS = {
  running: false, tabId: null, minSec: 15, maxSec: 30, moveNext: true,
  autoSearch: false, keywords: "", searchEvery: 8,
  watched: 0, swiped: 0, sinceSearch: 0, kwIndex: 0, pendingOpen: false,
  format: "any", randomWords: true, used: [], seen: [],
  autoLike: false, likeChance: 100, liked: 0,
  shortsMax: 3, longMax: 5, startMode: "shorts", mode: "shorts", modeCount: 0,
  note: "", clipStart: 0, clipEnd: 0, startedAt: 0, elapsedMs: 0,
  autoComment: false, commentChance: 60, commented: 0,
  randomComment: false, randWords: "", commentUsed: [],
  geminiKey: "", geminiModel: "gemini-flash-latest", commentStyle: "",
};
let st = { ...DEFAULTS }, tab = null;
const set = p => { Object.assign(st, p); render(); return chrome.storage.local.set(p); };
const siteOf = url => Object.keys(SITES).find(k => url && url.includes(SITES[k].host));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad = n => String(n).padStart(2, "0");
const fmt = ms => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`; };

function render() {
  const cur = siteOf(tab && tab.url);
  $("#onSite").textContent = cur ? `On ${SITES[cur].name}` : "Open a feed to begin";
  document.querySelectorAll("#sites button").forEach(b => b.classList.toggle("on", b.dataset.s === cur));
  $("#watched").textContent = st.watched; $("#liked").textContent = st.liked;
  $("#minSec").textContent = st.minSec; $("#maxSec").textContent = st.maxSec;
  $("#searchEvery").textContent = st.searchEvery;
  $("#rangeLabel").textContent = `${st.minSec}-${st.maxSec} sec`;
  $("#moveNext").checked = st.moveNext; $("#autoSearch").checked = st.autoSearch;
  $("#searchBox").hidden = !st.autoSearch;
  $("#randomWords").checked = st.randomWords;
  $("#autoLike").checked = st.autoLike; $("#likeBox").hidden = !st.autoLike;
  $("#likeChanceLabel").textContent = st.likeChance + "%";
  if (document.activeElement !== $("#likeChance")) $("#likeChance").value = st.likeChance;
  $("#shortsMax").textContent = st.shortsMax >= 99 ? "∞" : st.shortsMax; $("#longMax").textContent = st.longMax >= 99 ? "∞" : st.longMax;
  document.querySelectorAll("#startMode button").forEach(b => b.classList.toggle("on", b.dataset.m === st.startMode));
  $("#roundHelp").textContent = roundText();
  if (document.activeElement !== $("#keywords")) $("#keywords").value = st.keywords;
  $("#chip").textContent = st.running ? "RUNNING" : "READY";
  $("#chip").classList.toggle("run", st.running);
  $("#note").textContent = st.running ? (st.note || "Starting") : "Stopped";
  $("#go").textContent = st.running ? "Stop warmup" : "Start warmup";
  $("#go").classList.toggle("stop", st.running);
  tickUI();
  $("#commented").textContent = st.commented;
  $("#autoComment").checked = st.autoComment; $("#randomComment").checked = st.randomComment;
  $("#autoComment").disabled = st.randomComment; $("#randomComment").disabled = st.autoComment;
  $("#aiTog").classList.toggle("dis", st.randomComment);
  $("#randTog").classList.toggle("dis", st.autoComment);
  $("#commentBox").hidden = !st.autoComment && !st.randomComment;
  $("#aiBox").hidden = !st.autoComment;
  $("#randBox").hidden = !st.randomComment;
  $("#commentChanceLabel").textContent = st.commentChance + "%";
  if (document.activeElement !== $("#commentChance")) $("#commentChance").value = st.commentChance;
  if (document.activeElement !== $("#randWords")) $("#randWords").value = st.randWords;
  if (document.activeElement !== $("#geminiKey")) $("#geminiKey").value = st.geminiKey;
  if (document.activeElement !== $("#commentStyle")) $("#commentStyle").value = st.commentStyle;
  if (document.activeElement !== $("#geminiModel")) $("#geminiModel").value = st.geminiModel;
}

function roundText() {
  const s = st.shortsMax, l = st.longMax, first = st.startMode;
  const name = { shorts: "Shorts", long: "long videos" };
  if (!s && !l) return "Both are 0, so nothing will play. Set at least one above 0.";
  if (!s || !l) return `${name[s ? "shorts" : "long"]} only${(s || l) >= 99 ? ", non-stop" : ""}. The other type is off (0). YouTube only.`;
  const second = first === "shorts" ? "long" : "shorts";
  const n1 = first === "shorts" ? s : l, n2 = first === "shorts" ? l : s;
  const part = (n, k) => (n >= 99 ? `${name[k]} non-stop` : `${n} ${name[k]}`);
  if (n1 >= 99) return `${part(n1, first)}, so it never switches. YouTube only.`;
  return `Watches ${part(n1, first)}, then ${part(n2, second)}${n2 >= 99 ? "" : ", then repeats"}. YouTube only.`;
}

function tickUI() {
  const now = Date.now();
  $("#clock").textContent = fmt(st.elapsedMs + (st.running && st.startedAt ? now - st.startedAt : 0));
  const span = st.clipEnd - st.clipStart;
  $("#bar").style.width = st.running && span > 0 ? clamp((now - st.clipStart) / span * 100, 0, 100) + "%" : "0%";
}

document.querySelectorAll("[data-k]").forEach(b => b.onclick = () => {
  const k = b.dataset.k, d = +b.dataset.d, p = {};
  if (k === "searchEvery") p.searchEvery = clamp(st.searchEvery + d, 1, 100);
  else if (k === "shortsMax" || k === "longMax") p[k] = clamp(st[k] + d, 0, 99);
  else {
    p[k] = clamp(st[k] + d, 5, 120);
    if (k === "minSec" && p.minSec > st.maxSec) p.maxSec = p.minSec;
    if (k === "maxSec" && p.maxSec < st.minSec) p.minSec = p.maxSec;
  }
  set(p);
});
$("#moveNext").onchange = e => set({ moveNext: e.target.checked });
$("#randomWords").onchange = e => set({ randomWords: e.target.checked });
document.querySelectorAll("#startMode button").forEach(b => b.onclick = () => set({ startMode: b.dataset.m }));
$("#autoLike").onchange = e => set({ autoLike: e.target.checked });
$("#likeChance").oninput = e => set({ likeChance: +e.target.value });

// the two comment modes exclude each other
$("#autoComment").onchange = e => set({ autoComment: e.target.checked, ...(e.target.checked ? { randomComment: false } : {}) });
$("#randomComment").onchange = e => set({ randomComment: e.target.checked, ...(e.target.checked ? { autoComment: false } : {}) });
$("#commentChance").oninput = e => set({ commentChance: +e.target.value });
$("#randWords").oninput = e => { st.randWords = e.target.value; chrome.storage.local.set({ randWords: st.randWords }); };

$("#geminiModel").oninput = e => { st.geminiModel = e.target.value; chrome.storage.local.set({ geminiModel: st.geminiModel }); };
$("#geminiKey").oninput = e => { st.geminiKey = e.target.value.trim(); chrome.storage.local.set({ geminiKey: st.geminiKey }); };
$("#commentStyle").oninput = e => { st.commentStyle = e.target.value; chrome.storage.local.set({ commentStyle: st.commentStyle }); };
$("#testKey").onclick = async () => {
  $("#hint").textContent = "Testing key...";
  const r = await chrome.runtime.sendMessage({ type: "aiComment", title: "A cat knocks a glass off the table", channel: "", desc: "" });
  $("#hint").textContent = r && r.ok ? `OK [${r.model}]: "${r.text}"` : `Failed: ${(r && r.error) || "no response"}`;
};
$("#autoSearch").onchange = e => set({ autoSearch: e.target.checked });
$("#keywords").oninput = e => { st.keywords = e.target.value; chrome.storage.local.set({ keywords: st.keywords }); };
$("#reset").onclick = () => set({ watched: 0, swiped: 0, liked: 0, commented: 0, sinceSearch: 0, kwIndex: 0, elapsedMs: 0, startedAt: st.running ? Date.now() : 0 });
document.querySelectorAll("#sites button").forEach(b => b.onclick = () => {
  if (tab) chrome.tabs.update(tab.id, { url: SITES[b.dataset.s].home });
  window.close();
});
$("#go").onclick = async () => {
  if (st.running) return set({ running: false, elapsedMs: st.elapsedMs + (Date.now() - st.startedAt), startedAt: 0, note: "Stopped" });
  const onSite = siteOf(tab && tab.url);
  if (!st.shortsMax && !st.longMax) { $("#hint").textContent = "Both counters are 0. Set Shorts or Long above 0."; return; }
  $("#hint").textContent = "";
  const startMode = (st.startMode === "shorts" ? st.shortsMax : st.longMax) > 0 ? st.startMode : (st.startMode === "shorts" ? "long" : "shorts");
  await set({ running: true, tabId: tab.id, startedAt: Date.now(), note: onSite ? "Starting" : "Opening YouTube",
              pendingOpen: false, mode: startMode, modeCount: 0 });
  if (!onSite) chrome.tabs.update(tab.id, { url: "https://www.youtube.com/" });
};

(async function init() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  st = await chrome.storage.local.get(DEFAULTS);
  if (st.running) {
    try { await chrome.tabs.get(st.tabId); }
    catch { await set({ running: false, elapsedMs: st.elapsedMs + (Date.now() - st.startedAt), startedAt: 0 }); }
  }
  chrome.storage.onChanged.addListener(ch => { for (const [k, v] of Object.entries(ch)) st[k] = v.newValue; render(); });
  render();
  setInterval(tickUI, 250);
})();