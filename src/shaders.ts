// All the light in ABYSS lives here: one lamp, mist by distance, and ember heat.
// Everything is drawn relative to the camera (z = 0 is the camera's depth), so a
// very deep run loses no precision. Colours are authored as they appear on screen.

/** Mist: near is black, middle is blue-black, far is pale light from below.
 *  rgb = light added by the mist, a = how much of the surface is left. */
export const FOG = /* glsl */ `
  uniform vec3 uFogA; uniform vec3 uFogB; uniform vec3 uFogC; uniform float uFogK;
  vec4 mist(float d) {
    float t = exp(-max(d, 0.0) * uFogK);
    float s = 1.0 - t;
    vec3 c = mix(uFogA, uFogB, smoothstep(0.15, 0.66, s));
    c = mix(c, uFogC, smoothstep(0.58, 0.97, s));
    return vec4(c * s, t);
  }
`;

/** Breaks up the bands a near-black gradient would show on an 8-bit screen. */
export const DITHER = /* glsl */ `
  float dither() {
    return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 160.0;
  }
`;

/** Ember: dull red, orange, then nearly yellow. The only warm colour in the game. */
export const EMBER = /* glsl */ `
  // Clamped: edge smoothing can push a value past its range on tiny far-off triangles,
  // and cubed that becomes a blue flash through the bloom.
  vec3 ember(float x) { x = clamp(x, 0.0, 1.9); return vec3(1.75 * x, 0.56 * x * x, 0.15 * x * x * x); }
`;

/** Light spilled on the rock by the two nearest bulkheads: warm on the closed side, pale on the open side. */
const SPILL = /* glsl */ `
  uniform vec4 uGate0; uniform vec4 uGate1;   // x: z, y: gap direction, z: cos(half gap), w: heat
  uniform float uSpill;
  vec3 spillFrom(vec4 g, vec3 p) {
    float dz = p.z - g.x;
    float near = exp(-dz * dz * 0.028);
    float side = smoothstep(g.z - 0.22, g.z + 0.12, dot(normalize(p.xy), vec2(cos(g.y), sin(g.y))));
    return mix(vec3(0.50, 0.105, 0.022) * g.w * uSpill, uFogC * 0.24, side) * near;
  }
`;

export const ROCK_VERT = /* glsl */ `
  attribute vec2 iW;                 // x: z of this section, y: turn
  uniform vec3 uLamp;
  varying vec3 vN; varying vec3 vT; varying vec3 vL; varying vec3 vP;
  varying vec2 vUv; varying vec4 vFog; varying vec3 vSpill;
  ${FOG}
  ${SPILL}
  void main() {
    float c = cos(iW.y), s = sin(iW.y);
    vec3 p = vec3(position.x * c - position.y * s, position.x * s + position.y * c, position.z + iW.x);
    vN = vec3(normal.x * c - normal.y * s, normal.x * s + normal.y * c, normal.z);
    vT = normalize(vec3(-p.y, p.x, 0.0));
    vL = uLamp - p;
    vP = p - cameraPosition;
    vUv = uv;
    vSpill = spillFrom(uGate0, p) + spillFrom(uGate1, p);
    vFog = mist(length(vP));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

export const ROCK_FRAG = /* glsl */ `
  uniform sampler2D uRock; uniform vec3 uRockCol; uniform float uWet; uniform float uRelief; uniform float uLampI;
  uniform vec3 uEmit; uniform float uTime;
  varying vec3 vN; varying vec3 vT; varying vec3 vL; varying vec3 vP;
  varying vec2 vUv; varying vec4 vFog; varying vec3 vSpill;
  ${DITHER}
  void main() {
    vec4 t = texture2D(uRock, vUv);
    vec2 b = (t.rg - 0.5) * uRelief;
    vec3 n = normalize(vN + vT * b.x + vec3(0.0, 0.0, b.y));
    float d2 = dot(vL, vL);
    vec3 l = vL * inversesqrt(d2);
    float att = uLampI * 1.25 / (1.0 + d2 * 0.0135);
    float dif = max(dot(n, l), 0.0);
    float sp = max(dot(n, normalize(l - normalize(vP))), 0.0);
    sp *= sp; sp *= sp; sp *= sp; sp *= sp;
    vec3 col = uRockCol * t.b * (dif * att) + vec3(0.80, 0.92, 0.95) * (sp * att * uWet * t.a);
    col += vSpill * t.b * (0.55 + 0.45 * dif + sp * uWet);
#ifdef GLOWWALL
    // what grows or burns in the walls of the newer levels (not in The Shaft)
    col += uEmit * smoothstep(0.55, 0.95, t.a) * (0.62 + 0.38 * sin(uTime * 1.6 + vUv.y * 5.0 + vUv.x * 9.0));
#endif
    gl_FragColor = vec4(col * vFog.a + vFog.rgb + dither(), 1.0);
  }
