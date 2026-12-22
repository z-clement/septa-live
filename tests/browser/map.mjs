// A stand-in for MapLibre GL JS, served in its place: headless Firefox may
// have no WebGL2. It draws nothing, but keeps the camera and each source's
// data, for the page and for a test to read.

class StandInMap {
  constructor({ container, style, center, zoom }) {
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
  queryRenderedFeatures() { return []; }
  on(type, run) { this.listeners.push({ type, run }); }
  panBy() {}
  resize() {}
  setLayoutProperty() {}
  setMissingStyleImageResolver() {}
}

export { StandInMap as Map };
