// Painting the vehicles', the detours' and the open stop's images on a canvas, for MapLibre's addImage.

import {
  CAPSULE_FONT,
  CAPSULE_HEIGHT,
  DOT_RADIUS,
  EDGE_WIDTH,
  LEAD_SCALE,
  NOSE_BACK,
  NOSE_TIP,
  RING_DISC,
  RING_WIDTH,
  capsuleWidth,
  leadRing,
} from "../lib/capsule.js";
import { CLOSURE_SIDE, DIAMOND_SPAN } from "../lib/detours.js";
import { PLATE_BADGE_HEIGHT, PLATE_GAP, PLATE_MARGIN, PLATE_PAD, plateSize } from "../lib/nearby.js";
import { KEY_INNER, KEY_OFFSET, KEY_OUTLINE, KEY_RADIUS, KEY_SIDE, LEADER_WIDTH, STOP_EDGE, STOP_SIDE } from "../lib/stopmap.js";
import { WAY_STOP_SIDE } from "../lib/vehiclemap.js";

const KEYLINE_INSET = 2.5;
/** The number's baseline below the capsule's centre, as Sketch 9 sets it. */
const BASELINE = 4.2;

const scratch = document.createElement("canvas").getContext("2d");

/** The width in CSS pixels of a number set in CAPSULE_FONT. */
export function measure(label) {
  scratch.font = CAPSULE_FONT;
  return scratch.measureText(label).width;
}

function canvas(width, height, ratio) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(width * ratio);
  c.height = Math.ceil(height * ratio);
  const ctx = c.getContext("2d");
  ctx.scale(ratio, ratio);
  return ctx;
}

function pill(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
}

/** A capsule's size in CSS pixels, edge included. */
function capsuleBox(label) {
  return { w: capsuleWidth(label ? measure(label) : 0) + EDGE_WIDTH, h: CAPSULE_HEIGHT + EDGE_WIDTH };
}

function capsule(spec, ratio) {
  const { w, h } = capsuleBox(spec.label);
  const ctx = canvas(w, h, ratio);
  drawCapsule(ctx, spec);
  return ctx;
}

function hollow(spec, ratio) {
  const { w, h } = capsuleBox(spec.label);
  const ctx = canvas(w, h, ratio);
  drawHollow(ctx, spec);
  return ctx;
}

/** A capsule, its edge's top left at the origin. */
function drawCapsule(ctx, { label, fill, ink, edge }) {
  const h = CAPSULE_HEIGHT;
  const w = capsuleWidth(label ? measure(label) : 0);
  const pad = EDGE_WIDTH / 2;
  pill(ctx, pad, pad, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = EDGE_WIDTH;
  ctx.strokeStyle = edge;
  ctx.stroke();
  if (label) {
    pill(ctx, pad + KEYLINE_INSET, pad + KEYLINE_INSET, w - 2 * KEYLINE_INSET, h - 2 * KEYLINE_INSET);
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = CAPSULE_FONT;
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, pad + w / 2, pad + h / 2 + BASELINE);
  }
}

const HOLLOW_RIM_WIDTH = 2;
const HOLLOW_RIM_INSET = 2;
const HOLLOW_DASH = [3, 2];

/** An old position, its edge's top left at the origin: the page's colour inside a dashed rim, the number in the route's colour. */
function drawHollow(ctx, { label, fill, ink, edge }) {
  const h = CAPSULE_HEIGHT;
  const w = capsuleWidth(label ? measure(label) : 0);
  const pad = EDGE_WIDTH / 2;
  pill(ctx, pad, pad, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = EDGE_WIDTH;
  ctx.strokeStyle = edge;
  ctx.stroke();
  pill(ctx, pad + HOLLOW_RIM_INSET, pad + HOLLOW_RIM_INSET, w - 2 * HOLLOW_RIM_INSET, h - 2 * HOLLOW_RIM_INSET);
  ctx.lineWidth = HOLLOW_RIM_WIDTH;
  ctx.strokeStyle = ink;
  ctx.setLineDash(HOLLOW_DASH);
  ctx.stroke();
  ctx.setLineDash([]);
  if (label) {
    ctx.font = CAPSULE_FONT;
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, pad + w / 2, pad + h / 2 + BASELINE);
  }
}

