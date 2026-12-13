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

  let projection;
  let angles;
  let activePlaceLabel = findCityByCoords(DEFAULT_OBSERVATION.latitude, DEFAULT_OBSERVATION.longitude);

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
    const matched = explicitLabel || findCityByCoords(lat, lon);
    activePlaceLabel = matched;
    const place = matched
      ? `${matched} (${formatCoords(lat, lon)})`
      : formatCoords(lat, lon);
    details.querySelector('#chart-observation').textContent =
      `${place} · ${observation.utc.slice(0, 16).replace('T', ' ')} UTC`;
    updateBearing();
  }

  function applyObservation(lat, lon, explicitLabel = null) {
    const clampedLat = Math.max(-90, Math.min(90, Number(lat)));
    const clampedLon = Math.max(-180, Math.min(180, Number(lon)));
    if (!Number.isFinite(clampedLat) || !Number.isFinite(clampedLon)) return;

    latitude.value = Number(clampedLat.toFixed(2));
    longitude.value = Number(clampedLon.toFixed(2));
    const utcVal = utc.value ? `${utc.value}Z` : DEFAULT_OBSERVATION.utc;
    const observation = { latitude: clampedLat, longitude: clampedLon, utc: utcVal };
    onChange(observation);
    show(observation, explicitLabel);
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
  if (cityInput && activePlaceLabel) {
    cityInput.value = activePlaceLabel;
  }
  show(DEFAULT_OBSERVATION, activePlaceLabel);

  if (cityInput && cityList) {
    cityInput.addEventListener('focus', () => {
      renderSuggestions(cityInput.value === activePlaceLabel ? '' : cityInput.value);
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
          cityInput.value = chosen.name;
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
      cityInput.value = name;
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
      setStatus('Locating…');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(2));
          const lon = Number(pos.coords.longitude.toFixed(2));
          const nearest = findCityByCoords(lat, lon);
          if (cityInput) {
            cityInput.value = nearest || `${formatCoords(lat, lon)}`;
          }
          closeSuggestions();
          setStatus(nearest ? `Sky adjusted to your location (${nearest}).` : 'Sky adjusted to your location.');
          applyObservation(lat, lon, nearest || 'Your Location');
        },
        () => {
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
    const nearest = findCityByCoords(lat, lon);
    if (cityInput && nearest) {
      cityInput.value = nearest;
    }
    applyObservation(lat, lon, nearest);
  });

  details.querySelector('#chart-now').addEventListener('click', () => {
    utc.value = new Date().toISOString().slice(0, 16);
    setStatus('');
    const observation = {
      latitude: latitude.valueAsNumber,
      longitude: longitude.valueAsNumber,
      utc: `${utc.value}Z`,
    };
    onChange(observation);
    show(observation, activePlaceLabel);
  });

  look.addEventListener('click', () => {
    lookToward(angles.azimuth, angles.altitude);
    details.open = false;
    details.querySelector('summary').focus();
  });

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
}
