# Cadencia · arnés de render 3D para Blender (se ejecuta con `blender -b --factory-startup -P blender_harness.py -- params.json`).
#
# Modos:
#   model  → importa un modelo (.glb .gltf .obj .fbx .stl .ply .usd* .blend), lo centra, encuadra la cámara, pone luces y lo anima
#   title  → texto 3D (extruido y biselado) con la misma cámara, luces y animaciones
#   script → código bpy escrito por Claude (con ayudas: material, add_text, import_model, frame_camera, lights, animate…)
#   blend  → renderiza un .blend tal cual, con su cámara y sus luces (solo cambia la salida y, si se pide, tamaño y fotogramas)
#
# Salida: PNG por fotograma (RGBA si el fondo es transparente) en out_dir/f_0001.png…; el servidor los convierte a video.
import bpy
import json
import math
import os
import sys
import traceback

from mathutils import Vector

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
P = json.load(open(ARGV[0], encoding='utf-8')) if ARGV else {}


def log(msg):
    print('[cadencia] ' + str(msg), flush=True)


# ---------------------------------------------------------------- colores y easing

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_color(h, alpha=1.0):
    """'#rrggbb' → color lineal RGBA (lo que esperan los materiales y las luces)."""
    h = (h or '#ffffff').lstrip('#')
    if len(h) == 3:
        h = ''.join(ch * 2 for ch in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def clamp01(t):
    return max(0.0, min(1.0, t))


def ease_out_cubic(t):
    t = clamp01(t)
    return 1 - (1 - t) ** 3


def ease_in_out(t):
    t = clamp01(t)
    return 3 * t * t - 2 * t * t * t


def ease_out_back(t, s=1.70158):
    t = clamp01(t) - 1
    return 1 + t * t * ((s + 1) * t + s)


# ---------------------------------------------------------------- escena y render

W = int(P.get('width', 1080))
H = int(P.get('height', 1920))
FPS = float(P.get('fps', 30))
FRAMES = max(1, int(P.get('frames', 150)))
SECONDS = FRAMES / FPS
ACCENT = hex_color(P.get('accent', '#f2766a'))


def engine_id(name):
    items = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items}
    if name == 'cycles' and 'CYCLES' in items:
        return 'CYCLES'
    for cand in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        if cand in items:
            return cand
    return 'CYCLES'


def setup_gpu_cycles():
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                devs = [d for d in prefs.devices if d.type == kind]
                if devs:
                    for d in prefs.devices:
                        d.use = d.type == kind
                    bpy.context.scene.cycles.device = 'GPU'
                    log('Cycles en GPU (' + kind + ')')
                    return
            except Exception:
                continue
    except Exception:
        pass
    log('Cycles en CPU')


def setup_render(scene, keep_size=False, keep_frames=False, keep_engine=False):
    r = scene.render
    if not keep_engine or P.get('engine'):
        r.engine = engine_id(P.get('engine', 'eevee'))
    if not keep_size:
        r.resolution_x, r.resolution_y = W, H
        r.resolution_percentage = 100
        r.pixel_aspect_x = r.pixel_aspect_y = 1
    fps_int = max(1, round(FPS))
    r.fps = fps_int
    r.fps_base = fps_int / FPS
    if not keep_frames:
        scene.frame_start = 1
        scene.frame_end = FRAMES
    r.film_transparent = bool(P.get('transparent', True))
    s = r.image_settings
    try:
        s.media_type = 'IMAGE'
    except Exception:
        pass
    s.file_format = 'PNG'
    s.color_mode = 'RGBA' if r.film_transparent else 'RGB'
    s.color_depth = '8'
    s.compression = 15
    r.use_file_extension = True
    r.filepath = os.path.join(P['out_dir'], 'f_')
    look = P.get('look')
    if look:
        try:
            scene.view_settings.view_transform = look
        except Exception:
            pass
    samples = int(P.get('samples') or 0)
    keep_samples = keep_engine and not samples  # un .blend conserva sus muestras
    if r.engine == 'CYCLES':
        setup_gpu_cycles()
        if not keep_samples:
            scene.cycles.samples = samples or 96
        try:
            scene.cycles.use_denoising = True
        except Exception:
            pass
    else:
        try:
            if not keep_samples:
                scene.eevee.taa_render_samples = samples or 48
        except Exception:
            pass
    # rápido en borrador: mitad de resolución
    if P.get('quality') == 'draft' and not keep_size:
        r.resolution_percentage = 50


