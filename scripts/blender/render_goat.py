"""
Review renders of the GOAT model (Eevee, plain cream background).

    blender -b --factory-startup --python scripts/blender/render_goat.py -- --out <dir> [--views a,b] [--res 900] [--mobile]

Views: front, threequarter, side, back, headend, head, head_yaw_pos, head_yaw_neg, neck_* (yaw x pitch
extremes around the collar), raise (arm raised 12 degrees at the shoulder), finale (shades off, eyes visible).
--mobile previews the phone decimation (same ratios as build_goat.py) instead of the desktop mesh.
"""

import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


OUT = os.path.abspath(arg("--out", os.path.join(ROOT, "source-assets", "reference", "goat-renders")))
RES = int(arg("--res", "900"))
BLEND = arg("--blend", os.path.join(ROOT, "source-assets", "models", "goat.blend"))
ALL_VIEWS = ["front", "threequarter", "side", "back", "headend", "head", "head_yaw_pos", "head_yaw_neg",
             "neck_yp_pp", "neck_yp_pn", "neck_yn_pp", "neck_yn_pn", "raise", "finale"]
VIEWS = arg("--views", ",".join(ALL_VIEWS)).split(",")
CREAM = "#FCF9F2"
MOBILE_RATIO = {"base": 0.55, "rock": 1.0, "body": 0.45, "head": 0.5, "shades": 0.55,
                "eyes": 0.5, "arm_front_right": 0.5, "cup": 0.6, "tail": 0.5}


def lin(hx):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(c(int(hx[i:i + 2], 16)) for i in (1, 3, 5))


