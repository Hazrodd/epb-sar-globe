'use strict';
// SAR orbit, line of sight, and the stripes / blur criterion. Needs igrf.js.
const MU = 398600.4418, OM_E = 7.2921e-5;
const CFG = { hs: 350 };   // phase-screen height (km)
// Regime thresholds in Fresnel scales crossed during the aperture, from simulations of a real ALOS-2 scene
// through a thin phase screen: stripes sharp up to ~2, fading from 4 to 6, gone beyond 8.
const N_SHARP = 2, N_BLUR = 8;

// Satellite presets for the examples mode
const SATS = {
  'ALOS-1': { H: 691.65, inc: 98.16, lam: 0.2360, Daz: 8.9, off: 34.3 },
  'ALOS-2': { H: 628, inc: 97.92, lam: 0.236057, Daz: 9.9, off: 32.7 },
};
// circular orbit: radius, inclination, mean motion, azimuth beam width (lambda / antenna length)
const orbit = (H, incDeg, lam, Daz) => { const R = RE + H; return { R, inc: incDeg * D, mm: Math.sqrt(MU / R ** 3), tb: lam / Daz, lam }; };

// pass c = {asc, side (+1 right, -1 left), lon (deg, longitude of the node), ...orbit}; u = argument of latitude
function satPos(c, u) {
  const u0 = c.asc ? 0 : PI, Om = c.lon * D - u0, ci = Math.cos(c.inc), si = Math.sin(c.inc), A = c.R;
  const x = A * (Math.cos(u) * Math.cos(Om) - Math.sin(u) * ci * Math.sin(Om));
  const y = A * (Math.cos(u) * Math.sin(Om) + Math.sin(u) * ci * Math.cos(Om));
  const z = A * Math.sin(u) * si, th = -OM_E * (u - u0) / c.mm;   // Earth rotation since the node
  return [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th), z];
}
const satVel = (c, u) => mul(sub(satPos(c, u + 1e-4), satPos(c, u - 1e-4)), c.mm / 2e-4);
function hitSphere(S, d, R) { const b = dot(S, d), q = dot(S, S) - R * R; return add(S, mul(d, -b - Math.sqrt(b * b - q))); }
const uAtLat = (c, la) => { const a = Math.asin(Math.sin(la * D) / Math.sin(c.inc)); return c.asc ? a : PI - a; };
const uMax = c => Math.asin(Math.sin(32 * D) / Math.sin(c.inc));

// Line of sight at off-nadir angle al (deg) from the satellite at u.
// di = {D, I} (deg) imposes the field direction; otherwise IGRF at the pierce point.
// psi: angle (radians) between B projected along the line of sight and the track, > 0 when B turns east of the track.
// Ls: length swept in the screen by the rays to one ground point during the synthetic aperture, (lambda / D_az) |GP|.
// rF: Fresnel scale sqrt(lambda d), d = |GP| |SP| / |GS|: the width of the smallest stripes that reach the ground.
// s: number of Fresnel scales (stripe widths) crossed during the aperture, s = Ls |sin psi| / rF.
function evaluate(c, u, al, di) {
  const S = satPos(c, u), v = satVel(c, u), up = nrm(S);
  const side = mul(nrm(cross(nrm(v), up)), c.side);
  const d = nrm(add(mul(up, -Math.cos(al * D)), mul(side, Math.sin(al * D))));
  const P = hitSphere(S, d, RE + CFG.hs), G = hitSphere(S, d, RE), z = nrm(P);
  const n0 = nrm(sub([0, 0, 1], mul(z, z[2]))), e0 = cross(n0, z);
  const b = di ? add(add(mul(n0, Math.cos(di.I * D) * Math.cos(di.D * D)), mul(e0, Math.cos(di.I * D) * Math.sin(di.D * D))), mul(z, -Math.sin(di.I * D))) : bdir(P);
  const bp = sub(b, mul(d, dot(b, z) / dot(d, z))), vh = sub(v, mul(z, dot(v, z)));
  let psi = -Math.atan2(dot(cross(vh, bp), z), dot(vh, bp));
  if (psi > PI / 2) psi -= PI; if (psi < -PI / 2) psi += PI;
  const GP = len(sub(G, P)), SP = len(sub(P, S)), GS = len(sub(G, S));
  const Ls = c.tb * GP, rF = Math.sqrt(c.lam * GP * SP / GS * 1000) / 1000, s = Ls * Math.abs(Math.sin(psi)) / rF;
  return { S, G, P, s, psi, Ls, rF, dec: Math.atan2(dot(b, e0), dot(b, n0)) / D, dip: Math.asin(-dot(b, z)) / D, hdg: Math.atan2(dot(v, e0), dot(v, n0)) / D };
}

