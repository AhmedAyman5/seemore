"""
seemore GOAT: an original 3D model of the cafe's mascot figurine, built entirely by script.

Nothing here is imported or traced from the references. Organic parts are signed-distance
shapes (smoothly blended ellipsoids and round cones) turned into meshes with a surface-nets
polygonizer, then decimated in Blender. Hard parts (base, panel, rock, cup) are built with
bmesh, and the wordmark comes from the real vector paths in
source-assets/brand/seemore-wordmark.svg (parsed into Blender curves and extruded).

Run from the repo root (Blender 4.5 LTS):
    blender -b --factory-startup --python scripts/blender/build_goat.py
    blender -b --factory-startup --python scripts/blender/build_goat.py -- --no-optimize
    blender -b --factory-startup --python scripts/blender/build_goat.py -- --variant-brief
        (review only: white horns and inner ears, black frames, saved to the temp folder)

Review renders and side-by-side sheets:
    blender -b --factory-startup --python scripts/blender/render_goat.py -- --out <dir> [--mobile]
    node scripts/blender/compare_goat.mjs <dir> source-assets/reference/goat-renders <label> [--pairs]

Writes:
    source-assets/models/goat.blend          the built scene (source of truth for edits: this script)
    public/assets/models/goat.glb            desktop, meshopt-compressed by gltf-transform
    public/assets/models/goat-mobile.glb     phones, about half the triangles

Coordinates (Blender, Z up; glTF converts to Y up): the base is centered on X, its front
face (navy panel) looks toward -Y, the goat faces -X with his head turned toward the viewer.
Every named part is an empty that sits on its pivot with identity rotation and scale; the
geometry lives in a child "<part>_mesh". Animate the named part, never the _mesh child
(gltf-transform's quantization may give _mesh nodes a non-identity transform).
"""

import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from functools import reduce

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

T0 = time.time()
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OPTIMIZE = "--no-optimize" not in ARGS

BLEND_OUT = os.path.join(ROOT, "source-assets", "models", "goat.blend")
GLB_DESKTOP = os.path.join(ROOT, "public", "assets", "models", "goat.glb")
GLB_MOBILE = os.path.join(ROOT, "public", "assets", "models", "goat-mobile.glb")
WORDMARK_SVG = os.path.join(ROOT, "source-assets", "brand", "seemore-wordmark.svg")
RAW_DIR = os.path.join(tempfile.gettempdir(), "seemore-goat-build")


def log(*a):
    print(f"[goat {time.time() - T0:6.1f}s]", *a, flush=True)


# ---------------------------------------------------------------------------------------------
# Look: colors sampled from the figurine photo, tuned toward the brand navy #234A83 and
# cream #FCF9F2. Values are sRGB hex; materials store them linear.
# ---------------------------------------------------------------------------------------------
MATERIALS = {
    # name: (hex sRGB, roughness)
    "goat_blue": ("#1B2E9C", 0.36),        # royal-blue PLA of the figurine
    "figurine_white": ("#F3EFE6", 0.46),   # warm white of the base, rock, face, socks
    "brand_navy": ("#17267F", 0.40),       # deep navy print: base panel, cup lid and band
    "lens_black": ("#08090D", 0.06),       # glossy black lenses
    "eye_white": ("#FBFAF6", 0.22),
    "pupil_navy": ("#0F1735", 0.14),
    "frame_dark": ("#10163F", 0.12),      # glossy navy-black frames: the black lenses dominate
}
# The photo (the truth) shows royal-blue horns and inner ears, and dark frames.
HORN_MAT = "goat_blue"
INNER_EAR_MAT = "goat_blue"
SHADES_FRAME_MAT = "frame_dark"
# "--variant-brief" builds the written brief's colours instead (white horns and inner ears, black
# frames) into a review .blend in the temp folder; it never touches the shipped files.
VARIANT_BRIEF = "--variant-brief" in ARGS
if VARIANT_BRIEF:
    HORN_MAT, INNER_EAR_MAT, SHADES_FRAME_MAT = "figurine_white", "figurine_white", "lens_black"
    BLEND_OUT = os.path.join(RAW_DIR, "goat-brief-colors.blend")

# Triangle targets per piece (desktop). Mobile multiplies by MOBILE_RATIO[part].
MOBILE_RATIO = {"base": 0.55, "rock": 1.0, "body": 0.45, "head": 0.5, "shades": 0.55,
                "eyes": 0.5, "arm_front_right": 0.5, "cup": 0.6, "tail": 0.5}

# ---------------------------------------------------------------------------------------------
# Proportions (scene units, the base is 2.0 long). Z0 = top of the base.
# ---------------------------------------------------------------------------------------------
BASE_L, BASE_D, BASE_H, BASE_BEVEL = 1.8, 0.92, 0.40, 0.035
Z0 = BASE_H


def W(x, y, h):
    """A point given relative to the top of the base."""
    return np.array([x, y, Z0 + h], dtype=np.float64)


HEAD_PIVOT = W(-0.27, -0.035, 1.13)       # top of the collar, on the neck axis
HEAD_REST_YAW = math.radians(-26.0)       # face turned from the front (-Y) toward -X
NECK_AXIS = np.array([-0.38, -0.08, 1.0]) / np.linalg.norm([-0.38, -0.08, 1.0])
ARM_PIVOT = W(-0.15, 0.12, 0.74)          # front-right shoulder
CUP_BOTTOM = W(-0.555, 0.0, 1.02)
CUP_H, CUP_R0, CUP_R1 = 0.31, 0.074, 0.095
CUP_GRIP = CUP_BOTTOM + np.array([0, 0, 0.05])
TAIL_PIVOT = W(0.77, 0.0, 0.93)
BODY_PIVOT = W(0.25, 0.0, 0.0)            # on the base, under the barrel


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


R_YAW = rot_z(HEAD_REST_YAW)
HEAD_DZ = -0.025  # shifts the whole head (canonical frame) down toward the collar


def head_to_world(p):
    """Head 'canonical' coords (face toward -Y, pivot at origin) -> world."""
    return HEAD_PIVOT + R_YAW @ (np.asarray(p, dtype=np.float64) + np.array([0, 0, HEAD_DZ]))


# ---------------------------------------------------------------------------------------------
# Signed distance functions (numpy, vectorized over N x 3 points). Each shape carries a
# bounding box so the polygonizer knows where to look.
# ---------------------------------------------------------------------------------------------
class S:
    def __init__(self, f, lo, hi):
        self.f, self.lo, self.hi = f, np.asarray(lo, float), np.asarray(hi, float)

    def __call__(self, P):
        return self.f(P)


def _len(v):
    return np.sqrt(np.einsum("ij,ij->i", v, v))


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def sphere(c, r):
    c = np.asarray(c, float)
    return S(lambda P: _len(P - c) - r, c - r, c + r)


def ellipsoid(c, rad, R=None):
    c, rad = np.asarray(c, float), np.asarray(rad, float)

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        k0 = _len(q / rad)
        k1 = _len(q / (rad * rad))
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-12)

    m = rad.max() if R is not None else rad
    return S(f, c - m, c + m)


