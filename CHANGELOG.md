# Changelog

## 1.2.0 (2026-12-24)

### New

- **Motion studio:** a timeline with keys, waves and editable curves for almost any setting. It has loop,
  ping-pong and once, speed, direction, phase offsets, eight presets, and motions that can be
  copied to another artwork
- **Animations as files:** MP4, WebM, GIF and numbered PNG frames, with progress, cancel and, except for
  MP4, transparent backgrounds
- **Seven patterns:** rosette, contours, labyrinth, crystal, needles, cubes and tunnel
- **Three forms:** marble, lattice and horizon
- **A third plate,** and new settings for every plate: phase, gradient, and counts that suit the pattern
- **Finish:** zoom, turn, mirrors, color split and grain
- **48 studies** in seven groups, eight of them moving
- **A library** with search, groups and artworks of your own, which stay in your browser
- Transparent PNG, single-key shortcuts, full screen, and a list of all shortcuts
- Tests in Firefox and WebKit

### Fixed

- Small pictures of the studies no longer hold up the page while they are drawn
- Without a graphics card, the page keeps answering while it plays, and shows five to seven times as many
  pictures a second on two cores, at a lower resolution while they move
- An artwork is not lost when the page is reloaded right after a change
- The controls can be used in high contrast modes that replace colors, and at 400% zoom
- Focus stays in place when a value is typed or put back
- The artwork no longer disappears above an open menu in Chromium
- A plate or form that is chosen but cannot be seen is pointed out, with a way to show it

### Changed

- The untouched address of a study is now its name, such as `#kiln`. Links from 1.1.0 still open
- Shuffle numbers from 1.1.0 give other artworks. Links to them keep what they showed
- The README, its pictures and the benchmarks were made again from this version

## 1.1.0 (2026-12-24)

- New interface that takes its colors from the artwork, with layouts for desktop, tablet and phone
- New artwork model: a hidden form bends one or both of two printed plates
- Sixteen studies replace the eight presets, with shuffle, variations and color palettes
- Motion for every form, limited in speed by measuring how fast the pattern passes each spot
- Undo and redo, also while the artwork moves
- Dragging and two-finger gestures on the artwork, and links that hold the whole artwork
- Drawing with WebGL 2, and SVG export traced from the same maths
- **Changed:** seeds from 1.0.0 draw different artwork, and addresses use a new format

## 1.0.0 (2026-12-24)

First release.

- Two independent layers of lines, rings or dots, with paired sliders that show their difference
- Eight seeded presets, randomize and reset
- Fringe spacing worked out as you adjust
- Optional slow drift with pause, limited in speed and adapted to reduced motion
- SVG export, and PNG export up to 3000 by 3000 pixels
