<p align="left">
  <a href="https://soilcreate.com/">
    <img src="src/assets/soilcreate-logo.png" alt="SoilCreate — Geotechnical Monitoring & Testing Solutions" height="44" />
  </a>
</p>

# Inclinometer CSV Plotter

**Live web tool (runs 100% in your browser):** https://soilcreate.com/tools/inclinometer-csv-plotter/

A lightweight, **100% client-side** browser utility for geotechnical engineers to compare two borehole inclinometer surveys (Baseline vs. Current), plot Axis A & Axis B displacement against depth, audit data anomalies, and export report-ready PNG charts and CSV tables.

- **Privacy-first**: All CSV parsing, unit conversion, and plotting run locally in your browser. Project monitoring files never leave your device.
- **No silent interpolation**: Depths are matched strictly after unit conversion. Missing readings appear as explicit breaks in the trace; duplicate depths are flagged and excluded.
- **International formats**: Supports CSV/TSV, UTF-8/UTF-16, metres (`m`) / feet (`ft`), millimetres (`mm`) / inches (`in`), and both period (`1.25`) and comma (`1,25`) decimal separators.

Built and open-sourced by [SoilCreate](https://soilcreate.com/) — manufacturer of flexible inclinometers (SAA) and in-place inclinometers (IPI).

## Features

- Drag-and-drop or select **Baseline** and **Current** survey CSV/TSV files (up to 5 MiB each).
- Auto-suggests Depth, Axis A, and Axis B columns with manual override.
- Clean engineering-scale Axis A and Axis B displacement profiles (depth downward from top of borehole).
- Built-in **Data Checks** audit table for missing readings, invalid values, duplicate depths, mismatched column counts, and unmatched depths.
- One-click downloads:
  - `inclinometer-axis-a.png` / `inclinometer-axis-b.png`
  - `inclinometer-displacement-comparison.csv`
  - `inclinometer-data-checks.csv`
- Built-in example datasets (`Load example surveys` & `Download example CSV`).

## Expected CSV format

Use pre-calculated displacement values from the same borehole with consistent reference and axis directions:

```csv
depth_m,a_mm,b_mm
0.0,2.2,-0.6
2.5,1.7,-0.4
5.0,1.4,-0.1
```

## Run & build locally

```sh
npm ci
npm run dev
npm test
npm run build
```

The production build in `dist/` uses relative asset paths and can be deployed directly to any static host, a website subpath (such as `/tools/inclinometer-csv-plotter/`), or GitHub Pages.

## Related geotechnical resources

- [Inclinometer Selector (SAA vs. IPI vs. Manual Probe)](https://soilcreate.com/products/inclinometer-selector)
- [SoilCreate Geotechnical Monitoring Instruments](https://soilcreate.com/products)
