'use strict';
// 3D globe, controls, table and chart. Two exclusive modes: one scene from its metadata, or example passes.
{
const SC_COL = 0xb5179e;
const st = { mode: 'scene', sat: 'ALOS-1', side: { '1': true, '-1': true }, dir: { A: true, D: true },
             yr: 2015, lat: 5, lon: -55, al: 34.3, hs: 350, lines: true, epb: true };
const REG = [{ n: 'South America', lon: -55 }, { n: 'Africa', lon: 15 }, { n: 'Southeast Asia', lon: 105 }, { n: 'Pacific', lon: -160 }];
// Each example pass has a fixed node longitude, relative to the chosen longitude (region buttons are presets of it), so that hiding one pass never moves the others.
// West to east: Asc. left, Desc. right (both swaths to the west), Asc. right, Desc. left (both swaths to the east): no overlap.
const CASES = [
  { n: 'Asc. left', asc: true, side: -1, dash: true, off: -33 },
  { n: 'Asc. right', asc: true, side: 1, dash: false, off: 11 },
  { n: 'Desc. right', asc: false, side: 1, dash: false, off: -11 },
  { n: 'Desc. left', asc: false, side: -1, dash: true, off: 33 }];
let SC = null, SCO = null;   // placed scene pass, parsed scene metadata

// active example passes
function examples() {
  if (st.mode !== 'examples') return [];
  const s = SATS[st.sat], o = orbit(s.H, s.inc, s.lam, s.Daz);
  const a = CASES.filter(c => st.side[c.side] && st.dir[c.asc ? 'A' : 'D']);
  a.forEach(c => { Object.assign(c, o); c.lon = st.lon + c.off; });
  return a;
}
const centre = () => st.mode === 'scene' && SCO ? { lat: SCO.lat, lon: SCO.lon } : { lat: st.lat, lon: st.lon };

// colours
// colour of s (Fresnel scales crossed): 1 deep blue, 2 light blue, 4 pale, 8 and more carmine
const STOPS = [[0, [11, 79, 138]], [1, [111, 163, 209]], [2, [228, 217, 227]], [3, [193, 18, 31]]];
function col(s) {
  const x = Math.min(3, Math.max(0, Math.log2(Math.max(s, 1e-6))));
  for (let i = 1; i < STOPS.length; i++) if (x <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (x - a) / (b - a); return ca.map((v, k) => (v + (cb[k] - v) * t) / 255); }
  return STOPS[3][1].map(v => v / 255);
}
const css = c => 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')';
const regime = s => s < N_SHARP ? ['stripes', col(1)] : s < N_BLUR ? ['fading', col(4)] : ['blur', col(8)];
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = x => x.toFixed(1), sg = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));
const ns = (la, lo) => `${f1(Math.abs(la))}° ${la >= 0 ? 'N' : 'S'}, ${f1(Math.abs(lo))}° ${lo >= 0 ? 'E' : 'W'}`;

