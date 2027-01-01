// three.js carries the shader text of all its ready-made materials, about 138 kB (25 kB as sent).
// ABYSS draws everything with its own shaders, so that text is left out of the build.
// The code of three.js is not touched. A material that does need a missing piece fails to
// compile with the words below; the piece must then be added to KEEP.

/** What our own shaders and the desktop glow passes do use. tests/slim-three.test.ts checks this list. */
export const KEEP = ['common', 'colorspace_fragment', 'colorspace_pars_fragment', 'tonemapping_fragment', 'tonemapping_pars_fragment'];
export const GONE = '#error left out by tools/slim-three.ts';

/** Every piece is one line: var some_name = "..."; they end where the list of pieces begins. */
export function slimThree(code: string): { code: string; left: string[] } {
  const end = code.indexOf('const ShaderChunk = {'), left: string[] = [];
  if (end < 0) return { code, left };
  const head = code.slice(0, end).replace(/^(var|const) ([\w$]+) = "(?:[^"\\\n]|\\.)*";$/gm, (line, kind, name) => {
    if (KEEP.indexOf(name) >= 0 || line.length < 60) return line;
    left.push(name);
    return `${kind} ${name} = "${GONE}";`;
  });
  return { code: head + code.slice(end), left };
}

export function slimThreePlugin() {
  return {
    name: 'slim-three',
    apply: 'build' as const,
    transform(this: { warn(message: string): void }, code: string, id: string) {
      if (!/three[\\/]build[\\/]three\.module\.js$/.test(id)) return null;
      const out = slimThree(code);
      if (!out.left.length) this.warn('three.js looks different now: nothing was left out, so the game is about 25 kB heavier.');
      return { code: out.code, map: null };
    },
  };
}
