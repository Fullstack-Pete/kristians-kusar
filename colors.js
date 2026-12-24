// En fast färg per hästnummer. Färgen följer numret, aldrig placeringen.
export const HORSE_COLORS = [
  '#d81e2c', '#1f6fe0', '#e0a100', '#1f8a3b', '#7b2cbf', '#f0701a', '#00a3a8', '#e83e9c', '#7a4a21', '#16203a',
  '#8bb816', '#6b747d', '#5bb4f0', '#8a0f3c', '#c59bea', '#4f5d12', '#f59a8b', '#0b5d5a', '#3b2fd6', '#6d7fae',
];
const DARK_TEXT = new Set([3, 6, 7, 8, 11, 13, 15, 17, 20]);
export const colorOf = (horse) => HORSE_COLORS[(horse - 1) % HORSE_COLORS.length];
export const textOn = (horse) => (DARK_TEXT.has(horse) ? '#14201c' : '#ffffff');
