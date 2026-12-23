import { VisibleInstances } from './visibleInstances.js';
import * as THREE from 'three';

// A single instanced draw for each kind of detail. The same trees, flower
// patches and leaf litter stay in place across lighting and season changes.
const foliage = {
  Spring: [0x91c54a, 0xb3d972, 0x70b348, 0x75ae42],
  Summer: [0x477b32, 0x698d2c, 0x397946, 0x498935],
  Autumn: [0xffbd29, 0xdd5421, 0xf99616, 0xe96c15],
};
const blooms = {
  Spring: [0xa891ff, 0xf7f5ff, 0xff88ac, 0x8b94ff],
  Summer: [0xffba16, 0xffe060, 0xff8213, 0xffea9b],
};

function triangles(vertices, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// A cluster of folded blades, with different pitches to catch the morning sun.
function spray(random) {
  const vertices = [];
  for (let i = 0; i < 30; i++) {
    const angle = i * 2.4;
    const r = Math.sqrt(random()) * .58;
    const tip = new THREE.Vector3(r*Math.cos(angle), (random()-.5)*.66, r*Math.sin(angle));
    const orientation = new THREE.Euler(random()*2-.6, random()*6.28, random()*1.4-.7);
    for (const point of [[0,0,-.16],[-.105,0,.025],[0,.04,.19],[0,0,-.16],[0,.04,.19],[.105,0,.025]]) {
      const v = new THREE.Vector3(...point).applyEuler(orientation).add(tip);
      vertices.push(v.x,v.y,v.z);
    }
  }
  return triangles(vertices);
}

// Daisies face slightly outwards, with a tucked pair of green stem leaves.
function flower() {
  const vertices = [], colors = [];
  function tri(a,b,c,shade) {
    vertices.push(...a,...b,...c);
    for (let i=0;i<3;i++) colors.push(...shade);
  }
  const green = [.04,.38,.045];
  tri([-.01,-.02,0],[.01,-.02,0],[.02,.31,0],green);
  for (const side of [-1,1]) tri([0,.10,0],[side*.135,.21,.04],[side*.072,.125,0],green);
  const center = [.02,.30,0];
  const edge = (a,r,h) => [.02+r*Math.cos(a),.30+h+r*Math.sin(a)*.6,-r*Math.sin(a)*.8];
  for (let i=0; i<8; i++) {
    const a = i*Math.PI/4;
    const end = edge(a,.082,.024);
    const left = edge(a-.38,.052,.01), right = edge(a+.38,.052,.01);
    tri(center,left,end,[1,1,1]);
    tri(center,end,right,[.78,.81,.88]);
    tri([.02,.311,.009],edge(a,.025,.005),edge(a+Math.PI/4,.025,.005),[1,.54,.025]);
  }
  return triangles(vertices,colors);
}

export class SeasonalDetails {
  constructor(group, height, random) {
    this.meshes = [];
    const batch = (name, g, count, options = {}) => {
      const mat = new THREE.MeshLambertMaterial({side:THREE.DoubleSide, ...options});
      const mesh = new THREE.InstancedMesh(g, mat, count);
      mesh.name = name;
      mesh.receiveShadow = true;
      group.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    };
    // Stagger the aspens between wildlife alcoves. Keep the centre of
    // the pass open for the mountain, the sun and the northern lights.
    const groves = [
      [-4.45,-7.85],[-6.6,-8.7],[-8.7,-6.7],[5.24,-7],[6.55,-7.25],[9.45,-8.2],
      [-7.8,-12.8],[-10,-14],[-6.4,-15],[8.1,-13.2],[10,-14],[6.8,-15.6],
      [-14,-5],[-15,-2],[15,-6],[15,-3],[-14,6],[-15,8],[15,5],[14,7],
      [-7,14],[-5,15],[3,15],[5,15],[8,13],
    ];
    const branches = 16;
    const trunk = new THREE.CylinderGeometry(.016,.084,1,5,2,true);
    const bark = [];
    for (let i=0; i<trunk.attributes.position.count; i++) {
      const y = trunk.attributes.position.getY(i)+.5;
      const v = (.32+.58*y) * (i%7 === 3 ? .72 : 1);
      bark.push(v,v,v);
    }
    trunk.setAttribute('color',new THREE.Float32BufferAttribute(bark,3));
    const stems = batch('aspen-grove',trunk,groves.length*(1+branches),{vertexColors:true});
    this.crowns = batch('aspen-leaves',spray(random),groves.length*branches*2);
    const obj = new THREE.Object3D(), color = new THREE.Color();
    const stamp = (mesh,i) => {
      obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
    };
    const up = new THREE.Vector3(0,1,0);
    groves.forEach(([x,z], i) => {
      const y = height(x,z) - .12;
      const h = Math.hypot(x,z)<12.6 ? 3.34+random()*1.08 : 4.1+random()*2.25;
      obj.position.set(x,y+h/2,z);
      obj.scale.set(1,h,1);
      obj.rotation.set(0,0,0);
      stamp(stems,i);
      stems.setColorAt(i,color.setHex(0xc6b696));
      for (let j=0; j<branches; j++) {
        const idx = i*branches+j;
        const a = i + 2.4*j;
        const t = j/branches;
        const reach = (.78 + random()*.66)*(1-.8*t*t);
        const limb = new THREE.Vector3(Math.cos(a)*reach,.45+random()*.4,Math.sin(a)*reach);
        const base = new THREE.Vector3(x,y+h*(.36+.62*t),z);
        obj.position.copy(base).addScaledVector(limb,.5);
        obj.scale.set(.29,limb.length(),.29);
        obj.quaternion.setFromUnitVectors(up,limb.clone().normalize());
        stamp(stems,groves.length+idx);
        stems.setColorAt(groves.length+idx,color.setHex(0x756044));
        for (let k=0; k<2; k++) {
          obj.position.copy(base).addScaledVector(limb,1-.54*k);
          obj.rotation.set(random()-.5,random()*6.28,random()-.5);
          obj.scale.setScalar(.83+random()*.59);
          stamp(this.crowns,idx*2+k);
        }
      }
    });

    this.flowers = batch('meadow-flowers',flower(),420,{vertexColors:true});
    let count = 0;
    for (let patch=0; patch<42; patch++) {
      const a = patch*2.4;
      const r = 4.45+random()*4.6;
      const x = Math.cos(a)*r, z = Math.sin(a)*r;
      for (let j=0; j<10; j++) {
        const px = x+(random()-.5)*1.65, pz = z+(random()-.5)*1.44;
        if (Math.hypot(px+3.6,pz+2.2)<1.95 || Math.hypot(px-3.3,pz+1.25)<1.48) continue;
        obj.position.set(px,height(px,pz)-.018,pz);
        obj.rotation.set(0,random()*6.28,random()*.6-.3);
        obj.scale.setScalar(.58+random()*.81);
        stamp(this.flowers,count++);
      }
    }
    this.flowerCount = count;
    this.flowers.count = count;
    this.litter = batch('fallen-leaves',triangles([
      0,0,-.092, -.046,.006,.01, 0,.013,.083, 0,0,-.092, 0,.013,.083, .046,.009,.01,
    ]),720);
    for (let i=0; i<this.litter.count; i++) {
      const a = random()*Math.PI*2, r = 1.16+random()*7.8;
      const x = Math.sin(a)*r, z = Math.cos(a)*r;
      obj.position.set(x,height(x,z)+.009,z);
      obj.rotation.set(0,random()*6.28,0);
      obj.scale.setScalar(.56+random()*.94);
      stamp(this.litter,i);
      this.litter.setColorAt(i,color.setHex(foliage.Autumn[i%4]).multiplyScalar(.16+random()*.47));
    }
    this.drift = batch('falling-leaves',this.litter.geometry,52);
    this.drift.frustumCulled = false;
    this.seeds = Array.from({length:this.drift.count},(_,i)=>{
      this.drift.setColorAt(i,color.setHex(foliage.Autumn[i%4]));
      const a = random()*6.28, r = 4.4+random()*6;
      return [Math.cos(a)*r,Math.sin(a)*r,random()*6,random()*.4+.43];
    });
    this.leaf = obj;
    this.view = new THREE.Matrix4();
    this.previousView = new THREE.Matrix4();
    this.frustum = new THREE.Frustum();
    this.staticBatches = [stems, this.litter, this.crowns, this.flowers].map(mesh => new VisibleInstances(mesh));
  }

  setSeason(season) {
    this.litter.visible = season === 'Autumn';
    this.drift.visible = false;
    this.crowns.count = this.crowns.instanceMatrix.count;
    this.crowns.visible = season !== 'Winter';
    this.flowers.visible = !!blooms[season];
    this.flowers.count = season === 'Summer' ? Math.floor(this.flowerCount*.58) : this.flowerCount;
    const color = new THREE.Color();
    for (const [mesh,palette,n] of [[this.crowns,foliage[season],32],[this.flowers,blooms[season],10]]) {
      if (!palette) continue;
      for (let i=0;i<mesh.count;i++) {
        const tint = palette[Math.floor(i/n)%palette.length];
        mesh.setColorAt(i,color.setHex(tint).multiplyScalar(.82+.23*Math.sin(i*13.4)));
      }
      mesh.instanceColor.needsUpdate = true;
      this.staticBatches.find(batch => batch.mesh === mesh).refresh();
    }
    this.viewDirty = true;
  }

  update(time, wind, eco, camera) {
    if (camera) {
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (this.viewDirty || !this.previousView.equals(this.view)) {
        this.frustum.setFromProjectionMatrix(this.view);
        for (const batch of this.staticBatches) batch.update(this.frustum);
        this.previousView.copy(this.view);
        this.viewDirty = false;
      }
    }
    this.drift.visible = this.litter.visible && wind > 0;
    if (!this.drift.visible) return;
    const mesh = this.drift, obj = this.leaf;
    mesh.count = eco ? 26 : 52;
    for (let i=0;i<mesh.count;i++) {
      const [x,z,phase,speed] = this.seeds[i];
      const t = phase + time*speed;
      const y = 5.6 - t%5.6;
      obj.position.set(x+Math.sin(t*2)+wind*.64,y,z+.58*Math.cos(t*1.6));
      obj.rotation.set(t*2.6,t*1.5,t*1.9);
      obj.scale.setScalar(Math.min(1,y*3,(5.6-y)*2));
      obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    const geometries = new Set();
    for (const mesh of this.meshes) {
      mesh.dispose();
      mesh.material.dispose();
      geometries.add(mesh.geometry);
    }
    for (const geometry of geometries) geometry.dispose();
  }
}
