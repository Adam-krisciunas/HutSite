import { createProjection, horizontalAngles } from './astronomy.js';

const rad = Math.PI / 180;
const day = 86400000;
const { sin, cos } = Math;

// Truncated lunar series from Meeus, Astronomical Algorithms, ch. 47.
// Rows give multiples of elongation, solar anomaly, lunar anomaly and
// argument of latitude, then sine amplitude in μ° and cosine amplitude in m.
const longitudeTerms = [
  [0,0,1,0,6288774,-20905355], [2,0,-1,0,1274027,-3699111], [2,0,0,0,658314,-2955968],
  [0,0,2,0,213618,-569925], [0,1,0,0,-185116,48888], [0,0,0,2,-114332,-3149],
  [2,0,-2,0,58793,246158], [2,-1,-1,0,57066,-152138], [2,0,1,0,53322,-170733],
  [2,-1,0,0,45758,-204586], [0,1,-1,0,-40923,-129620], [1,0,0,0,-34720,108743],
  [0,1,1,0,-30383,104755], [2,0,0,-2,15327,10321], [0,0,1,2,-12528,0],
  [0,0,1,-2,10980,79661], [4,0,-1,0,10675,-34782], [0,0,3,0,10034,-23210],
  [4,0,-2,0,8548,-21636], [2,1,-1,0,-7888,24208], [2,1,0,0,-6766,30824],
  [1,0,-1,0,-5163,-8379], [1,1,0,0,4987,-16675], [2,-1,1,0,4036,-12831],
  [2,0,2,0,3994,-10445], [4,0,0,0,3861,-11650], [2,0,-3,0,3665,14403],
  [0,1,-2,0,-2689,-7003], [2,0,-1,2,-2602,0], [2,-1,-2,0,2390,10056],
];
const latitudeTerms = [
  [0,0,0,1,5128122], [0,0,1,1,280602], [0,0,1,-1,277693], [2,0,0,-1,173237],
  [2,0,-1,1,55413], [2,0,-1,-1,46271], [2,0,0,1,32573], [0,0,2,1,17198],
  [2,0,1,-1,9266], [0,0,2,-1,8822], [2,-1,0,-1,8216], [2,0,-2,-1,4324],
  [2,0,1,1,4200], [2,1,0,-1,-3359], [2,-1,-1,1,2463], [2,-1,0,1,2211],
  [2,-1,-1,-1,2065], [0,1,-1,-1,-1870], [4,0,-1,-1,1828], [0,1,0,1,-1794],
];

function ecliptic(t) {
  const L = rad * (218.316448 + 481267.881234*t - .001579*t*t);
  const D = rad * (297.850192 + 445267.111403*t - .001882*t*t);
  const M = rad * (357.529109 + 35999.050291*t - .000154*t*t);
  const P = rad * (134.963396 + 477198.867506*t + .008741*t*t);
  const F = rad * (93.272095 + 483202.017523*t - .003654*t*t);
  const E = 1 - .002516*t - .0000074*t*t; // Retained terms all have |m| ≤ 1.
  let lon = 3958*sin(rad*(119.75+131.849*t)) + 1962*sin(L-F) + 318*sin(rad*(53.09+479264.29*t));
  let lat = -2235*sin(L), range = 0;
  for (const [d,m,p,f,l,r] of longitudeTerms) {
    const a = d*D + m*M + p*P + f*F;
    lon += (m ? E : 1) * l * sin(a);
    range += (m ? E : 1) * r * cos(a);
  }
  for (const [d,m,p,f,b] of latitudeTerms) lat += (m ? E : 1) * b * sin(d*D + m*M + p*P + f*F);
  const sun = rad * (280.46646 + 36000.76983*t + .000303*t*t +
    (1.914602-.004817*t)*sin(M) + .019993*sin(2*M) + .000289*sin(3*M));
  return { lon: L + rad*lon/1e6, lat: rad*lat/1e6, distance: 385000.56 + range/1000, sun };
}