def round_cone(a, b, ra, rb):
    """Exact SDF of a cone with spherical caps (Inigo Quilez)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ba = b - a
    l2 = float(ba @ ba)
    rr = ra - rb
    a2 = l2 - rr * rr
    il2 = 1.0 / l2

    def f(P):
        pa = P - a
        y = pa @ ba
        z = y - l2
        xv = pa * l2 - y[:, None] * ba
        x2 = np.einsum("ij,ij->i", xv, xv)
        y2 = y * y * l2
        z2 = z * z * l2
        k = np.sign(rr) * rr * rr * x2
        d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0.0)) + y * rr) * il2 - ra
        return np.where(np.sign(z) * a2 * z2 > k, np.sqrt(x2 + z2) * il2 - rb,
                        np.where(np.sign(y) * a2 * y2 < k, np.sqrt(x2 + y2) * il2 - ra, d3))

    m = max(ra, rb)
    return S(f, np.minimum(a, b) - m, np.maximum(a, b) + m)


def chain(points, radii, k=0.0):
    pts = [np.asarray(p, float) for p in points]
    return union(*[round_cone(pts[i], pts[i + 1], radii[i], radii[i + 1]) for i in range(len(pts) - 1)], k=k)


def union(*shapes, k=0.0):
    shapes = [s for s in shapes if s is not None]
    if len(shapes) == 1:
        return shapes[0]

    def f(P):
        return reduce(lambda acc, s: smin(acc, s(P), k), shapes[1:], shapes[0](P))

    lo = np.min([s.lo for s in shapes], axis=0) - k * 0.25
    hi = np.max([s.hi for s in shapes], axis=0) + k * 0.25
    return S(f, lo, hi)


def intersect(a, b, k=0.0):
    return S(lambda P: smax(a(P), b(P), k), np.maximum(a.lo, b.lo), np.minimum(a.hi, b.hi))


def subtract(a, b, k=0.0):
    return S(lambda P: smax(a(P), -b(P), k), a.lo, a.hi)


def offset(a, d):
    return S(lambda P: a(P) - d, a.lo - max(d, 0), a.hi + max(d, 0))


def halfspace(n, d, lo, hi):
    """Points with dot(n, p) > d are outside."""
    n = np.asarray(n, float) / np.linalg.norm(n)
    return S(lambda P: P @ n - d, lo, hi)


def in_frame(shape, origin, R):
    """A shape authored in a local frame (rotation R, columns = local axes) placed at origin."""
    origin = np.asarray(origin, float)
    corners = np.array([[x, y, z] for x in (shape.lo[0], shape.hi[0])
                        for y in (shape.lo[1], shape.hi[1]) for z in (shape.lo[2], shape.hi[2])])
    w = corners @ R.T + origin
    return S(lambda P: shape((P - origin) @ R), w.min(0), w.max(0))


def head_space(shape):
    """Place a shape authored in head canonical coords into the world."""
    return in_frame(shape, HEAD_PIVOT + R_YAW @ np.array([0, 0, HEAD_DZ]), R_YAW)


def frame_from(u, t_hint):
    """Orthonormal frame: x = u, y = t_hint made orthogonal, z = x cross y. Returns columns."""
    u = np.asarray(u, float)
    u = u / np.linalg.norm(u)
    t = np.asarray(t_hint, float)
    t = t - (t @ u) * u
    t = t / np.linalg.norm(t)
    w = np.cross(u, t)
    return np.stack([u, t, w], axis=1)


# ---------------------------------------------------------------------------------------------
# Surface nets polygonizer
# ---------------------------------------------------------------------------------------------
_CELL_EDGES = [((0, 0, 0), (1, 0, 0)), ((0, 1, 0), (1, 1, 0)), ((0, 0, 1), (1, 0, 1)), ((0, 1, 1), (1, 1, 1)),
               ((0, 0, 0), (0, 1, 0)), ((1, 0, 0), (1, 1, 0)), ((0, 0, 1), (0, 1, 1)), ((1, 0, 1), (1, 1, 1)),
               ((0, 0, 0), (0, 0, 1)), ((1, 0, 0), (1, 0, 1)), ((0, 1, 0), (0, 1, 1)), ((1, 1, 0), (1, 1, 1))]


def polygonize(sdf, h, cull=None, cull_margin=None, project=2):
    lo = sdf.lo - 3 * h
    hi = sdf.hi + 3 * h
    n = (np.ceil((hi - lo) / h).astype(int) + 1)
    xs, ys, zs = (lo[i] + h * np.arange(n[i]) for i in range(3))
    F = np.empty((n[0], n[1], n[2]), np.float32)
    YZ = np.stack(np.meshgrid(ys, zs, indexing="ij"), -1).reshape(-1, 2)
    slab = max(1, int(1_200_000 // len(YZ)))
    for i0 in range(0, n[0], slab):
        xi = xs[i0:i0 + slab]
        P = np.empty((len(xi) * len(YZ), 3))
        P[:, 0] = np.repeat(xi, len(YZ))
        P[:, 1:] = np.tile(YZ, (len(xi), 1))
        F[i0:i0 + len(xi)] = sdf(P).reshape(len(xi), n[1], n[2])
    ins = F < 0
    cnt = np.zeros((n[0] - 1, n[1] - 1, n[2] - 1), np.uint8)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                cnt += ins[dx:n[0] - 1 + dx, dy:n[1] - 1 + dy, dz:n[2] - 1 + dz]
    I, J, K = np.nonzero((cnt > 0) & (cnt < 8))
    nv = len(I)
    if nv == 0:
        raise RuntimeError("polygonize: empty surface")
    vid = np.full(cnt.shape, -1, np.int64)
    vid[I, J, K] = np.arange(nv)
    acc = np.zeros((nv, 3))
    num = np.zeros(nv)
    for a, b in _CELL_EDGES:
        fa = F[I + a[0], J + a[1], K + a[2]].astype(np.float64)
        fb = F[I + b[0], J + b[1], K + b[2]].astype(np.float64)
        s = (fa < 0) != (fb < 0)
        t = np.where(s, fa / np.where(s, fa - fb, 1.0), 0.0)
        pa = np.stack([xs[I + a[0]], ys[J + a[1]], zs[K + a[2]]], -1)
        p = pa + t[:, None] * (np.array(b) - np.array(a)) * h
        acc += p * s[:, None]
        num += s
    V = acc / num[:, None]

    quads = []
    sx = ins[:-1, :, :] != ins[1:, :, :]
    ii, jj, kk = np.nonzero(sx[:, 1:-1, 1:-1]); jj += 1; kk += 1
    q = np.stack([vid[ii, jj - 1, kk - 1], vid[ii, jj, kk - 1], vid[ii, jj, kk], vid[ii, jj - 1, kk]], -1)
    fl = ~ins[ii, jj, kk]; q[fl] = q[fl][:, ::-1]; quads.append(q)
    sy = ins[:, :-1, :] != ins[:, 1:, :]
    ii, jj, kk = np.nonzero(sy[1:-1, :, 1:-1]); ii += 1; kk += 1
    q = np.stack([vid[ii - 1, jj, kk - 1], vid[ii - 1, jj, kk], vid[ii, jj, kk], vid[ii, jj, kk - 1]], -1)
    fl = ~ins[ii, jj, kk]; q[fl] = q[fl][:, ::-1]; quads.append(q)
    sz = ins[:, :, :-1] != ins[:, :, 1:]
    ii, jj, kk = np.nonzero(sz[1:-1, 1:-1, :]); ii += 1; jj += 1
    q = np.stack([vid[ii - 1, jj - 1, kk], vid[ii, jj - 1, kk], vid[ii, jj, kk], vid[ii - 1, jj, kk]], -1)
    fl = ~ins[ii, jj, kk]; q[fl] = q[fl][:, ::-1]; quads.append(q)
    Q = np.concatenate(quads)

    # pull vertices onto the true surface (Newton steps along the gradient)
    e = h * 0.25
    for _ in range(project):
        f = sdf(V)
        g = np.stack([sdf(V + d) - sdf(V - d) for d in (np.array([e, 0, 0]), np.array([0, e, 0]), np.array([0, 0, e]))], -1) / (2 * e)
        step = (f / ((g * g).sum(1) + 1e-12))[:, None] * g
        sl = np.linalg.norm(step, axis=1)
        V = V - step * np.minimum(1.0, h / (sl + 1e-12))[:, None]

    if cull is not None:
        cen = V[Q].mean(1)
        keep = cull(cen) > -(cull_margin if cull_margin is not None else 2 * h)
        Q = Q[keep]
        used = np.unique(Q)
        remap = np.full(len(V), -1, np.int64)
        remap[used] = np.arange(len(used))
        V, Q = V[used], remap[Q]
    return V, Q


# ---------------------------------------------------------------------------------------------
# Blender helpers
# ---------------------------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.objects):
        for item in list(coll):
            coll.remove(item)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(hx):
    return tuple(srgb_to_linear(int(hx[i:i + 2], 16) / 255.0) for i in (1, 3, 5))


MATS = {}


def build_materials():
    for name, (hx, rough) in MATERIALS.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes["Principled BSDF"]
        lin = hex_linear(hx)
        bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 0.0
        m.diffuse_color = (*lin, 1.0)
        m.roughness = rough
        m.use_backface_culling = True  # closed, outward-facing meshes: export single-sided
        MATS[name] = m


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_object(name, V, F, mat, shade="smooth", sharp_deg=60.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in np.asarray(V, float)], [], [list(map(int, f)) for f in F])
    me.validate(clean_customdata=False)
    me.update()
    obj = link(bpy.data.objects.new(name, me))
    obj.data.materials.append(MATS[mat])
    set_shading(obj, shade, sharp_deg)
    return obj


def set_shading(obj, shade, sharp_deg=60.0):
    me = obj.data
    if shade == "flat":
        me.shade_flat()
    else:
        me.shade_smooth()
        if sharp_deg:
            me.set_sharp_from_angle(angle=math.radians(sharp_deg))


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def apply_modifiers(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    bpy.data.meshes.remove(old)


def decimate(obj, target):
    n = tri_count(obj)
    if target and n > target:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = target / n
        mod.use_collapse_triangulate = True
        apply_modifiers(obj)


def sdf_piece(name, shape, h, mat, target, cull=None, cull_margin=None, sharp_deg=60.0):
    t = time.time()
    Vs, Qs, off = [], [], 0
    for sh in (shape if isinstance(shape, (list, tuple)) else [shape]):
        v, q = polygonize(sh, h, cull=cull, cull_margin=cull_margin)
        Vs.append(v)
        Qs.append(q + off)
        off += len(v)
    V, Q = np.concatenate(Vs), np.concatenate(Qs)
    obj = mesh_object(name, V, Q, mat, "smooth", None)
    raw = tri_count(obj)
    decimate(obj, target)
    set_shading(obj, "smooth", sharp_deg)
    log(f"  {name:<22} raw {raw:>7} tris -> {tri_count(obj):>6}   ({time.time() - t:.1f}s)")
    return obj


def join(objs, name):
    objs = [o for o in objs if o is not None]
    target = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=target, object=target,
                                       selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
    target.name = name
    target.data.name = name
    return target


def make_empty(name, world_loc, parent=None, size=0.06):
    e = link(bpy.data.objects.new(name, None))
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = size
    world_loc = Vector(tuple(world_loc))
    if parent is not None:
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.location = world_loc - parent.matrix_world.translation
    else:
        e.location = world_loc
    bpy.context.view_layer.update()
    return e


def attach_mesh(mesh_obj, pivot):
    """Move a world-space mesh under its pivot empty with an identity local transform."""
    piv = pivot.matrix_world.translation.copy()
    mesh_obj.data.transform(Matrix.Translation(-piv))
    mesh_obj.parent = pivot
    mesh_obj.matrix_parent_inverse = Matrix.Identity(4)
    mesh_obj.location = (0, 0, 0)


# ---------------------------------------------------------------------------------------------
# bmesh builders for hard parts
# ---------------------------------------------------------------------------------------------
def bm_to_object(bm, name, mat, shade="angle", sharp_deg=35.0):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me))
    obj.data.materials.append(MATS[mat])
    if shade == "flat":
        set_shading(obj, "flat")
    else:
        set_shading(obj, "smooth", sharp_deg)
    return obj


def lathe(name, profile, segments, mat, center, axis_R=None, sharp_deg=35.0, cap_top=True, cap_bottom=True):
    """profile: list of (radius, z) from bottom to top, z along the local axis."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-9:
            rings.append([bm.verts.new((0.0, 0.0, z))] * segments)
            continue
        ring = []
        for i in range(segments):
            a = 2 * math.pi * i / segments
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(segments):
            j = (i + 1) % segments
            quad = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
            uniq = list(dict.fromkeys(quad))
            if len(uniq) >= 3:
                bm.faces.new(uniq)
    if cap_bottom and profile[0][0] > 1e-9:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top and profile[-1][0] > 1e-9:
        bm.faces.new(rings[-1])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    M = np.eye(4)
    if axis_R is not None:
        M[:3, :3] = axis_R
    M[:3, 3] = center
    bmesh.ops.transform(bm, matrix=Matrix(M.tolist()), verts=bm.verts)
    return bm_to_object(bm, name, mat, "angle", sharp_deg)


