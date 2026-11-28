# Step 2 of `npm run scene:bake`: lights the scene with Cycles and writes the lightmaps.
#
#   blender -b -P scripts/bake/bake.py -- --source .bake/source.glb --scene .bake/scene.json --out .bake/out
#
# In: source.glb (the geometry that export-scene.mjs took out of the scene) and scene.json (what
# each mesh is and the lights, in three.js's units). Out, in --out:
#   room.glb               the meshes that are seen, with the lightmap's uv set and their albedo as
#                          vertex colors (the faces that are never seen are left out)
#   base-<size>.png        irradiance of everything but the screen's light, 8 bits, sRGB
#   monitor-<size>.png     irradiance of the screen's light alone, baked with a white light
#   scales.json            what a value of 1 in each png is worth
#   report.json            texel density per object and time per pass
# The luminance a surface gets is stored as radiance for a white surface (the bake of Cycles, "diffuse
# without color"): at run time albedo × lightmap is what the surface sends back, as in three.js.
import bpy
import bmesh
import json
import math
import os
import re
import sys
import time

import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def option(name, default=None):
    flag = f'--{name}'
    return argv[argv.index(flag) + 1] if flag in argv else default


SOURCE = option('source', '.bake/source.glb')
SCENE_JSON = option('scene', '.bake/scene.json')
OUT = option('out', '.bake/out')
CONFIG = json.load(open(option('config', os.path.join(HERE, 'bake-config.json'))))
RES = int(option('resolution', CONFIG['resolution']))
SAMPLES = int(option('samples', CONFIG['samples']))
# Debugging: --only room-spot-key,hemisphere bakes the base map with just those lights.
ONLY = option('only').split(',') if option('only') else None

os.makedirs(OUT, exist_ok=True)
scene_info = json.load(open(SCENE_JSON))
mesh_info = {m['name']: m for m in scene_info['meshes']}
report = {'resolution': RES, 'samples': SAMPLES, 'passes': {}, 'density': {}}


def log(message):
    print(f'[bake] {message}', flush=True)


def to_blender(vector):
    """three.js (y up) to Blender (z up)."""
    return Vector((vector[0], -vector[2], vector[1]))


# --- scene ---------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SOURCE)

objects = {}
for obj in bpy.context.scene.objects:
    if obj.type != 'MESH':
        continue
    name = re.sub(r'\.\d+$', '', obj.name)
    if name in mesh_info:
        objects[name] = obj
missing = set(mesh_info) - set(objects)
if missing:
    raise RuntimeError(f'Not in the glb: {sorted(missing)}')

# Everything is placed in world space already.
for obj in objects.values():
    obj.parent = None
    obj.matrix_world.identity()
for obj in list(bpy.context.scene.objects):
    if obj.type == 'EMPTY':
        bpy.data.objects.remove(obj)

receivers = [objects[n] for n, m in mesh_info.items() if not m['bakeOnly'] and 'emissive' not in m]
emitters = [objects[n] for n, m in mesh_info.items() if 'emissive' in m]
occluders = [objects[n] for n, m in mesh_info.items() if m['bakeOnly']]
log(f'{len(receivers)} meshes to light, {len(emitters)} emitters, {len(occluders)} occluders')

# --- materials -----------------------------------------------------------------------------------
lightmap_image = bpy.data.images.new('lightmap', RES, RES, alpha=False, float_buffer=True)
lightmap_image.colorspace_settings.name = 'Non-Color'


def color_attribute_name(obj):
    attributes = obj.data.color_attributes
    return attributes[0].name if len(attributes) else None


def albedo_material():
    """Diffuse with the albedo stored in the vertex colors, and the image the bake writes to."""
    material = bpy.data.materials.new('albedo')
    material.use_nodes = True
    tree = material.node_tree
    for node in list(tree.nodes):
        tree.nodes.remove(node)
    output = tree.nodes.new('ShaderNodeOutputMaterial')
    diffuse = tree.nodes.new('ShaderNodeBsdfDiffuse')
    colors = tree.nodes.new('ShaderNodeVertexColor')
    colors.layer_name = 'Color'
    tree.links.new(colors.outputs['Color'], diffuse.inputs['Color'])
    tree.links.new(diffuse.outputs['BSDF'], output.inputs['Surface'])
    target = tree.nodes.new('ShaderNodeTexImage')
    target.image = lightmap_image
    target.name = 'bake-target'
    tree.nodes.active = target
    return material


