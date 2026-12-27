// A tiny painted soundboard. Only the light between the two layers moves.
function paint(width, height) {
  const scale = height / 100;
  const w = width / scale;
  function layer() {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    return ctx;
  }
  // Keep the same skyline when the keyboard is reopened or rotated.
  let seed = 821;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const sky = layer(), land = layer();
  const dusk = sky.createLinearGradient(0, 0, 0, 84);
  for (const [y, color] of [[0,'#07142e'],[.5,'#213f70'],[.82,'#89789e'],[1,'#ffc688']])
    dusk.addColorStop(y, color);
  sky.fillStyle = dusk;
  sky.fillRect(0, 0, w, 100);
  for (let i = 0; i < 150; i++) {
    sky.fillStyle = i % 6 ? '#d4f1ff88' : '#fff8e1';
    sky.beginPath();
    sky.arc(random()*w, random()*66, .2 + random()**4 * .85, 0, Math.PI*2);
    sky.fill();
  }
  const moon = w*.76;
  sky.fillStyle = '#fff1c7';
  sky.shadowBlur = 11*scale;
  sky.shadowColor = '#ffdd94';
  sky.beginPath();
  sky.arc(moon, 26, 8, .3, Math.PI*1.42);
  sky.bezierCurveTo(moon-5, 25, moon+1, 31, moon+7.65, 28.36);
  sky.fill();

  function shape(color, points) {
    land.fillStyle = color;
    land.beginPath();
    for (const [x,y] of points) land.lineTo(x,y);
    land.fill();
  }
  // Distant peaks and a snow-streaked face above the inlet.
  const ridge = [[0,82]];
  for (let x = 0; x < w+2; x+=2)
    ridge.push([x, 59 + 8*Math.sin(x*.041) + 3*Math.cos(x*.13) + 4*random()]);
  shape('#4d527b', [...ridge, [w,82]]);
  land.save();
  land.translate(.36*w, 0);
  shape('#293958', [[-110,82],[-53,60],[-41,59],[-28,50],[-23,51],[-7,37],[0,34],
    [8,40],[13,41],[35,57],[40,55],[57,65],[67,64],[112,82]]);
  shape('#c0bcda', [[-36,56],[-28,50],[-23,51],[-7,37],[0,34],[8,40],[13,41],[24,49],
    [10,44],[12,48],[2,40],[-2,43],[-12,55],[-9,47],[-25,58],[-20,54],[-26,53]]);
  shape('#797da6', [[-3,40],[-15,47],[-25,55],[-18,52],[-21,59]]);
  land.restore();

  function pine(x, y, h, color) {
    land.fillStyle = color;
    land.fillRect(x-h*.016, y-h, h*.032, h);
    for (let j=1; j<=6; j++) {
      const r = h*j*.032;
      const base = y - h*(1-j*.15);
      shape(color, [[x-r,base],[x,base-h*j*.066],[x+r,base],[x,base-r*.28]]);
    }
  }
  for (const side of [0,1]) {
    land.save();
    if (side) { land.translate(w,0); land.scale(-1,1); }
    for (const [end,top,color] of [[side ? .45 : .51,61,'#20324e'],[side ? .31 : .35,51,'#12273b']]) {
      const edge = x => top+(82-top)*(x/(end*w))**.7;
      for (let x=0; x<end*w; x+=1.3) {
        const y = edge(x);
        land.fillStyle = color;
        land.fillRect(x,y,2,82-y);
        pine(x,y+1, (4+random()*15)*(1-x/(end*w)),color);
      }
    }
    land.restore();
  }
  // A sliver of reflected sky, with wind breaking up the water.
  land.save();
  land.translate(0,164);
  land.scale(1,-1);
  land.globalAlpha = .88;
  land.drawImage(land.canvas,0,0,w,100);
  land.restore();
  land.fillStyle = '#1531546b';
  land.fillRect(0,82,w,18);
  for (let i=0; i<90; i++) {
    land.fillStyle = i%4 ? '#9bc8ea44' : '#ffc18788';
    land.fillRect(w*(.3+random()*.44),82+random()*18,random()*12,.6);
  }
  const ink = '#071926';
  shape(ink, [[0,72],[w*.11,83],[w*.26,84],[w*.43,96],[w*.62,100],[0,100]]);
  shape(ink, [[w,71],[w*.82,86],[w*.74,88],[w*.63,100],[w,100]]);
  for (const x of [.01,.05,.1,.13,.25,.8,.87,.94,.99])
    pine(x*w,90, (15+random()*56) * (1-Math.min(x,1-x)*2),ink);
  const tent = .18*w;
  land.shadowColor = '#ff9134b0';
  land.shadowBlur = 9*scale;
  shape('#ffb456', [[tent-12,86],[tent-3,72],[tent+6,86]]);
  shape('#d46d34', [[tent-3,72],[tent+10,75],[tent+19,85],[tent+6,86]]);
  land.shadowBlur = 0;
  shape('#fff2a3', [[tent-7,86],[tent-3,76],[tent+1,86]]);
  return { sky:sky.canvas, land:land.canvas };
}

