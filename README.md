# Macrocosm

A single-player grand strategy game where you never move a unit. You read briefings, you choose
what is done and **who** does it, and you live with what they tell you happened.

Your advisors may misunderstand you, botch the job, bend your orders toward their own ambitions, or
lie about it. Treat them well and they grow powerful; treat them badly and they grow afraid. Either
way, someone may decide they'd make a better ruler. Start as a tribal leader; the long road ends at
planetary government.

**Status:** Tribal era, neighbours, settling (chiefdom), and advisor conversations playable; settled-era fixes (#560–#568) and WebGL camp art (#379) in progress. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Play

Play live online (installable PWA on Mac and Android):

**https://macrocosm.pages.dev**

Or run locally:

```bash
npm ci
npm run dev          # http://localhost:5173
```

Or build a single self-contained file to open anywhere (Mac, Android, any browser):

```bash
npm run build:single # → dist-single/index.html
```

Every CI run also attaches that file as the `macrocosm-playtest` artifact.

## Develop

- [CLAUDE.md](CLAUDE.md): commands and rules for humans and agents
- [docs/VISION.md](docs/VISION.md) · [docs/DESIGN.md](docs/DESIGN.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DECISIONS.md](docs/DECISIONS.md) · [docs/decisions/](docs/decisions/) · [docs/RESEARCH.md](docs/RESEARCH.md) · [docs/PLAYTESTING.md](docs/PLAYTESTING.md)
- [docs/agents/](docs/agents/): Claude Code kickoff prompt, Mahler setup, agent best practices

`npm run verify` is the single gate, locally and in CI.
