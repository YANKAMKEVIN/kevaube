/** Types du contrôle des fichiers embarqués (www-check.mjs). */
export function htmlRefs(html: string): string[];
export function cssRefs(css: string): string[];
export function jsRefs(js: string): string[];
export function checkWww(root: string): string[];
