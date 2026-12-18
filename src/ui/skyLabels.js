import { Vector3 } from 'three';

const point = new Vector3();
const gap = 16;
const minReveal = 0.09;

// Only the part of the figure in the camera's field of view needs a caption.
function visibleBounds(stars, camera, width, height) {
  let visible = false;
  let left = width, right = 0, top = height, bottom = 0;
  for (const star of stars) {
    point.copy(star).add(camera.position).project(camera);
    if (Math.abs(point.z) > 1) continue;
    if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) visible = true;
    // Include the lines leading to stars just beyond the edge of the screen.
    const x = Math.max(0, Math.min(width, (point.x + 1) * width / 2));
    const y = Math.max(0, Math.min(height, (1 - point.y) * height / 2));
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return visible ? { left, right, top, bottom } : null;
}

function overlaps(a, b) {
  return a.left < b.right + 6 && a.right > b.left - 6 &&
    a.top < b.bottom + 6 && a.bottom > b.top - 6;
}

function place(bounds, width, height, viewport, occupied) {
  const { left, right, top, bottom } = bounds;
  const cx = (left + right - width) / 2;
  const cy = (top + bottom - height) / 2;
  const candidates = [
    [cx, top - height - gap],
    [right + gap, cy],
    [left - width - gap, cy],
    [cx, bottom + gap],
  ];
  let fallback;
  for (const [x, y] of candidates) {
    const px = Math.round(Math.max(viewport.left, Math.min(x, viewport.right - width)));
    const py = Math.round(Math.max(viewport.top, Math.min(y, viewport.bottom - height)));
    const box = { left: px, top: py, right: px + width, bottom: py + height };
    if (occupied.some(other => overlaps(box, other))) continue;
    if (!overlaps(box, bounds)) return box;
    // A zoomed-in figure can fill the screen. Prefer its upper edge.
    fallback ??= box;
  }
  return fallback;
}

export class SkyLabels {
  constructor(layer) {
    this.layer = layer;
    this.toggle = document.getElementById('menu-toggle');
    this.reticle = document.getElementById('uv-reticle');
  }

  update(constellations, camera) {
    // Changing the observer rebuilds the sky, including the above-horizon stars.
    if (constellations !== this.constellations) {
      this.constellations = constellations;
      this.layer.replaceChildren();
      this.labels = constellations.map(({ id, name, subtitle }) => {
        const el = document.createElement('div');
        el.className = 'sky-label';
        el.dataset.constellation = id;
        el.hidden = true;
        const sub = document.createElement('span');
        sub.textContent = subtitle;
        el.append(name, sub);
        this.layer.append(el);
        return el;
      });
    }

    if (!this.showing && !constellations.some(c => c.reveal > minReveal)) return;
    this.showing = false;
    let viewport;
    const occupied = [];
    for (const [i, { reveal, starVectors }] of constellations.entries()) {
      const el = this.labels[i];
      const bounds = reveal > minReveal && visibleBounds(starVectors, camera, innerWidth, innerHeight);
      if (!bounds) {
        if (!el.hidden) el.hidden = true;
        continue;
      }
      if (!viewport) {
        viewport = this.layer.getBoundingClientRect();
        occupied.push(this.toggle.getBoundingClientRect());
        if (!this.reticle.hidden) occupied.push(this.reticle.getBoundingClientRect());
      }
      if (el.hidden) el.hidden = false;
      const box = place(bounds, el.offsetWidth, el.offsetHeight, viewport, occupied);
      if (!box) {
        el.hidden = true;
        continue;
      }
      this.showing = true;
      occupied.push(box);
      el.style.transform = `translate(${box.left - viewport.left}px, ${box.top - viewport.top}px)`;
      el.style.opacity = Math.min(1, reveal * 4);
    }
  }
}