def rounded_rect_outline(w, h, r, seg):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def build_base():
    log("base")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(BASE_L, BASE_D, BASE_H), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, BASE_H / 2), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=BASE_BEVEL, segments=4, profile=0.5,
                    affect="EDGES", clamp_overlap=True)
    block = bm_to_object(bm, "base_block", "figurine_white", "angle", 35.0)

    # navy panel on the front face: a thin rounded plate standing proud of the face
    pw, ph, pr, depth = 1.66, 0.31, 0.05, 0.006
    outline = rounded_rect_outline(pw, ph, pr, 8)
    bm = bmesh.new()
    front = [bm.verts.new((x, -BASE_D / 2 - depth, Z0 / 2 + y)) for x, y in outline]
    back = [bm.verts.new((x, -BASE_D / 2 + 0.002, Z0 / 2 + y)) for x, y in outline]
    f = bm.faces.new(front)
    f.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], back[i], back[j], front[j]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[f])
    panel = bm_to_object(bm, "base_panel", "brand_navy", "angle", 30.0)

    letters = wordmark_mesh("base_wordmark", width=1.36, extrude=0.0045, bevel=0.0, res=4)
    letters.data.transform(Matrix.Rotation(math.radians(90), 4, "X"))
    letters.data.transform(Matrix.Translation((0, -BASE_D / 2 - depth - 0.0045 + 0.0015, Z0 / 2 + 0.004)))
    drop_faces_facing(letters, Vector((0, 1, 0)))
    log(f"  base block {tri_count(block)}  panel {tri_count(panel)}  wordmark {tri_count(letters)} tris")
    return join([block, panel, letters], "base_mesh")


def drop_faces_facing(obj, direction, cos_min=0.95):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    kill = [f for f in bm.faces if f.normal.dot(direction) > cos_min]
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