def set_world(scene, color=(0.05, 0.05, 0.06, 1), strength=1.0):
    world = scene.world or bpy.data.worlds.new('Mundo')
    scene.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None)
    if bg is None:
        bg = world.node_tree.nodes.new('ShaderNodeBackground')
        out = next((n for n in world.node_tree.nodes if n.type == 'OUTPUT_WORLD'), None) or world.node_tree.nodes.new('ShaderNodeOutputWorld')
        world.node_tree.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = color
    bg.inputs[1].default_value = strength
    return world


def material(color='#ffffff', roughness=0.4, metallic=0.0, emission=0.0, name='Material'):
    """Material Principled. `color` en hex o RGBA lineal; `emission` > 0 hace que brille con ese color."""
    rgba = hex_color(color) if isinstance(color, str) else tuple(color)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = rgba
    b.inputs['Roughness'].default_value = roughness
    b.inputs['Metallic'].default_value = metallic
    if emission > 0:
        key = 'Emission Color' if 'Emission Color' in b.inputs else 'Emission'
        b.inputs[key].default_value = rgba
        b.inputs['Emission Strength'].default_value = emission
    return m


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def new_empty(name):
    return link(bpy.data.objects.new(name, None))


# ---------------------------------------------------------------- modelos

IMPORTERS = {
    '.glb': lambda p: bpy.ops.import_scene.gltf(filepath=p),
    '.gltf': lambda p: bpy.ops.import_scene.gltf(filepath=p),
    '.obj': lambda p: bpy.ops.wm.obj_import(filepath=p),
    '.fbx': lambda p: bpy.ops.import_scene.fbx(filepath=p),
    '.stl': lambda p: bpy.ops.wm.stl_import(filepath=p),
    '.ply': lambda p: bpy.ops.wm.ply_import(filepath=p),
    '.usd': lambda p: bpy.ops.wm.usd_import(filepath=p),
    '.usda': lambda p: bpy.ops.wm.usd_import(filepath=p),
    '.usdc': lambda p: bpy.ops.wm.usd_import(filepath=p),
    '.usdz': lambda p: bpy.ops.wm.usd_import(filepath=p),
}


def import_model(path, keep_cameras=False, keep_lights=False):
    """Importa un modelo y devuelve sus objetos (sin las cámaras ni luces que traiga, salvo que se pidan)."""
    before = set(bpy.data.objects)
    ext = os.path.splitext(path)[1].lower()
    if ext == '.blend':
        with bpy.data.libraries.load(path, link=False) as (src, dst):
            dst.objects = list(src.objects)
        for o in dst.objects:
            if o is not None and o.name not in bpy.context.scene.collection.objects:
                link(o)
    elif ext in IMPORTERS:
        IMPORTERS[ext](path)
    else:
        raise RuntimeError('Formato 3D no soportado: ' + ext)
    objs = [o for o in bpy.data.objects if o not in before]
    for o in list(objs):
        if (o.type == 'CAMERA' and not keep_cameras) or (o.type == 'LIGHT' and not keep_lights):
            objs.remove(o)
            bpy.data.objects.remove(o, do_unlink=True)
    log('Importados %d objetos de %s' % (len(objs), os.path.basename(path)))
    return objs


def world_bbox(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e18, 1e18, 1e18))
    hi = Vector((-1e18, -1e18, -1e18))
    found = False
    for o in objs:
        if o.type not in {'MESH', 'CURVE', 'FONT', 'SURFACE', 'META', 'CURVES', 'POINTCLOUD', 'VOLUME', 'GREASEPENCIL'}:
            continue
        ev = o.evaluated_get(dg)
        for c in ev.bound_box:
            p = ev.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
            found = True
    if not found:
        return Vector((-1, -1, -1)), Vector((1, 1, 1))
    return lo, hi


