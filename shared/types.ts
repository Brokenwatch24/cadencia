// Modelo de datos de Cadencia. Todo el proyecto es un documento JSON:
// la interfaz y Claude (vía MCP) editan este mismo documento con las operaciones de ops.ts.
// Los tiempos del timeline van en FOTOGRAMAS enteros a project.fps.

export type Aspect = '9:16' | '16:9' | '1:1' | '4:5';

export const ASPECTS: Record<Aspect, { w: number; h: number; label: string }> = {
  '9:16': { w: 1080, h: 1920, label: 'Vertical' },
  '16:9': { w: 1920, h: 1080, label: 'Horizontal' },
  '1:1': { w: 1080, h: 1080, label: 'Cuadrado' },
  '4:5': { w: 1080, h: 1350, label: 'Retrato' },
};

export type Author = 'user' | 'claude';

export interface Word {
  w: string;
  /** segundos en la fuente */
  s: number;
  e: number;
}

export interface MediaItem {
  id: string;
  name: string;
  path: string;
  kind: 'video' | 'audio' | 'image';
  /** segundos */
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  codec?: string;
  status: 'processing' | 'ready' | 'error';
  progress?: number;
  error?: string;
  /** rutas servidas por el servidor local */
  proxyUrl?: string;
  thumbs?: { url: string; count: number; step: number };
  peaksUrl?: string;
  transcriptStatus?: 'none' | 'processing' | 'ready' | 'unavailable' | 'error';
  transcript?: Word[];
  /** sonoridad integrada (LUFS) del audio original */
  loudness?: number;
  /** golpes del ritmo (segundos de la fuente) */
  beats?: number[];
  bpm?: number;
  /** índice del primer golpe fuerte (compás de 4) */
  downbeat?: number;
  beatStatus?: 'processing' | 'ready' | 'error';
  /** voz limpia (filtro de ruido + ecualización) */
  clean?: { status: 'processing' | 'ready' | 'error'; on: boolean };
  /** LUT (.cube) horneado en las copias de edición */
  lut?: { name: string; status: 'processing' | 'ready' | 'error'; error?: string };
  /** fondo con IA: desenfocado o quitado (máscara de persona con MediaPipe, horneada con FFmpeg) */
  bg?: { mode: 'blur' | 'remove'; amount: number; status: 'processing' | 'ready' | 'error'; progress?: number; error?: string };
  /** audio generado con IA */
  gen?: { kind: 'voice' | 'music' | 'sfx'; prompt: string; voiceId?: string };
  /** medio creado a partir de otro (estabilizado o con rampa de velocidad); no se lista en Medios */
  derivedFrom?: string;
  derivedKind?: 'stab' | 'ramp';
  /** estabilización en curso o hecha (en el medio original) */
  stab?: { status: 'processing' | 'ready' | 'error'; progress?: number; error?: string; mediaId?: string; strength: number };
  /** seguimiento de cara/persona (track.json en la carpeta del medio) */
  track?: { status: 'processing' | 'ready' | 'error'; progress?: number; error?: string };
}

export interface Transform {
  scale: number; // 1 = encaja cubriendo el lienzo
  x: number; // px del lienzo
  y: number;
  rotation: number; // grados
  opacity: number; // 0..1
}

export interface ColorAdjust {
  exposure: number; // -100..100
  contrast: number;
  saturation: number;
  temperature: number;
}

export type KfProp = 'scale' | 'x' | 'y' | 'rotation' | 'opacity' | 'volume' | 'blur';
export type Ease = 'linear' | 'smooth' | 'in' | 'out' | 'bounce';

export interface Keyframe {
  /** fotograma relativo al inicio del clip */
  f: number;
  v: number;
  ease: Ease;
}

export type TextAnim = 'none' | 'fade' | 'pop' | 'slide' | 'bounce' | 'typewriter';
/** movimiento continuo mientras el texto o sticker está en pantalla */
export type TextLoop = 'none' | 'wiggle' | 'float' | 'pulse' | 'spin' | 'shake';

export interface TextProps {
  content: string;
  preset: 'title' | 'caption' | 'lower';
  size: number; // px del lienzo
  color: string;
  /** palabras resaltadas */
  highlight?: string[];
  highlightColor?: string;
  /** color de la caja de fondo detrás del texto (vacío = sin caja) */
  background?: string | null;
  /** posición vertical 0 (arriba) .. 1 (abajo) */
  y: number;
  anim: TextAnim;
  weight: number;
  uppercase?: boolean;
  /** familia tipográfica (CSS); vacía = Bricolage Grotesque */
  font?: string;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  /** posición horizontal del centro 0 (izq.) .. 1 (der.) */
  x?: number;
  /** ancho de la caja de texto respecto al lienzo (0.2 .. 1) */
  width?: number;
  /** espaciado entre letras en em */
  letterSpacing?: number;
  lineHeight?: number;
  strokeColor?: string;
  /** contorno en px del lienzo (0 = sin contorno) */
  strokeWidth?: number;
  /** sombra 0..1 */
  shadow?: number;
  /** opacidad de la caja de fondo (color en `background`) */
  boxOpacity?: number;
  /** subtítulos karaoke: cada palabra con su tiempo (fotogramas relativos al inicio del clip) */
  karaoke?: { w: string; s: number; e: number }[];
  loop?: TextLoop;
  /** resplandor de color (neón) */
  glow?: string;
  /** radio de la caja de fondo en em (por defecto 0.3) */
  radius?: number;
}

