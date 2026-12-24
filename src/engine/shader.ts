import { RAMP_STEPS } from './color';
import { SHEET } from './composition';
import { BARE, SPECK } from './paint';
import { MAX_BODIES, MAX_PLATES, SINES, WAVES } from './resolve';

export const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID % 2 * 4 - 1, gl_VertexID / 2 * 4 - 1, 0, 1);
}`;

/** Choices that can be fixed when the shader is compiled. Fixing them more than halves the work. */
const CHOICES = [
  'uForm',
  'uPlateCount',
  'uPattern',
  'uBlend',
  'uByForm',
  'uInkCount',
  'uWaveCount',
  'uGraded',
  'uMirrored',
  'uSplits',
  'uGrained',
  'uClear',
] as const;
export type Choices = Record<(typeof CHOICES)[number], string>;

/** Marks the functions of a plate and the loop that prints the plates. */
const CUT = '//---\n';

const float = (value: number) => (Number.isInteger(value) ? `${value}.0` : `${value}`);

/**
 * A copy of the functions for each plate, with its number written out. In a loop over the plates the
 * compiler cannot know which pattern it deals with, so every pixel would pay for all of them.
 */
function unrolled(source: string, plates: number): string {
  const [before = '', functions = '', between = '', body = '', after = ''] = source.split(CUT);
  const names = [...functions.matchAll(/^\w+ (\w+)\(int plate/gm)].map(([, name]) => name);
  const calls = new RegExp(`\\b(${names.join('|')})\\((?:int plate|plate|i)(?:, )?`, 'g');
  const copies = (text: string, plate: RegExp) =>
    Array.from({ length: plates }, (_, i) =>
      text.replace(calls, `$1${i}(`).replace(plate, `${i}`),
    ).join('');
  const steps = body.replace(/^ *for .*\{\n/, '{\n');
  return before + copies(functions, /\bplate\b/g) + between + copies(steps, /\bi\b/g) + after;
}

/** Samples are always fixed: some drivers reject slopes measured inside a loop of varying length. */
export function fragment(samples: number, choices?: Choices): string {
  let source = FRAGMENT.replace('uniform int uSamples', `const int uSamples = ${samples}`);
  if (!choices) return source.replaceAll(CUT, '');
  for (const name of CHOICES) {
    const declaration = new RegExp(`uniform (\\w+) ${name}(\\[${MAX_PLATES}\\])?;`);
    source = source.replace(declaration, `const $1 ${name}$2 = ${choices[name]};`);
  }
  return unrolled(source, Number(choices.uPlateCount));
}

/** The functions mirror `field.ts` and `paint.ts`. Change them together. */
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;

const float PI = ${Math.PI};
const float TAU = ${Math.PI * 2};
const float HEX = ${Math.sqrt(3) / 2};

// Left and top of the view in units, units per pixel, and the height of the view in pixels.
uniform vec4 uView;
uniform vec2 uTile;
uniform int uSamples;
uniform vec3 uGround;

uniform int uForm;
uniform float uAmount;
uniform float uSize;
uniform float uDetail;
uniform vec2 uTurn;
uniform vec2 uCenter;
uniform float uTime;
uniform vec3 uBodies[${MAX_BODIES}];
uniform int uBodyCount;
uniform vec4 uSines[${SINES}];
uniform vec2 uTone;

uniform int uPlateCount;
uniform int uPattern[${MAX_PLATES}];
uniform vec4 uPlace[${MAX_PLATES}];
uniform float uPitch[${MAX_PLATES}];
uniform vec3 uPress[${MAX_PLATES}];
// Count, depth, shift and radius of the open center.
uniform vec4 uShape[${MAX_PLATES}];
uniform vec2 uGrade[${MAX_PLATES}];
uniform bool uGraded[${MAX_PLATES}];
uniform vec3 uWaves[${WAVES * MAX_PLATES}];
uniform int uWaveCount[${MAX_PLATES}];
uniform int uBlend[${MAX_PLATES}];
uniform bool uByForm[${MAX_PLATES}];
uniform int uInkCount[${MAX_PLATES}];
uniform vec3 uInks[${RAMP_STEPS * MAX_PLATES}];
uniform bool uMirrored;
uniform bool uSplits;
// Leave the background out.
uniform bool uClear;
uniform bool uGrained;
// Mirrors, repeats between the red and the blue print, and grain.
uniform vec3 uFinish;
// Cosine and sine of the turn of the whole picture, both over its zoom, and the zoom.
uniform vec3 uCamera;

// How far the print of the current color channel is shifted, in repeats.
float slip = 0.0;

out vec4 color;

vec3 wave(vec2 p) {
  float squeeze = 3.0 * uDetail;
  float width = 0.55 * uSize;
  float t = tanh(clamp(p.y / width, -20.0, 20.0));
  float phase = TAU * (p.y + squeeze * width * t) / uSize + uTime;
  float across = uAmount * uSize * 0.35 * sin(phase) / pow(1.0 + squeeze * (1.0 - t * t), 0.8);
  return vec3(across, 0.0, cos(phase));
}

float swell(int first, vec2 p) {
  float sum = 0.0;
  for (int i = first; i < first + 3; i++) {
    sum += uSines[i].w * sin(TAU * dot(uSines[i].xy, p) + uSines[i].z);
  }
  return sum;
}

vec3 silk(vec2 p) {
  vec2 u = p / uSize;
  vec2 v = u + uDetail * 0.6 * vec2(swell(0, u), swell(3, u));
  float across = swell(6, v);
  return vec3(uAmount * uSize * 0.35 * vec2(across, swell(9, v)), across);
}

vec3 lens(vec2 p) {
  float a = uAmount * 0.95;
  for (int i = 0; i < uBodyCount; i++) {
    vec2 q = (p - uBodies[i].xy) / uBodies[i].z;
    float r = length(q);
    if (r >= 1.0) continue;
    float curved = a > 0.0 ? asin(r) * 2.0 / PI : sin(r * PI / 2.0);
    float swollen = (r + (curved - r) * abs(a)) * (1.0 - 0.5 * max(a, 0.0) * (1.0 - r * r));
    vec2 move = q * (swollen / max(r, 1e-4) - 1.0) * uBodies[i].z;
    float facing = dot(q, uTurn) * (a < 0.0 ? -0.8 : 0.8) + 0.6 * sqrt(1.0 - r * r);
    return vec3(move, facing * min(1.0, (1.0 - r) * 12.0));
  }
  return vec3(0.0);
}

vec3 fold(vec2 p) {
  float depth = uAmount > 0.0 ? uAmount * 3.5 : uAmount * 0.85;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uBodyCount; i++) {
    float t = tanh(clamp((p.x - uBodies[i].x) / uSize, -20.0, 20.0));
    sum += vec3(depth * uSize * t, 0.0, t * t - 1.0);
  }
  return sum;
}

vec3 twist(vec2 p) {
  float turn = uAmount * PI * (1.0 - 0.12 * (1.0 - cos(uTime)));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uBodyCount; i++) {
    vec2 q = p - uBodies[i].xy;
    float near = exp(-dot(q, q) / (uSize * uSize));
    float angle = turn * uBodies[i].z * near;
    float c = cos(angle), s = sin(angle);
    sum += vec3(q.x * c - q.y * s - q.x, q.x * s + q.y * c - q.y, near);
  }
  return sum;
}

vec3 ripple(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uBodyCount; i++) {
    vec2 q = p - uBodies[i].xy;
    float r = length(q);
    float fade = 1.0 / (1.0 + r / (uSize * 5.0));
    float phase = TAU * r / uSize - uTime;
    float reach = uAmount * uSize * 0.25 * sin(phase) * fade / (r + uSize * 0.25);
    sum += vec3(q * reach, cos(phase) * fade / sqrt(float(uBodyCount)));
  }
  return sum;
}

vec3 well(vec2 p) {
  float depth = (uAmount > 0.0 ? uAmount * 2.5 : uAmount * 0.9) * (1.0 - 0.1 * (1.0 - cos(uTime)));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uBodyCount; i++) {
    vec2 q = p - uBodies[i].xy;
    float r = length(q);
    float near = exp(-r / uSize);
    sum += vec3(q * depth * uSize * (1.0 - near) / max(r, 1e-3), near);
  }
  return sum;
}

vec3 marble(vec2 p) {
  vec2 u = p / uSize;
  vec2 v = u;
  for (int i = 0; i < 3; i++) v = u + uDetail * 0.8 * vec2(swell(0, v), swell(3, v));
  float height = swell(6, v);
  return vec3(uAmount * uSize * 0.4 * vec2(height, swell(9, v)), height);
}

vec3 lattice(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uBodyCount; i++) {
    vec4 w = uSines[i];
    float phase = TAU * dot(w.xy, p) / uSize + w.z;
    sum += w.w * vec3(w.xy * uAmount * uSize * 0.6 * sin(phase), cos(phase));
  }
  return sum;
}

vec3 horizon(vec2 p) {
  float near = sqrt(p.y * p.y + uSize * uSize);
  float far = (${float(SHEET / 2)} + uSize) / near;
  float sway = 0.15 * uSize * sin(uTime) * (far - 1.0);
  vec2 move = vec2(p.x * (far - 1.0) + sway, ${float(SHEET / 2)} * (far - 1.0) - p.y);
  return vec3(uAmount * move, 1.0 - 2.0 * uSize / near);
}

vec2 reflected(vec2 p) {
  float wedge = PI / uFinish.x;
  float turned = atan(p.x, -p.y) + wedge;
  float angle = abs(turned - 2.0 * wedge * floor(turned / (2.0 * wedge)) - wedge);
  return length(p) * vec2(sin(angle), -cos(angle));
}

vec3 bend(vec2 p) {
  vec3 b = vec3(0.0);
  if (uForm == 1 || uForm == 2 || uForm == 4 || uForm >= 8) {
    vec2 d = p - uCenter;
    vec2 q = vec2(dot(d, uTurn), d.y * uTurn.x - d.x * uTurn.y);
    if (uForm == 1) b = wave(q);
    else if (uForm == 2) b = silk(q);
    else if (uForm == 4) b = fold(q);
    else if (uForm == 8) b = marble(q);
    else if (uForm == 9) b = lattice(q);
    else b = horizon(q);
    b.xy = vec2(b.x * uTurn.x - b.y * uTurn.y, b.x * uTurn.y + b.y * uTurn.x);
  } else if (uForm == 3) b = lens(p);
  else if (uForm == 5) b = twist(p);
  else if (uForm == 6) b = ripple(p);
  else if (uForm == 7) b = well(p);
  b.z = clamp(b.z, -1.0, 1.0);
  return b;
}

float framed(vec2 q, float sides) {
  if (sides == 4.0) return max(abs(q.x), abs(q.y));
  float sector = TAU / sides;
  float angle = atan(q.x, -q.y) + sector / 2.0;
  return length(q) * cos(angle - sector * floor(angle / sector) - sector / 2.0);
}

// Area under a train of pulses of width w, centered on whole numbers.
float pulses(float x, float w) {
  x += 0.5;
  return floor(x) * w + clamp(fract(x) - 0.5 + w / 2.0, 0.0, w);
}

${CUT}float grade(int plate, float v) {
  if (!uGraded[plate]) return v;
  vec2 g = uGrade[plate];
  return sign(v) * g.y * (exp(g.x * abs(v)) - 1.0) / g.x;
}

float ungrade(int plate, float u) {
  if (!uGraded[plate]) return u;
  vec2 g = uGrade[plate];
  return sign(u) * log(max(1.0 + abs(u) * g.x / g.y, 1e-4)) / g.x;
}

float rank(int plate, vec2 q) {
  float sum = 0.0;
  for (int i = 0; i < uWaveCount[plate]; i++) {
    vec3 w = uWaves[plate * ${WAVES} + i];
    sum += cos(TAU * dot(w.xy, q) + w.z);
  }
  return 1.0 / (1.0 + exp(-1.702 * sum * sqrt(2.0 / float(uWaveCount[plate]))));
}

float phaseOf(int plate, vec2 q, float height) {
  float count = uShape[plate].x;
  float depth = uShape[plate].y;
  float shift = uShape[plate].z + slip;
  switch (uPattern[plate]) {
    case 0: return grade(plate, q.y) + shift;
    case 1: return grade(plate, q.y) + depth * count * abs(fract(q.x / count) - 0.5) + shift;
    case 2: return grade(plate, length(q)) - shift;
    case 3: return grade(plate, length(q)) + atan(q.y, q.x) / TAU * count - shift;
    case 4: return atan(q.y, q.x) / TAU * count - shift;
    case 5: return grade(plate, framed(q, count)) - shift;
    case 8: return grade(plate, length(q) / (1.0 + depth * cos(count * atan(q.y, q.x)))) - shift;
    case 9: return height * 0.5 * count - shift;
    case 10: return count * 0.5 * (1.0 - rank(plate, q)) - shift;
    default: return depth * 0.5 * (1.0 - rank(plate, q)) - shift;
  }
}

vec3 inkAt(int plate, float index) {
  // Built-in mod() can round up to the count itself. Half a step of slack keeps the result whole.
  float count = float(uInkCount[plate]);
  float turn = index - count * floor((index + 0.5) / count);
  return uInks[plate * ${RAMP_STEPS} + int(turn + 0.5)];
}

vec3 inkFor(int plate, float index, float height) {
  if (!uByForm[plate]) return inkAt(plate, index);
  float tone = clamp(uTone.x + uTone.y * height, 0.0, 0.9999);
  return inkAt(plate, floor(tone * float(uInkCount[plate])));
}

float weightAt(int plate, float height) {
  return clamp(uPress[plate].x + uPress[plate].z * height, 0.0, 1.0);
}

vec4 stripes(int plate, vec2 q, float height) {
  float phase = phaseOf(plate, q, height);
  vec2 slope = vec2(dFdx(phase), dFdy(phase));
  // The angle jumps by whole turns where the circle closes; the pattern does not.
  if (uPattern[plate] == 3 || uPattern[plate] == 4) slope -= uShape[plate].x * round(slope / uShape[plate].x);
  float spread = max(length(slope) / float(uSamples), 1e-4);
  float w = weightAt(plate, height);
  float cover = (pulses(phase + spread / 2.0, w) - pulses(phase - spread / 2.0, w)) / spread;
  return vec4(inkFor(plate, round(phase), height), cover);
}

vec2 onGrid(int plate, vec2 q) {
  float shift = uShape[plate].z + slip;
  if (uPattern[plate] == 14) {
    float around = uShape[plate].x / TAU;
    return vec2(atan(q.y, q.x), -log(max(length(q) * uPitch[plate], 1e-3))) * around + vec2(0.0, shift);
  }
  if (uPattern[plate] == 13) return q + vec2(0.0, shift * 1.5);
  return vec2(grade(plate, q.x), grade(plate, q.y) + shift);
}

// Every shape is one size and one color, taken from the height where its center rests.
float restingHeight(int plate, vec2 g) {
  float shift = uShape[plate].z + slip;
  vec2 q;
  if (uPattern[plate] == 14) {
    float across = TAU / uShape[plate].x;
    q = exp((shift - g.y) * across) / uPitch[plate] * vec2(cos(g.x * across), sin(g.x * across));
  } else if (uPattern[plate] == 13) q = g - vec2(0.0, shift * 1.5);
  else q = vec2(ungrade(plate, g.x), ungrade(plate, g.y - shift));
  q *= uPitch[plate];
  vec4 place = uPlace[plate];
  return bend(place.xy + vec2(q.x * place.z - q.y * place.w, q.x * place.w + q.y * place.z)).z;
}

vec4 cells(int plate, vec2 raw) {
  vec2 g = onGrid(plate, raw);
  vec2 slopeX = dFdx(g);
  vec2 slopeY = dFdy(g);
  if (uPattern[plate] == 14) {
    slopeX.x -= uShape[plate].x * round(slopeX.x / uShape[plate].x);
    slopeY.x -= uShape[plate].x * round(slopeY.x / uShape[plate].x);
  }
  float gap;
  vec2 away;
  float turn;
  float height;
  float reach;
  if (uPattern[plate] == 13) {
    vec2 size = vec2(HEX, 1.5);
    vec2 a = g - floor(g / size + 0.5) * size;
    vec2 b = g - (floor(g / size) + 0.5) * size;
    vec2 d = dot(a, a) < dot(b, b) ? a : b;
    float face = floor(fract(atan(d.x, -d.y) / TAU + 1.0 / 6.0) * 3.0);
    float c = cos(face * TAU / 3.0), s = sin(face * TAU / 3.0);
    vec2 e = vec2(d.x * c + d.y * s, d.y * c - d.x * s + 0.25);
    turn = face;
    height = restingHeight(plate, g - d + 0.25 * vec2(s, -c));
    reach = weightAt(plate, height) * (uInkCount[plate] == 1 ? 1.0 - 0.32 * face : 1.0);
    gap = dot(abs(e), vec2(0.5, HEX)) - HEX / 4.0 * reach;
    vec2 n = vec2(e.x < 0.0 ? -0.5 : 0.5, e.y < 0.0 ? -HEX : HEX);
    away = vec2(n.x * c - n.y * s, n.x * s + n.y * c);
  } else {
    vec2 cell = floor(g);
    vec2 d = g - cell - 0.5;
    float sum = cell.x + cell.y;
    turn = uPattern[plate] == 7 ? sum / 2.0 : uPattern[plate] == 14 ? cell.y : sum;
    if ((uPattern[plate] == 7 || uPattern[plate] == 14) && sum - 2.0 * floor((sum + 0.5) / 2.0) > 0.5)
      return vec4(0.0);
    height = restingHeight(plate, cell + 0.5);
    reach = weightAt(plate, height) / 2.0;
    if (uPattern[plate] == 6) {
      float r = length(d);
      away = d / max(r, 1e-4);
      gap = r - reach;
    } else if (uPattern[plate] == 12) {
      float half_ = uShape[plate].y / 2.0;
      vec2 lean = vec2(cos(height * PI / 2.0), sin(height * PI / 2.0));
      float along = dot(d, lean);
      float thick = min(reach, half_);
      vec2 rest = d - lean * clamp(along, thick - half_, half_ - thick);
      float r = length(rest);
      away = rest / max(r, 1e-4);
      gap = r - thick;
    } else {
      away = abs(d.x) > abs(d.y) ? vec2(sign(d.x), 0.0) : vec2(0.0, sign(d.y));
      gap = max(abs(d.x), abs(d.y)) - reach;
    }
  }
  // Full faces of cubes meet, so nothing may show through between them.
  if (uPattern[plate] == 13 && reach > 0.995) return vec4(inkFor(plate, turn, height), 1.0);
  float spread = max(length(vec2(dot(away, slopeX), dot(away, slopeY))) / float(uSamples), 1e-4);
  return vec4(inkFor(plate, turn, height), reach > 0.0 ? clamp(0.5 - gap / spread, 0.0, 1.0) : 0.0);
}

vec4 inked(int plate, vec2 q, float height) {
  vec4 ink = uPattern[plate] < 6 || (uPattern[plate] > 7 && uPattern[plate] < 12)
    ? stripes(plate, q, height)
    : cells(plate, q);
  if (uPattern[plate] == 4 || uPattern[plate] == 14)
    ink.a *= smoothstep(-0.5, 0.5, (length(q) * uPitch[plate] - uShape[plate].w) * uCamera.z / uView.z);
  return ink;
}

${CUT}float speck(vec2 p, int print) {
  ivec2 at = ivec2(floor(p / ${float(SPECK)}));
  uint h = (uint(at.x) * 0x8da6b343u) ^ (uint(at.y) * 0xd8163841u) ^ (uint(print + 1) * 0xcb1ab31fu);
  h = (h ^ (h >> 13)) * 0x5bd1e995u;
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  return float((h ^ (h >> 16)) >> 8) / 16777216.0;
}

// Where nothing is printed below, there is nothing to blend with and the ink prints as it is.
vec3 press(int blend, vec3 below, vec4 ink, vec3 cover) {
  vec3 above = blend == 0 ? ink.rgb
    : blend == 1 ? below * ink.rgb
    : blend == 2 ? 1.0 - (1.0 - below) * (1.0 - ink.rgb)
    : abs(below - ink.rgb);
  if (!uClear) return mix(below, above, ink.a);
  vec3 total = ink.a + cover * (1.0 - ink.a);
  vec3 mixed = mix(ink.rgb, above, cover);
  return (ink.a * mixed + (1.0 - ink.a) * cover * below) / max(total, 1e-6);
}

vec4 paint(vec2 p) {
  vec2 at = vec2(dot(p, uCamera.xy), p.y * uCamera.x - p.x * uCamera.y);
  if (uMirrored) at = reflected(at);
  vec3 b = bend(at);
  vec3 sheet = uGround;
  vec3 cover = vec3(0.0);
${CUT}  for (int i = 0; i < uPlateCount; i++) {
    vec2 d = at + uPress[i].y * b.xy - uPlace[i].xy;
    vec2 q = vec2(dot(d, uPlace[i].zw), d.y * uPlace[i].z - d.x * uPlace[i].w) / uPitch[i];
    float bare = uGrained && speck(p, i) < uFinish.z * ${float(BARE)} ? 0.0 : 1.0;
    if (!uSplits) {
      vec4 ink = inked(i, q, b.z);
      ink.a *= bare;
      sheet = press(uBlend[i], sheet, ink, cover);
      cover = ink.a + cover * (1.0 - ink.a);
    } else {
      vec3 above = sheet;
      vec3 more = cover;
      for (int k = 0; k < 3; k++) {
        slip = float(k - 1) * uFinish.y / 2.0;
        vec4 ink = inked(i, q, b.z);
        ink.a *= bare;
        above[k] = press(uBlend[i], sheet, ink, cover)[k];
        more[k] = ink.a + cover[k] * (1.0 - ink.a);
      }
      slip = 0.0;
      sheet = above;
      cover = more;
    }
  }
${CUT}  if (!uClear) return vec4(sheet, 1.0);
  // A color printed in one channel only stands on the background in the others.
  float solid = max(cover.r, max(cover.g, cover.b));
  return vec4(sheet * cover + uGround * (solid - cover), solid);
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uView.w - gl_FragCoord.y) + uTile;
  vec4 sum = vec4(0.0);
  float n = float(uSamples);
  // Average finished prints. Averaging each plate first would wipe out the interference.
  for (int i = 0; i < uSamples * uSamples; i++) {
    vec2 offset = (vec2(i % uSamples, i / uSamples) + 0.5) / n - 0.5;
    sum += paint(uView.xy + (pixel + offset) * uView.z);
  }
  color = sum / (n * n);
}`;
