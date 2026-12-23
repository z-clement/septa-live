import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { listedOnce, routeBadge, routeGroups, sinksInDark } from "../../web/lib/routes.js";

const ROUTES = JSON.parse(
  readFileSync(new URL("../fixtures/detours-routes/20261214T034112Z.json", import.meta.url), "utf8"),
);

const labels = (groups) => groups.map(({ mode, name, routes }) => [mode, name, routes.map((r) => r.label)]);

const route = (key, mode, short_name, color = "#1A1818", text_color = "#FFFFFF") => ({
  key,
  feed: "bus",
  route_id: key.slice(4),
  short_name,
  mode,
  color,
  text_color,
});

test("the real routes group by mode, in number order, with Regional Rail left off", () => {
  const groups = routeGroups(ROUTES);
  assert.deepEqual(labels(groups), [
    ["metro", "Metro", ["B1", "B2", "B3", "L1", "M1"]],
    ["trolley", "Trolley", ["D1", "D2", "G1", "T1", "T2", "T3", "T4", "T5"]],
    ["trackless", "Trackless trolley", ["59", "66", "75"]],
    ["bus", "Bus", [
      "1", "2", "3", "4", "5", "6", "7", "8", "9", "12", "14", "16", "17", "18", "19", "20", "21", "22", "23",
      "24", "25", "26", "27", "28", "29", "30", "31", "32", "33", "37", "38", "39", "40", "41", "42", "43",
      "44", "45", "46", "47", "48", "49", "50", "51", "52", "53", "54", "55", "56", "57", "58", "60", "61",
      "63", "64", "65", "67", "68", "70", "71", "72", "73", "76", "77", "79", "81", "82", "84", "88", "90",
      "92", "93", "94", "95", "96", "97", "98", "99", "103", "104", "105", "107", "108", "109", "110", "111",
      "112", "113", "114", "115", "117", "118", "119", "120", "123", "124", "125", "126", "127", "128", "129",
      "130", "131", "132", "133", "135", "139", "150", "201", "204", "206", "310", "409", "411", "415", "426",
      "428", "433", "438", "439", "441", "442", "445", "446", "447", "448", "450", "452", "461", "462", "475",
      "476", "477", "478", "484", "490", "492", "495", "B1 OWL", "BLVDDIR", "D1 Bus", "D2 Bus", "FOX Bus",
      "K", "L1 OWL", "LUCYGO", "LUCYGR", "M1 Bus", "MANN", "NOR Bus", "T Bus", "WTR Bus",
    ]],
  ]);
  assert.deepEqual(groups[1].routes[2], { key: "bus-G1", label: "G1", color: "#FFD700", text_color: "#1A1818", faded: false });
  // A shuttle bus keeps its rail line's colour, among the buses, faded since it has no line to draw.
  assert.deepEqual(groups[3].routes.find((r) => r.key === "bus-D1_BUS"), {
    key: "bus-D1_BUS",
    label: "D1 Bus",
    color: "#DC2E6B",
    text_color: "#FFFFFF",
    faded: true,
  });
  assert.deepEqual(
    groups.flatMap((g) => g.routes).filter((r) => r.faded).map((r) => r.label),
    ["D1 Bus", "D2 Bus", "MANN", "NOR Bus", "T Bus", "WTR Bus"],
  );
});

test("of SEPTA's route colours, only its near-black and the Boulevard's navy sink into dark mode's sheet", () => {
  const colors = [...new Set(ROUTES.map((r) => r.color))].sort();
  assert.deepEqual(colors, ["#003E53", "#0097D6", "#00A239", "#1A1818", "#4F758B", "#5A960A", "#5F249F", "#DC2E6B", "#ECAF3B", "#EF3340", "#F26100", "#FFD700"]);
  assert.deepEqual(colors.filter(sinksInDark), ["#003E53", "#1A1818"]);
});

test("only a route that says it has no shapes is faded", () => {
  const groups = routeGroups([
    { ...route("bus-1", "bus", "1"), has_shapes: true },
    { ...route("bus-2", "bus", "2"), has_shapes: false },
    route("bus-3", "bus", "3"),
    { ...route("bus-4", "bus", "4"), has_shapes: "false" },
  ]);
  assert.deepEqual(groups[0].routes.map((r) => [r.label, r.faded]), [["1", false], ["2", true], ["3", false], ["4", false]]);
});

test("numbers sort by value, before names, and a group with no routes is left out", () => {
  const groups = routeGroups([
    route("bus-K", "bus", "K"),
    route("bus-124", "bus", "124"),
    route("bus-9", "bus", "9"),
    route("bus-B10", "metro", "B10"),
    route("bus-B2", "metro", "B2"),
    route("bus-12", "bus", "12"),
  ]);
  assert.deepEqual(labels(groups), [
    ["metro", "Metro", ["B2", "B10"]],
    ["bus", "Bus", ["9", "12", "124", "K"]],
  ]);
});

test("a route with no label, a key listed twice, or another mode is left off", () => {
  const groups = routeGroups([
    route("bus-21", "bus", "21"),
    route("bus-33", "bus", ""),
    route("bus-40", "bus", "  "),
    { ...route("bus-42", "bus", "42"), short_name: null },
    route("bus-47", "bus", "47"),
    route("bus-47", "bus", "47"),
    route("bus-52", "ferry", "52"),
    { ...route("rail-AIR", "rail", "AIR"), feed: "rail" },
    { ...route("bus-56", "bus", "56"), key: undefined },
  ]);
  assert.deepEqual(labels(groups), [["bus", "Bus", ["21"]]]);
});

test("a route whose colours can't be read keeps its label, with neither colour", () => {
  const groups = routeGroups([
    route("bus-3", "bus", "3", "EF3340"),
    route("bus-4", "bus", "4", "#1A1818", null),
    route("bus-5", "bus", "5", "#EF3340", "#FFFFFF"),
  ]);
  assert.deepEqual(groups[0].routes, [
    { key: "bus-3", label: "3", color: null, text_color: null, faded: false },
    { key: "bus-4", label: "4", color: null, text_color: null, faded: false },
    { key: "bus-5", label: "5", color: "#EF3340", text_color: "#FFFFFF", faded: false },
  ]);
});

test("routeBadge reads one entry, and has nothing for one with no label", () => {
  const entry = ROUTES.find((r) => r.key === "bus-47");
  assert.deepEqual(routeBadge(entry), { key: "bus-47", label: "47", color: "#EF3340", text_color: "#FFFFFF", faded: false });
  assert.equal(routeBadge({ ...entry, short_name: " " }), null);
});

test("listedOnce keeps the routes whose key is a string listed once, in order", () => {
  const a = route("bus-1", "bus", "1");
  const b = route("bus-2", "bus", "2");
  const c = route("bus-3", "bus", "3");
  assert.deepEqual(listedOnce([c, a, b, a, { ...b, key: 7 }]), [c, b]);
});
