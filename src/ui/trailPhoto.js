// A local override takes precedence over the owner's photo and the atlas cover.
async function storage(id, value) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('hutsite_trails', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('photos');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('photos', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('photos');
      const req = value === undefined ? store.get(id) : value ? store.put(value, id) : store.delete(id);
      tx.oncomplete = () => resolve(value === undefined ? req.result : value);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function prepare(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 20 * 1024 ** 2)
    throw Error('Choose a JPEG, PNG or WebP under 20 MB.');
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw Error('Could not read that photo. Try another file.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  try {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw Error('Unable to resize this photo.');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }
  // Re-encode just the pixels. GPS coordinates and other EXIF stay out of KV.
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .83));
  if (!blob || blob.size > 2 * 1024 ** 2) throw Error('Try a smaller photo.');
  return blob;
}

export function mountTrailPhoto(slot, hike) {
  slot.innerHTML = `
    <button type="button" data-expand aria-expanded="false" hidden><img class="pin-image" alt=""></button>
    <input hidden type="file" accept="image/jpeg,image/png,image/webp">
    <button class="btn-ghost" type="button" data-add disabled>Add photo</button>
    <button class="btn-ghost" type="button" data-remove hidden>Remove mine</button>
    <small role="status"></small>
    <details hidden>
      <summary>Owner publishing</summary>
      <p>Publishing replaces the public photo for everyone. Your local copy stays here.</p>
      <input type="password" autocomplete="off" placeholder="Owner key" aria-label="Trail photo owner key">
      <button class="btn-ghost" type="button" data-publish>Publish photo</button>
      <button class="btn-ghost" type="button" data-delete>Remove public photo</button>
    </details>`;
  const el = selector => slot.querySelector(selector);
  const input = el('[type=file]');
  const key = el('[type=password]');
  const expand = el('[data-expand]');
  const img = el('img');
  const add = el('[data-add]');
  const status = el('small');
  const path = '/api/trail-photo?id=' + encodeURIComponent(hike.id);
  const options = { mode: 'same-origin', redirect: 'error', cache: 'no-store' };
  let local, shared, busy = true, available = false;
  img.alt = hike.title;
  img.onerror = () => { expand.hidden = true; };
  expand.onclick = () => expand.setAttribute('aria-expanded', String(expand.getAttribute('aria-expanded') !== 'true'));

  function render(message) {
    const photo = local || shared;
    if (photo) {
      const reader = new FileReader();
      reader.onload = () => {
        if (photo === (local || shared)) img.src = reader.result;
      };
      reader.readAsDataURL(photo);
    } else if (slot.dataset.cover) img.src = slot.dataset.cover;
    expand.hidden = !photo && !slot.dataset.cover;
    el('[data-remove]').hidden = !local;
    el('[data-delete]').hidden = !shared;
    el('[data-publish]').hidden = !local;
    el('details').hidden = !available || (!local && !shared);
    add.textContent = local ? 'Replace photo' : 'Add photo';
    status.textContent = message || (local ? 'Your copy is saved in this browser.' : 'Photos you add stay in this browser.');
  }

  function lock(value) {
    busy = value;
    slot.querySelectorAll('.btn-ghost').forEach(button => { button.disabled = value; });
  }

  storage(hike.id).then(value => {
    local = value;
    lock(false);
    render();
  }).catch(() => {
    render('Enable browser storage to save photos.');
  });

  fetch(path, { ...options, signal: AbortSignal.timeout?.(12000) }).then(async response => {
    if (!response.ok || !slot.isConnected) return;
    if (response.headers.get('Content-Type') === 'image/jpeg') shared = await response.blob();
    available = response.headers.get('X-Trail-Publishing') === 'on';
    render(status.textContent);
  }).catch(() => { /* Offline and static builds still support local photos. */ });

  add.onclick = () => input.click();
  async function save(file) {
    if (busy) return;
    lock(true);
    try {
      const blob = file ? await prepare(file) : null;
      local = await storage(hike.id, blob);
      expand.setAttribute('aria-expanded','false');
      render();
    } catch (error) {
      status.textContent = error instanceof DOMException ? 'Unable to save. Check browser storage.' : error.message;
    } finally {
      lock(false);
    }
  }
  input.onchange = () => {
    if (input.files[0]) save(input.files[0]);
    input.value = '';
  };
  el('[data-remove]').onclick = () => save(null);

  async function publish(remove) {
    if (busy || !available) return;
    if (!key.value) return key.focus();
    if (!confirm(remove ? 'Remove this hike’s public photo?' : 'Make this photo public on the trail map?')) return;
    lock(true);
    try {
      const request = fetch(path, {
        ...options, signal: AbortSignal.timeout?.(30000), method: remove ? 'DELETE' : 'PUT',
        headers: { 'X-Admin-Key': key.value }, body: remove ? null : local,
      });
      key.value = '';
      const response = await request;
      if (response.status === 401) return render('Check the owner key and try again.');
      if (response.status !== 204) throw Error();
      shared = remove ? null : local;
      render(remove ? 'Public photo removed.' : 'Photo published. It may take a minute to appear.');
    } catch {
      render('Could not update the public map. Try again later.');
    } finally {
      lock(false);
    }
  }
  el('[data-publish]').onclick = () => publish(false);
  el('[data-delete]').onclick = () => publish(true);
}
