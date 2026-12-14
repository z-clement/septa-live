# Vendored files

Third-party files the page loads, unchanged. Each folder names its
version; replace a folder whole to upgrade.

## maplibre-gl-6.22.0

MapLibre GL JS 6.22.0 (BSD-3-Clause, `LICENSE.txt`), from the npm
tarball `https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-6.22.0.tgz`
(integrity `sha512-lJvy2ribYNUFdCkhbQd2O4vxIFXMidCwvmGb9t8YVoghX9OEjjr4aerE55heC0QbjkQ7Ajby2U7zjBj4jcxCNg==`).
`maplibre-gl.mjs` loads `maplibre-gl-worker.mjs` from beside itself. The
source maps the builds point to are left out.

| File | sha256 |
|---|---|
| `maplibre-gl.mjs` | `69aabd76b8f12c0ea23ad7baa1aa2450bf03779260c27cec184c17db25468dbc` |
| `maplibre-gl-worker.mjs` | `14531afed0d916ee11ae33d6be255a0ed815e705f4215cf7bf742c871290f850` |
| `maplibre-gl.css` | `6ab12996c35314b14b2d5fdb0a151bc40c20a94a3b8ef02128c8e82202ce6cf2` |
| `LICENSE.txt` | `ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2` |

## barlow-5.3.1, barlow-condensed-5.3.1

Barlow and Barlow Condensed (SIL Open Font License 1.1, `LICENSE` in each
folder), the Latin subsets as WOFF2, from Fontsource's npm tarballs:

- `https://registry.npmjs.org/@fontsource/barlow/-/barlow-5.3.1.tgz`
  (integrity `sha512-DCT5hgbBgsoRyDKOyUfEppybRNfS8VNpyUSt6VhHmkqR1ZcFu4Iq+XJmXY+tnBnnRSDuACs0makE/TT04WMoaA==`)
- `https://registry.npmjs.org/@fontsource/barlow-condensed/-/barlow-condensed-5.3.1.tgz`
  (integrity `sha512-SEowCWoitdlMlYn4zSME7DcmpLwU5KFOnoyetqwJ7FowreqvUlBVIF1vD4csKU8zEcRMOlcE8yBmf0nuJKXBrg==`)

Only the weights the page uses are kept; add others from the same
tarballs.

| File | sha256 |
|---|---|
| `barlow-5.3.1/barlow-latin-500-normal.woff2` | `cd759df8ef9efc98fee14307b4eb5ba27f08b1f8f2f3ad2872432e25c89907a8` |
| `barlow-5.3.1/barlow-latin-600-normal.woff2` | `4b52ddd4836b592df0e4832b8286956883cdc651b015126bdd18f184b7f90cc3` |
| `barlow-5.3.1/barlow-latin-700-normal.woff2` | `2d797dd8b35dcb3413e1af9d7052b3f4f8c341a147cdcb01f4f06af80db53289` |
| `barlow-5.3.1/LICENSE` | `4877e0c1b66f0b16cc3ebc4801c4def24c06252f618b9229428b20c7387aa0c0` |
| `barlow-condensed-5.3.1/barlow-condensed-latin-700-normal.woff2` | `3787a5a419171630e6890cfa47c4da067474d005cd0ff8dc11ec090fdc3ee2b8` |
| `barlow-condensed-5.3.1/LICENSE` | `046ee27d8bddc6b6ee08eee53c96dbf3ec1f6df561644e018507dd8ffcb11d31` |
