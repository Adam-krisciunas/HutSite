import '../styles/moon.css';
import { moonAt, moonlitNight, trailEvening } from '../scene/moon.js';
import brightStars from '../content/brightStars.json';
import { createProjection, horizontalAngles, DEFAULT_OBSERVATION } from '../scene/astronomy.js';
import { findCityByCoords, searchCities } from '../data/cities.js';

const landmarks = [
  [11767, 'Polaris · Ursa Minor'], [53910, 'Merak · Big Dipper'], [54061, 'Dubhe · Big Dipper'],
  [3179, 'Schedar · Cassiopeia'], [27989, 'Betelgeuse · Orion'], [24436, 'Rigel · Orion'],
  [24608, 'Capella · Auriga'], [32349, 'Sirius · Canis Major'], [91262, 'Vega · Lyra'],
  [30438, 'Canopus · Carina'], [60718, 'Acrux · Crux'], [71683, 'Alpha Centauri · Centaurus'],
];
const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function initStarChart(onChange, lookToward) {
  const details = document.querySelector('#star-chart');
  if (!details) return;
  const form = details.querySelector('form');
  const { latitude, longitude, utc } = form.elements;
  const compassPlace = document.getElementById('compass-place');
  const cityInput = details.querySelector('#chart-city');
  const cityList = details.querySelector('#chart-city-suggestions');
  const geoBtn = details.querySelector('#chart-geolocate');
  const locationStatus = details.querySelector('#chart-location-status');
  const selector = details.querySelector('select');
  const look = details.querySelector('#chart-look');
  const stars = new Map(brightStars.map((row) => [row[0], row]));
  const tips = new Map([
    [11767, 'Trace a line from Merak through Dubhe on the outer edge of the Big Dipper’s bowl. About five times that distance brings you to Polaris.'],
    [27989, 'Find Orion’s three belt stars. Orange Betelgeuse and blue-white Rigel lie on opposite sides of the belt.'],
    [60718, 'Acrux marks the foot of the Southern Cross. Follow the long axis from Gacrux through Acrux about four and a half times their separation to approach the south celestial pole.'],
  ]);

  for (const [hip, name] of landmarks) selector.add(new Option(name, hip));

  // The terminator is a projected semicircle. Rotate it with the bright
  // limb so the inset matches the tilt of the Moon above the local horizon.
  const lunar = document.createElement('section');
  lunar.id = 'chart-moon';
  lunar.setAttribute('aria-label','Moon');
  lunar.innerHTML = `
    <div class="moon-dial" aria-live="polite" aria-atomic="true">
      <svg aria-hidden="true" viewBox="-28 -28 56 56">
        <circle r="25" fill="#263445"/>
        <path fill="#ffe5af" data-lit/>
        <g fill="#182538" opacity=".14">
          <path d="M-21 -5Q-20 -13 -14 -12T-10 -5Q-5 -1 -9 5T-16 3Q-22 4 -21 -5M-6 -14Q-2 -21 5 -16Q8 -14 6 -9Q12 -5 5 -3Q1 -1 -2 -6Q-9 -6 -6 -14"/>
          <circle cx="12" cy="-3" r="5"/><circle cx="6" cy="4" r="3"/>
          <circle cx="15" cy="6" r="2"/><circle cx="-4" cy="15" r="2"/>
        </g>
        <circle r="25" fill="none" stroke="#b6cad488"/>
      </svg>
      <div>
        <strong data-moon-phase></strong>
        <span data-fraction></span>
        <span data-horizon></span>
      </div>
    </div>
    <div class="chart-actions">
      <button type="button" class="btn-ghost" id="chart-moon-look">Look at Moon</button>
      <button type="button" class="btn-ghost" id="chart-moon-night" title="Find a night with a near-full Moon above the horizon">Next moonlit night</button>
    </div>`;
  details.querySelector('#chart-observation').after(lunar);
  const moonLook = lunar.querySelector('#chart-moon-look');
  const night = lunar.querySelector('#chart-moon-night');
  let moon;
  function updateMoon(observation) {
    moon = moonAt(observation);
    const { lit, tilt, phase, altitude, azimuth } = moon;
    const rx = 25*Math.abs(1-2*lit);
    const litFace = lunar.querySelector('[data-lit]');
    litFace.setAttribute('d', `M0 -25A25 25 0 0 1 0 25A${rx} 25 0 0 ${lit >= .5 ? 1 : 0} 0 -25Z`);
    litFace.setAttribute('transform', `rotate(${tilt})`);
    lunar.querySelector('[data-moon-phase]').textContent = phase;
    lunar.querySelector('[data-fraction]').textContent = `${(lit*100).toFixed(1)}% lit`;
    const dir = cardinal[Math.round(azimuth/45)%8];
    lunar.querySelector('[data-horizon]').textContent =
      `${Math.abs(altitude).toFixed(1)}° ${altitude >= 0 ? 'above' : 'below'} horizon · ${azimuth.toFixed(1)}° ${dir}`;
    moonLook.hidden = !lookToward;
    moonLook.disabled = altitude <= 0;
  }

  let projection;
  let angles;
  let activeSite;
  let locationRequest = 0;

  function setStatus(msg = '') {
    if (!locationStatus) return;
    locationStatus.textContent = msg;
    locationStatus.hidden = !msg;
  }

  function formatCoords(lat, lon) {
    return `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`;
  }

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

  function show(observation, explicitLabel = null) {
    projection = createProjection(observation);
    const { latitude: lat, longitude: lon } = observation;
    // A time-only change should keep the selected trail or geolocation label,
    // even when a nearby city also matches the coordinates.
    const sameSite = lat === activeSite?.lat && lon === activeSite?.lon;
    const name = explicitLabel || (sameSite && activeSite.name) || findCityByCoords(lat, lon);
    activeSite = { lat, lon, name };
    const coords = formatCoords(lat, lon);
    const place = name ? `${name} (${coords})` : coords;
    compassPlace.textContent = name || coords;
    if (cityInput) cityInput.value = name || '';
    details.querySelector('#chart-observation').textContent =
      `${place} · ${observation.utc.slice(0, 16).replace('T', ' ')} UTC`;
    updateMoon(observation);
    updateBearing();
  }

  function useCurrentTime() {
    utc.value = new Date().toISOString().slice(0, 16);
  }

  function applyObservation(lat, lon, explicitLabel = null) {
    if (!utc.reportValidity()) return;
    const clampedLat = Math.max(-90, Math.min(90, Number(lat)));
    const clampedLon = Math.max(-180, Math.min(180, Number(lon)));
    if (!Number.isFinite(clampedLat) || !Number.isFinite(clampedLon)) return;

    latitude.value = Number(clampedLat.toFixed(2));
    longitude.value = Number(clampedLon.toFixed(2));
    const utcVal = `${utc.value}Z`;
    const observation = { latitude: clampedLat, longitude: clampedLon, utc: utcVal };
    // An earlier location request may finish after the visitor chose another site.
    locationRequest++;
    onChange(observation);
    show(observation, explicitLabel);
    // The updated coordinates and bearing are at the head of the chart.
    details.querySelector('.chart-sheet').scrollTop = 0;
  }

  function renderSuggestions(query) {
    if (!cityList) return;
    const matches = searchCities(query, 7);
    if (!matches.length) {
      cityList.innerHTML = `<div class="chart-city-empty">No matching city — enter Lat/Lon below.</div>`;
      cityList.hidden = false;
      return;
    }
    cityList.innerHTML = matches
      .map(
        (c) => `
          <button
            class="chart-city-option"
            type="button"
            data-city-lat="${c.lat}"
            data-city-lon="${c.lon}"
            data-city-name="${c.name}"
          >
            <span class="chart-city-name">${c.name}</span>
            <span class="chart-city-coords">${Math.abs(c.lat).toFixed(1)}°${c.lat < 0 ? 'S' : 'N'}, ${Math.abs(c.lon).toFixed(1)}°${c.lon < 0 ? 'W' : 'E'}</span>
          </button>
        `
      )
      .join('');
    cityList.hidden = false;
  }

  function closeSuggestions() {
    if (cityList) cityList.hidden = true;
  }

  latitude.value = DEFAULT_OBSERVATION.latitude;
  longitude.value = DEFAULT_OBSERVATION.longitude;
  utc.value = DEFAULT_OBSERVATION.utc.slice(0, 16);
  show(DEFAULT_OBSERVATION);

  if (cityInput && cityList) {
    cityInput.addEventListener('focus', () => {
      renderSuggestions(cityInput.value === activeSite.name ? '' : cityInput.value);
    });

    cityInput.addEventListener('input', () => {
      setStatus('');
      renderSuggestions(cityInput.value);
    });

    cityInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const matches = searchCities(cityInput.value, 1);
        if (matches.length > 0) {
          e.preventDefault();
          const chosen = matches[0];
          closeSuggestions();
          setStatus(`Sky adjusted to ${chosen.name}.`);
          applyObservation(chosen.lat, chosen.lon, chosen.name);
        }
      } else if (e.key === 'Escape') {
        closeSuggestions();
      }
    });

    cityList.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-city-lat]');
      if (!btn) return;
      const lat = Number(btn.getAttribute('data-city-lat'));
      const lon = Number(btn.getAttribute('data-city-lon'));
      const name = btn.getAttribute('data-city-name') || '';
      closeSuggestions();
      setStatus(`Sky adjusted to ${name}.`);
      applyObservation(lat, lon, name);
    });
  }

  if (geoBtn) {
    geoBtn.addEventListener('click', () => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setStatus('Browser geolocation unavailable — search a city or enter coordinates.');
        return;
      }
      const request = ++locationRequest;
      setStatus('Locating…');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (request !== locationRequest) return;
          const lat = Number(pos.coords.latitude.toFixed(2));
          const lon = Number(pos.coords.longitude.toFixed(2));
          const nearest = findCityByCoords(lat, lon);
          closeSuggestions();
          setStatus(nearest ? `Sky adjusted to your location (${nearest}).` : 'Sky adjusted to your location.');
          useCurrentTime();
          applyObservation(lat, lon, nearest || 'Your location');
        },
        () => {
          if (request !== locationRequest) return;
          setStatus('Location permission declined — search any city above instead.');
        },
        { timeout: 6000, maximumAge: 300000 }
      );
    });
  }

  selector.addEventListener('change', updateBearing);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    closeSuggestions();
    setStatus('');
    const lat = latitude.valueAsNumber;
    const lon = longitude.valueAsNumber;
    applyObservation(lat, lon);
  });

  details.querySelector('#chart-now').addEventListener('click', () => {
    useCurrentTime();
    form.requestSubmit();
  });

  night.addEventListener('click', () => {
    if (!form.reportValidity()) return;
    const next = moonlitNight({
      latitude:latitude.valueAsNumber, longitude:longitude.valueAsNumber, utc:utc.value+'Z',
    });
    if (!next) return setStatus('No moonlit night in the next year within the chart’s date range.');
    utc.value = next.slice(0,16);
    form.requestSubmit();
  });

  function pointAt({ azimuth, altitude }) {
    lookToward(azimuth, altitude);
    details.open = false;
    details.querySelector('summary').focus();
  }
  look.addEventListener('click', () => pointAt(angles));
  moonLook.addEventListener('click', () => pointAt(moon));

  document.addEventListener('pointerdown', (event) => {
    if (cityList && !cityList.hidden && !event.target?.closest?.('.chart-city-wrap')) {
      closeSuggestions();
    }
    if (details.open && !details.contains(event.target)) details.open = false;
  });

  details.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (cityList && !cityList.hidden) {
        closeSuggestions();
        event.stopPropagation();
        return;
      }
      details.open = false;
      details.querySelector('summary').focus();
      event.stopPropagation();
    }
  });

  return {
    openAtTrail({ lat, lon, area }) {
      const latitude = Number(lat.toFixed(2));
      const longitude = Number(lon.toFixed(2));
      closeSuggestions();
      setStatus('');
      utc.value = trailEvening(longitude).slice(0,16);
      details.open = true;
      applyObservation(latitude, longitude, area);
      // Face north unless the Moon is high enough to see above the trees.
      if (moon.altitude >= 18) lookToward?.(moon.azimuth, moon.altitude);
      else lookToward?.(0, 40);
      details.querySelector('summary').focus({ preventScroll:true });
    },
  };
}
