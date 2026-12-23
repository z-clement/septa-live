// The browser test: the page in headless Firefox, over the fixtures, a case
// for each view and for what changes one (docs/development.md, "The browser
// test"). Each case passes when the page shows what it should, no error is
// logged or left uncaught, and nothing is asked for that the test doesn't
// serve. Run: npm run test:browser

import assert from "node:assert/strict";
import { MARKS_SOURCE } from "../../web/lib/detours.js";
import { NEARBY_PLATES_SOURCE } from "../../web/lib/nearby.js";
import { ROUTE_SOURCE } from "../../web/lib/route.js";
import { VEHICLES_SOURCE } from "../../web/lib/capsule.js";
import { STOP_LINES_SOURCE } from "../../web/lib/stopmap.js";
import { STOP_MARKS_SOURCE } from "../../web/lib/stopmarks.js";
import { VEHICLE_LINES_SOURCE } from "../../web/lib/vehiclemap.js";
import { startFirefox } from "./firefox.mjs";
import { createPage } from "./page.mjs";
import { startServer } from "./server.mjs";

/** How long Firefox's start, and then each case, may take, in ms: longer than firefox.mjs's limits, whose errors say more. */
const LIMIT_MS = 90_000;
/** A time as the page writes one, without its unit. */
const TIME = /^(Due|Now|\d+|\d+:\d\d)$/;
/** 11th St & Girard Av, as `[lon, lat]`: every route near it has a fixture. */
const GIRARD_11TH = [-75.1541, 39.9707];
/** Where the map marks route 56's eastbound detour, and route 16's closed stop at Broad & Erie. */
const ROUTE_56_DETOUR = [-75.0837792, 40.0085064];
const BROAD_ERIE_CLOSURE = [-75.1512698, 40.0092562];
/** On the river, over 400 m from any stop; and across it, over 3 km from any. */
const OFF_PORT_RICHMOND = [-75.092, 39.976];
const CHERRY_HILL = [-75.0246, 39.9268];
/** A stop and a route as they are saved. */
const ERIE = { id: "21260", name: "Erie Av & Broad St" };
const R56 = { id: "bus-56", name: "56" };
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";

