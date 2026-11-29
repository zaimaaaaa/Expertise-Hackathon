# Expertise | Campus Compile hackathon

**Get paid just for being you.** A local prototype marketplace that compiles professional knowledge into evaluated AI agents. Buyers ask a question, match to a relevant agent, and receive a decision-oriented answer with applicable checks.

## Run locally

Requires Node.js 20+ (no third-party dependencies).

1. Copy `.env.example` to `.env` in this directory (Windows: `copy .env.example .env`; macOS/Linux: `cp .env.example .env`).
2. Set `LLM_PROVIDER=openai`, `OPENAI_API_KEY` to your own authorised key, `OPENAI_MODEL=gpt-6.1-sol` if available to your provider/account, and `EXPERTISE_RUNTIME=evolved`. The key stays local. Never commit it.
3. Run `npm start` (or `RUN.bat` on Windows). Open http://127.0.0.1:3000.
4. Use **Chat with Expertise** or explore **CoFounder | Startup Strategist** and **Online Car Checker**. Complete a task, inspect checks, and accept the result. No card is charged.

The operational API request allowance defaults to 200; requests cost money. Use only your own authorised budget. The historical benchmark is not the operational request ledger. For a local non-live workflow demonstration, set `LLM_PROVIDER=offline`; this does not reproduce live model intelligence. `npm test` runs 88 deterministic and mocked regression tests without paid API calls; all 88 passed in the preparation of this repository package.

## Architecture

Profile and adaptive questionnaire → source-linked agent specification (typed inputs, methods, conditions, rules, evaluation cases) → approval and publication → matching and context retrieval → shared model runtime → applicable deterministic and targeted semantic checks → inspectable, version-pinned result.

## Recorded evaluation (V4.5)

Thirty fresh AI-generated situations (15 per vertical), two answer orders per case, same configured GPT-6.1 Sol model alias. The recorded AI judge preferred Expertise 40 times, generic prompting 7 times, and tied 13 times (5.71 win-to-loss ratio, **not an intelligence multiplier**). All 30 candidate answers passed their applicable implemented checks. See `evidence/v44/final1-evidence.json` for the recorded answer pairs, case checks and judgments. Synthetic routing-desk fixtures are in `evidence/desks.json`.

The cases, optimisation and judge share one model family. No independent professional panel has graded correctness. The final comparison does not isolate the incremental contribution of the full runtime against an equally optimised knowledge prompt. Prior tests sometimes favoured plain knowledge prompting. The two featured libraries are prepared methodology templates with substantial AI-authored content, not independently accredited professional digital twins.

## Limitations

Local prototype only; no production authentication or real payments. No guaranteed professional correctness or outcome. The app binds to loopback; do not expose it to the public internet as-is. The published package excludes private contributor records, private configuration, operational databases and internal research history. One contributor name was removed from a template approval note; runtime logic and the recorded final evidence are unchanged. Redistribution rights for contributed or third-party knowledge must be confirmed before making this repository public. No open-source licence is granted by this README.
