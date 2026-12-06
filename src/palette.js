// Outfit colour of each district (index 0 is district 1). Shared by the view and the UI.
export const DISTRICT_COLOURS = [
  0xc8102e, 0xff7f0e, 0xffd400, 0x8fe000, 0x1e6b2e, 0x00a6a6,
  0x5ab4ff, 0x1f2f8f, 0x7b3fc4, 0xff5fb0, 0x7a4a1e, 0xf2f2f2,
];

export const districtColour = (district) => DISTRICT_COLOURS[district - 1];
export const districtCss = (district) => '#' + districtColour(district).toString(16).padStart(6, '0');
