import * as THREE from 'three';

// The curtains follow the northern horizon. Noise sampled along the arc
// breaks each band into luminous folds without adding another sky mesh.
export const weatherShader = /* glsl */`
  uniform float uCurtain, uOvercast, uFlash, uClock;
  vec3 weatherSky(vec3 sky, vec3 dir, float h) {
    float t = uClock * .085;
    if (uCurtain > .001 && dir.z < 0. && h > .015) {
      float arc = atan(dir.x, -dir.z);
      float az = arc * 4.;
      float mask = smoothstep(.0,.5,-dir.z)*smoothstep(.015,.09,h);
      for (int i=0; i<2; i++) {
        float x = az + float(i)*3.7 + .26*sin(t+az*1.8);
        float foot = .205 + .12*float(i) + .061*sin(x*1.5+t)
          + .032*sin(3.8*x-t) + .026*cloudNoise(vec2(x*6., t));
        float y = h-foot;
        float ray = cloudNoise(vec2(x*22.-t, t*.7));
        float veil = .4 + .6*cloudNoise(vec2(5.*x+t,t));
        float light = smoothstep(-.018,.012,y)*exp(-max(0.,y)*(10.-3.*ray));
        vec3 tint = mix(vec3(.065,.89,.59),vec3(.53,.25,.94),smoothstep(.02,.17,y));
        sky += uCurtain*mask*veil*light*tint*(.44+.6*ray)*(1.-.43*float(i));
      }
    }
    if (uOvercast > .001) {
      float clouds = cloudNoise(dir.xz*3./(.22+h)+t*.21);
      vec3 shade = uDay ? vec3(.54,.64,.70) : vec3(.073,.106,.18);
      sky = mix(sky, shade*(1.13-.36*h+.23*clouds),uOvercast);
    }
    return sky + vec3(.55,.68,1.)*uFlash*pow(max(0.,-dir.z),5.);
  }
`;

export const conditions = ['Auto', 'Clear', 'Rain', 'Mist', 'Snow'];
const fronts = {
  Spring: ['Clear','Mist','Rain','Mist','Clear','Rain','Clear','Clear'],
  Summer: ['Clear','Mist','Rain','Clear','Clear','Clear','Rain','Clear'],
  Autumn: ['Clear','Mist','Rain','Mist','Clear','Clear','Mist','Clear'],
  Winter: ['Clear','Mist','Snow','Clear','Snow','Mist','Clear','Clear'],
};

export class Weather {
  constructor(scene, season = 'Spring') {
    this.season = season;
    this.mode = 'Auto';
    this.current = 'Clear';
    this.aurora = 'Auto';
    this.rain = this.snow = this.mist = this.curtain = 0;
    this.clock = 0;
    this.wind = 0;
    this.flash = 0;
    this.nextFlash = 18;
    this.seed = Math.floor(Math.random()*fronts[season].length);
    // One batch per precipitation type. The GPU wraps particles across a
    // camera-centred volume so panning doesn't drag the weather with it.
    this.rainMesh = makePrecipitation(false);
    this.snowMesh = makePrecipitation(true);
    scene.add(this.rainMesh, this.snowMesh);
  }

  update(dt, reduced, day, sky, manager) {
    if (!reduced) this.clock += dt;
    const t = this.clock;
    const index = Math.floor(t / 70);
    const cycle = fronts[this.season];
    this.current = this.mode === 'Auto'
      ? (index ? cycle[(this.seed + index) % cycle.length] : 'Clear') : this.mode;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 1.55);
    const approach = (prev, on) => prev + (Number(on) - prev) * k;
    this.rain = approach(this.rain, this.current === 'Rain');
    this.snow = approach(this.snow, this.current === 'Snow');
    this.mist = approach(this.mist, this.current === 'Mist');
    const rare = !reduced && this.current === 'Clear' && (index+this.seed)%8 === 0 && t%70 < 45;
    this.curtain = day ? 0 : approach(this.curtain, this.aurora === 'On' || (this.aurora === 'Auto' && rare));
    this.wind = reduced ? 0 : (.32 + .66*this.rain + .24*this.snow) *
      (.7 + .34*Math.sin(t*.87) + .14*Math.cos(t*2.47));
    if (this.rain < .5) this.nextFlash = t + 13;
    if (t > this.nextFlash + 2) this.nextFlash = t + 24 + Math.random()*28;
    this.flash = reduced ? 0 : this.rain * .34 * Math.exp(-(((t-this.nextFlash)/.34)**2));
    const overcast = .8*this.rain + .62*this.snow + .42*this.mist;
    sky.setWeather(this, overcast);
    manager.setWeather(this, overcast);
    for (const mesh of [this.rainMesh, this.snowMesh]) {
      const snow = mesh === this.snowMesh;
      const amount = snow ? this.snow : this.rain;
      mesh.visible = amount > .005;
      if (!mesh.visible) continue;
      const u = mesh.material.uniforms;
      u.time.value = reduced ? 0 : t;
      u.wind.value = this.wind;
      u.strength.value = amount * (day ? .85 : .63);
      mesh.geometry.setDrawRange(0, Math.floor(mesh.geometry.attributes.position.count /
        (manager.getQuality() === 'eco' ? 2 : 1)));
    }
  }

  dispose() {
    for (const mesh of [this.snowMesh, this.rainMesh]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

function makePrecipitation(snow) {
  const count = snow ? 1800 : 2300;
  const coords = new Float32Array(count * (snow ? 3 : 6));
  for (let i = 0; i < count; i++) {
    const j = i*(snow ? 3 : 6);
    coords[j] = Math.random()*24;
    coords[j+1] = .01 + Math.random()*11;
    coords[j+2] = Math.random()*24;
    if (!snow) coords.set([coords[j], -coords[j+1], coords[j+2]], j+3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(coords,3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {time:{value:0},strength:{value:0},wind:{value:0}},
    defines: snow ? {FLAKE:1} : {},
    vertexShader: `
      uniform float time, wind;
      varying float fade;
      void main(){
        vec3 p = abs(position);
        float seed = fract(p.z*53.24);
        #ifdef FLAKE
          p.x += time*.42 + sin(p.z+time*1.2)*.4;
          p.y = mod(p.y - time*(.51+seed*.58),11.);
          p.z += .28*sin(time*.72+p.x);
        #else
          p.x += time*1.32;
          p.y = mod(p.y - time*(6.+seed*3.),11.);
          if (position.y<0.) p.xy += vec2(-wind*.033,.14+seed*.12);
        #endif
        p.xz = mod(p.xz-cameraPosition.xz+12.,24.)-12.+cameraPosition.xz;
        vec4 view = viewMatrix*vec4(p,1.);
        float d = -view.z;
        fade = smoothstep(1.2,3.7,d)*(1.-smoothstep(8.,13.,d));
        gl_Position = projectionMatrix*view;
        gl_PointSize = clamp((9.+seed*13.)/max(1.,d),1.,7.);
      }`,
    fragmentShader: `
      uniform float strength;
      varying float fade;
      void main(){
        #ifdef FLAKE
          float a = 1.-smoothstep(.18,.5,length(gl_PointCoord-.5));
          gl_FragColor = vec4(.94,.97,1.,a*strength*fade);
        #else
          gl_FragColor = vec4(.72,.84,.94,.43*strength*fade);
        #endif
      }`,
  });
  const mesh = snow ? new THREE.Points(geo,mat) : new THREE.LineSegments(geo,mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}