def ensure_materials(objs, color):
    """Los modelos sin material (STL, OBJ sueltos) salen grises: les pone uno con el color de acento."""
    mat = None
    for o in objs:
        if o.type != 'MESH' or o.data is None:
            continue
        if len(o.data.materials) == 0 or all(m is None for m in o.data.materials):
            mat = mat or material(color, roughness=0.35, name='Cadencia')
            o.data.materials.clear()
            o.data.materials.append(mat)


def normalize(objs, size=2.0):
    """Mete los objetos en un pivote centrado en el origen y los escala para que midan `size` por su lado mayor.
    Devuelve (pivote, radio de la esfera que los envuelve, z del suelo)."""
    roots = [o for o in objs if o.parent is None or o.parent not in objs]
    lo, hi = world_bbox(objs)
    center = (lo + hi) / 2
    dims = hi - lo
    k = size / max(dims.x, dims.y, dims.z, 1e-6)
    pivot = new_empty('Pivote')
    fit = new_empty('Ajuste')
    fit.location = -center * k
    fit.scale = (k, k, k)
    fit.parent = pivot
    for o in roots:
        mw = o.matrix_world.copy()
        o.parent = fit
        o.matrix_parent_inverse = fit.matrix_world.inverted()
        o.matrix_world = mw
    bpy.context.view_layer.update()
    radius = (dims * k).length / 2
    floor_z = (lo.z - center.z) * k
    return pivot, radius, floor_z


# ---------------------------------------------------------------- cámara y luces

ANGLES = {
    # (azimut desde el frente en grados, elevación en grados)
    'front': (0, 4),
    'three_quarter': (-32, 14),
    'side': (-80, 6),
    'low': (-18, -12),
    'top': (-20, 55),
}


def direction(az, el):
    a, e = math.radians(az), math.radians(el)
    # frente = mirar desde -Y hacia +Y
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def look_at(obj, target=(0, 0, 0)):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def frame_camera(radius=1.0, angle='three_quarter', target=(0, 0, 0), lens=50, margin=1.12, width=None, height=None):
    """Cámara que encuadra una esfera de `radius` (o un rectángulo width×height de frente)."""
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new('Cámara')
    cam_data.lens = lens
    cam_data.sensor_fit = 'AUTO'
    cam_data.clip_start = 0.01
    cam_data.clip_end = 1000
    cam = link(bpy.data.objects.new('Cámara', cam_data))
    scene.camera = cam
    rx, ry = scene.render.resolution_x, scene.render.resolution_y
    big = 2 * math.atan(cam_data.sensor_width / 2 / lens)
    if rx >= ry:
        hfov, vfov = big, 2 * math.atan(math.tan(big / 2) * ry / rx)
    else:
        vfov, hfov = big, 2 * math.atan(math.tan(big / 2) * rx / ry)
    if width is not None and height is not None:
        dist = max(width / 2 / math.tan(hfov / 2), height / 2 / math.tan(vfov / 2)) * margin + radius * 0.2
    else:
        dist = radius / math.sin(min(hfov, vfov) / 2) * margin
    az, el = ANGLES.get(angle, ANGLES['three_quarter']) if isinstance(angle, str) else angle
    cam.location = Vector(target) + direction(az, el) * dist
    look_at(cam, target)
    return cam, dist


