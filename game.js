/**
 * OwlGuard1 — meter grid with a wall map
 *
 * Tunables live in:
 *   config/world.js     — world size, grid, colors, scale, active map
 *   config/controls.js  — accel, max speed, friction, key bindings
 *   maps/<name>/        — one folder per map (image, scale, spawn)
 */

// Fresh URL on every visit. A pinned ?v= kept the previous module in the
// HTTP cache, so the browser kept running the old 6 m/s cap after the
// config file itself already said 1.5 m/s.
const configStamp = Date.now();
const { world } = await import(`./config/world.js?t=${configStamp}`);
const { controls } = await import(`./config/controls.js?t=${configStamp}`);

const {
  size: WORLD_SIZE,
  metersPerCell: METERS_PER_CELL,
  majorEvery: MAJOR_EVERY,
  viewWidthMeters: VIEW_WIDTH_METERS,
  maxViewHalfWidthMeters: MAX_VIEW_HALF_WIDTH,
  zoomSpeed: ZOOM_SPEED,
  zoomOutMinFactor: ZOOM_OUT_MIN_FACTOR,
  zoomInMinFactor: ZOOM_IN_MIN_FACTOR,
  zoomInMaxFactor: ZOOM_IN_MAX_FACTOR,
  playerRadiusM: PLAYER_RADIUS_M,
  background: BACKGROUND,
  grid: GRID,
  map: MAP_ID,
} = world;

const {
  accel: ACCEL,
  maxSpeed: MAX_SPEED,
  friction: FRICTION,
  sprintSpeed: SPRINT_SPEED,
  sprintAccel: SPRINT_ACCEL,
  sprintDecel: SPRINT_DECEL,
  sprintSteer: SPRINT_STEER,
  keys: KEY_BIND,
} = controls;

const MOVE_KEYS = new Set(Object.values(KEY_BIND));

const PLAYER_FILL = "#d0d0d0";
const PLAYER_STROKE = "#111111";
const ARROW_FILL = "#3b6ec2";
const ARROW_STROKE = "#111111";

// --- State ------------------------------------------------------------------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const player = {
  x: WORLD_SIZE / 2,
  y: WORLD_SIZE / 2,
  vx: 0,
  vy: 0,
  angle: -Math.PI / 2, // radians; 0 = +X (right), -π/2 = up on screen
};

const mouse = { screenX: 0, screenY: 0, worldX: 0, worldY: 0, active: false };
const keys = new Set();
/** Left Shift. Right Shift does not sprint. */
let sprintHeld = false;
/**
 * Set when a sprint wedges on a corner. The next move starts at walk
 * speed and ramps back to sprint, even if Shift stayed down.
 */
let sprintFromWalk = false;

/** Layout size in CSS px (from the canvas box, not window — avoids wrong width). */
let cssW = 0;
let cssH = 0;
let dpr = 1;
/** Horizontal meters currently in view. Starts at the closest zoom. */
const MIN_VIEW_WIDTH = VIEW_WIDTH_METERS;
const MAX_VIEW_WIDTH = Math.max(MIN_VIEW_WIDTH, MAX_VIEW_HALF_WIDTH * 2);
let viewWidthMeters = MIN_VIEW_WIDTH;
/** Backing-store px per world meter — canvas.width / viewWidthMeters. */
let pixelsPerMeter = 1;
let lastTime = performance.now();

// --- Input ------------------------------------------------------------------
window.addEventListener("keydown", (e) => {
  if (e.code === "ShiftLeft") {
    sprintHeld = true;
    e.preventDefault();
  }
  const k = e.key.toLowerCase();
  if (MOVE_KEYS.has(k)) {
    keys.add(k);
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "ShiftLeft") {
    sprintHeld = false;
    sprintFromWalk = false;
  }
  keys.delete(e.key.toLowerCase());
});
window.addEventListener("blur", () => {
  keys.clear();
  sprintHeld = false;
  sprintFromWalk = false;
});

