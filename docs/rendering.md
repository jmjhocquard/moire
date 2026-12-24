# How the rendering engine was chosen

Measured on 2026-12-24 with one demanding composition (silk form, halftone dots in blended inks,
lines printed over them) and the same fragment shader in every host. Each time is the median of
complete frames, forced to finish with `readPixels`.

- GPU: AMD Radeon RX 9070 XT, 2560 by 1600 pixels, four samples per pixel, 80 frames, middle of three runs
- Software: SwiftShader, 1100 by 800 pixels, one sample per pixel, 12 frames, one run

| Host                       | Added download (gzip) | GPU frame | Software frame |
| -------------------------- | --------------------: | --------: | -------------: |
| WebGL 2 without a library  |                  none |    1.2 ms |         102 ms |
| OGL 1.0.11                 |                 12 kB |    3.1 ms |         103 ms |
| PixiJS 8.24.0              |                110 kB |    2.5 ms |         104 ms |
| Three.js 0.188.0           |                130 kB |    1.3 ms |         100 ms |
| p5.js 2.4.0                |                341 kB |    1.4 ms |         176 ms |

GPU differences of a millisecond or two are within the noise between runs. The shader does nearly all
the work, so a library adds download size without drawing faster. Moiré therefore uses WebGL 2
directly.

Fixing the composition's choices when the shader is compiled mattered far more than the host. The same
frame took 241 ms in software when those choices were uniforms, and 102 ms when every value was a
constant. The renderer therefore compiles a shader for each kind of scene in the background. It
fixes the choices but not the numbers, so moving a slider never waits for a new shader.

## The finished renderer

Measured on the same day with the sixteen studies, moving, each frame forced to finish with
`readPixels`. The machine was busy with other work. The software column is therefore the fastest of ten
frames, and even that varied between runs.

| Measure                                          | GPU                  | Software         |
| ------------------------------------------------ | -------------------- | ---------------- |
| One frame, by study                              | 1.9 to 3.5 ms        | 76 to 249 ms     |
| Size and samples per pixel of that frame         | 2560 by 1600, four   | 1100 by 800, one |
| Playing Phosphor in a window of 1440 by 900      | 57 to 60 a second    | 7 a second       |
| Saving Phosphor as a PNG of 3000 by 3000 pixels  | 0.6 to 0.9 s         | 40 to 95 s       |

While things move, the app lowers the samples per pixel, and then the resolution, to keep up. The GPU
kept nine samples per pixel while playing. Software rendering fell to one sample at 60% of the
resolution, and drew in full quality again at rest. Without a graphics card, motion is a slide show, but
every still picture and every export is the same.

A PNG is drawn in tiles, because nothing else reaches the screen while one is being drawn. A tile of 500
by 500 pixels took up to 2.3 s in software. The first tiles are therefore 160 pixels wide, and later ones
are sized to take about 0.15 s each.

## SVG

SVG export traces the pattern in a worker, which took up to 2.3 s for the artwork measured here. That is
too slow to animate but well suited to export. The studies make files of 0.03 to 0.75 MB. Dots at the
finest spacing on both plates made one of 7.7 MB in 11 s.

Across 75 compositions at 800 by 600 pixels (16 studies, 35 shuffled and 24 varied), traced files differ
from the shader by 0.3 to 5.1 levels out of 255 on average, and at most 1.0% of pixels differ by more
than 70 levels.