def area_light(name, az, el, dist, power, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = power
    ld.size = size
    ld.color = color[:3]
    lo = link(bpy.data.objects.new(name, ld))
    lo.location = direction(az, el) * dist
    look_at(lo)
    return lo


def lights(style='studio', radius=1.0, camera_az=-32):
    """Iluminación preparada. Las luces se colocan respecto a la cámara para que siempre favorezcan."""
    d = max(3.0, radius * 3.2)
    k = (d / 4.0) ** 2  # misma luz sobre el objeto aunque cambie la distancia
    scene = bpy.context.scene
    a = camera_az
    if style == 'none':
        return
    if style == 'soft':
        area_light('Principal', a + 20, 45, d, 900 * k, radius * 4)
        area_light('Relleno', a - 70, 10, d, 260 * k, radius * 4)
        set_world(scene, (0.32, 0.32, 0.34, 1), 1.0)
    elif style == 'dramatic':
        area_light('Principal', a + 75, 25, d, 1100 * k, radius * 1.2)
        area_light('Contra', a + 180, 35, d, 1500 * k, radius * 1.0, (0.75, 0.85, 1.0))
        set_world(scene, (0.004, 0.004, 0.006, 1), 1.0)
    elif style == 'neon':
        acc = ACCENT
        area_light('Principal', a + 10, 30, d, 250 * k, radius * 2)
        area_light('Neón A', a + 120, 15, d, 1600 * k, radius * 1.2, acc)
        area_light('Neón B', a - 120, 15, d, 1600 * k, radius * 1.2, (0.15, 0.75, 1.0))
        set_world(scene, (0.01, 0.008, 0.02, 1), 1.0)
    else:  # studio
        area_light('Principal', a + 40, 35, d, 750 * k, radius * 2.2)
        area_light('Relleno', a - 60, 12, d, 260 * k, radius * 3)
        area_light('Contra', a + 170, 40, d, 900 * k, radius * 1.5)
        set_world(scene, (0.09, 0.09, 0.1, 1), 1.0)


def shadow_floor(z):
    """Suelo que solo recoge la sombra (solo con Cycles); así el objeto «se apoya» sobre el video."""
    if bpy.context.scene.render.engine != 'CYCLES':
        return None
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, z))
    plane = bpy.context.active_object
    plane.name = 'Sombra'
    plane.is_shadow_catcher = True
    return plane


# ---------------------------------------------------------------- animación

def animate(obj, fn, props=('location', 'rotation_euler', 'scale')):
    """Llama a fn(t, f) en cada fotograma (t de 0 a 1, f desde 1) y guarda un keyframe de las propiedades que cambie.
    fn puede modificar obj (u otros objetos) directamente."""
    for f in range(1, FRAMES + 1):
        t = (f - 1) / max(1, FRAMES - 1)
        bpy.context.scene.frame_set(f)
        fn(t, f)
        for prop in props:
            obj.keyframe_insert(data_path=prop, frame=f)


def motion(pivot, intro='pop', loop='turntable', radius=1.0, spin_dir=1):
    """Intro (pop, spin, flip, rise, none) seguida de un movimiento continuo (turntable, float, swing, none)."""
    intro_frames = 0 if intro in (None, 'none') else min(FRAMES, max(1, round(FPS * min(0.9, SECONDS * 0.4))))
    base_rot = pivot.rotation_euler.copy()

    def fn(t, f):
        sec = (f - 1) / FPS
        u = clamp01((f - 1) / max(1, intro_frames)) if intro_frames else 1.0
        sc, rx, rz, z = 1.0, 0.0, 0.0, 0.0
        if intro == 'pop':
            sc = ease_out_back(u, 2.2) if u < 1 else 1.0
            rz += math.radians(-70) * (1 - ease_out_cubic(u))
        elif intro == 'spin':
            sc = 0.6 + 0.4 * ease_out_cubic(u)
            rz += math.radians(-180) * (1 - ease_out_cubic(u))
        elif intro == 'flip':
            rx += math.radians(90) * (1 - ease_out_back(u, 1.4))
        elif intro == 'rise':
            z -= radius * 1.6 * (1 - ease_out_cubic(u))
            rx += math.radians(25) * (1 - ease_out_cubic(u))
        if intro_frames and u < 1:
            sc = max(0.0001, sc)
        if loop == 'turntable':
            # una vuelta exacta en todo el clip: el final empalma con el principio
            rz += spin_dir * 2 * math.pi * (f - 1) / FRAMES
        elif loop == 'float':
            rz += math.radians(14) * math.sin(2 * math.pi * sec / 4.0)
            rx += math.radians(4) * math.sin(2 * math.pi * sec / 3.1)
            z += radius * 0.05 * math.sin(2 * math.pi * sec / 2.6)
        elif loop == 'swing':
            rz += math.radians(28) * math.sin(2 * math.pi * sec / max(2.0, SECONDS))
        elif loop == 'slow':
            rz += spin_dir * math.radians(18) * sec
        pivot.scale = (sc, sc, sc)
        pivot.rotation_euler = (base_rot.x + rx, base_rot.y, base_rot.z + rz)
        pivot.location = (0, 0, z)

    animate(pivot, fn)