`;

// Steel: frames, pipes, the craft, broken pieces and the title letters.
// aG = (shade, cold light, heat)
export const STEEL_VERT = /* glsl */ `
  attribute vec3 aG;
  uniform vec3 uLamp; uniform float uLampI; uniform vec3 uKey; uniform vec3 uSteel; uniform float uGlow; uniform float uHeat; uniform float uFogMul;
  varying vec3 vCol; varying vec4 vFog; varying vec2 vUv; varying vec2 vEm;
  ${FOG}
  #ifdef SECTIONS
    attribute vec3 iW;
  #endif
  void main() {
    vec3 p = position; vec3 n = normal;
    #ifdef SECTIONS
      p.xy *= iW.z;
      float c = cos(iW.y), s = sin(iW.y);
      p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z + iW.x);
      n = vec3(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
    #else
      #ifdef USE_INSTANCING
        p = (instanceMatrix * vec4(p, 1.0)).xyz; n = mat3(instanceMatrix) * n;
      #endif
      p = (modelMatrix * vec4(p, 1.0)).xyz; n = normalize(mat3(modelMatrix) * n);
    #endif
    vec3 L = uLamp - p; float d2 = dot(L, L);
    vec3 l = L * inversesqrt(d2);
    vec3 v = normalize(cameraPosition - p);
    float dif = max(dot(n, l), 0.0) * uLampI / (1.0 + d2 * 0.011);
    float key = max(dot(n, normalize(uKey)), 0.0) * length(uKey);
    float rim = 1.0 - abs(dot(n, v)); rim *= rim * rim;
    vCol = uSteel * aG.x * (dif + key + 0.02) + uFogC * rim * 0.22 * aG.x;
    vEm = vec2(aG.y * uGlow, aG.z * uHeat);
    vFog = mist(length(p - cameraPosition) * uFogMul);
    vUv = (abs(n.z) > 0.5 ? p.xy : vec2(p.x + p.y, p.z)) * 0.09;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

export const STEEL_FRAG = /* glsl */ `
  uniform sampler2D uRock; uniform vec3 uColdCol;
  varying vec3 vCol; varying vec4 vFog; varying vec2 vUv; varying vec2 vEm;
  ${DITHER}
  ${EMBER}
  void main() {
    float g = texture2D(uRock, vUv).b;
    vec3 col = vCol * (0.45 + 0.9 * g) + uColdCol * vEm.x + ember(vEm.y);
    gl_FragColor = vec4(col * vFog.a + vFog.rgb + dither(), 1.0);
  }
`;

// Bulkheads: one shared shape, every gate drawn in a single call. The opening is
// worked out here from the gate's half-gap, so a tighter gate needs no new mesh.
export const GATE_VERT = /* glsl */ `
  attribute vec4 aP;      // x: 0 closed arc, 1 opening, 2 full circle | y: 0..1 along it | z: radius | w: sideways metres
  attribute vec3 aN;      // normal as (along, out, z)
  attribute vec4 aG;      // shade, heat, cold light, z
  attribute vec4 iA;      // z, turn, half gap, heat
  attribute vec2 iB;      // cold light, flare
  uniform vec3 uLamp; uniform float uLampI; uniform float uTime; uniform vec3 uSteel;
  varying vec3 vCol; varying vec4 vFog; varying vec2 vUv; varying vec2 vEm;
  ${FOG}
  void main() {
    float closed = 6.2831853 - 2.0 * iA.z;
    float a = aP.x < 0.5 ? iA.z + aP.y * closed : (aP.x < 1.5 ? (aP.y * 2.0 - 1.0) * iA.z : aP.y * 6.2831853);
    float ang = a + iA.y;
    vec2 o = vec2(cos(ang), sin(ang));
    vec2 tg = vec2(-o.y, o.x);
    vec3 p = vec3(o * aP.z + tg * aP.w, iA.x + aG.w);
    vec3 n = vec3(tg * aN.x + o * aN.y, aN.z);
    vec3 L = uLamp - p; float d2 = dot(L, L);
    float dif = max(dot(n, L * inversesqrt(d2)), 0.0) * uLampI * 0.85 / (1.0 + d2 * 0.010);
    vCol = uSteel * aG.x * (dif + 0.015);
    float edge = aP.x < 0.5 ? min(aP.y, 1.0 - aP.y) * closed : 1.0;
    float heat = iA.w * (0.52 + 0.62 * exp(-edge * 2.6) + 0.07 * sin(uTime * 1.7 + aP.z * 1.3 + iA.y * 3.0));
    vEm = vec2(aG.y * heat, aG.z * iB.x + aG.x * iB.y);
    // heat and hot metal light nearby steel as well
    vCol += uSteel * aG.x * vec3(0.16, 0.035, 0.008) * heat * step(aP.x, 0.5);
    vec4 f = mist(length(p - cameraPosition));
    vFog = f;
    vUv = p.xy * 0.085 + iA.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

export const GATE_FRAG = /* glsl */ `
  uniform sampler2D uRock; uniform vec3 uColdCol;
  varying vec3 vCol; varying vec4 vFog; varying vec2 vUv; varying vec2 vEm;
  ${DITHER}
  ${EMBER}
  void main() {
    float g = texture2D(uRock, vUv).b;
    vec3 col = vCol * (0.4 + g);
    // Heat carries further through the mist than plain steel does.
    float carry = vFog.a + (1.0 - vFog.a) * 0.30;
    vec3 lit = ember(vEm.x * vEm.x * 1.15) * (0.75 + 0.5 * g) + uColdCol * clamp(vEm.y, 0.0, 2.0);
    gl_FragColor = vec4(col * vFog.a + vFog.rgb * (1.0 - 0.55 * clamp(vEm.x, 0.0, 1.0)) + lit * carry + dither(), 1.0);
  }
`;

// Pale light falling up through an opening.
export const BEAM_VERT = /* glsl */ `
  attribute vec4 aP;      // y: 0..1 across the opening, z: radius, w: 0 at the gate .. 1 at the near end, x: strength
  attribute vec4 iA; attribute vec2 iB;
  varying float vA;
  ${FOG}
  void main() {
    float ang = iA.y + (aP.y * 2.0 - 1.0) * iA.z;
    vec3 p = vec3(cos(ang) * aP.z, sin(ang) * aP.z, iA.x - aP.w * 26.0);
    float d = length(p - cameraPosition);
    float k = 1.0 - aP.w;
    vA = aP.x * k * k * iB.x * exp(-d * uFogK) * smoothstep(2.0, 12.0, d);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
export const BEAM_FRAG = /* glsl */ `
  uniform vec3 uFogC; varying float vA;
  ${DITHER}
  void main() { gl_FragColor = vec4(uFogC * clamp(vA, 0.0, 1.0) * 0.68 + max(dither(), 0.0), 1.0); }
`;

// Silt hanging in the shaft: each speck is a short line, longer when you fall faster.
export const SILT_VERT = /* glsl */ `
  attribute float aEnd;
  uniform float uScroll; uniform float uStreak; uniform vec3 uLamp; uniform float uLampI; uniform float uSilt;
  uniform float uSwirl; uniform float uTime;
  varying float vA;
  void main() {
    vec3 p = position;
    float w = uSwirl * (uTime * 0.6 + p.z * 0.05);
    p.xy = mat2(cos(w), sin(w), -sin(w), cos(w)) * p.xy;
    p.z = mod(p.z - uScroll, 120.0) - 12.0;
    vec3 L = uLamp - p;
    float d = length(p - cameraPosition);
    vA = uSilt * (uLampI * 1.1 / (1.0 + dot(L, L) * 0.02) + 0.05) * smoothstep(1.5, 6.0, d) * smoothstep(105.0, 60.0, p.z);
    p.z += aEnd * uStreak;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
export const SILT_FRAG = /* glsl */ `
  uniform vec3 uSiltCol; varying float vA;
  void main() { gl_FragColor = vec4(uSiltCol * vA, 1.0); }
`;

// Soft round light, used for work lamps, the engine and sparks.
export const GLOW_VERT = /* glsl */ `
  attribute vec4 iS;      // position, size
  attribute vec3 iC;
  varying vec2 vQ; varying vec3 vC;
  uniform float uFogK;
  void main() {
    vQ = position.xy * 2.0;
    vec4 m = viewMatrix * vec4(iS.xyz, 1.0);
    vC = iC * exp(-length(m.xyz) * uFogK * 0.8);
    m.xy += position.xy * iS.w;
    gl_Position = projectionMatrix * m;
  }
`;
export const GLOW_FRAG = /* glsl */ `
  varying vec2 vQ; varying vec3 vC;
  void main() {
    float d = max(1.0 - dot(vQ, vQ), 0.0);
    gl_FragColor = vec4(vC * (d * d * d * 0.55 + smoothstep(0.93, 0.99, d) * 0.9), 1.0);
  }
`;

// Level numbers sprayed on the wall, stretched along the fall like road markings.
export const PAINT_VERT = /* glsl */ `
  uniform float uZ; uniform vec3 uLamp; uniform float uLampI;
  varying vec2 vUv; varying vec4 vFog; varying float vLit;
  ${FOG}
  void main() {
    vec3 p = vec3(position.xy, position.z + uZ);
    vec3 L = uLamp - p; float d2 = dot(L, L);
    vLit = 0.12 + uLampI * 1.5 * max(dot(normalize(-p.xy), normalize(L).xy), 0.0) / (1.0 + d2 * 0.007);
    vUv = uv;
    vFog = mist(length(p - cameraPosition));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
export const PAINT_FRAG = /* glsl */ `
  uniform sampler2D uText; uniform sampler2D uRock;
  varying vec2 vUv; varying vec4 vFog; varying float vLit;
  void main() {
    float wear = smoothstep(0.18, 0.46, texture2D(uRock, vUv * vec2(1.0, 2.0)).b);
    float a = texture2D(uText, vUv).r * wear * 0.85;
    gl_FragColor = vec4(vec3(0.80, 0.86, 0.85) * vLit * vFog.a + vFog.rgb, a);
  }
`;

// The rock itself, baked once on the graphics chip into a tiling picture:
// rg = slope, b = tone, a = how wet. Beds of stone across the fall, cracks along it.
export const BAKE_VERT = /* glsl */ `
  varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
export const BAKE_FRAG = /* glsl */ `
  varying vec2 vUv;
  #ifndef STYLE
  #define STYLE 0
  #endif
  float h1(vec2 p, vec2 per) { p = mod(p, per); p = fract(p * vec2(0.1031, 0.1030) + 0.17); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
  vec2 h2(vec2 p, vec2 per) { return vec2(h1(p, per), h1(p + 17.0, per + 0.0)); }
  float noise(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h1(i, per), h1(i + vec2(1, 0), per), f.x), mix(h1(i + vec2(0, 1), per), h1(i + vec2(1, 1), per), f.x), f.y);
  }
  float fbm(vec2 p, vec2 per) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * noise(p, per); p *= 2.0; per *= 2.0; a *= 0.5; }
    return s;
  }
  float cracks(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)); vec2 o = h2(i + g, per) * 0.9;
      float d = dot(g + o - f, g + o - f);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }
  // The newer levels: x = height, y = what glows there.
  vec2 cell(vec2 p, vec2 per, out float id) {
    vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0; id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)); vec2 o = h2(i + g, per) * 0.9;
      float d = dot(g + o - f, g + o - f);
      if (d < a) { b = a; a = d; id = h1(i + g + 7.0, per); } else if (d < b) b = d;
    }
    return vec2(sqrt(a), sqrt(b) - sqrt(a));
  }