def build_rock():
    log("rock")
    rng = np.random.default_rng(7)
    tiers = [  # center x, y, bottom radii, top radii, height
        (-0.29, -0.12, (0.18, 0.17), (0.15, 0.14), 0.25),
        (-0.43, -0.21, (0.13, 0.11), (0.1, 0.085), 0.11),
    ]
    objs = []
    for ti, (cx, cy, rb, rt, ht) in enumerate(tiers):
        pts = []
        levels = [(np.array(rb), 0.0), (np.array(rb) * 1.03, ht * 0.35), ((np.array(rb) + rt) / 2 * 1.03, ht * 0.7), (np.array(rt), ht)]
        for lvl, (rad, z) in enumerate(levels):
            m = 11 + lvl
            phase = rng.uniform(0, 2 * math.pi)
            for i in range(m):
                a = phase + 2 * math.pi * i / m + rng.uniform(-0.16, 0.16)
                sc = rng.uniform(0.9, 1.06)
                if z == 0.0:
                    zz = Z0
                elif z == ht:
                    zz = Z0 + ht + rng.uniform(-0.004, 0.002)
                else:
                    zz = Z0 + z + rng.uniform(-0.015, 0.015)
                pts.append((cx + rad[0] * sc * math.cos(a), cy + rad[1] * sc * math.sin(a), zz))
        bm = bmesh.new()
        bmesh.ops.convex_hull(bm, input=[bm.verts.new(p) for p in pts])
        objs.append(bm_to_object(bm, f"rock_tier{ti}", "figurine_white", "flat"))
    rock = join(objs, "rock_mesh")
    log(f"  rock {tri_count(rock)} tris")
    return rock


# ---------------------------------------------------------------------------------------------
# Wordmark from the real SVG paths
# ---------------------------------------------------------------------------------------------
def parse_wordmark():
    svg = open(WORDMARK_SVG, encoding="utf-8").read()
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
    paths = re.findall(r'<path[^>]*\sd="([^"]+)"', svg)
    letters = []
    for d in paths:
        subpaths = []
        toks = re.findall(r"[MCLZmclz]|-?\d*\.?\d+(?:e-?\d+)?", d)
        i, cmd, cur, sp = 0, None, None, None
        while i < len(toks):
            t = toks[i]
            if t in "MCLZ":
                cmd = t
                i += 1
                if cmd == "Z":
                    subpaths.append(sp)
                    sp = None
                continue
            if t in "mclz":
                raise ValueError("relative SVG commands are not expected in the wordmark")
            nums = lambda k: [float(x) for x in toks[i:i + k]]
            if cmd == "M":
                cur = nums(2); i += 2
                sp = [[cur, cur, cur]]  # [left handle, point, right handle]
                cmd = "L"
            elif cmd == "L":
                p = nums(2); i += 2
                a, b = np.array(cur), np.array(p)
                sp[-1][2] = list(a + (b - a) / 3)
                sp.append([list(a + 2 * (b - a) / 3), p, p])
                cur = p
            elif cmd == "C":
                x1, y1, x2, y2, x, y = nums(6); i += 6
                sp[-1][2] = [x1, y1]
                sp.append([[x2, y2], [x, y], [x, y]])
                cur = [x, y]
        if sp:
            subpaths.append(sp)
        letters.append(subpaths)
    return vb, letters


def wordmark_mesh(name, width, extrude, bevel, res):
    vb, letters = parse_wordmark()
    s = width / vb[2]
    cx, cy = vb[0] + vb[2] / 2, vb[1] + vb[3] / 2
    parts = []
    for li, subpaths in enumerate(letters):
        # letters touch in the logo: alternate a hair of depth so overlaps never z-fight
        dz = 0.00035 * (li % 2)
        tf = lambda p, dz=dz: ((p[0] - cx) * s, -(p[1] - cy) * s, dz)
        cu = bpy.data.curves.new(f"{name}_{li}", "CURVE")
        cu.dimensions = "2D"
        cu.fill_mode = "BOTH"
        cu.resolution_u = res
        cu.extrude = extrude
        cu.bevel_depth = bevel
        cu.bevel_resolution = 1 if bevel else 0
        for sp in subpaths:
            pts = sp
            if np.allclose(pts[0][1], pts[-1][1], atol=1e-4):  # closing point duplicates the first one
                pts[0][0] = pts[-1][0]
                pts = pts[:-1]
            spl = cu.splines.new("BEZIER")
            spl.bezier_points.add(len(pts) - 1)
            for bp, (lh, co, rh) in zip(spl.bezier_points, pts):
                bp.co = tf(co)
                bp.handle_left_type = bp.handle_right_type = "FREE"
                bp.handle_left = tf(lh)
                bp.handle_right = tf(rh)
            spl.use_cyclic_u = True
        cobj = link(bpy.data.objects.new(f"{name}_{li}_curve", cu))
        dg = bpy.context.evaluated_depsgraph_get()
        tmp = bpy.data.meshes.new_from_object(cobj.evaluated_get(dg), depsgraph=dg)
        bpy.data.objects.remove(cobj)
        bpy.data.curves.remove(cu)
        parts.append(link(bpy.data.objects.new(f"{name}_{li}", tmp)))
    obj = join(parts, name)
    me = obj.data
    obj.data.materials.clear()
    obj.data.materials.append(MATS["figurine_white"])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.material_index = 0
    set_shading(obj, "smooth", 40.0)
    return obj


# ---------------------------------------------------------------------------------------------
# The goat: shared shape definitions (also used to cull hidden faces)
# ---------------------------------------------------------------------------------------------
def torso_shape():
    return union(
        ellipsoid(W(-0.07, 0.0, 0.78), (0.26, 0.245, 0.285)),   # chest
        ellipsoid(W(-0.12, 0.0, 0.63), (0.17, 0.17, 0.14)),     # brisket
        ellipsoid(W(0.23, 0.0, 0.79), (0.29, 0.265, 0.26)),     # barrel
        ellipsoid(W(0.53, 0.0, 0.83), (0.27, 0.30, 0.265)),     # rump
        ellipsoid(W(-0.05, 0.0, 0.95), (0.20, 0.19, 0.15)),     # withers
        ellipsoid(W(-0.12, 0.12, 0.77), (0.16, 0.12, 0.20)),    # shoulders
        ellipsoid(W(-0.12, -0.12, 0.77), (0.16, 0.12, 0.20)),
        k=0.14)


def neck_shape():
    top = HEAD_PIVOT - NECK_AXIS * 0.115
    return round_cone(W(-0.13, -0.012, 0.93), top, 0.17, 0.12)


def back_leg(side):
    y = 0.165 * side
    thigh = ellipsoid(W(0.54, 0.155 * side, 0.64), (0.18, 0.125, 0.24))
    leg = chain([W(0.55, y, 0.54), W(0.64, y + 0.005 * side, 0.26), W(0.605, y + 0.005 * side, 0.10),
                 W(0.595, y + 0.005 * side, 0.055)], [0.10, 0.052, 0.042, 0.043], k=0.035)
    return union(thigh, leg, k=0.08)


def round_box(c, half, r, R=None):
    c, half = np.asarray(c, float), np.asarray(half, float)

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        q = np.abs(q) - (half - r)
        return _len(np.maximum(q, 0.0)) + np.minimum(q.max(1), 0.0) - r

    m = np.linalg.norm(half)
    return S(f, c - m, c + m)


