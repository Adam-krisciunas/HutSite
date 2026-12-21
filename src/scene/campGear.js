import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Bake the painted components into one vertex-coloured mesh per prop.
function buildGear(draw) {
  const pieces = [];
  function add(geometry, color, x, y, z) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const tint = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors,i);
    g.setAttribute('color', new THREE.BufferAttribute(colors,3));
    pieces.push(g.translate(x,y,z));
  }
  function box(w,h,d,color,x,y,z,r=0,tilt=0) {
    const g = r ? new RoundedBoxGeometry(w,h,d,1,r) : new THREE.BoxGeometry(w,h,d);
    add(g.rotateZ(tilt),color,x,y,z);
  }
  function knob(r,d,color,x,y,z) {
    add(new THREE.CylinderGeometry(r,r,d,20).rotateX(Math.PI/2),color,x,y,z);
  }
  draw(box,knob,add);
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

export function radioGeometry() {
  return buildGear((box,knob) => {
    const brass = 0xeeb55c, leather = 0x492516;
    box(.53,.31,.19,0x9e4622,0,.166,0,.032);
    box(.485,.26,.018,0xe3ba80,0,.163,.095,.009);
    box(.463,.241,.017,0x2c3933,0,.163,.105,.008);
    // Woven grille, backlit frequency strip, two concentric tuning knobs.
    box(.235,.209,.01,0x1c1817,-.095,.163,.116);
    for(let i=0;i<13;i++) box(.217,.007,.008,0xc4a06a,-.095,.067+i*.016,.123);
    for(let i=0;i<4;i++) box(.005,.202,.007,0x7a5437,-.182+i*.058,.163,.127);
    box(.166,.065,.01,brass,.126,.223,.12);
    for(let i=0;i<14;i++) box(.003,i%3?.011:.025,.005,leather,.055+i*.011,.21,.128);
    box(.006,.063,.005,0xc8421c,.11,.223,.131);
    for (const x of [.08,.171]) {
      knob(.039,.016,brass,x,.117,.122);
      knob(.031,.029,leather,x,.117,.143);
      box(.005,.019,.006,0xffdfa2,x,.13,.16);
    }
    for(const s of [-1,1]) {
      box(.055,.025,.13,leather,s*.179,.013,0);
      box(.018,.076,.034,leather,s*.161,.35,0);
    }
    box(.342,.026,.036,leather,0,.388,0,.009);
    box(.007,.337,.007,0xd9d8c2,.284,.468,-.05,0,-.38);
  });
}

export function shelfGeometry() {
  return buildGear(box => {
    // A low, slatted crate and three clothbound volumes with gilt bands.
    for(const x of [-.38,.38]) box(.063,.42,.51,0x77442c,x,.21,0);
    for(let i=0;i<3;i++) box(.78,.114,.045,0xac6a39,0,.075+.136*i,.25);
    box(.79,.046,.51,0x996036,0,.416,0);
    let y = .44;
    for(const [cover,w,h,x,z] of [[0x305858,.62,.106,-.023,.07],[0x8d3e2a,.55,.092,.034,.05],[0x314361,.52,.082,-.044,.069]]) {
      box(w-.019,h-.022,.36,0xe4cca0,x,y+h/2,z);
      for(const dy of [.006,h-.006]) box(w,.012,.395,cover,x,y+dy,z);
      box(w,h,.047,cover,x,y+h/2,z+.181,.012);
      for(const s of [-1,1]) for(const inset of [.05,.07])
        box(.007,h,.004,0xd9b164,x+s*(w/2-inset),y+h/2,z+.205);
      box(w*.28,.01,.004,0xe6c685,x,y+h/2,z+.206);
      y+=h;
    }
  });
}

// Dreadnought leaning against the near end of the map boulder. Keep the
// soundboard, binding and hardware in the same draw call as the sides.
export function guitarGeometry() {
  const guitar = buildGear((box, knob, add) => {
    const spruce = 0xe69b48, binding = 0xffdf9b, rosewood = 0x542414;
    const ebony = 0x291716, pearl = 0xffefcc, brass = 0xd5a055;
    const outline = new THREE.Shape();
    outline.moveTo(0, 0);
    // Trace the lower bout, waist and shoulder, then mirror the curves.
    const half = [
      [0,0, .155,0, .212,.057, .212,.151],
      [.212,.151, .212,.211, .145,.259, .145,.297],
      [.145,.297, .145,.333, .164,.35, .164,.39],
      [.164,.39, .164,.469, .108,.503, 0,.503],
    ];
    for (const [,,x,y,u,v,a,b] of half) outline.bezierCurveTo(x,y,u,v,a,b);
    for (const [a,b,u,v,x,y] of half.reverse()) outline.bezierCurveTo(-x,y,-u,v,-a,b);
    const sides = new THREE.ExtrudeGeometry(outline, {
      depth:.105, bevelThickness:.005, bevelSize:.004, bevelSegments:2, curveSegments:9,
    });
    add(sides,rosewood,0,0,-.055);
    for (const [scale,z,color] of [[1,.056,binding],[.983,.057,ebony],[.97,.058,spruce]]) {
      const face = new THREE.ShapeGeometry(outline,9).scale(scale,scale,1);
      add(face,color,0,.25*(1-scale),z);
    }
    // Rosette, soundhole, tortoiseshell guard and pin bridge.
    for (const [r,z,color] of [[.067,.059,rosewood],[.064,.06,pearl],[.061,.061,0x1e6058],
      [.057,.062,binding],[.054,.063,ebony],[.049,.064,0x100908]]) knob(r,.001,color,0,.306,z);
    const guard = new THREE.Shape();
    guard.moveTo(.055,.366);
    guard.bezierCurveTo(.134,.365,.151,.23,.083,.194);
    guard.bezierCurveTo(.042,.177,.02,.204,.034,.244);
    guard.bezierCurveTo(.09,.279,.077,.335,.055,.366);
    add(new THREE.ShapeGeometry(guard,8),0x6b2416,0,0,.061);
    box(.166,.036,.013,ebony,0,.146,.065,.005);
    box(.09,.006,.006,pearl,0,.154,.074,0,-.04);
    box(.055,.45,.045,rosewood,0,.683,.029,.008);
    box(.062,.48,.012,ebony,0,.621,.063);
    box(.059,.008,.013,pearl,0,.862,.067);
    for (let i=1; i<=19; i++) {
      const y=.86-.706*(1-2**(-i/12));
      box(.062,.002,.002,brass,0,y,.07);
      if ([3,5,7,9,12,15,17].includes(i)) {
        for (const x of i===12 ? [-.012,.012] : [0]) knob(.004,.001,pearl,x,y+.009,.07);
      }
    }
    box(.083,.159,.034,rosewood,0,.942,.048,.01);
    box(.019,.019,.003,binding,0,.99,.066,0,Math.PI/4);
    for (const sign of [-1,1]) for(let i=0;i<3;i++) {
      const y=.899+.033*i;
      box(.027,.006,.007,brass,sign*.046,y,.047);
      box(.013,.022,.014,pearl,sign*.059,y,.047,.004);
      knob(.006,.01,brass,sign*.023,y,.068);
    }
    for(let i=0;i<6;i++) {
      const x=(i-2.5)*.011;
      knob(.0036,.003,pearl,x,.139,.073);
      box(.0022-i*.00018,.73,.0018,0xc99862,x,.504,.076);
    }
  });
  guitar.scale(1.42,1.42,1.42).rotateZ(-.32).rotateX(-.38);
  guitar.computeBoundingBox();
  return guitar.translate(-.2,-guitar.boundingBox.min.y,0);
}