function unit(east, north, up) {
  const length = Math.hypot(east, north, up);
  return { east:east/length, north:north/length, up:up/length, length };
}

export function moonAt(observation) {
  // Use contemporary TT − UTC for the orbit and UTC for Earth's rotation.
  const t = (Date.parse(observation.utc) + 69000 - Date.UTC(2000,0,1,12)) / (36525*day);
  const { lon, lat, distance, sun } = ecliptic(t);
  const obliquity = rad*(23.43929 - .013004*t);
  const project = createProjection(observation, { ofDate:true });
  function direction(l, b) {
    const x = cos(l)*cos(b), y = sin(l)*cos(b), z = sin(b);
    const ra = Math.atan2(y*cos(obliquity) - z*sin(obliquity), x);
    const dec = Math.asin(y*sin(obliquity) + z*cos(obliquity));
    return project(ra/rad, dec/rad);
  }
  const moon = direction(lon,lat);
  const solar = direction(sun,0);
  // Subtract the sea-level WGS84 observer in the same east/north/up basis.
  // Lunar parallax alone can lower the apparent altitude by nearly a degree.
  const phi = rad*observation.latitude;
  const e2 = .00669438;
  const N = 6378.137 / Math.sqrt(1-e2*sin(phi)**2);
  const sight = unit(distance*moon.east, distance*moon.north + N*e2*sin(phi)*cos(phi),
    distance*moon.up - N*(1-e2*sin(phi)**2));
  const { altitude, azimuth } = horizontalAngles(sight);

  // Local bright limb, including the tilt relative to this observer's horizon.
  const ratio = distance/149597871;
  const light = unit(solar.east-ratio*moon.east, solar.north-ratio*moon.north, solar.up-ratio*moon.up);
  const dot = light.east*sight.east + light.north*sight.north + light.up*sight.up;
  const right = light.east*cos(rad*azimuth) - light.north*sin(rad*azimuth);
  const above = light.up*cos(rad*altitude) -
    (light.east*sin(rad*azimuth) + light.north*cos(rad*azimuth))*sin(rad*altitude);
  const tilt = Math.atan2(-above,right)/rad;
  const lit = Math.max(0,Math.min(1,(1-dot)/2));
  const waxing = sin(lon-sun) > 0;
  const phase = lit >= .995 ? 'Full moon' : lit <= .005 ? 'New moon' :
    Math.abs(lit-.5) < .02 ? (waxing ? 'First quarter' : 'Last quarter') :
      (waxing ? 'Waxing' : 'Waning') + (lit < .5 ? ' crescent' : ' gibbous');
  return { sight, light, tilt, lit, phase, altitude, azimuth,
    angularRadius: Math.asin(1737.4/sight.length), solarAltitude: Math.asin(solar.up)/rad };
}

// Use the calendar day at the trail, even when the viewer is across
// the date line. Four minutes of solar time per degree of longitude.
const evening = 22 * 60 * 60000;
const solarShift = longitude => Math.round(longitude * 4) * 60000;

export function trailEvening(longitude, now = Date.now()) {
  const shift = solarShift(longitude);
  const midnight = Math.floor((now + shift) / day) * day - shift;
  return new Date(midnight + evening).toISOString().slice(0,16) + 'Z';
}

// The shortcut picks a bright, dark-sky evening, not the instant of full Moon.
// Use mean solar time so this also works for locations without a known time zone.
export function moonlitNight(observation) {
  const offset = evening - solarShift(observation.longitude);
  const next = Math.floor((Date.parse(observation.utc)-offset)/day)+1;
  for (let i=0; i<366; i++) {
    const utc = new Date((next+i)*day+offset).toISOString().slice(0,16)+'Z';
    if (utc > '2100-12-31T23:59Z') break;
    const moon = moonAt({ ...observation, utc });
    if (moon.lit >= .99 && moon.altitude >= 18 && moon.solarAltitude < -6) return utc;
  }
  return null;
}
