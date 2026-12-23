// The camp is in the northern hemisphere. Use the viewer's local calendar
// without changing the observing date or asking for location permission.
export const seasons = ['Auto', 'Spring', 'Summer', 'Autumn', 'Winter'];

export function seasonFor(mode, date = new Date()) {
  if (mode !== 'Auto' && seasons.includes(mode)) return mode;
  return seasons[1 + Math.floor(((date.getMonth() + 10) % 12) / 3)];
}

export function initialSeason(search, saved) {
  const param = new URLSearchParams(search).get('season')?.toLowerCase();
  return seasons.find(name => name.toLowerCase() === param)
    ?? (seasons.includes(saved) ? saved : 'Auto');
}
