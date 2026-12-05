/**
 * OwlGuard1 — Prototype 2: config split + major grid lines
 *
 * Tunables live in:
 *   config/world.js     — world size, grid, colors, scale
 *   config/controls.js  — accel, max speed, friction, key bindings
 */

import { world } from "./config/world.js";
import { controls } from "./config/controls.js";

const {
  size: WORLD_SIZE,
  metersPerCell: METERS_PER_CELL,
  majorEvery: MAJOR_EVERY,
  viewWidthMeters: VIEW_WIDTH_METERS,
  playerRadiusM: PLAYER_RADIUS_M,
  background: BACKGROUND,
  grid: GRID,
} = world;

const {
  accel: ACCEL,
  maxSpeed: MAX_SPEED,
  friction: FRICTION,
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

const mouse = { screenX: 0, screenY: 0, worldX: 0, worldY: 0 };
const keys = new Set();

let cssW = 0;
let cssH = 0;
let dpr = 1;
/** Live CSS px per world meter — set in resize from VIEW_WIDTH_METERS. */
let pixelsPerMeter = 1;
let lastTime = performance.now();

// --- Input ------------------------------------------------------------------
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (MOVE_KEYS.has(k)) {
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
  // Keep ~VIEW_WIDTH_METERS horizontal in view (player-centered away from edges).
  pixelsPerMeter = cssW / VIEW_WIDTH_METERS;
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
  const viewW = cssW / pixelsPerMeter;
  const viewH = cssH / pixelsPerMeter;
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

  // Desired velocity vector (m/s), direction-specific max speeds
  let desVx = 0;
  let desVy = 0;
  if (inputF > 0) {
    desVx += forwardX * inputF * MAX_SPEED.forward;
    desVy += forwardY * inputF * MAX_SPEED.forward;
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
  const maxCap = Math.max(MAX_SPEED.forward, MAX_SPEED.back, MAX_SPEED.strafe);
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

  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, cssW, cssH);

  drawGrid(cam);
  drawWorldBorder(cam);
  drawPlayer(cam);
}

function drawGrid(cam) {
  const cell = METERS_PER_CELL;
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
  ctx.lineWidth = GRID.lineWidth;
  ctx.setLineDash(GRID.dash);
  ctx.lineDashOffset = 0;
  ctx.beginPath();

  for (let i = i0; i <= i1; i++) {
    const x = i * cell;
    if (x < 0 || x > WORLD_SIZE) continue;
    if (i % MAJOR_EVERY === 0) continue;
    const sx = snapStrokeCoord((x - cam.ox) * pixelsPerMeter, GRID.lineWidth);
    const top = worldToScreen(x, yTop, cam);
    const bot = worldToScreen(x, yBot, cam);
    ctx.moveTo(sx, top.y);
    ctx.lineTo(sx, bot.y);
  }
  for (let j = j0; j <= j1; j++) {
    const y = j * cell;
    if (y < 0 || y > WORLD_SIZE) continue;
    if (j % MAJOR_EVERY === 0) continue;
    const sy = snapStrokeCoord((y - cam.oy) * pixelsPerMeter, GRID.lineWidth);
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
  ctx.lineWidth = GRID.majorLineWidth;
  // Force solid stroke — must clear dash left by the minor pass
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.beginPath();

  for (let mi = mi0; mi <= mi1; mi++) {
    const x = mi * majorStep;
    if (x < 0 || x > WORLD_SIZE) continue;
    const sx = snapStrokeCoord((x - cam.ox) * pixelsPerMeter, GRID.majorLineWidth);
    const top = worldToScreen(x, yTop, cam);
    const bot = worldToScreen(x, yBot, cam);
    ctx.moveTo(sx, top.y);
    ctx.lineTo(sx, bot.y);
  }
  for (let mj = mj0; mj <= mj1; mj++) {
    const y = mj * majorStep;
    if (y < 0 || y > WORLD_SIZE) continue;
    const sy = snapStrokeCoord((y - cam.oy) * pixelsPerMeter, GRID.majorLineWidth);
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
  ctx.lineWidth = 2;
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
