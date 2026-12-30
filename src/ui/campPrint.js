// Only what was visible in the 3D scene goes on the print. Never include
// a visitor's chart location, a browser URL, or text from the panels.
export function bearing(yaw) {
  const deg = (Math.round(yaw) % 360 + 360) % 360;
  const point = ['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45) % 8];
  return String(deg).padStart(3, '0') + '° ' + point;
}

function crest(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size/56, size/56);
  ctx.strokeStyle = ctx.fillStyle = '#ac4e2f';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const path of document.querySelectorAll('.camp-mark path')) {
    const mark = new Path2D(path.getAttribute('d'));
    if (path.hasAttribute('fill')) ctx.fill(mark);
    ctx.stroke(mark);
  }
  ctx.restore();
}

export function drawPrint(canvas, shot, scene, framed) {
  const w = shot.width, h = shot.height;
  const edge = framed ? Math.round(w * (w < h ? .043 : .028)) : 0;
  const footer = Math.round(edge*4.55);
  canvas.width = w + 2*edge;
  canvas.height = h + edge + footer;
  const ctx = canvas.getContext('2d', { alpha:false });
  if (framed) {
    const paper = ctx.createLinearGradient(0, 0, w, h);
    paper.addColorStop(0, '#fffae9');
    paper.addColorStop(.65, '#efe4cc');
    paper.addColorStop(1, '#fff7e3');
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const top = h+edge;
    const seal = edge*2.9;
    crest(ctx, edge, top + edge, seal);
    const start = edge*4.6;
    ctx.fillStyle = '#15332f';
    ctx.font = '500 ' + edge*1.49 + 'px Newsreader, Georgia, serif';
    ctx.fillText(scene.title, start, top + edge*2.26, w - start - edge*3.6);
    ctx.fillStyle = '#91472c';
    ctx.font = '600 ' + edge*.56 + 'px "DM Sans", sans-serif';
    ctx.fillText([scene.season, scene.light, scene.weather].join('   /   ').toUpperCase(),
      start, top+edge*3.33, w - start - edge*3.6);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#243f39';
    ctx.font = '500 ' + edge*.72 + 'px monospace';
    ctx.fillText(bearing(scene.yaw), edge + w, top+edge*2.75);
  }
  ctx.drawImage(shot, edge, edge);
}
