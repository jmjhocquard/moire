# Changelog

## 1.3.0 (2026-12-27)

The same instrument with a calmer, more exact interface. Studies, links, files and the maths behind them
are those of 1.2.0.

### New

- **A design with rules,** written down in [DESIGN.md](DESIGN.md): a solid ground marks a chosen picture, a
  line a chosen word, a diamond a key on the timeline, and a hollow square something that is off
- **A vernier under every slider that is held.** Two scales, one a tenth finer than the other, meet at a
  place that runs ten times as far as the hand
- **The interface answers.** The mark of what is chosen slides to its new place, sliders travel to the values
  of a new artwork, panels come from their edge, and every control answers to a pointer and a press.
  Nothing is animated from the keyboard, and nothing travels where the system asks for less motion
- **On phones,** Vary, Shuffle and Play stand on the artwork in every tab, the Save buttons stay in view, and
  the help explains the gestures
- What is taken off the timeline can be put back with Undo in the message about it

### Changed

- Every setting keeps to the same columns, and the buttons for keys stand in the margin, so nothing moves
  when the timeline opens
- A motion is edited in two lines below its lanes, which keep their size. The curve opens in a popup
- With a finger, forms and patterns are larger pictures in a strip to swipe, with their names. With a mouse
  the heading names the one under the pointer
- Every choice in the Save panel has a name beside it, and on phones the preview is smaller, so that more
  of them fit above the buttons

### Fixed

- A swipe that starts on a slider scrolls the page, and no longer changes the artwork
- On phones held sideways, controls stay clear of the notch
- At 400% zoom the tab bar no longer covers what has focus
- In high contrast modes the whole interface takes the reader's colors, timeline and curves included
- Stronger contrast for number fields, the chosen line of a menu, tracks that are not in use and switches
  that are off, and larger targets for fingers
- With reduced motion, panels and sliders no longer travel, and a new palette no longer starts hundreds of
  transitions
- The library keeps its search and its filter when it is closed or another tab is opened
- Moiré says so when a link cannot be read, when the library is full, when a kept artwork cannot be renamed
  or deleted, and when the shortcut for keys has nothing to act on
- Long names of kept artworks stay readable in the title

### Faster

- The pictures of forms and patterns are drawn when the app is built, so they are there at once, and the
  library shows its first pictures sooner
- In a wide window, one step of a slider takes the interface about half as long as in 1.2.0, because only
  what changes is drawn again. On phones, which show fewer controls at once, it takes about as long as before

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
