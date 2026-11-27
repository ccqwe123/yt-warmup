// Lets the page script find out which tab it lives in, and writes AI comments.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "whoami") { sendResponse({ tabId: sender.tab ? sender.tab.id : null }); return; }
  if (msg && msg.type === "aiComment") { aiComment(msg).then(sendResponse); return true; }
});

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const PREFERRED = "gemini-flash-latest";        // stable alias, always the current flash model

function score(n) {
  let s = 0;
  if (n === PREFERRED) s += 1000;
  if (/flash-latest$/.test(n)) s += 500;
  if (/flash/.test(n)) s += 100;
  if (/pro/.test(n)) s += 30;
  if (/lite/.test(n)) s += 10;
  if (/preview|exp/.test(n)) s -= 8;
  if (/tts|image|audio|live|embedding|vision|robotics|computer/.test(n)) s -= 80;
  const v = n.match(/(\d+)(?:\.(\d+))?/);
  if (v) s += Math.min(+v[1], 9) * 2 + (+(v[2] || 0)) * 0.1;
  return s;
}

function headers(key) {
  return { "Content-Type": "application/json", "X-goog-api-key": key };
}

async function listModels(key) {
  const res = await fetch(`${API}?pageSize=1000`, { headers: headers(key) });
  if (!res.ok) return null;
  let d = null;
  try { d = await res.json(); } catch { return null; }
  return (d?.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map(m => (m.name || "").replace(/^models\//, ""))
    .filter(n => /^gemini/.test(n));
}

async function pickModel(key, exclude) {
  const list = await listModels(key);
  if (!list || !list.length) return null;
  const c = list.filter(n => n !== exclude);
  if (!c.length) return null;
  return c.sort((a, b) => score(b) - score(a))[0];
}

async function resolveModel(key, pref) {
  const want = (pref || "").trim();
  if (want && want !== "auto") return want;
  return (await pickModel(key)) || PREFERRED;
}

async function call(model, key, body) {
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    headers: headers(key),
    body: JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { res, data };
}

async function aiComment({ title, channel, desc }) {
  const { geminiKey, geminiModel, commentStyle } = await chrome.storage.local.get({
    geminiKey: "", geminiModel: PREFERRED, commentStyle: "",
  });
  if (!geminiKey) return { ok: false, error: "No Gemini API key set in the popup." };

  const style = (commentStyle || "").trim();
  const prompt = [
    "You write ONE short YouTube comment as a normal viewer who just watched the video.",
    "Rules: 1-2 sentences, max 25 words, casual and natural, no hashtags, no surrounding quotes, at most one emoji, never mention AI or that you are a bot.",
    "Vary the wording and structure every time so comments never look copy-pasted.",
    style ? `Extra style notes from the user: ${style}` : "",
    `Video title: ${title}`,
    channel ? `Channel: ${channel}` : "",
    desc ? `Description excerpt: ${desc}` : "",
    "Reply with the comment text only, nothing else.",
  ].filter(Boolean).join("\n");

  const body = thinking => ({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 1.1, topP: 0.95, maxOutputTokens: 400,
      ...(thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  });

  let model = await resolveModel(geminiKey, geminiModel);
  let out;
  try { out = await call(model, geminiKey, body(true)); }
  catch (e) { return { ok: false, error: "Network error: " + e.message }; }

  // a pinned model died: fall back to a live one and retry once
  if (out.res.status === 404) {
    const next = await pickModel(geminiKey, model);
    if (next) {
      model = next;
      await chrome.storage.local.set({ geminiModel: model });
      try { out = await call(model, geminiKey, body(true)); }
      catch (e) { return { ok: false, error: "Network error: " + e.message }; }
    }
  }

  // model rejects thinkingConfig: retry without it
  if (out.res.status === 400 && /thinking/i.test(out.data?.error?.message || "")) {
    try { out = await call(model, geminiKey, body(false)); }
    catch (e) { return { ok: false, error: "Network error: " + e.message }; }
  }

  if (out.res.status === 429) return { ok: false, error: "Free tier rate limit hit (429). Lower the comment chance." };
  if (!out.res.ok) {
    const d = out.data?.error?.message || "";
    return { ok: false, error: `API ${out.res.status} [${model}]${d ? ": " + d.slice(0, 140) : ""}` };
  }

  const cand = out.data?.candidates?.[0];
  let text = (cand?.content?.parts || []).map(p => p.text || "").join(" ")
    .replace(/^["'“”\s]+|["'“”\s]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 220)
    .trim();

  if (!text) return { ok: false, error: `Empty response (${cand?.finishReason || "no reason"}, ${model})` };
  return { ok: true, text, model };
}