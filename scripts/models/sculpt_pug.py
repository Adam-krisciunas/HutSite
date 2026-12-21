"""Fawn camp pug. Run beside sculpt_mammals.py, then node scripts/models/pack.mjs pug."""
import numpy as np
import trimesh
from scipy.interpolate import PchipInterpolator

from sculpt_mammals import Field, OUTPUT, blend, ellipsoid, export, rgb, smooth, tint


def stroke(points, radii, color):
    """Swept tubes for the tail, face folds and small markings."""
    knots = np.arange(len(points))
    t = np.linspace(0, knots[-1], 4 * len(points))
    path = PchipInterpolator(knots, points)(t)
    tangent = np.gradient(path, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    radius = np.interp(t, knots, radii)
    verts, faces = [], []
    normal = np.array([0, 0, 1])
    for i, (pt, axis, r) in enumerate(zip(path, tangent, radius)):
        normal = normal - axis * np.dot(normal, axis)
        normal /= np.linalg.norm(normal)
        side = np.cross(axis, normal)
        for j in range(12):
            a = j * np.pi / 6
            verts.append(pt + r * (normal * np.cos(a) + side * np.sin(a)))
            if i:
                u = (i - 1) * 12 + j
                v = (i - 1) * 12 + (j + 1) % 12
                faces.extend([[u, v, u + 12], [v, v + 12, u + 12]])
    return tint(trimesh.Trimesh(verts, faces, process=False), rgb(color))


def haunches():
    field = Field((-.38, -.04, -.86), (.38, .85, .36), .0045)
    add = field.add
    # Lean forward from the hips into a deep chest and short neck.
    add((0, .246, -.405), [.238, .245, .292], (0, .428, -.11), .216, .098)
    add((0, .392, -.045), [.218, .255, .206], (0, .659, -.018), .176, .08)
    for s in (-1, 1):
        add((s*.184, .179, -.412), [.133, .169, .19], (s*.215, .14, -.259), .108, .044)
        add((s*.216, .065, -.315), [.085, .063, .118], (s*.22, .053, -.157), .064, .029)
        add((s*.124, .393, -.008), .098, (s*.114, .218, .036), .066, .038)
        add((s*.114, .226, .035), .064, (s*.114, .082, .076), .054, .023)
        add((s*.117, .056, .125), [.071, .053, .086], k=.02)
        for j in (-1, 0, 1):
            add((s*.118+.038*j, .038, .19-.014*abs(j)), [.029, .036, .043], k=.009)
            add((s*.221+.036*j, .036, -.112+.012*abs(j)), [.028, .034, .042], k=.009)
    mesh = field.skin(13300)
    x, y, z = mesh.vertices.T
    coat = blend(rgb('ad6b3d'), rgb('edbc83'), smooth(.6+z*1.1+y*.7))
    coat = blend(coat, rgb('ffebc9'), smooth((z-.036)*8)*smooth(1.4-abs(x)*7))
    coat = blend(coat, rgb('7a4d35'), .32*smooth((.1-y)*10))
    parts = [tint(mesh, coat)]
    # A tight curl carried up over the right haunch.
    points = [(.06,.26,-.609),(.193,.35,-.661),(.27,.468,-.602),(.28,.504,-.5),
              (.287,.442,-.435),(.30,.373,-.469),(.306,.382,-.543),(.31,.43,-.548),
              (.313,.448,-.498)]
    parts.append(stroke(points, [.001,.044,.052,.05,.044,.04,.035,.027,.001], 'f7d7a1'))
    # Woven brick-red collar with rolled edges.
    for y, r, col in [(.6,.044,'a42721'),(.629,.011,'e2603c'),(.567,.012,'711e1a')]:
        ring = trimesh.creation.torus(.183, r, major_sections=64, minor_sections=12)
        ring.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2, [1,0,0]))
        ring.apply_translation([0,y,-.017])
        parts.append(tint(ring, rgb(col)))
    for part in parts:
        part.apply_transform(trimesh.transformations.rotation_matrix(-.97, [0,1,0]))
    # Brass tag stamped with a paw.
    parts.append(ellipsoid([-.048,.552,.208],[.012,.039,.011],rgb('ce8736')))
    parts.append(ellipsoid([-.048,.513,.211],[.044,.045,.012],rgb('ffc366')))
    for dx,dy,r in [(0,-.011,.015),(-.018,.005,.006),(0,.014,.007),(.018,.005,.006)]:
        parts.append(ellipsoid([-.048+dx,.513+dy,.223],[r,r,.003],rgb('91441a')))
    return parts