export type TransitionKind = 'crossfade' | 'black' | 'white' | 'slide' | 'push' | 'zoom' | 'blur' | 'wipe';

/** Transición de entrada: se mezcla con el clip anterior de la misma pista durante `dur` fotogramas. */
export interface Transition {
  kind: TransitionKind;
  dur: number;
}

export interface Clip {
  id: string;
  trackId: string;
  kind: 'video' | 'audio' | 'image' | 'text';
  mediaId?: string;
  start: number; // fotograma del timeline
  dur: number; // fotogramas en el timeline
  in: number; // fotograma de la fuente (a project.fps) donde empieza
  speed: number;
  volume: number; // 0..2
  /** ganancia extra en dB (normalizar) */
  gain?: number;
  muted: boolean;
  fadeIn: number; // fotogramas
  fadeOut: number;
  transform: Transform;
  color: ColorAdjust;
  blur: number; // px
  keyframes: Partial<Record<KfProp, Keyframe[]>>;
  text?: TextProps;
  author: Author;
  /** id de la ejecución de Claude que lo cambió y aún no se acepta */
  pendingRun?: string;
  label?: string;
  transitionIn?: Transition | null;
  fx?: ClipFx;
  /** corrección de color: ruedas (sombras, medios tonos, luces) y curvas */
  grade?: Grade;
  /** rampa de velocidad: el clip usa un medio derivado; `orig` permite deshacerla */
  ramp?: { preset: string; points: [number, number][]; orig: { mediaId: string; in: number; dur: number; speed: number }; audio?: boolean };
  /** el clip sigue a la cara/persona de un video (keyframes de posición generados) */
  follow?: { mediaId: string; target: 'face' | 'person'; scale: boolean };
}

/** Rueda de color: disco (x, y en -1..1) y luminancia (-1..1). */
export interface Wheel {
  x: number;
  y: number;
  l: number;
}

/** Curva: puntos [entrada, salida] en 0..1. */
export type Curve = [number, number][];

export interface Grade {
  lift?: Wheel;
  gamma?: Wheel;
  gain?: Wheel;
  curves?: { m?: Curve; r?: Curve; g?: Curve; b?: Curve };
}

export interface Chroma {
  color: 'green' | 'blue';
  /** cuánto verde/azul se considera fondo 0..1 */
  tolerance: number;
  /** borde suave 0..1 */
  softness: number;
  /** quitar el reflejo de color en los bordes 0..1 */
  spill: number;
}

/** Multicámara: pistas de ángulos sincronizados y cortes entre ellos. */
export interface Multicam {
  trackIds: string[];
  /** desde `f` se ve la pista `trackId` (ordenados) */
  cuts: { f: number; trackId: string }[];
}

/** Máscara en coordenadas del cuadro (0..1), centrada en x,y. */
export interface Mask {
  shape: 'rect' | 'ellipse';
  x: number;
  y: number;
  w: number;
  h: number;
  /** suavizado del borde 0..1 */
  feather: number;
  invert: boolean;
  /** la máscara sigue a la cara o a la persona del propio video */
  follow?: import('./track').MaskFollow | null;
}

export interface ClipFx {
  vignette?: number; // 0..1
  grain?: number; // 0..1
  sharpen?: number; // 0..1
  mono?: number; // 0..1 (blanco y negro)
  mask?: Mask | null;
  chroma?: Chroma | null;
}

export interface Track {
  id: string;
  kind: 'video' | 'audio' | 'text';
  name: string;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface Marker {
  id: string;
  f: number;
  label: string;
  author: Author;
}

export interface Project {
  id: string;
  name: string;
  aspect: Aspect;
  fps: number;
  tracks: Track[];
  clips: Clip[];
  media: MediaItem[];
  markers: Marker[];
  styleId?: string;
  multicam?: Multicam;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  id: number;
  label: string;
  author: Author;
  runId?: string;
  at: number;
}

export interface HistoryState {
  entries: HistoryEntry[];
  /** índice de la entrada actual */
  index: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  aspect: Aspect;
  duration: number;
  clips: number;
  updatedAt: number;
  thumb?: string;
}

// ---- Claude ----

export interface ClaudeStep {
  id: string;
  tool: string;
  label: string;
  status: 'running' | 'done' | 'error';
}

export interface ClaudeMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  range?: { start: number; end: number };
  runId?: string;
  at: number;
}

export interface ClaudeRun {
  id: string;
  status: 'running' | 'done' | 'error' | 'stopped';
  steps: ClaudeStep[];
  changes: number;
  resolution?: 'accepted' | 'reverted';
  error?: string;
  startedAt: number;
  endedAt?: number;
}

export interface ClaudeState {
  available: boolean;
  version?: string;
  sessionId?: string;
  messages: ClaudeMessage[];
  runs: ClaudeRun[];
}

// ---- Exportación ----
export interface ExportJob {
  id: string;
  status: 'bundling' | 'rendering' | 'done' | 'error' | 'cancelled';
  /** texto de la etapa actual (preparando medios, empaquetando, renderizando, uniendo audio…) */
  stage?: string;
  progress: number;
  file: string;
  error?: string;
  startedAt: number;
  endedAt?: number;
}

// ---- WebSocket ----
export type ServerEvent =
  | { type: 'project'; project: Project; history: HistoryState }
  | { type: 'claude'; claude: ClaudeState }
  | { type: 'export'; jobs: ExportJob[] }
  | { type: 'toast'; level: 'info' | 'error'; text: string };