# ---------------------------------------------------------------- texto 3D

def add_text(body, font=None, extrude=0.12, bevel=0.018, size=1.0, align='CENTER', line_spacing=0.9):
    curve = bpy.data.curves.new('Texto', 'FONT')
    curve.body = body
    curve.align_x = align
    curve.align_y = 'CENTER'
    curve.size = size
    curve.extrude = extrude
    curve.bevel_depth = bevel
    curve.bevel_resolution = 3
    curve.space_line = line_spacing
    if font and os.path.exists(font):
        try:
            curve.font = bpy.data.fonts.load(font, check_existing=True)
        except Exception as e:
            log('No se pudo cargar la fuente %s (%s); uso la de Blender' % (font, e))
    obj = link(bpy.data.objects.new('Texto', curve))
    obj.rotation_euler = (math.radians(90), 0, 0)  # de pie, mirando a la cámara
    bpy.context.view_layer.update()
    return obj


TITLE_LOOKS = {
    'gloss': dict(roughness=0.22, metallic=0.0),
    'matte': dict(roughness=0.75, metallic=0.0),
    'metal': dict(roughness=0.18, metallic=1.0),
    'chrome': dict(roughness=0.04, metallic=1.0),
    'neon': dict(roughness=0.4, metallic=0.0, emission=6.0),
}


# ---------------------------------------------------------------- modos

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_render(scene)
    set_world(scene)
    return scene


def run_model():
    scene = reset()
    objs = import_model(P['model_path'])
    if not objs:
        raise RuntimeError('El archivo no tiene objetos que renderizar')
    ensure_materials(objs, P.get('color') or P.get('accent', '#f2766a'))
    pivot, radius, floor_z = normalize(objs)
    angle = P.get('angle', 'three_quarter')
    cam, dist = frame_camera(radius, angle, margin=float(P.get('margin', 1.12)))
    lights(P.get('lighting', 'studio'), radius, ANGLES.get(angle, ANGLES['three_quarter'])[0])
    if not P.get('transparent', True) and P.get('background'):
        set_world(scene, hex_color(P['background']), 1.0)
    if P.get('floor'):
        shadow_floor(floor_z)
    motion(pivot, P.get('intro', 'pop'), P.get('motion', 'turntable'), radius, -1 if P.get('reverse') else 1)
    scene.frame_set(1)


def run_title():
    scene = reset()
    font = P.get('font_path')
    obj = add_text(P.get('text', 'Cadencia'), font, extrude=float(P.get('extrude', 0.14)), bevel=float(P.get('bevel', 0.02)))
    look = TITLE_LOOKS.get(P.get('finish', 'gloss'), TITLE_LOOKS['gloss'])
    obj.data.materials.append(material(P.get('color', '#ffffff'), name='Título', **look))
    if look.get('metallic', 0) > 0.5:
        set_world(scene, (0.55, 0.55, 0.6, 1), 1.0)
    pivot, radius, _ = normalize([obj], size=2.0)
    lo, hi = world_bbox([obj])
    cam, dist = frame_camera(radius, P.get('angle', 'front'), width=(hi.x - lo.x), height=(hi.z - lo.z), margin=float(P.get('margin', 1.25)))
    lights(P.get('lighting', 'studio'), radius, ANGLES.get(P.get('angle', 'front'), ANGLES['front'])[0])
    if look.get('metallic', 0) > 0.5:
        set_world(scene, (0.55, 0.55, 0.6, 1), 1.0)
    if not P.get('transparent', True) and P.get('background'):
        set_world(scene, hex_color(P['background']), 1.0)
    motion(pivot, P.get('intro', 'spin'), P.get('motion', 'float'), radius)
    scene.frame_set(1)


