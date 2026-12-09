<div align="center">

<img src="build/icon.png" width="96" alt="Icono de Cadencia" />

# Cadencia

**El editor de video de escritorio que manejas conversando con Claude.**

Timeline de verdad, subtítulos animados, color, rampas de velocidad, seguimiento de caras, multicámara y estilos de edición compartidos por la comunidad. Todo local, en tu PC.

[![Release](https://img.shields.io/github/v/release/Brokenwatch24/cadencia?label=versi%C3%B3n&color=f2766a)](https://github.com/Brokenwatch24/cadencia/releases)
[![Licencia: FSL-1.1-ALv2](https://img.shields.io/badge/licencia-FSL--1.1--ALv2-b48cf2)](LICENSE.md)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0c0b0e)
[![Contribuciones bienvenidas](https://img.shields.io/badge/PRs-bienvenidos-7fd6a4)](CONTRIBUTING.md)

[Instalar](#instalación) · [Funciones](#qué-puedes-hacer) · [Estilos de la comunidad](#estilos-de-la-comunidad) · [Contribuir](CONTRIBUTING.md) · [English](#english)

<img src="docs/capturas/editor.png" alt="Editor de Cadencia con un reel vertical, subtítulos, b-roll y el panel de Claude" />

</div>

---

## ¿Qué es Cadencia?

Cadencia es un editor de video que está entre CapCut y DaVinci Resolve, con una diferencia: **puedes pedirle los cambios a Claude en lenguaje normal**. Seleccionas un trozo del timeline y escribes, por ejemplo, «haz este tramo más dinámico», «pon subtítulos estilo karaoke» o «quita los silencios». Claude lo hace sobre el mismo timeline que tú editas a mano. Sus cambios aparecen en violeta hasta que los aceptas, y se deshacen con un clic.

- **Local y privado.** Tus videos no salen de tu PC. Transcripción, quitar fondos y seguimiento funcionan en tu equipo.
- **Usa tu suscripción de Claude.** Cadencia habla con [Claude Code](https://docs.claude.com/en/docs/claude-code/overview), sin llaves de API.
- **Un editor completo.** Cortes, recortes, keyframes, transiciones, máscaras, LUTs, rampas, multicámara… No es solo un chat.
- **Estilos compartibles.** Guarda el «look» de un video (tipografía, subtítulos, color, transiciones, zooms) como un archivo `.estilo` y compártelo con la comunidad.

- **En tu idioma.** La interfaz está en inglés (por defecto), español y chino; se cambia con el selector de la barra superior. Claude te responde en el idioma que elijas.

> Proyecto joven y en desarrollo activo. Por ahora funciona en **Windows**; macOS y Linux están en la [hoja de ruta](#hoja-de-ruta).

## Qué puedes hacer

| | |
|---|---|
| <img src="docs/capturas/texto.png" alt="Editar el video desde la transcripción" /> | **Editar desde el texto.** La voz se transcribe sola. Borra palabras en la transcripción y se corta el video; quita silencios y muletillas de una vez. |
| <img src="docs/capturas/color.png" alt="Panel de color con ruedas y curvas" /> | **Color de verdad.** Looks (teal & orange, cálido, mate…), ruedas de sombras, medios y luces, curvas maestra y RGB, LUTs `.cube` (D-Log M y otras) y croma verde o azul. Se ve igual en el visor y al exportar. |
| <img src="docs/capturas/movimiento.png" alt="Panel de movimiento con rampa de velocidad" /> | **Movimiento.** Rampas de velocidad con curva editable (el sonido se acelera sin voz de ardilla), estabilización, seguimiento de caras (también lejanas) para textos, stickers y máscaras, y multicámara sincronizada por audio. |
| <img src="docs/capturas/titulos.png" alt="Plantillas de títulos y stickers animados" /> | **Títulos y stickers.** Plantillas animadas (impacto, tercio inferior, neón, máquina de escribir, cuenta atrás, suscríbete…), 48 stickers con movimiento continuo y más de 25 tipografías incluidas. |
| <img src="docs/capturas/efectos.png" alt="Panel de efectos con máscaras" /> | **Efectos y fondo con IA.** Viñeta, grano, enfoque, blanco y negro, máscaras con borde suave, y quitar o difuminar el fondo sin pantalla verde (MediaPipe, en tu PC). |
| <img src="docs/capturas/series.png" alt="Página de una serie con sus capítulos" /> | **Series.** Crea una serie con su estilo gráfico, su guía (tono, estructura, lo que se repite) y su tipo: **creada con Claude** (sin grabar nada: fondos animados, textos, infografías, voz y música generadas) o **con tus grabaciones**. Luego escribe el tema del capítulo nuevo y Claude lo monta siguiendo la serie y la estructura del capítulo anterior. |
| <img src="docs/capturas/opciones.png" alt="Vista previa de varias opciones de Claude" /> | **Opciones para elegir.** Pide de 1 a 4 versiones de un mismo cambio («más dinámico», «otro fondo», un capítulo entero…). Claude prepara cada una por separado, las previsualizas con flechas y aplicas la que te guste; las demás se descartan. |
| <img src="docs/capturas/audio.png" alt="Panel de audio" /> | **Audio.** Voz limpia (reducción de ruido), normalizar volumen, la música baja sola cuando hablas, cortes al ritmo de la música y generación de música, voces y efectos con ElevenLabs si conectas tu llave. |

<p align="center"><img src="docs/capturas/infografias.png" alt="Infografías animadas: tarjeta, contador, lista y cierre" /></p>

**Infografías animadas:** contador, barras, lista, progreso, cita, tarjeta con icono, comparación y fondos animados. Se insertan desde *Títulos* o las crea Claude, y se editan como cualquier texto (fuente, color, posición, animación).

**Y además:**
- Formatos 9:16, 16:9, 1:1 y 4:5, con zonas seguras de TikTok, Reels y Shorts.
- Exportación con aceleración por GPU (NVENC) si tienes una NVIDIA.
- Historial completo con deshacer y rehacer: cada cambio, tuyo o de Claude.

## Instalación

### 1. Lo que necesitas

| Programa | Para qué | Cómo instalarlo |
|---|---|---|
| [Node.js](https://nodejs.org) 20 o superior | Ejecutar Cadencia | `winget install OpenJS.NodeJS.LTS` |
| [Git](https://git-scm.com) | Descargar Cadencia y actualizarla | `winget install Git.Git` |
| [FFmpeg](https://ffmpeg.org) | Procesar video y audio | `winget install Gyan.FFmpeg` |
| [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) | Editar conversando (con tu suscripción de Claude) | `npm install -g @anthropic-ai/claude-code` y luego `claude` para iniciar sesión |
| [Python](https://www.python.org) 3.10 – 3.12 *(opcional)* | Transcripción local, fondo con IA y seguimiento | `winget install Python.Python.3.12` |

Después de instalarlos, cierra y vuelve a abrir la terminal para que Windows los encuentre.

### 2. Descargar e instalar Cadencia

```powershell
git clone https://github.com/Brokenwatch24/cadencia.git
cd cadencia
npm install
```

Opcional, pero recomendado:

```powershell
npm run setup:whisper   # transcripción local (subtítulos y editar desde el texto)
npm run setup:fondo     # quitar fondos, seguimiento de caras y personas
```

### 3. Abrir la app

```powershell
npm run app
```

La primera vez prepara la interfaz, lo que tarda unos segundos. Para tenerla a mano como cualquier otro programa:

```powershell
npm run acceso-directo   # crea «Cadencia» en el Escritorio y en el menú Inicio
```

### Actualizaciones

Cadencia se actualiza sola. Cada vez que la abres mira si hay una [versión nueva](https://github.com/Brokenwatch24/cadencia/releases) y te pregunta si quieres instalarla. Si aceptas, descarga los cambios, instala lo necesario y se reinicia. También puedes actualizar a mano con `git pull` y `npm install`.

## Editar con Claude

En el panel de la derecha escribe lo que quieres. Si seleccionas antes un rango del timeline o un trozo de la transcripción, Claude trabaja solo sobre esa parte.

> «Quita los silencios y las muletillas» · «Subtítulos de 3 palabras con la palabra activa en amarillo» · «Zoom suave cuando dice "lo más importante"» · «Pon el b-roll del atardecer cuando habla del viaje» · «Haz que el emoji 🔥 siga su cara»

Con el selector **1 2 3 4** junto a *Enviar* eliges cuántas opciones quieres: con más de una, Claude prepara varias versiones en copias del proyecto y tú eliges cuál aplicar después de verlas.

Claude edita con las mismas herramientas que la interfaz, expuestas como servidor [MCP](https://modelcontextprotocol.io): `cut_ranges`, `add_text`, `add_graphic`, `add_zoom`, `color_grade`, `speed_ramp`, `follow`, `multicam`, `apply_style` y muchas más. Por eso todo lo que hace se puede retocar a mano o deshacer.

## Estilos de la comunidad

<img src="docs/capturas/estilos.png" alt="Panel de estilos con la comunidad en línea" width="720" />

Un **estilo** (`.estilo`) guarda cómo se ve un video: tipografías y colores de los textos, subtítulos, color, transiciones y zooms. **Nunca incluye tus videos ni tus llaves.**

- **Usar estilos de otros:** panel *Estilos* → *Comunidad en línea*. Los estilos salen de la carpeta [`comunidad/estilos`](comunidad/estilos) de este repositorio. Aplícalos completos o por partes, o guárdalos en «Mis estilos».
- **Publicar el tuyo:** en el panel *Estilos* pulsa *Crear* para guardar el aspecto de tu proyecto, y luego el botón del globo. Se abre GitHub con el archivo ya escrito; solo tienes que pulsar *Propose changes*. Cuando se apruebe, lo verá todo el mundo.
- **Compartir solo con tu equipo:** conecta una carpeta compartida (Google Drive, Dropbox, OneDrive o de red).

Más detalles en [comunidad/README.md](comunidad/README.md).

## Atajos de teclado

| Atajo | Acción | Atajo | Acción |
|---|---|---|---|
| `Espacio` | Reproducir / pausar | `Ctrl` `B` | Cortar en el cabezal |
| `←` `→` | Fotograma anterior / siguiente | `Supr` | Borrar clip |
| `Inicio` `Fin` | Ir al principio / final | `Ctrl` `Z` / `Ctrl` `Y` | Deshacer / rehacer |
| `+` `-` | Acercar / alejar el timeline | `Ctrl` `C` `X` `V` `D` | Copiar, cortar, pegar, duplicar |
| `1` – `9` | Cambiar de cámara (multicámara) | `Ctrl` `K` | Escribirle a Claude |
| `F11` | Pantalla completa | `F5` | Recargar la interfaz |

## Cómo está hecho

| Parte | Tecnología |
|---|---|
| App de escritorio | Electron |
| Interfaz | React + Vite + TypeScript (`src/`) |
| Vista previa y exportación | [Remotion](https://www.remotion.dev) (el mismo código pinta el visor y el render) |
| Servidor local | Express + WebSocket (`server/`): proyectos, medios, FFmpeg, exportación y el puente con Claude Code |
| Modelo del proyecto | Un JSON con operaciones puras compartidas por la interfaz y Claude (`shared/ops.ts`) |
| IA local | faster-whisper (transcripción) y MediaPipe (segmentación, caras) |

La guía para desarrolladores está en [CONTRIBUTING.md](CONTRIBUTING.md).

## Hoja de ruta

- [ ] Instalador `.exe` con todo incluido (sin instalar Node, FFmpeg ni Python a mano)
- [ ] macOS y Linux
- [ ] Proxies automáticos para proyectos largos en 4K
- [ ] Seguimiento de objetos (no solo personas)
- [ ] Galería web de estilos con vista previa
- [x] Interfaz en inglés, español y chino
- [ ] Más idiomas (portugués, francés…): [cómo traducir](CONTRIBUTING.md#traducir-la-interfaz)

¿Quieres ayudar con alguna? Mira los [issues abiertos](https://github.com/Brokenwatch24/cadencia/issues).

## Contribuir

Toda ayuda cuenta: reportar un error, proponer una idea, publicar un estilo, mejorar la documentación o enviar código. Empieza por [CONTRIBUTING.md](CONTRIBUTING.md) y por el [código de conducta](CODE_OF_CONDUCT.md).

## Licencia

Cadencia usa la **[Functional Source License 1.1 (FSL-1.1-ALv2)](LICENSE.md)**:

- ✅ Puedes usarla gratis, también para editar videos comerciales y para el trabajo de tu empresa.
- ✅ Puedes leer, modificar y compartir el código, y contribuir con mejoras.
- ❌ No puedes usarla para crear o vender un producto o servicio que compita con Cadencia.
- 🔓 Cada versión pasa a ser **Apache 2.0** (totalmente libre) a los dos años de publicarse.

Cadencia usa **[Remotion](https://www.remotion.dev)**, que tiene su propia licencia: es gratis para personas y empresas de hasta 3 personas, y las organizaciones más grandes necesitan una [licencia de empresa de Remotion](https://www.remotion.dev/license).

Cadencia es un proyecto independiente. No está afiliado a Anthropic ni a ninguna de las marcas mencionadas. «Claude» es una marca de Anthropic.

---

## English

**Cadencia is a local desktop video editor you drive by chatting with Claude.** It has a real timeline, transcript-based editing, animated captions, color wheels and curves, speed ramps, stabilization, face tracking for stickers and masks, audio-synced multicam, AI background removal (on-device) and shareable editing *styles* with a community library hosted in this repo. Claude edits the same timeline you do through an MCP server, using your Claude subscription via Claude Code. Its changes show up in purple until you accept them. **Series** keep a fixed format (style, guide, footage or fully generated) and Claude builds each new episode from just a topic; ask for **1–4 options** of any change and preview them before applying one. Animated **infographics** (counters, bars, lists, progress rings, quotes, cards, comparisons, animated backgrounds) let Claude make whole videos without footage.

- **Install (Windows):** Node.js 20+, Git, FFmpeg and Claude Code, then `git clone`, `npm install`, `npm run app`. See [Instalación](#instalación).
- **Updates:** the app checks GitHub Releases on launch and updates itself.
- **License:** [FSL-1.1-ALv2](LICENSE.md). It is free to use, including for commercial video work. You can't use it to build a competing product, and each version becomes Apache 2.0 after two years.
- **Languages:** the UI is in English by default, with Spanish and Simplified Chinese available from the language picker in the top bar. Claude replies in the language you pick. Want to add another language? See [Traducir la interfaz](CONTRIBUTING.md#traducir-la-interfaz).