// ---------- 3D scene ----------
const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
scene.add(cam); scene.add(new THREE.AmbientLight(0xffffff, 0.55));
const dl = new THREE.DirectionalLight(0xffffff, 0.6); dl.position.set(-1, 1, 2); cam.add(dl);
const ctr = new THREE.OrbitControls(cam, renderer.domElement);
ctr.enableDamping = true; ctr.minDistance = 1.06; ctr.maxDistance = 8; ctr.enablePan = false;
const T = v => new THREE.Vector3(v[0] / RE, v[2] / RE, -v[1] / RE);   // ECEF (km) -> scene units (Earth radii, y up)
const earthMat = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 6 });
let WORLD = null, DARK = false;
function paint() {   // equirectangular texture: ocean, land, borders
  const c = document.createElement('canvas'); c.width = 4096; c.height = 2048; const x = c.getContext('2d');
  const P = (a, i) => [(a[i] / 10 + 180) / 360 * 4096, (90 - a[i + 1] / 10) / 180 * 2048];
  const path = a => { x.beginPath(); for (let i = 0; i < a.length; i += 2) { const [u, v] = P(a, i); i ? x.lineTo(u, v) : x.moveTo(u, v); } };
  x.fillStyle = DARK ? '#18202c' : '#e9eef3'; x.fillRect(0, 0, 4096, 2048);
  if (WORLD) {
    x.fillStyle = DARK ? '#2e3746' : '#d8d2c4'; x.strokeStyle = DARK ? '#5d6778' : '#8f8878'; x.lineWidth = 2; x.lineJoin = 'round';
    for (const a of WORLD.land) { path(a); x.closePath(); x.fill(); x.stroke(); }
    x.strokeStyle = DARK ? '#7a8496' : '#7d766a'; x.lineWidth = 1.6;
    for (const a of WORLD.borders) { path(a); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (earthMat.map) earthMat.map.dispose(); earthMat.map = t; earthMat.needsUpdate = true;
}
fetch('data/world.json').then(r => r.json()).then(j => { WORLD = j; paint(); }).catch(() => {});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), earthMat));
function line(pts, color, opts = {}) {
  const g = new THREE.BufferGeometry().setFromPoints(pts.map(T));
  const m = opts.dash ? new THREE.LineDashedMaterial({ color, dashSize: opts.dash, gapSize: opts.dash * 0.7, transparent: true, opacity: opts.op ?? 1 })
                      : new THREE.LineBasicMaterial({ color, transparent: true, opacity: opts.op ?? 1 });
  const l = new THREE.Line(g, m); if (opts.dash) l.computeLineDistances(); return l;
}
const ball = (X, r, color) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshBasicMaterial({ color })); m.position.copy(T(X)); return m; };
const graticule = new THREE.Group(); scene.add(graticule);
for (let la = -75; la <= 75; la += 15) { const p = []; for (let lo = -180; lo <= 180; lo += 3) p.push(ll(la, lo, RE * 1.0008)); graticule.add(line(p, 0x9aa4b2, { op: la === 0 ? 0.9 : 0.35 })); }
for (let lo = -180; lo < 180; lo += 15) { const p = []; for (let la = -90; la <= 90; la += 3) p.push(ll(la, lo, RE * 1.0008)); graticule.add(line(p, 0x9aa4b2, { op: 0.35 })); }
scene.add(line([[0, 0, RE], [0, 0, RE * 1.45]], 0x10131a));
const fl = new THREE.Group(), field = new THREE.Group(), epb = new THREE.Group(), swaths = new THREE.Group(), marks = new THREE.Group();
scene.add(fl, field, epb, swaths, marks);

// labels (HTML over the canvas)
const labs = [];
function lab(txt, cls) { const e = document.createElement('div'); e.className = 'lab ' + (cls || ''); e.textContent = txt; view.appendChild(e); const o = { e, p: [0, 0, 0] }; labs.push(o); return o; }
const show = (o, on) => { o.e.style.display = on ? '' : 'none'; };
const caseLab = CASES.map(c => lab(c.n));
const scLab = lab('Scene', 'sc'), zoneLab = lab('observed area', 'geo');
const lN = lab('geographic N', 'geo'), lM = lab('geomagnetic N', 'geo'), lEq = lab('magnetic equator', 'geo'), lE = lab('bubble flux tubes along B', 'geo');
lN.p = [0, 0, RE * 1.5];

// field: global lines, magnetic equator and dipole axis (epoch only); flux tubes (epoch and centre)
function buildGlobal() {
  fl.clear(); field.clear();
  for (const L of [1.35, 1.8, 2.5, 3.5, 5]) for (let lo = -180; lo < 180; lo += 30) fl.add(line(traceLine(ll(dipLat(lo, RE * L), lo, RE * L), 0.03), 0x6b7280, { op: 0.38 }));
  const q = []; for (let lo = -180; lo <= 180; lo += 3) q.push(ll(dipLat(lo, RE), lo, RE * 1.002)); field.add(line(q, 0xe08a00, { dash: 0.03 }));
  field.add(line([mul(AX, RE), mul(AX, RE * 1.45)], 0x5b2a86)); lM.p = mul(AX, RE * 1.5); fl.visible = st.lines;
}
function buildTubes() {
  epb.clear(); const L0 = centre().lon;
  for (let k = -4; k <= 4; k++) for (const h of [500, 1000]) { const lo = L0 + k * 8; epb.add(line(traceLine(ll(dipLat(lo, RE + h), lo, RE + h)), 0x7b2fb0, { op: 0.7 })); }
  lE.p = ll(dipLat(L0 + 30, RE + 1800), L0 + 30, RE + 1800); lEq.p = ll(dipLat(L0 - 40, RE) - 4, L0 - 40, RE * 1.01);
  epb.visible = st.epb; show(lE, st.epb);
}

