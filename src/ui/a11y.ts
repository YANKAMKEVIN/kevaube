/** Accessibilité : focus clavier des fenêtres et panneaux redessinés pendant la partie. */

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Éléments atteignables avec Tab dans un conteneur, dans l'ordre du document (les éléments masqués sont ignorés). */
export function focusables(root: ParentNode): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(FOCUSABLE)) if (el.getClientRects().length > 0) out.push(el);
  return out;
}

/** Tab et Maj+Tab restent dans le conteneur (fenêtre modale) : le focus boucle du dernier au premier. */
export function trapTab(root: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  const list = focusables(root);
  if (!list.length) {
    e.preventDefault();
    return;
  }
  const first = list[0]!;
  const last = list[list.length - 1]!;
  const active = document.activeElement as HTMLElement | null;
  const inside = !!active && root.contains(active);
  if (e.shiftKey && (!inside || active === first)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (!inside || active === last)) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Redessine un conteneur sans faire perdre le focus clavier : l'élément qui l'avait est retrouvé
 * dans le nouveau contenu (même `data-testid`, sinon même rang parmi les éléments focalisables).
 */
export function rebuildKeepingFocus(root: HTMLElement, rebuild: () => void): void {
  const active = document.activeElement as HTMLElement | null;
  const had = !!active && active !== root && root.contains(active);
  const testid = had ? active!.dataset.testid : undefined;
  const rank = had ? focusables(root).indexOf(active!) : -1;
  rebuild();
  if (!had) return;
  const again = (testid && root.querySelector<HTMLElement>(`[data-testid="${testid}"]`)) || focusables(root)[rank] || focusables(root)[0];
  again?.focus({ preventScroll: true });
}

/** Appuis en cours (souris, doigt, stylet) et l'élément où chacun a commencé. */
const held = new Map<number, EventTarget | null>();
let watching = false;

/** Installe le suivi des appuis (une seule fois). */
export function watchPresses(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('pointerdown', (e) => void held.set(e.pointerId, e.target), true);
  const end = (e: PointerEvent): void => void held.delete(e.pointerId);
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
  // Bouton relâché hors de la fenêtre : on n'en saura rien, on oublie tout.
  window.addEventListener('blur', () => held.clear());
}

/**
 * Un appui est-il tenu dans ce conteneur ? Tant que c'est le cas, on ne le redessine pas :
 * sinon le bouton enfoncé disparaît avant d'être relâché et le clic est perdu.
 */
export function pressingIn(root: HTMLElement): boolean {
  watchPresses();
  for (const t of held.values()) if (t instanceof Node && root.contains(t)) return true;
  return false;
}
