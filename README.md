# ABYSS - Infinite Descent

ABYSS is a fast, procedural tunnel-runner built with Three.js and Vite.

[![Deploy to Cloudflare](https://img.shields.io/badge/Play%20Now-abyss.imidlalo.co.za-F38020?style=for-the-badge&logo=cloudflare)](https://abyss.imidlalo.co.za)
[![Play on GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=github)](https://bseptember.github.io/abyss-game/)

## Live Links

- **Primary (Cloudflare):** https://abyss.imidlalo.co.za
- GitHub repo: https://github.com/bseptember/abyss-game
- GitHub Pages (fallback): https://bseptember.github.io/abyss-game/

## Controls

- Mouse / Touch: Aim
- WASD / Arrow keys: Steer
- Space / Enter: Start or retry
- Escape: Pause and resume
- TV remote: arrows steer and move between buttons, Enter presses, Back goes up one screen

## Levels and craft

- Five levels, each with its own rock, light, sound and obstacle: The Shaft (bulkheads), Glow Caves (iris doors), The Brassworks (turbines), Blue Glacier (sliding jaws), The Reactor (ring doors)
- A level opens by reaching a depth in the one before (500, 600, 700, 800 m)
- Seven craft, opened by depth, gates and near misses
- Progress is saved on the device (`abyss-progress`); the old best and Top 10 keys still belong to The Shaft
- `npm test` proves the unlock rules and that every level can be flown

## Gameplay

- The hot, barred side of a bulkhead is closed
- The open side has a white rim and pale light coming through: fly there
- Score increases each gate you pass
- Local top-10 leaderboard is saved in browser storage

## Development

Requirements:

- Node.js 22+ (required by Wrangler)

Install and run:

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Deployment (Cloudflare)

Hosted like the other iMidlalo games (Workers static assets + custom domain).

| Setting | Value |
|--------|--------|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |
| Custom domain | `abyss.imidlalo.co.za` |

### CLI

```bash
npx wrangler login
npm run deploy
```

Cache headers live in `public/_headers`.

### GitHub Pages (optional fallback)

```bash
npm run build:gh
```

Workflow: `.github/workflows/pages.yml`

## License

This project is distributed under an All Rights Reserved license.
See `LICENSE` for details.