// ---------- scene metadata (JSON) ----------
function decimalYear(t) {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(t || ''); if (!m) return null;
  return +m[1] + ((+(m[2] || 1) - 1) * 30.44 + (+(m[3] || 1)) - 1) / 365.25;
}
function parseScene(j) {
  const E = t => { throw new Error(t); };
  const num = (v, n) => { const x = Number(v); if (v === null || v === undefined || v === '' || !isFinite(x)) E(`field "${n}" is missing or not a number`); return x; };
  if (!j || typeof j !== 'object' || Array.isArray(j)) E('the JSON must be an object');
  const c = j.center || {}, lat = num(c.lat, 'center.lat'), lon = num(c.lon, 'center.lon');
  if (Math.abs(lat) > 60) E('center.lat must stay between -60 and 60 deg');
  const H = num(j.altitude_km ?? 628, 'altitude_km'); if (H < 200 || H > 2000) E('altitude_km must be between 200 and 2000 km');
  const sat = String(j.satellite || '');
  const incO = num(j.orbit_inclination_deg ?? (/ALOS-?1\b|PALSAR(?!-2)/i.test(sat) ? 98.16 : 97.92), 'orbit_inclination_deg');
  const R = RE + H; let off;
  if (j.off_nadir_deg != null) off = num(j.off_nadir_deg, 'off_nadir_deg');
  else if (j.incidence_deg != null) off = Math.asin(RE / R * Math.sin(num(j.incidence_deg, 'incidence_deg') * D)) / D;
  else E('give off_nadir_deg or incidence_deg');
  if (off < 5 || off > 55) E('off-nadir angle must be between 5 and 55 deg');
  const ti = Math.asin(R / RE * Math.sin(off * D)), pass = String(j.pass || ''), look = String(j.look_side || 'right');
  if (!/^(asc|desc)/i.test(pass)) E('pass must be "ascending" or "descending"');
  if (!/^(right|left)$/i.test(look)) E('look_side must be "right" or "left"');
  const t = j.size_px || {}, p = j.spacing_m || {};
  const Laz = (+t.azimuth || 0) * (+p.azimuth || 0) / 1000, Lgr = (+t.range || 0) * (+p.slant_range || 0) / 1000 / Math.sin(ti);
  const dj = j.dec_inc_deg, di = dj && dj.D != null && dj.I != null && isFinite(+dj.D) && isFinite(+dj.I) ? { D: +dj.D, I: +dj.I } : null;
  return {
    name: String(j.name || 'Scene'), sat, lat, lon, H, incO, off, ti: ti / D, asc: /^asc/i.test(pass), side: /^left$/i.test(look) ? -1 : 1,
    heading: j.heading_deg != null && isFinite(+j.heading_deg) ? +j.heading_deg : null,
    lam: +(j.wavelength_m ?? 0.236) || 0.236, Daz: +(j.antenna_azimuth_m ?? 9.9) || 9.9,
    yr: decimalYear(j.date), date: j.date || null, hs: j.screen_height_km != null && isFinite(+j.screen_height_km) ? +j.screen_height_km : null, Laz, Lgr, di,
  };
}
function destination(la, lo, brg, g) {
  const p1 = la * D, b = brg * D, p2 = Math.asin(Math.sin(p1) * Math.cos(g) + Math.cos(p1) * Math.sin(g) * Math.cos(b));
  return [p2 / D, lo + Math.atan2(Math.sin(b) * Math.sin(g) * Math.cos(p1), Math.cos(g) - Math.sin(p1) * Math.sin(p2)) / D];
}
function headingAt(c, u) {
  const S = satPos(c, u), v = satVel(c, u), z = nrm(S), n0 = nrm(sub([0, 0, 1], mul(z, z[2])));
  return Math.atan2(dot(v, cross(n0, z)), dot(v, n0)) / D;
}
// Orbit over the right nadir point, then Newton on (u, node longitude) so that the line of sight hits the scene centre.
function placeScene(o) {
  const c = { asc: o.asc, side: o.side, lon: 0, ...orbit(o.H, o.incO, o.lam, o.Daz) }, gam = (o.ti - o.off) * D;
  let la = o.lat;
  for (let k = 0; k < 3; k++) {
    c.lon = 0; const N = destination(o.lat, o.lon, headingAt(c, uAtLat(c, la)) + o.side * 90 + 180, gam);
    la = N[0]; c.u = uAtLat(c, la); c.lon = 0; c.lon = N[1] - geoOf(satPos(c, c.u))[1];
  }
  const f = (uu, lo) => { const s0 = c.lon; c.lon = lo; const g = geoOf(evaluate(c, uu, o.off).G); c.lon = s0; return [g[0] - o.lat, ((g[1] - o.lon + 540) % 360) - 180]; };
  for (let k = 0; k < 6; k++) {
    const e = f(c.u, c.lon), du = 1e-5, dl = 1e-4, a = f(c.u + du, c.lon), b = f(c.u, c.lon + dl);
    const J = [[(a[0] - e[0]) / du, (b[0] - e[0]) / dl], [(a[1] - e[1]) / du, (b[1] - e[1]) / dl]], det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
    if (!isFinite(det) || !det) break;
    c.u -= (J[1][1] * e[0] - J[0][1] * e[1]) / det; c.lon -= (-J[1][0] * e[0] + J[0][0] * e[1]) / det;
  }
  c.al = o.off; c.miss = len(sub(evaluate(c, c.u, o.off).G, ll(o.lat, o.lon, RE)));
  return c;
}
