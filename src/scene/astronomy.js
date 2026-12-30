// Geometric horizontal coordinates for an observer on Earth. Longitudes increase eastward.
export const DEFAULT_OBSERVATION = {
  latitude: 36.63,
  longitude: -105.21,
  utc: '2026-12-09T06:00:00Z',
};

const rad = Math.PI / 180;
export function createProjection({ latitude, longitude, utc }, { ofDate = false } = {}) {
  const days = Date.parse(utc) / 86400000 + 2440587.5 - 2451545;
  const t = days / 36525;
  const sidereal = (280.46061837 + 360.98564736629 * days + 0.000387933 * t*t
    - t*t*t / 38710000 + longitude) % 360 * rad;
  const sinLat = Math.sin(latitude * rad);
  const cosLat = Math.cos(latitude * rad);

  // Meeus, Astronomical Algorithms, ch. 21. Precess J2000 to the mean equator of date.
  // The lunar ephemeris already uses that equator.
  const scale = ofDate ? 0 : t * rad / 3600;
  const zeta = (2306.2181 + (0.30188 + 0.017998*t)*t) * scale;
  const z = (2306.2181 + (1.09468 + 0.018203*t)*t) * scale;
  const theta = (2004.3109 - (0.42665 + 0.041833*t)*t) * scale;
  const sinTheta = Math.sin(theta), cosTheta = Math.cos(theta);
  const sinSid = Math.sin(sidereal - z), cosSid = Math.cos(sidereal - z);

  return (ra, dec) => {
    const a = ra * rad + zeta, d = dec * rad;
    const x = Math.cos(d) * Math.cos(a), y = Math.cos(d) * Math.sin(a);
    const xp = cosTheta * x - sinTheta * Math.sin(d);
    const zp = sinTheta * x + cosTheta * Math.sin(d);
    const meridian = cosSid * xp + sinSid * y;
    const east = cosSid * y - sinSid * xp;
    const north = cosLat * zp - sinLat * meridian;
    const up = sinLat * zp + cosLat * meridian;
    return { east, north, up };
  };
}

export function horizontalAngles({ east, north, up }) {
  return {
    azimuth: (Math.atan2(east, north) / rad + 360) % 360,
    altitude: Math.atan2(up, Math.hypot(north, east)) / rad,
  };
}