def hoof_pair(cx, cy):
    """Cloven hoof: two rounded blocks with a small split."""
    return union(*[round_box(W(cx - 0.006, cy + s * 0.0245, 0.033), (0.053, 0.023, 0.033), 0.016) for s in (-1, 1)], k=0.01)


def front_left_leg():
    return chain([W(-0.14, -0.15, 0.72), W(-0.19, -0.165, 0.53), W(-0.25, -0.16, 0.43), W(-0.28, -0.15, 0.345),
                  W(-0.29, -0.145, 0.315)], [0.115, 0.074, 0.056, 0.046, 0.045], k=0.03)


def front_left_hoof():
    return union(sphere(W(-0.295, -0.165, 0.292), 0.042), sphere(W(-0.295, -0.127, 0.292), 0.042),
                 ellipsoid(W(-0.29, -0.146, 0.312), (0.045, 0.05, 0.035)), k=0.02)


def sock(center_bottom, axis, ring_r, length, n_spikes, up=True, spike_base=0.02, flare=0.006, seed=0):
    """A crown of white fur spikes around a leg; axis points from the hoof up the leg."""
    rng = np.random.default_rng(seed)
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    R = frame_from(axis, [1, 0, 0] if abs(axis[0]) < 0.9 else [0, 1, 0])
    u1, u2 = R[:, 1], R[:, 2]
    c0 = np.asarray(center_bottom, float)
    if up:
        ring_c = c0 + axis * 0.02
        shapes = [round_cone(c0, c0 + axis * 0.06, ring_r + 0.011, ring_r + 0.007)]
    else:
        ring_c = c0 + axis * (length - 0.02)
        shapes = [round_cone(c0 + axis * (length - 0.045), c0 + axis * length, ring_r + 0.007, ring_r + 0.01)]
    for i in range(n_spikes):
        a = 2 * math.pi * i / n_spikes + rng.uniform(-0.1, 0.1)
        d = math.cos(a) * u1 + math.sin(a) * u2
        L = length * rng.uniform(0.8, 1.0)
        tip_c = c0 + axis * (L if up else length - L)
        shapes.append(round_cone(ring_c + d * ring_r, tip_c + d * (ring_r + flare), spike_base, 0.003))
    return union(*shapes, k=0.012)


def collar_frame():
    face = R_YAW @ np.array([0, -1.0, 0])
    return frame_from(NECK_AXIS, face)  # x = neck axis, y = toward the face, z = side


def collar_shape():
    R = collar_frame()
    C = HEAD_PIVOT - NECK_AXIS * 0.055
    h2, r_top, r_bot, th = 0.058, 0.106, 0.156, 0.024

    def f(P):
        q = (P - C) @ R
        a = q[:, 0]
        rr = np.sqrt(q[:, 1] ** 2 + q[:, 2] ** 2)
        t = np.clip((a + h2) / (2 * h2), 0.0, 1.0)
        rc = r_bot + (r_top - r_bot) * t + th / 2
        return smax((np.abs(rr - rc) - th / 2) * 0.93, np.abs(a) - h2, 0.012)

    m = r_bot + th + 0.02
    return S(f, C - m, C + m)


def collar_button():
    R = collar_frame()
    outward = R[:, 1]
    p = HEAD_PIVOT - NECK_AXIS * 0.06 + outward * 0.163
    return ellipsoid(p, (0.021, 0.011, 0.025), R=frame_from(NECK_AXIS, outward))


def build_body():
    log("body")
    blue = union(torso_shape(), neck_shape(), back_leg(1), back_leg(-1), front_left_leg(), k=0.07)
    blue_all = union(blue, hoof_pair(0.595, 0.17), hoof_pair(0.595, -0.17), front_left_hoof(), k=0.012)
    socks = [
        sock(W(0.597, 0.17, 0.052), [0.0, 0.0, 1.0], 0.04, 0.19, 10, up=True, spike_base=0.024, seed=1),
        sock(W(0.597, -0.17, 0.052), [0.0, 0.0, 1.0], 0.04, 0.19, 10, up=True, spike_base=0.024, seed=2),
        sock(W(-0.288, -0.147, 0.32), [0.3, -0.1, 1.0], 0.043, 0.12, 9, up=False, spike_base=0.022, seed=3),
    ]
    socks_u = union(*socks)
    collar = collar_shape()
    pieces = [
        sdf_piece("body_blue", blue_all, 0.0075, "goat_blue", 7200,
                  cull=union(offset(socks_u, -0.012), offset(collar, -0.01)), cull_margin=0.0),
        sdf_piece("body_socks", socks, 0.0032, "figurine_white", 1800, cull=blue_all, cull_margin=0.006),
        sdf_piece("body_collar", collar, 0.004, "figurine_white", 1000),
        sdf_piece("body_button", collar_button(), 0.002, "goat_blue", 100),
    ]
    return join(pieces, "body_mesh")


# --- head (canonical frame: pivot at origin, face toward -Y, Z up) ---------------------------
MASK_LIFT = 0.003  # the white face sits this far proud of the blue head


def head_core_canon():
    return union(
        ellipsoid((0, 0.035, 0.37), (0.165, 0.155, 0.13)),       # cranium
        ellipsoid((0, -0.035, 0.295), (0.152, 0.12, 0.145)),     # face
        ellipsoid((-0.082, -0.06, 0.25), (0.075, 0.08, 0.075)),  # cheeks
        ellipsoid((0.082, -0.06, 0.25), (0.075, 0.08, 0.075)),
        ellipsoid((0, -0.083, 0.2), (0.105, 0.088, 0.088)),      # muzzle
        ellipsoid((0, -0.035, 0.16), (0.085, 0.088, 0.058)),     # jaw
        k=0.05)


def head_shape_world():
    core = head_space(head_core_canon())
    neck = round_cone(HEAD_PIVOT - NECK_AXIS * 0.06, head_to_world((0, 0.04, 0.23)), 0.116, 0.10)
    return union(core, neck, k=0.05)


_SKIN = None


def project_to_face(x, z, inset=0.0):
    """March from the front (-Y) toward +Y in head canonical space until the white face surface."""
    global _SKIN
    if _SKIN is None:
        _SKIN = offset(head_core_canon(), MASK_LIFT)
    ys = np.linspace(-0.35, 0.1, 1800)
    P = np.stack([np.full_like(ys, x), ys, np.full_like(ys, z)], -1)
    idx = np.argmax(_SKIN(P) < 0)
    return np.array([x, ys[idx] + inset, z])


def face_mask_canon():
    region = ellipsoid((0, -0.15, 0.28), (0.32, 0.2, 0.26))
    mask = intersect(offset(head_core_canon(), MASK_LIFT), region, k=0.006)
    tuft = union(
        sphere((-0.052, -0.05, 0.47), 0.046), sphere((0.0, -0.03, 0.5), 0.05), sphere((0.052, -0.05, 0.47), 0.046),
        sphere((-0.028, 0.018, 0.505), 0.04), sphere((0.032, 0.018, 0.503), 0.04),
        k=0.008)
    return union(mask, tuft, k=0.012)