#if STYLE == 1
  vec2 styled(vec2 uv) {   // flowstone bulbs, with patches of fungus
    float id, id2;
    vec2 w = vec2(fbm(uv * 4.0, vec2(4.0)), fbm(uv * 4.0 + 9.0, vec2(4.0))) - 0.5;
    vec2 a = cell(uv * vec2(6.0, 5.0) + w * 1.2, vec2(6.0, 5.0), id);
    vec2 b = cell(uv * vec2(22.0, 18.0) + w * 3.0, vec2(22.0, 18.0), id2);
    float h = (1.0 - a.x * a.x) * 0.62 + (1.0 - b.x) * 0.16 + fbm(uv * 24.0, vec2(24.0)) * 0.22;
    float patchy = smoothstep(0.50, 0.66, fbm(uv * 3.0 + 4.0, vec2(3.0)));
    float dots = (1.0 - smoothstep(0.16, 0.30, b.x)) * step(0.45, id2) * patchy;
    float vein = (1.0 - smoothstep(0.015, 0.05, a.y)) * step(0.62, id) * 0.85;
    return vec2(h, max(dots, vein));
  }
#elif STYLE == 2
  vec2 styled(vec2 uv) {   // riveted plates, with a few little round windows
    vec2 q = uv * vec2(6.0, 8.0);
    q.x += mod(floor(q.y), 2.0) * 0.5;
    vec2 id = mod(floor(q), vec2(6.0, 8.0)), f = fract(q);
    float edge = min(min(f.x, 1.0 - f.x) * 1.7, min(f.y, 1.0 - f.y));
    float seam = smoothstep(0.02, 0.09, edge);
    vec2 rv = abs(f - 0.5) - vec2(0.38, 0.34);
    float rivet = 1.0 - smoothstep(0.03, 0.07, length(rv * vec2(1.6, 1.0)));
    float k = h1(id + 3.0, vec2(6.0, 8.0));
    float brushed = fbm(vec2(uv.x * 60.0, uv.y * 6.0), vec2(60.0, 6.0));
    float h = seam * 0.34 + rivet * 0.30 + k * 0.24 + brushed * 0.20 + fbm(uv * 12.0, vec2(12.0)) * 0.12;
    float r = length((f - 0.5) * vec2(1.7, 1.0));
    float glass = (1.0 - smoothstep(0.17, 0.21, r)) * step(0.80, k);
    float rim = smoothstep(0.20, 0.23, r) * (1.0 - smoothstep(0.26, 0.30, r)) * step(0.80, k);
    return vec2(h + rim * 0.4 - glass * 0.3, glass);
  }
