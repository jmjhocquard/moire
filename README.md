# Moiré

**Explore the art of interference.**

Moiré is an optical-art instrument that runs in your browser. A hidden form bends the sheet, and one
or two patterns are printed over it. You never see the form itself. You see what it does to the
patterns, and the large, slow shapes that appear where two of them disagree.

**[Open Moiré](https://jmjhocquard.github.io/moire/)**

![Moiré on a desktop screen: colored dots swell into spheres, with the controls beside them in the colors of the artwork](docs/screenshots/desktop.png)

![The sixteen studies that Moiré opens with](docs/screenshots/artworks.png)

<p>
  <img src="docs/screenshots/tablet.png" height="520" alt="Moiré on a tablet: a glowing checkerboard above two columns of controls">
  <img src="docs/screenshots/mobile.png" height="520" alt="Moiré on a phone: colored waves above the grid of studies and a row of tabs">
</p>

## What you can do

- **Start from sixteen studies.** Each one shows a different idea: interference, relief, halftone,
  overprinting, reversal and others.
- **Shuffle** for a new artwork, or **Vary** the one you have. The same number always gives the same
  shuffled artwork.
- **Bend the form.** Choose a wave, silk, lens, fold, twist, ripple or well, or keep the sheet flat.
- **Print one or two plates.** Each has a pattern (lines, chevrons, rings, a spiral, rays, frames, dots
  or checks), spacing, angle, weight, position, up to five inks and a blending mode. _Follow form_
  sets how closely a plate is bent, and _Swell_ lets the form thicken and thin it.
- **Work on the artwork directly.** Drag to move the form or a plate. With two fingers you can also
  size and turn it.
- **Set exact values.** Every slider has a number beside it that you can type, and a diamond marks the
  original value.
- **Play** the artwork, change it while it moves, and pause on a moment you like.
- **Undo and redo** up to 100 steps.
- **Save** a PNG up to 3000 pixels on its longest side, or a scalable SVG, in four shapes. Or copy a
  link that holds the whole artwork.

### Keyboard

Everything works from the keyboard except dragging on the artwork, and positions can be typed instead.

| Key                                                                        | Does                                  |
| -------------------------------------------------------------------------- | ------------------------------------- |
| Arrow keys                                                                 | Move a slider by its smallest step    |
| <kbd>Shift</kbd> with an arrow, or <kbd>Page Up</kbd>/<kbd>Page Down</kbd> | Move it by ten steps                  |
| <kbd>Home</kbd>, <kbd>End</kbd>                                            | Go to the ends of a slider            |
| <kbd>Delete</kbd>, or a double click                                       | Return a slider to its original value |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd>                                  | Undo                                  |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Shift</kbd> <kbd>Z</kbd>                 | Redo                                  |
| <kbd>Esc</kbd>                                                             | Bring hidden controls back            |

## Motion and safety

The artwork is still until you press Play. Its speed is worked out from the pattern, so that light and
dark pass any spot about once a second at most. Automated tests check that this stays below two a second
across all studies and 150 shuffled artworks. WCAG 2.3.1 sets the limit at three flashes a second. The
centers of spirals and rays are left out, because they cover too little to count as a flash. If your
system asks for reduced motion, artworks move at half speed and new ones appear without a transition.

High-contrast stripes can be uncomfortable to look at even when they are still. If they bother you,
use a wider spacing or softer colors, or look away.

## Privacy

Moiré has no server, account, analytics or cookies, and it stores nothing. Fonts are served with the
app. Artwork is drawn and saved on your device. A copied link contains the settings of the artwork and
nothing else.

## Limitations

- Artwork is not kept between visits, except in the address of the page. Bookmark it, copy the link or
  save a file.
- Very fine patterns also interfere with the pixel grid of your screen or PNG. If you see extra bands,
  compare with a larger PNG or the SVG.
- SVG outlines are traced from the pattern, so they are very close to the PNG but not identical. Fine
  patterns can make files of several megabytes.
- Multiply, Screen and Invert use CSS blend modes in the SVG. Browsers support them, but some drawing
  programs may not.
- Without WebGL 2, the app draws each picture by tracing it, which is much slower.
- Links and seeds from version 1.0.0 do not work in 1.1.0. They open the first study, or a different
  artwork.
- Automated tests run in Chromium only. Firefox and Safari are untested, and so are screen readers.

## Development

You need Node.js 22.12 or later and [pnpm](https://pnpm.io) 11.

```sh
pnpm install
pnpm exec playwright install chromium
pnpm dev
```

The app is then at <http://localhost:4333/moire/>.

| Script             | Purpose                                                       |
| ------------------ | ------------------------------------------------------------- |
| `pnpm dev`         | Start the development server                                  |
| `pnpm build`       | Check types and build to `dist/`                              |
| `pnpm preview`     | Serve the production build                                    |
| `pnpm lint`        | Check formatting and lint rules with Biome                    |
| `pnpm format`      | Apply formatting and safe fixes                               |
| `pnpm typecheck`   | Check types                                                   |
| `pnpm test`        | Run the unit tests                                            |
| `pnpm test:e2e`    | Run the browser tests against the production build            |
| `pnpm screenshots` | Retake the screenshots above from the production build        |
| `pnpm check`       | Run lint, types, unit tests, build and browser tests in order |

To run the browser tests against a deployed copy, set its address:
`MOIRE_URL=https://jmjhocquard.github.io/moire/ pnpm test:e2e`.

### How it works

```
composition ──> scene ──┬──> shader ──> screen, PNG
                        └──> tracer ──> SVG
```

- A **composition** is every setting of an artwork: a form, two plates, colors and a moment in time.
  Links and undo steps hold compositions.
- `src/engine/` is TypeScript without React. `resolve.ts` turns a composition into a **scene** of plain
  numbers. `shader.ts` draws a scene with WebGL 2, and `field.ts` holds the same arithmetic in
  TypeScript for `vector.ts`, which traces outlines in a worker.
- `src/ui/` holds the React components. They use [Base UI](https://base-ui.com) for behavior and
  `src/styles.css` for all styling. The interface takes its colors from the artwork and adjusts them to
  stay readable.
- `stage.ts` measures how long drawings take. It uses fewer samples while things move, if it has to, and
  redraws in full quality when they rest.
- The interference is real. Nothing draws the fringes; they come only from the plates overlapping.

[docs/rendering.md](docs/rendering.md) explains how the rendering engine was chosen, with measurements.

Pushes to `main` run every check, then deploy the tested build to GitHub Pages.

## Credits

- [React](https://react.dev) and [Base UI](https://base-ui.com), MIT
- [Lucide](https://lucide.dev) icons, ISC
- [Archivo](https://github.com/Omnibus-Type/Archivo) by Omnibus-Type, SIL Open Font License 1.1
- Mulberry32 random number generator by Tommy Ettinger, public domain
- OKLab color space by Björn Ottosson, public domain

Full license texts ship with the app in `licenses/`.

## License

[MIT](LICENSE)
