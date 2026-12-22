// What the page says in a browser that can't draw the map.

import { element } from "./dom.js";

/** Say, in place of the whole page, that the map can't be drawn: nothing on the page works without it. */
export function showNoMap() {
  const main = element("main", "no-map");
  main.append(element("p", null, "The map can't be drawn: this browser has WebGL2 turned off or doesn't support it."));
  document.body.replaceChildren(main);
}
