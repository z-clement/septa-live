# Map glyphs

MapLibre draws map labels from glyph PBFs (signed distance fields, one file
per 256 codepoints), served as `glyphs/{fontstack}/{range}.pbf`. Every
range is present, most of them empty, so the map never requests a missing
file.

## Barlow SemiBold

Built from `Barlow-SemiBold.ttf` (Barlow v1.408, SIL Open Font License
1.1, as `web/vendor/barlow-5.3.1/LICENSE`), at
`https://raw.githubusercontent.com/google/fonts/89f5431ff0db41bd2fe3f7ba21a723a01622428b/ofl/barlow/Barlow-SemiBold.ttf`
(sha256 `86577cb32f8abe3673db53ca0f4221e6856751a4f6730c867e00f720f8bb1fc5`),
with fontnik 0.7.7's `range` and its default size and buffer, which are
what MapLibre expects. The build is reproducible byte for byte.

fontnik is not a dependency of the repo: it was run from its npm tarball
(`https://registry.npmjs.org/fontnik/-/fontnik-0.7.7.tgz`, integrity
`sha512-ksIBy3itR4h8Gr6r7qYjqw+XZANdB0Xr/pCOC53Gx0qe+WTiTjSqVJ54sEzdyCwFPP8E6GuXPaxg7X+taBYpbw==`),
which ships a prebuilt binary, by calling `range` for each of the 256
ranges and writing each result as it came.
