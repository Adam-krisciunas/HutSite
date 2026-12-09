import brightStars from '../content/brightStars.json';
import { createProjection, horizontalAngles, DEFAULT_OBSERVATION } from '../scene/astronomy.js';

const landmarks = [
  [11767, 'Polaris · Ursa Minor'], [53910, 'Merak · Big Dipper'], [54061, 'Dubhe · Big Dipper'],
  [3179, 'Schedar · Cassiopeia'], [27989, 'Betelgeuse · Orion'], [24436, 'Rigel · Orion'],
  [24608, 'Capella · Auriga'], [32349, 'Sirius · Canis Major'], [91262, 'Vega · Lyra'],
  [30438, 'Canopus · Carina'], [60718, 'Acrux · Crux'], [71683, 'Alpha Centauri · Centaurus'],
];
const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function initStarChart(onChange, lookToward) {
  const details = document.querySelector('#star-chart');
  const form = details.querySelector('form');
  const { latitude, longitude, utc } = form.elements;
  const selector = details.querySelector('select');
  const look = details.querySelector('#chart-look');
  const stars = new Map(brightStars.map(row => [row[0], row]));
  const tips = new Map([
    [11767, 'Trace a line from Merak through Dubhe on the outer edge of the Big Dipper’s bowl. About five times that distance brings you to Polaris.'],
    [27989, 'Find Orion’s three belt stars. Orange Betelgeuse and blue-white Rigel lie on opposite sides of the belt.'],
    [60718, 'Acrux marks the foot of the Southern Cross. Follow the long axis from Gacrux through Acrux about four and a half times their separation to approach the south celestial pole.'],
  ]);
  for (const [hip, name] of landmarks) selector.add(new Option(name, hip));
  let projection, angles;
  function updateBearing() {
    const [, ra, dec] = stars.get(Number(selector.value));
    angles = horizontalAngles(projection(ra, dec));
    const { altitude, azimuth } = angles;
    const direction = cardinal[Math.round(azimuth / 45) % 8];
    details.querySelector('#chart-bearing').textContent =
      `${Math.abs(altitude).toFixed(1)}° ${altitude >= 0 ? 'above' : 'below'} horizon · ${azimuth.toFixed(1)}° true (${direction})`;
    const tip = details.querySelector('#chart-tip');
    tip.textContent = tips.get(Number(selector.value)) || '';
    tip.hidden = !tip.textContent;
    look.disabled = altitude <= 0;
    look.hidden = !lookToward;
  }
  function show(observation) {
    projection = createProjection(observation);
    const { latitude: lat, longitude: lon } = observation;
    const place = lat === DEFAULT_OBSERVATION.latitude && lon === DEFAULT_OBSERVATION.longitude
      ? 'Snoqualmie Pass, WA' : `${Math.abs(lat)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon)}°${lon < 0 ? 'W' : 'E'}`;
    details.querySelector('#chart-observation').textContent =
      `${place} · ${observation.utc.slice(0, 16).replace('T', ' ')} UTC`;
    updateBearing();
  }
  latitude.value = DEFAULT_OBSERVATION.latitude;
  longitude.value = DEFAULT_OBSERVATION.longitude;
  utc.value = DEFAULT_OBSERVATION.utc.slice(0, 16);
  show(DEFAULT_OBSERVATION);
  selector.addEventListener('change', updateBearing);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const observation = { latitude: latitude.valueAsNumber, longitude: longitude.valueAsNumber, utc: utc.value + 'Z' };
    onChange(observation);
    show(observation);
  });
  details.querySelector('#chart-now').addEventListener('click', () => {
    utc.value = new Date().toISOString().slice(0, 16);
    form.requestSubmit();
  });
  look.addEventListener('click', () => {
    lookToward(angles.azimuth, angles.altitude);
    details.open = false;
    details.querySelector('summary').focus();
  });
  document.addEventListener('pointerdown', event => {
    if (details.open && !details.contains(event.target)) details.open = false;
  });
  details.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      details.open = false;
      details.querySelector('summary').focus();
      event.stopPropagation();
    }
  });
}