albedo = albedo_material()
emission_materials = []
for obj in objects.values():
    obj.data.materials.clear()
    attribute = color_attribute_name(obj)
    if obj in emitters:
        material = bpy.data.materials.new('emission-' + obj.name)
        material.use_nodes = True
        tree = material.node_tree
        for node in list(tree.nodes):
            tree.nodes.remove(node)
        output = tree.nodes.new('ShaderNodeOutputMaterial')
        emission = tree.nodes.new('ShaderNodeEmission')
        color = mesh_info[re.sub(r'\.\d+$', '', obj.name)]['emissive']
        emission.inputs['Color'].default_value = (*color, 1.0)
        emission.inputs['Strength'].default_value = CONFIG['cubeGlowStrength']
        tree.links.new(emission.outputs['Emission'], output.inputs['Surface'])
        obj.data.materials.append(material)
        emission_materials.append(emission)
    else:
        obj.data.materials.append(albedo)
        if attribute and attribute != 'Color':
            # One name for every mesh, so one material reads them all.
            obj.data.color_attributes[attribute].name = 'Color'


# --- lights --------------------------------------------------------------------------------------
lights = {'base': [], 'monitor': []}


def aim(obj, target):
    direction = to_blender(target) - obj.location
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def spot_blend(angle, penumbra):
    """three.js fades from cos(angle) to cos(angle (1 - penumbra)); Blender over a share of that."""
    inner = math.cos(angle * (1 - penumbra))
    outer = math.cos(angle)
    return max(0.0, min(1.0, (inner - outer) / (1 - outer)))


for light in scene_info['lights']:
    if light['lightmap'] == 'none':
        continue
    kind = light['type']
    color = light['color']
    if kind == 'SpotLight':
        data = bpy.data.lights.new(light['name'], 'SPOT')
        # Watts of Blender for a candela of three.js: measured, 4π (calibration in docs/perf/bake-notes.md).
        data.energy = 4 * math.pi * light['intensity']
        data.spot_size = 2 * light['angle']
        data.spot_blend = spot_blend(light['angle'], light['penumbra'])
        data.shadow_soft_size = (
            CONFIG['lights']['monitorRadius'] if light['lightmap'] == 'monitor' else CONFIG['lights']['spotRadius']
        )
    elif kind == 'PointLight':
        data = bpy.data.lights.new(light['name'], 'POINT')
        data.energy = 4 * math.pi * light['intensity']
        data.shadow_soft_size = CONFIG['lights']['pointRadius']
    elif kind == 'DirectionalLight':
        data = bpy.data.lights.new(light['name'], 'SUN')
        data.energy = light['intensity']  # measured: sun strength 1 = intensity 1
        data.angle = math.radians(CONFIG['lights']['sunAngleDegrees'])
    else:
        continue  # the hemisphere is the world
    data.color = color
    obj = bpy.data.objects.new(light['name'], data)
    bpy.context.collection.objects.link(obj)
    obj.location = to_blender(light['position'])
    if 'target' in light:
        aim(obj, light['target'])
    lights[light['lightmap']].append(obj)

hemisphere = next((l for l in scene_info['lights'] if l['type'] == 'HemisphereLight'), None)


def build_world(enabled):
    """Three's hemisphere light is an irradiance that goes from the ground's to the sky's color
    with the normal; as radiance, a + b·(2t − 1) with t = 0 at the ground and 1 at the sky, which
    gives the same irradiance on a face looking up and on one looking down. Unlike three's it is
    blocked by the room: the corners and what is under the desk are darker, as they should."""
    world = bpy.data.worlds.new('hemisphere')
    world.use_nodes = True
    tree = world.node_tree
    for node in list(tree.nodes):
        tree.nodes.remove(node)
    output = tree.nodes.new('ShaderNodeOutputWorld')
    background = tree.nodes.new('ShaderNodeBackground')
    tree.links.new(background.outputs['Background'], output.inputs['Surface'])
    if not (enabled and hemisphere):
        background.inputs['Strength'].default_value = 0.0
        return world

    # Three's hemisphere light was never blocked by anything. Here the walls take part of the sky,
    # which is the point (soft corners, a darker floor under the desk); the gain brings the average
    # exposure back to where the room was.
    intensity = hemisphere['intensity'] * CONFIG['hemisphereGain']
    sky = np.array(hemisphere['color'])
    ground = np.array(hemisphere['groundColor'])
    a = intensity * (sky + ground) / (2 * math.pi)
    b = intensity * (sky - ground) * 3 / (4 * math.pi)
    low = np.maximum(a - b, 0.0)
    high = a + b

    coordinates = tree.nodes.new('ShaderNodeTexCoord')
    separate = tree.nodes.new('ShaderNodeSeparateXYZ')
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'LINEAR'
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*low, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (*high, 1.0)
    # Generated.Z of a world is the direction's z, from -1 to 1 (measured): t = z / 2 + 1 / 2.
    to_unit = tree.nodes.new('ShaderNodeMath')
    to_unit.operation = 'MULTIPLY_ADD'
    to_unit.inputs[1].default_value = 0.5
    to_unit.inputs[2].default_value = 0.5
    tree.links.new(coordinates.outputs['Generated'], separate.inputs['Vector'])
    tree.links.new(separate.outputs['Z'], to_unit.inputs[0])
    tree.links.new(to_unit.outputs['Value'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], background.inputs['Color'])
    return world


