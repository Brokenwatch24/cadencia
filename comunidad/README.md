# Community style library

The files in [`estilos/`](estilos) show up in Cadencia, in the **Styles → Online community** panel, for everyone who uses the app. Each one is a `.estilo` file: a small JSON document that describes *how a video looks*, never its content.

## What a style stores

| Part | What it includes |
|---|---|
| Text | Font, weight, colors, outline, shadow and animation of titles, captions and labels |
| Captions | Words per line, height, and whether the active word is highlighted (karaoke) |
| Color | Exposure, contrast, saturation and temperature |
| Transitions | Type and duration |
| Zooms | Emphasis zooms |
| Recipe | Text instructions for Claude ("remove silences longer than 0.3 s, cut on the beats…") |

A style **does not include** videos, audio, images, paths on your PC or keys. The automatic check rejects any file that tries to.

## Publishing your style

### From the app (easiest)

1. Edit a project until you like how it looks.
2. In **Styles**, click **Create** and give it a name and description. If you like, also write the recipe for Claude.
3. On your style's card, click the **globe** button. GitHub opens with the file already written.
4. Click **Commit changes** or **Propose changes**. If you don't have permissions on the repository, GitHub creates a copy (fork) and a proposal (pull request) automatically.

### By hand

Upload your `.estilo` to `comunidad/estilos/` with a pull request (you don't need to touch `indice.json`: it updates itself once approved). It must meet these rules:

- Lowercase file name, without spaces or accents: `my-style-ab12.estilo`.
- `"format": "cadencia.estilo"`, a unique `id`, a `name` (max. 60 characters) and an `accent` in `#rrggbb` format.
- Smaller than 64 KB.

Check your file before sending it with:

```powershell
npx tsx scripts/validar-estilos.ts
```

## Which styles we accept

- Made by you, or with permission from whoever made them.
- With a name and description that explain what they're for ("for recipes", "for vertical podcasts"…).
- Without other brands' names or offensive content.
- Different from the ones already there; if it's a variation, say so in the description.

Styles can have their name and description in any language.

By publishing a style you accept the terms in [CONTRIBUTING.md](../CONTRIBUTING.md#rights-to-your-contribution).

## Prefer to share only with your team?

In **Styles → Your author name and shared folder** you can connect a Google Drive, Dropbox, OneDrive or network folder. Styles you publish there are only visible to people with access to that folder.
