"""Fawn camp pug. Run beside sculpt_mammals.py, then node scripts/models/pack.mjs pug."""
import numpy as np
import trimesh
from scipy.interpolate import PchipInterpolator

from sculpt_mammals import Field, OUTPUT, blend, ellipsoid, export, rgb, smooth, tint


def stroke(points, radii, color):
    """Swept tubes for curved facial details."""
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
    # The short coat follows a soft roll at the shoulders.
    add((0, .449, -.078), [.225, .114, .215], k=.034)
    mesh = field.skin(14700)
    x, y, z = mesh.vertices.T
    coat = blend(rgb('ad6b3d'), rgb('edbc83'), smooth(.6+z*1.1+y*.7))
    coat = blend(coat, rgb('ffebc9'), smooth((z-.036)*8)*smooth(1.4-abs(x)*7))
    coat = blend(coat, rgb('7a4d35'), .32*smooth((.1-y)*10))
    # Fawn pugs have a narrow darker trace down the spine. Pick out the
    # separations between the toes with a little contact shade.
    spine = np.exp(-((x/.061)**2)) * smooth((-z-.12)*5) * smooth((y-.24)*6)
    toes = np.exp(-((abs(abs(x)-.118)-.019)/.005)**2) * smooth((z-.164)*20)
    coat = blend(coat, rgb('784326'), .36*spine + .48*toes)
    parts = [tint(mesh, coat)]
    # Smoothly join the tail to its own inner coil, with the tip nearest
    # the viewer. This avoids a cut end at the tightest point of the turn.
    tail = Field((0,.16,-.79),(.41,.68,-.28),.003)
    angle = np.linspace(-2.4, 5.7, 29)
    t = np.linspace(0, 1, len(angle))
    radius = .122 - .099*t
    curl = np.column_stack((.233 + .074*t, .438 + radius*np.sin(angle),
                            -.524 + radius*np.cos(angle)))
    points = np.vstack(([[.064,.27,-.585],[.156,.312,-.644]], curl))
    widths = np.r_[.027, .049, .051 - .033*smooth(t**2)]
    for i in range(1, len(points)):
        tail.add(points[i-1], widths[i-1], points[i], widths[i], .008)
    coil = tail.skin(2360)
    a,b,c = coil.vertices.T
    parts.append(tint(coil, blend(rgb('c58953'), rgb('f3cb93'), smooth((b-.28)*4 + (a-.24)*4))))
    # Brick-red collar with rolled edges.
    for y, r, col in [(.6,.035,'8c271d'),(.630,.007,'dc8547'),(.570,.007,'521f1d')]:
        ring = trimesh.creation.torus(.183, r, major_sections=64, minor_sections=12)
        # Flatten the leather band and bring the edge piping to the surface.
        if y == .6:
            d = np.linalg.norm(ring.vertices[:, :2], axis=1)
            ring.vertices[:, :2] *= ((.204 + (d-.183)*.34) / d)[:, None]
        else:
            ring.vertices[:, :2] *= 1.14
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
    add((0,-.126,.091), [.174,.088,.127], k=.042)
    for s in (-1,1):
        add((s*.139,-.066,.072), [.086,.102,.101], k=.053)
        add((s*.072,-.015,.15), [.093,.09,.054], k=.029)
        # Separate cheek pads and a low fold over the nose.
        add((s*.063,-.079,.196), [.074,.068,.069], k=.014)
        add((s*.035,.005,.21), [.041,.023,.024], (s*.096,-.049,.196), .024, .015)
        add((s*.077,.077,.171), [.05,.03,.027], (s*.16,.059,.126), .028, .022)
    add((0,.001,.184), [.079,.036,.035], k=.014)
    face = field.skin(16800)
    x,y,z = face.vertices.T
    coat = blend(rgb('d99f63'), rgb('f2c78d'), smooth(.6+y*2+z))
    # Keep a pale cheek beyond the mask and a darker thumb mark above the eyes.
    muzzle = smooth((z-.109)*19) * smooth((.038-y-.18*abs(x))*22)
    sockets = smooth((.101-np.hypot(abs(x)-.108, y-.003))*19)*smooth((z-.086)*19)
    coat = blend(coat, rgb('352629'), np.maximum(muzzle,sockets))
    pads = smooth((z-.196)*16) * smooth((-y-.026)*20)
    coat = blend(coat, rgb('735049'), .44*pads)
    chin = smooth((z-.137)*29)*smooth((-y-.113)*36)
    coat = blend(coat, rgb('2b2224'), chin)
    mark = np.exp(-((x/.046)**2 + ((y-.094)/.072)**2)) * smooth((z-.09)*18)
    coat = blend(coat, rgb('614036'), .61*mark)
    # Broad ridges stay smooth after the camp mesh is simplified.
    for level, width in [(.086, .183), (.14, .139)]:
        crease = y - level - .020*np.sin(np.hypot(x,.01)*29)
        falloff = smooth((width-abs(x))*24) * smooth((z-.07)*16)
        valley = np.exp(-(crease/.014)**2) * falloff
        ridge = np.exp(-((crease-.021)/.018)**2) * falloff
        face.vertices[:,2] += .008*ridge - .004*valley
        coat = blend(coat, rgb('7c5034'), .54*valley)
    parts = [tint(face,coat)]
    def oval(p, size, c, angle=0, *, eye=False):
        part = ellipsoid(p,size,rgb(c),angle)
        if eye:
            part.metadata['eye'] = True
        parts.append(part)

    for s in (-1,1):
        # Button ears folded forward, narrow at the tips.
        ear = Field((-.31,-.12,-.12),(.31,.235,.218),.004)
        ear.add((s*.172,.141,.008), [.074,.05,.065], (s*.228,.122,.046), .061,.017)
        ear.add((s*.220,.111,.056), [.069,.058,.057], (s*.241,-.023,.122), .018,.022)
        ear.add((s*.18,.126,.059), [.056,.05,.044], (s*.225,-.027,.131), .023,.024)
        fold = ear.skin(1800)
        a,b,c = fold.vertices.T
        edge = np.exp(-((abs(a)-.224+.24*b)/.017)**2)*smooth((c-.06)*16)
        fold.vertices[:,2] += .012*edge
        parts.append(tint(fold,blend(rgb('241b20'),rgb('603f36'),smooth(3*b+c+.19*edge))))
        # Dark, inset eyes with a small warm crescent and a single catchlight.
        oval([s*.111,.013,.182],[.052,.046,.036],'21181b',eye=True)
        oval([s*.110,.014,.197],[.038,.034,.025],'583622',eye=True)
        oval([s*.109,.015,.201],[.032,.029,.024],'161419',eye=True)
        oval([s*.109-.012,.028,.222],[.005,.005,.003],'fbe2bc',eye=True)
        # Lower lip follows each cheek instead of crossing the whisker pads.
        line = [(0,-.091,.238),(.024,-.124,.234),(.068,-.141,.217),(.114,-.119,.2)]
        parts.append(stroke([(s*a,b,c) for a,b,c in line],[.006,.008,.007,.001],'20171a'))
        for dx,dy,dz in [(.055,-.067,.264),(.084,-.079,.262),(.062,-.094,.263)]:
            oval([s*dx,dy,dz],[.0035,.0035,.002],'302023')
    # Taper the nose to the centre and recess the nostrils into the leather.
    nose = trimesh.creation.icosphere(subdivisions=3)
    x,y,z = nose.vertices.T.copy()
    pit = np.exp(-(((abs(x)-.54)/.21)**2 + ((y+.2-.38*abs(x))/.26)**2)) * smooth(z*3)
    nose.vertices[:,0] = .062*x*(1+.27*y)
    nose.vertices[:,1] = -.034+.041*y
    nose.vertices[:,2] = .237+.038*z-.013*pit
    parts.append(tint(nose, blend(rgb('302729'),rgb('09080b'),smooth(pit*4))))
    oval([0,-.016,.271],[.018,.0025,.002],'544440')
    # Tongue tucks beneath the two cheek pads.
    oval([.002,-.143,.217],[.032,.041,.015],'ce7777')
    parts.append(stroke([(0,-.128,.231),(.002,-.15,.232),(.004,-.172,.227)],[.001,.0016,.001],'994749'))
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
    eyes = np.concatenate([np.full(len(part.vertices), part.metadata.get('eye', False))
                           for part in head_parts])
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
