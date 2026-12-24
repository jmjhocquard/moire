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
constant. The renderer now compiles a shader for each kind of scene in the background. It fixes the
choices but not the numbers, and its own frame time has not been measured yet.

Tracing a composition to SVG took between 0.1 and 1.5 s, measured with two runs side by side. That is
too slow to animate but well suited to export. Across 75 compositions at 800 by 600 pixels, traced
files differ from the shader by 0.3 to 5.6 levels out of 255 on average, and at most 1.2% of pixels
differ by more than 70 levels.