// swath (10-50 deg off-nadir), ground track, orbit, satellite, line of sight, cross-swath cut
const ALS = []; for (let a = 10; a <= 50; a++) ALS.push(a);
function drawPass(c, u, al, ink) {
  const u0 = c.asc ? 0 : PI, UM = uMax(c), NA = 60, M = ALS.length, pos = [], cols = [], idx = [];
  for (let i = 0; i < NA; i++) { const uu = u0 - UM + 2 * UM * i / (NA - 1);
    for (const a of ALS) { const r = evaluate(c, uu, a), g = T(mul(nrm(r.G), RE * 1.004)); pos.push(g.x, g.y, g.z); cols.push(...col(r.s)); } }
  for (let i = 0; i < NA - 1; i++) for (let j = 0; j < M - 1; j++) { const k = i * M + j; idx.push(k, k + M, k + 1, k + 1, k + M, k + M + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setIndex(idx);
  swaths.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })));
  const tr = [], ob = []; for (let i = 0; i <= 80; i++) { const S = satPos(c, u0 - UM * 1.15 + 2.3 * UM * i / 80); tr.push(mul(nrm(S), RE * 1.003)); ob.push(S); }
  marks.add(line(tr, ink, { op: 0.8, dash: 0.012 }), line(ob, ink, { op: 0.7 }));
  const r = evaluate(c, u, al), S = r.S;
  marks.add(ball(S, 0.011, ink), new THREE.ArrowHelper(T(nrm(satVel(c, u))).normalize(), T(S), 0.13, ink, 0.04, 0.025));
  marks.add(line([S, r.G], new THREE.Color(...col(r.s)).getHex()), line([S, mul(nrm(S), RE)], 0x7a8191, { op: 0.6, dash: 0.01 }));
  marks.add(line(ALS.map(a => mul(nrm(evaluate(c, u, a).G), RE * 1.006)), ink));
  return r;
}
function build() {
  swaths.clear(); marks.clear();
  const A = examples(); CASES.forEach((c, i) => show(caseLab[i], A.includes(c)));
  for (const c of A) caseLab[CASES.indexOf(c)].p = drawPass(c, uAtLat(c, st.lat), st.al, 0x10131a).S;
  const on = st.mode === 'scene' && SC; show(scLab, on); show(zoneLab, on);
  if (!on) return;
  // scene: centre, pierce point, footprint on the ground and its projection in the screen
  const r = drawPass(SC, SC.u, SC.al, SC_COL), S = r.S;
  scLab.p = S; scLab.e.textContent = SCO.name;
  const Gc = ll(SCO.lat, SCO.lon, RE), z = nrm(Gc), v = satVel(SC, SC.u), az = nrm(sub(v, mul(z, dot(v, z)))), gs = sub(Gc, S), rg = nrm(sub(gs, mul(z, dot(gs, z))));
  marks.add(ball(mul(z, RE * 1.001), 0.004, SC_COL), ball(r.P, 0.005, 0x7b2fb0), line([Gc, r.P], 0x7b2fb0));
  const ha = Math.max(SCO.Laz, 8) / 2, hg = Math.max(SCO.Lgr, 8) / 2;
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => mul(nrm(add(Gc, add(mul(az, a * ha), mul(rg, b * hg)))), RE * 1.0015));
  marks.add(line(C, SC_COL), line(C.map(X => hitSphere(S, nrm(sub(X, S)), RE + st.hs)), 0x7b2fb0, { dash: 0.002 }));
  zoneLab.p = ll(SCO.lat - 0.6, SCO.lon, RE * 1.002);
}
function aim(near) {
  if (near && SC) { const g = geoOf(satPos(SC, SC.u)); cam.position.copy(T(ll((SCO.lat + g[0]) / 2 - 2.5, (SCO.lon + g[1]) / 2, RE * 1.9))); }
  else { const c = centre(); cam.position.copy(T(ll(c.lat * 0.5 + 8, c.lon, RE * 4.4))); }
  ctr.update();
}
function theme() {
  const t = document.documentElement.dataset.theme, dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  renderer.setClearColor(dark ? 0x161a21 : 0xf6f7f9); if (dark !== DARK || !earthMat.map) { DARK = dark; paint(); }
}
new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
const ro = new ResizeObserver(() => { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); });
ro.observe(view);
function frame() {
  ctr.update(); renderer.render(scene, cam);
  const W = view.clientWidth, H = view.clientHeight, cp = cam.position.clone().normalize();
  for (const o of labs) {
    if (o.e.style.display === 'none') continue;
    const v = T(o.p), vis = v.clone().normalize().dot(cp) > 0.15, q = v.project(cam);
    o.e.style.visibility = vis ? 'visible' : 'hidden'; o.e.style.left = ((q.x + 1) / 2 * W) + 'px'; o.e.style.top = ((1 - q.y) / 2 * H) + 'px';
  }
  requestAnimationFrame(frame);
}