/** The followed vehicle: its capsule at LEAD_SCALE, on a disc inside an ink ring. */
function ringed({ inner, ring, disc, ...spec }, ratio) {
  const ringBox = leadRing(capsuleWidth(spec.label ? measure(spec.label) : 0));
  const outside = RING_WIDTH / 2 + RING_DISC;
  const w = ringBox.w + 2 * outside;
  const h = ringBox.h + 2 * outside;
  const ctx = canvas(w, h, ratio);
  pill(ctx, 0, 0, w, h);
  ctx.fillStyle = disc;
  ctx.fill();
  pill(ctx, outside, outside, ringBox.w, ringBox.h);
  ctx.lineWidth = RING_WIDTH;
  ctx.strokeStyle = ring;
  ctx.stroke();
  const body = capsuleBox(spec.label);
  ctx.save();
  ctx.translate((w - body.w * LEAD_SCALE) / 2, (h - body.h * LEAD_SCALE) / 2);
  ctx.scale(LEAD_SCALE, LEAD_SCALE);
  (inner === "hollow" ? drawHollow : drawCapsule)(ctx, spec);
  ctx.restore();
  return ctx;
}

/** A vehicle drawn back: a dot in its colour, or in the page's colour inside a rim of it when its position is old. */
function dot({ fill, rim, edge }, ratio) {
  const r = DOT_RADIUS + EDGE_WIDTH;
  const ctx = canvas(2 * r, 2 * r, ratio);
  ctx.beginPath();
  ctx.arc(r, r, DOT_RADIUS + EDGE_WIDTH / 2, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = EDGE_WIDTH;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(r, r, DOT_RADIUS - HOLLOW_RIM_WIDTH / 2, 0, 2 * Math.PI);
  ctx.lineWidth = HOLLOW_RIM_WIDTH;
  ctx.strokeStyle = rim;
  ctx.stroke();
  return ctx;
}

/** A nose pointing east, `scale` times a capsule's, its base just inside the rim `distance` from the image's centre. */
function nose({ fill, edge, distance, scale }, ratio) {
  const half = distance + NOSE_TIP * scale + EDGE_WIDTH;
  const ctx = canvas(2 * half, 2 * half, ratio);
  ctx.translate(half, half);
  ctx.beginPath();
  ctx.moveTo(distance - NOSE_BACK * scale, -6 * scale);
  ctx.lineTo(distance + NOSE_TIP * scale, 0);
  ctx.lineTo(distance - NOSE_BACK * scale, 6 * scale);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = EDGE_WIDTH;
  ctx.lineJoin = "round";
  ctx.strokeStyle = edge;
  ctx.stroke();
  return ctx;
}

/** Room around a mark for its edge, whose mitred corners reach past the stroke's half width. */
const MARK_MARGIN = EDGE_WIDTH;

/** A detour's start: a square turned like a warning sign, `scale` DIAMOND_SPANs from corner to corner. */
function diamond({ fill, edge, scale }, ratio) {
  const span = DIAMOND_SPAN * scale;
  const size = span + 2 * MARK_MARGIN;
  const ctx = canvas(size, size, ratio);
  const c = size / 2;
  const r = span / 2;
  ctx.beginPath();
  ctx.moveTo(c, c - r);
  ctx.lineTo(c + r, c);
  ctx.lineTo(c, c + r);
  ctx.lineTo(c - r, c);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = EDGE_WIDTH;
  ctx.lineJoin = "miter";
  ctx.strokeStyle = edge;
  ctx.stroke();
  return ctx;
}

const STRIPE_PERIOD = 6;
const CLOSURE_EDGE_WIDTH = 1.2;

/** A closed stop: a square in magenta and ink barricade stripes, `scale` CLOSURE_SIDEs a side. */
function closure({ fill, ink, edge, scale }, ratio) {
  const side = CLOSURE_SIDE * scale;
  const period = STRIPE_PERIOD * scale;
  const size = side + 2 * MARK_MARGIN;
  const ctx = canvas(size, size, ratio);
  const x = MARK_MARGIN;
  ctx.fillStyle = fill;
  ctx.fillRect(x, x, side, side);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, x, side, side);
  ctx.clip();
  ctx.strokeStyle = ink;
  ctx.lineWidth = period / 2;
  // Stripes at 45 degrees, half ink, half magenta: a period apart across
  // the stripes is that times √2 along an edge.
  for (let d = -side; d < 2 * side; d += period * Math.SQRT2) {
    ctx.beginPath();
    ctx.moveTo(x + d, x);
    ctx.lineTo(x + d - side, x + side);
    ctx.stroke();
  }
  ctx.restore();
  ctx.lineWidth = CLOSURE_EDGE_WIDTH;
  ctx.strokeStyle = edge;
  ctx.strokeRect(x, x, side, side);
  return ctx;
}

