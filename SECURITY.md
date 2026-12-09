# Seguridad

Cadencia corre en tu PC y abre un servidor local solo en `127.0.0.1` (no accesible desde la red). Aun así, nos tomamos en serio cualquier fallo de seguridad.

## Cómo reportar un problema

**No abras un issue público.** Usa un [aviso privado de seguridad de GitHub](https://github.com/Brokenwatch24/cadencia/security/advisories/new) con:

- qué versión usas (`package.json` → `version`),
- qué puede hacer alguien con el fallo,
- cómo reproducirlo.

Te responderemos lo antes posible y te daremos crédito en la corrección si lo deseas.

## Qué nos interesa especialmente

- Que una página web pueda llamar a la API local de Cadencia.
- Que un archivo `.estilo` o un proyecto pueda ejecutar código o leer archivos que no debe.
- Cualquier forma de que tus llaves (ElevenLabs, etc.) salgan de `~/.cadencia/conexiones.json`.