# --- uvs -----------------------------------------------------------------------------------------
def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def unwrap():
    """One atlas for every mesh, uv set 'UV2' (the second: the first is for albedo textures). The
    islands of each group get the share of the atlas its density asks for."""
    for obj in receivers:
        for layer in list(obj.data.uv_layers):
            obj.data.uv_layers.remove(layer)
        obj.data.uv_layers.new(name='UV2')
    bpy.context.scene.tool_settings.use_uv_select_sync = True

    # The cube is 26 pieces of a centimeter: unwrapped by angle each sticker would be an island of
    # five texels. Projected from its six sides, it is six big ones.
    cubes = [obj for obj in receivers if obj.name.startswith('cube')]
    others = [obj for obj in receivers if obj not in cubes]

    select_only(others)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(CONFIG['smartProjectAngle']), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    if cubes:
        select_only(cubes)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.cube_project(cube_size=1.0, correct_aspect=True, clip_to_bounds=False, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')

    select_only(receivers)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')

    for obj in receivers:
        group = mesh_info[re.sub(r'\.\d+$', '', obj.name)]['bakeGroup']
        factor = CONFIG['density'].get(group, 1.0)
        layer = obj.data.uv_layers['UV2'].data
        values = np.empty(len(layer) * 2, dtype=np.float32)
        layer.foreach_get('uv', values)
        layer.foreach_set('uv', values * factor)

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=CONFIG['islandMargin'])
    bpy.ops.object.mode_set(mode='OBJECT')

    # Texels per meter, per object: its share of the atlas over its surface.
    for obj in receivers:
        mesh = obj.data
        uv_area = 0.0
        world_area = 0.0
        layer = mesh.uv_layers['UV2'].data
        for polygon in mesh.polygons:
            world_area += polygon.area
            coords = [Vector(layer[i].uv) for i in polygon.loop_indices]
            for i in range(1, len(coords) - 1):
                uv_area += abs((coords[i] - coords[0]).cross(coords[i + 1] - coords[0])) / 2
        density = math.sqrt(uv_area / world_area) * RES if world_area else 0
        report['density'][obj.name] = {'texelsPerMeter': round(density, 1), 'areaM2': round(world_area, 3)}
        log(f'  {obj.name}: {density:.0f} texels/m over {world_area:.2f} m²')


# --- bake ----------------------------------------------------------------------------------------
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = CONFIG['adaptiveThreshold']
scene.cycles.adaptive_min_samples = CONFIG['minSamples']
scene.cycles.max_bounces = CONFIG['monitorBakeBounces'] + 2
scene.cycles.diffuse_bounces = CONFIG['monitorBakeBounces']
scene.cycles.use_denoising = False  # the bake has none: the compositor does it, below
scene.view_settings.view_transform = 'Standard'


def denoise(image):
    """OpenImageDenoise through the compositor: the bake itself is not denoised."""
    tree = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    scene.compositing_node_group = tree
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    source = tree.nodes.new('CompositorNodeImage')
    source.image = image
    node = tree.nodes.new('CompositorNodeDenoise')
    output = tree.nodes.new('NodeGroupOutput')
    tree.links.new(source.outputs['Image'], node.inputs['Image'])
    tree.links.new(node.outputs['Image'], output.inputs[0])

    scene.render.resolution_x = RES
    scene.render.resolution_y = RES
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    path = os.path.join(OUT, 'denoised_')
    scene.render.filepath = path
    scene.render.use_compositing = True
    if scene.camera is None:
        camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
        bpy.context.collection.objects.link(camera)
        scene.camera = camera
    bpy.ops.render.render(write_still=True)
    result = bpy.data.images.load(path + '.exr')
    pixels = np.empty(RES * RES * 4, dtype=np.float32)
    result.pixels.foreach_get(pixels)
    bpy.data.images.remove(result)
    os.remove(path + '.exr')
    bpy.data.node_groups.remove(tree)
    return pixels.reshape(RES, RES, 4)[:, :, :3]


