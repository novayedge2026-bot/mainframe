# Mainframe hero

Full-screen hero landing page. React + TypeScript + Vite + Tailwind, no other UI dependencies.

## Run

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
```

## Background video

`src/assets/hero.mp4` is an H.264 (yuv420p, faststart) transcode of the original supplied clip,
which is HEVC Main 10 and cannot be decoded by Chrome on Linux or by Chrome on Windows without the
HEVC extension. The `<video>` lists the H.264 file first and the original HEVC URL second, so
browsers that cannot play H.264 still get a chance at the HEVC one and everyone else plays H.264.

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and publishes `dist/` on every push to `main`.
A project site is served from `https://<owner>.github.io/<repo>/`, so the build needs the subpath
as its base:

```bash
npm run build:gh                 # base = /mainframe/
# or for any other repo name:
VITE_BASE=/<repo>/ npm run build
```

Set Settings → Pages → Source to "GitHub Actions" once.
