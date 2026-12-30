/**
 * Offline gazetteer of US & world cities + iconic dark-sky / national park trailheads
 * for the live Hipparcos Star Chart (zero external APIs or CDN dependencies).
 */

export const CITIES = [
  // Featured trailheads & dark-sky spots
  { name: 'Baldy Mountain, NM', lat: 36.63, lon: -105.21, aliases: ['philmont', 'philmont (baldy mtn), nm', 'cimarron', 'baldy', 'sangre de cristo'] },
  { name: 'Zion Canyon (Springdale), UT', lat: 37.19, lon: -112.99, aliases: ['zion'] },
  { name: 'Bryce Canyon, UT', lat: 37.59, lon: -112.19, aliases: ['bryce'] },
  { name: 'Grand Canyon (South Rim), AZ', lat: 36.06, lon: -112.14, aliases: ['grand canyon'] },
  { name: 'Great Smoky Mountains, TN', lat: 35.61, lon: -83.49, aliases: ['smokies', 'gatlinburg'] },
  { name: 'Mammoth Cave, KY', lat: 37.19, lon: -86.1, aliases: ['mammoth'] },
  { name: 'New River Gorge, WV', lat: 38.07, lon: -81.08, aliases: ['fayetteville'] },
  { name: 'Snoqualmie Pass, WA', lat: 47.42, lon: -121.41, aliases: ['cascades'] },
  { name: 'Glacier National Park, MT', lat: 48.7, lon: -113.72, aliases: ['west glacier'] },
  { name: 'Yellowstone, WY', lat: 44.43, lon: -110.59, aliases: ['old faithful'] },
  { name: 'Yosemite Valley, CA', lat: 37.75, lon: -119.59, aliases: ['yosemite'] },
  { name: 'Acadia (Bar Harbor), ME', lat: 44.39, lon: -68.2, aliases: ['acadia'] },
  { name: 'Big Bend, TX', lat: 29.25, lon: -103.25, aliases: ['terlingua'] },
  { name: 'Moab (Arches), UT', lat: 38.57, lon: -109.55, aliases: ['arches', 'canyonlands'] },
  { name: 'Flagstaff, AZ', lat: 35.2, lon: -111.65, aliases: ['lowell'] },
  { name: 'Sedona, AZ', lat: 34.87, lon: -111.76 },
  { name: 'Santa Fe, NM', lat: 35.69, lon: -105.94 },
  { name: 'Taos, NM', lat: 36.41, lon: -105.57 },
  { name: 'Albuquerque, NM', lat: 35.08, lon: -106.65, aliases: ['abq'] },

  // Major US cities (all 50 states + DC represented)
  { name: 'New York, NY', lat: 40.71, lon: -74.01, aliases: ['nyc', 'manhattan', 'brooklyn'] },
  { name: 'Los Angeles, CA', lat: 34.05, lon: -118.24, aliases: ['la'] },
  { name: 'Chicago, IL', lat: 41.88, lon: -87.63 },
  { name: 'Houston, TX', lat: 29.76, lon: -95.37 },
  { name: 'Phoenix, AZ', lat: 33.45, lon: -112.07 },
  { name: 'Philadelphia, PA', lat: 39.95, lon: -75.17, aliases: ['philly'] },
  { name: 'San Antonio, TX', lat: 29.42, lon: -98.49 },
  { name: 'San Diego, CA', lat: 32.72, lon: -117.16 },
  { name: 'Dallas, TX', lat: 32.78, lon: -96.8, aliases: ['dfw', 'fort worth'] },
  { name: 'Austin, TX', lat: 30.27, lon: -97.74 },
  { name: 'San Francisco, CA', lat: 37.77, lon: -122.42, aliases: ['sf', 'bay area'] },
  { name: 'San Jose, CA', lat: 37.34, lon: -121.89 },
  { name: 'Sacramento, CA', lat: 38.58, lon: -121.49 },
  { name: 'Seattle, WA', lat: 47.61, lon: -122.33 },
  { name: 'Spokane, WA', lat: 47.66, lon: -117.43 },
  { name: 'Portland, OR', lat: 45.52, lon: -122.68, aliases: ['pdx'] },
  { name: 'Bend, OR', lat: 44.06, lon: -121.32 },
  { name: 'Denver, CO', lat: 39.74, lon: -104.99 },
  { name: 'Boulder, CO', lat: 40.01, lon: -105.27 },
  { name: 'Colorado Springs, CO', lat: 38.83, lon: -104.82 },
  { name: 'Salt Lake City, UT', lat: 40.76, lon: -111.89, aliases: ['slc'] },
  { name: 'Las Vegas, NV', lat: 36.17, lon: -115.14, aliases: ['vegas'] },
  { name: 'Reno, NV', lat: 39.53, lon: -119.81 },
  { name: 'Tucson, AZ', lat: 32.22, lon: -110.97 },
  { name: 'El Paso, TX', lat: 31.76, lon: -106.49 },
  { name: 'Boston, MA', lat: 42.36, lon: -71.06 },
  { name: 'Washington, DC', lat: 38.91, lon: -77.04, aliases: ['dc'] },
  { name: 'Baltimore, MD', lat: 39.29, lon: -76.61 },
  { name: 'Atlanta, GA', lat: 33.75, lon: -84.39, aliases: ['atl'] },
  { name: 'Savannah, GA', lat: 32.08, lon: -81.09 },
  { name: 'Miami, FL', lat: 25.76, lon: -80.19 },
  { name: 'Orlando, FL', lat: 28.54, lon: -81.38 },
  { name: 'Tampa, FL', lat: 27.95, lon: -82.46 },
  { name: 'Jacksonville, FL', lat: 30.33, lon: -81.66 },
  { name: 'Nashville, TN', lat: 36.16, lon: -86.78 },
  { name: 'Knoxville, TN', lat: 35.96, lon: -83.92 },
  { name: 'Memphis, TN', lat: 35.15, lon: -90.05 },
  { name: 'Chattanooga, TN', lat: 35.05, lon: -85.31 },
  { name: 'Louisville, KY', lat: 38.25, lon: -85.76 },
  { name: 'Lexington, KY', lat: 38.04, lon: -84.5 },
  { name: 'Charleston, WV', lat: 38.35, lon: -81.63 },
  { name: 'Morgantown, WV', lat: 39.63, lon: -79.96 },
  { name: 'Charlotte, NC', lat: 35.23, lon: -80.84 },
  { name: 'Raleigh, NC', lat: 35.78, lon: -78.64, aliases: ['durham'] },
  { name: 'Asheville, NC', lat: 35.6, lon: -82.55 },
  { name: 'Charleston, SC', lat: 32.78, lon: -79.93 },
  { name: 'Richmond, VA', lat: 37.54, lon: -77.44 },
  { name: 'Virginia Beach, VA', lat: 36.85, lon: -75.98 },
  { name: 'Roanoke, VA', lat: 37.27, lon: -79.94 },
  { name: 'Pittsburgh, PA', lat: 40.44, lon: -80.0 },
  { name: 'Columbus, OH', lat: 39.96, lon: -83.0 },
  { name: 'Cleveland, OH', lat: 41.5, lon: -81.69 },
  { name: 'Cincinnati, OH', lat: 39.1, lon: -84.51 },
  { name: 'Detroit, MI', lat: 42.33, lon: -83.05 },
  { name: 'Grand Rapids, MI', lat: 42.96, lon: -85.67 },
  { name: 'Ann Arbor, MI', lat: 42.28, lon: -83.74 },
  { name: 'Indianapolis, IN', lat: 39.77, lon: -86.16, aliases: ['indy'] },
  { name: 'Milwaukee, WI', lat: 43.04, lon: -87.91 },
  { name: 'Madison, WI', lat: 43.07, lon: -89.4 },
  { name: 'Minneapolis, MN', lat: 44.98, lon: -93.27, aliases: ['st paul', 'twin cities'] },
  { name: 'Duluth, MN', lat: 46.79, lon: -92.1 },
  { name: 'St. Louis, MO', lat: 38.63, lon: -90.2, aliases: ['saint louis'] },
  { name: 'Kansas City, MO', lat: 39.1, lon: -94.58, aliases: ['kc'] },
  { name: 'Des Moines, IA', lat: 41.59, lon: -93.62 },
  { name: 'Omaha, NE', lat: 41.26, lon: -95.93 },
  { name: 'Wichita, KS', lat: 37.69, lon: -97.34 },
  { name: 'Oklahoma City, OK', lat: 35.47, lon: -97.52, aliases: ['okc'] },
  { name: 'Tulsa, OK', lat: 36.15, lon: -95.99 },
  { name: 'Little Rock, AR', lat: 34.75, lon: -92.29 },
  { name: 'New Orleans, LA', lat: 29.95, lon: -90.07, aliases: ['nola'] },
  { name: 'Birmingham, AL', lat: 33.52, lon: -86.8 },
  { name: 'Huntsville, AL', lat: 34.73, lon: -86.59 },
  { name: 'Jackson, MS', lat: 32.3, lon: -90.18 },
  { name: 'Boise, ID', lat: 43.62, lon: -116.2 },
  { name: 'Bozeman, MT', lat: 45.68, lon: -111.04 },
  { name: 'Missoula, MT', lat: 46.87, lon: -113.99 },
  { name: 'Jackson, WY', lat: 43.48, lon: -110.76, aliases: ['grand teton'] },
  { name: 'Cheyenne, WY', lat: 41.14, lon: -104.82 },
  { name: 'Fargo, ND', lat: 46.88, lon: -96.79 },
  { name: 'Rapid City, SD', lat: 44.08, lon: -103.23, aliases: ['black hills'] },
  { name: 'Sioux Falls, SD', lat: 43.55, lon: -96.73 },
  { name: 'Portland, ME', lat: 43.66, lon: -70.26 },
  { name: 'Burlington, VT', lat: 44.48, lon: -73.21 },
  { name: 'Concord, NH', lat: 43.21, lon: -71.54 },
  { name: 'Providence, RI', lat: 41.82, lon: -71.41 },
  { name: 'Hartford, CT', lat: 41.76, lon: -72.67 },
  { name: 'New Haven, CT', lat: 41.31, lon: -72.93 },
  { name: 'Buffalo, NY', lat: 42.89, lon: -78.88 },
  { name: 'Albany, NY', lat: 42.65, lon: -73.76 },
  { name: 'Newark, NJ', lat: 40.74, lon: -74.17 },
  { name: 'Wilmington, DE', lat: 39.74, lon: -75.55 },
  { name: 'Anchorage, AK', lat: 61.22, lon: -149.9 },
  { name: 'Fairbanks, AK', lat: 64.84, lon: -147.72 },
  { name: 'Honolulu, HI', lat: 21.31, lon: -157.86, aliases: ['oahu'] },
  { name: 'Hilo (Mauna Kea), HI', lat: 19.72, lon: -155.09, aliases: ['mauna kea', 'hawaii'] },

  // Major international cities
  { name: 'Toronto, Canada', lat: 43.65, lon: -79.38 },
  { name: 'Vancouver, Canada', lat: 49.28, lon: -123.12 },
  { name: 'Montreal, Canada', lat: 45.5, lon: -73.57 },
  { name: 'Calgary, Canada', lat: 51.05, lon: -114.07, aliases: ['banff'] },
  { name: 'Mexico City, Mexico', lat: 19.43, lon: -99.13, aliases: ['cdmx'] },
  { name: 'London, UK', lat: 51.51, lon: -0.13 },
  { name: 'Edinburgh, UK', lat: 55.95, lon: -3.19 },
  { name: 'Dublin, Ireland', lat: 53.35, lon: -6.26 },
  { name: 'Paris, France', lat: 48.86, lon: 2.35 },
  { name: 'Madrid, Spain', lat: 40.42, lon: -3.7 },
  { name: 'Barcelona, Spain', lat: 41.39, lon: 2.17 },
  { name: 'Lisbon, Portugal', lat: 38.72, lon: -9.14 },
  { name: 'Amsterdam, Netherlands', lat: 52.37, lon: 4.9 },
  { name: 'Berlin, Germany', lat: 52.52, lon: 13.4 },
  { name: 'Munich, Germany', lat: 48.14, lon: 11.58 },
  { name: 'Zurich, Switzerland', lat: 47.37, lon: 8.54 },
  { name: 'Rome, Italy', lat: 41.9, lon: 12.5 },
  { name: 'Vienna, Austria', lat: 48.21, lon: 16.37 },
  { name: 'Prague, Czechia', lat: 50.08, lon: 14.44 },
  { name: 'Warsaw, Poland', lat: 52.23, lon: 21.01 },
  { name: 'Vilnius, Lithuania', lat: 54.69, lon: 25.28 },
  { name: 'Stockholm, Sweden', lat: 59.33, lon: 18.07 },
  { name: 'Oslo, Norway', lat: 59.91, lon: 10.75 },
  { name: 'Reykjavik, Iceland', lat: 64.15, lon: -21.94 },
  { name: 'Athens, Greece', lat: 37.98, lon: 23.73 },
  { name: 'Istanbul, Turkey', lat: 41.01, lon: 28.98 },
  { name: 'Cairo, Egypt', lat: 30.04, lon: 31.24 },
  { name: 'Cape Town, South Africa', lat: -33.92, lon: 18.42 },
  { name: 'Nairobi, Kenya', lat: -1.29, lon: 36.82 },
  { name: 'Dubai, UAE', lat: 25.2, lon: 55.27 },
  { name: 'Mumbai, India', lat: 19.08, lon: 72.88 },
  { name: 'New Delhi, India', lat: 28.61, lon: 77.21, aliases: ['delhi'] },
  { name: 'Bangkok, Thailand', lat: 13.76, lon: 100.5 },
  { name: 'Singapore', lat: 1.35, lon: 103.82 },
  { name: 'Hong Kong', lat: 22.32, lon: 114.17 },
  { name: 'Taipei, Taiwan', lat: 25.03, lon: 121.57 },
  { name: 'Seoul, South Korea', lat: 37.57, lon: 126.98 },
  { name: 'Tokyo, Japan', lat: 35.68, lon: 139.65 },
  { name: 'Kyoto, Japan', lat: 35.01, lon: 135.77 },
  { name: 'Sydney, Australia', lat: -33.87, lon: 151.21 },
  { name: 'Melbourne, Australia', lat: -37.81, lon: 144.96 },
  { name: 'Auckland, New Zealand', lat: -36.85, lon: 174.76 },
  { name: 'Sao Paulo, Brazil', lat: -23.55, lon: -46.63 },
  { name: 'Rio de Janeiro, Brazil', lat: -22.91, lon: -43.17 },
  { name: 'Buenos Aires, Argentina', lat: -34.6, lon: -58.38 },
  { name: 'Santiago, Chile', lat: -33.45, lon: -70.67, aliases: ['atacama'] },
  { name: 'Lima, Peru', lat: -12.05, lon: -77.04 },
  { name: 'Bogota, Colombia', lat: 4.71, lon: -74.07 },
];