window.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  // Convert CSS-pixel mouse → backing-store pixels (drawing space).
  // May fall outside the canvas; that still counts as distance from the player.
  const sx = rect.width > 0 ? (e.clientX - rect.left) * (canvas.width / rect.width) : 0;
  const sy = rect.height > 0 ? (e.clientY - rect.top) * (canvas.height / rect.height) : 0;
  mouse.screenX = sx;
  mouse.screenY = sy;
  mouse.active = true;
});

// --- Resize / scale ---------------------------------------------------------
/**
 * Fit the bitmap to the laid-out canvas and set px/m from viewWidthMeters.
 * Drawing uses backing-store pixels with identity transform so DPR cannot
 * double the visible world span (a CSS-px scale + lost setTransform did).
 */
function syncViewport() {
  dpr = Math.max(1, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  // Fall back to window only if layout hasn't given the canvas a box yet
  cssW = rect.width > 0 ? rect.width : window.innerWidth;
  cssH = rect.height > 0 ? rect.height : window.innerHeight;
  const bw = Math.max(1, Math.floor(cssW * dpr));
  const bh = Math.max(1, Math.floor(cssH * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  applyViewScale();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
window.addEventListener("resize", syncViewport);
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncViewport);
}
syncViewport();
// Layout can settle after the first paint — sync again next frame
requestAnimationFrame(syncViewport);

function applyViewScale() {
  if (canvas.width > 0) pixelsPerMeter = canvas.width / viewWidthMeters;
}

/**
 * 0 on the player, 0.5 halfway to the visible edge, 1 on that edge.
 * The larger axis wins, matching the halfway rectangle.
 */
function cursorEdgeT(dx, dy, edgeX, edgeY) {
  const nx = edgeX > 1 ? Math.abs(dx) / edgeX : 0;
  const ny = edgeY > 1 ? Math.abs(dy) / edgeY : 0;
  return Math.max(nx, ny);
}

/**
 * Widen past halfway to the screen edge, narrow inside it.
 * Exactly halfway holds. Zoom-out starts at ZOOM_OUT_MIN_FACTOR of
 * zoomSpeed and reaches zoomSpeed at the edge. Zoom-in starts at
 * ZOOM_IN_MIN_FACTOR and reaches ZOOM_IN_MAX_FACTOR on the player.
 */
function updateZoom(dt) {
  if (!mouse.active) return;
  const cam = cameraOrigin();
  const p = worldToScreen(player.x, player.y, cam);
  const dx = mouse.screenX - p.x;
  const dy = mouse.screenY - p.y;
  const edgeX = dx >= 0 ? canvas.width - p.x : p.x;
  const edgeY = dy >= 0 ? canvas.height - p.y : p.y;
  const t = cursorEdgeT(dx, dy, edgeX, edgeY);
  let dir = 0;
  let factor = 0;
  if (t > 0.5) {
    dir = 1;
    const u = Math.min(1, (t - 0.5) / 0.5);
    factor = ZOOM_OUT_MIN_FACTOR + (1 - ZOOM_OUT_MIN_FACTOR) * u;
  } else if (t < 0.5) {
    dir = -1;
    const u = Math.min(1, (0.5 - t) / 0.5);
    factor = ZOOM_IN_MIN_FACTOR + (ZOOM_IN_MAX_FACTOR - ZOOM_IN_MIN_FACTOR) * u;
  }
  viewWidthMeters = clamp(
    viewWidthMeters + dir * factor * ZOOM_SPEED * dt,
    MIN_VIEW_WIDTH,
    MAX_VIEW_WIDTH
  );
}

// --- Camera (world meters → backing-store px) -------------------------------
function cameraOrigin() {
  // Center camera on player; clamp so we don't show outside the world when near edges
  const viewW = canvas.width / pixelsPerMeter;
  const viewH = canvas.height / pixelsPerMeter;
  let ox = player.x - viewW / 2;
  let oy = player.y - viewH / 2;
  ox = clamp(ox, 0, Math.max(0, WORLD_SIZE - viewW));
  oy = clamp(oy, 0, Math.max(0, WORLD_SIZE - viewH));
  return { ox, oy, viewW, viewH };
}

function worldToScreen(wx, wy, cam) {
  return {
    x: (wx - cam.ox) * pixelsPerMeter,
    y: (wy - cam.oy) * pixelsPerMeter,
  };
}

function screenToWorld(sx, sy, cam) {
  return {
    x: cam.ox + sx / pixelsPerMeter,
    y: cam.oy + sy / pixelsPerMeter,
  };
}

/** Snap a CSS-pixel coordinate so a stroke of `lineWidth` lands on the pixel grid. */
function snapStrokeCoord(v, lineWidth) {
  const odd = Math.round(lineWidth) % 2 === 1;
  return odd ? Math.round(v - 0.5) + 0.5 : Math.round(v);
}

/**
 * Sprint velocity. Along the desired direction, speed changes at
 * sprintAccel. Anything still moving the previous way (sideways or
 * backward relative to the new facing) is removed at sprintSteer.
 */
function steerSprint(dt, desVx, desVy) {
  const desSpeed = Math.hypot(desVx, desVy);
  if (desSpeed < 1e-6) return;
  const dx = desVx / desSpeed;
  const dy = desVy / desSpeed;
  let along = player.vx * dx + player.vy * dy;
  let perpX = player.vx - along * dx;
  let perpY = player.vy - along * dy;
  const perp = Math.hypot(perpX, perpY);
  if (perp > 1e-6) {
    const kept = Math.max(0, perp - SPRINT_STEER * dt);
    perpX *= kept / perp;
    perpY *= kept / perp;
  }
  if (along < 0) {
    along = Math.min(0, along + SPRINT_STEER * dt);
  } else {
    const delta = desSpeed - along;
    const step = Math.min(Math.abs(delta), SPRINT_ACCEL * dt);
    along += Math.sign(delta) * step;
  }
  player.vx = dx * along + perpX;
  player.vy = dy * along + perpY;
}

// --- Update -----------------------------------------------------------------
function update(dt) {
  const cam = cameraOrigin();
  const w = screenToWorld(mouse.screenX, mouse.screenY, cam);
  mouse.worldX = w.x;
  mouse.worldY = w.y;

  // Face mouse cursor
  player.angle = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);

  // Desired velocity from WASD relative to facing
  // W = forward along angle, S = back, A = left (perp), D = right (perp)
  const forwardX = Math.cos(player.angle);
  const forwardY = Math.sin(player.angle);
  const rightX = Math.cos(player.angle + Math.PI / 2);
  const rightY = Math.sin(player.angle + Math.PI / 2);

  let inputF = 0; // +1 forward, -1 back
  let inputS = 0; // +1 right, -1 left
  if (keys.has(KEY_BIND.forward)) inputF += 1;
  if (keys.has(KEY_BIND.back)) inputF -= 1;
  if (keys.has(KEY_BIND.right)) inputS += 1;
  if (keys.has(KEY_BIND.left)) inputS -= 1;

  // Normalize so diagonal isn't faster
  const mag = Math.hypot(inputF, inputS);
  if (mag > 1) {
    inputF /= mag;
    inputS /= mag;
  }

  // Left Shift raises the forward cap. Back and strafe stay as set.
  const sprinting = sprintHeld && inputF > 0;
  const forwardSpeed = sprinting ? SPRINT_SPEED : MAX_SPEED.forward;

  // Desired velocity vector (m/s), direction-specific max speeds
  let desVx = 0;
  let desVy = 0;
  if (inputF > 0) {
    desVx += forwardX * inputF * forwardSpeed;
    desVy += forwardY * inputF * forwardSpeed;
  } else if (inputF < 0) {
    desVx += forwardX * inputF * MAX_SPEED.back;
    desVy += forwardY * inputF * MAX_SPEED.back;
  }
  if (inputS !== 0) {
    desVx += rightX * inputS * MAX_SPEED.strafe;
    desVy += rightY * inputS * MAX_SPEED.strafe;
  }

  // Acceleration toward desired velocity
  if (mag > 0) {
    // Blend accel by dominant input type (forward / back / strafe)
    let accel = ACCEL.strafe;
    if (Math.abs(inputF) >= Math.abs(inputS)) {
      accel = inputF >= 0 ? ACCEL.forward : ACCEL.back;
    }
    if (sprinting) {
      // Speed along the new facing ramps at sprintAccel. Leftover
      // speed from the previous facing is cut at sprintSteer, so a
      // hard mouse turn does not keep sliding the old way.
      steerSprint(dt, desVx, desVy);
    } else {
      const speedNow = Math.hypot(player.vx, player.vy);
      if (speedNow > MAX_SPEED.forward) {
        // Shift released (or forward released) while still above the walk cap.
        accel = SPRINT_DECEL;
      }

      const dvx = desVx - player.vx;
      const dvy = desVy - player.vy;
      const dist = Math.hypot(dvx, dvy);
      if (dist > 1e-6) {
        const step = Math.min(accel * dt, dist);
        player.vx += (dvx / dist) * step;
        player.vy += (dvy / dist) * step;
      }
    }
  } else {
    // Friction when no input
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > 1e-6) {
      const step = Math.min(FRICTION * dt, speed);
      player.vx -= (player.vx / speed) * step;
      player.vy -= (player.vy / speed) * step;
    } else {
      player.vx = 0;
      player.vy = 0;
    }
  }

  // Sprint is the absolute cap. Walk caps are enforced by desired velocity,
  // so a released Shift can brake from sprint speed instead of snapping.
  const maxCap = Math.max(SPRINT_SPEED, MAX_SPEED.forward, MAX_SPEED.back, MAX_SPEED.strafe);
  const spd = Math.hypot(player.vx, player.vy);
  if (spd > maxCap) {
    player.vx = (player.vx / spd) * maxCap;
    player.vy = (player.vy / spd) * maxCap;
  }

  // After a corner wedge, don't let the steer throw away the walk-speed
  // restart when the facing changes. Hold the floor until the disc moves.
  if (sprinting && sprintFromWalk) {
    const des = Math.hypot(desVx, desVy);
    const along = des > 1e-6 ? (player.vx * desVx + player.vy * desVy) / des : 0;
    if (des > 1e-6 && along < MAX_SPEED.forward) {
      const scale = MAX_SPEED.forward / des;
      player.vx = desVx * scale;
      player.vy = desVy * scale;
    }
  }

  const step = moveAgainstWalls(player.x, player.y, player.vx * dt, player.vy * dt);
  player.x = clamp(step.x, PLAYER_RADIUS_M, WORLD_SIZE - PLAYER_RADIUS_M);
  player.y = clamp(step.y, PLAYER_RADIUS_M, WORLD_SIZE - PLAYER_RADIUS_M);

  if (!sprinting) {
    sprintFromWalk = false;
  } else if (step.cornerHung) {
    sprintFromWalk = true;
    const des = Math.hypot(desVx, desVy);
    if (des > 1e-6) {
      const scale = MAX_SPEED.forward / des;
      player.vx = desVx * scale;
      player.vy = desVy * scale;
    }
  } else if (sprintFromWalk) {
    sprintFromWalk = false;
  }
}

