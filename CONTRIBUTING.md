# Contributing to Cadencia

Thanks for wanting to help! Cadencia gets better with every bug report, every idea and every published style. You don't need to know how to code to contribute, and you can write to us in English, Spanish or Chinese.

## Ways to help

| I want to… | How |
|---|---|
| Report a bug | Open a [bug report](https://github.com/Brokenwatch24/cadencia/issues/new?template=error.yml). Include what you did, what you expected and what happened. If you can, attach the server log (in the app: `%APPDATA%\Cadencia\logs\servidor.log`). |
| Suggest a feature | Open an [idea](https://github.com/Brokenwatch24/cadencia/issues/new?template=idea.yml) and tell us what problem it would solve. |
| Share a style | Publish it from the app (globe button in *Styles*) or upload it to [`comunidad/estilos`](comunidad/estilos). Read [comunidad/README.md](comunidad/README.md). |
| Improve the docs | Edit the `.md` file directly on GitHub and propose the change. |
| Write code | Keep reading. Issues labeled [`good first issue`](https://github.com/Brokenwatch24/cadencia/labels/good%20first%20issue) are a good place to start. |

Before starting something big, open an issue to talk it over, so nobody does the same work twice.

## Setting up

You need the same things as for using Cadencia (see the [README](README.md#installation)). Then:

```powershell
git clone https://github.com/<your-username>/cadencia.git   # your fork
cd cadencia
npm install
npm run app:dev     # desktop app with hot reload
# or
npm run dev         # just the server + the interface in your browser (http://127.0.0.1:4716)
```

Useful commands:

| Command | What it does |
|---|---|
| `npm run typecheck` | Checks TypeScript types (must be clean before a PR) |
| `npm run build` | Checks types and builds the interface into `dist/` |
| `npm run i18n:check` | Checks that every interface text has its translations (see [Translating the UI](#translating-the-ui)) |
| `npm run capturas` | Regenerates the README screenshots from a demo project (uses nobody's videos) |
| `npm run icono` | Regenerates the app icon |

Your test projects are saved in `workspace/`, which is never committed. To test without touching your real projects, use another folder: `$env:CADENCIA_HOME = "C:\path\to\tests"`.

## How the code is organized

```
electron/       desktop app (window, server startup, updates)
server/         local server: API, media, FFmpeg, export, Claude Code, MCP tools
  mcp.ts          tools Claude uses (each one calls the same API as the interface)
  motion.ts       speed ramps, stabilization and tracking
  series.ts       series: episodes and the instructions Claude builds them from
  variants.ts     Claude's options (project copies to preview and choose from)
  blender.ts      3D with Blender: finds Blender, queues renders, encodes them with transparency
  blender_harness.py  runs inside Blender (headless): imports models, 3D titles, Claude's scenes, camera, lights, motion
  *_worker.py     local AI processes (transcription, segmentation, tracking)
shared/         logic shared by the server, the interface and the renderer
  ops.ts          pure operations on the project (EVERY edit goes through here)
  types.ts        project data model
  graphics.ts     animated infographics (models; drawn in src/remotion/Graphic.tsx)
src/            interface (React)
  remotion/       Remotion composition: what you see in the viewer and in the exported video
  editor/         panels, timeline, inspector
  i18n/           translation layer and dictionaries
comunidad/      online library of styles (.estilo)
scripts/        utilities (screenshots, demo, icon, shortcut, i18n)
```

Some project rules:

- **Every edit is an operation** in `shared/ops.ts`. The interface and Claude use the same ones, so everything can be undone and looks the same to both. If you add a new feature, create its operation (or a server route) and, if it makes sense, its MCP tool in `server/mcp.ts`.
- **What you see in the viewer must look the same in the export.** Effects go in `src/remotion/` using CSS or SVG filters, not only in the interface.
- **Local first.** Never send videos to outside services unless the user explicitly asks for it.
- **Keys never go into projects or `.estilo` files**: only into `~/.cadencia/conexiones.json`, and they're always masked in the interface.
- **Interface texts are written in Spanish in the code** and get translated automatically (see below). Keep the tone friendly and clear, without unnecessary jargon.
- **Icons** come from [lucide-react](https://lucide.dev); we don't draw custom icons.
- Code comments and identifiers are mostly in Spanish; new code can use English or Spanish.

## Translating the UI

Cadencia is available in English (default), Spanish and Chinese. Texts are written in Spanish directly in the code, without wrapping them in functions: a translation layer (`src/i18n/index.ts`) swaps every text that appears on screen for its translation. That means:

- **If you add or change a text**, run `npm run i18n` (it updates `src/i18n/textos.json`) and add its translation to `src/i18n/en.json` and `src/i18n/zh.json`. `npm run i18n:check` tells you what's missing; the GitHub checks fail if anything is.
- **Texts with data** (`` `${n} clips` ``) are translated as patterns: the key is `{0} clips` and the translation can reorder the placeholders.
- **Anything that must not be translated** (project names, text in the video, the transcript, Claude's messages) is marked with the `data-no-i18n` attribute.
- **To add a language**: create `src/i18n/<code>.json` with every key from `textos.json`, add it to `LANGS` and `DICTS` in `src/i18n/index.ts`, to Claude's language rules in `server/claude.ts` (`LANG_RULE`) and to the desktop window texts in `electron/main.cjs` (`TXT`).

## Sending a pull request

1. Fork the repo and create a branch with a descriptive name (`fix-audio-trim`, `transitions-panel`).
2. Keep changes small and focused; one PR per topic.
3. Make sure `npm run typecheck` and `npm run i18n:check` are clean, and try your change in the app.
4. If you change something visible, add a screenshot or GIF to the PR.
5. Describe what changes and why; link the issue if there is one.

A maintainer will review the PR. We may ask for changes; it's nothing personal, it just keeps the project consistent.

## Rights to your contribution

Cadencia is released under the [Functional Source License 1.1](LICENSE.md). By submitting a contribution (code, documentation, styles or assets) you agree that:

1. You have the right to contribute it, because it's your own work or you have permission to share it.
2. It is released under the same license as the project (FSL-1.1-ALv2, which becomes Apache 2.0 after two years).
3. You grant the Cadencia maintainers a perpetual, worldwide, royalty-free, irrevocable license to use, modify, sublicense and distribute your contribution under any license, including commercial versions of Cadencia.

This keeps the project sustainable without having to ask for permission contribution by contribution. You remain the author of your work and can use it however you like.

## Code of conduct

This project follows a [code of conduct](CODE_OF_CONDUCT.md). In short: respect, patience and good faith.
