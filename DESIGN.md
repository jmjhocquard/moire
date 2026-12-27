# Design

How Moiré looks, moves and is laid out, and why. The code is the reference: `src/styles.css` holds every value, `src/ui/theme.ts` the colors.

## Idea

**The instrument is printed from the artwork.** Moiré shows two or three printed plates that interfere. Its interface is one more sheet in the same print run: it takes its paper and its brightest ink from the artwork, its title is pressed wide and narrow by the same hidden form, and its choices are drawn in the patterns they stand for. Open another study and the whole instrument is printed on other paper.

What it draws on:

- **Karl Gerstner, _Designing Programmes_.** His morphological box lists parameters on the left and their components on the right, and a design is one path through it. The panel on the right is such a box: one parameter a line, always on the same columns.
- **The vernier scale,** which is a moiré put to work. Two rulings that differ by a tenth make a small movement show as a large one.
- **Swiss and concrete graphic design:** one family of type, flat color, a strict left edge, and scale instead of ornament.

## Rules

1. **The artwork leads.** Nothing covers it that can stand beside it, and it never changes size because something was selected.
2. **One mark, one meaning.**
   - A _solid_ tile is a picture that is chosen, or the one main action, Save.
   - A _2 px line_ is a word that is chosen, or a part of the page that is open.
   - A _diamond_ is a key on the timeline. Diamonds stand in the margin, so that nothing moves when they come.
   - A _square_ on a plate's tab is its ink. It is hollow while the plate is not printed, and so is the thumb of a switch that is off.
3. **No boxes in boxes.** Hairlines and space group things. There are no cards, shadows, rounded corners or gradients.
4. **Say it once.** A name that is on screen is not repeated beside it. Labels are plain words in sentence case.
5. **Every control answers** to a pointer over it, a press, focus, and being unavailable, in the same way everywhere.

## Color

`themeOf` derives six colors from the artwork, and no other color is used.

| Token      | Use                                                | Contrast with the ground      |
| ---------- | -------------------------------------------------- | ----------------------------- |
| `--ground` | The paper: the artwork's own background            |                               |
| `--text`   | Text, and solid marks                              | the higher of black and white |
| `--quiet`  | Secondary text                                     | at least 4.5:1                |
| `--line`   | Edges of controls, slider tracks                   | at least 3:1                  |
| `--faint`  | Hairlines between groups, ground under the pointer | decorative                    |
| `--accent` | The strongest ink: slider fills, playhead, curves  | at least 3:1                  |

## Type

Archivo, one variable family, for its width axis: the title uses 80 to 125%.

| Role                 | Size                              | Weight |
| -------------------- | --------------------------------- | ------ |
| Title of the artwork | up to 46 px, fitted to the column | 800    |
| Section              | 15 px                             | 700    |
| Control and body     | 13 px, 14 px on tall screens      | 400    |
| Chosen word, action  | same                              | 600    |
| Caption              | 12 px                             | 400    |

A chosen word is set at 94% width, where the bold form takes as much room as the regular one, so nothing moves when it is chosen. Numbers are tabular.

## Layout

| Name    | When                   | Arrangement                                                      |
| ------- | ---------------------- | ---------------------------------------------------------------- |
| `side`  | at least 960 × 600 px  | library, artwork above the timeline, panel                       |
| `stack` | at least 640 × 1040 px | artwork, library or timeline, two columns of controls            |
| `tabs`  | everything smaller     | artwork, and one group of controls at a time, beside it or below |

- A row is label, slider and number, on columns shared by every row (`--columns`). The margin to the left takes the key.
- Spacing is on a 4 px grid, with 2 px steps inside small controls.
- Targets are at least 24 px high with a mouse and 44 px with a finger. Where many stand side by side they are narrower than that: keys in the margin are 28 px wide, the eyes of the timeline 32 px, palettes 40 px.
- Controls keep clear of notches and of the bar at the bottom of phones.
- With a finger, forms and patterns are a strip to swipe, with their names. With a mouse, all are in view, and the heading names the one under the pointer.
- The timeline always has a chosen track. What can be changed about it stands in two lines below the lanes, which keep their size.

## Motion

Things move for three reasons: to answer a press, to show where something came from, and to show what changed. Nothing moves by itself except an artwork that is played.

| Token           | Value                             | Use                                                                   |
| --------------- | --------------------------------- | --------------------------------------------------------------------- |
| `--quick`       | 120 ms                            | press, hover, focus                                                   |
| `--move`        | 200 ms                            | marks that slide, popups, panels                                      |
| `--leave`       | 160 ms                            | a panel that goes                                                     |
| `--print`       | 320 ms                            | the sliders, on their way to the values of a new artwork              |
| `--ease-out`    | `cubic-bezier(0.23, 1, 0.32, 1)`  | what enters or answers                                                |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | what goes from one place to another                                   |

- **The chosen mark slides** from the old choice to the new one, like a plate being laid down.
- **A new artwork changes everything together:** the picture fades and unfolds, and every slider travels to its new value. The paper and the inks of the interface change at once.
- **The vernier.** While a slider is held, a scale stands above its line, and a second one, ruled a tenth closer, goes with the thumb below it. The place where their marks meet runs ten times as far as the hand, so that one step can be seen.
- **Panels slide from their edge** and the canvas is resized once, never on each frame.
- Only transforms, opacity and the color of a chosen picture are animated. A slider that is held follows the hand at once.
- What is done with the keyboard is not animated, since it is done often and in quick succession.
- With `prefers-reduced-motion`, nothing travels. Colors and opacity still fade, because they explain a change without movement.

## Colors chosen by the reader

In forced colors the six tokens become system colors, so that every mark keeps its meaning. What is chosen also takes the reader's highlight. Inks, palettes and the artwork keep their own colors, since they are what the page is about.
