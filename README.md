<p align="center">
  <a href="https://jmjhocquard.github.io/moire/#slipped-square">
    <img src="docs/media/hero.webp" alt="Nested squares in pink, orange, crimson, blue and near black, wound up from the center until their sides bend into waves">
  </a>
</p>

# Moiré

**Explore the art of interference.** Moiré is an optical-art instrument that runs in your browser. A
hidden form bends a sheet, up to three patterns are printed over it, and a timeline can move all of
it. You never see the form itself. You see what it does to the patterns, and the large, slow shapes
that appear where two of them disagree.

**[Open Moiré](https://jmjhocquard.github.io/moire/)** · free, no account, nothing leaves your device

![Moiré on a desktop screen: colored dots swell into spheres, between a library of artworks and the settings, all in the colors of the artwork](docs/screenshots/desktop.png)

## Gallery

These are twelve of the 48 studies that Moiré opens with, saved by its own exporter.

![Twelve artworks: dots swelling into spheres, a glowing checkerboard, level lines of a landscape, bands of agate, crossing level lines, a fivefold crystal, a flower, a kaleidoscope, bent black lines, stacked cubes, a sphere of lines, and two spirals wound against each other](docs/media/gallery.webp)

[Bathysphere](https://jmjhocquard.github.io/moire/#bathysphere) ·
[Kiln](https://jmjhocquard.github.io/moire/#kiln) ·
[Isobar](https://jmjhocquard.github.io/moire/#isobar) ·
[Agate](https://jmjhocquard.github.io/moire/#agate) ·
[Two tides](https://jmjhocquard.github.io/moire/#two-tides) ·
[Fivefold](https://jmjhocquard.github.io/moire/#fivefold) ·
[Dahlia](https://jmjhocquard.github.io/moire/#dahlia) ·
[Rose window](https://jmjhocquard.github.io/moire/#rose-window) ·
[Watermark](https://jmjhocquard.github.io/moire/#watermark) ·
[Tumbling blocks](https://jmjhocquard.github.io/moire/#tumbling-blocks) ·
[Night side](https://jmjhocquard.github.io/moire/#night-side) ·
[Whirlpool](https://jmjhocquard.github.io/moire/#whirlpool)

### In motion

Each of these is a GIF from the Save panel. They repeat without a seam.

<p>
  <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/media/free-fall.webp"><img src="docs/media/free-fall.gif" width="32%" alt="Tiles in white, orange and blue fall towards the center of a tunnel"></picture>
  <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/media/turning-glass.webp"><img src="docs/media/turning-glass.gif" width="32%" alt="A fivefold kaleidoscope slowly changes its shapes"></picture>
  <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/media/breathing-room.webp"><img src="docs/media/breathing-room.gif" width="32%" alt="Two screens of dots in red and teal take turns to swell"></picture>
</p>

## What you can do

- **Start from a study.** The library has 48, in seven groups, with a search. Eight of them move.
- **Shuffle** for a new artwork, or **Vary** the one you have. The same number always gives the same
  artwork.
- **Bend the form** and **print up to three plates** over it. Every pattern and form offers only the
  settings that do something for it.
- **Finish the sheet:** zoom and turn the whole picture, mirror it like a kaleidoscope, print red, green
  and blue apart, or wear the ink thin.
- **Work on the artwork directly.** Drag to move the form or a plate. With two fingers you can also size
  and turn it.
- **Animate** almost any setting on a timeline.
- **Keep** artworks in the library, with names of your own.
- **Undo and redo** up to 100 steps, and reset any setting by itself.
- **Save** pictures, vectors and animations, or copy a link that holds the whole artwork with its motion.

### Patterns

![The fifteen patterns](docs/media/patterns.webp)

|           |          |         |         |          |
| --------- | -------- | ------- | ------- | -------- |
| Lines     | Chevrons | Rings   | Spiral  | Rays     |
| Frames    | Dots     | Checks  | Rosette | Contours |
| Labyrinth | Crystal  | Needles | Cubes   | Tunnel   |

- **Contours** trace the levels of the form itself, like a map or a cut stone.
- **Labyrinth** adds up waves in seeded directions, which grows spots, walls and nested bands.
- **Crystal** adds waves in evenly spaced directions. With five or seven, it never repeats.
- **Needles** lean with the height of the ground beneath them.
- Every plate has one to five inks, taken in turn or by the height of the form, and a blending mode:
  Cover, Multiply, Screen or Invert.

### Forms

![Ten forms that bend a sheet of checks](docs/media/forms.webp)

|        |      |        |         |         |
| ------ | ---- | ------ | ------- | ------- |
| Wave   | Silk | Lens   | Fold    | Twist   |
| Ripple | Well | Marble | Lattice | Horizon |

The eleventh form, Flat, leaves the sheet as it is, so that plates only meet each other.

## Motion studio

![The timeline below a kaleidoscope: tracks with waves, the playhead, and the settings of the chosen wave](docs/screenshots/motion.png)

- **Tracks.** Almost any setting can have one, up to 24 at once: strength, size, angle, spacing, weight,
  phase, position, colors, zoom and others. Only whole numbers, such as the sides of a frame, stand still.
- **Keys** that you set, drag, type and delete. The curve between two keys has presets, or handles to bend
  it. A whole motion can be copied to another artwork.
- **Waves** instead of keys: sine, triangle, saw, pulse or wander, with low and high values and a number
  of cycles.
- **Time:** length, speed, direction, loop, ping-pong or once, and a phase offset for each track.
- **Presets** that fit themselves to the artwork: Drift, Travel, Breathe, Zoom, Orbit, Tilt, Bloom and
  Recolor. Each is made as long as it has to be to stay calm, and declines an artwork that would flash.
- **Help with loops.** Moiré tells you which track jumps where it starts over.

Every frame is worked out from its position in time alone. Playing on a slow computer skips frames, but
never slows the motion down, and a file holds the same frames at the same times whatever machine made it.

## Saving

| Format      | What it holds                          | Sizes                     | Transparent |
| ----------- | -------------------------------------- | ------------------------- | ----------- |
| PNG         | A picture, 16 samples per pixel        | 1000 to 3000 px           | Yes         |
| SVG         | A picture as outlines                  | Any                       | No          |
| MP4 (H.264) | An animation, 24 to 60 frames a second | 720 to 3840 px            | No          |
| WebM (VP9)  | An animation, 24 to 60 frames a second | 720 to 3840 px            | Yes         |
| GIF         | An animation, 10 to 50 frames a second | 320 to 800 px, 256 colors | Yes         |
| PNG frames  | Every frame without loss, in one ZIP   | 1000 to 4000 px           | Yes         |

Pick a shape, how often it repeats and, for videos, a quality. Saving shows its progress and can be
canceled. If your browser cannot make a format at a size, Moiré says so and does not swap in another.

**Vector or raster?** The SVG holds outlines of the patterns, so it scales without limit. It keeps every
pattern, form, ink, mirror, zoom and blending mode. A color split is written as three prints on top of
each other. Grain is made of pixels, so an SVG leaves it out. All other formats are made of pixels.

## Safety

High-contrast patterns that move can be harmful to some people, so nothing moves until you press Play.

- Moiré works out how often light and dark trade places at any spot. If that is more than three times a
  second, the limit of WCAG 2.3.1, it plays the motion slower and says so. You can ask for full speed.
- Files are saved at full speed. The Save panel warns you if one would flash.
- If your system asks for reduced motion, artworks move at half speed and appear without a transition, and
  nothing in the interface travels.
- This is an estimate from the geometry of the pattern, not a medical test. It leaves out the very
  center of spirals and rays, which covers too little to count. The movement of the pattern and each
  color or weight that changes are measured one by one, so several that alternate can add up to more.

Stripes can be uncomfortable to look at even when they are still. A wider spacing or softer colors help.

## Privacy

Moiré has no server, account, analytics or cookies, and loads nothing from other sites. Artwork is drawn
and saved on your device. Your browser's local storage holds the artworks you keep in the library and
whether single-key shortcuts are on. A link contains the settings of the artwork and nothing else.

## Keyboard

Everything works from the keyboard except dragging on the artwork, and positions can be typed instead.
Press <kbd>?</kbd> for the full list. Shortcuts that are a single letter can be turned off there.

| Key                                                                          | Does                                         |
| ---------------------------------------------------------------------------- | -------------------------------------------- |
| <kbd>Space</kbd>                                                             | Play or pause                                |
| <kbd>V</kbd>, <kbd>S</kbd>                                                   | Vary, Shuffle                                |
| <kbd>[</kbd>, <kbd>]</kbd>                                                   | Previous and next study                      |
| <kbd>L</kbd>, <kbd>T</kbd>, <kbd>H</kbd>                                     | Show or hide the library, timeline, controls |
| <kbd>K</kbd>                                                                 | Add or remove a key of the chosen track      |
| <kbd>F</kbd>                                                                 | Full screen                                  |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd>, with <kbd>Shift</kbd>             | Undo, redo                                   |
| Arrow keys, with <kbd>Shift</kbd> or <kbd>Page Up</kbd>/<kbd>Page Down</kbd> | Move a slider by one step, or by ten         |
| <kbd>Delete</kbd>, or a double click                                         | Return a slider to its original value        |

## Browsers

<p>
  <img src="docs/screenshots/tablet.png" height="480" alt="Moiré on a tablet: a glowing checkerboard above the library and two columns of settings">
  <img src="docs/screenshots/mobile.png" height="480" alt="Moiré on a phone: level lines above a grid of studies and a row of tabs">
  <img src="docs/screenshots/mobile-motion.png" height="480" alt="The timeline on a phone, below a tunnel of tiles">
</p>

Every change is tested automatically in the engines of Chrome, Firefox and Safari (Chromium, Firefox and
WebKit builds on Linux), and in Chromium and WebKit at the size of a phone. The same tests draw each
pattern on each form twice, with the shader and with the SVG tracer, and compare the pixels.

Those tests simulate touch, small screens and reduced motion. **No physical phone or tablet, no Safari on
a Mac or iPhone, and no screen reader has been used to test this version.** The names, roles and focus order
that screen readers rely on are checked by the tests and with axe. High contrast colors are simulated
too.

Zooming the page works up to 400%. Enlarging only the text, which some browsers offer, works up to about
150%. Beyond that, the controls leave too little room for the artwork.

WebGL 2 draws the screen. Without it, Moiré traces each picture instead, which is much slower and leaves
out grain and transparent backgrounds. Videos need WebCodecs.

## Speed

Measured in a window of 1440 by 900 pixels, on a machine that was also busy with other work:

|                             | Graphics card (Radeon RX 9070 XT) | No graphics card (16 threads) |
| --------------------------- | --------------------------------- | ----------------------------- |
| Playing a moving study      | 56 to 60 pictures a second        | 29 to 43 pictures a second    |
| From a click to the screen  | 18 ms, at worst 91 ms             | 37 ms, at worst 169 ms        |
| PNG of 3000 by 3000 pixels  | 0.7 s                             | 5.2 s                         |
| MP4, 24 frames of 720 × 720 | 0.8 s                             | 3.3 s                         |

Without a graphics card, moving pictures have a lower resolution. They become sharp again at rest. On two
cores, this version plays five to seven times as many pictures a second as 1.1.0, at a lower resolution.

[docs/rendering.md](docs/rendering.md) has all measurements, and how the rendering engine was chosen.

## Limitations

- Very fine patterns also interfere with the pixel grid of your screen or file. If you see extra bands,
  compare with a larger PNG or the SVG.
- SVG outlines are traced, so they are very close to the PNG but not identical. Fine patterns can make
  files of several megabytes. Some drawing programs do not know the CSS blend modes that Multiply, Screen
  and Invert need.
- Artworks kept in the library stay in one browser on one device. Clearing its data removes them. Copy a
  link to keep one elsewhere.
- WebM made by WebKit on Linux looked rough in tests, because that encoder ignores the wanted quality. MP4
  and GIF were fine there. Safari itself is untested.
- Very long or large animations are refused, because a browser has to hold them in memory.
- Links from version 1.1.0 still open. Links and seeds from 1.0.0 do not. The number of a shuffled
  artwork can give another artwork in another version, while its link keeps it as it is.

## Development

You need Node.js 22.12 or later and [pnpm](https://pnpm.io) 11.

```sh
pnpm install
pnpm exec playwright install chromium
pnpm dev
```

The app is then at <http://localhost:4333/moire/>.

| Script                       | Purpose                                                         |
| ---------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                   | Start the development server                                    |
| `pnpm build`, `pnpm preview` | Check types and build to `dist/`, then serve that build         |
| `pnpm lint`, `pnpm format`   | Check formatting and lint rules with Biome, or apply fixes      |
| `pnpm typecheck`             | Check types                                                     |
| `pnpm test`                  | Run the unit tests                                              |
| `pnpm test:e2e`              | Run the browser tests in Chromium, against the production build |
| `pnpm test:browsers`         | Run them in Firefox and WebKit, once Playwright installed both  |
| `pnpm check`                 | Run lint, types, unit tests, build and the Chromium tests       |
| `pnpm screenshots`           | Retake the screenshots from the production build                |
| `node scripts/media.mjs`     | Remake the pictures and animations of this page                 |
| `node scripts/sheets.mjs`    | Draw contact sheets of every pattern, form and study            |
| `node scripts/benchmark.mjs` | Measure drawing, playing and the answer to a click              |

To run the browser tests against a deployed copy, set its address:
`MOIRE_URL=https://jmjhocquard.github.io/moire/ pnpm test:e2e`.

### How it works

```
composition ──> evaluate(time) ──> scene ──┬──> shader ──> screen, PNG, video, GIF
                                           ├──> tracer ──> SVG
                                           └──> small pictures of the library
```

- A **composition** is every setting of an artwork: a form, three plates, a finish and a motion. Links,
  undo steps and kept artworks all hold compositions.
- `src/engine/` is TypeScript without React. `timeline.ts` gives the composition at any moment.
  `resolve.ts` turns that into a **scene** of plain numbers.
- `shader.ts` draws a scene with WebGL 2, and writes out one shader for each kind of scene. `field.ts` and
  `paint.ts` hold the same arithmetic in TypeScript, for `vector.ts`, which traces outlines in a worker,
  and for the small pictures.
- `film.ts` makes animations frame by frame. Its encoders only load when they are needed.
- `src/ui/` holds the React components. They use [Base UI](https://base-ui.com) for behavior and
  `src/styles.css` for all styling. The interface takes its colors from the artwork and adjusts them to
  stay readable. [DESIGN.md](DESIGN.md) has the rules it follows.
- `glyphs.config.ts` draws the pictures of the forms and patterns with the same engine while the app is built.
- `stage.ts` measures how long drawings take. It uses fewer samples while things move, if it has to, draws
  slow pictures in strips so that the page stays quick, and redraws in full quality at rest.
- The interference is real. Nothing draws the fringes; they come only from the plates overlapping.

Pushes to `main` run every check in all three engines, then deploy the tested build to GitHub Pages. To go
back to an earlier version, revert its merge on `main`, and the same steps publish the version before it.

## Credits

- [React](https://react.dev) and [Base UI](https://base-ui.com), MIT
- [Mediabunny](https://github.com/Vanilagy/mediabunny) by Vanilagy writes MP4 and WebM files, used unmodified
  under the Mozilla Public License 2.0. Its source is at that link.
- [gifenc](https://github.com/mattdesl/gifenc) by Matt DesLauriers and
  [client-zip](https://github.com/Touffy/client-zip) by David Junger, MIT
- [Lucide](https://lucide.dev) icons, ISC
- [Archivo](https://github.com/Omnibus-Type/Archivo) by Omnibus-Type, SIL Open Font License 1.1
- Mulberry32 random number generator by Tommy Ettinger, public domain
- OKLab color space by Björn Ottosson, public domain

All artwork on this page was made with Moiré. Full license texts ship with the app in `licenses/`.

## License

[MIT](LICENSE)
