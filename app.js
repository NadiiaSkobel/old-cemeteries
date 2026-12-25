{
const D = window.PORTAL, B = window.BASE, $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const css = v => { const e = document.createElement('i'); e.style.color = `var(${v})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
const pl = (n, a, b, c) => n + ' ' + (n % 10 == 1 && n % 100 != 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const Q = ['дослідницький рівень', 'потребує визначення', 'казуальне', 'запис GBIF'];
const SRC = { inat: 'iNaturalist', flora: 'GBIF: списки флори цвинтарів', oth: 'GBIF: інші набори', dna: 'GBIF: ДНК ґрунтових грибів' };
const day = d => d ? d.split('/').map(x => x.split('-').reverse().join('.')).filter((x, i, a) => a.indexOf(x) == i).join(' – ') : 'без дати';
const REUSE = l => l && !/nd/.test(l);

// Записи як об'єкти
const O = D.obs.map(([id, t, lat, lon, d, u, c, q, cap, lic, pic, plic, acc, src, qty, ev]) => ({ id, t: D.taxa[t] || null, lat, lon, d, m: d.includes('/') && d.slice(0, 7) != d.split('/')[1].slice(0, 7) ? 0 : +d.slice(5, 7), y: +d.slice(0, 4), y9: +(d.split('/')[1] || d).slice(0, 4), u, c, q, cap, lic, pic, plic, acc, set: src ? D.sets[src - 1] : null, k: src ? D.sets[src - 1].k : 'inat', src, qty, ev, grp: src ? src + '|' + c : '' }));
// Статуси: регіональний перелік діє лише у своїй області
const OBL = { Д: 'Дніпропетровська', Х: 'Херсонська', М: 'Миколаївська', О: 'Одеська' };
const ISA = {
  rb: o => o.t.rb, be: o => o.t.be, rg: o => (o.t.rg || '').includes(D.cem[o.c].oblast[0]),
  pr: o => o.t.rb || o.t.be || ISA.rg(o), iv: o => o.t.iv, tr: o => o.t.tr, al: o => o.t.al, hs: o => o.t.hs
};
const is = (o, k) => !!(o.t && ISA[k](o));
const STN = { pr: 'Охоронювані', rb: 'Червона книга України', be: 'Бернська конвенція, Резолюція 6', rg: 'Регіональний перелік', iv: 'Інвазійні', tr: 'Трансформери', al: 'Чужорідні', hs: 'Спеціалісти оселищ' };
const tags = (t, c) => [t.rb && ['rb', 'Червона книга України'], t.be && ['rg', 'Бернська конвенція, Резолюція 6'],
  t.rg && (c == null ? ['rg', 'Регіональні переліки: ' + [...t.rg].map(x => OBL[x]).join(', ')] : t.rg.includes(D.cem[c].oblast[0]) && ['rg', D.cem[c].oblast + ' обл.: регіональний перелік']),
  t.tr && ['tr', 'Трансформер'], t.iv && ['iv', 'Інвазійний'], t.ar && ['', t.ar]].filter(Boolean).map(([k, n]) => `<span class="tag ${k}">${esc(n)}</span>`).join('');
const KEYS = { obl: '', g: '', st: '', y1: '', y2: '', q: '', u: '', w: false };
const S = { tab: 'cem', cem: -1, sp: '', text: '', months: [], n: 60, base: 'auto', src: ['inat', 'flora', 'oth'], grp: '', met: 'sp', th: '', ...KEYS };
let F = O;

const pass = (o, skip) =>
  (skip == 'cem' || S.cem < 0 || o.c == S.cem) && (!S.sp || o.t && (o.t.sp || o.t.n) == S.sp) &&
  (!S.obl || D.cem[o.c].oblast == S.obl) && (!S.g || o.t && o.t.g == S.g) &&
  (!S.st || is(o, S.st)) && (skip == 'm' || !S.months.length || S.months.includes(o.m)) &&
  (S.src.includes(o.k)) && (!S.grp || o.grp == S.grp) && (!S.y1 || o.y9 >= +S.y1) && (!S.y2 || o.y && o.y <= +S.y2) &&
  (S.q === '' || o.q == +S.q) && (S.u === '' || o.u == +S.u) && (!S.w || !o.cap);
const spSet = a => new Set(a.map(o => o.t && o.t.sp).filter(Boolean));

// ---------- Мапа ----------
const map = L.map('map', { zoomControl: false, maxZoom: 19, minZoom: 5.5, zoomSnap: .5, maxBounds: [[42, 18], [54, 44]] });
L.control.zoom({ position: 'bottomright', zoomInTitle: 'Наблизити', zoomOutTitle: 'Віддалити' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
map.attributionControl.setPrefix(false).addAttribution('<a href="https://www.inaturalist.org">iNaturalist</a> · <a href="https://www.gbif.org">GBIF</a> · Natural Earth');
map.createPane('base').style.zIndex = 150;
map.createPane('rel').style.zIndex = 140;
map.createPane('theme').style.zIndex = 220;
map.createPane('bord').style.zIndex = 250;
const svg = L.svg({ pane: 'base' }), svg2 = L.svg({ pane: 'bord' }), svgT = L.svg({ pane: 'theme' }), cv = L.canvas({ tolerance: 6 });
const gj = (g, style, r = svg) => L.geoJSON(g, { interactive: false, renderer: r, pane: r == svg ? 'base' : 'bord', style });
const land = L.layerGroup([
  gj(B.land, { fillColor: 'var(--oth)', fillOpacity: 1, color: 'var(--bord)', weight: .7 }),
  gj(B.ua, { fillColor: 'var(--ua)', fillOpacity: 1, stroke: false }),
  gj(B.obl, { color: 'var(--bord)', weight: .7, opacity: .6, dashArray: '3 3' }),
  gj(B.riv, { color: 'var(--riv)', weight: 1.2 }),
  gj(B.lak, { fillColor: 'var(--riv)', fillOpacity: 1, stroke: false })]);
const border = gj(B.ua, { fill: false, color: 'var(--ink)', weight: 1.3, opacity: .7 }, svg2);
// Усі обласні центри та Сімферополь
const cities = L.layerGroup([['Рівне', 50.62, 26.25], ['Хмельницький', 49.42, 26.99], ['Вінниця', 49.23, 28.47], ['Тернопіль', 49.55, 25.59], ['Одеса', 46.47, 30.73], ['Миколаїв', 46.97, 32.0], ['Херсон', 46.635, 32.617], ['Київ', 50.45, 30.52], ['Сімферополь', 44.95, 34.1], ['Дніпро', 48.46, 35.04], ['Донецьк', 48, 37.8], ['Житомир', 50.25, 28.66], ['Запоріжжя', 47.84, 35.14], ['Івано-Франківськ', 48.92, 24.71], ['Кропивницький', 48.51, 32.26], ['Луганськ', 48.57, 39.31], ['Луцьк', 50.75, 25.33], ['Львів', 49.84, 24.03], ['Полтава', 49.59, 34.55], ['Суми', 50.91, 34.8], ['Ужгород', 48.62, 22.29], ['Харків', 49.99, 36.23], ['Черкаси', 49.44, 32.06], ['Чернівці', 48.29, 25.94], ['Чернігів', 51.49, 31.29]]
  .map(([n, a, b]) => L.marker([a, b], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'city', html: `<span>${n}</span>`, iconSize: null, iconAnchor: [3, 7] }) })));

// ---------- Тематичні шари ----------
const LY = window.LAYERS || {}, THEME = {
  bohn: window.BOHN && { t: 'Рослинність (Bohn et al.)', d: window.BOHN, cr: 'Bohn et al. 2003, BfN' },
  biome: { t: 'Біоми (Loidi, Vynokurov)', d: LY.biome, cr: '<a href="https://doi.org/10.3897/VCS.99167">Loidi et al. 2023</a>' },
  phyto: { t: 'Фітогеографічні райони', d: LY.phyto, cr: '<a href="https://doi.org/10.5281/zenodo.14453297">Гелюта 1989</a>' },
  prot: window.PROTECTED && { t: 'ПЗФ і Смарагдова мережа', d: window.PROTECTED.d, cr: 'ПЗФ: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, Смарагдова мережа: CoE/EEA' },
  relief: { t: 'Висоти над рівнем моря', cr: 'Рельєф: SRTM, GMTED2010, ETOPO1 (Tilezen)' }
};
const themeLayer = {};
function theme(k) {
  if (S.th && themeLayer[S.th]) themeLayer[S.th].remove();
  S.th = k; const T = THEME[k]; $('theme').value = k; $('map').classList.toggle('rel', k == 'relief');
  if (T) {
    themeLayer[k] = themeLayer[k] || (k == 'relief'
      ? L.imageOverlay('data/relief.jpg', [[43.06888777, 21.09375], [53.33087298, 42.1875]], { pane: 'rel', attribution: T.cr })
      : L.layerGroup(T.d.map(x => L.geoJSON(x.g, { interactive: false, renderer: svgT, pane: 'theme', attribution: T.cr, style: { fillColor: x.h, fillOpacity: 1, color: '#fff', weight: .6 } }))));
    themeLayer[k].addTo(map);
  }
  onZoom();
}
const inRing = (x, y, g) => g.reduce((k, a, i) => { const b = g[(i || g.length) - 1]; return (a[1] > y) != (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0] ? !k : k; }, false);
const hitTheme = ll => S.th && THEME[S.th].d && THEME[S.th].d.filter(x => (x.g.type == 'Polygon' ? [x.g.coordinates] : x.g.coordinates).some(p => inRing(ll.lng, ll.lat, p[0]) && !p.slice(1).some(h => inRing(ll.lng, ll.lat, h))));
map.on('click', e => { const v = hitTheme(e.latlng) || [], x = v[0]; if (x) L.popup(POP).setLatLng(e.latlng).setContent(S.th == 'prot' ? v.map(y => `<p><b>${esc(y.u)}</b><br>${esc(y.z)}${y.c ? ', ' + esc(y.c) : ''}</p>`).join('') : `<p><b>${esc(S.th == 'phyto' ? x.u : x.c + (x.u ? '. ' + x.u : ''))}</b></p>${x.z ? `<p>${esc(x.z)}</p>` : x.n != x.u ? `<p lang="en">${esc(x.n)}</p>` : ''}`).openOn(map); });
function themeKey() {
  if (!S.th) return '';
  if (S.th == 'relief') return `<b>Висота, м</b><div class="ramp"></div><div class="rl"><span>0</span><span>100</span><span>200</span><span>500</span><span>2000</span></div>`;
  if (S.th == 'prot') return '<b>Охорона природи</b><div><i style="background:#3f9b3a;border-radius:2px"></i>ПЗФ (OpenStreetMap)</div><div><i style="background:#1fa3a3;border-radius:2px"></i>Смарагдова мережа</div><span class="hint">Перелік неповний: лише південь, а Смарагдова мережа лише приморська. Натисніть на мапу, щоб побачити назву.</span>';
  const b = map.getBounds(), see = x => (x.g.type == 'Polygon' ? [x.g.coordinates] : x.g.coordinates).some(p => { const X = p[0].map(q => q[0]), Y = p[0].map(q => q[1]); return Math.max(...X) > b.getWest() && Math.min(...X) < b.getEast() && Math.max(...Y) > b.getSouth() && Math.min(...Y) < b.getNorth(); });
  const v = THEME[S.th].d.filter(x => x.u && see(x)).sort((a, b) => /^M/.test(b.c) - /^M/.test(a.c) || /причорн/i.test(b.z || '') - /причорн/i.test(a.z || '') || 0);
  return `<b>${THEME[S.th].t}</b><div class="tk">${v.map(x => `<div><i style="background:${x.h};border-radius:2px"></i><span>${esc(S.th == 'bohn' ? x.c + ' ' + x.u : x.u)}</span></div>`).join('')}</div><span class="hint">Натисніть на мапу, щоб побачити одиницю.</span>`;
}

const TILE = {
  sat: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Знімки: Esri, Maxar, Earthstar Geographics'],
  osm: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>']
};
const tl = (k, o) => L.tileLayer(TILE[k][0], { attribution: TILE[k][1], maxZoom: 19, maxNativeZoom: k == 'sat' ? 18 : 19, ...o });
const tiles = { auto: tl('sat', { minZoom: 12 }), sat: tl('sat'), osm: tl('osm') };
let online = false;
const near = () => map.getZoom() >= 12;
function setBase(k) {
  S.base = k;
  Object.values(tiles).forEach(t => t.remove());
  if (online && tiles[k]) tiles[k].addTo(map);
  $('bases').innerHTML = [['auto', 'Авто'], ['map', 'Схема'], ['sat', 'Супутник'], ['osm', 'OSM']].map(([a, b]) => `<button data-b="${a}" aria-pressed="${a == k}">${b}</button>`).join('');
  onZoom();
}
// Перевіряємо, чи доступні зовнішні підкладки; якщо ні, лишається вбудована схема
const probe = new Image();
probe.onload = () => { online = true; $('bases').hidden = false; setBase(S.base); };
probe.src = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/22/37';

const shapes = L.layerGroup().addTo(map), dots = L.layerGroup().addTo(map);
let C = {};
const colour = o => is(o, 'rb') ? C.rb : is(o, 'pr') ? C.rg : is(o, 'tr') ? C.tr : is(o, 'iv') ? C.al : C.iris;
// Показники для списку цвинтарів і кіл на мапі
const MET = {
  sp: ['Усі види', s => s.sp, 'iris'], pr: ['Охоронювані види', s => s.pr, 'rg'], rb: ['Види Червоної книги', s => s.rb, 'rb'], hs: ['Спеціалісти оселищ', s => s.hs, 'iris'],
  iv: ['Інвазійні види', s => s.iv, 'al'], tr: ['Види-трансформери', s => s.tr, 'tr'], al: ['Чужорідні види', s => s.al, 'al'],
  ha: ['Площа, га', s => +s.c.i.area_ha || 0, 'iris'], age: ['Рік заснування', s => new Date().getFullYear() - (+s.c.i.year || 9999), 'iris']
};
const mv = s => Math.max(0, MET[S.met][1](s)), mt = s => S.met == 'age' ? s.c.i.year || '' : S.met == 'ha' ? s.c.i.area_ha + ' га' : s.n ? mv(s) : '';
const stats = () => D.cem.map((c, i) => { const a = F2.filter(o => o.c == i); return { i, c, n: a.length, sp: spSet(a).size, pho: spSet(a.filter(o => !o.src)).size, ...Object.fromEntries(Object.keys(ISA).map(k => [k, spSet(a.filter(o => is(o, k))).size])) }; });
let F2 = O, ST = [];

const link = o => (o.src ? 'https://www.gbif.org/occurrence/' : 'https://www.inaturalist.org/observations/') + o.id;
function popGroup(a) { // список GBIF: багато видів в одній координаті
  const o = a[0], el = document.createElement('div'), ev = [...new Set(a.map(x => x.ev))].filter(Boolean), ds = [...new Set(a.map(x => x.d))].filter(Boolean).sort(), rb = [...spSet(a.filter(x => is(x, 'pr')))], iv = [...spSet(a.filter(x => is(x, 'iv')))];
  el.innerHTML = `<p><b>${esc(D.cem[o.c].name)}</b></p><p>${pl(spSet(a).size, 'вид', 'види', 'видів')}, ${esc(ds.map(day).slice(0, 3).join('; '))}</p>${ev.length ? `<p class="hint">Ділянки: ${esc(ev.join(', '))}</p>` : ''}<p></p><p>${esc(D.users[o.u][1])}</p>
    ${rb.length ? `<p><span class="tag rg">Охоронювані: ${rb.length}</span> ${esc(rb.join(', '))}</p>` : ''}${iv.length ? `<p><span class="tag iv">Інвазійні: ${iv.length}</span> ${esc(iv.join(', '))}</p>` : ''}<p class="hint">${esc(o.set.t)}</p><p><a href="https://doi.org/${esc(o.set.doi)}">Набір на GBIF</a></p><button class="big" data-g="${esc(o.grp)}">Показати ці види</button>`;
  return el;
}
function popup(o) {
  const t = o.t, k = t ? t.th : -1, th = k >= 0 ? `<div class="th" style="background-position:${-(k % 24) * 75}px ${-Math.floor(k / 24) * 75}px"></div><p class="hint">Фото виду: ${esc(t.tc)}</p>` : '';
  const el = document.createElement('div');
  el.innerHTML = `<div class="pic">${th}</div><p><em><b>${esc(t ? t.n : 'Не визначено')}</b></em></p>${t && t.uk ? `<p>${esc(t.uk)}</p>` : ''}
    ${t ? '<p>' + tags(t, o.c) + '</p>' : ''}<p>${esc([t && t.f, D.cem[o.c].name].filter(Boolean).join(' · '))}</p>
    <p>${esc([day(o.d), D.users[o.u][1]].filter(Boolean).join(', '))}</p><p class="hint">${o.src ? esc(o.set.t) : Q[o.q]}${o.qty ? ', бал рясності ' + esc(o.qty) : ''}${o.cap ? ', культивована' : ''}${o.acc ? ', точність ' + o.acc + ' м' : ''}</p>
    <a href="${link(o)}">Відкрити в ${o.src ? 'GBIF' : 'iNaturalist'}</a>`;
  if (o.pic) { // власне фото спостереження, якщо зовнішні зображення доступні
    const [p, x] = o.pic.split('.'), im = new Image(); im.className = 'ph'; im.alt = t ? t.n : '';
    im.onload = () => { const h = el.querySelector('.pic'); h.replaceChildren(im); const c = document.createElement('p'); c.className = 'hint'; c.textContent = `Фото: ${D.users[o.u][1]}, ${o.plic.toUpperCase().replace('CC-', 'CC ')}`; h.append(c); if (map._popup) map._popup.update(); };
    im.src = `https://inaturalist-open-data.s3.amazonaws.com/photos/${p}/small.${x}`;
  }
  return el;
}
const POP = { minWidth: 220, autoPanPaddingTopLeft: [10, 66], autoPanPaddingBottomRight: [150, 10] };