/**
 * Paint the image an id describes.
 *
 * @param spec the output of `parseImageId` or `parseMarkId`.
 * @returns ImageData at `ratio` device pixels per CSS pixel.
 */
export function paint(spec, ratio) {
  const ctx = painted(spec, ratio);
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** A stop key's letter: the capsules' face, sized to the key. */
const KEY_FONT = '700 16px "Barlow Condensed", system-ui, sans-serif';
/** The letter's baseline below the key's centre. */
const KEY_BASELINE = 5.6;

/**
 * A stop's mark: its square, centred in the image, a leader up and to the
 * right, and the key at the leader's end, on the accent with a keyline,
 * outlined like the map's other keys. The key holds `letter` when given (a stop near the
 * rider), else a stop's square (the stop panel's stop).
 */
function stopKey({ fill, stroke, leader, accent, onAccent, edge, letter = null }, ratio) {
  const reach = KEY_OFFSET + KEY_SIDE / 2 + KEY_OUTLINE + MARK_MARGIN;
  const ctx = canvas(2 * reach, 2 * reach, ratio);
  const c = reach;
  const [kx, ky] = [c + KEY_OFFSET, c - KEY_OFFSET];
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(kx, ky);
  ctx.lineWidth = LEADER_WIDTH;
  ctx.strokeStyle = leader;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fillRect(c - STOP_SIDE / 2, c - STOP_SIDE / 2, STOP_SIDE, STOP_SIDE);
  ctx.lineWidth = STOP_EDGE;
  ctx.strokeStyle = stroke;
  ctx.strokeRect(c - STOP_SIDE / 2, c - STOP_SIDE / 2, STOP_SIDE, STOP_SIDE);
  const outer = KEY_SIDE + 2 * KEY_OUTLINE;
  ctx.beginPath();
  ctx.roundRect(kx - outer / 2, ky - outer / 2, outer, outer, KEY_RADIUS + KEY_OUTLINE);
  ctx.fillStyle = edge;
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(kx - KEY_SIDE / 2, ky - KEY_SIDE / 2, KEY_SIDE, KEY_SIDE, KEY_RADIUS);
  ctx.fillStyle = accent;
  ctx.fill();
  const lined = KEY_SIDE - 2 * KEYLINE_INSET;
  ctx.beginPath();
  ctx.roundRect(kx - lined / 2, ky - lined / 2, lined, lined, KEY_RADIUS - KEYLINE_INSET + 0.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = onAccent;
  ctx.globalAlpha = 0.8;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = onAccent;
  if (letter === null) {
    const inner = KEY_SIDE * KEY_INNER;
    ctx.fillRect(kx - inner / 2, ky - inner / 2, inner, inner);
  } else {
    ctx.font = KEY_FONT;
    ctx.textAlign = "center";
    ctx.fillText(letter, kx, ky + KEY_BASELINE);
  }
  return ctx;
}

/** A plate's keyline and corners, in CSS pixels; its sizes are plateSize()'s. */
const PLATE_EDGE = 1.2;
const PLATE_RADIUS = 5;

/**
 * A stop near the rider: its square, a leader out to `side`, and a plate
 * of its routes' badges, with "+N" for more. The square sits PLATE_MARGIN
 * in from the image's corner on the stop, where the layer anchors it.
 */
function plate({ fill, stroke, leader, plate: plateFill, side, reach, more, badges }, ratio) {
  const { widths, moreWidth, w, h } = plateSize(
    badges.map((b) => b.label),
    more,
    measure,
  );
  const moreText = more > 0 ? `+${more}` : null;
  const width = PLATE_MARGIN + reach + w + PLATE_EDGE;
  const height = PLATE_MARGIN + reach + h + PLATE_EDGE;
  const ctx = canvas(width, height, ratio);
  const east = side.endsWith("e");
  const north = side.startsWith("n");
  const sx = east ? PLATE_MARGIN : width - PLATE_MARGIN;
  const sy = north ? height - PLATE_MARGIN : PLATE_MARGIN;
  const lx = sx + (east ? reach : -reach);
  const ly = sy + (north ? -reach : reach);
  const px = east ? lx : lx - w;
  const py = north ? ly - h : ly;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(lx, ly);
  ctx.lineWidth = LEADER_WIDTH;
  ctx.strokeStyle = leader;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fillRect(sx - STOP_SIDE / 2, sy - STOP_SIDE / 2, STOP_SIDE, STOP_SIDE);
  ctx.lineWidth = STOP_EDGE;
  ctx.strokeStyle = stroke;
  ctx.strokeRect(sx - STOP_SIDE / 2, sy - STOP_SIDE / 2, STOP_SIDE, STOP_SIDE);
  ctx.beginPath();
  ctx.roundRect(px, py, w, h, PLATE_RADIUS);
  ctx.fillStyle = plateFill;
  ctx.fill();
  ctx.lineWidth = PLATE_EDGE;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.font = CAPSULE_FONT;
  ctx.textAlign = "center";
  let x = px + PLATE_PAD;
  badges.forEach((b, i) => {
    ctx.beginPath();
    ctx.roundRect(x, py + PLATE_PAD, widths[i], PLATE_BADGE_HEIGHT, 4);
    ctx.fillStyle = b.color;
    ctx.fill();
    ctx.fillStyle = b.text_color;
    ctx.fillText(b.label, x + widths[i] / 2, py + PLATE_PAD + PLATE_BADGE_HEIGHT / 2 + BASELINE);
    x += widths[i] + PLATE_GAP;
  });
  if (moreText !== null) {
    ctx.fillStyle = leader;
    ctx.fillText(moreText, x - PLATE_GAP + moreWidth / 2, py + PLATE_PAD + PLATE_BADGE_HEIGHT / 2 + BASELINE);
  }
  return ctx;
}

/** A stop before the rider's, centred in the image: a square keyed like a stop's, smaller. */
function wayStop({ fill, edge }, ratio) {
  const side = WAY_STOP_SIDE + 2 * STOP_EDGE;
  const ctx = canvas(side, side, ratio);
  ctx.fillStyle = fill;
  ctx.fillRect(STOP_EDGE, STOP_EDGE, WAY_STOP_SIDE, WAY_STOP_SIDE);
  ctx.lineWidth = STOP_EDGE;
  ctx.strokeStyle = edge;
  ctx.strokeRect(STOP_EDGE, STOP_EDGE, WAY_STOP_SIDE, WAY_STOP_SIDE);
  return ctx;
}

function painted(spec, ratio) {
  const painters = { capsule, hollow, ringed, dot, nose, diamond, closure, stopkey: stopKey, letterkey: stopKey, plate, waystop: wayStop };
  return painters[spec.kind](spec, ratio);
}

/** Paint the image `spec` describes on a canvas for the page, sized in CSS pixels. */
export function paintCanvas(spec, ratio) {
  const { canvas } = painted(spec, ratio);
  canvas.style.width = `${canvas.width / ratio}px`;
  canvas.style.height = `${canvas.height / ratio}px`;
  return canvas;
}
