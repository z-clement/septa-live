// septa-live's colours, light and dark (docs/design.md, "Foundations").

/** Detours and closures, in both themes; no route uses it. */
export const DETOUR = "#D500F9";

export const THEMES = {
  light: {
    dark: false,
    land: "#F3EEE3", building: "#EBE4D6", park: "#D2E1BB", water: "#A6CAE6", civic: "#F0E7D3", industrial: "#ECE6DB",
    roadFill: "#FFFFFF", roadCasing: "#DED5C3", rail: "#B7AD9A", mapLabel: "#7C7261", halo: "#F3EEE3",
    network: "rgba(70,60,45,0.3)", stopFill: "#FFFFFF", stopStroke: "#3A342C",
    ink: "#201E1C", secondary: "#6A6661", hairline: "#E4E1DB", sheet: "#FDFCFA",
    plateOutline: "#FFFFFF", noTrip: "#A5A29C", mapKeyStroke: "#FFFFFF",
    field: "#FDFCFA", fieldText: "#757068", fieldStroke: "#D7D3CA", closureInk: "#201E1C",
    accent: "#1E6A5A", onAccent: "#FFFFFF", accentText: "#1E6A5A", tint: "#E3EEE9", youHalo: "rgba(30,106,90,0.14)",
  },
  dark: {
    dark: true,
    land: "#171614", building: "#1D1C19", park: "#18201A", water: "#121C22", civic: "#1A1916", industrial: "#191815",
    roadFill: "#2B2925", roadCasing: "#171614", rail: "#3A3732", mapLabel: "#948E84", halo: "#171614",
    network: "rgba(240,234,222,0.22)", stopFill: "#171614", stopStroke: "#D8D2C6",
    ink: "#F1ECE2", secondary: "#A39D92", hairline: "#2A2824", sheet: "#11100E",
    plateOutline: "#E9E3D8", noTrip: "#5E5A52", mapKeyStroke: "#E9E3D8",
    field: "#1F1E1B", fieldText: "#A39D92", fieldStroke: "#2E2C28", closureInk: "#11100E",
    accent: "#2F8571", onAccent: "#FFFFFF", accentText: "#7CC7B2", tint: "#1A2824", youHalo: "rgba(124,199,178,0.16)",
  },
};
