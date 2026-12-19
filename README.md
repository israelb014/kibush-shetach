# כיבוש שטח

משחק תלת-ממדי בסגנון Xonix: צייר קווי ניאון, סגור שטחים והתחמק מכדורי האנרגיה. 5 עולמות, 50 שלבים.

- משחק בדפדפן: https://israelb014.github.io/kibush-shetach/
- דף הורדה (Windows / Linux / Android): https://israelb014.github.io/kibush-shetach/download.html

## פיתוח

```
npm ci
npm test        # unit tests (capture / flood fill, collisions, scoring, stars)
npm run build   # tsc + vite -> dist/
npm run e2e     # full game test in Chrome
node scripts/shots.mjs shots/tour   # screenshot tour of every screen
node scripts/playall.mjs            # bot plays the first/last level of every world, fps per quality
```

Release: bump `version` in package.json, push a tag `vX.Y.Z`. The workflow builds the web version (Pages), the APK, the AppImage and the Windows installer and publishes a GitHub Release.

## Graphics

- Post-processing (medium/high): bloom, per-world color grading + vignette; high adds GTAO ambient occlusion. Soft shadow maps on medium/high.
- Quality is picked automatically from the GPU (software GL / old phone GPUs -> low, phones and integrated GPUs -> medium) and drops a level if the game runs under 45 fps; choosing a level in Settings turns this off.
- CC0 models in `src/models` (see CREDITS.md), inlined into the bundle as data URLs. Polish notes and before/after shots: `docs/polish/`.
