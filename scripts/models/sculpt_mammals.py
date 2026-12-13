"""Sculpt mammals as smooth unions. +Y up, origin on the eye line.
Run in an offline Python environment with numpy, scikit-image, trimesh and
fast-simplification, then pack the GLBs with gltf-transform meshopt.
"""

from itertools import pairwise
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes

OUTPUT = Path(__file__).resolve().parent / "raw"


def rgb(h):
    return np.array(list(bytes.fromhex(h)), float)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def blend(a, b, f):
    f = np.asarray(f)[..., None]
    return a * (1 - f) + b * f


class Field:
    def __init__(self, low, high, step):
        self.low = np.array(low)
        self.step = step
        self.d = np.full(np.ceil((np.array(high) - self.low) / step).astype(int), 1, np.float32)

    def add(self, p, r, q=None, r2=None, k=0.03):
        # Tapered capsules in a stretched metric also cover ellipsoids.
        p = np.array(p)
        q = np.array(q) if q is not None else p
        axis = np.broadcast_to(r, 3)
        swell = r2 / axis[0] if r2 else 1
        pad = axis * max(1, swell) + (k + 2 * self.step) * axis / axis.min()
        start = np.maximum(0, np.floor((np.minimum(p, q) - pad - self.low) / self.step).astype(int))
        end = np.minimum(
            self.d.shape, np.ceil((np.maximum(p, q) + pad - self.low) / self.step).astype(int)
        )
        region = tuple(slice(i, j) for i, j in zip(start, end))
        grid = np.ogrid[region]
        x = [(a * self.step + lower - b) / u for a, b, lower, u in zip(grid, p, self.low, axis)]
        delta = (q - p) / axis
        t = np.clip(sum(a * b for a, b in zip(x, delta)) / (np.dot(delta, delta) + 1e-9), 0, 1)
        d = (np.sqrt(sum((a - b * t) ** 2 for a, b in zip(x, delta))) - 1 - (swell - 1) * t) * axis.min()
        old = self.d[region]
        self.d[region] = np.minimum(d, old) - 0.25 * k * np.maximum(1 - np.abs(d - old) / k, 0) ** 2

    def skin(self, budget):
        v, f, _, _ = marching_cubes(self.d, 0, allow_degenerate=False)
        v, f = fast_simplification.simplify(v * self.step + self.low, f, target_count=budget, agg=5)
        m = trimesh.Trimesh(v, f, process=False)
        if m.volume < 0:
            m.invert()
        trimesh.smoothing.filter_taubin(m, lamb=0.46, nu=0.5, iterations=5)
        return m


