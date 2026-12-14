// Painting capsule and nose images on a canvas, for MapLibre's addImage.

import { CAPSULE_FONT, CAPSULE_HEIGHT, NOSE_BACK, NOSE_TIP, capsuleWidth } from "./capsule.js";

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

/**
 * Paint the image an id describes.
 *
 * @param spec the output of `parseImageId`.
 * @returns ImageData at `ratio` device pixels per CSS pixel.
 */
export function paint(spec, ratio) {
  const painters = { capsule, hollow, nose };
  const ctx = painters[spec.kind](spec, ratio);
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
}
