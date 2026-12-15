"""
Hero posters: the hero's first frame, rendered in Blender to match the WebGL stage.

    blender -b --factory-startup --python scripts/blender/render_hero_poster.py -- [--layouts stack,split]
        [--height 1350] [--samples 160] [--out source-assets/posters]

Everything comes from src/three/stage-rig.json, the file the WebGL stage reads:
  - camera: each layout's framing (target, azimuth, elevation, distance, vertical fov of the
    framing box, box aspect) -> the same camera; the image IS the framing box
  - light: the same light cards (stage-lights.tsx) as emissive panels, pushed far out (scaled about the
    origin, so each keeps its solid angle and acts like the baked cube map), the same dim sky
    colour as the world, no other lights
  - tone: Khronos PBR Neutral both sides (three.js NeutralToneMapping), exposure 1 <-> 0 EV
  - ground: a Cycles shadow catcher lit only by the sky and the top card, a soft pool like drei
    ContactShadows; film is transparent, so the cream comes from the page, as for the canvas
  - pose: the .blend's rest pose, the pose the GLB starts in

Writes source-assets/posters/hero-goat-<layout>.png (RGBA, 8-bit). Then `npm run assets:images`
encodes the shipped AVIF/WebP widths into public/assets/posters/.

Axes: three.js (x, y, z) == Blender (x, -z, y); the GLB was exported from the same .blend.
"""

import json
import math
import os
import sys
import time

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


RIG = json.load(open(os.path.join(ROOT, "src", "three", "stage-rig.json"), encoding="utf8"))
BLEND = os.path.join(ROOT, "source-assets", "models", "goat.blend")
OUT = os.path.abspath(arg("--out", os.path.join(ROOT, "source-assets", "posters")))
LAYOUTS = arg("--layouts", ",".join(RIG["framings"].keys())).split(",")
HEIGHT = int(arg("--height", "1440"))
SAMPLES = int(arg("--samples", "160"))
# the cards' distance multiplier: far enough that parallax across the goat is negligible
FAR = 40.0


def srgb_to_linear(hx):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    hx = hx.lstrip("#")
    return tuple(c(int(hx[i:i + 2], 16)) for i in (0, 2, 4))


def to_blender(v):
    """three.js (Y up) -> Blender (Z up)"""
    return Vector((v[0], -v[2], v[1]))


def orbit_position(framing):
    """the same formula as src/three/rig.ts: orbitPosition"""
    az, el, d = math.radians(framing["azimuth"]), math.radians(framing["elevation"]), framing["distance"]
    t = framing["target"]
    return [t[0] - math.sin(az) * math.cos(el) * d, t[1] + math.sin(el) * d, t[2] + math.cos(az) * math.cos(el) * d]


def look_at(obj, target):
    direction = (Vector(target) - obj.location).normalized()
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_render():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    device = "CPU"
    for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                device = "GPU"
                break
        except (TypeError, ValueError):
            continue
    sc.cycles.device = device
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    # WebGL lights the goat with the environment map only: no bounce light between surfaces.
    # No diffuse bounces here either, so whites and shading match the first 3D frame.
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 0
    sc.cycles.glossy_bounces = 1
    sc.cycles.transparent_max_bounces = 4
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    # 8-bit (dithered by Blender): the shipped AVIF/WebP are 8-bit anyway, and a 16-bit source is 2x the size for nothing
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = math.log2(RIG.get("exposure", 1.0))
    sc.view_settings.gamma = 1.0
    print(f"[poster] cycles on {device}", flush=True)


def clear_lights_and_cameras():
    for o in list(bpy.data.objects):
        if o.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(o, do_unlink=True)


def setup_world():
    env = RIG["environment"]
    world = bpy.data.worlds.new("stage_sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (*srgb_to_linear(env["background"]), 1.0)
    bg.inputs["Strength"].default_value = env.get("intensity", 1.0)
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def emissive_material(name, hex_color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*srgb_to_linear(hex_color), 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m


def add_cards():
    """a light card as stage-lights.tsx bakes it: a double-sided unlit card facing its target, colour x intensity.
    rect = a 1 x 1 plane, circle = a disc of radius 0.5, both scaled."""
    target = to_blender([0, 1, 0]) * FAR
    strength = RIG["environment"].get("intensity", 1.0)
    cards = []
    for card in RIG["environment"]["cards"]:
        w, h = card["scale"]
        if card["form"] == "rect":
            bpy.ops.mesh.primitive_plane_add(size=1.0)
        else:
            bpy.ops.mesh.primitive_circle_add(vertices=64, radius=0.5, fill_type="NGON")
        obj = bpy.context.active_object
        obj.scale = (w * FAR, h * FAR, 1)
        obj.name = f"card_{card['name']}"
        obj.location = to_blender(card["position"]) * FAR
        # a plane faces +Z; point +Z at the target, like Object3D.lookAt on a mesh
        direction = (target - obj.location).normalized()
        obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
        obj.data.materials.append(
            emissive_material(f"card_{card['name']}", card["color"], card["intensity"] * strength))
        obj.visible_camera = False
        obj.visible_shadow = False
        cards.append(obj)
    return cards


def add_shadow_catcher(cards):
    """The ground: a Cycles shadow catcher. The WebGL stage uses drei <ContactShadows>, a soft
    shadow seen from straight below, so here only the sky and the top light reach the ground
    (light linking): the shadow is a soft pool under the base, not a cast shadow of the key."""
    cs = RIG["contactShadow"]
    bpy.ops.mesh.primitive_plane_add(size=cs["scale"] * 3)
    ground = bpy.context.active_object
    ground.name = "shadow_catcher"
    ground.location = to_blender(cs["position"])
    ground.is_shadow_catcher = True
    m = bpy.data.materials.new("catcher")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (1, 1, 1, 1)
    ground.data.materials.append(m)

    receivers = bpy.data.collections.new("lit_by_cards")
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and o is not ground and o not in cards:
            receivers.objects.link(o)
    for card in cards:
        if card.name != "card_top":
            card.light_linking.receiver_collection = receivers


def add_camera(framing):
    cam_data = bpy.data.cameras.new("hero_cam")
    cam_data.sensor_fit = "VERTICAL"
    cam_data.angle_y = math.radians(framing["fov"])
    cam_data.clip_start = RIG["camera"]["near"]
    cam_data.clip_end = RIG["camera"]["far"] * FAR
    cam = bpy.data.objects.new("hero_cam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = to_blender(orbit_position(framing))
    look_at(cam, to_blender(framing["target"]))
    bpy.context.scene.camera = cam
    return cam


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    clear_lights_and_cameras()
    setup_render()
    setup_world()
    add_shadow_catcher(add_cards())
    os.makedirs(OUT, exist_ok=True)
    sc = bpy.context.scene
    for layout in LAYOUTS:
        t = time.time()
        framing = RIG["framings"][layout]
        cam = add_camera(framing)
        sc.render.resolution_y = HEIGHT
        sc.render.resolution_x = int(round(HEIGHT * framing["aspect"]))
        sc.render.resolution_percentage = 100
        sc.render.filepath = os.path.join(OUT, f"hero-goat-{layout}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
        print(f"[poster] {layout} {sc.render.resolution_x}x{HEIGHT} {time.time() - t:.1f}s -> {sc.render.filepath}",
              flush=True)


main()
