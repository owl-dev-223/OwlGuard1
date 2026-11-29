/**
 * OwlGuard1 — Prototype 1: movement + facing
 *
 * Physics tunables (meters / seconds): tweak these first.
 * Forward/back and strafe share separate accel & max-speed so later
 * balancing can make strafing feel different from running.
 */

// --- Physics tunables -------------------------------------------------------
const ACCEL_FORWARD = 18;   // m/s² toward forward desired velocity
const ACCEL_BACK    = 14;   // m/s² toward backward desired velocity
const ACCEL_STRAFE  = 16;   // m/s² toward left/right desired velocity

const MAX_SPEED_FORWARD = 6;  // m/s
const MAX_SPEED_BACK    = 4;  // m/s
const MAX_SPEED_STRAFE  = 5;  // m/s

/** How fast velocity decays when no input (m/s²). Higher = snappier stop. */
const FRICTION = 22;

// --- World / render constants -----------------------------------------------
const WORLD_SIZE = 200;          // meters (square world)
const METERS_PER_CELL = 1;       // each grid cell = 1m × 1m
const PIXELS_PER_METER = 40;     // screen scale: 1m ≈ 40px (readable)
const PLAYER_RADIUS_M = 0.45;    // player disc radius in meters

const GRID_COLOR = "#1a3a6c";
const GRID_LINE_WIDTH = 1;
const GRID_DASH = [4, 4];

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

const mouse = { screenX: 0, screenY: 0, worldX: 0, worldY: 0 };
const keys = new Set();

let cssW = 0;
let cssH = 0;
let dpr = 1;
let lastTime = performance.now();

// --- Input ------------------------------------------------------------------
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if ("wasd".includes(k)) {
    keys.add(k);
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => {
  keys.delete(e.key.toLowerCase());
});
window.addEventListener("blur", () => keys.clear());

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.screenX = e.clientX - rect.left;
  mouse.screenY = e.clientY - rect.top;
});

