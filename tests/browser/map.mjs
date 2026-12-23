// A stand-in for MapLibre GL JS, served in its place: headless Firefox may
// have no WebGL2. It draws nothing, but keeps the camera and each source's
// data, for the page and for a test to read.

/** How far from its middle a mark is taken to be drawn, in CSS pixels. */
const MARK_REACH = 6;

class StandInMap {
  constructor({ container, style, center, zoom, hash }) {
    // A view in the address, `#zoom/lat/lon`, comes before the page's own.
    const linked = hash === true ? location.hash.slice(1).split("/").map(Number) : [];
    if (linked.length === 3 && linked.every(Number.isFinite)) [zoom, center] = [linked[0], [linked[2], linked[1]]];
    this.box = document.getElementById(container);
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = "position: absolute; width: 100%; height: 100%";
    // The page measures this corner, and css/layouts.css places it.
    this.corner = document.createElement("div");
    this.corner.className = "maplibregl-ctrl-bottom-right";
    this.box.append(this.canvas, this.corner);
    this.center = { lng: center[0], lat: center[1] };
    this.zoom = zoom;
    this.padding = { top: 0, right: 0, bottom: 0, left: 0 };
    this.listeners = [];
    this.images = new Set();
    /** How often each source's data has been replaced, by id. */
    this.replaced = new Map();
    this.touchZoomRotate = { disableRotation() {} };
    this.keyboard = { disableRotation() {} };
    this.setStyle(style);
    window.standInMap = this;
  }

  /** Move the centre to `[lon, lat]` as a rider's hand does: the only event a test can have the page hear. */
  moveByHand([lng, lat]) {
    for (const { type, run } of this.listeners) if (type === "movestart") run({ originalEvent: {} });
    this.center = { lng, lat };
  }

  /** Zoom to `zoom` as a rider's fingers do. */
  zoomByHand(zoom) {
    this.moveByHand([this.center.lng, this.center.lat]);
    this.zoom = zoom;
    for (const { type, run } of this.listeners) if (type === "zoomend") run({ originalEvent: {} });
  }

  /** Tap the map at `[lon, lat]`, `[right, down]` pixels off it. */
  tap(position, [right, down] = [0, 0]) {
    const { x, y } = this.project(position);
    const e = { point: { x: x + right, y: y + down }, originalEvent: {} };
    for (const { type, run } of this.listeners) if (type === "click") run(e);
  }

  /** The points of the layers' sources in a box, or within a mark's reach of a point, at the zooms the layers show. */
  queryRenderedFeatures(where, { layers }) {
    const [[left, top], [right, bottom]] = Array.isArray(where) ? where : [[where.x - MARK_REACH, where.y - MARK_REACH], [where.x + MARK_REACH, where.y + MARK_REACH]];
    return layers
      .map((id) => this.getLayer(id))
      .filter(({ minzoom = 0 }) => this.zoom >= minzoom)
      .flatMap(({ source }) => this.data.get(source).features)
      .filter((feature) => {
        const { x, y } = this.project(feature.geometry.coordinates);
        return x >= left && x <= right && y >= top && y <= bottom;
      });
  }

  setStyle(style) {
    this.style = style;
    this.data = new Map(Object.entries(style.sources).map(([id, source]) => [id, source.data]));
  }

  getSource(id) {
    if (!this.data.has(id)) return undefined;
    const setData = (data) => {
      this.data.set(id, data);
      this.replaced.set(id, (this.replaced.get(id) ?? 0) + 1);
    };
    return { setData };
  }

  getLayer(id) {
    return this.style.layers.find((layer) => layer.id === id);
  }

  /** Straight lines rather than Mercator: enough to keep points apart on the screen. */
  project(position) {
    const [lng, lat] = Array.isArray(position) ? position : [position.lng, position.lat];
    const scale = (512 * 2 ** this.zoom) / 360;
    return {
      x: this.box.clientWidth / 2 + (lng - this.center.lng) * scale,
      y: this.box.clientHeight / 2 - (lat - this.center.lat) * scale,
    };
  }

  easeTo({ center = this.center, zoom = this.zoom }) {
    const [lng, lat] = Array.isArray(center) ? center : [center.lng, center.lat];
    this.center = { lng, lat };
    this.zoom = zoom;
  }

  fitBounds([[west, south], [east, north]], { maxZoom = this.zoom } = {}) {
    this.easeTo({ center: [(west + east) / 2, (south + north) / 2], zoom: maxZoom });
  }

  /** No camera fits, which the page takes as a reason to leave the map where it is. */
  cameraForBounds() {}

  addControl(control) {
    this.corner.prepend(control.onAdd());
  }

  getContainer() { return this.box; }
  getCanvas() { return this.canvas; }
  getCenter() { return this.center; }
  getZoom() { return this.zoom; }
  getPadding() { return this.padding; }
  setPadding(padding) { this.padding = padding; }
  hasImage(id) { return this.images.has(id); }
  addImage(id) { this.images.add(id); }
  isMoving() { return false; }
  on(type, run) { this.listeners.push({ type, run }); }
  panBy() {}
  resize() {}
  setLayoutProperty() {}
  setMissingStyleImageResolver() {}
}

export { StandInMap as Map };
