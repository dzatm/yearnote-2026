"use strict";

// Yearnote frontend. Talks to POST /api/wrap (a Netlify Function using the
// Netlify AI Gateway). Local testing: open with ?mock=1 to use a built-in
// sample generator instead of the network call.

const MOCK = new URLSearchParams(location.search).has("mock");
const COOLDOWN_MS = 8000;
let lastCallAt = 0;
let currentAnswers = null;
let currentWrap = null;
let currentSlide = 0;
let slideCount = 0;

const $ = (s) => document.querySelector(s);
const views = { form: $("#view-form"), loading: $("#view-loading"), deck: $("#view-deck") };

function show(view) {
  for (const [k, el] of Object.entries(views)) el.hidden = k !== view;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------------- sample data ---------------- */

const SAMPLE = {
  name: "Maya",
  role: "product designer at a fintech startup",
  win: "led the redesign of our onboarding flow and activation jumped 32%",
  hard: "our biggest client churned in April and the team nearly split apart",
  skill: "motion design and prototyping in code",
  tool: "Figma + a very loyal mechanical keyboard",
  number: "47 user interviews, 3 all-nighters, 1 promotion",
  lesson: "talk to users before you fall in love with your own mockups",
  goal: "ship a design system other teams actually enjoy using",
};

$("#btn-sample").addEventListener("click", () => {
  const form = $("#wrap-form");
  for (const [k, v] of Object.entries(SAMPLE)) {
    if (form.elements[k]) form.elements[k].value = v;
  }
  hideError();
});

/* ---------------- API ---------------- */

async function callWrap(answers, remix) {
  if (MOCK) {
    await new Promise((r) => setTimeout(r, 900));
    return { wrap: mockWrap(answers, remix), model: "mock-local", tokens: null };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  try {
    const res = await fetch("/api/wrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers, remix: remix || undefined }),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// Local-only sample generator for ?mock=1 testing. Never used in production
// unless the API is unreachable AND the user accepts the labeled fallback.
function mockWrap(a, remix) {
  const toneTag = remix ? ` (${remix} remix)` : "";
  return {
    headline: `${a.name}'s Year of Momentum${toneTag}`,
    archetype: { name: "The Quiet Builder", why: `${a.name} turned steady effort into visible results this year.` },
    stats: [
      { label: "Biggest win", value: "★", note: a.win || "A year of showing up." },
      { label: "New skill", value: a.skill || "Adaptability", note: "Unlocked and already in daily use." },
      { label: "By the numbers", value: a.number || "365 days", note: "Every one of them counted." },
    ],
    plotTwist: { title: "The hard part", story: `${a.hard || "Things got hard."} It stung — and it also clarified exactly what mattered.` },
    highlight: { title: "Highlight reel", caption: a.win || "A win worth replaying." },
    lesson: a.lesson || "Small steps, taken daily, beat big plans made monthly.",
    forecast: { prediction: `2027 is where ${a.name}'s groundwork starts compounding.`, firstStep: a.goal ? `First step: ${a.goal}.` : "First step: pick one goal and start this week." },
    oneLiner: `${a.name} in 2026: ${a.win ? a.win.slice(0, 60) : "built, learned, kept going"}.`,
  };
}

/* ---------------- form ---------------- */

function showError(msg) {
  const el = $("#form-error");
  el.textContent = msg;
  el.hidden = false;
}
function hideError() { $("#form-error").hidden = true; }

$("#wrap-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideError();
  const form = e.target;
  const answers = {};
  for (const f of ["name", "role", "win", "hard", "skill", "tool", "number", "lesson", "goal"]) {
    answers[f] = (form.elements[f]?.value || "").trim();
  }
  if (!answers.name) return showError("Please add your name so the story knows whose year this is.");
  const filled = ["win", "hard", "skill", "lesson", "goal"].filter((f) => answers[f].length >= 3).length;
  if (filled < 2) return showError("Share at least two moments from your year — a win and a hard moment is a great start.");

  currentAnswers = answers;
  await generate(null);
});

const LOADING_LINES = ["Reading your year…", "Finding the plot twists…", "Polishing the highlight reel…", "Writing your forecast…"];
let loadingTimer = null;
function startLoading() {
  show("loading");
  let i = 0;
  $("#loading-line").textContent = LOADING_LINES[0];
  loadingTimer = setInterval(() => {
    i = (i + 1) % LOADING_LINES.length;
    $("#loading-line").textContent = LOADING_LINES[i];
  }, 2200);
}
function stopLoading() { clearInterval(loadingTimer); }

async function generate(remix) {
  const now = Date.now();
  if (now - lastCallAt < COOLDOWN_MS && lastCallAt !== 0) {
    showError("One story at a time — give it a few seconds before generating another.");
    return;
  }
  lastCallAt = now;
  startLoading();
  try {
    const data = await callWrap(currentAnswers, remix);
    currentWrap = data.wrap;
    stopLoading();
    renderDeck(data.wrap, null);
    show("deck");
  } catch (err) {
    stopLoading();
    // Never dead-end: offer the labeled offline template so the page still works.
    currentWrap = mockWrap(currentAnswers, remix);
    renderDeck(currentWrap, `The AI storyteller couldn't be reached (${err.message}). This is the offline template version — tap a remix or try again for the full AI story.`);
    show("deck");
  }
}

/* ---------------- deck ---------------- */

function slideHTML(w, a) {
  const stats = (w.stats || []).slice(0, 3).map((s) => `
    <div class="stat"><div class="v">${esc(s.value)}</div><div class="l">${esc(s.label)}</div><div class="n">${esc(s.note)}</div></div>`).join("");
  return [
    `<div class="slide"><div class="kicker">✨ ${esc(a.name)} · 2026 Wrapped</div><div class="big grad">${esc(w.headline)}</div><p>Your year, in eight cards. Tap or use arrow keys to flip through.</p></div>`,
    `<div class="slide"><div class="kicker">Your archetype</div><h2>${esc(w.archetype.name)}</h2><p>${esc(w.archetype.why)}</p></div>`,
    `<div class="slide"><div class="kicker">By the numbers</div><h2>2026, quantified</h2><div class="statrow">${stats}</div></div>`,
    `<div class="slide"><div class="kicker">The plot twist</div><h2>${esc(w.plotTwist.title)}</h2><p>${esc(w.plotTwist.story)}</p></div>`,
    `<div class="slide"><div class="kicker">Highlight reel</div><h2>${esc(w.highlight.title)}</h2><p>${esc(w.highlight.caption)}</p></div>`,
    `<div class="slide"><div class="kicker">The lesson</div><p class="quote">“${esc(w.lesson)}”</p></div>`,
    `<div class="slide"><div class="kicker">2027 forecast</div><h2>What comes next</h2><p>${esc(w.forecast.prediction)}</p><p><strong>First step:</strong> ${esc(w.forecast.firstStep)}</p></div>`,
    `<div class="slide"><div class="kicker">Your year in one line</div><p class="quote">${esc(w.oneLiner)}</p><p>Download the share card below, or remix the tone and hear it told another way.</p></div>`,
  ];
}

function renderDeck(wrap, note) {
  const slides = slideHTML(wrap, currentAnswers);
  $("#slides").innerHTML = slides.join("");
  slideCount = slides.length;
  $("#segments").innerHTML = slides.map(() => "<i></i>").join("");
  const noteEl = $("#deck-note");
  if (note) { noteEl.textContent = note; noteEl.hidden = false; } else { noteEl.hidden = true; }
  goTo(0);
}

function goTo(i) {
  currentSlide = Math.max(0, Math.min(i, slideCount - 1));
  document.querySelectorAll(".slide").forEach((el, idx) => el.classList.toggle("active", idx === currentSlide));
  document.querySelectorAll("#segments i").forEach((el, idx) => el.classList.toggle("done", idx <= currentSlide));
  $("#btn-prev").disabled = currentSlide === 0;
  $("#btn-next").disabled = currentSlide === slideCount - 1;
}

$("#btn-prev").addEventListener("click", () => goTo(currentSlide - 1));
$("#btn-next").addEventListener("click", () => goTo(currentSlide + 1));
document.addEventListener("keydown", (e) => {
  if (views.deck.hidden) return;
  if (e.key === "ArrowRight") goTo(currentSlide + 1);
  if (e.key === "ArrowLeft") goTo(currentSlide - 1);
});
let touchX = null;
$("#deck").addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
$("#deck").addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) goTo(currentSlide + (dx < 0 ? 1 : -1));
  touchX = null;
}, { passive: true });

document.querySelectorAll(".chip").forEach((btn) => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll(".chip").forEach((b) => (b.disabled = true));
    try { await generate(btn.dataset.tone); }
    finally { document.querySelectorAll(".chip").forEach((b) => (b.disabled = false)); }
  });
});