def bake_pass(name, lit, hemisphere_on, emission_on):
    started = time.time()
    for group, objs in lights.items():
        for obj in objs:
            obj.hide_render = group not in lit or (ONLY is not None and obj.name not in ONLY)
    scene.world = build_world(hemisphere_on and (ONLY is None or 'hemisphere' in ONLY))
    for emission in emission_materials:
        emission.inputs['Strength'].default_value = CONFIG['cubeGlowStrength'] if emission_on else 0.0

    select_only(receivers)
    albedo.node_tree.nodes['bake-target'].image = lightmap_image
    albedo.node_tree.nodes.active = albedo.node_tree.nodes['bake-target']
    bpy.ops.object.bake(
        type='DIFFUSE',
        pass_filter={'DIRECT', 'INDIRECT'},
        margin=CONFIG['bakeMarginPixels'],
        margin_type='EXTEND',
        use_clear=True,
    )
    raw = np.empty(RES * RES * 4, dtype=np.float32)
    lightmap_image.pixels.foreach_get(raw)
    noisy = raw.reshape(RES, RES, 4)[:, :, :3]
    clean = denoise(lightmap_image)
    report['passes'][name] = {'seconds': round(time.time() - started, 1)}
    log(f'{name}: {time.time() - started:.0f} s, mean {clean.mean():.4f} (noisy {noisy.mean():.4f})')
    return clean


def srgb_encode(linear):
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(np.maximum(linear, 0), 1 / 2.4) - 0.055)


def write_png(name, linear, scale):
    encoded = srgb_encode(np.clip(linear / scale, 0.0, 1.0))
    # Blender stores the image bottom-up and writes the png top-down: what it holds is what a glb
    # reads with v flipped. Done: nothing to turn.
    rgba = np.concatenate([encoded, np.ones((RES, RES, 1), dtype=np.float32)], axis=2)
    image = bpy.data.images.new(name, RES, RES, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(rgba.reshape(-1))
    image.file_format = 'PNG'
    image.filepath_raw = os.path.join(OUT, f'{name}-{RES}.png')
    image.save()
    bpy.data.images.remove(image)


def pick_scale(linear):
    """The value the texture's 1 stands for: the top of what is lit, so 8 bits are not wasted."""
    peak = linear.max(axis=2)
    lit = peak[peak > 0]
    return float(np.quantile(lit, 0.9995)) if lit.size else 1.0


# --- what the cube's orange reaches ----------------------------------------------------------------
# The orange sticker and the small light over it light the books and the room, not the cube's own
# pieces: the grey stickers around the orange one stay grey. Light linking (Blender 3.2+) gives each
# source a receiver collection; the cube's pieces are left out of it.
def link_cube_glow():
    pieces = {obj for obj in receivers if obj.name.startswith('cube')}
    collection = bpy.data.collections.new('cube-glow-receivers')
    for obj in receivers:
        if obj not in pieces:
            collection.objects.link(obj)
    sources = list(emitters) + [obj for group in lights.values() for obj in group if obj.name == 'cube-glow-light']
    for source in sources:
        source.light_linking.receiver_collection = collection
    log(f'cube glow: {len(sources)} sources, {len(pieces)} cube pieces left out of their light')


link_cube_glow()
unwrap()
base = bake_pass('base', lit={'base'}, hemisphere_on=True, emission_on=True)
monitor = bake_pass('monitor', lit={'monitor'}, hemisphere_on=False, emission_on=False)

scales = {'base': {'scale': pick_scale(base)}, 'monitor': {'scale': pick_scale(monitor)}}
write_png('base', base, scales['base']['scale'])
write_png('monitor', monitor, scales['monitor']['scale'])
json.dump(scales, open(os.path.join(OUT, 'scales.json'), 'w'), indent=2)
json.dump(report, open(os.path.join(OUT, 'report.json'), 'w'), indent=2)

# --- the glb that is seen --------------------------------------------------------------------------
for obj in occluders:
    bpy.data.objects.remove(obj)
for obj in emitters:
    obj.data.materials.clear()
select_only(receivers + emitters)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, 'room.glb'),
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_normals=True,
    export_texcoords=True,
    export_materials='NONE',
    export_vertex_color='ACTIVE',
    export_active_vertex_color_when_no_material=True,
    export_apply=False,
)
log('done')