// --- Draw -------------------------------------------------------------------
function draw() {
  // Keep identity transform; scale lives in pixelsPerMeter (backing-store px)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const cam = cameraOrigin();

  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawMap(cam);
  drawGrid(cam);
  drawWorldBorder(cam);
  drawPlayer(cam);
}

function drawMap(cam) {
  const topLeft = worldToScreen(map.originX, map.originY, cam);
  ctx.drawImage(
    map.image,
    topLeft.x,
    topLeft.y,
    map.widthM * pixelsPerMeter,
    map.heightM * pixelsPerMeter
  );
}

function drawGrid(cam) {
  const cell = METERS_PER_CELL;
  const minorW = GRID.lineWidth * dpr;
  const majorW = GRID.majorLineWidth * dpr;
  // Integer cell indices covering the viewport (avoids float drift on x += cell)
  const i0 = Math.floor(cam.ox / cell);
  const j0 = Math.floor(cam.oy / cell);
  const i1 = Math.ceil((cam.ox + cam.viewW) / cell);
  const j1 = Math.ceil((cam.oy + cam.viewH) / cell);
  const yTop = Math.max(0, cam.oy);
  const yBot = Math.min(WORLD_SIZE, cam.oy + cam.viewH);
  const xLeft = Math.max(0, cam.ox);
  const xRight = Math.min(WORLD_SIZE, cam.ox + cam.viewW);

  // Minor dashed 1 m cells (skip major positions so solid lines stay clean)
  ctx.save();
  ctx.strokeStyle = GRID.color;
  ctx.lineWidth = minorW;
  ctx.setLineDash(GRID.dash.map((n) => n * dpr));
  ctx.lineDashOffset = 0;
  ctx.beginPath();

  for (let i = i0; i <= i1; i++) {
    const x = i * cell;
    if (x < 0 || x > WORLD_SIZE) continue;
    if (i % MAJOR_EVERY === 0) continue;
    const sx = snapStrokeCoord((x - cam.ox) * pixelsPerMeter, minorW);
    const top = worldToScreen(x, yTop, cam);
    const bot = worldToScreen(x, yBot, cam);
    ctx.moveTo(sx, top.y);
    ctx.lineTo(sx, bot.y);
  }
  for (let j = j0; j <= j1; j++) {
    const y = j * cell;
    if (y < 0 || y > WORLD_SIZE) continue;
    if (j % MAJOR_EVERY === 0) continue;
    const sy = snapStrokeCoord((y - cam.oy) * pixelsPerMeter, minorW);
    const left = worldToScreen(xLeft, y, cam);
    const right = worldToScreen(xRight, y, cam);
    ctx.moveTo(left.x, sy);
    ctx.lineTo(right.x, sy);
  }
  ctx.stroke();
  ctx.restore();

  // Major solid lines every MAJOR_EVERY cells (10 m by default) — drawn on top
  const majorStep = cell * MAJOR_EVERY;
  const mi0 = Math.floor(cam.ox / majorStep);
  const mj0 = Math.floor(cam.oy / majorStep);
  const mi1 = Math.ceil((cam.ox + cam.viewW) / majorStep);
  const mj1 = Math.ceil((cam.oy + cam.viewH) / majorStep);

  ctx.save();
  ctx.strokeStyle = GRID.majorColor;
  ctx.lineWidth = majorW;
  // Force solid stroke — must clear dash left by the minor pass
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.beginPath();

  for (let mi = mi0; mi <= mi1; mi++) {
    const x = mi * majorStep;
    if (x < 0 || x > WORLD_SIZE) continue;
    const sx = snapStrokeCoord((x - cam.ox) * pixelsPerMeter, majorW);
    const top = worldToScreen(x, yTop, cam);
    const bot = worldToScreen(x, yBot, cam);
    ctx.moveTo(sx, top.y);
    ctx.lineTo(sx, bot.y);
  }
  for (let mj = mj0; mj <= mj1; mj++) {
    const y = mj * majorStep;
    if (y < 0 || y > WORLD_SIZE) continue;
    const sy = snapStrokeCoord((y - cam.oy) * pixelsPerMeter, majorW);
    const left = worldToScreen(xLeft, y, cam);
    const right = worldToScreen(xRight, y, cam);
    ctx.moveTo(left.x, sy);
    ctx.lineTo(right.x, sy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWorldBorder(cam) {
  const a = worldToScreen(0, 0, cam);
  const b = worldToScreen(WORLD_SIZE, WORLD_SIZE, cam);
  ctx.save();
  ctx.strokeStyle = GRID.majorColor;
  ctx.lineWidth = 2 * dpr;
  ctx.setLineDash([]);
  ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  ctx.restore();
}

function drawPlayer(cam) {
  const p = worldToScreen(player.x, player.y, cam);
  const r = PLAYER_RADIUS_M * pixelsPerMeter;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(player.angle);

  // Disc
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = PLAYER_FILL;
  ctx.fill();
  ctx.lineWidth = 2 * dpr;
  ctx.strokeStyle = PLAYER_STROKE;
  ctx.setLineDash([]);
  ctx.stroke();

  // Arrow pointing along local +X (facing), matching ref token
  const tip = r * 0.72;
  const base = -r * 0.28;
  const halfW = r * 0.38;
  const shaftHalf = r * 0.14;
  const shaftBack = -r * 0.55;

  ctx.beginPath();
  // Arrow head (triangle) + short shaft
  ctx.moveTo(tip, 0);
  ctx.lineTo(base, -halfW);
  ctx.lineTo(base, -shaftHalf);
  ctx.lineTo(shaftBack, -shaftHalf);
  ctx.lineTo(shaftBack, shaftHalf);
  ctx.lineTo(base, shaftHalf);
  ctx.lineTo(base, halfW);
  ctx.closePath();
  ctx.fillStyle = ARROW_FILL;
  ctx.fill();
  ctx.lineWidth = 1.5 * dpr;
  ctx.strokeStyle = ARROW_STROKE;
  ctx.stroke();

  ctx.restore();
}

// --- Loop -------------------------------------------------------------------
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  // Re-sync every frame so first layout / DPR / fullscreen can't leave a stale scale
  syncViewport();
  updateZoom(dt);
  applyViewScale();
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
const map = await loadMap(MAP_ID);
player.x = map.spawnX;
player.y = map.spawnY;
if (circleHitsWall(player.x, player.y)) {
  console.error("Player spawn overlaps a wall");
}
lastTime = performance.now();
requestAnimationFrame(frame);

// --- Map --------------------------------------------------------------------
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image ${url}`));
    img.src = url;
  });
}

async function loadMap(id) {
  const base = new URL(`./maps/${id}/`, import.meta.url);
  const metaRes = await fetch(new URL(`map.json?t=${configStamp}`, base), {
    cache: "no-store",
  });
  if (!metaRes.ok) throw new Error(`Map ${id} failed to load (${metaRes.status})`);
  const meta = await metaRes.json();
  const ppm = meta.imagePixelsPerMeter;
  const image = await loadImage(new URL(`${meta.image}?t=${configStamp}`, base).href);

  const off = document.createElement("canvas");
  off.width = image.width;
  off.height = image.height;
  const octx = off.getContext("2d", { willReadFrequently: true });
  octx.drawImage(image, 0, 0);
  const { data } = octx.getImageData(0, 0, image.width, image.height);
  const mask = new Uint8Array(image.width * image.height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    if (data[i + 3] > 128 && data[i] < 128 && data[i + 1] < 128 && data[i + 2] < 128) {
      mask[p] = 1;
    }
  }

  const widthM = image.width / ppm;
  const heightM = image.height / ppm;
  // Center the map on the existing grid world.
  const originX = (WORLD_SIZE - widthM) / 2;
  const originY = (WORLD_SIZE - heightM) / 2;
  const spawn = meta.spawn.p1;
  return {
    name: meta.name || id,
    image,
    mask,
    ppm,
    widthPx: image.width,
    heightPx: image.height,
    widthM,
    heightM,
    originX,
    originY,
    spawnX: originX + spawn.x,
    spawnY: originY + spawn.y,
  };
}

/**
 * Closest point on a wall pixel near a circle center in map pixels.
 * dx, dy point from that point back to the center.
 */
function nearestWallPoint(cx, cy) {
  const rad = PLAYER_RADIUS_M * map.ppm;
  const reach = rad + 1.5;
  const x0 = Math.floor(cx - reach);
  const y0 = Math.floor(cy - reach);
  const x1 = Math.floor(cx + reach);
  const y1 = Math.floor(cy + reach);
  const w = map.widthPx;
  const hgt = map.heightPx;
  const mask = map.mask;
  let best = Infinity;
  let found = false;
  let bdx = 0;
  let bdy = 0;
  for (let py = y0; py <= y1; py++) {
    if (py < 0 || py >= hgt) continue;
    const row = py * w;
    for (let px = x0; px <= x1; px++) {
      if (px < 0 || px >= w || mask[row + px] === 0) continue;
      const nx = cx < px ? px : cx > px + 1 ? px + 1 : cx;
      const ny = cy < py ? py : cy > py + 1 ? py + 1 : cy;
      const dx = cx - nx;
      const dy = cy - ny;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) {
        best = d2;
        bdx = dx;
        bdy = dy;
        found = true;
      }
    }
  }
  if (!found) return null;
  return { d2: best, dx: bdx, dy: bdy, rad };
}

/** True when the collision circle at world (x, y) overlaps a wall pixel. */
function circleHitsWall(x, y) {
  const ppm = map.ppm;
  const cx = (x - map.originX) * ppm;
  const cy = (y - map.originY) * ppm;
  const hit = nearestWallPoint(cx, cy);
  return hit !== null && hit.d2 < hit.rad * hit.rad;
}

/** Unit normal pointing out of the wall, in world axes, when nearly touching. */
function wallNormal(x, y) {
  const ppm = map.ppm;
  const cx = (x - map.originX) * ppm;
  const cy = (y - map.originY) * ppm;
  const hit = nearestWallPoint(cx, cy);
  if (!hit || hit.d2 < 1e-8) return null;
  const d = Math.sqrt(hit.d2);
  // A little past the radius so a circle that stopped just shy of contact
  // still sees the corner it is resting on.
  if (d > hit.rad + 1.5) return null;
  return {
    x: hit.dx / d,
    y: hit.dy / d,
    axisAligned: Math.abs(hit.dx) < d * 0.25 || Math.abs(hit.dy) < d * 0.25,
  };
}

/**
 * Move the disc by (dx, dy). Slide along a wall, and off a corner when
 * one side of it is open, instead of stopping dead on the point.
 * cornerHung is a wedge: both axes are blocked and the disc barely moved.
 */
function moveAgainstWalls(x, y, dx, dy) {
  const intended = Math.hypot(dx, dy);
  let cx = x;
  let cy = y;
  let mx = dx;
  let my = dy;
  for (let iter = 0; iter < 3; iter++) {
    if (mx * mx + my * my < 1e-10) break;
    if (!circleHitsWall(cx + mx, cy + my)) {
      cx += mx;
      cy += my;
      mx = 0;
      my = 0;
      break;
    }
    let lo = 0;
    let hi = 1;
    if (!circleHitsWall(cx, cy)) {
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (circleHitsWall(cx + mx * mid, cy + my * mid)) hi = mid;
        else lo = mid;
      }
    }
    cx += mx * lo;
    cy += my * lo;
    const rem = 1 - lo;
    mx *= rem;
    my *= rem;
    const n = wallNormal(cx, cy);
    if (!n) break;
    const vn = mx * n.x + my * n.y;
    if (vn < 0) {
      mx -= vn * n.x;
      my -= vn * n.y;
    }
    // Head-on into a corner leaves no tangent speed, so the disc would
    // balance on the point. Nudge along the corner instead.
    if (!n.axisAligned && Math.hypot(mx, my) < intended * 0.2) {
      const tx = -n.y;
      const ty = n.x;
      let nudged = false;
      for (const s of [1, -1]) {
        for (const scale of [1, 0.5, 0.25]) {
          const len = Math.max(intended * scale, 0.012);
          if (!circleHitsWall(cx + tx * s * len, cy + ty * s * len)) {
            mx = tx * s * len;
            my = ty * s * len;
            nudged = true;
            break;
          }
        }
        if (nudged) break;
      }
      if (!nudged) {
        mx = 0;
        my = 0;
        break;
      }
    }
  }
  const moved = Math.hypot(cx - x, cy - y);
  const xBlocked = Math.abs(dx) > 1e-6 && circleHitsWall(x + dx, y);
  const yBlocked = Math.abs(dy) > 1e-6 && circleHitsWall(x, y + dy);
  const cornerHung = intended > 1e-4 && moved < intended * 0.25 && xBlocked && yBlocked;
  return { x: cx, y: cy, cornerHung };
}

// --- Utils ------------------------------------------------------------------
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
