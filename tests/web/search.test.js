import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeGroups } from "../../web/lib/routes.js";
import { distanceLabel } from "../../web/lib/nearby.js";
import { CITY_HALL, commonStreets, matchPlaces, matchRoutes, nameParts, placeName, places, PLACE_METRES, queryWords, savedResults, searchView } from "../../web/lib/search.js";
import { stopEntries } from "../../web/lib/stop.js";

const fixture = (path) => JSON.parse(readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8"));
const ROUTES = fixture("detours-routes/20261214T143904Z.json");
const ENTRIES = stopEntries(fixture("detours-stops/20261214T143904Z.geojson"));
const PLACES = places(ENTRIES);
const ERIE_AND_BROAD = [-75.151, 40.0095];

const labels = (query) => matchRoutes(ROUTES, query).map((r) => r.label);
const found = (query, position = CITY_HALL) => matchPlaces(PLACES, query, position).map((f) => [f.name, f.place.stops]);

test("a typed number lists its route, then routes whose number starts with it, then names", () => {
  assert.deepEqual(labels("23"), ["23", "33", "56"]);
  // The 45 runs to "12th-Vine".
  assert.deepEqual(labels("12"), ["12", "120", "123", "124", "125", "126", "127", "128", "129", "45"]);
  assert.deepEqual(labels(" b1 "), ["B1", "B1 OWL"]);
  assert.deepEqual(labels("L1  owl"), ["L1 OWL"]);
});

test("a route's name matches word by word, in any order, without its 'to'", () => {
  assert.deepEqual(labels("hill chestnut"), ["23", "77", "94", "97"]);
  // The 12 ("Columbus-Dock to 50th-Woodland") has no other word starting "t".
  assert.deepEqual(labels("t").slice(0, 8), ["T Bus", "T1", "T2", "T3", "T4", "T5", "3", "4"]);
  assert.ok(!labels("t").includes("12"));
});

test("a route match carries its badge, mode and name; Regional Rail and an empty query find nothing", () => {
  assert.deepEqual(matchRoutes(ROUTES, "G1"), [
    { key: "bus-G1", label: "G1", color: "#FFD700", text_color: "#1A1818", faded: false, mode: "trolley", name: "63rd-Girard to Richmond-Westmorelnd" },
  ]);
  assert.deepEqual(labels("CHW"), []);
  assert.deepEqual(labels("   "), []);
  assert.deepEqual(matchRoutes(ROUTES, null), []);
});

test("what was typed loses its case, punctuation, 'and' and 'at'", () => {
  assert.deepEqual(queryWords("Erie Av. and Broad, at 15th-St"), ["erie", "av", "broad", "15th", "st"]);
  assert.deepEqual(queryWords("and at"), []);
  assert.deepEqual(queryWords(undefined), []);
});

test("a name splits into its streets and what follows them", () => {
  assert.deepEqual(nameParts("Erie Av & Broad St"), { streets: ["Erie Av", "Broad St"], suffix: "" });
  assert.deepEqual(nameParts("Ridge Pk & Butler Pk - 2 (midblock)"), { streets: ["Ridge Pk", "Butler Pk"], suffix: "- 2 (midblock)" });
  assert.deepEqual(nameParts("Arrott St & Griscom St (Arrott Transit Center)"), { streets: ["Arrott St", "Griscom St"], suffix: "(Arrott Transit Center)" });
  assert.deepEqual(nameParts("Holme Av & Willits Rd &"), { streets: ["Holme Av", "Willits Rd"], suffix: "" });
  assert.deepEqual(nameParts("15th St/City Hall - B2"), { streets: ["15th St/City Hall"], suffix: "- B2" });
});

test("stops naming the same streets in either order near each other are one place", () => {
  const place = PLACES.find((p) => p.stops.includes("1343"));
  assert.deepEqual(place, {
    streets: ["Erie Av", "Broad St"],
    stops: ["1343", "21260", "29964", "30285", "32424"],
    routes: ["bus-71", "bus-53", "bus-56", "bus-16", "bus-B1_OWL", "bus-81"],
    position: [-75.1515164, 40.0093474],
    words: ["erie", "av", "broad", "st"],
  });
  assert.deepEqual(
    ["1343", "21260", "29964", "30285", "32424"].map((id) => ENTRIES.get(id).name),
    ["Erie Av & Broad St", "Erie Av & Broad St", "Broad St & Erie Av", "Broad St & Erie Av", "Erie Av & Broad St"],
  );
});

test("a place's streets are in the order most of its stops name them, a tie going to the earlier stop", () => {
  assert.deepEqual(PLACES.find((p) => p.stops.includes("1003")).streets, ["Cheltenham Av", "Oak Lane Rd"]);
  assert.deepEqual(commonStreets(["Oak Lane Rd & Cheltenham Av", null, "Cheltenham Av & Oak Lane Rd - 2", "Cheltenham Av & Oak Lane Rd"]), ["Cheltenham Av", "Oak Lane Rd"]);
  assert.deepEqual(commonStreets(["Oak Lane Rd & Cheltenham Av", "Cheltenham Av & Oak Lane Rd"]), ["Oak Lane Rd", "Cheltenham Av"]);
  assert.deepEqual(commonStreets([null, "(midblock)"]), []);
});

test("however it is typed, the corner is found once, its streets in the typed order", () => {
  const corner = ["1343", "21260", "29964", "30285", "32424"];
  assert.deepEqual(found("broad erie"), [["Broad St & Erie Av", corner]]);
  assert.deepEqual(found("erie and broad"), [["Erie Av & Broad St", corner]]);
  assert.deepEqual(found("Erie Avenue at Broad Street"), [["Erie Av & Broad St", corner]]);
  assert.deepEqual(found("ERIE AVE BROAD"), [["Erie Av & Broad St", corner]]);
});

test("a typo finds nothing", () => {
  assert.deepEqual(found("brod erie"), []);
  assert.deepEqual(found("erie broadway"), []);
});

test("a stop whose name goes on past the streets joins the corner, whose words still find it", () => {
  assert.equal(ENTRIES.get("31307").name, "Broad St & Oregon Av - 2");
  assert.deepEqual(found("oregon broad"), [["Oregon Av & Broad St", ["103", "20959", "20960", "31307", "31308", "98"]]]);
  // Found by its second stop's words, though named for its first.
  assert.equal(ENTRIES.get("1093").name, "Grant Av & James St");
  assert.equal(ENTRIES.get("1102").name, "Grant Av & James St - Torresdale Station");
  assert.deepEqual(found("torresdale station"), [["Grant Av & James St", ["1093", "1102"]]]);
});

test("same-named stops farther apart are separate places, and a place lists every route of its stops", () => {
  // The midblock stop is past PLACE_METRES from the corner's.
  assert.equal(ENTRIES.get("26502").name, "State Rd & Rhawn St (midblock)");
  assert.deepEqual(found("state rhawn"), [
    ["State Rd & Rhawn St", ["26502"]],
    ["State Rd & Rhawn St", ["1016", "1019", "1091"]],
  ]);
  assert.deepEqual(PLACES.find((p) => p.stops.includes("1016")).routes, ["bus-70", "bus-84"]);
  // Two midblocks of one block, about 240 m apart.
  assert.deepEqual(found("brewster 76th"), [
    ["Brewster Av & 76th St", ["24892", "24934"]],
    ["Brewster Av & 76th St", ["30151", "30161"]],
  ]);
});

test("with no location, places are listed nearest City Hall first", () => {
  const listed = (query) => matchPlaces(PLACES, query, null).map((f) => [f.name, f.place.stops[0], Math.round(f.metres), f.fromCityHall]);
  assert.deepEqual(listed("state rhawn"), [
    ["State Rd & Rhawn St", "26502", 14679, true],
    ["State Rd & Rhawn St", "1016", 14895, true],
  ]);
  // Not by name, which would start with a corner miles out.
  assert.deepEqual(listed("broad").slice(0, 3), [
    ["Broad St & S Penn Square", "20414", 119, true],
    ["Broad St & Chestnut St", "15185", 211, true],
    ["Broad St & Arch St", "17261", 217, true],
  ]);
  // Measured from the rider when known.
  assert.deepEqual(
    matchPlaces(PLACES, "state rhawn", [-75.03, 40.03]).map((f) => f.fromCityHall),
    [false, false],
  );
});

test("same-named places in different towns are told apart by their distance from City Hall", () => {
  assert.deepEqual(CITY_HALL, [-75.1636, 39.9525]);
  const listed = matchPlaces(PLACES, "broad main", null).map((f) => [f.name, f.place.stops[0], distanceLabel(f.metres)]);
  assert.deepEqual(listed, [
    ["Broad St & Main St", "20098", "21.0 mi"],
    ["Broad St & Main St", "30957", "23.7 mi"],
    ["Broad St & Main St", "16757", "25.0 mi"],
  ]);
});

test("a place's stops are each within reach of every other, so a street of same-named stops doesn't chain", () => {
  // Three stops 100 m apart along one street: the first two are a place, the third is too far from the first.
  const stop = (stop_id, lon) => [stop_id, { stop_id, name: "Magnolia Av", wheelchair: true, position: [lon, 39.95], routes: ["bus-D2"] }];
  const step = 100 / (111_320 * Math.cos((39.95 * Math.PI) / 180));
  const chain = places(new Map([stop("3", -75.1 + 2 * step), stop("1", -75.1), stop("2", -75.1 + step)]));
  assert.ok(2 * 100 > PLACE_METRES && 100 <= PLACE_METRES);
  assert.deepEqual(
    chain.map((p) => p.stops),
    [["1", "2"], ["3"]],
  );
});

test("a stop with no name or position is no place", () => {
  const listed = places(
    new Map([
      ["1", { stop_id: "1", name: null, wheelchair: null, position: [-75.16, 39.95], routes: [] }],
      ["2", { stop_id: "2", name: "Broad St & Erie Av", wheelchair: null, position: null, routes: [] }],
    ]),
  );
  assert.deepEqual(listed, []);
});

test("a street nothing typed matches keeps its place after those that do", () => {
  const place = { streets: ["Lancaster Av", "Church Rd", "Ardmore Av"] };
  assert.equal(placeName(place, "church"), "Church Rd & Lancaster Av & Ardmore Av");
  assert.equal(placeName(place, "ardmore church"), "Ardmore Av & Church Rd & Lancaster Av");
  assert.equal(placeName(place, "station"), "Lancaster Av & Church Rd & Ardmore Av");
});

const badgeLabels = (view) => view.places.map((p) => p.badges.map((b) => b.label));

test("search lists every route until something is typed, then the routes and places that match", () => {
  assert.deepEqual(searchView(ROUTES, PLACES, " ", CITY_HALL), { typed: false, groups: routeGroups(ROUTES) });
  const typed = searchView(ROUTES, PLACES, "23", CITY_HALL);
  const bare = (view) => ({ ...view, places: view.places.map(({ badges, ...found }) => found) });
  assert.deepEqual(bare(typed), { typed: true, routes: matchRoutes(ROUTES, "23"), places: matchPlaces(PLACES, "23", CITY_HALL), placesLoaded: true });
  assert.deepEqual([typed.routes.length > 0, typed.places.length > 0], [true, true]);
});

test("a place found carries the badges of the routes that stop there, in label order", () => {
  const view = searchView(ROUTES, PLACES, "broad erie", CITY_HALL);
  assert.deepEqual(badgeLabels(view), [["16", "53", "56", "71", "81", "B1 OWL"]]);
  assert.deepEqual(view.places[0].badges[0], { key: "bus-16", label: "16", color: "#1A1818", text_color: "#FFFFFF", faded: false });
  // A route routes.json doesn't list has no badge to show.
  const unlisted = ROUTES.filter((r) => r.key !== "bus-84");
  assert.deepEqual(badgeLabels(searchView(unlisted, PLACES, "rhawn state", CITY_HALL)), [["70"], ["70"]]);
  assert.deepEqual(badgeLabels(searchView(ROUTES, PLACES, "rhawn state", CITY_HALL)), [["70"], ["70", "84"]]);
});

test("before anything is typed, the saved stops and routes are listed in the order saved, but not what SEPTA's data no longer has", () => {
  const entry = (id, name) => ({ id, name });
  const saved = { stops: [entry("99999", "Market St & 9th St"), entry("21260", "Broad & Erie"), entry("16260", null)], routes: [entry("bus-47", "47"), entry("bus-888", "888"), entry("bus-G1", "G1")] };
  const plain = ({ stops, routes }) => ({
    stops: stops.map((s) => [s.stop_id, s.name, s.metres === null ? null : Math.round(s.metres), s.badges.map((b) => b.label).join(" ")]),
    routes: routes.map((r) => r.label),
  });
  assert.deepEqual(plain(savedResults(saved, ROUTES, ENTRIES, ERIE_AND_BROAD)), {
    stops: [["21260", "Erie Av & Broad St", 50, "53 56"], ["16260", "6th St & Venango St", 1068, "47"]],
    routes: ["47", "G1"],
  });
  assert.deepEqual(plain(savedResults(saved, ROUTES, ENTRIES, null)).stops.map((s) => s[2]), [null, null]);
  // While the data loads, all are listed by the names they were saved under.
  assert.deepEqual(plain(savedResults(saved, null, null, ERIE_AND_BROAD)), {
    stops: [["99999", "Market St & 9th St", null, ""], ["21260", "Broad & Erie", null, ""], ["16260", "Unnamed stop", null, ""]],
    routes: ["47", "888", "G1"],
  });
  assert.deepEqual(savedResults(null, ROUTES, ENTRIES, null), { stops: [], routes: [] });
});

test("search lists what has loaded: no routes before routes.json, no places before the stops", () => {
  assert.deepEqual(searchView(null, null, "", null), { typed: false, groups: [] });
  const noRoutes = searchView(null, PLACES, "47", null);
  assert.deepEqual([noRoutes.routes, noRoutes.places.length, noRoutes.placesLoaded], [[], matchPlaces(PLACES, "47", null).length, true]);
  assert.ok(noRoutes.places.every((p) => p.badges.length === 0));
  assert.deepEqual(searchView(ROUTES, null, "47", null), { typed: true, routes: matchRoutes(ROUTES, "47"), places: [], placesLoaded: false });
});