function drawMap() {
  shapes.clearLayers(); dots.clearLayers();
  const z = map.getZoom(), close = near(), mx = Math.max(.01, ...ST.map(mv));
  for (const s of ST) {
    if (S.obl && s.c.oblast != S.obl) continue;
    const ll = s.c.ring.map(p => [p[1], p[0]]), tip = `${esc(s.c.name)}: ${S.met == 'sp' ? pl(s.sp, 'вид', 'види', 'видів') : MET[S.met][0].toLowerCase() + ' ' + (mt(s) || 0)}`;
    if (close) L.polygon(ll, { renderer: cv, color: online && S.base != 'map' ? '#fff' : C.ink, weight: 2, fillColor: C.iris, fillOpacity: .08 }).bindTooltip(tip, { sticky: true }).addTo(shapes);
    else {
      const m = L.circleMarker([s.c.lat, s.c.lon], { renderer: cv, radius: (3 + 14 * Math.sqrt(mv(s) / mx)) * (z < 7 ? .5 : 1), color: mv(s) ? C.bg : C[MET[S.met][2]], weight: s.i == S.cem ? 4 : 1.5, fillColor: C[MET[S.met][2]], fillOpacity: mv(s) ? .85 : 0 });
      m.bindTooltip(z >= 10 ? esc(s.c.name) : tip, { permanent: z >= 10, direction: 'right', offset: [8, 0] }).on('click', () => pick(s.i)).addTo(shapes);
    }
  }
  if (close) {
    const gr = new Map(); F.forEach(o => o.src && gr.set(o.grp, [...(gr.get(o.grp) || []), o]));
    const av = (a, k) => a.reduce((s, o) => s + o[k], 0) / a.length, nth = {}; // один квадрат на набір; квадрати одного цвинтаря стоять поруч
    for (const a of [...gr.values()].sort((x, y) => y.length - x.length)) L.marker([av(a, 'lat'), av(a, 'lon')], { title: a[0].set.t, icon: L.divIcon({ className: 'lst ' + a[0].k, html: '<b>' + (spSet(a).size || a.length) + '</b>', iconSize: [36, 26], iconAnchor: [18, 13 - 30 * (nth[a[0].c] = (nth[a[0].c] ?? -1) + 1)] }) }).bindPopup(() => popGroup(a), { ...POP, minWidth: 260, maxWidth: 280, maxHeight: 330 }).addTo(dots);
  }
  if (close) for (const o of F.filter(o => !o.src).sort((a, b) => is(a, 'pr') - is(b, 'pr') || is(a, 'iv') - is(b, 'iv')))
    L.circleMarker([o.lat, o.lon], { renderer: cv, radius: is(o, 'pr') || is(o, 'iv') ? 7 : 5.5, color: C.bg, weight: 1.2, fillColor: colour(o), fillOpacity: .95 }).bindPopup(() => popup(o), POP).addTo(dots);
  const dot = (v, n) => `<div><i style="background:var(--${v})"></i>${n}</div>`;
  const lg = close
    ? dot('iris', 'Знахідка iNaturalist') + dot('rb', 'Червона книга України') + dot('rg', 'Інший охоронюваний') + dot('al', 'Інвазійний') + dot('tr', 'Трансформер') + '<div><i class="sq"></i>Список GBIF, кількість видів</div>'
    : dot(MET[S.met][2], MET[S.met][0]) + `<span class="hint">Більше коло: ${S.met == 'age' ? 'старіший цвинтар' : S.met == 'ha' ? 'більша площа' : 'більше видів'}</span>`;
  const was = $('leg').firstElementChild; $('leg').innerHTML = `<details${(was ? was.open : innerWidth > 860) ? ' open' : ''}><summary>Легенда</summary>${lg}${themeKey()}</details>`;
}
// Підписи міст: праворуч, ліворуч, над або під точкою; якщо місця немає, лишається сама точка
function labels() {
  const box = [], hit = r => box.some(b => r.left < b.right + 3 && r.right > b.left - 3 && r.top < b.bottom && r.bottom > b.top);
  cities.eachLayer(m => { const e = m.getElement(); if (!e) return;
    const ok = ['', 'l', 't', 'b', 'no'].find(c => { e.classList.remove('l', 't', 'b', 'no'); if (c) e.classList.add(c); return c == 'no' || !hit(e.firstChild.getBoundingClientRect()); });
    if (ok != 'no') box.push(e.firstChild.getBoundingClientRect()); });
}
let wasNear;
function onZoom() {
  const n = near(), photo = online && (S.base == 'sat' || S.base == 'osm');
  $('map').classList.toggle('near', n); $('map').classList.toggle('photo', photo || n && online && S.base == 'auto');
  const show = (l, on) => on ? l.addTo(map) : l.remove();
  show(land, !n && !photo); show(border, !n); show(cities, !n && !photo);
  $('map').classList.toggle('far', map.getZoom() < 6.5); labels(); drawMap(); wasNear = n;
}
function home() { map.fitBounds(L.latLngBounds(D.cem.map(c => [c.lat, c.lon])), { padding: [26, 26], animate: false }); }
function zoomTo(i) { map.fitBounds(L.latLngBounds(D.cem[i].ring.map(p => [p[1], p[0]])).pad(.35), { animate: false, maxZoom: 17.5 }); }
function pick(i) {
  S.cem = S.cem == i ? -1 : i; S.n = 60; S.grp = '';
  history.replaceState(null, '', S.cem < 0 ? location.pathname + location.search : '#' + D.cem[i].id);
  if (S.cem < 0) home(); else zoomTo(i);
  render(); document.querySelector('aside').scrollTop = 0;
}