// ---------- table and chart ----------
function row(name, sub, r, cls) {
  const [rg, cc] = regime(r.s);
  return `<tr class="${cls || ''}"><td>${esc(name)}<br><span class="note">${sub}</span></td><td>${sg(r.hdg)}</td><td>${sg(r.dec)}</td><td>${sg(r.dip)}</td><td>${sg(r.psi / D)}</td><td>${f1(r.s)}</td>` +
         `<td><span class="pill" style="background:${css(cc)};color:${rg === 'fading' ? '#10131a' : '#fff'}">${rg}</span></td></tr>`;
}
let tabRef = { Ls: 0, rF: 0 };
function table() {
  let rows = '';
  if (st.mode === 'scene' && SC) {
    tabRef = evaluate(SC, SC.u, SC.al); rows = row(SCO.name, 'IGRF ' + st.yr, tabRef, 'sc');
    if (SCO.di) rows += row(SCO.name, 'D, I from JSON', evaluate(SC, SC.u, SC.al, SCO.di), 'sc');
  }
  for (const c of examples()) { const r = evaluate(c, uAtLat(c, st.lat), st.al); if (st.mode === 'examples') tabRef = r; rows += row(c.n, c.asc ? 'ascending' : 'descending', r); }
  document.getElementById('tab').innerHTML = '<thead><tr><th>Pass</th><th>heading</th><th>D</th><th>I</th><th>ψ</th><th>n</th><th>regime</th></tr></thead><tbody>' + rows + '</tbody>';
  document.getElementById('tab-note').textContent = (st.mode === 'scene'
    ? 'At the scene centre, with its own look angle. '
    : `At latitude ${sg(st.lat)}° and off-nadir ${f1(st.al)}°. `) +
    `Values at the point where the line of sight crosses the screen. Heading and D in degrees from geographic north, I positive downward, ψ positive when projected B turns east of the track. n: Fresnel scales crossed during the aperture (here L_s ≈ ${f1(tabRef.Ls)} km, r_F ≈ ${Math.round(tabRef.rF * 1000)} m).`;
}
const svg = document.getElementById('cs');
function chart() {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const m = { l: 44, r: W < 520 ? 70 : 110, t: 12, b: 38 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const X = a => m.l + (a - 10) / 40 * iw, Y = s => m.t + (1 - (Math.log10(Math.max(s, 0.03)) + 1.5) / 3.2) * ih;
  const band = (s0, s1, c, t) => `<rect x="${m.l}" y="${Y(s1)}" width="${iw}" height="${Y(s0) - Y(s1)}" fill="${c}" opacity=".14"/><text x="${m.l + 6}" y="${Y(s1) + 16}" font-size="13" fill="${c}">${t}</text>`;
  let h = band(0.03, N_SHARP, '#0b4f8a', 'stripes') + band(N_SHARP, N_BLUR, '#8a7f8a', 'fading') + band(N_BLUR, 50, '#c1121f', 'blur');
  for (const s of [0.1, 0.3, 1, 3, 10, 30]) h += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(s)}" y2="${Y(s)}" stroke="currentColor" opacity=".12"/><text x="${m.l - 6}" y="${Y(s) + 4}" font-size="13" text-anchor="end" fill="currentColor" opacity=".7">${s}</text>`;
  for (let a = 10; a <= 50; a += 10) h += `<text x="${X(a)}" y="${H - m.b + 18}" font-size="13" text-anchor="middle" fill="currentColor" opacity=".7">${a}°</text>`;
  h += `<text x="${m.l + iw / 2}" y="${H - 4}" font-size="13" text-anchor="middle" fill="currentColor" opacity=".7">off-nadir angle</text>`;
  const curves = [];   // {c, u, di, stroke, width, dash, label}
  if (st.mode === 'scene' && SC) {
    curves.push({ c: SC, u: SC.u, stroke: '#b5179e', width: 3, label: 'IGRF' });
    if (SCO.di) curves.push({ c: SC, u: SC.u, di: SCO.di, stroke: '#b5179e', width: 2, dash: true, label: 'JSON D, I' });
  }
  for (const c of examples()) curves.push({ c, u: uAtLat(c, st.lat), stroke: c.asc ? 'var(--ink)' : '#7a8191', width: 2.2, dash: c.dash, label: c.n });
  const al = st.mode === 'scene' && SC ? SC.al : st.al;
  h += `<line x1="${X(al)}" x2="${X(al)}" y1="${m.t}" y2="${m.t + ih}" stroke="currentColor" stroke-dasharray="3 3" opacity=".6"/>`;
  const ends = [];
  for (const k of curves) {
    let d = ''; for (let a = 10; a <= 50.001; a += 0.5) d += (d ? 'L' : 'M') + X(a).toFixed(1) + ',' + Y(evaluate(k.c, k.u, a, k.di).s).toFixed(1);
    h += `<path d="${d}" fill="none" stroke="${k.stroke}" stroke-width="${k.width}" ${k.dash ? 'stroke-dasharray="7 4"' : ''}/>`;
    if (k.c === SC) h += `<circle cx="${X(SC.al)}" cy="${Y(evaluate(SC, SC.u, SC.al, k.di).s)}" r="4.5" fill="#b5179e"/>`;
    ends.push({ y: Y(evaluate(k.c, k.u, 50, k.di).s), t: k.label, f: k.stroke });
  }
  ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 16) ends[i].y = ends[i - 1].y + 16;
  for (const e of ends) h += `<text x="${m.l + iw + 6}" y="${e.y + 4}" font-size="13" fill="${e.f === 'var(--ink)' ? 'currentColor' : e.f}">${esc(W < 520 ? e.t.replace('Asc. ', 'A ').replace('Desc. ', 'D ') : e.t)}</text>`;
  svg.innerHTML = h;
  document.getElementById('chart-title').textContent = st.mode === 'scene' && SC ? `Regime versus look angle, ${SCO.name} (dot: actual look angle)` : 'Regime versus look angle, example passes';
}
const cro = new ResizeObserver(chart); cro.observe(svg);

