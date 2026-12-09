# Security

Cadencia runs on your PC and opens a local server only on `127.0.0.1` (not reachable from the network). Even so, we take any security issue seriously.

## How to report a problem

**Don't open a public issue.** Use a [private GitHub security advisory](https://github.com/Brokenwatch24/cadencia/security/advisories/new) with:

- which version you're using (`package.json` → `version`),
- what someone could do with the flaw,
- how to reproduce it.

We'll reply as soon as possible and credit you in the fix if you'd like.

## What we're especially interested in

- A web page being able to call Cadencia's local API.
- A `.estilo` file or a project being able to run code or read files it shouldn't.
- Any way for your keys (ElevenLabs, etc.) to leave `~/.cadencia/conexiones.json`.
