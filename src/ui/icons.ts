/** Pictogrammes vectoriels de la barre d'outils (trait doré, style gravure). */
const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  hammer: svg('<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7l-8 8 3 3 8-8"/><path d="M14 4l2-1 5 5-1 2"/>'),
  road: svg('<path d="M8 3L4 21"/><path d="M16 3l4 18"/><path d="M12 4v3M12 10v3M12 16v4"/>'),
  axe: svg('<path d="M4 20L15 9"/><path d="M13 5c3-2 6-1 7 0 1 3-1 6-4 7l-4-4z"/>'),
  book: svg('<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/>'),
  people: svg('<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M3 20c0-4 2.5-6 5-6s5 2 5 6"/><path d="M14 20c0-3 1.4-5 3-5s4 2 4 5"/>'),
  cart: svg('<path d="M3 14h14l2-6H6"/><circle cx="7" cy="18" r="2"/><circle cx="16" cy="18" r="2"/><path d="M19 8l2-3"/>'),
  scroll: svg('<path d="M7 4h11a2 2 0 0 1 0 4H7z"/><path d="M7 4a2 2 0 0 0 0 4v10a2 2 0 0 0 2 2h9a2 2 0 0 0 0-4H9"/><path d="M11 12h5"/>'),
} as const;
