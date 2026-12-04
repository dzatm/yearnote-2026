# Yearnote — Your 2026, Wrapped by AI ✨

A year-in-review story generator built for **Netlify Unwrapped** (Track 2: Year in Review), powered by the **Netlify AI Gateway**.

Answer seven small questions about your year and an AI storyteller writes your personal "wrapped" story: a headline for your year, your archetype, stat cards, the plot twist, a highlight reel, the lesson, and a 2027 forecast — presented as a swipeable slide deck with a downloadable share card.

## How it uses the Netlify AI Gateway (the featured primitive)

- `netlify/functions/wrap.mjs` is a Netlify Function that calls an LLM through the **Netlify AI Gateway**: it instantiates the official OpenAI SDK with **no arguments and no API keys** — Netlify injects the credentials at runtime.
- The model writes the entire story as structured JSON, which the frontend renders as the slide deck. Without the gateway call there is no product — AI is the core, not decoration.
- A second gateway call powers **Remix tone** (Hype / Reflective / Funny), rewriting the same year in a different voice.
- Credit-conscious by design: short prompts, capped output tokens, client-side cooldown, and a clearly-labeled offline template fallback so the page never dead-ends.
- The model is configurable via the `WRAP_MODEL` environment variable (default `gpt-5-mini`).

## Run it

```bash
npm install
netlify deploy --prod   # first production deploy activates the AI Gateway
```

Local UI testing without a Netlify account: serve `public/` statically and open `/?mock=1` to use the built-in sample generator.

## Privacy

Answers are processed in memory to generate the story and are never stored. No accounts, no tracking, no database.

Built with AI coding tools, as explicitly allowed by the Netlify Unwrapped rules. All code in this repo is original work created for this hackathon (December 2026).
