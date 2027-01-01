import { defineConfig } from 'vite';
import { slimThreePlugin } from './tools/slim-three.ts';

// Base is always `/` for Cloudflare (abyss.imidlalo.co.za).
// GitHub Pages uses `npm run build:gh` which passes --base=/abyss-game/.
export default defineConfig({
  base: '/',
  plugins: [slimThreePlugin()],
  build: {
    target: 'chrome64',       // smart TVs run a much older Chrome than phones do
    cssCodeSplit: false,
  },
});