#elif STYLE == 3
  vec2 styled(vec2 uv) {   // fractured ice: flat faces, bright breaks
    float id, id2;
    vec2 w = vec2(fbm(uv * 3.0, vec2(3.0)), fbm(uv * 3.0 + 9.0, vec2(3.0))) - 0.5;
    vec2 p = uv * vec2(7.0, 4.0) + w * 0.7;
    vec2 a = cell(p, vec2(7.0, 4.0), id);
    vec2 b = cell(uv * vec2(17.0, 11.0) + w, vec2(17.0, 11.0), id2);
    vec2 f = fract(p) - 0.5;
    float face = dot(f, vec2(id - 0.5, fract(id * 7.3) - 0.5)) * 1.1;
    float h = 0.55 + face + (id - 0.5) * 0.5 + fract(id2 * 5.1) * 0.20 + fbm(uv * 30.0, vec2(30.0)) * 0.10 + (1.0 - smoothstep(0.0, 0.05, a.y)) * 0.35;
    float crack = (1.0 - smoothstep(0.0, 0.035, a.y)) * step(0.35, id);
    return vec2(h, crack);
  }
#elif STYLE == 4
  vec2 styled(vec2 uv) {   // machined panels and lit conduits
    vec2 q = uv * vec2(8.0, 6.0);
    vec2 id = mod(floor(q), vec2(8.0, 6.0)), f = fract(q);
    float k = h1(id + 5.0, vec2(8.0, 6.0));
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float groove = smoothstep(0.02, 0.10, edge);
    float inner = smoothstep(0.17, 0.21, edge) * step(0.5, k);
    float fins = step(0.5, fract(f.y * 6.0)) * step(k, 0.25) * step(0.18, edge);
    float h = groove * 0.34 + inner * 0.22 + fins * 0.20 + k * 0.20 + fbm(uv * 20.0, vec2(20.0)) * 0.10;
    float line = (1.0 - smoothstep(0.015, 0.045, abs(f.x - 0.5))) * step(0.68, h1(vec2(id.x, 2.0), vec2(8.0, 6.0)));
    float dash = line * step(0.22, fract(f.y * 3.0));
    float node = (1.0 - smoothstep(0.06, 0.09, length(f - 0.5))) * step(0.90, k);
    return vec2(h, max(dash, node));
  }