/** Wait for the page to draw a whole frame: a list's place is kept, and given back, only as one is drawn. */
const frameDrawn = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** The cases by what they cover. Each is given the page (createPage()) and the server (startServer()), both as new. */
const CASES = {
  async "the opening page"(page) {
    await page.open("/");
    await page.waitForText("#nearby .opener-title", "Routes near you");
    await page.waitForText("#routes .opener-title", "All routes");
    // Folded on a phone until the rider unfolds it.
    assert.deepEqual(await page.texts("#routes .badge"), []);
    await page.click("#routes .opener");
    await page.waitForText("#routes h3", "Trolley");
    await page.waitForText("#routes .badge", "56");
    await page.click("#routes .opener");
    assert.deepEqual(await page.texts("#routes .badge"), []);
    await page.waitForFeatures(VEHICLES_SOURCE);
    await page.waitForFeatures(MARKS_SOURCE);
  },

  async "a browser without WebGL2"(page, server) {
    const refused = `Object.assign(new Error("WebGL2 is required"), { name: "GPUInitializationError" })`;
    server.answer("/vendor/maplibre-gl-6.22.0/maplibre-gl.mjs", `export class Map { constructor() { throw ${refused}; } }`);
    page.allowErrors(/WebGL2 is required/);
    await page.open("/");
    await page.waitForText("body", "The map can't be drawn: this browser has WebGL2 turned off or doesn't support it.");
    assert.deepEqual(await page.texts("button, section"), []);
  },

  async "vehicles without the marks' font"(page, server) {
    server.fail("/vendor/barlow-condensed-5.3.1/barlow-condensed-latin-700-normal.woff2");
    page.allowErrors(/font|NetworkError|network error/i);
    await page.open("/", { location: GIRARD_11TH });
    await page.waitForFeatures(VEHICLES_SOURCE);
    await page.click("#nearby .nearby-offer");
    await page.waitForFeatures(NEARBY_PLATES_SOURCE);
  },

  async "a stop"(page, server) {
    await page.open("/?stop=21260");
    await page.waitForText("#stop-panel .panel-name", "Erie Av & Broad St");
    const next = await page.waitForText("#stop-panel .row-next .time-value", /^\d+$/);
    await page.settled();
    assert.deepEqual(await page.texts("#stop-panel .panel-row .badge"), ["56", "53"]);
    assert.deepEqual(await page.texts("#stop-panel .panel-row .row-title"), ["Torresdale-Cottman", "Richmond-Westmoreland"]);
    // The 6:05 is the timetable's, for a bus the feed doesn't time this far on.
    assert.deepEqual(await page.texts("#stop-panel .row-later"), ["9 15 26 37 min", "29 min 6:05 sched."]);
    // Of the detours on the whole map, only the 56's: the 53 has none.
    assert.deepEqual(await marked(page, server), ["bus-56"]);
    // A second on, before anything is fetched again, only the page's own redraw can have moved the age.
    const [age] = await page.texts("#stop-panel .panel-age");
    await page.advance(1000);
    assert.deepEqual(await page.texts("#stop-panel .panel-age"), [age.replace(/\d+/, (seconds) => Number(seconds) + 1)]);
    await page.advance(MINUTE - 1000);
    assert.equal((await page.texts("#stop-panel .row-next .time-value"))[0], String(Number(next) - 1));
  },

  async "a stop, with routes.json the last to load"(page, server) {
    const release = server.hold("/data/routes.json");
    await page.open("/?stop=21260");
    await page.waitForText("#stop-panel .panel-name", "Erie Av & Broad St");
    release();
    await page.waitForText("#stop-panel .row-later", "29 min 6:05 sched.");
  },

  async "a route"(page) {
    await page.open("/");
    await pickRoute(page, "bus-56");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    await page.waitForText("#route-detours .detour-notice", /^Westbound detour via Harbison and Church/);
    await page.waitForFeatures(ROUTE_SOURCE);
    await page.click('#direction [data-direction="0"]');
    await page.waitForText("#direction .stop-time .time-value", TIME);
    const stops = await page.texts("#direction .stop-name");
    assert.equal(stops.length, 80);
    assert.equal(stops[0], "Torresdale Av & Cottman Av Loop");
  },

  async "several vehicles at one stop of a route's diagram"(page) {
    await page.open("/?route=bus-47&dir=0");
    await page.waitForText("#direction .stop-time .time-value", TIME);
    await page.settled();
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll("#direction .stop")].map((row) => {
        const box = (node) => node.getBoundingClientRect();
        const seen = {
          name: box(row.querySelector(".stop-name")).left - box(row).left,
          vehicles: [...row.querySelectorAll(".at-middle .diagram-vehicle")].map((v) => box(v).right - box(row).left),
          height: box(row).height,
        };
        for (const group of row.querySelectorAll(".diagram-vehicles")) group.remove();
        return { ...seen, bareHeight: box(row).height };
      }),
    );
    const most = Math.max(...rows.map((row) => row.vehicles.length));
    assert.equal(rows[0].vehicles.length, most);
    assert.ok(most > 1, `${most} vehicles at the first stop`);
    for (const { name, vehicles, height, bareHeight } of rows) {
      // One vehicle leaves the name where every other row has it.
      if (vehicles.length < 2) assert.equal(name, 56);
      else assert.ok(name >= Math.max(...vehicles) + 4, `the name starts at ${name}, under vehicles up to ${Math.max(...vehicles)}`);
      assert.equal(height, bareHeight);
    }
  },

  async "a route's link with a map view"(page) {
    const view = () => page.evaluate(() => [window.standInMap.getZoom(), window.standInMap.getCenter()]);
    const linked = [15.2, { lng: -75.0838, lat: 40.0085 }];
    await page.open("/?route=bus-56#15.2/40.0085/-75.0838");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    await page.settled();
    assert.deepEqual(await view(), linked);
    // Another route picked on that page is fitted.
    await page.click("#route-head .panel-back");
    await pickRoute(page, "bus-23");
    await page.settled();
    assert.notDeepEqual(await view(), linked);
    // Without a view, the link's route is.
    await page.open("/");
    const home = await view();
    await page.open("/?route=bus-56");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    await page.settled();
    assert.notDeepEqual(await view(), home);
  },

  async "a route's detours, under a panel"(page) {
    const NOTICE = /^Westbound detour via Harbison and Church/;
    for (const [open, panel, name] of [
      ["stop=21260", "#stop-panel", "Erie Av & Broad St"],
      ["place=21260", "#place-panel", /./],
      ["vehicle=7350", "#vehicle-panel", "To Torresdale-Cottman"],
    ]) {
      await page.open(`/?route=bus-56&${open}`);
      await page.waitForText(`${panel} .panel-name`, name);
      await page.settled();
      // They are the route's, and may not touch the stop or the trip.
      assert.deepEqual(await page.texts("#route-detours"), [], open);
      await page.click(`${panel} .panel-back`);
      await page.waitForText("#route-detours .detour-notice", NOTICE);
    }
  },

  async "the detours now"(page) {
    const row = '.detour-row[data-row="bus-56"]';
    await page.open("/");
    await page.waitForText("#detours-now .opener-count", "43 routes");
    await page.click("#detours-now .opener");
    await page.waitForText("#detour-list .panel-facts", /^43 routes · Updated \d+ min ago$/);
    assert.deepEqual(await page.texts("#overview .opener"), []);
    assert.deepEqual([await page.texts(`${row} .detour-count`), await page.texts(`${row} .detour-unplaced`)], [["1 detour"], ["1 more not on the map"]]);

    // Unfolded, a route's row has the detours of its file; SEPTA's words are behind another tap.
    await page.click(`${row} .detour-row-toggle`);
    await page.waitForText(`${row} .detour-entry-title`, "Eastbound detour");
    assert.deepEqual(await page.texts(`${row} .detour-entry-title`), ["Eastbound detour", "Westbound detour"]);
    assert.deepEqual(await page.texts(`${row} .detour-entry-off`), ["Not on the map"]);
    assert.deepEqual(await page.texts(`${row} .detour-entry-message`), []);
    await page.click(`${row} .detour-entry-head`);
    await page.waitForText(`${row} .detour-entry-message`, /^SEPTA: “Mon -Fri 8am -12am, 12\/21\/26, EB via Torresdale/);

    // The badge opens the route over the list, and closing it shows the list as it was.
    const scrolled = () => page.evaluate(() => document.getElementById("sheet-body").scrollTop);
    const before = await scrolled();
    assert.ok(before > 0);
    await page.click(`${row} .detour-row-route`);
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.deepEqual(await page.texts("#detour-list"), []);
    // A busy machine can put the frame off past the next click.
    await frameDrawn(page);
    await page.click("#route-head .panel-back");
    await page.waitForText(`${row} .detour-entry-message`, /^SEPTA/);
    await frameDrawn(page);
    assert.equal(await scrolled(), before);
    await page.click("#detour-list .panel-back");
    await page.waitForText("#detours-now .opener-title", "Detours now");
    assert.deepEqual([await page.texts("#detour-list"), await page.evaluate(() => location.search)], [[], ""]);
  },

  async "the detours now, from a link"(page, server) {
    page.allowErrors(/HTTP 503/);
    server.fail("/data/routes/bus-56.json");
    await page.open("/?detours=now");
    await page.waitForText("#detour-list .panel-name", "Detours now");
    // The names SEPTA's schedules don't have are a group of their own, in words.
    await page.waitForText(".detour-unmatched .detour-row-name", "G");
    assert.deepEqual(await page.texts(".detour-unmatched .detour-row-name"), ["G", "J"]);
    assert.deepEqual(await page.texts(".detour-unmatched .detour-count"), ["3 detours", "1 detour"]);
    await page.click('[data-row="unmatched J"] .detour-row-toggle');
    // A row's only entry is unfolded with it.
    await page.waitForText('[data-row="unmatched J"] .detour-entry-message', /^SEPTA: “/);

    // A route's file that can't be read is said, then read on a later try.
    await page.click('[data-row="bus-56"] .detour-row-toggle');
    await page.waitForText('[data-row="bus-56"] .detour-row-note', "Couldn't load this route's detours.");
    await page.settled();
    server.restore("/data/routes/bus-56.json");
    await page.advance(30 * SECOND);
    await page.waitForText('[data-row="bus-56"] .detour-entry-title', "Eastbound detour");
    assert.deepEqual(await page.texts('[data-row="bus-56"] .detour-row-note'), []);

    // A search pick replaces the list, so closing it shows the overview; its chevron and Back return to the list.
    await page.click("#search-open");
    await page.type("56");
    await page.click('#search-results [data-route="bus-56"]');
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.equal(await page.evaluate(() => location.search), "?route=bus-56");
    assert.deepEqual(await page.texts("#route-head .panel-back"), ["Detours now"]);
    await page.click("#route-head .panel-close");
    await page.waitForText("#detours-now .opener-title", "Detours now");
    await page.evaluate(() => history.go(-2));
    await page.waitForText("#detour-list .panel-name", "Detours now");
    await page.click("#detour-list .panel-close");
    await page.waitForText("#detours-now .opener-title", "Detours now");
  },

  async "a detour's mark, tapped on the map"(page) {
    const view = () => page.evaluate(() => [window.standInMap.getZoom(), window.standInMap.getCenter()]);
    const openMarks = async () => (await page.features(MARKS_SOURCE)).filter((mark) => mark.properties.open).length;
    await page.open("/");
    await page.waitForFeatures(MARKS_SOURCE);
    const before = await view();
    // Beside the mark, as a finger is.
    await page.tapMap(ROUTE_56_DETOUR, [12, -9]);
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    assert.deepEqual(await page.texts("#detour-panel .panel-facts"), ["1 route detours from here"]);
    assert.deepEqual(await page.texts("#detour-panel .detour-entry-title"), ["Eastbound detour"]);
    assert.match((await page.texts("#detour-panel .detour-entry-message"))[0], /^SEPTA: “Mon -Fri 8am/);
    assert.deepEqual([await page.texts("#overview .opener"), await openMarks()], [[], 1]);
    assert.notDeepEqual(await view(), before);
    // The badge opens the route in its place, and Back returns to it, then to the map as it was.
    await page.click("#detour-panel .detour-row-route");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.deepEqual([await page.texts("#detour-panel"), await openMarks(), await page.evaluate(() => location.search)], [[], 0, "?route=bus-56"]);
    await page.evaluate(() => history.back());
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    await page.click("#detour-panel .panel-back");
    await page.waitForText("#detours-now .opener-title", "Detours now");
    assert.deepEqual([await view(), await openMarks()], [before, 0]);
  },

  async "a detour's mark, tapped over a stop"(page) {
    const search = () => page.evaluate(() => location.search);
    const centre = () => page.evaluate(() => window.standInMap.getCenter());
    await page.open("/?stop=21260");
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    await page.waitForFeatures(MARKS_SOURCE);
    await page.tapMap(ROUTE_56_DETOUR);
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    assert.deepEqual([await page.texts("#stop-panel"), await search()], [[], "?stop=21260&detour=0b0b7f39a56ec92a"]);
    // The map stays the detour's while the stop's times and vehicles change.
    const framed = await centre();
    await page.advance(30 * SECOND);
    assert.deepEqual(await centre(), framed);
    // Esc closes the panel, and leaves the stop under it open.
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    assert.deepEqual([await page.texts("#detour-panel"), await search()], [[], "?stop=21260"]);
    // A vehicle tapped on the map takes the panel's place, though it was open under it, and though search is open.
    for (const [path, back, under, searching] of [
      ["?stop=21260", "#stop-panel .row-next .time-value", "?stop=21260", false],
      ["?place=21260", "#place-panel .panel-row .time-value", "?place=21260", false],
      ["?stop=21260&vehicle=7350", "#vehicle-panel .trip-stops .time-value", "?stop=21260", true],
    ]) {
      await page.open(`/${path}&detour=0b0b7f39a56ec92a`);
      await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
      const vehicle = (await page.waitForFeatures(VEHICLES_SOURCE)).find((v) => v.properties.vehicle_id === "7350");
      // What is under the panel, once loaded, doesn't take the map.
      await page.settled();
      assert.deepEqual(await centre(), framed);
      if (searching) await page.click("#search-open");
      await page.tapMap(vehicle.geometry.coordinates);
      await page.waitForText("#vehicle-panel .trip-stops .time-value", TIME);
      assert.deepEqual([await page.texts("#detour-panel"), await search()], [[], `${under}&vehicle=7350`]);
      await page.click("#vehicle-panel .panel-back");
      await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
      await page.click("#detour-panel .panel-back");
      await page.waitForText(back, TIME);
      assert.equal(await search(), path);
    }
  },

  async "a stop, tapped on the map"(page, server) {
    const STOPS = "/data/stops.geojson";
    const zoomTo = (zoom) => page.evaluate((zoom) => window.standInMap.zoomByHand(zoom), zoom);
    const search = () => page.evaluate(() => location.search);
    const { features } = await server.fixture(STOPS);
    const at = (id) => features.find((f) => f.properties.stop_id === id).geometry.coordinates;
    // The stops are asked for only once the map is close enough in to show them.
    await page.open("/");
    await zoomTo(14.9);
    await page.settled();
    assert.deepEqual([server.asked(STOPS), (await page.features(STOP_MARKS_SOURCE)).length], [0, 0]);
    await zoomTo(16);
    await page.waitForFeatures(STOP_MARKS_SOURCE);
    // Beside the stop, as a finger is.
    await page.tapMap(at("16102"), [12, -9]);
    await page.waitForText("#stop-panel .panel-name", "10th St & Cumberland St");
    await page.click("#stop-panel .panel-back");
    await page.waitForText("#detours-now .opener-title", "Detours now");
    // A bus is about 20 px from this stop: the one under the finger is picked, and between them the bus.
    const vehicle = (await page.waitForFeatures(VEHICLES_SOURCE)).find((v) => v.properties.vehicle_id === "8489").geometry.coordinates;
    const stop = at("21107");
    await zoomTo(16);
    await page.tapMap(stop);
    await page.waitForText("#stop-panel .panel-name", "Richmond St & Huntingdon St");
    await page.click("#stop-panel .panel-back");
    await page.waitForText("#detours-now .opener-title", "Detours now");
    await zoomTo(16);
    await page.tapMap([(stop[0] + vehicle[0]) / 2, (stop[1] + vehicle[1]) / 2]);
    await page.waitForText("#vehicle-panel .panel-age", /^Trolley 8489 /);
    assert.deepEqual([await search(), (await page.features(STOP_MARKS_SOURCE)).length], ["?vehicle=8489", 0]);
    // A link to a close view asks for them at once; a route's view marks its direction's stops alone.
    await page.open("/?route=bus-56&dir=0#16/40.0093/-75.1515");
    assert.equal((await page.waitForFeatures(STOP_MARKS_SOURCE)).length, 80);
  },

  async "the map's age, left out beside a view's own"(page) {
    const ages = async () => {
      await page.settled();
      return [await page.texts("#feed-age"), await page.texts(":is(#stop-panel, #place-panel, #vehicle-panel, #route-panel) .panel-age")];
    };
    const UPDATED = /^Updated \d+ s ago$/;
    await page.open("/");
    await page.waitForText("#feed-age", UPDATED);
    for (const [path, own] of [
      ["/?stop=21260", UPDATED],
      ["/?place=21260", /Updated \d+ s ago$/],
      ["/?vehicle=7350", /Position \d+ s old$/],
      ["/?route=bus-56&dir=0", UPDATED],
    ]) {
      await page.open(path);
      const [map, [view]] = await ages();
      assert.deepEqual(map, [], path);
      assert.match(view, own);
    }
    // While the rider picks a direction, and in a detour's panel over a stop, no other age shows.
    await page.open("/?route=bus-56");
    assert.match((await ages())[0][0], UPDATED);
    await page.open("/?stop=21260&detour=0b0b7f39a56ec92a");
    assert.match((await ages())[0][0], UPDATED);
    // Old positions are said beside any view.
    await page.open("/?stop=21260");
    await page.advance(2 * MINUTE);
    assert.deepEqual((await ages())[0], ["Updated 2 min ago"]);
  },

  async "the page's title"(page) {
    const title = async () => {
      await page.settled();
      return page.evaluate(() => document.title);
    };
    // Everything open at once is named by what is on top, and as each closes, by what was under it.
    await page.open("/?detours=now&route=bus-56&place=21260&stop=16102&vehicle=7350&detour=0b0b7f39a56ec92a");
    const titles = [];
    const backs = [];
    for (const panel of ["#detour-panel", "#vehicle-panel", "#stop-panel", "#place-panel"]) {
      titles.push(await title());
      backs.push(...(await page.texts(`${panel} .panel-back`)));
      await page.click(`${panel} .panel-back`);
    }
    titles.push(await title());
    backs.push(...(await page.texts("#route-head .panel-back")));
    await page.click("#route-head .panel-back");
    titles.push(await title());
    backs.push(...(await page.texts("#detour-list .panel-back")));
    await page.click("#detour-list .panel-back");
    titles.push(await title());
    assert.deepEqual(titles, [
      "Torresdale & Church · Curbside",
      "Route 56 to Torresdale-Cottman · Curbside",
      "10th St & Cumberland St · Curbside",
      "Erie Av & Broad St · Curbside",
      "Route 56 · Curbside",
      "Detours now · Curbside",
      "Curbside",
    ]);
    // Each one's back chevron names the view under it.
    assert.deepEqual(backs, ["Route 56 to Torresdale-Cottman", "10th St & Cumberland St", "Erie Av & Broad St", "Route 56", "Detours now", "Overview"]);
    // A vehicle with no trip goes by its number.
    await page.open("/?vehicle=3640");
    assert.equal(await title(), "Vehicle 3640 · Curbside");
  },

  async "where the back chevron says it goes"(page) {
    /** The view on top and what its chevron says, once the page is still. */
    const top = async () => {
      await page.settled();
      return [await page.texts(".panel-name"), await page.texts(".panel-back"), await page.evaluate(() => [...document.querySelectorAll(".panel-back")].find((b) => b.checkVisibility())?.getAttribute("aria-label"))].flat();
    };
    const back = () => page.click("#sheet-body > section:not([hidden]) .panel-back");
    const search = async (words) => {
      await page.click("#search-open");
      await page.type(words);
      await page.waitForText("#search-results .search-count", /^1 place\b/);
      await page.click("#search-results .search-place");
    };
    await page.open("/", { location: GIRARD_11TH });
    await search("10th cumberland");
    const first = ["10th St & Cumberland St", "Overview", "Back to Overview"];
    assert.deepEqual(await top(), first);
    // Picked over a stop, a place goes back to that stop, which isn't under it.
    await search("germantown erie");
    assert.deepEqual(await top(), ["Germantown Av & Erie Av", "10th St & Cumberland St", "Back to 10th St & Cumberland St"]);
    await back();
    assert.deepEqual(await top(), first);
    await back();
    // With the rider's stops listed, the overview is Near you.
    await page.click("#nearby .nearby-offer");
    await page.waitForText("#nearby .nearby-line .time-value", TIME);
    await page.click("#detours-now .opener");
    assert.deepEqual(await top(), ["Detours now", "Near you", "Back to Near you"]);
    // A stop picked on a vehicle's trip goes under it, and takes its way back.
    await page.open("/?stop=21260");
    await page.click("#stop-panel .row-next[data-vehicle]");
    await page.waitForText("#vehicle-panel .trip-stops .time-value", TIME);
    assert.deepEqual(await top(), ["To Torresdale-Cottman", "Erie Av & Broad St", "Back to Erie Av & Broad St"]);
    const picked = "Erie Av & Old York Rd";
    await page.click('#vehicle-panel .stop-name[data-stop="16489"]');
    assert.deepEqual(await top(), ["To Torresdale-Cottman", picked, `Back to ${picked}`]);
    await back();
    assert.deepEqual(await top(), [picked, "Erie Av & Broad St", "Back to Erie Av & Broad St"]);
    await back();
    assert.deepEqual(await top(), ["Erie Av & Broad St", "Overview", "Back to Overview"]);
    // A route opened from a stop's row returns to the stop, past the directions picked since.
    await page.click("#stop-panel .panel-row");
    await page.waitForText("#direction .stop-time .time-value", TIME);
    const route = ["23rd-Venango to Torresdale-Cottman", "Erie Av & Broad St", "Back to Erie Av & Broad St"];
    assert.deepEqual(await top(), route);
    await page.click('#direction [data-direction="0"]');
    await page.click('#direction [data-direction="1"]');
    assert.deepEqual(await top(), route);
    await back();
    assert.deepEqual(await top(), ["Erie Av & Broad St", "Overview", "Back to Overview"]);
    // Opened again from elsewhere, it goes back there.
    await page.click("#stop-panel .panel-close");
    await page.click("#routes .opener");
    await page.click('#routes [data-route="bus-56"]');
    assert.deepEqual(await top(), [route[0], "Overview", "Back to Overview"]);
  },

  async "the stop a route was opened from, on its diagram"(page) {
    const marked = () => page.evaluate(() => [...document.querySelectorAll("#direction .stop.rider:has(.panel-key)")].map((row) => row.dataset.stop));
    const fromStop = async () => {
      const row = '#stop-panel [data-route="bus-56"][data-direction="1"]';
      await page.waitForText(`${row} .time-value`, TIME);
      await page.click(row);
      await page.waitForText("#direction .stop-time .time-value", TIME);
    };
    await page.open("/?stop=21260");
    await fromStop();
    assert.deepEqual(await marked(), ["21260"]);
    const inView = await page.evaluate(() => {
      const [row, sheet] = ["#direction .stop.rider", "#sheet-body"].map((selector) => document.querySelector(selector).getBoundingClientRect());
      return row.top >= sheet.top && row.bottom <= sheet.bottom;
    });
    assert.equal(inView, true);
    // The other direction doesn't stop there; back in the first, it is marked again.
    await page.click('#direction [data-direction="0"]');
    assert.deepEqual(await marked(), []);
    await page.click('#direction [data-direction="1"]');
    assert.deepEqual(await marked(), ["21260"]);
    // From another of its stops, that one.
    await page.click('#direction .stop[data-stop="16489"] .stop-name');
    await fromStop();
    assert.deepEqual(await marked(), ["16489"]);
    // Picked in search or the routes list, it has none.
    await page.click("#search-open");
    await page.type("56");
    await page.click('#search-results [data-route="bus-56"]');
    await page.click('#direction [data-direction="1"]');
    assert.deepEqual([(await page.texts("#direction .stop-name")).length > 0, await marked()], [true, []]);
    await page.open("/?stop=21260");
    await fromStop();
    await page.click("#route-head .panel-close");
    await page.click("#routes .opener");
    await page.click('#routes [data-route="bus-56"]');
    await page.click('#direction [data-direction="1"]');
    assert.deepEqual([(await page.texts("#direction .stop-name")).length > 0, await marked()], [true, []]);
    // A vehicle standing there isn't hidden by the key.
    await page.open("/?stop=18198");
    await fromStop();
    await page.settled();
    const onTop = await page.evaluate(() => {
      const vehicle = document.querySelector("#direction .stop.rider .diagram-vehicle");
      const { x, y, width, height } = vehicle.getBoundingClientRect();
      return [vehicle.closest(".stop").dataset.stop, document.querySelector("#direction .stop.rider .panel-key").checkVisibility(), vehicle.contains(document.elementFromPoint(x + width / 2, y + height / 2))];
    });
    assert.deepEqual(onTop, ["18198", false, true]);
  },

  async "where a route's diagram opens"(page) {
    // Halfway down what the route's head leaves of the sheet.
    const atCentre = () =>
      page.evaluate(() => {
        const body = document.getElementById("sheet-body");
        const { top, bottom } = body.getBoundingClientRect();
        const middle = (top + parseFloat(getComputedStyle(body).scrollPaddingTop) + bottom) / 2;
        return [...document.querySelectorAll("#direction .stop")].find((row) => row.getBoundingClientRect().bottom > middle).dataset.stop;
      });
    const direction = async (id) => {
      await page.click(`#direction [data-direction="${id}"]`);
      await page.waitForText("#direction .stop-time .time-value", TIME);
      await page.settled();
    };
    // Without a location, at its first stop.
    await page.open("/", { location: GIRARD_11TH });
    await page.click("#routes .opener");
    await page.click('#routes [data-route="bus-23"]');
    await direction(1);
    assert.equal(await page.evaluate(() => document.getElementById("sheet-body").scrollTop), 0);
    // With one, at each direction's stop nearest the rider, which has no mark.
    await page.click("#route-head .panel-close");
    await page.click("#nearby .nearby-offer");
    await page.waitForText("#nearby .nearby-line .time-value", TIME);
    await page.click('#routes [data-route="bus-23"]');
    await direction(1);
    assert.equal(await atCentre(), "1185");
    await direction(0);
    assert.equal(await atCentre(), "1180");
    assert.deepEqual(await page.texts("#direction .stop.rider"), []);
    // The stop the rider came from comes before it, wherever its direction is listed.
    await direction(1);
    await page.click('#direction .stop[data-stop="16883"] .stop-name');
    await page.waitForText("#stop-panel .panel-row .time-value", TIME);
    await page.click("#stop-panel .panel-row");
    await page.settled();
    assert.equal(await atCentre(), "16883");
    await direction(0);
    assert.equal(await atCentre(), "1180");
    await direction(1);
    assert.equal(await atCentre(), "16883");
    // A detour asked for comes before both, once.
    await page.click("#route-detours [data-notice]");
    await page.click("#route-detours [data-notice-action]");
    await page.settled();
    assert.equal(await atCentre(), "16102");
    await direction(1);
    await direction(0);
    assert.equal(await atCentre(), "1180");
  },

  async "a detour, with what is under it the last to load"(page, server) {
    const centre = () => page.evaluate(() => window.standInMap.getCenter());
    for (const [path, last] of [
      ["?stop=21260&vehicle=7350", "/bus/vehicles"],
      ["?place=21260", "/data/stops.geojson"],
    ]) {
      const release = server.hold(last);
      await page.open(`/${path}&detour=0b0b7f39a56ec92a`);
      await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
      const framed = await centre();
      release();
      await page.settled();
      await page.advance(SECOND);
      assert.deepEqual(await centre(), framed, path);
    }
  },

  async "a closed stop's mark, tapped on the map"(page) {
    await page.open("/");
    await page.waitForFeatures(MARKS_SOURCE);
    await page.tapMap(BROAD_ERIE_CLOSURE);
    await page.waitForText("#detour-panel .panel-name", "Broad & Erie");
    assert.deepEqual(await page.texts("#detour-panel .panel-facts"), ["Stop closed on 1 route"]);
    assert.deepEqual(await page.texts("#detour-panel .detour-entry-under"), ["Broad & Erie, northbound"]);
    // Another mark's place shows from its top, though this one's was scrolled.
    const scrolled = (to) => page.evaluate((to) => {
      const body = document.getElementById("sheet-body");
      body.style.paddingBottom = "2000px";
      if (to !== null) body.scrollTop = to;
      return body.scrollTop;
    }, to);
    assert.equal(await scrolled(200), 200);
    await page.tapMap(ROUTE_56_DETOUR);
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    assert.equal(await scrolled(null), 0);
    // On its route a bus stands on the mark, and a vehicle draws on top.
    await page.open("/?route=bus-16");
    await page.waitForFeatures(MARKS_SOURCE);
    await page.waitForFeatures(VEHICLES_SOURCE);
    await page.tapMap(BROAD_ERIE_CLOSURE);
    await page.waitForText("#vehicle-panel .panel-age", /^Bus 3343 /);
    assert.deepEqual(await page.texts("#detour-panel"), []);
    // Closer in, the bus is beside the mark: near the finger, but not under it.
    await page.open("/?route=bus-16");
    await page.waitForFeatures(MARKS_SOURCE);
    await page.waitForFeatures(VEHICLES_SOURCE);
    await page.evaluate((center) => window.standInMap.easeTo({ center, zoom: 15.5 }), BROAD_ERIE_CLOSURE);
    await page.tapMap(BROAD_ERIE_CLOSURE);
    await page.waitForText("#detour-panel .panel-name", "Broad & Erie");
    assert.deepEqual(await page.texts("#vehicle-panel"), []);
  },

  async "a detour's mark, tapped over its route"(page) {
    const search = () => page.evaluate(() => location.search);
    await page.open("/?route=bus-56");
    await page.waitForFeatures(MARKS_SOURCE);
    await page.tapMap(ROUTE_56_DETOUR);
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    assert.deepEqual([await page.texts("#direction"), await search()], [[], "?route=bus-56&detour=0b0b7f39a56ec92a"]);
    // The badge of the route already under the panel shows it.
    await page.click("#detour-panel .detour-row-route");
    await page.waitForText("#direction .direction-text", /./);
    assert.deepEqual([await page.texts("#detour-panel"), await search()], [[], "?route=bus-56"]);
  },

  async "a detour's link over another route, then search"(page) {
    await page.open("/?route=bus-16&detour=0b0b7f39a56ec92a");
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    // Route 16's view draws only its own detours, and the open one.
    const marks = (await page.waitForFeatures(MARKS_SOURCE)).map(({ properties: { id, open } }) => [id, open]);
    assert.deepEqual(Object.fromEntries(marks), { "0b0b7f39a56ec92a": true, d50c8f121d60d683: false });
    await page.click("#search-open");
    await page.type("germantown erie");
    await page.click("#search-results .search-place");
    await page.waitForText("#place-panel .panel-name", "Germantown Av & Erie Av");
    assert.deepEqual([await page.texts("#detour-panel"), await page.evaluate(() => new URLSearchParams(location.search).has("detour"))], [[], false]);
  },

  async "a stop's plate, tapped over a detour"(page) {
    await page.open("/", { location: GIRARD_11TH });
    await page.click("#nearby .nearby-offer");
    const [plate] = await page.waitForFeatures(NEARBY_PLATES_SOURCE);
    await page.tapMap(ROUTE_56_DETOUR);
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    await page.tapMap(plate.geometry.coordinates);
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    assert.deepEqual([await page.texts("#detour-panel"), await page.evaluate(() => location.search)], [[], `?stop=${plate.properties.stop_id}`]);
    await page.click("#stop-panel .panel-back");
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
  },

  async "a detour shown on the map from the list"(page) {
    await page.open("/?detours=now");
    await page.click('[data-row="bus-56"] .detour-row-toggle');
    await page.waitForText('[data-row="bus-56"] .detour-entry-action', "Show on the map");
    // Only the one the map marks can be shown there.
    assert.equal((await page.texts('[data-row="bus-56"] .detour-entry-action')).length, 1);
    await page.click('[data-row="bus-56"] .detour-entry-action');
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    assert.deepEqual(await page.texts("#detour-list"), []);
    await page.click("#detour-panel .panel-back");
    await page.waitForText('[data-row="bus-56"] .detour-entry-action', "Show on the map");
    assert.deepEqual(await page.texts("#detour-panel"), []);
    // The chevron went back in history, so Forward opens it again.
    await page.evaluate(() => history.forward());
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
  },

  async "a detour's link, once it is over"(page, server) {
    await page.open("/?detour=0b0b7f39a56ec92a");
    await page.waitForText("#detour-panel .panel-name", "Torresdale & Church");
    await publishWithout(server, "bus-56");
    await page.setHidden(true);
    await page.setHidden(false);
    await page.waitForText("#detour-panel .direction-empty", "No detour or closed stop is in effect here right now.");
    await page.click("#detour-panel .panel-close");
    await page.waitForText("#detours-now .opener-title", "Detours now");
    assert.equal(await page.evaluate(() => location.search), "");
  },

  async "a vehicle"(page) {
    await page.open("/?stop=21260");
    await page.click("#stop-panel .row-next[data-vehicle]");
    await page.waitForText("#vehicle-panel .panel-name", "To Torresdale-Cottman");
    await page.waitForText("#vehicle-panel .panel-age", /^Bus 7350 · Position \d+ (s|min) old$/);
    await page.waitForText("#vehicle-panel .trip-stops .time-value", TIME);
    /** The rider's stop, and how far its row is below the head and above the sheet's foot. */
    const rider = async (scroll) => {
      const { below, above } = await page.evaluate((scroll) => {
        document.getElementById("sheet-body").scrollTop = scroll;
        const box = (selector) => document.querySelector(`#vehicle-panel ${selector}`).getBoundingClientRect();
        return { below: box(".stop.rider").top - box(".vehicle-head").bottom, above: innerHeight - box(".stop.rider").bottom };
      }, scroll);
      await frameDrawn(page);
      const apart = await page.evaluate(() => document.querySelector("#vehicle-panel .stop.rider").classList.contains("apart"));
      return { stop: await page.texts("#vehicle-panel .stop.rider .stop-name"), below: Math.round(below) + 0, above: Math.round(above) + 0, apart };
    };
    // A sheet still rising would bring the row to its place by itself.
    await page.evaluate(() => Promise.all(document.getElementById("sheet").getAnimations().map((slide) => slide.finished)).then(() => null));
    // Named once, in its row on the diagram, which stays in view: at the sheet's foot before its place is reached.
    const { stop, above, apart } = await rider(0);
    assert.deepEqual([stop, above, apart, await page.texts("#vehicle-panel .trip-pin")], [["Erie Av & Broad St"], 0, true, []]);
    // A tap on it scrolls there, where the line joins it. (The test's own click would scroll the row into view first.)
    await page.evaluate(() => document.querySelector("#vehicle-panel .stop.rider .stop-name").click());
    await page.waitForText("#vehicle-panel .stop.rider:not(.apart) .stop-name", "Erie Av & Broad St");
    // Past it, the row is under the head.
    const past = await rider(10_000);
    assert.deepEqual([past.below, past.apart], [0, true]);
    // Picked by keyboard, a stop keeps the focus as it becomes the rider's.
    await page.evaluate(() => document.querySelector('#vehicle-panel .stop-name[data-stop="16489"]').focus());
    await page.evaluate(() => document.activeElement.click());
    assert.deepEqual([(await rider(0)).stop, await page.evaluate(() => document.activeElement.textContent)], [["Erie Av & Old York Rd"], "Erie Av & Old York Rd"]);
  },

  async "search"(page, server) {
    await page.open("/");
    await page.click("#search-open");
    await page.type("germantown erie");
    await page.waitForText("#search-results .search-count", /^1 place\b/);
    assert.deepEqual(await page.texts("#search-results .search-place-name"), ["Germantown Av & Erie Av"]);
    await page.click("#search-results .search-place");
    await page.waitForText("#place-panel .panel-name", "Germantown Av & Erie Av");
    await page.waitForText("#place-panel .panel-row .time-value", TIME);
    await page.settled();
    const routes = new Set(await page.texts("#place-panel .panel-row .badge"));
    assert.deepEqual([...routes].sort(), ["23", "53", "56"]);
    assert.deepEqual(await marked(page, server), ["bus-23", "bus-56"]);
  },

  async "what is saved, in search"(page, server) {
    const results = async () => ({
      labels: await page.texts("#search-results .section-label"),
      stops: await page.texts("#search-results .search-place"),
      routes: await page.texts("#search-results .search-saved-routes .badge"),
    });
    const search = () => page.evaluate(() => location.search);
    await page.open("/");
    await page.click("#search-open");
    await page.settled();
    assert.deepEqual(await results(), { labels: ["ROUTES"], stops: [], routes: [] });
    await save(page, [ERIE], [R56]);
    assert.deepEqual(await results(), { labels: ["SAVED", "ROUTES"], stops: ["Erie Av & Broad St 53 56"], routes: ["56"] });
    await page.type("23");
    assert.deepEqual((await results()).routes, []);
    await page.click("#search-clear");
    await page.click('#search-results [data-stop="21260"]');
    await page.waitForText("#stop-panel .panel-name", "Erie Av & Broad St");
    assert.equal(await search(), "?stop=21260");
    // On another visit they are listed at once, by the names they were saved under.
    await page.settled();
    const release = server.hold("/data/stops.geojson");
    await page.open("/");
    await page.click("#search-open");
    assert.deepEqual((await results()).stops, ["Erie Av & Broad St"]);
    release();
    await page.waitForText("#search-results .search-place", "Erie Av & Broad St 53 56");
    await page.click('#search-results .search-saved-routes [data-route="bus-56"]');
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.equal(await search(), "?route=bus-56");
  },

  async "a press held while a panel's age counts on"(page) {
    for (const [path, panel, pressed, opened] of [
      ["/?stop=21260", "#stop-panel", ".row-title", "#route-head .panel-name"],
      ["/?place=21260", "#place-panel", ".list-sign", "#stop-panel .panel-name"],
    ]) {
      await page.open(path);
      await page.waitForText(`${panel} .row-next .time-value`, TIME);
      await page.settled();
      const [age] = await page.texts(`${panel} .panel-age`);
      await page.click(`${panel} ${pressed}`, async () => {
        await page.advance(1000);
        assert.deepEqual(await page.texts(`${panel} .panel-age`), [age.replace(/\d+(?= s ago)/,(seconds) => Number(seconds) + 1)]);
      });
      await page.waitForText(opened, /./);
    }
  },

  async "Near you"(page) {
    await page.open("/", { location: GIRARD_11TH });
    await page.click("#nearby .nearby-offer");
    await page.waitForText("#nearby .nearby-line .time-value", TIME);
    await page.settled();
    assert.deepEqual(await page.texts("#nearby .nearby-route .badge"), ["23", "G1", "47"]);
    assert.deepEqual(await page.texts('#nearby [data-route="bus-G1"] .nearby-destination'), ["63rd-Girard", "Richmond-Westmoreland"]);
    // The map's plates are left alone while they stay as they are, and follow the route that is opened.
    const replaced = () => page.evaluate((id) => window.standInMap.replaced.get(id) ?? 0, NEARBY_PLATES_SOURCE);
    const [plates, times] = [await page.waitForFeatures(NEARBY_PLATES_SOURCE), await replaced()];
    await page.advance(5 * SECOND);
    assert.equal(await replaced(), times);
    assert.equal(plates.some((plate) => plate.properties.faded), false);
    await page.click('#nearby [data-route="bus-G1"] .nearby-toggle');
    assert.equal((await page.features(NEARBY_PLATES_SOURCE)).some((plate) => plate.properties.faded), true);
  },

  async "scheduled times in Near you, for the route opened"(page, server) {
    const NO_FILE = ["71", "81", "B1", "B1_OWL", "B2", "B3"];
    page.allowErrors(/HTTP 404/);
    for (const id of NO_FILE) server.fail(`/data/routes/bus-${id}.json`, 404);
    const timetables = () => ["53", "56"].map((id) => server.asked(`/data/timetable/bus-${id}/2026-12-16.json`));
    const open = (id) => page.click(`#nearby [data-route="bus-${id}"] .nearby-toggle`);
    const later = '#nearby [data-route="bus-53"] .row-later';
    const scheduled = async () => (await page.texts(later)).map((text) => text.replace(/^\d+ min /, ""));
    await page.open("/", { location: BROAD_ERIE_CLOSURE });
    await page.click("#nearby .nearby-offer");
    await page.waitForText('#nearby [data-route="bus-53"] .time-value', TIME);
    await page.settled();
    assert.deepEqual(timetables(), [0, 0]);
    // Eastbound the feed has a time for the 6:26, but none for the bus before it.
    await open("53");
    await page.waitForText(later, /6:05/);
    assert.deepEqual(await scheduled(), ["6:12 sched.", "6:05 sched."]);
    assert.deepEqual(timetables(), [1, 0]);
    // They stay as the feed is polled, and are there at once when the route is opened again.
    await page.advance(30 * SECOND);
    await page.settled();
    assert.deepEqual(await scheduled(), ["6:12 sched.", "6:05 sched."]);
    await open("56");
    await page.settled();
    assert.deepEqual(await page.texts(later), []);
    assert.deepEqual(timetables(), [1, 1]);
    await open("53");
    await page.waitForText(later, /6:05/);
    assert.deepEqual(timetables(), [1, 1]);
  },

  async "saved routes, in Near you"(page, server) {
    page.allowErrors(/HTTP 404|no location given/);
    const [R47, R23, G1, R16] = [["bus-47", "47"], ["bus-23", "23"], ["bus-G1", "G1"], ["bus-16", "16"]].map(([id, name]) => ({ id, name }));
    const shown = async () => ({ labels: await page.texts("#saved .section-label, #nearby .section-label"), routes: await page.texts("#nearby .nearby-route .badge"), plate: await page.texts("#saved .saved-routes .badge") });
    await page.open("/", { location: GIRARD_11TH });
    await save(page, [], [R56, R47]);
    assert.deepEqual(await shown(), { labels: ["SAVED"], routes: [], plate: ["56", "47"] });
    await page.click("#nearby .nearby-offer");
    await page.waitForText('#nearby [data-route="bus-56"] .time-value', TIME);
    await page.settled();
    // They come first in the order saved, the 56 though it is miles off, and leave their plate.
    assert.deepEqual(await shown(), { labels: ["SAVED ROUTES", "NEAR YOU"], routes: ["56", "47", "23", "G1"], plate: [] });
    assert.deepEqual(await page.texts('#nearby [data-route="bus-56"] .nearby-distance'), ["2.7 mi", "2.6 mi"]);
    await save(page, [], [R56, R47, R23, G1]);
    assert.deepEqual(await shown(), { labels: ["SAVED ROUTES"], routes: ["56", "47", "23", "G1"], plate: [] });
    await save(page, []);
    assert.deepEqual(await shown(), { labels: ["NEAR YOU"], routes: ["23", "G1", "47"], plate: [] });
    // One just saved has its times without waiting for the next poll, whether or not its file was loaded before.
    for (const route of [R16, R56]) {
      await save(page, [], [route]);
      await page.waitForText(`#nearby [data-route="${route.id}"] .time-value`, TIME);
    }
    // Once the location can't be had, the list goes and the plate is back.
    await page.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (_, onError) => onError(Object.assign(new Error("no location given"), { code: 2, PERMISSION_DENIED: 1 }));
      document.querySelector('[aria-label="Show my location"]').click();
    });
    assert.deepEqual(await shown(), { labels: ["SAVED", "NEAR YOU"], routes: [], plate: ["56"] });

    // With no stop within a walk, the map frames the nearest routes' stops, and a saved route doesn't pull it out.
    server.fail("/data/routes/bus-73.json", 404);
    const views = [];
    for (const routes of [[], [R16]]) {
      await page.open("/", { location: OFF_PORT_RICHMOND });
      await save(page, [], routes);
      await page.click("#nearby .nearby-offer");
      await page.waitForText('#nearby [data-route="bus-G1"] .time-value', TIME);
      await page.settled();
      assert.deepEqual((await shown()).routes, [...routes.map((r) => r.name), "73", "G1", "53"]);
      views.push(await page.evaluate(() => [window.standInMap.getZoom(), window.standInMap.getCenter()]));
    }
    assert.deepEqual(views[1], views[0]);

    await page.open("/", { location: CHERRY_HILL });
    await page.click("#nearby .nearby-offer");
    await page.waitForText('#nearby [data-route="bus-16"] .time-value', TIME);
    assert.deepEqual([await shown(), await page.texts("#nearby .direction-empty")], [{ labels: ["SAVED ROUTES", "NEAR YOU"], routes: ["16"], plate: [] }, ["No routes near you."]]);
  },

  async "a stop and a route, saved on the device"(page, server) {
    const pressed = (star) => page.evaluate((star) => document.querySelector(star).getAttribute("aria-pressed"), star);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("saved")));
    const [stopStar, routeStar] = ["#stop-panel .star-button", "#route-head .star-button"];
    // Until the stops are in, the address may name one that doesn't exist.
    const release = server.hold("/data/stops.geojson");
    await page.open("/?stop=21260");
    await page.waitForText("#stop-panel .panel-name", "Unnamed stop");
    assert.deepEqual(await page.texts(stopStar), []);
    release();
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    assert.equal(await pressed(stopStar), "false");
    await page.click(stopStar);
    assert.deepEqual([await pressed(stopStar), await stored()], ["true", { stops: [ERIE], routes: [] }]);

    await page.open("/?route=bus-56");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.equal(await pressed(routeStar), "false");
    await page.click(routeStar);
    assert.deepEqual([await pressed(routeStar), await stored()], ["true", { stops: [ERIE], routes: [R56] }]);
    await page.click("#route-head .panel-back");
    await pickRoute(page, "bus-53");
    await page.waitForText("#route-head .panel-name", "Emlen-Carpenter to Rich-Westmorland");
    assert.equal(await pressed(routeStar), "false");

    // On another visit it is still saved, until its star is tapped again, here or in another tab.
    await page.open("/?route=bus-56&stop=21260");
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    assert.deepEqual([await pressed(stopStar), await pressed(routeStar)], ["true", "true"]);
    await page.click(stopStar);
    assert.deepEqual([await pressed(stopStar), await stored()], ["false", { stops: [], routes: [R56] }]);
    await page.evaluate(() => {
      localStorage.removeItem("saved");
      dispatchEvent(new StorageEvent("storage", { key: "saved" }));
    });
    assert.equal(await pressed(routeStar), "false");
  },

  async "what is saved, on the opening sheet"(page, server) {
    const mapHeight = () => page.evaluate(() => document.getElementById("map").clientHeight);
    const titles = () => page.texts("#saved .list-sign-name");
    const rows = () => page.texts("#saved .saved-route");
    const [VENANGO, GONE] = [{ id: "16260", name: "6th St & Venango St" }, { id: "99999", name: "Market St & 9th St" }];
    await page.open("/");
    assert.deepEqual([await page.texts("#saved"), await mapHeight()], [[], 506]);
    // Each row says what it opens until something is saved.
    assert.deepEqual(await page.texts("#nearby .opener-under, #routes .opener-under"), ["Asks for your location", "Metro, trolley and bus"]);
    await save(page, [ERIE, VENANGO, GONE], [R56, { id: "bus-888", name: "888" }]);

    // On the next visit they are there before SEPTA's data is, by the names they were saved under.
    await page.settled();
    const release = server.hold("/data/stops.geojson");
    await page.open("/");
    await page.waitForText("#saved .list-sign-name", "Route 888");
    assert.deepEqual([await titles(), await rows()], [["Erie Av & Broad St", "6th St & Venango St", "Route 888"], []]);
    release();
    await page.waitForText("#saved .saved-route", "56 Torresdale-Cottman 2 min");
    await page.settled();
    assert.deepEqual([await page.texts("#overview .opener-under"), await page.texts("#overview .section-label")], [[], ["SAVED"]]);
    // A detour takes the 47 past its stop.
    assert.deepEqual([await rows(), await page.texts("#saved .list-sign-side")], [["56 Torresdale-Cottman 2 min", "53 Richmond-Westmoreland 8 min", "47 Whitman Plaza Not served"], ["Eastbound", "Southbound"]]);
    assert.equal(await page.evaluate(() => document.querySelectorAll('#saved [data-stop="16260"] .detour-diamond').length), 1);
    // The sheet rests higher for them, up to half the screen.
    assert.equal(await mapHeight(), 422);
    await page.advance(MINUTE);
    assert.equal((await rows())[0], "56 Torresdale-Cottman 1 min");

    // The rest unfold, and one SEPTA's data doesn't have can only be taken out.
    assert.deepEqual(await page.texts(".saved-fold"), ["1 more saved stop"]);
    await page.click(".saved-fold");
    await page.waitForText("#saved .saved-gone", "Market St & 9th St No longer in SEPTA's data Remove");
    assert.deepEqual(await page.texts(".saved-fold"), ["Show fewer"]);
    await page.click('.saved-remove[data-id="99999"]');
    await page.click('.saved-remove[data-id="bus-888"]');
    assert.deepEqual([await titles(), await page.texts(".saved-fold")], [["Erie Av & Broad St", "6th St & Venango St"], []]);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("saved"))), { stops: [ERIE, VENANGO], routes: [R56] });

    await page.click('#saved [data-stop="21260"]');
    await page.waitForText("#stop-panel .panel-name", "Erie Av & Broad St");
    assert.deepEqual(await titles(), []);
    await page.click("#stop-panel .panel-back");
    await page.click('#saved [data-route="bus-56"]');
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.deepEqual([await titles(), await mapHeight()], [[], 422]);
    // Its star takes it off the sheet.
    await page.click("#route-head .star-button");
    await page.click("#route-head .panel-back");
    await page.waitForText("#saved .list-sign-name", "Erie Av & Broad St");
    assert.deepEqual(await page.texts("#saved .saved-routes"), []);
    // With less to show it rests lower, at the height of what it holds.
    await save(page, [ERIE]);
    const leftToScroll = await page.evaluate(async () => {
      await Promise.all(document.getElementById("sheet").getAnimations().map((slide) => slide.finished));
      const body = document.getElementById("sheet-body");
      return body.scrollHeight - body.clientHeight;
    });
    assert.deepEqual([await mapHeight(), leftToScroll], [501, 0]);
    // It never rests lower than it does with nothing saved.
    await save(page, [], [R56, { id: "bus-888", name: "888" }]);
    await page.click('.saved-remove[data-id="bus-888"]');
    assert.deepEqual([await titles(), await page.texts("#saved .badge"), await mapHeight()], [[], ["56"], 506]);
  },

  async "a browser that refuses storage"(page) {
    await page.open("/?route=bus-56&stop=21260", { storage: false });
    // No star offers what the page can't keep, on the stop or on the route under it.
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    assert.deepEqual(await page.texts(".star-button"), []);
    await page.click("#stop-panel .panel-back");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    assert.deepEqual(await page.texts(".star-button"), []);
  },

  async "live data that stops coming, then comes again"(page, server) {
    page.allowErrors(/HTTP 503/);
    const nearYou = () => page.click("#nearby .nearby-offer");
    for (const [path, start, asked, times] of [
      ["/?stop=21260", null, "/bus/arrivals", "#stop-panel .row-next .time-value"],
      ["/?place=21260", null, "/bus/arrivals", "#place-panel .row-next .time-value"],
      ["/?route=bus-56&dir=0", null, "/bus/routes/56", "#direction .stop-time .time-value"],
      ["/?vehicle=7350", null, "/bus/vehicles/7350/trips", "#vehicle-panel .trip-stops .time-value"],
      ["/", nearYou, "/bus/arrivals", "#nearby .nearby-line .time-value"],
      ["/", () => save(page, [ERIE]), "/bus/arrivals", "#saved .time-value"],
    ]) {
      const shown = async () => {
        const [values, vehicles, notices] = [await page.texts(times), await page.features(VEHICLES_SOURCE), await page.texts("#notice")];
        return { times: values.some((text) => TIME.test(text)), vehicles: vehicles.length > 0, notice: notices.join() };
      };
      await page.open(path, { location: GIRARD_11TH });
      await start?.();
      await page.waitForText(times, TIME);
      await page.waitForFeatures(VEHICLES_SOURCE);
      await page.settled();

      // Each view asks every 15 seconds, and what it had last stays until it is 2 minutes old.
      server.fail(asked);
      server.fail("/bus/vehicles");
      await page.advance(105 * SECOND);
      assert.deepEqual(await shown(), { times: true, vehicles: true, notice: "" }, path);
      await page.advance(15 * SECOND);
      const { notice, ...gone } = await shown();
      assert.deepEqual(gone, { times: false, vehicles: false }, path);
      assert.match(notice, /Live vehicles are unavailable right now\./);
      assert.match(notice, /Live times are unavailable right now\./);

      server.restore(asked);
      server.restore("/bus/vehicles");
      await page.advance(15 * SECOND);
      assert.deepEqual(await shown(), { times: true, vehicles: true, notice: "" }, path);
    }
  },

  async "live data that can't be had after an hour away"(page, server) {
    page.allowErrors(/HTTP 503/);
    await page.open("/?stop=21260");
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    await page.settled();
    await page.setHidden(true);
    await page.advance(60 * MINUTE);
    server.fail("/bus/arrivals");
    server.fail("/bus/vehicles");
    await page.setHidden(false);
    assert.deepEqual(await page.texts("#stop-panel .panel-age"), []);
    assert.deepEqual(await page.features(VEHICLES_SOURCE), []);
  },

  async "live data whose requests hang, then comes again"(page) {
    page.allowErrors(/timed out/);
    const shown = async () => {
      const [values, vehicles, notices] = [await page.texts("#stop-panel .row-next .time-value"), await page.features(VEHICLES_SOURCE), await page.texts("#notice")];
      return { times: values.some((text) => TIME.test(text)), vehicles: vehicles.length > 0, notice: notices.join() };
    };
    await page.open("/?stop=21260");
    await page.waitForText("#stop-panel .row-next .time-value", TIME);
    await page.waitForFeatures(VEHICLES_SOURCE);
    await page.settled();

    // A request has 20 seconds, so the first to fail once the data is 2 minutes old is the one made at 1:45.
    await page.hang("/bus/arrivals", "/bus/vehicles");
    await page.advance(124 * SECOND);
    assert.deepEqual(await shown(), { times: true, vehicles: true, notice: "" });
    await page.advance(1 * SECOND);
    const { notice, ...gone } = await shown();
    assert.deepEqual(gone, { times: false, vehicles: false });
    assert.match(notice, /Live vehicles are unavailable right now\./);
    assert.match(notice, /Live times are unavailable right now\./);

    await page.hang();
    await page.advance(10 * SECOND);
    assert.deepEqual(await shown(), { times: true, vehicles: true, notice: "" });
  },

  async "a check for new detours that hangs, then the next one"(page, server) {
    page.allowErrors(/timed out/);
    const marks = async () => (await page.features(MARKS_SOURCE)).length;
    const again = async () => {
      await page.setHidden(true);
      await page.setHidden(false);
    };
    await page.open("/?route=bus-56");
    await page.waitForText("#route-detours .detour-notice", /^Westbound detour/);
    await page.settled();
    await publishWithout(server, "bus-56");
    await page.setHidden(true);
    await page.advance(60 * MINUTE);
    await page.hang("/data/status.json");
    await page.setHidden(false);
    await page.advance(60 * SECOND);
    assert.deepEqual([await marks(), await page.texts("#notice")], [1, ["Detours were last updated 1 hour ago."]]);

    await page.hang();
    await again();
    assert.deepEqual([await marks(), await page.texts("#notice")], [0, []]);
  },

  async "routes and detours that load on a later try"(page, server) {
    page.allowErrors(/HTTP 503/);
    server.fail("/data/status.json");
    await page.open("/");
    await page.waitForText("#notice", ROUTE_DATA_UNAVAILABLE);

    // The detours come first; the notice stays for the routes.
    server.restore("/data/status.json");
    server.fail("/data/routes.json");
    await page.advance(30 * SECOND);
    assert.notEqual((await page.features(MARKS_SOURCE)).length, 0);
    assert.deepEqual([await page.texts("#notice"), await page.texts("#routes .opener-title")], [[ROUTE_DATA_UNAVAILABLE], []]);

    server.restore("/data/routes.json");
    await page.advance(30 * SECOND);
    await page.waitForText("#routes .opener-title", "All routes");
    assert.deepEqual(await page.texts("#notice"), []);
  },

  async "a timetable that loads on a later try"(page, server) {
    page.allowErrors(/HTTP 503/);
    server.fail("/data/timetable/bus-53/2026-12-16.json");
    await page.open("/?stop=21260");
    // Without it, the bus after the 6:05, which the feed has a time for.
    await page.waitForText("#stop-panel .row-later", "29 min 6:26 sched.");
    await page.settled();
    server.restore("/data/timetable/bus-53/2026-12-16.json");
    await page.advance(30 * SECOND);
    await page.waitForText("#stop-panel .row-later", /min 6:05 sched\.$/);
  },

  async "a route's file that loads on a later try"(page, server) {
    page.allowErrors(/HTTP 503/);
    for (const [path, failed, loaded] of [
      ["/?route=bus-56", ["#notice", "This route's line is unavailable right now."], ["#route-detours .detour-notice", /^Westbound detour/]],
      ["/?stop=21260", ["#stop-panel .row-next .time-value", TIME], ["#stop-panel .row-title", "Torresdale-Cottman"]],
      ["/?vehicle=7350", ["#vehicle-panel .panel-name", "Direction unavailable right now"], ["#vehicle-panel .panel-name", "To Torresdale-Cottman"]],
    ]) {
      server.fail("/data/routes/bus-56.json");
      await page.open(path);
      await page.waitForText(...failed);
      await page.settled();
      const asked = server.asked("/data/routes/bus-56.json");
      await page.advance(29 * SECOND);
      assert.equal(server.asked("/data/routes/bus-56.json"), asked);
      server.restore("/data/routes/bus-56.json");
      await page.advance(SECOND);
      await page.waitForText(...loaded);
      assert.deepEqual(await page.texts("#notice"), []);
    }
  },

  async "a route opened again after its file failed"(page, server) {
    page.allowErrors(/HTTP 503/);
    server.fail("/data/routes/bus-56.json");
    await page.open("/");
    await pickRoute(page, "bus-56");
    await page.waitForText("#notice", "This route's line is unavailable right now.");
    // The sheet takes half the screen before it has the stops, so the map isn't fitted to the route twice.
    assert.equal(await page.evaluate(() => document.getElementById("map").clientHeight), 422);
    server.restore("/data/routes/bus-56.json");
    await page.click("#route-head .panel-back");
    // The rider has asked, so it isn't kept waiting.
    await page.click('#routes [data-route="bus-56"]');
    await page.waitForText("#route-detours .detour-notice", /^Westbound detour/);
  },

  async "a route's line, from a file that loads on a later try"(page, server) {
    page.allowErrors(/HTTP 503/);
    const openG1 = async () => {
      await page.click("#nearby .nearby-offer");
      await page.click('#nearby [data-route="bus-G1"] .nearby-toggle');
    };
    // Followed from 7 seconds in, so its file comes between two polls of the vehicles.
    const follow = async () => {
      await page.advance(7 * SECOND);
      await page.evaluate(() => {
        history.pushState(null, "", "?vehicle=7350");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      await page.waitForText("#vehicle-panel .panel-name", "Direction unavailable right now");
    };
    for (const [path, start, key, source] of [
      ["/?stop=21260", null, "bus-56", STOP_LINES_SOURCE],
      ["/?place=21260", null, "bus-56", STOP_LINES_SOURCE],
      ["/", openG1, "bus-G1", STOP_LINES_SOURCE],
      ["/", follow, "bus-56", VEHICLE_LINES_SOURCE],
    ]) {
      server.fail(`/data/routes/${key}.json`);
      await page.open(path, { location: GIRARD_11TH });
      await start?.();
      await page.settled();
      const without = (await page.features(source)).length;
      server.restore(`/data/routes/${key}.json`);
      await page.advance(30 * SECOND);
      const lines = (await page.features(source)).length;
      assert.ok(lines > without, `${path} ${key}: ${without} lines without its file, ${lines} with it`);
    }
  },

  async "a later try leaves the rider's place alone"(page, server) {
    page.allowErrors(/HTTP 503/);
    const nearYou = () => page.click("#nearby .nearby-offer");
    const moved = [-75.2, 39.95];
    for (const [path, start, file, loaded] of [
      ["/?stop=21260", null, "/data/stops.geojson", ["#stop-panel .panel-name", "Erie Av & Broad St"]],
      ["/?place=21260", null, "/data/stops.geojson", ["#place-panel .panel-name", "Erie Av & Broad St"]],
      ["/?route=bus-56", null, "/data/routes.json", ["#route-head .panel-name", "23rd-Venango to Torresdale-Cottman"]],
      ["/", nearYou, "/data/stops.geojson", ["#nearby .nearby-line .time-value", TIME]],
    ]) {
      server.fail(file);
      await page.open(path, { location: GIRARD_11TH });
      await start?.();
      await page.settled();
      await page.evaluate((to) => window.standInMap.moveByHand(to), moved);
      server.restore(file);
      await page.advance(30 * SECOND);
      await page.waitForText(...loaded);
      assert.deepEqual(await page.evaluate(() => window.standInMap.getCenter()), { lng: moved[0], lat: moved[1] }, path);
    }

    // The sheet too: a route's file that comes under an open vehicle doesn't scroll the vehicle's stops.
    server.fail("/data/routes/bus-56.json");
    await page.open("/?route=bus-56&vehicle=7350");
    await page.waitForText("#vehicle-panel .trip-stops .time-value", TIME);
    await page.settled();
    const scrolled = () => page.evaluate(() => document.getElementById("sheet-body").scrollTop);
    await page.evaluate(() => (document.getElementById("sheet-body").scrollTop = 200));
    assert.equal(await scrolled(), 200);
    server.restore("/data/routes/bus-56.json");
    await page.advance(30 * SECOND);
    await page.waitForText("#vehicle-panel .panel-name", "To Torresdale-Cottman");
    assert.equal(await scrolled(), 200);
  },

  async "a route dropped while Near you lists it"(page, server) {
    page.allowErrors(/HTTP 404/);
    await page.open("/", { location: GIRARD_11TH });
    await page.click("#nearby .nearby-offer");
    await page.waitForText("#nearby .nearby-line .time-value", TIME);
    await page.settled();
    await publishWithout(server, "bus-G1");
    server.answer("/data/routes.json", (await server.fixture("/data/routes.json")).filter((route) => route.key !== "bus-G1"));
    server.fail("/data/routes/bus-G1.json", 404);
    await page.setHidden(true);
    await page.setHidden(false);
    assert.deepEqual(await page.texts("#notice"), []);
  },

  async "a route dropped while it is open"(page, server) {
    page.allowErrors(/HTTP 404/);
    const TIMES = "#direction .stop-time .time-value";
    /** The address's query, and the name of each view and opener that shows, once the page is still. */
    const open = async () => {
      await page.settled();
      return [await page.evaluate(() => location.search), ...(await page.texts("#sheet-body :is(.panel-name, .opener-title)"))];
    };
    const drop = async () => {
      await page.settled();
      await publishWithout(server, "bus-56");
      server.answer("/data/routes.json", (await server.fixture("/data/routes.json")).filter((route) => route.key !== "bus-56"));
      server.fail("/data/routes/bus-56.json", 404);
      await page.setHidden(true);
      await page.setHidden(false);
      // Each second draws what is open again.
      await page.advance(2 * SECOND);
    };
    await page.open("/");
    const overview = await open();
    await page.click("#detours-now .opener");
    await page.waitForText("#detour-list .panel-name", "Detours now");
    const list = await open();
    await page.open("/");
    await pickRoute(page, "bus-56");
    await page.click('#direction [data-direction="0"]');
    await page.waitForText(TIMES, TIME);
    await drop();
    assert.deepEqual(await open(), overview);
    // A link to it opens nothing either.
    await page.open("/?route=bus-56");
    assert.deepEqual(await open(), overview);

    // Under search, which a reload still finds open.
    server.reset();
    await page.open("/?route=bus-56");
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    await page.click("#search-open");
    await drop();
    assert.deepEqual(await page.evaluate(() => [location.search, history.state?.search]), ["", true]);

    // Under a stop, which stays; Back finds no route to open.
    server.reset();
    await page.open("/?route=bus-56&dir=1");
    await page.waitForText(TIMES, TIME);
    await page.click('#direction .stop[data-stop="21260"] .stop-name');
    await page.waitForText("#stop-panel .panel-name", "Erie Av & Broad St");
    await drop();
    assert.equal((await open())[0], "?stop=21260");
    await page.click("#stop-panel .panel-back");
    assert.deepEqual(await open(), overview);

    // Over the list of detours, whose chevron then closes it at once.
    server.reset();
    await page.open("/");
    await page.click("#detours-now .opener");
    await page.waitForText("#detour-list .panel-name", "Detours now");
    await page.click('.detour-row[data-row="bus-56"] .detour-row-route');
    await page.waitForText("#route-head .panel-name", "23rd-Venango to Torresdale-Cottman");
    await drop();
    assert.deepEqual(await open(), list);
    await page.click("#detour-list .panel-back");
    assert.deepEqual(await open(), overview);
  },

  async "stops that load on a later try"(page, server) {
    page.allowErrors(/HTTP 503/);
    const search = async () => {
      await page.click("#search-open");
      await page.type("germantown erie");
    };
    const nearYou = () => page.click("#nearby .nearby-offer");
    const later = () => page.advance(30 * SECOND);
    for (const [path, start, failed, again, loaded] of [
      ["/?stop=21260", null, ["#stop-panel .direction-empty", "This stop's details are unavailable right now."], later, ["#stop-panel .row-later", /6:05 sched\.$/]],
      ["/?place=21260", null, ["#place-panel .direction-empty", "This place's stops are unavailable right now."], later, ["#place-panel .panel-name", "Erie Av & Broad St"]],
      ["/", search, ["#search-results .search-empty", "Stops can't be searched right now."], later, ["#search-results .search-place-name", "Germantown Av & Erie Av"]],
      ["/", nearYou, ["#nearby .direction-empty", "Your location is unavailable right now."], later, ["#nearby .nearby-line .time-value", TIME]],
      ["/", () => save(page, [ERIE]), ["#saved .saved-note", "Unavailable right now"], later, ["#saved .time-value", TIME]],
      // A rider who tries again isn't kept waiting.
      ["/", nearYou, ["#nearby .direction-empty", "Your location is unavailable right now."], nearYou, ["#nearby .nearby-line .time-value", TIME]],
    ]) {
      server.fail("/data/stops.geojson");
      await page.open(path, { location: GIRARD_11TH });
      await start?.();
      await page.waitForText(...failed);
      server.restore("/data/stops.geojson");
      await again();
      await page.waitForText(...loaded);
      assert.deepEqual(await page.texts(failed[0]), []);
    }
  },

  async "detours published again"(page, server) {
    const marks = async () => (await page.features(MARKS_SOURCE)).length;
    const notices = () => page.texts("#route-detours .detour-notice");
    await page.open("/");
    await pickRoute(page, "bus-56");
    await page.waitForText("#route-detours .detour-notice", /^Westbound detour/);
    await page.settled();
    const before = await notices();
    assert.deepEqual([before.length, await marks()], [2, 1]);

    // Published while the tab is hidden, but one file can't be read: the old detours stay, with their age.
    await publishWithout(server, "bus-56");
    server.fail("/data/starts.geojson");
    page.allowErrors(/HTTP 503/);
    await page.setHidden(true);
    await page.advance(60 * MINUTE);
    await page.setHidden(false);
    assert.deepEqual([await notices(), await marks()], [before, 1]);
    assert.deepEqual(await page.texts("#notice"), ["Detours were last updated 1 hour ago."]);

    // The next check reads them all.
    await publishWithout(server, "bus-56");
    await page.advance(15 * MINUTE);
    assert.deepEqual([await notices(), await marks()], [[], 0]);
    assert.deepEqual(await page.texts("#notice"), []);
  },

  async "a stop's detour, published as over"(page, server) {
    await page.open("/?stop=16102");
    await page.waitForText("#stop-panel .detour-notice-title", "23 doesn't stop here");
    const checked = async () => {
      await page.setHidden(true);
      await page.setHidden(false);
      return page.texts("#stop-panel .detour-notice-title");
    };
    // The route's own file can't be read: what it gave before stays, with a notice, until it can.
    await publishWithout(server, "bus-23");
    server.fail("/data/routes/bus-23.json");
    page.allowErrors(/HTTP 503/);
    assert.deepEqual([await checked(), await page.texts("#notice")], [["23 doesn't stop here"], ["Some detours may be out of date."]]);
    await publishWithout(server, "bus-23");
    await page.advance(30 * SECOND);
    assert.deepEqual([await page.texts("#stop-panel .detour-notice-title"), await page.texts("#notice")], [[], []]);
    assert.deepEqual(await marked(page, server), []);
  },
};

/** Unfold the routes list and pick the route `key`. */
async function pickRoute(page, key) {
  await page.click("#routes .opener");
  await page.click(`#routes [data-route="${key}"]`);
}

/** Save stops and routes (savedFrom()'s lists) as another tab would, which the page takes up at once. */
async function save(page, stops, routes = []) {
  await page.evaluate((saved) => {
    localStorage.setItem("saved", JSON.stringify(saved));
    dispatchEvent(new StorageEvent("storage", { key: "saved" }));
  }, { stops, routes });
}

/** The routes whose detours the map marks, each once, by where phldetours.fyi's fixture has them. */
async function marked(page, server) {
  const { features } = await server.fixture("/data/starts.geojson");
  const routeAt = new Map(features.map((start) => [JSON.stringify(start.geometry), start.properties.key]));
  const marks = await page.features(MARKS_SOURCE);
  return [...new Set(marks.map((mark) => routeAt.get(JSON.stringify(mark.geometry))))].sort();
}

/** Have phldetours.fyi publish again, an hour after the fixtures' status, with the route `key`'s detours over. */
async function publishWithout(server, key) {
  const [status, starts, route] = await Promise.all(["status.json", "starts.geojson", `routes/${key}.json`].map((name) => server.fixture(`/data/${name}`)));
  server.answer("/data/status.json", { ...status, generated_at: "2026-12-16T23:11:31Z" });
  server.answer("/data/starts.geojson", { ...starts, features: starts.features.filter((start) => start.properties.key !== key) });
  server.answer(`/data/routes/${key}.json`, { ...route, detours: [] });
}

/** Run one case, and return what went wrong in it, as a list of messages. */
async function problemsIn(run, page, server) {
  const problems = [];
  try {
    await run(page, server);
    await page.settled();
  } catch (error) {
    problems.push(error.message);
  }
  problems.push(...new Set(page.errors), ...server.unexpected.map((path) => `the page asked for ${path}, which the test doesn't serve`));
  await page.reset();
  server.reset();
  return problems;
}

// Exiting closes Firefox and removes its profile (startFirefox()), however the run ends.
for (const [signal, code] of [["SIGHUP", 129], ["SIGINT", 130], ["SIGTERM", 143]]) process.once(signal, () => process.exit(code));
let running = "Firefox's start";
const limit = setTimeout(() => {
  console.error(`FAIL ${running}: it took over ${LIMIT_MS / 1000} s`);
  process.exit(1);
}, LIMIT_MS).unref();

try {
  const server = await startServer();
  const page = await createPage(await startFirefox(server.port), server);
  for (const [name, run] of Object.entries(CASES)) {
    running = name;
    limit.refresh();
    const start = performance.now();
    const problems = await problemsIn(run, page, server);
    if (problems.length === 0) {
      console.log(`ok   ${name} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
    } else {
      process.exitCode = 1;
      for (const problem of problems) console.error(`FAIL ${name}: ${problem}`);
    }
  }
} catch (error) {
  process.exitCode = 1;
  console.error(`FAIL ${running}: ${error.message}`);
}
process.exit();
