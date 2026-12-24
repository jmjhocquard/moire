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

The renderer has since gone further. It writes out a shader for each kind of scene, with only the
patterns, forms and inks that the scene uses. While that shader compiles in the background, a general
one stands in.

## Version 1.2.0

Measured on 2026-12-24 with `node scripts/benchmark.mjs`, once on an AMD Radeon RX 9070 XT and once in
software (SwiftShader on a processor with 16 threads). Other programs kept the machine partly busy, so
expect other numbers elsewhere. The window was 1440 by 900 pixels.

| Measure                                                           | Graphics card      | Software           |
| ----------------------------------------------------------------- | ------------------ | ------------------ |
| One frame of 896 by 715 pixels, fastest to slowest study          | 1.7 to 2.5 ms      | 19 to 44 ms        |
| Samples per pixel of that frame                                   | nine               | one                |
| The same artwork with one, two and three plates                   | 2.3, 2.5, 2.5 ms   | 62, 92, 159 ms     |
| From opening the page to a finished picture                       | 2.0 s              | 1.7 to 2.2 s       |
| Playing four moving studies                                       | 56 to 60 a second  | 29 to 43 a second  |
| From a click to the next frame, usual and worst                   | 18 and 91 ms       | 37 and 169 ms      |
| Memory for JavaScript objects                                     | 10 MB              | 9 MB               |
| PNG of 3000 by 3000 pixels                                        | 0.7 s              | 5.2 s              |
| MP4, 24 frames of 720 by 720 pixels                               | 0.8 s              | 3.3 s              |
| WebM, 24 frames of 720 by 720 pixels                              | 0.5 s              | 4.1 s              |
| GIF, 25 frames of 480 by 480 pixels                               | 0.7 s              | 2.8 s              |
| PNG frames, 24 of 1000 by 1000 pixels                             | 0.5 s              | 6.9 s              |

One frame is the fastest of 15 with the graphics card and of 4 in software, each forced to finish by
reading a pixel. The software frames cover every sixth study. The row with plates is one artwork, which
is slower than those. Saving starts with an engine that has no shader ready yet.

### Against version 1.1.0, without a graphics card

Phosphor, playing in the same window, three runs of each version by turns.

| Measure                         | 1.1.0, two cores | 1.2.0, two cores | 1.1.0, all cores | 1.2.0, all cores |
| ------------------------------- | ---------------: | ---------------: | ---------------: | ---------------: |
| Pictures of the artwork, a second |        3.1 to 3.5 |         16 to 22 |          5 to 12 |         19 to 30 |
| Frames of the page, a second    |           4 to 5 |         53 to 56 |          8 to 23 |         48 to 56 |
| Size of a picture while moving  |       658 by 509 |       358 by 279 |       658 by 509 |  up to 538 by 419 |

So 1.2.0 draws five to seven times as many pictures on two cores, but smaller ones. At rest both draw in
full size and quality. The two versions move the study in different ways, so this compares the experience
and not only the shader.

The page itself no longer waits. A picture that takes long is drawn in strips, out of sight, and the page
can answer between them. The small pictures of the library are drawn in a worker. On two cores without a
graphics card, the longest time that the page was held up while it opened was 0.14 s. In 1.1.0 the small
pictures alone held it up for 2.3 s in total, and for 9.1 s before that was first improved.

### Download

The page needs 199 kB of script, 7 kB of styles and up to 210 kB of fonts, compressed. The video encoder
(196 kB), the GIF encoder (4 kB) and the ZIP writer (3 kB) load only when someone saves such a file.

## SVG

SVG export traces the pattern in a worker, which took up to 2.3 s for the artwork measured here. That is
too slow to animate but well suited to export. The studies of 1.1.0 made files of 0.03 to 0.75 MB. Dots at the
finest spacing on both plates made one of 7.7 MB in 11 s.

In 1.1.0, across 75 compositions at 800 by 600 pixels (16 studies, 35 shuffled and 24 varied), traced files differed
from the shader by 0.3 to 5.1 levels out of 255 on average, and at most 1.0% of pixels differed by more
than 70 levels. The browser tests now compare both ways of drawing for every pattern on every form.