def ear_canon(side):
    base = np.array([0.15 * side, 0.03, 0.375])
    R = frame_from([1.0 * side, 0.10, 0.10], [0.2 * side, -1.0, 0.0])  # x along the ear, y = its front, z = width
    L, thick = 0.185, 0.28
    leaf_cone = union(round_cone(np.zeros(3), np.array([0.08, 0, 0]), 0.048, 0.074),
                      round_cone(np.array([0.08, 0, 0]), np.array([L, 0, 0]), 0.074, 0.022), k=0.02)
    inner_cone = union(round_cone(np.array([0.04, 0, 0]), np.array([0.085, 0, 0]), 0.032, 0.055),
                       round_cone(np.array([0.085, 0, 0]), np.array([0.168, 0, 0]), 0.055, 0.013), k=0.015)

    def local(P):
        q = (P - base) @ R
        s, t, w = q[:, 0], q[:, 1], q[:, 2]
        return s, t + 1.4 * w * w - 0.01 * (s / L), w  # cupped: the rim curls forward

    def leaf(P):
        s, t, w = local(P)
        return leaf_cone(np.stack([s, t / thick, w], -1)) * thick

    def inner_f(P):
        s, t, w = local(P)
        prism = inner_cone(np.stack([s, np.zeros_like(s), w], -1))
        return smax(leaf(P) - 0.0022, smax(prism, 0.002 - t, 0.004), 0.003)

    box = np.array([[a, b, c] for a in (-0.06, L + 0.04) for b in (-0.06, 0.06) for c in (-0.1, 0.1)])
    world = box @ R.T + base
    lo, hi = world.min(0), world.max(0)
    return S(leaf, lo, hi), S(inner_f, lo, hi)


def horn_canon(side):
    pts = [np.array([0.10 * side, 0.03, 0.445]), np.array([0.122 * side, 0.075, 0.515]),
           np.array([0.14 * side, 0.14, 0.535]), np.array([0.148 * side, 0.195, 0.505])]
    radii = [0.046, 0.04, 0.03, 0.018]
    seg_len = [np.linalg.norm(pts[i + 1] - pts[i]) for i in range(3)]
    s0 = np.concatenate([[0], np.cumsum(seg_len)])
    cones = [round_cone(pts[i], pts[i + 1], radii[i], radii[i + 1]) for i in range(3)]

    def f(P):
        best = arc = None
        for i, c in enumerate(cones):
            d = c(P)
            ba = pts[i + 1] - pts[i]
            a = s0[i] + np.clip(((P - pts[i]) @ ba) / (ba @ ba), 0, 1) * seg_len[i]
            if best is None:
                best, arc = d, a
            else:
                arc = np.where(d < best, a, arc)
                best = smin(best, d, 0.02)
        ridge = 0.0045 * (0.5 + 0.5 * np.cos(2 * math.pi * arc / 0.026)) * np.clip(1.25 - arc / s0[-1], 0, 1)
        return best + ridge

    return S(f, np.min(pts, 0) - 0.06, np.max(pts, 0) + 0.06)


def beard_canon():
    # fangs of white fur under the chin, hanging in front of the collar
    drips = [(-0.062, 0.085, 0.027), (-0.021, 0.118, 0.03), (0.022, 0.128, 0.03), (0.064, 0.092, 0.027)]
    shapes = [ellipsoid((0, -0.112, 0.118), (0.08, 0.046, 0.03))]
    for x, L, r in drips:
        y = -0.128 + 1.4 * x * x
        shapes.append(round_cone((x, y, 0.122), (x * 1.08, y - 0.022, 0.122 - L), r, 0.008))
    return union(*shapes, k=0.03)


def nose_mouth_canon():
    nose = union(*[ellipsoid(project_to_face(x, z, 0.004), (r, r * 0.6, r))
                   for x, z, r in ((-0.026, 0.258, 0.017), (0.026, 0.258, 0.017), (0.0, 0.236, 0.013), (0.0, 0.253, 0.018))],
                 k=0.018)
    mouth_pts = [(-0.084, 0.176), (-0.064, 0.16), (-0.04, 0.152), (-0.017, 0.155), (0.0, 0.166),
                 (0.017, 0.155), (0.04, 0.152), (0.064, 0.16), (0.086, 0.179)]
    mouth = chain([project_to_face(x, z, 0.0015) for x, z in mouth_pts], [0.006] * len(mouth_pts), k=0.004)
    philtrum = chain([project_to_face(0, z, 0.0015) for z in (0.236, 0.2, 0.167)], [0.0056, 0.0056, 0.006], k=0.003)
    return union(nose, mouth, philtrum, k=0.006)


def build_head():
    log("head")
    core_w = head_shape_world()
    mask = head_space(face_mask_canon())
    ears = [ear_canon(s) for s in (-1, 1)]
    ear_outer = [head_space(e[0]) for e in ears]
    ear_inner = [head_space(e[1]) for e in ears]
    horns = [head_space(horn_canon(s)) for s in (-1, 1)]
    pieces = [
        sdf_piece("head_blue", core_w, 0.0042, "goat_blue", 3800, cull=mask, cull_margin=0.0024),
        sdf_piece("head_mask", mask, 0.0032, "figurine_white", 3300, cull=core_w, cull_margin=0.0055),
        sdf_piece("head_ears", ear_outer, 0.0028, "figurine_white", 1400, cull=core_w, cull_margin=0.006),
        sdf_piece("head_ears_inner", ear_inner, 0.0022, INNER_EAR_MAT, 700, cull=union(*ear_outer), cull_margin=0.0018),
        sdf_piece("head_horns", horns, 0.0025, HORN_MAT, 1300, cull=core_w, cull_margin=0.006),
        sdf_piece("head_beard", head_space(beard_canon()), 0.0028, "figurine_white", 1300, cull=core_w, cull_margin=0.006),
        sdf_piece("head_nose_mouth", head_space(nose_mouth_canon()), 0.0018, "goat_blue", 800, cull=mask, cull_margin=0.004),
    ]
    return join(pieces, "head_mesh")


# --- shades (canonical head frame) -----------------------------------------------------------
SHADES_BRIDGE = np.array([0.0, -0.176, 0.38])
LENS_CENTERS = [np.array([-0.093, -0.162, 0.362]), np.array([0.093, -0.162, 0.362])]


def lens_frame(i):
    side = -1 if i == 0 else 1
    return LENS_CENTERS[i], rot_z(math.radians(11.0 * side))


def lens2d(x, z):
    # rounded square with big corners, a touch wider at the top (like the figurine's shades)
    w = 0.074 + 0.004 * np.clip(z / 0.058, -1, 1)
    hz, r = 0.059, 0.052
    qx = np.abs(x) - (w - r)
    qz = np.abs(z) - (hz - r)
    return np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0) - r


def _lens_local(P, i):
    c, R = lens_frame(i)
    q = (P - c) @ R
    x, y, z = q[:, 0], q[:, 1], q[:, 2]
    return x, y + 0.25 * (x * x + z * z), z  # slight forward bulge


def shades_frame_canon():
    def rim(i):
        c, _ = lens_frame(i)

        def f(P):
            x, y, z = _lens_local(P, i)
            return smax(np.abs(lens2d(x, z) + 0.0015) - 0.0058, np.abs(y) - 0.0072, 0.004)

        return S(f, c - 0.1, c + 0.1)

    bridge = chain([np.array([-0.03, -0.172, 0.378]), np.array([0.0, -0.176, 0.382]), np.array([0.03, -0.172, 0.378])],
                   [0.0062, 0.0062, 0.0062], k=0.004)
    temples = [chain([np.array([0.176 * s, -0.142, 0.378]), np.array([0.18 * s, -0.1, 0.382]),
                      np.array([0.172 * s, 0.0, 0.382]), np.array([0.165 * s, 0.06, 0.37])],
                     [0.006, 0.0058, 0.0055, 0.0055], k=0.006) for s in (-1, 1)]
    return union(rim(0), rim(1), bridge, *temples, k=0.006)


