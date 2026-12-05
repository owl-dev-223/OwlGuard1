# OwlGuard1

Step-by-step top-down 2D browser RPG (multiplayer later).

## Prototype 2 — Config + major grid

Minimal HTML Canvas playfield: 200×200 m world, 1 m dashed grid with solid major lines every 10 m, player token that faces the mouse and moves with WASD relative to facing.

### Run locally

```bash
# from repo root — any static server works (needed for ES module imports)
python3 -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080).

> Opening `index.html` via `file://` will not load the config modules (browser CORS). Use a static server.

### Controls

- **Mouse** — always visible; player arrow points toward cursor
- **W / S** — move forward / back along facing
- **A / D** — strafe left / right relative to facing

### Config files

| File | What to edit |
|---|---|
| `config/world.js` | World size, cell size, major-line interval, horizontal view span (m), grid colors & line widths |
| `config/controls.js` | Accel, max speed, friction, key bindings |

`game.js` is runtime only — movement loop, camera, and drawing. Tunables are imported from the config files above.
