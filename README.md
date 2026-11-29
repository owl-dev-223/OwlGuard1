# OwlGuard1

Step-by-step top-down 2D browser RPG (multiplayer later).

## Prototype 1 — Movement

Minimal HTML Canvas playfield: 200×200 m world, 1 m dashed grid, player token that faces the mouse and moves with WASD relative to facing.

### Run locally

```bash
# from repo root — any static server works
python3 -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080). Or open `index.html` directly in a browser.

### Controls

- **Mouse** — always visible; player arrow points toward cursor
- **W / S** — move forward / back along facing
- **A / D** — strafe left / right relative to facing

### Physics tunables (`game.js`)

| Variable | Meaning |
|---|---|
| `ACCEL_FORWARD` / `ACCEL_BACK` / `ACCEL_STRAFE` | Acceleration (m/s²) toward desired velocity |
| `MAX_SPEED_FORWARD` / `MAX_SPEED_BACK` / `MAX_SPEED_STRAFE` | Cap speed (m/s) per direction |
| `FRICTION` | Deceleration when no input (m/s²) |

Forward/back and strafe are separate so later balancing can make strafing feel different from running.