// ---------- controls ----------
const $ = id => document.getElementById(id);
const out = { yr: v => String(v), lat: v => sg(v) + '°', lon: v => Math.abs(v) + '° ' + (v < 0 ? 'W' : 'E'), al: v => f1(v) + '°', hs: v => v + ' km' };
const setCtl = (k, v) => { const el = $(k); if (v != null) el.value = v; st[k] = +el.value; $(k + 'v').textContent = out[k](st[k]); };
let pend = false, tubesDirty = false;
function update() {
  if (pend) return; pend = true;
  requestAnimationFrame(() => { pend = false; if (tubesDirty) { buildTubes(); tubesDirty = false; } build(); table(); chart(); });
}
for (const k of ['yr', 'lat', 'lon', 'al', 'hs']) {
  const el = $(k); setCtl(k);
  el.addEventListener('input', () => { setCtl(k); if (k === 'yr') { setYear(st.yr); tubesDirty = true; } if (k === 'lon') { tubesDirty = true; syncReg(); } CFG.hs = st.hs; update(); });
  if (k === 'yr') el.addEventListener('change', buildGlobal);
}
const seg = (id, items, isOn, onClick) => { const g = $(id); g.innerHTML = items.map((t, i) => `<button type="button" data-i="${i}" aria-pressed="${isOn(i)}">${t}</button>`).join('');
  g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; onClick(+b.dataset.i); for (const x of g.children) x.setAttribute('aria-pressed', isOn(+x.dataset.i)); }); };