def setup_scene():
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.eevee.taa_render_samples = 48
    try:
        sc.eevee.use_raytracing = True
    except AttributeError:
        pass
    sc.render.resolution_x = RES
    sc.render.resolution_y = RES
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0

    world = bpy.data.worlds.new("review") if not sc.world else sc.world
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    mix = nt.nodes.new("ShaderNodeMixShader")
    lp = nt.nodes.new("ShaderNodeLightPath")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Color"].default_value = (*lin(CREAM), 1)
    bg_cam.inputs["Strength"].default_value = 1.0
    bg_light = nt.nodes.new("ShaderNodeBackground")
    bg_light.inputs["Color"].default_value = (*lin("#F4F1EA"), 1)
    bg_light.inputs["Strength"].default_value = 0.32
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(bg_light.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    cam_data = bpy.data.cameras.new("review_cam")
    cam_data.lens = 50
    cam_data.clip_start = 0.01
    cam_data.clip_end = 100
    cam = bpy.data.objects.new("review_cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    lights = {}
    for name, energy, size in (("key", 650, 2.5), ("fill", 180, 4.0), ("rim", 500, 2.0), ("top", 150, 3.0)):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = size
        ld.use_shadow = True
        lo = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(lo)
        lights[name] = lo
    return cam, lights


def look_at(obj, target):
    d = (Vector(target) - obj.location).normalized()
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def mesh_coords(names=None):
    dg = bpy.context.evaluated_depsgraph_get()
    co = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        if names and not any(o.name.startswith(n) for n in names):
            continue
        eo = o.evaluated_get(dg)
        mw = eo.matrix_world
        me = eo.data
        arr = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", arr)
        arr = arr.reshape(-1, 3)[::max(1, len(me.vertices) // 1500)]
        M = np.array(mw)
        co.extend(Vector(p) for p in arr @ M[:3, :3].T + M[:3, 3])
    return co


def place_camera(cam, lights, az, el, coords, margin=1.1):
    lo = Vector((min(c.x for c in coords), min(c.y for c in coords), min(c.z for c in coords)))
    hi = Vector((max(c.x for c in coords), max(c.y for c in coords), max(c.z for c in coords)))
    center = (lo + hi) / 2
    a, e = math.radians(az), math.radians(el)
    direction = Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam.location = center + direction * 10
    look_at(cam, center)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    flat = [x for c in coords for x in c]
    loc, _ = cam.camera_fit_coords(dg, flat)
    cam.location = center + (Vector(loc) - center) * margin
    bpy.context.view_layer.update()
    # light rig follows the camera: key upper-left, fill right, rim behind, soft top
    right = cam.matrix_world.to_3x3() @ Vector((1, 0, 0))
    up = Vector((0, 0, 1))
    dist = (cam.location - center).length
    fwd = (center - cam.location).normalized()
    rig = {
        "key": center - fwd * dist * 0.7 - right * dist * 0.55 + up * dist * 0.6,
        "fill": center - fwd * dist * 0.6 + right * dist * 0.8 + up * dist * 0.1,
        "rim": center + fwd * dist * 0.7 + right * dist * 0.3 + up * dist * 0.7,
        "top": center + up * dist * 0.9,
    }
    s = (dist / 5.0) ** 2
    base_e = {"key": 420, "fill": 110, "rim": 380, "top": 70}
    for k, p in rig.items():
        lights[k].location = p
        look_at(lights[k], center)
        lights[k].data.energy = base_e[k] * s
        lights[k].data.size = 2.5 * dist / 5.0


def reset_pose():
    for name in ("head", "arm_front_right", "shades", "cup", "tail", "eyes"):
        o = bpy.data.objects.get(name)
        if o:
            o.rotation_euler = (0, 0, 0)
            o.hide_render = False
            for c in o.children:
                c.hide_render = False


def head_pose(yaw_deg=0.0, pitch_deg=0.0):
    head = bpy.data.objects["head"]
    head.rotation_mode = "YXZ"
    # Blender Z is up: yaw about Z; pitch about the face's lateral axis (world X rotated by the rest yaw)
    rest = math.radians(head.get("rest_face_yaw_deg", 0.0))
    q_yaw = Euler((0, 0, math.radians(yaw_deg)), "XYZ").to_quaternion()
    lateral = Matrix.Rotation(rest, 3, "Z") @ Vector((1, 0, 0))
    from mathutils import Quaternion
    q_pitch = Quaternion(lateral, math.radians(-pitch_deg))
    head.rotation_mode = "QUATERNION"
    head.rotation_quaternion = q_yaw @ q_pitch


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    if "--mobile" in ARGS:
        for o in bpy.data.objects:
            if o.type == "MESH" and o.name.endswith("_mesh"):
                r = MOBILE_RATIO.get(o.name[:-5], 0.5)
                if r < 1:
                    m = o.modifiers.new("mobile", "DECIMATE")
                    m.ratio = r
                    m.use_collapse_triangulate = True
    cam, lights = setup_scene()
    os.makedirs(OUT, exist_ok=True)
    head = bpy.data.objects["head"]
    face_az = -head.get("rest_face_yaw_deg", -22.0)  # camera azimuth looking straight at the face
    for view in VIEWS:
        t = time.time()
        reset_pose()
        head.rotation_mode = "QUATERNION"
        head.rotation_quaternion = (1, 0, 0, 0)
        whole = mesh_coords()
        if view == "front":
            place_camera(cam, lights, 0, 8, whole)
        elif view == "threequarter":
            place_camera(cam, lights, 32, 14, whole)
        elif view == "side":
            place_camera(cam, lights, 180, 6, whole)
        elif view == "back":
            place_camera(cam, lights, 270, 10, whole)
        elif view == "headend":
            place_camera(cam, lights, 90, 8, whole)
        elif view in ("head", "head_yaw_pos", "head_yaw_neg", "finale"):
            hc = mesh_coords(["head_mesh", "shades_mesh", "eyes_mesh"])
            head_pose(35, 0)
            hc += mesh_coords(["head_mesh", "shades_mesh"])
            head_pose(-35, 0)
            hc += mesh_coords(["head_mesh", "shades_mesh"])
            head_pose(0, 0)
            place_camera(cam, lights, face_az, 6, hc, margin=1.05)
            if view == "head_yaw_pos":
                head_pose(35, 0)
            elif view == "head_yaw_neg":
                head_pose(-35, 0)
            elif view == "finale":
                bpy.data.objects["shades"].hide_render = True
                for c in bpy.data.objects["shades"].children:
                    c.hide_render = True
        elif view.startswith("neck_"):
            yaw = 35 if view[6] == "p" else -35
            pitch = 15 if view[8] == "p" else -15
            nc = mesh_coords(["head_mesh"])
            head_pose(yaw, pitch)
            nc = mesh_coords(["head_mesh"]) + nc
            place_camera(cam, lights, face_az + 40, 12, nc, margin=1.25)
        elif view == "raise":
            arm = bpy.data.objects["arm_front_right"]
            arm.rotation_mode = "XYZ"
            arm.rotation_euler = (0, math.radians(12), 0)
            place_camera(cam, lights, 55, 10, mesh_coords())
        else:
            print("unknown view", view)
            continue
        bpy.context.scene.render.filepath = os.path.join(OUT, f"{view}.png")
        bpy.ops.render.render(write_still=True)
        print(f"[render] {view} {time.time() - t:.1f}s", flush=True)


main()
