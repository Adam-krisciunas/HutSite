import { seasons } from '../scene/seasons.js';
import { conditions } from '../scene/weather.js';

const stations = [
  ['camp','Open air','Wind and campfire','6%'],
  ['strings','Switchbacks','Plucked strings · 90.3','16%'],
  ['drift','High country','Ambient keys · 97.7','49%'],
  ['guts','Guts’ Theme','Guitar · 104.7','81%'],
];

export function campControls(weather, audio, hud, manager, focusProp, season) {
  const dialog = document.createElement('dialog');
  dialog.className = 'receiver';
  dialog.setAttribute('aria-label', weather ? 'Camp radio and weather' : 'Camp radio');
  const choices = (name, items) => items.map(item =>
    `<button type="button" data-${name}="${item}">${item}</button>`).join('');
  dialog.innerHTML = `
    <header><h2>Camp radio</h2><button type="button" aria-label="Close radio" data-close>×</button></header>
    <div class="radio-dial" aria-hidden="true"><span>88</span><span>92</span><span>96</span><span>100</span><span>104</span><span>108</span></div>
    <div class="station-list">${stations.map(([id,title,desc]) =>
      `<button data-station="${id}"><b>${title}</b><small>${desc}</small></button>`).join('')}</div>
    <div class="station-credit" hidden>
      <span>Music by Susumu Hirasawa</span>
      <a href="https://open.spotify.com/track/2MLIPfTOCmV0dkEHGz1C8A" target="_blank" rel="noopener noreferrer" aria-label="Listen to Max Backman’s recording on Spotify (new tab)">Max Backman’s recording on Spotify</a>
    </div>
    <div class="receiver-row"><button data-power></button>
      <label>Music <input type="range" min="0" max="100" value="45" aria-label="Music volume"></label>
    </div>
    <section ${weather ? '' : 'hidden'}>
      <h3>Season <small data-season-name></small></h3>
      <div class="fronts" role="group" aria-label="Season">${choices('season', seasons)}</div>
      <h3>Weather <small data-current></small></h3>
      <div class="fronts" role="group" aria-label="Weather">${choices('weather', conditions)}</div>
      <div class="receiver-row"><h3>Aurora</h3><div class="fronts" role="group" aria-label="Aurora">${choices('lights',['Auto','On','Off'])}</div></div>
      <p data-hint></p>
    </section>
    <div class="receiver-links">
      <button data-guitar>Guitar &amp; piano</button>
      <button data-shelf>Open the bookshelf</button>
    </div>`;
  document.body.append(dialog);
  const el = selector => dialog.querySelector(selector);
  function sync() {
    hud.setAudioEnabled(audio.enabled);
    el('[data-power]').textContent = audio.enabled ? 'Mute' : 'Listen';
    el('[data-current]').textContent = weather?.current ?? '';
    el('[data-season-name]').textContent = season?.mode === 'Auto' ? weather.season : '';
    el('[data-hint]').textContent = manager.daylight ? 'The northern lights appear after dark.' :
      'Look north over Baldy. Auto brings the lights out on occasional clear nights.';
    dialog.style.setProperty('--needle', stations.find(s => s[0] === audio.station)[3]);
    el('.station-credit').hidden = audio.station !== 'guts';
    for (const [name, selected] of [['season',season?.mode],['weather',weather?.mode],['lights',weather?.aurora],['station',audio.station]]) {
      for (const button of dialog.querySelectorAll('[data-'+name+']'))
        button.setAttribute('aria-pressed', String(button.dataset[name] === selected));
    }
  }
  let refresh;
  dialog.addEventListener('close', () => clearInterval(refresh));
  const open = () => {
    if (dialog.open) return;
    if (weather) refresh = setInterval(() => {
      el('[data-current]').textContent = weather.current;
    }, 500);
    sync();
    dialog.showModal();
  };
  document.querySelector('#camp-radio').onclick = open;
  el('.station-credit a').onclick = () => {
    audio.setEnabled(false);
    sync();
  };
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('click', e => {
    if (e.target === dialog) {
      const box = dialog.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
        return dialog.close();
    }
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset;
    if ('close' in d) return dialog.close();
    if ('shelf' in d || 'guitar' in d) {
      dialog.close();
      focusProp('shelf' in d ? 'bookshelf' : 'guitar');
      return;
    }
    if (d.season) season.select(d.season);
    if (d.weather) {
      weather.mode = d.weather;
      if (d.weather !== 'Auto') weather.current = d.weather;
    }
    if (d.lights) weather.aurora = d.lights;
    if (d.station) audio.tune(d.station);
    if ('power' in d) audio.toggle();
    manager.markActive();
    sync();
    if ((d.station || 'power' in d) && !audio.enabled && !audio.receiver)
      el('[data-hint]').textContent = 'Audio is unavailable on this device.';
  });
  el('input').oninput = e => audio.setVolume(Number(e.target.value)/100);
  return { open, dialog };
}
