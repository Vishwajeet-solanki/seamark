# Store assets

Everything for Seamark's Google Play listing.

- `listing.json`: the store listing text (title, short and full description), as uploaded to Play.
- `demo/`: the demo documents the reader screenshots show.
- `studio/`: the page that makes the images. Reader screens are Seamark's real reader (the web build) rendering the demo documents. The library, search, menus and settings are rebuilt from the app's own colours, sizes and wording.
- `out/` (generated, not kept in the project): 8 phone screenshots (1080 × 1920), the feature graphic (1024 × 500) and the icon (512 × 512).

## Remaking the images

```sh
npx expo export -p web --output-dir /tmp/seamark-web
node store/serve.mjs /tmp/seamark-web
```

Open http://localhost:8096/studio/index.html in Chrome and wait for "Ready". Then run `await renderAll()` in the console: every image is saved into `store/out`.

When the app's look changes, update the rebuilt screens in `studio/studio.js` to match.
