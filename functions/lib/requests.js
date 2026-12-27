// Requests from scripts and command-line clients may have no Origin.
// Browser writes must come from this deployment, including on preview URLs.
export function isCrossOrigin(request) {
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  return (origin !== null && origin !== new URL(request.url).origin) ||
    site === 'cross-site' || site === 'same-site';
}

// Content-Length can be absent. Enforce the byte budget while reading too.
export async function readLimited(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let used = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) return bytes.slice(0, used);
      if (value.byteLength > limit - used) {
        await reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, used);
      used += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}