def run_script():
    scene = reset()
    code = open(P['code_path'], encoding='utf-8').read()
    ns = {
        'bpy': bpy, 'math': math, 'Vector': Vector, 'P': P, 'W': W, 'H': H, 'FPS': FPS, 'FRAMES': FRAMES, 'SECONDS': SECONDS,
        'ACCENT': ACCENT, 'ASSETS': P.get('assets', {}), 'hex_color': hex_color, 'material': material, 'add_text': add_text,
        'import_model': import_model, 'normalize': normalize, 'world_bbox': world_bbox, 'frame_camera': frame_camera,
        'lights': lights, 'area_light': area_light, 'set_world': set_world, 'look_at': look_at, 'animate': animate,
        'motion': motion, 'shadow_floor': shadow_floor, 'ease_out_cubic': ease_out_cubic, 'ease_in_out': ease_in_out,
        'ease_out_back': ease_out_back, 'log': log, '__name__': '__cadencia__',
    }
    exec(compile(code, 'escena.py', 'exec'), ns)
    # lo que el script no haya puesto: cámara que encuadra todo y luces de estudio
    visible = [o for o in scene.objects if o.type not in {'CAMERA', 'LIGHT', 'EMPTY'}]
    if scene.camera is None:
        lo, hi = world_bbox(visible)
        center = (lo + hi) / 2
        frame_camera((hi - lo).length / 2, 'three_quarter', target=center)
        log('El script no puso cámara: añadí una que encuadra la escena')
    if not any(o.type == 'LIGHT' for o in scene.objects) and P.get('lighting', 'studio') != 'none':
        lo, hi = world_bbox(visible)
        lights(P.get('lighting', 'studio'), max(0.5, (hi - lo).length / 2))
        log('El script no puso luces: añadí iluminación de estudio')
    # el script puede haber cambiado el tamaño o los fotogramas: se respetan, la salida no
    r = scene.render
    r.filepath = os.path.join(P['out_dir'], 'f_')
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA' if r.film_transparent else 'RGB'


def run_blend():
    bpy.ops.wm.open_mainfile(filepath=P['blend_path'])
    scene = bpy.context.scene
    keep_size = not P.get('override_size')
    keep_frames = not P.get('override_frames')
    setup_render(scene, keep_size=keep_size, keep_frames=keep_frames, keep_engine=True)
    if 'transparent' not in P:
        scene.render.film_transparent = False
    if scene.camera is None:
        raise RuntimeError('El .blend no tiene cámara activa')


def main():
    os.makedirs(P['out_dir'], exist_ok=True)
    mode = P.get('mode', 'model')
    {'model': run_model, 'title': run_title, 'script': run_script, 'blend': run_blend}[mode]()
    scene = bpy.context.scene
    r = scene.render
    total = scene.frame_end - scene.frame_start + 1
    log('RENDER %dx%d@%d%% frames=%d fps=%.3f engine=%s transparent=%s' % (
        r.resolution_x, r.resolution_y, r.resolution_percentage, total, r.fps / r.fps_base, r.engine, r.film_transparent))
    if P.get('blend_out'):
        bpy.ops.wm.save_as_mainfile(filepath=P['blend_out'], copy=True)

    def on_write(sc, *_):
        log('FRAME %d' % sc.frame_current)

    bpy.app.handlers.render_write.append(on_write)
    if P.get('still'):
        scene.frame_set(int(P.get('still_frame') or max(1, round(total * 0.5))))
        r.filepath = os.path.join(P['out_dir'], 'still.png')
        bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)
    log('DONE')


try:
    main()
except Exception:
    traceback.print_exc()
    sys.stdout.flush()
    sys.exit(1)
