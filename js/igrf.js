'use strict';
// Vector helpers (ECEF, km) and the IGRF-14 main field, spherical harmonics up to degree 13.
const D = Math.PI / 180, PI = Math.PI, RE = 6371;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.sqrt(dot(a, a));
const nrm = a => mul(a, 1 / len(a));
// geocentric latitude / longitude (deg) and radius (km) -> ECEF
const ll = (la, lo, r) => [r * Math.cos(la * D) * Math.cos(lo * D), r * Math.cos(la * D) * Math.sin(lo * D), r * Math.sin(la * D)];
const geoOf = X => [Math.asin(X[2] / len(X)) / D, Math.atan2(X[1], X[0]) / D];

const NMAX = 13, AREF = 6371.2;
let GN = [], HN = [], AX = [0, 0, 1];   // Schmidt-normalised g, h at the current epoch; AX: dipole axis (north geomagnetic pole)
function setYear(y) {
  const i = Math.min(IGRF_Y.length - 2, Math.max(0, Math.floor((y - IGRF_Y[0]) / 5))), t = (y - IGRF_Y[i]) / 5;
  GN = [...Array(NMAX + 1)].map(() => new Float64Array(NMAX + 1));
  HN = [...Array(NMAX + 1)].map(() => new Float64Array(NMAX + 1));
  for (const r of IGRF_C) { const v = r[2 + i] + (r[3 + i] - r[2 + i]) * t; if (r[1] >= 0) GN[r[0]][r[1]] = v; else HN[r[0]][-r[1]] = v; }
  AX = nrm([-GN[1][1], -HN[1][1], -GN[1][0]]);
}
const LP = [...Array(NMAX + 1)].map(() => new Float64Array(NMAX + 1)), LD = [...Array(NMAX + 1)].map(() => new Float64Array(NMAX + 1));
const CM = new Float64Array(NMAX + 1), SM = new Float64Array(NMAX + 1);
// position ECEF (km) -> B ECEF (nT)
function igrf(X) {
  const r = len(X), ct = X[2] / r, sn = Math.sqrt(Math.max(1e-12, 1 - ct * ct)), ph = Math.atan2(X[1], X[0]);
  LP[0][0] = 1; LD[0][0] = 0;
  for (let n = 1; n <= NMAX; n++) for (let m = 0; m <= n; m++) {
    if (m === n) {
      const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
      LP[n][n] = k * sn * LP[n - 1][n - 1]; LD[n][n] = k * (ct * LP[n - 1][n - 1] + sn * LD[n - 1][n - 1]);
    } else {
      const a = Math.sqrt(n * n - m * m), b = n > 1 ? Math.sqrt((n - 1) ** 2 - m * m) : 0, p2 = m <= n - 2 ? LP[n - 2][m] : 0, d2 = m <= n - 2 ? LD[n - 2][m] : 0;
      LP[n][m] = ((2 * n - 1) * ct * LP[n - 1][m] - b * p2) / a;
      LD[n][m] = ((2 * n - 1) * (ct * LD[n - 1][m] - sn * LP[n - 1][m]) - b * d2) / a;
    }
  }
  for (let m = 0; m <= NMAX; m++) { CM[m] = Math.cos(m * ph); SM[m] = Math.sin(m * ph); }
  const ar = AREF / r; let f = ar * ar, br = 0, bt = 0, bp = 0;
  for (let n = 1; n <= NMAX; n++) {
    f *= ar;
    for (let m = 0; m <= n; m++) {
      const g = GN[n][m], h = HN[n][m], gc = g * CM[m] + h * SM[m];
      br += (n + 1) * f * gc * LP[n][m]; bt -= f * gc * LD[n][m]; bp += f * m * (g * SM[m] - h * CM[m]) * LP[n][m] / sn;
    }
  }
  const cp = Math.cos(ph), sp = Math.sin(ph);
  return [br * sn * cp + bt * ct * cp - bp * sp, br * sn * sp + bt * ct * sp + bp * cp, br * ct - bt * sn];
}
const bdir = r => nrm(igrf(r));
// latitude (deg) of the magnetic equator (horizontal B) at a longitude and radius
function dipLat(lo, r) {
  let a = -40, b = 40; const f = la => { const X = ll(la, lo, r); return dot(igrf(X), X); }, fa = f(a);
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (f(m) * fa > 0) a = m; else b = m; }
  return (a + b) / 2;
}
// field line through X0, traced both ways (RK4) down to the ground
function traceLine(X0, k = 0.015) {
  const half = sg => {
    const pts = []; let X = X0;
    for (let i = 0; i < 1200; i++) {
      const h = sg * k * len(X);
      const k1 = bdir(X), k2 = bdir(add(X, mul(k1, h / 2))), k3 = bdir(add(X, mul(k2, h / 2))), k4 = bdir(add(X, mul(k3, h)));
      X = add(X, mul(add(add(k1, mul(k2, 2)), add(mul(k3, 2), k4)), h / 6));
      if (len(X) <= RE) { pts.push(mul(nrm(X), RE)); break; }
      pts.push(X);
    }
    return pts;
  };
  return half(-1).reverse().concat([X0], half(1));
}
