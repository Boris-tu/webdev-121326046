# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
| 2026-12-13 | Gemini CLI | 28,735 (3,753 + 24,982; 10,293 cache reads) | 125 (73 + 52) | — | ~$0.0092 (Gemini 2.5 Flash list price: $0.30/1M in, $2.50/1M out, $0.03/1M cache read; aistudio.google.com/docs/pricing) |
| 2026-12-13 | Exercise 2 (Slice 1: migrations, db.js, seeding) | gemini-3-flash-preview | 419,352 | 8,841 | 284,253 cache reads; 35 reqs |
| 2026-12-13 | Exercise 2 (Slice 1: migrations, db.js, seeding) | gemini-3.8-flash | 26,835 | 40 | 20 reqs; hit daily free-tier quota on fallback models |