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
```

Release: bump `version` in package.json, push a tag `vX.Y.Z`. The workflow builds the web version (Pages), the APK, the AppImage and the Windows installer and publishes a GitHub Release.