// --- Resize -----------------------------------------------------------------
function resize() {
  dpr = Math.max(1, window.devicePixelRatio || 1);
  cssW = window.innerWidth;
  cssH = window.innerHeight;
  canvas.width = Math.floor(cssW * dpr);
  canvas.height = Math.floor(cssH * dpr);
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

// --- Camera (world meters → screen px) --------------------------------------
function cameraOrigin() {
  // Center camera on player; clamp so we don't show outside the world when near edges
  const viewW = cssW / PIXELS_PER_METER;
  const viewH = cssH / PIXELS_PER_METER;
  let ox = player.x - viewW / 2;
  let oy = player.y - viewH / 2;
  ox = clamp(ox, 0, Math.max(0, WORLD_SIZE - viewW));
  oy = clamp(oy, 0, Math.max(0, WORLD_SIZE - viewH));
  return { ox, oy, viewW, viewH };
}

function worldToScreen(wx, wy, cam) {
  return {
    x: (wx - cam.ox) * PIXELS_PER_METER,
    y: (wy - cam.oy) * PIXELS_PER_METER,
  };
}

function screenToWorld(sx, sy, cam) {
  return {
    x: cam.ox + sx / PIXELS_PER_METER,
    y: cam.oy + sy / PIXELS_PER_METER,
  };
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
  if (keys.has("w")) inputF += 1;
  if (keys.has("s")) inputF -= 1;
  if (keys.has("d")) inputS += 1;
  if (keys.has("a")) inputS -= 1;

  // Normalize so diagonal isn't faster
  const mag = Math.hypot(inputF, inputS);
  if (mag > 1) {
    inputF /= mag;
    inputS /= mag;
  }

  // Desired velocity vector (m/s), direction-specific max speeds
  let desVx = 0;
  let desVy = 0;
  if (inputF > 0) {
    desVx += forwardX * inputF * MAX_SPEED_FORWARD;
    desVy += forwardY * inputF * MAX_SPEED_FORWARD;
  } else if (inputF < 0) {
    desVx += forwardX * inputF * MAX_SPEED_BACK;
    desVy += forwardY * inputF * MAX_SPEED_BACK;
  }
  if (inputS !== 0) {
    desVx += rightX * inputS * MAX_SPEED_STRAFE;
    desVy += rightY * inputS * MAX_SPEED_STRAFE;
  }

  // Acceleration toward desired velocity
  if (mag > 0) {
    // Blend accel by dominant input type (forward / back / strafe)
    let accel = ACCEL_STRAFE;
    if (Math.abs(inputF) >= Math.abs(inputS)) {
      accel = inputF >= 0 ? ACCEL_FORWARD : ACCEL_BACK;
    }

    const dvx = desVx - player.vx;
    const dvy = desVy - player.vy;
    const dist = Math.hypot(dvx, dvy);
    if (dist > 1e-6) {
      const step = Math.min(accel * dt, dist);
      player.vx += (dvx / dist) * step;
      player.vy += (dvy / dist) * step;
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

  // Clamp to overall max of the three caps (covers diagonal blends)
  const maxCap = Math.max(MAX_SPEED_FORWARD, MAX_SPEED_BACK, MAX_SPEED_STRAFE);
  const spd = Math.hypot(player.vx, player.vy);
  if (spd > maxCap) {
    player.vx = (player.vx / spd) * maxCap;
    player.vy = (player.vy / spd) * maxCap;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Keep player inside world (circle clamped by radius)
  player.x = clamp(player.x, PLAYER_RADIUS_M, WORLD_SIZE - PLAYER_RADIUS_M);
  player.y = clamp(player.y, PLAYER_RADIUS_M, WORLD_SIZE - PLAYER_RADIUS_M);
}

// --- Draw -------------------------------------------------------------------
function draw() {
  const cam = cameraOrigin();

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cssW, cssH);

  drawGrid(cam);
  drawWorldBorder(cam);
  drawPlayer(cam);
}

function drawGrid(cam) {
  const cell = METERS_PER_CELL;
  const x0 = Math.floor(cam.ox / cell) * cell;
  const y0 = Math.floor(cam.oy / cell) * cell;
  const x1 = cam.ox + cam.viewW;
  const y1 = cam.oy + cam.viewH;

  ctx.save();
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = GRID_LINE_WIDTH;
  ctx.setLineDash(GRID_DASH);
  ctx.beginPath();

  for (let x = x0; x <= x1 + cell; x += cell) {
    if (x < 0 || x > WORLD_SIZE) continue;
    const s = worldToScreen(x, 0, cam);
    const top = worldToScreen(x, Math.max(0, cam.oy), cam);
    const bot = worldToScreen(x, Math.min(WORLD_SIZE, y1), cam);
    ctx.moveTo(s.x, top.y);
    ctx.lineTo(s.x, bot.y);
  }
  for (let y = y0; y <= y1 + cell; y += cell) {
    if (y < 0 || y > WORLD_SIZE) continue;
    const left = worldToScreen(Math.max(0, cam.ox), y, cam);
    const right = worldToScreen(Math.min(WORLD_SIZE, x1), y, cam);
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWorldBorder(cam) {
  const a = worldToScreen(0, 0, cam);
  const b = worldToScreen(WORLD_SIZE, WORLD_SIZE, cam);
  ctx.save();
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  ctx.restore();
}

function drawPlayer(cam) {
  const p = worldToScreen(player.x, player.y, cam);
  const r = PLAYER_RADIUS_M * PIXELS_PER_METER;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(player.angle);

  // Disc
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = PLAYER_FILL;
  ctx.fill();
  ctx.lineWidth = 2;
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
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ARROW_STROKE;
  ctx.stroke();

  ctx.restore();
}

// --- Loop -------------------------------------------------------------------
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- Utils ------------------------------------------------------------------
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
