<div align="center">

<img src="build/icon.png" width="96" alt="Cadencia icon" />

# Cadencia

**The desktop video editor you drive by chatting with Claude.**

A real timeline, animated captions, color grading, speed ramps, face tracking, multicam, series and editing styles shared by the community. Everything runs locally, on your PC.

[![Release](https://img.shields.io/github/v/release/Brokenwatch24/cadencia?label=release&color=f2766a)](https://github.com/Brokenwatch24/cadencia/releases)
[![License: FSL-1.1-ALv2](https://img.shields.io/badge/license-FSL--1.1--ALv2-b48cf2)](LICENSE.md)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0c0b0e)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-7fd6a4)](CONTRIBUTING.md)

**English** · [Español](README.es.md) · [中文](README.zh.md)

[Install](#installation) · [Features](#what-you-can-do) · [Community styles](#community-styles) · [Contributing](CONTRIBUTING.md)

<img src="docs/capturas/editor.png" alt="Cadencia editor with a vertical reel, captions, b-roll and the Claude panel" />

</div>

---

## What is Cadencia?

Cadencia is a video editor that sits somewhere between CapCut and DaVinci Resolve, with one difference: **you can ask Claude for changes in plain language**. Select part of the timeline and type something like "make this part more dynamic", "add karaoke-style captions" or "remove the silences". Claude makes the edit on the same timeline you edit by hand. Its changes show up in purple until you accept them, and you can undo them with one click.

- **Local and private.** Your videos never leave your PC. Transcription, background removal and tracking all run on your machine.
- **Uses your Claude subscription.** Cadencia talks to [Claude Code](https://docs.claude.com/en/docs/claude-code/overview), no API keys needed.
- **A full editor.** Cuts, trims, keyframes, transitions, masks, LUTs, speed ramps, multicam… It's not just a chat box.
- **Shareable styles.** Save the look of a video (fonts, captions, color, transitions, zooms) as a `.estilo` file and share it with the community.
- **In your language.** The interface is in English (default), Spanish and Chinese; switch it from the top bar. Claude replies in the language you pick.

> A young project under active development. It currently runs on **Windows**; macOS and Linux are on the [roadmap](#roadmap).

## What you can do

| | |
|---|---|
| <img src="docs/capturas/texto.png" alt="Editing the video from its transcript" /> | **Edit from the transcript.** Speech is transcribed automatically. Delete words in the transcript and the video gets cut; remove silences and filler words in one go. |
| <img src="docs/capturas/color.png" alt="Color panel with wheels and curves" /> | **Real color grading.** Looks (teal & orange, warm, matte…), shadow/midtone/highlight wheels, master and RGB curves, `.cube` LUTs (D-Log M and others) and green or blue screen keying. It looks the same in the viewer and in the export. |
| <img src="docs/capturas/movimiento.png" alt="Motion panel with a speed ramp" /> | **Motion.** Speed ramps with an editable curve (audio speeds up without the chipmunk voice), stabilization, face tracking (even for distant faces) for text, stickers and masks, and multicam synced by audio. |
| <img src="docs/capturas/titulos.png" alt="Animated title templates and stickers" /> | **Titles and stickers.** Animated templates (impact, lower third, neon, typewriter, countdown, subscribe…), 48 stickers with continuous motion and more than 25 bundled fonts. |
| <img src="docs/capturas/efectos.png" alt="Effects panel with masks" /> | **Effects and AI background.** Vignette, grain, sharpen, black and white, soft-edged masks, and removing or blurring the background without a green screen (MediaPipe, on your PC). |
| <img src="docs/capturas/series.png" alt="A series page with its episodes" /> | **Series.** Create a series with its own visual style, a guide (tone, structure, recurring elements) and a type: **made with Claude** (no filming: animated backgrounds, text, infographics, generated voice and music) or **with your footage**. Then type the topic of the next episode and Claude builds it following the series and the previous episode's structure. |
| <img src="docs/capturas/opciones.png" alt="Previewing several options from Claude" /> | **Options to choose from.** Ask for 1 to 4 versions of the same change ("more dynamic", "a different background", a whole episode…). Claude prepares each one separately, you flip through them in a preview and apply the one you like; the rest are discarded. |
| <img src="docs/capturas/audio.png" alt="Audio panel" /> | **Audio.** Clean voice (noise reduction), loudness normalization, music that ducks automatically when you speak, cuts on the beat, and music, voice and sound effect generation with ElevenLabs if you connect your key. |

<p align="center"><img src="docs/capturas/infografias.png" alt="Animated infographics: card, counter, list and outro" /></p>

**Animated infographics:** counter, bars, list, progress, quote, icon card, comparison and animated backgrounds. Insert them from *Titles* or let Claude create them, and edit them like any other text (font, color, position, animation).

**3D with Blender:** if you have [Blender](https://www.blender.org) installed (free), Cadencia uses it in the background to drop 3D models (`.glb`, `.gltf`, `.obj`, `.fbx`, `.stl`, `.usdz`, `.blend`…) and 3D titles into your video, with a transparent background so they sit on top of your footage. You pick the entrance, the motion and the lighting in *Generate → 3D*, or ask Claude: "put this model spinning in the corner", "make a chrome 3D logo with my name". Claude can also write whole 3D scenes in Python for Blender, or render one of your `.blend` files.

**And also:**
- 9:16, 16:9, 1:1 and 4:5 formats, with TikTok, Reels and Shorts safe zones.
- GPU-accelerated export (NVENC) if you have an NVIDIA card.
- Full history with undo and redo: every change, yours or Claude's.

## Installation

### 1. What you need

| Program | What for | How to install it |
|---|---|---|
| [Node.js](https://nodejs.org) 20 or later | Running Cadencia | `winget install OpenJS.NodeJS.LTS` |
| [Git](https://git-scm.com) | Downloading and updating Cadencia | `winget install Git.Git` |
| [FFmpeg](https://ffmpeg.org) | Processing video and audio | `winget install Gyan.FFmpeg` |
| [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) | Editing by chatting (with your Claude subscription) | `npm install -g @anthropic-ai/claude-code`, then run `claude` to sign in |
| [Python](https://www.python.org) 3.10 – 3.12 *(optional)* | Local transcription, AI background and tracking | `winget install Python.Python.3.12` |
| [Blender](https://www.blender.org) 4.2 or later *(optional)* | 3D models, 3D titles and 3D scenes | `winget install BlenderFoundation.Blender` (Steam works too) |

After installing them, close and reopen the terminal so Windows can find them.

### 2. Download and install Cadencia

```powershell
git clone https://github.com/Brokenwatch24/cadencia.git
cd cadencia
npm install
```

Optional, but recommended:

```powershell
npm run setup:whisper   # local transcription (captions and editing from the transcript)
npm run setup:fondo     # background removal, face and person tracking
```

### 3. Open the app

```powershell
npm run app
```

The first launch builds the interface, which takes a few seconds. To keep it handy like any other program:

```powershell
npm run acceso-directo   # creates a "Cadencia" shortcut on the Desktop and in the Start menu
```

### Updates

Cadencia updates itself. Every time you open it, it checks for a [new release](https://github.com/Brokenwatch24/cadencia/releases) and asks whether you want to install it. If you accept, it downloads the changes, installs what's needed and restarts. You can also update by hand with `git pull` and `npm install`.

## Editing with Claude

Type what you want in the panel on the right. If you first select a range on the timeline or part of the transcript, Claude works only on that part.

> "Remove the silences and filler words" · "3-word captions with the active word in yellow" · "Slow zoom when he says 'the most important thing'" · "Put the sunset b-roll where she talks about the trip" · "Make the 🔥 emoji follow his face"

The **1 2 3 4** picker next to *Send* sets how many options you want: with more than one, Claude prepares several versions in copies of the project and you choose which one to apply after watching them.

Claude edits with the same tools as the interface, exposed as an [MCP](https://modelcontextprotocol.io) server: `cut_ranges`, `add_text`, `add_graphic`, `render_3d_model`, `add_zoom`, `color_grade`, `speed_ramp`, `follow`, `multicam`, `apply_style` and many more. That's why everything it does can be tweaked by hand or undone.

## Community styles

<img src="docs/capturas/estilos.png" alt="Styles panel with the online community library" width="720" />

A **style** (`.estilo`) stores how a video looks: text fonts and colors, captions, color grading, transitions and zooms. **It never includes your videos or your keys.**

- **Use other people's styles:** *Styles* panel → *Online community*. Styles come from the [`comunidad/estilos`](comunidad/estilos) folder of this repository. Apply them whole or in parts, or save them to "My styles".
- **Publish yours:** in the *Styles* panel, click *Create* to save your project's look, then the globe button. GitHub opens with the file already written; just click *Propose changes*. Once it's approved, everyone will see it.
- **Share only with your team:** connect a shared folder (Google Drive, Dropbox, OneDrive or a network drive).

More details in [comunidad/README.md](comunidad/README.md).

## Keyboard shortcuts

| Shortcut | Action | Shortcut | Action |
|---|---|---|---|
| `Space` | Play / pause | `Ctrl` `B` | Split at the playhead |
| `←` `→` | Previous / next frame | `Del` | Delete clip |
| `Home` `End` | Go to start / end | `Ctrl` `Z` / `Ctrl` `Y` | Undo / redo |
| `+` `-` | Zoom the timeline in / out | `Ctrl` `C` `X` `V` `D` | Copy, cut, paste, duplicate |
| `1` – `9` | Switch camera (multicam) | `Ctrl` `K` | Message Claude |
| `F11` | Full screen | `F5` | Reload the interface |

## How it's built

| Part | Technology |
|---|---|
| Desktop app | Electron |
| Interface | React + Vite + TypeScript (`src/`) |
| Preview and export | [Remotion](https://www.remotion.dev) (the same code draws the viewer and the render) |
| Local server | Express + WebSocket (`server/`): projects, media, FFmpeg, export and the bridge to Claude Code |
| Project model | A JSON document with pure operations shared by the interface and Claude (`shared/ops.ts`) |
| Local AI | faster-whisper (transcription) and MediaPipe (segmentation, faces) |

The developer guide is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Roadmap

- [ ] All-in-one `.exe` installer (no need to install Node, FFmpeg or Python by hand)
- [ ] macOS and Linux
- [ ] Automatic proxies for long 4K projects
- [ ] Object tracking (not just people)
- [ ] Web gallery of styles with previews
- [x] Interface in English, Spanish and Chinese
- [x] Series, options with preview and animated infographics
- [x] 3D models, titles and scenes with Blender
- [ ] More languages (Portuguese, French…): [how to translate](CONTRIBUTING.md#translating-the-ui)

Want to help with one of these? Check the [open issues](https://github.com/Brokenwatch24/cadencia/issues).

## Contributing

Every bit of help counts: reporting a bug, suggesting an idea, publishing a style, improving the docs or sending code. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Issues and discussions are welcome in English, Spanish or Chinese.

## License

Cadencia uses the **[Functional Source License 1.1 (FSL-1.1-ALv2)](LICENSE.md)**:

- ✅ You can use it for free, including for commercial video work and inside your company.
- ✅ You can read, modify and share the code, and contribute improvements.
- ❌ You can't use it to build or sell a product or service that competes with Cadencia.
- 🔓 Each version becomes **Apache 2.0** (fully open) two years after its release.

Cadencia uses **[Remotion](https://www.remotion.dev)**, which has its own license: it's free for individuals and companies of up to 3 people, and larger organizations need a [Remotion company license](https://www.remotion.dev/license).

Cadencia is an independent project. It is not affiliated with Anthropic or any of the brands mentioned. "Claude" is a trademark of Anthropic.
