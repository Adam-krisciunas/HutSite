// Offline authoring tool. See assets/models/README.md for setup.
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, weld, join, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { fileURLToPath } from 'node:url';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const path = relative => fileURLToPath(new URL(relative, import.meta.url));
const names = ['dark-angels-veteran', 'custodes-guardian', 'fox', 'lion', 'tapir', 'deer', 'pug'];

// Bake the miniature's palette into vertex colours so each camp model
// can render as a single primitive with one shared surface finish.
function bakePalette(doc) {
  const cast = doc.createMaterial('Polychrome').setMetallicFactor(0.16).setRoughnessFactor(0.52);
  for (const prim of doc.getRoot().listMeshes()[0].listPrimitives()) {
    const mat = prim.getMaterial();
    const tint = mat.getBaseColorFactor(), emission = mat.getEmissiveFactor();
    const gain = 1.09 + 0.51 * mat.getMetallicFactor();
    const attr = prim.getAttribute('COLOR_0');
    const color = [], colors = attr.clone();
    for (let i = 0; i < attr.getCount(); i++) {
      attr.getElement(i, color);
      for (let k = 0; k < 3; k++) {
        color[k] = Math.min(1, color[k] * (tint[k] + emission[k]) * gain);
      }
      colors.setElement(i, color);
    }
    prim.setAttribute('COLOR_0', colors);
    prim.setMaterial(cast);
  }
}

async function readModel(source, name) {
  const doc = await io.read(source);
  if (name === 'pug') {
    const coat = doc.createMaterial('Fawn').setMetallicFactor(0).setRoughnessFactor(.82);
    doc.getRoot().listMeshes()[0].listPrimitives()[0].setMaterial(coat);
  }
  return doc;
}

const requested = process.argv.slice(2);
for (const name of names) {
  if (requested.length && !requested.includes(name)) continue;
  const source = path('./raw/' + name + '.glb');
  const display = await readModel(source, name);
  await display.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 15 }));
  await io.write(path('../../public/models/' + name + '.glb'), display);

  const camp = await readModel(source, name);
  if (name === 'pug') {
    const mesh = camp.getRoot().listMeshes()[0];
    const prim = mesh.listPrimitives()[0];
    const targetNames = ['listen', 'yawn', 'sleep'];
    for (const pose of targetNames) {
      const bytes = await readFile(path('./raw/pug-' + pose + '.bin'));
      const deltas = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
      const position = prim.getAttribute('POSITION');
      if (deltas.length !== position.getCount() * 3) throw Error('Rebuild pug pose data');
      const attr = camp.createAccessor().setType('VEC3').setBuffer(position.getBuffer()).setArray(deltas);
      prim.addTarget(camp.createPrimitiveTarget(pose).setAttribute('POSITION', attr));
    }
    mesh.setWeights([0, 0, 0]);
  }
  const figurine = name.includes('-');
  if (figurine) bakePalette(camp);
  await camp.transform(
    join(), weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: figurine ? 0.207 : 0.27, error: 0.009 }),
    prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' })
  );
  await io.write(path('../../public/models/' + name + '-camp.glb'), camp);
}