def sculpt(species):
    deer = species == "deer"
    fox = species == "fox"
    cat = species == "bobcat"
    floor = 1.324 if deer else (0.624 if fox else 0.68)
    eye_x, eye_z, r = {
        "fox": (0.092, 0.09, 0.025),
        "bobcat": (0.103, 0.093, 0.03),
        "deer": (0.131, 0.085, 0.026),
    }[species]
    body = Field((-2.32, -floor - 0.06, -1.5), (0.5, 0.34, 0.41), 0.007 if deer else 0.0058)
    add = body.add

    def pt(d, y, x=0):
        return (-0.866 * d + 0.5 * x, y, -0.5 * d - 0.866 * x)

    def tube(points, k=0.035):
        for (p, r), (q, s) in pairwise(points):
            add(p, r, q, s, k)

    # long axis recedes into the brush, head turned to the viewer
    shoulder, hip, back, width, depth = (
        (0.495, 1.447, -0.499, 0.227, 0.278)
        if deer
        else ((0.232, 0.814, -0.189, 0.118, 0.149) if fox else (0.24, 0.843, -0.208, 0.148, 0.18))
    )
    add(pt(shoulder, back), [width, depth, width], pt(hip, back + 0.051), width * 0.77, 0.06)
    add(
        pt(shoulder * 1.31, back - 0.013),
        [width * 0.98, depth * 1.06, width],
        pt(hip * 0.73, back + 0.024),
        width * 0.85,
        0.059,
    )
    add(pt(hip, back + 0.024), [width * 1.05, depth, width])
    tube(
        [
            (pt(shoulder, back), width * 1.04),
            (pt(shoulder * 0.56, back * 0.32), width * 0.78),
            ((0, -0.014, -0.067), width * 0.68),
        ],
        0.063,
    )
    if fox:
        tube(
            [
                (pt(0.90, -0.16), 0.074),
                (pt(1.06, -0.25), 0.105),
                (pt(1.275, -0.364, -0.025), 0.137),
                (pt(1.453, -0.432, -0.072), 0.118),
                (pt(1.599, -0.472, -0.153), 0.086),
                (pt(1.762, -0.497, -0.236), 0.018),
            ],
            0.055,
        )
    elif cat:
        tube(
            [
                (pt(0.977, -0.159), 0.067),
                (pt(1.11, -0.153, -0.02), 0.06),
                (pt(1.209, -0.084, -0.048), 0.041),
            ]
        )
    else:
        tube([(pt(1.591, -0.408), 0.068), (pt(1.691, -0.546), 0.077), (pt(1.723, -0.676), 0.022)])
    for side in [-1, 1]:
        for hind in [False, True]:
            d = hip if hind else shoulder
            lateral = side * width * 0.61

            def leg(offset, y, d=d, lateral=lateral):
                return pt(d + offset * floor, -y * floor, lateral)

            stride = (0.124 if side > 0 else -0.064) * (1 if hind else -1)
            # scapula, carpus, metacarpus vs the femur, hock, pastern
            limb = (
                [
                    (leg(0.01, 0.35), width * 0.622),
                    (leg(-0.058, 0.562), width * 0.462),
                    (leg(0.104 + stride, 0.755), width * 0.236),
                ]
                if hind
                else [
                    (leg(-0.007, 0.347), width * 0.577),
                    (leg(0.041, 0.551), width * 0.416),
                    (leg(stride * 0.7, 0.72), width * 0.227),
                ]
            )
            foot = (0.067 if hind else -0.022) + stride
            rad = 0.032 if deer else (0.025 if fox else 0.031)
            tube(
                limb
                + [
                    (leg(foot, 0.905), rad),
                    (leg(foot + 0.008, 0.939), rad * 1.12),
                    (leg(foot - 0.002, 0.952), rad),
                ],
                0.028,
            )
            sole = leg(foot - 0.015, 1 - rad * 0.99 / floor)
            add(sole, [rad * 1.44, rad * 1.024, rad * 1.28], k=0.019)
            for j in [-0.58, 0.58] if deer else [-0.91, 0, 0.91]:
                add(
                    pt(d + foot * floor - rad * 1.88, -floor + 0.811 * rad, lateral + j * rad),
                    [rad * 0.924, rad * 0.837, rad * 0.691],
                    k=0.006,
                )
    # cranial dome, bridge, cheek ruff, split muzzle, jaw
    add(
        (0, 0.002, -0.015),
        [0.165 if deer else 0.148, 0.149 if deer else 0.135, 0.158 if deer else 0.143],
        k=0.055,
    )
    nose_z = 0.286 if deer else (0.211 if fox else 0.173)
    nose_y = -0.147 if deer else (-0.078 if fox else -0.063)
    add(
        (0, -0.019, 0.075),
        [0.088, 0.079, 0.075],
        (0, nose_y, nose_z - 0.04),
        0.051 if deer else 0.04,
        0.028,
    )
    add((0, -0.092, 0.036), [0.092, 0.058, 0.108], (0, nose_y - 0.038, nose_z - 0.084), 0.06, 0.03)
    for s in [-1, 1]:
        add((s * 0.032, nose_y - 0.022, nose_z - 0.04), [0.045, 0.042, 0.058], k=0.016)
        add(
            (s * 0.061, 0.038, 0.096),
            [0.041, 0.024, 0.024],
            (s * (eye_x + 0.022), 0.049, 0.039),
            0.026,
            0.019,
        )
        if not deer:
            for j in range(3):
                add(
                    (s * 0.098, -0.025, 0.02),
                    [0.052, 0.048, 0.081],
                    (s * (0.168 - 0.006 * j), -0.018 - j * 0.046, -0.032),
                    0.011,
                    0.023,
                )
        # dished ears
        if deer:
            add(
                (s * 0.14, 0.066, -0.054), [0.051, 0.056, 0.038], (s * 0.29, 0.142, -0.114), 0.079, 0.024
            )
            add(
                (s * 0.29, 0.142, -0.114), [0.079, 0.079, 0.061], (s * 0.412, 0.232, -0.165), 0.006, 0.02
            )
        else:
            add(
                (s * 0.087, 0.087, -0.05),
                [0.074, 0.066, 0.055],
                (s * 0.147, 0.233 if cat else 0.254, -0.054),
                0.009,
                0.018,
            )
    skin = body.skin(31500)
    x, y, z = skin.vertices.T
    d = -0.866 * x - 0.5 * z
    u = abs(x)
    rng = np.random.default_rng(617)
    pale = rgb("f0debb")
    dark = rgb("392c27")
    C = blend(
        rgb("aa7950" if deer else ("bd632d" if fox else "aa835f")),
        rgb("786554" if deer else "865d47"),
        0.7 * smooth((y - back) / depth),
    )

    def paint(col, f):
        nonlocal C
        C = blend(C, col, f)

    paint(
        pale,
        smooth((back - y - 0.57 * depth) / (0.43 * depth))
        * smooth((y + floor * 0.61) / 0.092)
        * smooth((hip - 0.09 - d) * 14)
        * smooth((d - shoulder - 0.07) * 24),
    )
    paint(
        dark,
        smooth((-y - floor * (0.885 if deer else 0.613)) / (0.059 if deer else 0.104))
        * (1 if not cat else 0.1)
        * smooth((hip + 0.35 - d) * 37),
    )
    if cat:
        paint(pale, smooth((-0.51 - y) * 7))
        # broken rosettes and leg freckles
        for row in range(8):
            for col in range(9):
                dist = 0.147 + col * 0.105 + row % 2 * 0.048 + rng.uniform(-0.015, 0.015)
                h = -row * 0.071 - 0.101 + rng.uniform(-0.02, 0.02)
                spot = np.hypot(
                    (d - dist) / rng.uniform(0.016, 0.033), (y - h) / rng.uniform(0.013, 0.027)
                )
                paint(rgb("52392a"), smooth((1.46 - spot) * 1.1) * (0.66 if row < 5 else 0.40))
        paint(dark, smooth((d - 1.126) * 52))
        paint(pale, np.exp(-(((d - 1.097) / 0.019) ** 2)))
    if fox:
        paint(rgb("7c4933"), smooth((d - 1.06) * 3) * smooth((-y - 0.33) * 4))
        paint(pale, smooth((d - 1.520) * 22))
        paint(pale, smooth((z + 0.082) * 8) * smooth((-y - 0.062) * 8) * smooth((0.406 + y) * 14))
    if deer:
        paint(pale, smooth((z + 0.161) * 7) * smooth((-y - 0.132) * 6) * smooth((0.54 + y) * 11))
        paint(pale, smooth((d - 1.61) * 18) * smooth((y + 0.723) * 15))
        paint(dark, smooth((d - 1.67) * 23) * smooth((y + 0.758) * 15))
    head = smooth((z + 0.122) * 9) * smooth((0.32 - u) * 9) * smooth((y + 0.33) * 9)
    paint(rgb("b28056" if deer else ("cd7537" if fox else "ad815d")), head)
    paint(pale, smooth((-y - 0.028 + (u - 0.12) * 0.43 - z * 0.28) * 30) * head)
    paint(pale, smooth((z - nose_z + 0.076) * 17) * smooth((-y + nose_y + 0.001) * 47))
    # Short lighter hairs at the brow, with a narrow warm shadow under the lid.
    # Fade both into the fur so the socket doesn't look painted on.
    brow = np.hypot((u - eye_x) / 0.048, (y - 0.019) / 0.034)
    lid = np.hypot((u - eye_x) / (r * 1.34), y / r)
    face = smooth((z - 0.013) * 24)
    paint(pale, 0.52 * smooth(1.15 - brow) * face)
    paint(rgb("79513a"), 0.6 * smooth((1.45 - lid) * 1.6) * face)
    if cat:
        for i in range(3):
            paint(
                dark,
                np.exp(-(((u - 0.016 - 0.036 * i - 0.014 * np.sin(y * 47)) / 0.011) ** 2))
                * head
                * smooth((y - 0.03) * 33)
                * 0.4,
            )
        for i in range(2):
            paint(
                dark,
                np.exp(-(((y + 0.038 + i * 0.042 - (u - 0.15) * 0.38) / 0.012) ** 2))
                * smooth((u - 0.103) * 46)
                * smooth((z + 0.035) * 14)
                * 0.46,
            )
    if deer:
        ear = smooth((u - 0.152) * 22) * smooth((y - 0.036) * 14)
        paint(rgb("594434"), ear)
        paint(pale, ear * smooth((0.05 - abs(y - 0.469 * u)) / 0.027) * smooth((z + 0.55 * u) * 14))
    else:
        ear = smooth((y - 0.094) * 32) * smooth((u - 0.052) * 25)
        paint(rgb("503a2e"), ear)
        paint(
            rgb("bf886c"),
            ear
            * smooth((z + 0.052) * 48)
            * smooth((0.048 - abs(u - 0.104 - 0.27 * (y - 0.09)) - 0.189 * (y - 0.09)) * 70),
        )
    C *= np.clip(1 + rng.normal(0, 0.009, (len(C), 1)), 0.7, 1.22)

    def tint(m, c):
        m.visual.vertex_colors = np.broadcast_to(
            np.clip(255 * (c / 255) ** 2.2, 1, 255), (len(m.vertices), 3)
        ).astype(np.uint8)
        return m

    parts = [tint(skin, C)]

    def oval(center, sz, col, angle=0):
        m = trimesh.creation.icosphere(subdivisions=2)
        m.apply_scale(sz)
        m.apply_transform(trimesh.transformations.rotation_matrix(angle, [0, 0, 1]))
        m.apply_translation(center)
        parts.append(tint(m, col))

    def sweep(p, r, col):
        t = np.linspace(0, len(p) - 1, len(p) * 4)
        pts = PchipInterpolator(np.arange(len(p)), p)(t)
        radii = np.interp(t, np.arange(len(p)), r)
        vec = np.gradient(pts, axis=0)
        axis = np.cross(vec, [0, 0, 1])
        axis /= np.linalg.norm(axis, axis=1)[:, None]
        cross = np.cross(vec, axis)
        cross /= np.linalg.norm(cross, axis=1)[:, None]
        verts = []
        faces = []
        for i, (a, b, c, h) in enumerate(zip(pts, axis, cross, radii)):
            for j in range(10):
                phi = j * np.pi / 5
                verts.append(a + h * (np.cos(phi) * b + np.sin(phi) * c))
                if i:
                    last = (i - 1) * 10 + j
                    k = (i - 1) * 10 + (j + 1) % 10
                    faces.extend([[last, k, last + 10], [k, k + 10, last + 10]])
        m = trimesh.Trimesh(verts, faces, process=False)
        parts.append(tint(m, blend(col, pale, 0.62 * np.repeat(t / t[-1], 10) ** 2)))

    oval([0, nose_y, nose_z], [0.049 if deer else 0.036, 0.029, 0.025], rgb("683931") if cat else dark)
    for s in [-1, 1]:
        oval([s * eye_x, 0, eye_z + 0.009], [r * 1.24, r * 0.93, 0.017], rgb("372720"), s * 0.24)
        oval([s * 0.022, nose_y, nose_z + 0.019], [0.009, 0.005, 0.004], rgb("161412"), s * 0.27)
        sweep(
            [
                (0, nose_y - 0.026, nose_z + 0.005),
                (0, nose_y - 0.052, nose_z - 0.003),
                (s * 0.046, nose_y - 0.055, nose_z - 0.024),
                (s * 0.067, nose_y - 0.038, nose_z - 0.067),
            ],
            [0.004, 0.004, 0.004, 0.001],
            dark,
        )
        if cat:
            for i in range(4):
                sweep(
                    [
                        (s * 0.136, 0.198, -0.051),
                        (s * (0.149 + i * 0.004), 0.231, -0.06),
                        (s * (0.16 + i * 0.004), 0.283 - i * 0.007, -0.07),
                    ],
                    [0.01, 0.006, 0.0008],
                    dark,
                )
        if not deer:
            for i in range(3):
                sweep(
                    [
                        (s * 0.057, nose_y - 0.019 - i * 0.009, nose_z - 0.021),
                        (s * 0.097, nose_y - 0.013 - i * 0.012, nose_z),
                        (s * 0.208, nose_y - 0.005 - i * 0.031, nose_z + 0.03),
                    ],
                    [0.0019, 0.0015, 0.0002],
                    pale,
                )
        if deer:
            for curve, rad in [
                (
                    [
                        (0.076, 0.101, -0.05),
                        (0.136, 0.225, -0.127),
                        (0.249, 0.312, -0.198),
                        (0.412, 0.449, -0.217),
                        (0.463, 0.603, -0.181),
                        (0.486, 0.698, -0.121),
                    ],
                    [0.039, 0.031, 0.029, 0.022, 0.013, 0.001],
                ),
                (
                    [(0.24, 0.308, -0.194), (0.267, 0.471, -0.116), (0.239, 0.609, -0.076)],
                    [0.027, 0.019, 0.001],
                ),
                (
                    [(0.387, 0.424, -0.216), (0.37, 0.532, -0.121), (0.381, 0.646, -0.033)],
                    [0.023, 0.016, 0.001],
                ),
                (
                    [(0.103, 0.151, -0.08), (0.113, 0.222, 0.006), (0.146, 0.281, 0.071)],
                    [0.022, 0.017, 0.001],
                ),
            ]:
                sweep([(s * a, b, c) for a, b, c in curve], rad, rgb("795131"))
            for j in range(6):
                oval(
                    [s * (0.084 + j * 0.008), 0.125 + j * 0.013, -0.065 - j * 0.008],
                    [0.045, 0.014, 0.043],
                    rgb("92683e"),
                )
    mesh = trimesh.util.concatenate(parts)
    _ = mesh.vertex_normals
    mesh.export(OUTPUT / (species + ".glb"))
    print(species, mesh.bounds, len(mesh.faces), flush=True)


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    for species in ("fox", "bobcat", "deer"):
        sculpt(species)
