// The build leaves out three.js's unused shader text. Nothing we draw may need a piece that is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GONE, KEEP, slimThree } from '../tools/slim-three.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const three = read('node_modules/three/build/three.module.js');
const addons = ['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'ShaderPass', 'MaskPass', 'Pass'].map((n) => read(`node_modules/three/examples/jsm/postprocessing/${n}.js`))
  .concat(['CopyShader', 'LuminosityHighPassShader'].map((n) => read(`node_modules/three/examples/jsm/shaders/${n}.js`)));
const ours = readdirSync(new URL('../src', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => read(`src/${f}`));

test('most of the unused shader text is found and left out', () => {
  const { code, left } = slimThree(three);
  assert.ok(left.length > 120, `only ${left.length} pieces found`);
  assert.ok(three.length - code.length > 120000, `only ${three.length - code.length} letters saved`);
});

test('the code of three.js itself is not touched', () => {
  const from = (s: string) => s.slice(s.indexOf('const ShaderChunk = {'));
  assert.equal(from(slimThree(three).code), from(three));
});

test('every piece our shaders ask for is kept whole', () => {
  const slim = slimThree(three).code;
  const line = (s: string, name: string) => s.split('\n').find((l) => l.startsWith(`var ${name} = `));
  const asked = new Set<string>();
  const ask = (text: string) => { for (const m of text.matchAll(/#include <(\w+)>/g)) if (!asked.has(m[1])) { asked.add(m[1]); ask(line(three, m[1]) || ''); } };
  [...ours, ...addons].forEach(ask);
  // these two go into every shader three.js puts together
  for (const name of [...asked, 'colorspace_pars_fragment', 'tonemapping_pars_fragment']) {
    assert.ok(KEEP.includes(name), `${name} is used but not in KEEP`);
    assert.ok(line(three, name), `${name} is not in three.js any more`);
    assert.equal(line(slim, name), line(three, name));
  }
  assert.ok(slim.includes(GONE));
});

test('the game makes no ready-made three.js material', () => {
  for (const text of ours) assert.doesNotMatch(text, /new THREE\.(?!Shader)\w*Material\b|scene\.(background|environment)\b|castShadow/);
});
