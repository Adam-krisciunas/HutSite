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
  draw(box,knob);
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