$("#btn-again").addEventListener("click", () => show("form"));

/* ---------------- share card (PNG) ---------------- */

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text).split(/\s+/);
  let line = "", lines = 0;
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y); y += lineHeight; line = word; lines++;
      if (lines >= maxLines) return y;
    } else line = test;
  }
  if (line) { ctx.fillText(line, x, y); y += lineHeight; }
  return y;
}

$("#btn-download").addEventListener("click", () => {
  if (!currentWrap || !currentAnswers) return;
  const c = $("#share-canvas");
  const ctx = c.getContext("2d");
  const W = c.width, H = c.height;
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#241b4d"); grad.addColorStop(0.55, "#5b1e5e"); grad.addColorStop(1, "#8a3b2e");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";

  ctx.font = "700 34px system-ui, sans-serif";
  ctx.fillText("✨ YEARNOTE · 2026 WRAPPED", 80, 120);
  ctx.font = "900 84px system-ui, sans-serif";
  let y = wrapText(ctx, currentWrap.headline, 80, 240, W - 160, 96, 3);

  ctx.font = "700 44px system-ui, sans-serif";
  y += 30; ctx.fillText(currentWrap.archetype.name, 80, y);
  ctx.font = "400 34px system-ui, sans-serif";
  ctx.fillStyle = "#e8e4ff";
  y = wrapText(ctx, currentWrap.archetype.why, 80, y + 56, W - 160, 46, 3);

  ctx.fillStyle = "#ffffff";
  ctx.font = "italic 700 40px system-ui, sans-serif";
  y += 40; y = wrapText(ctx, "“" + currentWrap.lesson + "”", 80, y, W - 160, 54, 4);

  ctx.font = "400 36px system-ui, sans-serif";
  ctx.fillStyle = "#e8e4ff";
  y += 30; y = wrapText(ctx, currentWrap.oneLiner, 80, y, W - 160, 48, 3);

  ctx.font = "700 32px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${currentAnswers.name} · wrapped by AI on Netlify`, 80, H - 90);

  const a = document.createElement("a");
  a.download = `yearnote-2026-${currentAnswers.name.replace(/\s+/g, "-").toLowerCase()}.png`;
  a.href = c.toDataURL("image/png");
  a.click();
});