function normalize(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Search offline city gazetteer with prefix-priority ranking.
 * @param {string} query
 * @param {number} [limit=7]
 */
export function searchCities(query, limit = 7) {
  const q = normalize(query);
  if (!q) {
    return CITIES.slice(0, limit);
  }
  const scored = [];
  for (const city of CITIES) {
    const normName = normalize(city.name);
    const aliases = (city.aliases || []).map(normalize);
    let score = 0;
    if (normName === q || aliases.includes(q)) score = 100;
    else if (normName.startsWith(q)) score = 80;
    else if (aliases.some((a) => a.startsWith(q))) score = 75;
    else if (normName.split(' ').some((w) => w.startsWith(q))) score = 60;
    else if (normName.includes(q) || aliases.some((a) => a.includes(q))) score = 40;

    if (score > 0) {
      scored.push({ city, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.city.name.localeCompare(b.city.name));
  return scored.slice(0, limit).map((s) => s.city);
}

/**
 * Find the matching city name if coordinates are within ~0.18° of a known city.
 * @param {number} lat
 * @param {number} lon
 * @returns {string | null}
 */
export function findCityByCoords(lat, lon) {
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  let best = null;
  let bestD = 0.22;
  for (const city of CITIES) {
    const d = Math.hypot(city.lat - la, city.lon - lo);
    if (d < bestD) {
      bestD = d;
      best = city.name;
    }
  }
  return best;
}
