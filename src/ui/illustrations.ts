/**
 * Illustrations peintes facultatives (générées hors ligne, voir art/).
 * Le jeu est complet sans elles : on lit la liste publiée et on n'affiche que ce qui existe.
 */
let available: Set<string> | null = null;

export async function loadIllustrations(base = './illustrations/'): Promise<void> {
  try {
    const res = await fetch(`${base}index.json`, { cache: 'no-cache' });
    const list = res.ok ? ((await res.json()) as unknown) : [];
    available = new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    available = new Set();
  }
}

/** Élément <img> pour une illustration (« chapitre-03 », « victoire »…), ou null si elle n'existe pas. */
export function illustration(id: string, cls = 'illus'): HTMLImageElement | null {
  if (!available) return null;
  const file = [`${id}.webp`, `${id}.jpg`].find((f) => available!.has(f));
  if (!file) return null;
  const img = document.createElement('img');
  img.className = cls;
  img.alt = '';
  img.decoding = 'async';
  img.src = `./illustrations/${file}`;
  return img;
}
