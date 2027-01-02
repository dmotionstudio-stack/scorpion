// Scorpion OS's fonts to pick from (all shipped in the image, under
// os/rootfs/usr/share/fonts, or from Ubuntu): one for titles (window title
// bars, the clock, headings) and one for reading.
export const TITLE_FONTS = ['Chakra Petch', 'Rajdhani', 'Oxanium', 'Orbitron', 'Space Grotesk', 'Exo 2', 'Atkinson Hyperlegible'];
export const BODY_FONTS = ['Inter', 'Exo 2', 'IBM Plex Sans', 'Manrope', 'Space Grotesk', 'Nunito', 'Atkinson Hyperlegible'];

export function cleanFonts(saved) {
  const pick = (v, list) => (list.includes(v) ? v : list[0]);
  return { title: pick(saved?.title, TITLE_FONTS), body: pick(saved?.body, BODY_FONTS) };
}