def shades_lens_canon(i):
    c, _ = lens_frame(i)

    def f(P):
        x, y, z = _lens_local(P, i)
        return smax(lens2d(x, z) + 0.002, np.abs(y + 0.0005) - 0.0032, 0.002)

    return S(f, c - 0.09, c + 0.09)


def build_shades():
    log("shades")
    frame = head_space(shades_frame_canon())
    lenses = [head_space(shades_lens_canon(i)) for i in range(2)]
    pieces = [
        sdf_piece("shades_frame", frame, 0.0019, SHADES_FRAME_MAT, 2200, cull=offset(union(*lenses), -0.0015), cull_margin=0.0, sharp_deg=70),
        sdf_piece("shades_lenses", lenses, 0.0017, "lens_black", 500, cull=frame, cull_margin=0.0025, sharp_deg=70),
    ]
    return join(pieces, "shades_mesh")


# --- eyes behind the shades (canonical head frame) -------------------------------------------
EYE_CENTERS = [np.array([-0.068, -0.124, 0.357]), np.array([0.068, -0.124, 0.357])]


def eye_parts(i):
    """Calm, cool, half-lidded: heavy upper lid with a navy lash line and a relaxed outer flick."""
    c = EYE_CENTERS[i]
    side = -1 if i == 0 else 1
    R = rot_z(math.radians(16.0 * side))
    rad = np.array([0.043, 0.022, 0.037])
    fwd = R @ np.array([0, -1.0, 0])
    pc = c + fwd * 0.016 + R @ np.array([-0.007 * side, 0, -0.005])
    sclera = ellipsoid(c, rad, R=R)
    pupil = ellipsoid(pc, (0.02, 0.0085, 0.023), R=R)
    glint = sphere(pc + fwd * 0.0078 + R @ np.array([0.0065 * side, 0, -0.001]), 0.0042)
    lid_rad = rad + 0.0055
    lid_line = lambda x: 0.0048 - 0.05 * x * side  # gently slanted down toward the outer corner

    def lid_f(P):
        q = (P - c) @ R
        return smax(ellipsoid(np.zeros(3), lid_rad)(q), -(q[:, 2] - lid_line(q[:, 0])), 0.003)

    lid = S(lid_f, c - 0.065, c + 0.065)
    lp = []
    for x in side * np.linspace(-0.04, 0.04, 9):  # inner corner -> outer corner
        z = lid_line(x)
        ex = max(1 - (x / lid_rad[0]) ** 2 - (z / lid_rad[2]) ** 2, 0.0)
        lp.append(c + R @ np.array([x, -lid_rad[1] * math.sqrt(ex) - 0.0006, z]))
    lp.append(c + R @ np.array([0.049 * side, -0.006, lid_line(0.049 * side) - 0.003]))
    lash = chain(lp, [0.003] + [0.0048] * 7 + [0.004, 0.0025], k=0.003)
    return sclera, pupil, lid, lash, glint


def build_eyes():
    log("eyes")
    parts = [[head_space(s) for s in eye_parts(i)] for i in range(2)]
    scl, pup, lid, lash, glint = ([p[k] for p in parts] for k in range(5))
    pieces = [
        sdf_piece("eyes_white", scl, 0.0016, "eye_white", 700, cull=union(*lid, *pup), cull_margin=0.0015),
        sdf_piece("eyes_pupils", pup, 0.0012, "pupil_navy", 400, cull=union(*lid), cull_margin=0.001),
        sdf_piece("eyes_lids", lid, 0.0016, "figurine_white", 700),
        sdf_piece("eyes_lashes", lash, 0.0012, "pupil_navy", 400),
        sdf_piece("eyes_glints", glint, 0.0008, "eye_white", 100),
    ]
    return join(pieces, "eyes_mesh")


# --- arm holding the cup ---------------------------------------------------------------------
ELBOW = W(-0.37, 0.15, 0.66)
WRIST = W(-0.50, 0.05, 0.955)


def arm_shape():
    upper = chain([ARM_PIVOT, ELBOW, WRIST], [0.10, 0.064, 0.05], k=0.05)
    cb = CUP_BOTTOM
    palm = ellipsoid(cb + np.array([0.012, 0.008, -0.012]), (0.06, 0.055, 0.04))
    wrist_link = round_cone(WRIST, cb + np.array([0.01, 0.01, -0.02]), 0.05, 0.05)
    toe_a = chain([cb + np.array([-0.03, 0.0, 0.0]), cb + np.array([-0.08, -0.02, 0.04]), cb + np.array([-0.084, -0.03, 0.10])],
                  [0.036, 0.031, 0.027], k=0.01)
    toe_b = chain([cb + np.array([0.03, -0.02, 0.0]), cb + np.array([0.058, -0.058, 0.035]), cb + np.array([0.052, -0.072, 0.085])],
                  [0.034, 0.029, 0.024], k=0.01)
    return union(upper, wrist_link, palm, toe_a, toe_b, k=0.025)


def build_arm():
    log("arm")
    blue = arm_shape()
    axis = np.asarray(WRIST - ELBOW)
    sk = sock(WRIST - axis / np.linalg.norm(axis) * 0.12, axis, 0.044, 0.12, 8, up=False, seed=4)
    pieces = [
        sdf_piece("arm_blue", subtract(blue, offset(cup_shape(), 0.004), k=0.004), 0.004, "goat_blue", 2800,
                  cull=offset(sk, -0.01), cull_margin=0.0),
        sdf_piece("arm_sock", sk, 0.003, "figurine_white", 800, cull=blue, cull_margin=0.006),
    ]
    return join(pieces, "arm_front_right_mesh")


def cup_shape():
    cb = CUP_BOTTOM

    def f(P):
        q = P - cb
        z = q[:, 2]
        r = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        rc = CUP_R0 + (CUP_R1 - CUP_R0) * np.clip(z / CUP_H, 0, 1)
        return np.maximum(r - rc, np.abs(z - CUP_H / 2) - CUP_H / 2)

    return S(f, cb - 0.12, cb + np.array([0.12, 0.12, CUP_H + 0.06]))


