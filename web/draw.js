// Painting the vehicles' and the detours' images on a canvas, for MapLibre's addImage.

import { CAPSULE_FONT, CAPSULE_HEIGHT, NOSE_BACK, NOSE_TIP, capsuleWidth } from "./capsule.js";
import { CLOSURE_SIDE, DIAMOND_SPAN } from "./detours.js";

const EDGE_WIDTH = 2;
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

function capsule({ label, fill, ink, edge }, ratio) {
  const h = CAPSULE_HEIGHT;
  const w = capsuleWidth(label ? measure(label) : 0);
  const pad = EDGE_WIDTH / 2;
  const ctx = canvas(w + EDGE_WIDTH, h + EDGE_WIDTH, ratio);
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
  return ctx;
}

const HOLLOW_RIM_WIDTH = 2;
const HOLLOW_RIM_INSET = 2;
const HOLLOW_DASH = [3, 2];

/** An old position: the page's colour inside a dashed rim, the number in the route's colour. */
function hollow({ label, fill, ink, edge }, ratio) {
  const h = CAPSULE_HEIGHT;
  const w = capsuleWidth(label ? measure(label) : 0);
  const pad = EDGE_WIDTH / 2;
  const ctx = canvas(w + EDGE_WIDTH, h + EDGE_WIDTH, ratio);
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
  return ctx;
}

/** A nose pointing east, its base just inside the rim `distance` from the image's centre. */
function nose({ fill, edge, distance }, ratio) {
  const half = distance + NOSE_TIP + EDGE_WIDTH;
  const ctx = canvas(2 * half, 2 * half, ratio);
  ctx.translate(half, half);
  ctx.beginPath();
  ctx.moveTo(distance - NOSE_BACK, -6);
  ctx.lineTo(distance + NOSE_TIP, 0);
  ctx.lineTo(distance - NOSE_BACK, 6);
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

/** A detour's start: a square turned like a warning sign, DIAMOND_SPAN from corner to corner. */
function diamond({ fill, edge }, ratio) {
  const size = DIAMOND_SPAN + 2 * MARK_MARGIN;
  const ctx = canvas(size, size, ratio);
  const c = size / 2;
  const r = DIAMOND_SPAN / 2;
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

/** A closed stop: a square in magenta and ink barricade stripes. */
function closure({ fill, ink, edge }, ratio) {
  const size = CLOSURE_SIDE + 2 * MARK_MARGIN;
  const ctx = canvas(size, size, ratio);
  const x = MARK_MARGIN;
  ctx.fillStyle = fill;
  ctx.fillRect(x, x, CLOSURE_SIDE, CLOSURE_SIDE);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, x, CLOSURE_SIDE, CLOSURE_SIDE);
  ctx.clip();
  ctx.strokeStyle = ink;
  ctx.lineWidth = STRIPE_PERIOD / 2;
  // Stripes at 45 degrees, half ink, half magenta: STRIPE_PERIOD apart across
  // the stripes is that times √2 along an edge.
  for (let d = -CLOSURE_SIDE; d < 2 * CLOSURE_SIDE; d += STRIPE_PERIOD * Math.SQRT2) {
    ctx.beginPath();
    ctx.moveTo(x + d, x);
    ctx.lineTo(x + d - CLOSURE_SIDE, x + CLOSURE_SIDE);
    ctx.stroke();
  }
  ctx.restore();
  ctx.lineWidth = CLOSURE_EDGE_WIDTH;
  ctx.strokeStyle = edge;
  ctx.strokeRect(x, x, CLOSURE_SIDE, CLOSURE_SIDE);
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

function painted(spec, ratio) {
  const painters = { capsule, hollow, nose, diamond, closure };
  return painters[spec.kind](spec, ratio);
}

/** Paint the image `spec` describes on a canvas for the page, sized in CSS pixels. */
export function paintCanvas(spec, ratio) {
  const { canvas } = painted(spec, ratio);
  canvas.style.width = `${canvas.width / ratio}px`;
  canvas.style.height = `${canvas.height / ratio}px`;
  return canvas;
}
