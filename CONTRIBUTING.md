# Cómo contribuir a Cadencia

¡Gracias por querer ayudar! Cadencia mejora con cada error reportado, cada idea y cada estilo publicado. No hace falta saber programar para contribuir.

## Formas de ayudar

| Quiero… | Cómo |
|---|---|
| Reportar un error | Abre un [issue de error](https://github.com/Brokenwatch24/cadencia/issues/new?template=error.yml). Incluye qué hiciste, qué esperabas y qué pasó. Si puedes, añade el registro del servidor (en la app: `%APPDATA%\Cadencia\logs\servidor.log`). |
| Proponer una función | Abre un [issue de idea](https://github.com/Brokenwatch24/cadencia/issues/new?template=idea.yml) y cuenta qué problema resolvería. |
| Compartir un estilo | Publícalo desde la app (botón del globo en *Estilos*) o súbelo a [`comunidad/estilos`](comunidad/estilos). Lee [comunidad/README.md](comunidad/README.md). |
| Mejorar la documentación | Edita el `.md` directamente en GitHub y propón el cambio. |
| Programar | Sigue leyendo. Los issues marcados como [`buen primer issue`](https://github.com/Brokenwatch24/cadencia/labels/buen%20primer%20issue) son un buen punto de partida. |

Antes de empezar algo grande, abre un issue para hablarlo; así nadie trabaja dos veces en lo mismo.

## Preparar el entorno

Necesitas lo mismo que para usar Cadencia (ver el [README](README.md#instalación)). Después:

```powershell
git clone https://github.com/<tu-usuario>/cadencia.git   # tu fork
cd cadencia
npm install
npm run app:dev     # app de escritorio con recarga en caliente
# o bien
npm run dev         # solo servidor + interfaz en el navegador (http://127.0.0.1:4716)
```

Comandos útiles:

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Comprueba los tipos de TypeScript (debe quedar limpio antes de un PR) |
| `npm run build` | Comprueba los tipos y compila la interfaz en `dist/` |
| `npm run capturas` | Regenera las capturas del README con un proyecto de demo (no usa videos de nadie) |
| `npm run icono` | Regenera el icono de la app |

Tus proyectos de prueba se guardan en `workspace/`, que nunca se sube al repositorio. Para probar sin tocar tus proyectos reales, usa otra carpeta: `$env:CADENCIA_HOME = "C:\ruta\pruebas"`.

## Cómo está organizado el código

```
electron/       app de escritorio (ventana, arranque del servidor, actualizaciones)
server/         servidor local: API, medios, FFmpeg, exportación, Claude Code, herramientas MCP
  mcp.ts          herramientas que usa Claude (cada una llama a la misma API que la interfaz)
  motion.ts       rampas, estabilización y seguimiento
  series.ts       series: capítulos y las instrucciones con las que Claude los monta
  variants.ts     opciones de Claude (copias del proyecto para previsualizar y elegir)
  *_worker.py     procesos de IA local (transcripción, segmentación, seguimiento)
shared/         lógica compartida por servidor, interfaz y render
  ops.ts          operaciones puras sobre el proyecto (TODA edición pasa por aquí)
  types.ts        modelo de datos del proyecto
  graphics.ts     infografías animadas (modelos; se dibujan en src/remotion/Graphic.tsx)
src/            interfaz (React)
  remotion/       composición de Remotion: lo que se ve en el visor y en el video exportado
  editor/         paneles, timeline, inspector
comunidad/      biblioteca en línea de estilos (.estilo)
scripts/        utilidades (capturas, demo, icono, acceso directo)
```

Algunas reglas del proyecto:

- **Toda edición es una operación** de `shared/ops.ts`. La interfaz y Claude usan las mismas, así que todo se puede deshacer y se ve igual para los dos. Si añades una función nueva, crea su operación (o una ruta en el servidor) y, si tiene sentido, su herramienta MCP en `server/mcp.ts`.
- **Lo que se ve en el visor debe salir igual al exportar.** Los efectos van en `src/remotion/` con CSS o filtros SVG, no solo en la interfaz.
- **Local primero.** Nada de enviar videos a servicios externos sin que el usuario lo pida explícitamente.
- **Las llaves nunca van en los proyectos ni en los `.estilo`**: solo en `~/.cadencia/conexiones.json`, y siempre enmascaradas en la interfaz.
- **Los textos de la interfaz se escriben en español en el código** y se traducen solos (ver abajo). Usa un tono cercano y claro, sin tecnicismos innecesarios.
- **Iconos:** de [lucide-react](https://lucide.dev); no se dibujan iconos a mano.

## Traducir la interfaz

Cadencia está en inglés (por defecto), español y chino. Los textos se escriben en español directamente en el código, sin envolverlos en funciones: una capa de traducción (`src/i18n/index.ts`) cambia cada texto que aparece en pantalla por su traducción. Por eso:

- **Si añades o cambias un texto**, ejecuta `npm run i18n` (actualiza `src/i18n/textos.json`) y añade su traducción en `src/i18n/en.json` y `src/i18n/zh.json`. `npm run i18n:check` te dice qué falta; las comprobaciones de GitHub fallan si falta algo.
- **Textos con datos** (`` `${n} clips` ``) se traducen como patrones: la clave es `{0} clips` y la traducción puede reordenar los huecos.
- **Lo que no debe traducirse** (nombres de proyectos, textos del video, la transcripción, mensajes de Claude) se marca con el atributo `data-no-i18n`.
- **Para añadir un idioma**: crea `src/i18n/<código>.json` con todas las claves de `textos.json`, añádelo a `LANGS` y `DICTS` en `src/i18n/index.ts`, al texto de reglas de Claude en `server/claude.ts` (`LANG_RULE`) y a los textos de la ventana de escritorio en `electron/main.cjs` (`TXT`).

## Enviar un pull request

1. Haz un fork y crea una rama con un nombre descriptivo (`arregla-recorte-audio`, `panel-transiciones`).
2. Haz cambios pequeños y enfocados; un PR por tema.
3. Comprueba que `npm run typecheck` queda limpio y prueba tu cambio en la app.
4. Si cambias algo visible, añade una captura o un GIF al PR.
5. Describe qué cambia y por qué; enlaza el issue si existe.

Un mantenedor revisará el PR. Puede que pidamos ajustes, y no es nada personal: es para mantener el proyecto coherente.

## Derechos sobre tu contribución

Cadencia se publica con la [Functional Source License 1.1](LICENSE.md). Al enviar una contribución (código, documentación, estilos o recursos) aceptas que:

1. Tienes derecho a aportarla, porque es obra tuya o tienes permiso para compartirla.
2. Se publica con la misma licencia que el proyecto (FSL-1.1-ALv2, que pasa a Apache 2.0 a los dos años).
3. Concedes a los mantenedores de Cadencia una licencia perpetua, mundial, gratuita e irrevocable para usar, modificar, sublicenciar y distribuir tu contribución bajo cualquier licencia, incluidas versiones comerciales de Cadencia.

Esto permite que el proyecto siga siendo sostenible sin tener que pedir permiso contribución por contribución. Sigues siendo el autor de tu trabajo y puedes usarlo como quieras.

## Código de conducta

Este proyecto sigue un [código de conducta](CODE_OF_CONDUCT.md). En resumen: respeto, paciencia y buena fe.