def head():
    field = Field((-.35,-.31,-.31),(.35,.31,.345),.003)
    add = field.add
    add((0,.023,-.025), [.24,.215,.213])
    add((-.062,.043,.045), [.158,.179,.152], (.062,.043,.045), k=.055)
    add((0,-.129,.079), [.173,.096,.129], k=.052)
    for s in (-1,1):
        add((s*.139,-.066,.072), [.086,.102,.101], k=.053)
        add((s*.072,-.015,.15), [.093,.09,.054], k=.029)
        add((s*.067,-.083,.187), [.076,.077,.062], k=.027)
        add((s*.077,.077,.171), [.05,.03,.027], (s*.16,.059,.126), .028, .022)
    add((0,.001,.184), [.079,.036,.035], k=.014)
    face = field.skin(14500)
    x,y,z = face.vertices.T
    coat = blend(rgb('d99f63'), rgb('f2c78d'), smooth(.6+y*2+z))
    muzzle = smooth((z-.12)*21) * smooth((.039-y-.16*abs(x))*20)
    sockets = smooth((.10-np.hypot(abs(x)-.106, y-.004))*20)*smooth((z-.08)*16)
    dark = np.maximum(muzzle,sockets)
    coat = blend(coat, rgb('382728'), dark)
    coat = blend(coat, rgb('6c4633'), smooth((z-.178)*28)*smooth((y-.02)*10)*.5)
    coat = blend(coat, rgb('302326'), smooth((z-.16)*50)*smooth((-y-.125)*48))
    # Displace the actual skin along the two arched forehead folds.
    for level, width in [(.093, .17), (.144, .109)]:
        crease = y - level - .016*np.sin(abs(x)*30)
        falloff = smooth((width-abs(x))*28) * smooth((z-.09)*19)
        valley = np.exp(-(crease/.007)**2) * falloff
        ridge = np.exp(-((crease-.014)/.013)**2) * falloff
        face.vertices[:,2] += .009*ridge - .005*valley
        coat = blend(coat, rgb('6a422b'), .65*valley)
    parts = [tint(face,coat)]
    def oval(p, size, c, angle=0):
        parts.append(ellipsoid(p,size,rgb(c),angle))

    for s in (-1,1):
        # Button ears folded forward, narrow at the tips.
        ear = Field((-.31,-.12,-.12),(.31,.235,.218),.004)
        ear.add((s*.165,.148,.005), [.072,.045,.065], (s*.229,.117,.039), .059,.017)
        ear.add((s*.22,.119,.038), [.063,.052,.054], (s*.251,-.006,.109), .027,.022)
        ear.add((s*.18,.135,.048), [.053,.046,.045], (s*.245,-.011,.112), .025,.025)
        fold = ear.skin(1780)
        a,b,c = fold.vertices.T
        parts.append(tint(fold,blend(rgb('251c20'),rgb('533831'),smooth(3*b+c))))
        # Warm irises, no white sclera or luminous surfaces.
        oval([s*.108,.008,.179],[.051,.046,.034],'241a1b')
        oval([s*.107,.01,.195],[.038,.035,.023],'683c21')
        oval([s*.105,.012,.201],[.031,.031,.021],'18161a')
        oval([s*.105-.01,.026,.218],[.006,.006,.0035],'fff3ce')
        oval([s*.104+.013,.003,.219],[.003,.003,.002],'c5824a')
        for line, widths, col in [
            ([(.01,-.027,.217),(.046,-.043,.234),(.081,-.078,.241),(.126,-.115,.206)],
             [.002,.012,.008,.001],'493232'),
            ([(0,-.08,.251),(.026,-.108,.244),(.068,-.119,.239),(.108,-.137,.21)],
             [.004,.006,.005,.001],'1a1416'),
        ]:
            parts.append(stroke([(s*a,b,c) for a,b,c in line],widths,col))
        for dx,dy in [(.061,-.073),(.086,-.085),(.066,-.096)]:
            oval([s*dx,dy,.249],[.004,.004,.003],'211a19')
    oval([0,-.027,.234],[.062,.039,.032],'211c1d')
    for s in (-1,1):
        oval([s*.032,-.029,.261],[.014,.009,.005],'100f11',s*.36)
    oval([0,-.012,.261],[.023,.004,.003],'655353')
    # A little pink tongue between the dark jowls.
    oval([.003,-.152,.218],[.036,.04,.014],'d87c79')
    parts.append(stroke([(0,-.136,.233),(.003,-.158,.232),(.005,-.18,.229)],[.002,.002,.001],'9e5356'))
    for part in parts:
        part.apply_transform(trimesh.transformations.euler_matrix(-.24,-.05,.105))
        part.apply_translation([-.054,.815,.043])
    return parts