def build_cup():
    log("cup")
    cb = Vector(tuple(CUP_BOTTOM))
    seg = 40
    # tapered white body with a soft rolled bottom edge
    body_prof = [(0.0, 0.0), (CUP_R0 - 0.006, 0.0), (CUP_R0 - 0.001, 0.002), (CUP_R0, 0.008)]
    body_prof += [(CUP_R0 + (CUP_R1 - CUP_R0) * t, CUP_H * t) for t in np.linspace(0.06, 1.0, 6)]
    body = lathe("cup_body", body_prof, seg, "figurine_white", cb, cap_bottom=False, cap_top=True)
    # navy lid: rim ring + raised top
    lz = CUP_H - 0.004
    lid_prof = [(CUP_R1 - 0.004, lz), (CUP_R1 + 0.007, lz + 0.002), (CUP_R1 + 0.010, lz + 0.012), (CUP_R1 + 0.010, lz + 0.024),
                (CUP_R1 + 0.004, lz + 0.028), (CUP_R1 - 0.006, lz + 0.029), (CUP_R1 - 0.010, lz + 0.040),
                (CUP_R1 - 0.016, lz + 0.046), (0.0, lz + 0.047)]
    lid = lathe("cup_lid", lid_prof, seg, "brand_navy", cb, cap_bottom=True, cap_top=False)
    # navy band
    b0, b1 = 0.152, 0.222
    rad = lambda z: CUP_R0 + (CUP_R1 - CUP_R0) * z / CUP_H
    band_prof = [(rad(b0) + 0.0005, b0), (rad(b0) + 0.0035, b0 + 0.002), (rad(b1) + 0.0035, b1 - 0.002), (rad(b1) + 0.0005, b1)]
    band = lathe("cup_band", band_prof, seg, "brand_navy", cb, cap_bottom=False, cap_top=False)
    # the real wordmark wrapped around the band, facing the viewer
    letters = wordmark_mesh("cup_wordmark", width=0.17, extrude=0.0012, bevel=0.0, res=3)
    zc = (b0 + b1) / 2
    face = R_YAW @ np.array([0, -1.0, 0])
    face_ang = math.atan2(face[1], face[0])
    me = letters.data
    for v in me.vertices:
        x, y, z = v.co
        rr = rad(zc + y) + 0.0035 + 0.0012 + z
        a = face_ang + x / rr - math.radians(8)
        v.co = (cb.x + rr * math.cos(a), cb.y + rr * math.sin(a), cb.z + zc + y)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    kill = []
    for f in bm.faces:
        c = f.calc_center_median()
        radial = Vector((c.x - cb.x, c.y - cb.y, 0)).normalized()
        if f.normal.dot(radial) < -0.85:
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(me)
    bm.free()
    letters.data.materials.clear()
    letters.data.materials.append(MATS["figurine_white"])
    set_shading(letters, "smooth", 40.0)
    log(f"  cup body {tri_count(body)} lid {tri_count(lid)} band {tri_count(band)} wordmark {tri_count(letters)}")
    return join([body, lid, band, letters], "cup_mesh")


# --- tail ------------------------------------------------------------------------------------
def build_tail():
    log("tail")
    stub = round_cone(TAIL_PIVOT - np.array([0.03, 0, 0.02]), W(0.835, 0.0, 1.0), 0.052, 0.045)
    base = W(0.84, 0.0, 0.99)
    tips = [(W(0.87, -0.055, 1.19), 0.034), (W(0.89, 0.0, 1.23), 0.038), (W(0.88, 0.055, 1.185), 0.034),
            (W(0.93, 0.0, 1.15), 0.03), (W(0.915, -0.03, 1.18), 0.028), (W(0.915, 0.03, 1.175), 0.028)]
    tuft = union(ellipsoid(W(0.85, 0.0, 1.04), (0.055, 0.06, 0.075)),
                 *[round_cone(base, t, r, 0.005) for t, r in tips], k=0.02)
    pieces = [
        sdf_piece("tail_blue", stub, 0.004, "goat_blue", 400, cull=offset(tuft, -0.006), cull_margin=0.0),
        sdf_piece("tail_tuft", tuft, 0.003, "figurine_white", 1000, cull=torso_shape(), cull_margin=0.006),
    ]
    return join(pieces, "tail_mesh")


# ---------------------------------------------------------------------------------------------
# Assembly, export, optimize
# ---------------------------------------------------------------------------------------------
def assemble():
    root = make_empty("goat", (0, 0, 0), size=0.2)
    root["about"] = "seemore GOAT figurine. Animate the named parts; *_mesh children carry the geometry."
    base = make_empty("base", (0, 0, 0), root)
    rock = make_empty("rock", W(-0.36, -0.13, 0.0), root)
    body = make_empty("body", BODY_PIVOT, root)
    head = make_empty("head", HEAD_PIVOT, body)
    head["pivot"] = "neck (top of the collar). Rest = rotation 0. Yaw ±35°, pitch ±15° tested."
    head["rest_face_yaw_deg"] = math.degrees(HEAD_REST_YAW)
    shades = make_empty("shades", head_to_world(SHADES_BRIDGE), head)
    shades["pivot"] = "bridge of the shades"
    eyes = make_empty("eyes", head_to_world((EYE_CENTERS[0] + EYE_CENTERS[1]) / 2), head)
    arm = make_empty("arm_front_right", ARM_PIVOT, body)
    arm["pivot"] = "front-right shoulder"
    cup = make_empty("cup", CUP_GRIP, arm)
    cup["pivot"] = "grip, inside the hoof"
    tail = make_empty("tail", TAIL_PIVOT, body)
    tail["pivot"] = "tail root"

    builders = [(base, build_base), (rock, build_rock), (body, build_body), (head, build_head),
                (shades, build_shades), (eyes, build_eyes), (arm, build_arm), (cup, build_cup), (tail, build_tail)]
    for pivot, fn in builders:
        m = fn()
        attach_mesh(m, pivot)
    bpy.context.view_layer.update()
    return root


def triangle_report():
    total = 0
    rows = []
    for o in sorted(bpy.data.objects, key=lambda o: o.name):
        if o.type == "MESH":
            n = tri_count(o)
            total += n
            rows.append(f"{o.name}:{n}")
    log("triangles", total, " ".join(rows))
    return total


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=False, export_yup=True, export_apply=True,
        export_extras=True, export_texcoords=False, export_normals=True, export_tangents=False,
        export_materials="EXPORT", export_cameras=False, export_lights=False, export_animations=False,
        export_morph=False, export_skins=False)


def gltf_optimize(src, dst):
    npx = shutil.which("npx") or shutil.which("npx.cmd")
    cmd = [npx, "gltf-transform", "optimize", src, dst, "--compress", "meshopt",
           "--flatten", "false", "--join", "false", "--instance", "false", "--palette", "false",
           "--simplify", "false", "--texture-compress", "false"]
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    log("optimize:", " ".join(cmd[1:]))
    subprocess.run(cmd, cwd=ROOT, check=True, shell=False)


def main():
    reset_scene()
    build_materials()
    assemble()
    total = triangle_report()
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backups
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT, compress=True)
    log("saved", BLEND_OUT)
    if VARIANT_BRIEF:
        return

    os.makedirs(RAW_DIR, exist_ok=True)
    raw_desktop = os.path.join(RAW_DIR, "goat-raw.glb")
    raw_mobile = os.path.join(RAW_DIR, "goat-mobile-raw.glb")
    export_glb(raw_desktop)

    # mobile: decimate each part's mesh on export (modifiers are applied by the exporter only)
    mobile_total = 0
    for o in bpy.data.objects:
        if o.type == "MESH" and o.name.endswith("_mesh"):
            part = o.name[:-5]
            ratio = MOBILE_RATIO.get(part, 0.5)
            if ratio < 1.0:
                mod = o.modifiers.new("mobile", "DECIMATE")
                mod.ratio = ratio
                mod.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    for o in bpy.data.objects:
        if o.type == "MESH":
            eo = o.evaluated_get(dg)
            mobile_total += sum(len(p.vertices) - 2 for p in eo.data.polygons)
    log("mobile triangles", mobile_total)
    export_glb(raw_mobile)
    for o in bpy.data.objects:
        if o.type == "MESH":
            for m in list(o.modifiers):
                o.modifiers.remove(m)

    if OPTIMIZE:
        gltf_optimize(raw_desktop, GLB_DESKTOP)
        gltf_optimize(raw_mobile, GLB_MOBILE)
        for p in (GLB_DESKTOP, GLB_MOBILE):
            log(f"{os.path.relpath(p, ROOT)}  {os.path.getsize(p) / 1024:.1f} KB")
    log(f"done: desktop {total} tris, mobile {mobile_total} tris")


main()
