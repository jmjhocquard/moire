# Moiré

**Explore the art of interference.**

Moiré is an optical-art pattern laboratory that runs in your browser. Lay one set of lines, rings or
dots over another, nudge it by a degree, and large slow shapes appear that neither layer contains.

**[Open Moiré](https://jmjhocquard.github.io/moire/)**

![Moiré on a desktop screen: red rings over paper-white rings on black, with the controls beside them](docs/screenshots/desktop.png)

<img src="docs/screenshots/mobile.png" width="320" alt="Moiré on a phone: red lines turned three degrees over black lines, with one paired slider below the artwork">

## What you can do

- **Compare two layers on one scale.** Every parameter has a single scale. Layer A's pointer sits
  above it and layer B's sits below. The bar between them is the difference, and the difference is
  what makes the fringes.
- **Change either layer on its own.** Each has a pattern (parallel lines, concentric rings or a dot
  grid), rotation, spacing, stroke width, horizontal and vertical shift, and color.
- **Drag the artwork** to slide layer B over layer A.
- **Read the result.** For lines and dots, the app works out how far apart the fringes are, on a sheet
  1000 units wide.
- **Start from eight presets, or randomize.** Every preset and every random artwork comes from a seed
  between 0 and 99999. The same seed always gives the same artwork, so a number is enough to share
  one. Reset undoes your edits.
- **Start a slow drift** and pause it on a frame you like.
- **Save** an SVG, or a PNG 1000, 2000 or 3000 pixels square.

### Keyboard

Everything works from the keyboard. On a slider, arrow keys move by the smallest step and
<kbd>Shift</kbd> with an arrow key moves by ten times that. <kbd>Home</kbd> and <kbd>End</kbd> go to
the ends of the scale. You can also type a value next to any slider.

## Motion and safety

The artwork is still unless you start the drift. Drift speed is tied to the spacing of the pattern, so
light and dark pass any point at most about 0.2 times per second. WCAG 2.3.1 sets the limit at three
flashes per second. If your system asks for reduced motion, drift runs at half speed.

High-contrast stripes can be uncomfortable to look at even when they are still. If they bother you,
use a wider spacing or softer colors, or look away.

## Privacy

Moiré has no server, account, analytics or cookies, and it stores nothing. Fonts are served with the
app. Artwork is drawn and saved on your device.

## Limitations

- The artboard is square.
- Edited artwork is not saved between visits and cannot be described by its seed alone. Save the SVG
  to keep it.
- Stroke width stops at 90% of the spacing, so a layer can never close up into a solid. Closing up the
  spacing thins the stroke, and opening it again brings the stroke back.
- The fringe reading considers the strongest repeats of each pattern. Fainter fringes can also be
  visible, and with rings the spacing varies too much for one number.
- Dot grids with a spacing below about 15 are slow to redraw, so drift can look uneven on slower
  devices. Exact dots were chosen over faster image tiles, which blurred the interference.
- Rings have no rotation, because they look the same at any angle.
- Very fine patterns also interfere with the pixel grid of your screen or PNG. If you see extra
  bands, compare with a larger PNG or the SVG.
- Dots are stored in the SVG as zero-length dashes with round caps. This is standard SVG, but some
  cutting and plotting software ignores it.
- Automated tests run in Chromium only. Firefox and Safari are untested.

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
seed ──> settings ──> scene ──┬──> artwork on screen
                              └──> SVG file ──> PNG file
```

- `src/engine/` is plain TypeScript with no React. `seeds.ts` turns a number into settings,
  `scene.ts` turns settings into one stroked path per layer, `fringes.ts` predicts the spacing of
  the fringes, and `drift.ts` moves layer B over time.
- `src/ui/` holds the React components. They use [Base UI](https://base-ui.com) for behavior and
  `src/styles.css` for all styling.
- The screen and both file formats draw the same paths. The interference is real: it comes only from
  two layers overlapping.
- Geometry is bounded. A layer never needs more than about 240 rows or rings, whatever the settings.

For two gratings with spacings _p_ and _q_ at an angle _θ_, fringes repeat every
_pq_ / √(*p*² + *q*² − 2*pq* cos _θ_). Randomize uses this to skip combinations whose fringes would be
too fine or too wide to see.

Pushes to `main` run every check, then deploy the tested build to GitHub Pages.

## Credits

- [React](https://react.dev) and [Base UI](https://base-ui.com), MIT
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk) by Florian Karsten and
  [Space Mono](https://github.com/googlefonts/spacemono) by Colophon Foundry, SIL Open Font License 1.1
- Mulberry32 random number generator by Tommy Ettinger, public domain

Full license texts ship with the app in `licenses/`.

## License

[MIT](LICENSE)