def poses(body, head_parts):
    """Relative targets in bind-pose order, only for the small camp mesh."""
    b = trimesh.util.concatenate(body)
    h = trimesh.util.concatenate(head_parts)
    pivot = np.array([-.054, .815, .043])
    basis = trimesh.transformations.euler_matrix(-.24, -.05, .105)[:3, :3]
    local = (h.vertices - pivot) @ basis
    eyes = np.concatenate([np.full(len(part.vertices), i in (*range(2, 7), *range(13, 18)))
                           for i, part in enumerate(head_parts)])
    tongue = np.arange(len(h.vertices)) >= sum(len(part.vertices) for part in head_parts[:-2])

    for name in ('listen', 'yawn', 'sleep'):
        face = local.copy()
        torso = b.vertices.copy()
        center = pivot.copy()
        if name == 'listen':
            center[0] += .024
            angles = (-.29, .09, -.21)
        else:
            # Close the lids, tucking highlights and pupils behind the dark mask.
            face[eyes, 1] = -.006 + (face[eyes, 1] - .008) * .105
            face[eyes, 2] -= np.clip((face[eyes, 2] - .182) * .81, 0, .04)
            if name == 'yawn':
                angles = (-.64, -.04, .03)
                jaw = smooth((-.072-face[:, 1])*12) * smooth((face[:, 2]-.055)*10)
                face[:, 1] -= .052 * jaw
                face[tongue, 1] -= .014
                center[1] += .015
            else:
                angles = (.17, .27, -.18)
                center = [-.134, .292, .171]
                face[tongue, 2] -= .083
                # Bend the spine round the resting head. Draw the back feet
                # inward, fold the forelegs, and slide the paws under the chin.
                back = trimesh.transformations.euler_matrix(0, -.97, 0)[:3, :3]
                lateral, height, front = (torso @ back).T
                chest = smooth((front + .43) * 2.6)
                low = smooth((.3 - height)*6)
                lateral += .12 * chest + .18 * low * chest
                front += .15 * chest * low
                height *= 1 - .56 * chest - .13 * (1 - chest)
                torso = np.column_stack((lateral, height, front)) @ back.T
                tag = np.arange(len(torso)) >= sum(len(part.vertices) for part in body[:5])
                torso[tag] = (b.vertices[tag] - [-.048, .513, .211]) + [.10,.138,.171]
        skull = face @ trimesh.transformations.euler_matrix(*angles)[:3, :3].T + center
        target = np.vstack((torso - b.vertices, skull - h.vertices))
        target.astype('<f4').tofile(OUTPUT / ('pug-' + name + '.bin'))


if __name__ == '__main__':
    OUTPUT.mkdir(exist_ok=True)
    body, face = haunches(), head()
    poses(body, face)
    mesh = trimesh.util.concatenate(body + face)
    # Bake contact shade where the haunches meet the chest, under the chin
    # and between the toes. A small depth buffer per direction is enough.
    verts = mesh.vertices
    shade = np.zeros(len(verts))
    for i in range(64):
        lat = np.arcsin((i + .5)/32 - 1)
        angle = i*2.399963
        basis = trimesh.transformations.euler_matrix(lat,angle,0)[:3,:3]
        u,v,d = (verts @ basis).T
        facing = np.maximum(0,mesh.vertex_normals @ basis[:,2])
        index = (u*180+256).astype(int)*512+(v*180+256).astype(int)
        depth = np.full(512*512,-2.)
        np.maximum.at(depth,index,d)
        shade += facing * (depth[index]-d > .01)
    colors = mesh.visual.vertex_colors.copy()
    colors[:,:3] = np.maximum(1, colors[:,:3]*np.clip(1-shade[:,None]*.052,.4,1))
    mesh.visual.vertex_colors = colors
    export('pug',[mesh])
