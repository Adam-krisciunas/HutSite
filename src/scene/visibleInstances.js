import * as THREE from 'three';

// Three culls an InstancedMesh as a whole. A batch encircling camp always
// intersects the camera, even if most of its plants are behind the viewer.
// Keep the original slots for season changes and pack only visible ones
// into the existing GPU buffers. Use only for static, untransformed batches
// that do not participate in picking. Shadow casters retain every instance.
export class VisibleInstances {
  constructor(mesh, padding = 0) {
    this.mesh = mesh;
    mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    mesh.geometry.computeBoundingSphere();
    const sphere = mesh.geometry.boundingSphere.clone();
    sphere.radius += padding; // Allow for vertex shader movement in local space.
    this.bounds = Array.from({length:mesh.count}, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      return sphere.clone().applyMatrix4(matrix);
    });
    this.matrices = mesh.instanceMatrix.clone();
    this.indices = new Int32Array(mesh.count);
    this.refresh();
  }

  // Call after setting the full batch's colours or active count.
  refresh() {
    const mesh = this.mesh;
    this.total = mesh.count;
    this.colors = mesh.instanceColor?.clone();
    this.indices.fill(-1);
  }

  update(frustum) {
    const mesh = this.mesh;
    if (!mesh.visible) return;
    let count = 0, changed = false;
    for (let i = 0; i < this.total; i++) {
      if (!mesh.castShadow && !frustum.intersectsSphere(this.bounds[i])) continue;
      if (this.indices[count] !== i) {
        this.indices[count] = i;
        mesh.instanceMatrix.copyAt(count, this.matrices, i);
        if (this.colors) mesh.instanceColor.copyAt(count, this.colors, i);
        changed = true;
      }
      count++;
    }
    mesh.count = count;
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (this.colors) mesh.instanceColor.needsUpdate = true;
    }
  }
}