export function pianoSky(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !window.ResizeObserver) {
    canvas.hidden = true;
    return;
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const lights = new Map();
  let layers, frame, last = 0;
  // Mix notes before painting so a whole-keyboard slide costs at most one
  // pass across the sky, and chords don't wash the colors out to white.
  const levels = new Float32Array(320);
  const ribbon = document.createElement('canvas');
  ribbon.width = 1;
  ribbon.height = 100;
  const brush = ribbon.getContext('2d');
  const gradient = brush.createLinearGradient(0,0,0,100);
  for (const [stop,color] of [[0,'#8842df00'],[.28,'#8748df85'],[.6,'#0aa09c'],
    [.83,'#47f582'],[.88,'#0c9c58'],[1,'#10917700']]) gradient.addColorStop(stop,color);
  brush.fillStyle = gradient;
  brush.fillRect(0,0,1,100);

  function curtain(time) {
    const step = Math.ceil(canvas.width / levels.length);
    const count = canvas.width / step;
    const radius = count*.2;
    levels.fill(0);
    for (const [key, light] of lights) {
      const age = Math.max(0, time-light.start)/1000;
      if (age >= 3 && !still.matches) {
        lights.delete(key);
        continue;
      }
      const strength = still.matches ? 1 : Math.min(1,age*7) * (1-age/3)**2;
      const center = light.x * count;
      for (let i = Math.max(0, Math.ceil(center-radius)); i < Math.min(count,center+radius); i++) {
        const u = (i-center)/radius;
        levels[i] += strength * (1-u*u)**2;
      }
    }

    const t = still.matches ? 0 : time*.001;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i=0; i<count; i++) {
      if (!levels[i]) continue;
      const a = i/count*19;
      const y = .46 + .075*Math.sin(a+t) + .044*Math.sin(2.4*a-t) + .02*Math.cos(4*a+t);
      const glow = Math.min(1,levels[i]) * (.77 + .16*Math.sin(a*13+t) + .07*Math.sin(a*35));
      ctx.globalAlpha = glow;
      ctx.drawImage(ribbon, i*step, (y-.62)*canvas.height, step, canvas.height*.74);
    }
    ctx.restore();
  }

  function draw(time) {
    frame = 0;
    if (!layers) return;
    if (time - last < 32 && !still.matches && lights.size) {
      frame = requestAnimationFrame(draw);
      return;
    }
    last = time;
    ctx.drawImage(layers.sky,0,0);
    if (lights.size) curtain(time);
    if (lights.size && !still.matches) frame = requestAnimationFrame(draw);
    ctx.drawImage(layers.land,0,0);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    last = 0;
    draw(performance.now());
  }
  new ResizeObserver(([{contentRect:rect}]) => {
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(2, devicePixelRatio);
    const width = Math.round(rect.width*ratio), height = Math.round(rect.height*ratio);
    if (layers && width === canvas.width && height === canvas.height) return;
    canvas.width = width;
    canvas.height = height;
    layers = paint(width,height);
    refresh();
  }).observe(canvas);

  function reset() {
    if (!lights.size) return;
    lights.clear();
    refresh();
  }
  still.addEventListener('change', () => {
    for (const key of lights.keys()) if (!key.classList.contains('pressed')) lights.delete(key);
    refresh();
  });
  return {
    strike(key, x) {
      lights.set(key, { x, start:performance.now() });
      if (still.matches) refresh();
      else if (!frame) frame = requestAnimationFrame(draw);
    },
    release(key) {
      if (still.matches && lights.delete(key)) refresh();
    },
    reset,
  };
}