#endif

  float height(vec2 uv) {
    vec2 w = vec2(fbm(uv * 4.0, vec2(4.0)), fbm(uv * 4.0 + 9.0, vec2(4.0))) - 0.5;
    // beds of stone, each standing proud of its neighbour by its own amount
    float bed = uv.y * 11.0 + w.x * 2.6 + sin(uv.x * 6.2831853) * 0.35;
    float k = floor(bed), f = fract(bed);
    float a = h1(vec2(mod(k, 11.0), 3.0), vec2(11.0)), b = h1(vec2(mod(k + 1.0, 11.0), 3.0), vec2(11.0));
    float ledge = mix(a, b, smoothstep(0.80, 1.0, f));
    float seam = smoothstep(0.0, 0.07, abs(f - 0.9));
    // joints break each bed into blocks, at different places bed by bed
    float jx = uv.x * 7.0 + a * 5.0 + w.y * 1.6, jc = fract(jx);
    float jk = h1(vec2(mod(floor(jx), 7.0), mod(k, 11.0)), vec2(7.0, 11.0));
    float joint = 1.0 - (1.0 - smoothstep(0.0, 0.05, min(jc, 1.0 - jc))) * step(0.45, jk);
    float tilt = (jc - 0.5) * (jk - 0.5) * 0.5;
    float lines = fbm(vec2(uv.x * 5.0 + w.x * 2.0, uv.y * 40.0 + w.x * 9.0), vec2(5.0, 40.0));
    float fine = fbm(uv * 24.0 + w * 2.0, vec2(24.0));
    float cr = smoothstep(0.0, 0.07, cracks(uv * vec2(5.0, 4.0) + w * 1.6, vec2(5.0, 4.0)) + smoothstep(0.35, 0.6, fbm(uv * 3.0 + 4.0, vec2(3.0))) * 0.2);
    return ledge * 0.50 + seam * joint * 0.22 + tilt + lines * 0.22 + fine * 0.34 + cr * 0.12 + w.y * 0.25;
  }
  void main() {
    float e = 1.0 / 420.0;
#if STYLE > 0
    vec2 s = styled(vUv);
    float h = s.x;
    float dx = styled(vUv + vec2(e, 0.0)).x - h, dy = styled(vUv + vec2(0.0, e)).x - h;
    float tone = clamp(0.05 + h * 0.56 + (fbm(vUv * 8.0 + 3.0, vec2(8.0)) - 0.5) * 0.3, 0.0, 1.0);
    float wet = smoothstep(0.42, 0.72, fbm(vUv * vec2(6.0, 2.0) + 5.0, vec2(6.0, 2.0)));
    float a = s.y > 0.01 ? 0.5 + 0.5 * clamp(s.y, 0.0, 1.0) : 0.1 + 0.4 * wet;
    gl_FragColor = vec4(0.5 - clamp(dx * 4.2, -0.5, 0.5), 0.5 - clamp(dy * 4.2, -0.5, 0.5), tone, a);
#else
    float h = height(vUv);
    float dx = height(vUv + vec2(e, 0.0)) - h, dy = height(vUv + vec2(0.0, e)) - h;
    float tone = clamp(0.02 + h * 0.60 + (fbm(vUv * 8.0 + 3.0, vec2(8.0)) - 0.5) * 0.5, 0.0, 1.0);
    float wet = smoothstep(0.42, 0.72, fbm(vUv * vec2(6.0, 2.0) + 5.0, vec2(6.0, 2.0)));
    gl_FragColor = vec4(0.5 - clamp(dx * 4.2, -0.5, 0.5), 0.5 - clamp(dy * 4.2, -0.5, 0.5), tone, 0.25 + 0.75 * wet);
#endif
  }
`;

// Last full-screen pass, desktop only: soft shoulder, slight darkening at the rim, film grain.
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as unknown },
    uTime: { value: 0 },
    uSqueeze: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uSqueeze; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 hi = max(c - 0.72, 0.0);
      c = min(c, 0.72) + 0.28 * (1.0 - exp(-hi / 0.28));
      vec2 q = vUv - 0.5;
      c *= 1.0 - dot(q, q) * (0.55 + uSqueeze * 1.1);
      float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c += n * (0.018 + 0.02 * c);
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};