// ---------- Паспорт цвинтаря ----------
const five = v => v === undefined ? '' : +v ? v + ' з 5' : 'немає';
function site(s) {
  const i = s.c.i || {}, yes = v => v === undefined ? '' : +v ? 'так' : 'ні';
  const list = k => [...spSet(F2.filter(o => o.c == s.i && is(o, k)))].sort().map(n => `<button class="lnk" data-s="${esc(n)}">${esc(n)}</button>`).join(', ');
  const rows = [['Засновано', i.year], ['Площа', i.area_ha && i.area_ha + ' га'], ['Розташування', { village: 'село', city: 'місто' }[i.type]], ['Є курган', yes(i.kurgan)], ['Висота', i.elev_m && i.elev_m + ' м'], ['На схилі', yes(i.slope)], ['Степ у радіусі 1 км', i.steppe1km_ha && i.steppe1km_ha + ' га'],
    ['Діючі поховання', yes(i.active)], ['Догляд', five(i.care)], ['Косіння', five(i.mowing)], ['Вирубування чагарників', five(i.shrubcut)], ['Заліснення', five(i.trees)], ['Засмічення', five(i.litter)], ['Перепоховання', five(i.reburials)], ['Випас', yes(i.grazing)], ['Пожежі', yes(i.burning)],
    ...((LY.site || {})[s.c.id] ? (([v, n, b, f]) => [['Природна рослинність', v + ' (Bohn et al.)'], ['Біом', b], ['Фітогеографічний район', f]])(LY.site[s.c.id]) : []),
    ...(((window.PROTECTED || {}).site || {})[s.c.id] || []).map((v, k) => [['ПЗФ', 'Смарагдова мережа'][k], v]),
    ['Ґрунт', i.soil], ['Гумус', i.humus && i.humus + ' %'], ['pH', i.ph]].filter(r => r[1]);
  const idx = [['IS', 'синантропізації'], ['IAp', 'апофітизації'], ['IAn', 'антропофітизації'], ['IArch', 'археофітизації'], ['IKen', 'кенофітизації'], ['IM', 'модернізації']].filter(r => i[r[0]] !== undefined);
  const sec = (k, v, n) => { const l = list(k); return l ? `<h3><span class="tag ${v}">${n}: ${s[k]}</span></h3><p class="sps">${l}</p>` : ''; };
  return `<h2>${esc(s.c.name)}</h2>${sec('pr', 'rg', 'Охоронювані види')}${sec('iv', 'iv', 'Інвазійні види')}${sec('tr', 'tr', 'З них трансформери')}
    ${i.communities ? `<h3>Угруповання Зеленої книги</h3><ul>${i.communities.split('; ').map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <h3>Опис</h3><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>
    ${idx.length ? `<h3>Індекси антропогенних змін флори, %</h3><div class="idx">${idx.map(([k, n]) => `<span>${n}</span><span class="bar"><i style="width:${Math.min(100, i[k])}%"></i></span><b>${esc(i[k])}</b>`).join('')}</div>` : ''}<h2>Усі цвинтарі</h2>`;
}

// ---------- Панелі ----------
function species(a) {
  const m = new Map();
  for (const o of a) if (o.t) { const k = o.t.sp || o.t.n; let e = m.get(k); if (!e) m.set(k, e = { k, t: o.t, n: 0, c: new Set() }); if (o.t.n == k || e.t.th < 0) e.t = o.t; e.n++; e.c.add(o.c); }
  return [...m.values()].sort((x, y) => !!y.t.sp - !!x.t.sp || y.c.size - x.c.size || y.n - x.n || x.k.localeCompare(y.k));
}
const more = n => n > S.n ? `<button class="more" data-more>Показати ще (${n - S.n})</button>` : '';

function render() {
  F = O.filter(o => pass(o)); F2 = O.filter(o => pass(o, 'cem')); ST = stats();
  const chips = [], add = (k, t) => chips.push(`<button data-x="${k}">${esc(t)} ×</button>`);
  if (S.cem >= 0) add('cem', D.cem[S.cem].name); if (S.sp) add('sp', S.sp);
  if (S.grp) { const o = O.find(x => x.grp == S.grp); add('grp', 'Набір: ' + (o.set.t.length > 48 ? o.set.t.slice(0, 46) + '…' : o.set.t)); }
  if (S.src.join() != 'inat,flora,oth') add('src', 'Джерела: ' + (S.src.map(k => SRC[k].replace('GBIF: ', '')).join(', ') || 'жодного'));
  if (S.obl) add('obl', S.obl + ' обл.'); if (S.g) add('g', S.g); if (S.st) add('st', STN[S.st]);
  if (S.months.length) add('months', S.months.map(m => MON[m - 1]).join(', ')); if (S.y1) add('y1', 'від ' + S.y1); if (S.y2) add('y2', 'до ' + S.y2);
  if (S.q !== '') add('q', Q[S.q]); if (S.u !== '') add('u', D.users[S.u][1]); if (S.w) add('w', 'без культивованих');
  $('sum').innerHTML = `<div class="nums">${[[spSet(F).size, 'вид', 'види', 'видів'], [F.length, 'запис', 'записи', 'записів'], [new Set(F.map(o => o.c)).size, 'цвинтар', 'цвинтарі', 'цвинтарів']].map(a => { const [n, w] = pl(...a).split(' '); return `<span><b>${n}</b>${w}</span>`; }).join('')}</div>` +
    (chips.length ? `<div class="chips">${chips.join('')}<button class="all" data-x="all">Скинути все</button></div>` : '');
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.t == S.tab));
  document.querySelectorAll('aside section').forEach(s => s.hidden = s.id != 'p-' + S.tab);

  $('metric').value = S.met; $('site').innerHTML = S.cem < 0 ? '' : site(ST[S.cem]);
  const mx = Math.max(.01, ...ST.map(mv)), two = S.met == 'sp' && S.src.includes('inat') && S.src.length > 1, bar = MET[S.met][2];
  $('cems').innerHTML = (two ? '<p class="key"><i></i>є в iNaturalist <i class="g"></i>лише в GBIF</p>' : '') + [...ST].filter(s => !S.obl || s.c.oblast == S.obl).sort((a, b) => mv(b) - mv(a) || a.c.name.localeCompare(b.c.name, 'uk')).map(s =>
    `<button class="row${s.i == S.cem ? ' on' : ''}" data-c="${s.i}"><span class="t"><span>${esc(s.c.name)}</span><span>${esc(mt(s))}</span></span><span class="bar">${two ? `<i style="width:${s.pho / mx * 100}%"></i><i class="g" style="width:${(s.sp - s.pho) / mx * 100}%"></i>` : `<i style="width:${mv(s) / mx * 100}%;background:var(--${bar})"></i>`}</span><small>${esc(s.c.oblast)} обл. · ${s.n ? `видів ${s.sp}, охоронюваних ${s.pr}, інвазійних ${s.iv}` : 'немає записів'}</small></button>`).join('');

  const mc = Array(13).fill(0); O.forEach(o => pass(o, 'm') && mc[o.m || 0]++);
  const mm = Math.max(1, ...mc.slice(1));
  $('months').className = S.months.length ? '' : 'none';
  $('months').innerHTML = MON.map((n, i) => `<button data-m="${i + 1}" aria-pressed="${S.months.includes(i + 1)}" title="${mc[i + 1]}" aria-label="${n}: ${mc[i + 1]}"><i style="height:${mc[i + 1] / mm * 66}px"></i>${n}</button>`).join('');
  $('srcs').innerHTML = Object.entries(SRC).map(([k, t]) => `<label class="chk"><input type="checkbox" id="src-${k}" data-src="${k}"${S.src.includes(k) ? ' checked' : ''}><span>${t}<small>${pl(O.filter(o => o.k == k).length, 'запис', 'записи', 'записів')}</small></span></label>`).join('');
  for (const k in KEYS) { const e = $('f-' + k); e.type == 'checkbox' ? e.checked = S[k] : e.value = S[k]; }

  const q = S.text.toLowerCase().trim(), sp = species(S.sp ? O.filter(o => { const s = S.sp; S.sp = ''; const r = pass(o); S.sp = s; return r; }) : F).filter(e => !q || [e.k, e.t.uk, e.t.f, e.t.sy].join(' ').toLowerCase().includes(q));
  if (S.tab == 'spc') $('splist').innerHTML = `<p class="hint">${sp.length ? 'Натисніть вид, щоб побачити його цвинтарі на мапі. Таксони, визначені лише до роду чи вище, стоять у кінці.' : 'Нічого не знайдено. Спробуйте латинську назву або скиньте фільтри.'}</p>` + sp.slice(0, S.n).map(e => {
    const k = e.t.th; return `<button class="row sp${e.k == S.sp ? ' on' : ''}" data-s="${esc(e.k)}"><span class="th" title="Фото: ${esc(e.t.tc || 'немає')}" style="${k < 0 ? 'background-image:none' : `background-position:${-(k % 24) * 56}px ${-Math.floor(k / 24) * 56}px`}"></span><span><em>${esc(e.k)}</em><small>${esc([e.t.uk, e.t.f].filter(Boolean).join(' · '))}</small>${e.t.sy ? `<small>= ${esc(e.t.sy)}</small>` : ''}<small>${tags(e.t)}</small>${e.k == S.sp && e.t.tc ? `<small>Фото: ${esc(e.t.tc)}</small>` : ''}</span><small>${pl(e.c.size, 'цвинтар', 'цвинтарі', 'цвинтарів')}</small></button>`; }).join('') + more(sp.length);
  if (S.tab == 'rec') { const r = [...F].sort((a, b) => b.d.localeCompare(a.d)); $('p-rec').innerHTML = r.slice(0, S.n).map(o => `<button class="row" data-o="${o.id}"><span class="t"><em>${esc(o.t ? o.t.n : 'Не визначено')}</em></span><small>${esc(day(o.d))} · ${esc(D.cem[o.c].name)} · ${o.src ? 'GBIF' : esc(D.users[o.u][1])}</small></button>`).join('') + more(r.length) || '<p>За цими фільтрами записів немає.</p>'; }
  drawMap();
}

// ---------- Завантаження ----------
const csv = a => '\ufeff' + a.map(r => r.map(v => /[",\n]/.test(v = String(v ?? '')) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\r\n');
const FILES = {
  dwc() {
    const H = ['occurrenceID', 'basisOfRecord', 'scientificName', 'taxonRank', 'family', 'vernacularName', 'eventDate', 'decimalLatitude', 'decimalLongitude', 'geodeticDatum', 'coordinateUncertaintyInMeters', 'countryCode', 'stateProvince', 'locality', 'locationID', 'recordedBy', 'identificationVerificationStatus', 'degreeOfEstablishment', 'license', 'redBookUkraine', 'bernConvention', 'regionalRedList', 'invasive', 'transformer', 'organismQuantity', 'eventID', 'datasetName', 'datasetDOI'];
    return ['cemeteries_occurrences.csv', csv([H, ...F.filter(o => REUSE(o.lic) && o.t).map(o => [link(o), o.k == 'dna' ? 'MaterialSample' : o.src ? '' : 'HumanObservation', o.t.n, o.t.r, o.t.f, o.t.uk, o.d, o.lat, o.lon, 'WGS84', o.acc || '', 'UA', D.cem[o.c].oblast + ' область', D.cem[o.c].name, D.cem[o.c].id, D.users[o.u][1], ['research', 'needs_id', 'casual', ''][o.q], o.cap ? 'cultivated' : '', o.lic.toUpperCase(), o.t.rb, o.t.be || 0, +is(o, 'rg'), +!!o.t.iv, o.t.tr || 0, o.qty, o.ev, o.src ? o.set.t : 'iNaturalist', o.src ? o.set.doi : ''])]), 'text/csv'];
  },
  mat() {
    const cs = [...new Set(F.map(o => o.c))].sort((a, b) => a - b), sp = species(F.filter(o => o.t && o.t.sp)).sort((a, b) => a.k.localeCompare(b.k));
    return ['cemeteries_species_matrix.csv', csv([['scientificName', ...cs.map(c => D.cem[c].id + ' ' + D.cem[c].name)], ...sp.map(e => [e.k, ...cs.map(c => +e.c.has(c))])]), 'text/csv'];
  },
  geo: () => ['cemeteries.geojson', JSON.stringify({ type: 'FeatureCollection', features: ST.filter(s => !S.obl || s.c.oblast == S.obl).map(s => ({ type: 'Feature', properties: { id: s.c.id, name: s.c.name, oblast: s.c.oblast, contour_ha: s.c.ha, species: s.sp, records: s.n, redbook_species: s.rb, protected_species: s.pr, invasive_species: s.iv, transformer_species: s.tr, ...s.c.i }, geometry: { type: 'Polygon', coordinates: [s.c.ring] } })) }), 'application/geo+json']
};
async function save(k) {
  const [filename, data, type] = FILES[k](), msg = $('dlmsg');
  try {
    if (window.claude && claude.use) { const d = await claude.use('downloads'); if (!d) throw 0; await d.save({ filename, data }); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    msg.textContent = 'Файл готовий: ' + filename;
  } catch (e) { msg.textContent = 'Файл не збережено. Спробуйте ще раз або відкрийте портал на власному хостингу.'; }
}

// ---------- Події ----------
const opt = (a, all) => `<option value="">${all}</option>` + a.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
const uniq = a => [...new Set(a)].filter(Boolean).sort(), ys = uniq(O.map(o => o.y)).map(y => [y, y]);
$('f-obl').innerHTML = opt(uniq(D.cem.map(c => c.oblast)).map(x => [x, x]), 'Усі області');
$('f-g').innerHTML = opt(uniq(D.taxa.map(t => t.g)).map(x => [x, x]), 'Усі групи');
$('f-y1').innerHTML = opt(ys, 'Від'); $('f-y2').innerHTML = opt(ys, 'До');
$('f-u').innerHTML = opt(D.users.map((u, i) => [i, u[1], u[0]]).filter(u => u[2]).sort((a, b) => a[1].localeCompare(b[1], 'uk')), 'Усі спостерігачі');
$('meta').textContent = `Дані станом на ${D.meta.updated.split('-').reverse().join('.')}: ${O.filter(o => !o.src).length} спостережень iNaturalist і ${O.filter(o => o.src).length} записів GBIF, ${D.cem.length} контурів.`;
$('sets').innerHTML = [...D.sets].sort((a, b) => b.n - a.n).map(x => `<li>${esc(x.cite)} <span class="hint">(${pl(x.n, 'запис', 'записи', 'записів')}, ${esc(x.lic)})</span></li>`).join('').replace(/https:\/\/doi\.org\/[\w./-]*\w/g, u => `<a href="${u}">${u}</a>`);
for (const k in KEYS) $('f-' + k).addEventListener('change', e => { S[k] = e.target.type == 'checkbox' ? e.target.checked : e.target.value; S.n = 60; render(); });
$('s-q').addEventListener('input', e => { S.text = e.target.value; S.n = 60; render(); });
document.addEventListener('change', e => { const k = e.target.dataset.src; if (!k) return; S.src = Object.keys(SRC).filter(x => x == k ? e.target.checked : S.src.includes(x)); S.n = 60; render(); $('src-' + k).focus(); });
$('metric').innerHTML = Object.entries(MET).map(([k, m]) => `<option value="${k}">${m[0]}</option>`).join('');
$('metric').onchange = e => { S.met = e.target.value; render(); };
$('theme').innerHTML = '<option value="">Без тематичного шару</option>' + Object.entries(THEME).filter(x => x[1]).map(([k, x]) => `<option value="${k}">${x.t}</option>`).join('');
$('theme').onchange = e => theme(e.target.value);
map.on('moveend', () => { if (S.th && S.th != 'relief') drawMap(); });
$('home').onclick = () => { if (S.cem >= 0) pick(S.cem); else home(); };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.t) { S.tab = d.t; S.n = 60; render(); document.querySelector('aside').scrollTop = 0; }
  else if (d.c) pick(+d.c);
  else if (d.s) { S.sp = S.sp == d.s ? '' : d.s; if (S.cem < 0) home(); render(); }
  else if (d.g) { S.grp = d.g; S.cem = O.find(o => o.grp == d.g).c; S.tab = 'spc'; S.n = 60; map.closePopup(); render(); }
  else if (d.m) { const m = +d.m; S.months = S.months.includes(m) ? S.months.filter(x => x != m) : [...S.months, m].sort((a, b) => a - b); render(); }
  else if (d.b) setBase(d.b);
  else if (d.dl) save(d.dl);
  else if ('more' in d) { S.n += 60; render(); }
  else if (d.o) { const o = O.find(x => x.id == d.o); map.setView([o.lat, o.lon], 17, { animate: false }); L.popup(POP).setLatLng([o.lat, o.lon]).setContent(popup(o)).openOn(map); }
  else if (d.x) {
    if (d.x == 'all') { Object.assign(S, KEYS, { sp: '', months: [], grp: '', src: ['inat', 'flora', 'oth'] }); if (S.cem >= 0) return pick(S.cem); }
    else if (d.x == 'cem') return pick(S.cem);
    else if (d.x == 'src') S.src = ['inat', 'flora', 'oth'];
    else S[d.x] = d.x == 'months' ? [] : d.x == 'w' ? false : '';
    render();
  }
});
const recolour = () => { for (const k of ['iris', 'rb', 'rg', 'al', 'tr', 'bg', 'ink']) C[k] = css('--' + k); };
const fromHash = () => { const i = D.cem.findIndex(c => c.id == location.hash.slice(1)); if (i >= 0 && i != S.cem) pick(i); };
const start = saved => {
  Object.assign(S, saved || {}); $('s-q').value = S.text; recolour(); home(); render(); setBase(S.base); if (S.th) theme(S.th);
  map.on('zoomend', onZoom); if (S.cem >= 0) zoomTo(S.cem); fromHash(); addEventListener('hashchange', fromHash);
  const re = () => { recolour(); drawMap(); };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', re);
  new MutationObserver(re).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  let first = 1; new ResizeObserver(() => { map.invalidateSize(); if (first-- > 0 && S.cem < 0) home(); }).observe($('map'));
};
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => S);
hot && hot.ready ? hot.ready(start) : start(hot && hot.data);
}