seg('sat', Object.keys(SATS), i => Object.keys(SATS)[i] === st.sat, i => { st.sat = Object.keys(SATS)[i]; setCtl('al', SATS[st.sat].off); update(); });
seg('reg', REG.map(r => r.n), i => REG[i].lon === st.lon, i => { setCtl('lon', REG[i].lon); tubesDirty = true; update(); aim(); });
function syncReg() { for (const x of $('reg').children) x.setAttribute('aria-pressed', REG[+x.dataset.i].lon === st.lon); }
for (const [id, key] of [['sides', 'side'], ['dirs', 'dir']]) $(id).addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k, on = !st[key][k];
  if (!on && Object.values(st[key]).filter(Boolean).length < 2) return;   // keep at least one
  st[key][k] = on; b.setAttribute('aria-pressed', on); update();
});
$('t-lines').addEventListener('change', e => { st.lines = e.target.checked; fl.visible = st.lines; });
$('t-epb').addEventListener('change', e => { st.epb = e.target.checked; epb.visible = st.epb; show(lE, st.epb); });

// mode switch, kept in the URL hash (#scene or #examples)
function setMode(m, fromHash) {
  st.mode = m === 'examples' ? 'examples' : 'scene';
  $('m-scene').setAttribute('aria-pressed', st.mode === 'scene'); $('m-examples').setAttribute('aria-pressed', st.mode === 'examples');
  $('p-scene').hidden = st.mode !== 'scene'; $('p-examples').hidden = st.mode !== 'examples';
  if (!fromHash && location.hash !== '#' + st.mode) location.hash = st.mode;
  buildTubes(); build(); table(); chart(); aim();
}
$('m-scene').addEventListener('click', () => setMode('scene'));
$('m-examples').addEventListener('click', () => setMode('examples'));
addEventListener('hashchange', () => { const m = location.hash.slice(1); if (m === 'scene' || m === 'examples') if (m !== st.mode) setMode(m, true); });

// scene JSON
const sjEl = $('sj'), errEl = $('sj-err'), infEl = $('sc-info');
function applyScene(j, keepMode) {
  let o; try { o = parseScene(j); } catch (e) { errEl.textContent = 'Rejected: ' + e.message; return false; }
  errEl.textContent = ''; SCO = o;
  if (o.yr) setCtl('yr', Math.min(2030, Math.max(2005, Math.round(o.yr))));
  setYear(st.yr); if (o.hs) setCtl('hs', o.hs); CFG.hs = st.hs;
  SC = placeScene(o);
  const g = geoOf(satPos(SC, SC.u)), r = evaluate(SC, SC.u, SC.al), pp = geoOf(r.P);
  infEl.textContent = `Satellite above ${ns(g[0], g[1])} at ${Math.round(o.H)} km; orbit heading ${sg(r.hdg)}°` + (o.heading != null ? ` (JSON ${sg(o.heading)}°)` : '') +
    `; off-nadir ${f1(o.off)}°, incidence ${f1(o.ti)}°; ${o.side > 0 ? 'right' : 'left'}-looking, ${o.asc ? 'ascending' : 'descending'}; line of sight ${SC.miss < 0.05 ? '< 0.1' : f1(SC.miss)} km from the centre. ` +
    `Screen crossing at ${st.hs} km: ${ns(pp[0], pp[1])}` + (o.Laz ? `; footprint ${f1(o.Laz)} × ${f1(o.Lgr)} km (azimuth × ground range)` : '') + (o.date ? `; date ${o.date}` : '') + '.';
  buildGlobal(); setMode(keepMode ? st.mode : 'scene', keepMode); return true;
}
const tryText = (t, keepMode) => { try { applyScene(JSON.parse(t), keepMode); } catch (e) { errEl.textContent = 'Unreadable JSON: ' + e.message; } };
$('sj-apply').addEventListener('click', () => tryText(sjEl.value));
$('sj-zoom').addEventListener('click', () => aim(true));
$('sj-file').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { sjEl.value = t; tryText(t); }); e.target.value = ''; });
function loadExample(keepMode) {
  fetch('scenes/example_alos2.json').then(r => r.text()).then(t => { sjEl.value = t; tryText(t, keepMode); })
    .catch(() => { errEl.textContent = 'Could not load scenes/example_alos2.json. Serve the folder over HTTP (see the README).'; });
}
$('sj-example').addEventListener('click', () => loadExample(false));

// start
theme(); setYear(st.yr); CFG.hs = st.hs; buildGlobal();
const startMode = location.hash === '#examples' ? 'examples' : 'scene';
setMode(startMode, true);
loadExample(true);
frame();
}
