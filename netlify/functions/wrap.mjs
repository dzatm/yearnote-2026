// Yearnote — Netlify Function that turns a handful of answers about your
// year into a "wrapped" story, using the Netlify AI Gateway.
//
// No API keys anywhere: `new OpenAI()` reads the credentials Netlify
// injects at runtime (OPENAI_API_KEY + OPENAI_BASE_URL). The gateway
// activates after the site's first production deploy.
//
// POST /api/wrap
//   body: { answers: {...}, remix?: "hype" | "reflective" | "funny" }
//   200:  { wrap: {...}, model, tokens }
//   4xx/5xx: { error: string }

import OpenAI from "openai";

const MODEL = process.env.WRAP_MODEL || "gpt-5-mini";
const MAX_FIELD = 280;
const MAX_TOTAL = 2400;

const FIELDS = ["name", "role", "win", "hard", "skill", "tool", "number", "lesson", "goal"];
const TONES = {
  hype: "high-energy hype coach: loud, celebratory, lots of momentum and exclamation",
  reflective: "calm, reflective storyteller: warm, honest, quietly proud",
  funny: "dry, witty comedian: playful, self-aware, gentle roasts, never mean",
};

function cleanAnswers(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  let total = 0;
  for (const f of FIELDS) {
    const v = typeof raw[f] === "string" ? raw[f].trim().slice(0, MAX_FIELD) : "";
    out[f] = v;
    total += v.length;
  }
  if (total > MAX_TOTAL) return null;
  // Need at least a name and two substantive answers to write anything real.
  const filled = FIELDS.filter((f) => f !== "name" && out[f].length >= 3).length;
  if (!out.name || filled < 2) return null;
  return out;
}

function buildPrompt(a, tone) {
  const voice = tone && TONES[tone] ? TONES[tone] : "warm, celebratory storyteller";
  const lines = [
    `Name: ${a.name}`,
    a.role && `Role / what they do: ${a.role}`,
    a.win && `Biggest win of the year: ${a.win}`,
    a.hard && `Hardest moment: ${a.hard}`,
    a.skill && `New skill learned: ${a.skill}`,
    a.tool && `Favorite tool: ${a.tool}`,
    a.number && `A number that mattered: ${a.number}`,
    a.lesson && `Lesson learned: ${a.lesson}`,
    a.goal && `Goal for next year: ${a.goal}`,
  ].filter(Boolean);

  return [
    `You are the writer behind "Yearnote", a year-in-review experience. Voice: ${voice}.`,
    `Write a personal 2026 wrapped story for this person, based ONLY on what they shared below. Be specific to their details; do not invent facts they did not give. If a detail is missing, write around it gracefully.`,
    ``,
    ...lines,
    ``,
    `Return ONLY a JSON object with exactly this shape:`,
    `{`,
    `  "headline": "a short title for their year, max 6 words, no quotes",`,
    `  "archetype": { "name": "a 2-4 word persona, e.g. The Quiet Builder", "why": "one sentence justifying it from their answers" },`,
    `  "stats": [ { "label": "short label", "value": "short value", "note": "one short line" } ],  // exactly 3 items, derived from their answers`,
    `  "plotTwist": { "title": "short title", "story": "2-3 sentences about the hard moment and what it changed" },`,
    `  "highlight": { "title": "short title", "caption": "1-2 sentence highlight-reel caption of the big win" },`,
    `  "lesson": "one quotable sentence capturing the year's lesson",`,
    `  "forecast": { "prediction": "one sentence prediction for their 2027", "firstStep": "one concrete first step toward their goal" },`,
    `  "oneLiner": "a shareable one-line summary of their year, max 120 characters"`,
    `}`,
  ].join("\n");
}

function validWrap(w) {
  if (!w || typeof w !== "object") return false;
  if (typeof w.headline !== "string" || !w.headline) return false;
  if (!w.archetype || typeof w.archetype.name !== "string") return false;
  if (!Array.isArray(w.stats) || w.stats.length < 1) return false;
  if (!w.plotTwist || typeof w.plotTwist.story !== "string") return false;
  if (!w.highlight || typeof w.highlight.caption !== "string") return false;
  if (typeof w.lesson !== "string") return false;
  if (!w.forecast || typeof w.forecast.prediction !== "string") return false;
  if (typeof w.oneLiner !== "string") return false;
  return true;
}

export default async (req) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const answers = cleanAnswers(body.answers);
  if (!answers) {
    return Response.json(
      { error: "Please share your name and at least two moments from your year." },
      { status: 400 }
    );
  }
  const tone = typeof body.remix === "string" && TONES[body.remix] ? body.remix : null;

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // Credentials injected by Netlify AI Gateway. Construction is inside
      // the try so a missing/disabled gateway degrades to a clean 502.
      const client = new OpenAI();
      const res = await client.chat.completions.create({
        model: MODEL,
        reasoning_effort: "minimal",
        max_completion_tokens: 1000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You write concise, specific year-in-review stories and return strict JSON only." },
          { role: "user", content: buildPrompt(answers, tone) },
        ],
      });
      const text = res.choices?.[0]?.message?.content || "";
      const wrap = JSON.parse(text);
      if (!validWrap(wrap)) throw new Error("Model returned an incomplete wrap");
      wrap.stats = wrap.stats.slice(0, 3);
      return Response.json({
        wrap,
        model: res.model || MODEL,
        tokens: {
          input: res.usage?.prompt_tokens ?? null,
          output: res.usage?.completion_tokens ?? null,
        },
      });
    } catch (e) {
      lastError = e;
    }
  }

  return Response.json(
    { error: "The storyteller is unavailable right now. Please try again in a moment.", detail: String(lastError?.message || lastError || "") },
    { status: 502 }
  );
};

export const config = { path: "/api/wrap" };
