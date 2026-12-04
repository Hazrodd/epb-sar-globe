# Stripes or blur — SAR scintillation geometry on a 3D globe

**Live page: <https://hazrodd.github.io/epb-sar-globe/>**

An interactive globe that shows, for a spaceborne SAR, whether ionospheric scintillation from equatorial plasma bubbles (EPBs) should appear as **stripes** or as **azimuth blur** in the focused image. The answer depends on one angle: the angle ψ between the geomagnetic field B, projected along the radar line of sight, and the satellite track.

The page has two exclusive modes:

- **Scene**: describe one acquisition with a small JSON file (centre, pass, look side, look angle, satellite). The page places the satellite on an orbit whose line of sight hits the scene centre, and draws the orbit, the swath, the line of sight, the point where it crosses the phase screen, and the scene footprint.
- **Examples**: generic ALOS-1 or ALOS-2 passes (ascending / descending, right / left looking) at any longitude (slider, with region presets), to compare geometries. Orbit altitude, inclination and look angle are the real ALOS values; only the position on Earth is free.

The field is the full IGRF-14 model (degree 13, epochs 2005–2030), and field lines are traced numerically.

## Run it

The page is static (HTML + JavaScript, three.js from a CDN), but it loads its data files with `fetch`, so it must be served over HTTP:

```
python -m http.server 8000
```

then open <http://localhost:8000>. Opening `index.html` directly from disk will not load the borders or the example scene.

`#scene` and `#examples` in the URL select the mode.

## The criterion

A bubble is elongated along B. Integrated along the line of sight **u** through the layer, it leaves in a thin phase screen (height `screen_height_km`, 350 km by default) a pattern elongated along B projected along u:

    b_p = b − (b·z / u·z) u

In the screen, the narrowest stripes that still modulate the signal on the ground are about one Fresnel scale wide:

    r_F = sqrt(λ d),   d = |GP| |SP| / |GS|

(S: satellite, P: screen crossing, G: ground point; about 210 m for ALOS-2 with the screen at 350 km). During the synthetic aperture, the rays to one ground point sweep the screen over

    L_s = (λ / D_az) · |GP|

(about 10 km for ALOS), parallel to the satellite velocity: a SAR pixel is not a snapshot but is built from echoes collected along a synthetic aperture of about 20 km. The number of stripes this sliding point crosses, **for one pixel**, is

    n = L_s · |sin ψ| / r_F

The stripes seen in a SAR image are differences between neighbouring pixels, not something one pixel sees over time. If n is small, each pixel's ray stays in one stripe during its whole aperture, so neighbouring pixels carry different stripes and the image shows stripes. If n is large, every pixel averages over many stripes, all pixels look alike, and the stripes vanish into an azimuth smearing: blur (like a long-exposure photo of a striped wall, taken while moving along or across the stripes). The colour thresholds come from simulations of a real ALOS-2 scene through a thin phase screen, measuring the oriented contrast of the stripes as the angle changes: sharp stripes up to n ≈ 2, fading from 4 to 6, none beyond 8 (ψ ≈ 2.5°, 5° and 10° for ALOS-2). The swaths and the table use n < 2 stripes, 2 to 8 fading, n ≥ 8 blur.

ψ combines the orbit heading (about ±12° near the equator, Earth rotation included), the magnetic declination D, and the magnetic inclination I seen obliquely (≈ sin I · tan θ), whose sign changes with the look side and with the magnetic hemisphere. ψ is positive when projected B turns east of the track. On the globe, the magnetic equator is the orange dashed line.

The criterion is geometric only: it says nothing about the scintillation strength (S4).

## Scene JSON

See [`scenes/example_alos2.json`](scenes/example_alos2.json) (illustrative values, not a real acquisition).

| field | required | meaning |
|---|---|---|
| `center.lat`, `center.lon` | yes | scene centre, degrees (geocentric) |
| `pass` | yes | `ascending` or `descending` |
| `look_side` | yes | `right` or `left` |
| `off_nadir_deg` or `incidence_deg` | yes | look angle at the scene centre |
| `altitude_km` | no | orbit altitude (default 628) |
| `orbit_inclination_deg` | no | default 97.92 (ALOS-2), 98.16 if `satellite` names ALOS-1 / PALSAR |
| `date` | no | `YYYY-MM-DD`, sets the IGRF epoch |
| `heading_deg` | no | compared with the computed orbit heading |
| `size_px.azimuth`, `size_px.range`, `spacing_m.azimuth`, `spacing_m.slant_range` | no | scene footprint |
| `wavelength_m`, `antenna_azimuth_m` | no | λ and azimuth beam width λ / D_az, used for L_s and r_F |
| `screen_height_km` | no | phase-screen height |
| `dec_inc_deg.D`, `dec_inc_deg.I` | no | imposed declination and inclination; adds a row next to the IGRF result |
| `name`, `satellite`, `source` | no | labels |

The satellite is put on a circular orbit, Earth rotation included; Newton iterations on the along-track position and the node longitude bring the line of sight onto the scene centre (to well under 0.1 km).

## Files

    index.html            page
    css/style.css
    js/igrf_coeffs.js     IGRF-14 coefficients (generated)
    js/igrf.js            vectors, IGRF field, magnetic equator, field-line tracing
    js/geometry.js        orbit, line of sight, criterion, scene parsing and placement
    js/main.js            globe (three.js), controls, table, chart
    data/world.json       land and borders (generated)
    scenes/               scene metadata files
    tools/build_data.py   rebuilds data/world.json and js/igrf_coeffs.js

## Checks

- IGRF: the JavaScript field agrees with `ppigrf` (`igrf_gc`) to within 0.25 nT at five test points (2008.0).
- Geometry: ψ and n agree with an independent Python implementation of the same projection.

## Limitations

- Spherical Earth, geocentric latitudes, circular orbit.
- Thin phase screen at a single height; bubbles frozen during the aperture.

## Data and credits

- Field model: IGRF-14, International Association of Geomagnetism and Aeronomy (IAGA), <https://doi.org/10.5281/zenodo.14012302>.
- Land and borders: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- 3D rendering: [three.js](https://threejs.org/) r128 (MIT), loaded from jsDelivr.

## Licence

Code: MIT, see [LICENSE](LICENSE). The IGRF coefficients and Natural Earth data keep their own terms (see above).
