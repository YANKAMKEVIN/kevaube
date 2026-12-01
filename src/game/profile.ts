import { SLOTS, slotInfo, type SlotStore } from '../core/save';

/**
 * Profil du joueur, propre à l'appareil et indépendant des parties : ce qu'il a déjà appris.
 * Enveloppe versionnée (`v`) ; les appareils d'avant la 1.2.0 n'ont pas de profil et sont migrés.
 */
export interface Profile {
  v: 1;
  /** Le premier bâtiment a été posé : la main du premier geste ne revient plus. */
  premierGeste: boolean;
}

export const PROFILE_KEY = 'kevaube.profil';
export const PROFILE_VERSION = 1;
const TIP_KEY = 'kevaube.tips';

/**
 * Migration v0 → v1 : avant la 1.2.0, rien ne retenait le premier geste. Un appareil qui garde une
 * partie ou un conseil déjà lu appartient à un joueur qui sait bâtir : on ne lui remontre pas la main.
 */
function migrateV0(store: SlotStore): Profile {
  let veteran = SLOTS.some((s) => slotInfo(store, s) !== null);
  if (!veteran) {
    try {
      const tips: unknown = JSON.parse(store.getItem(TIP_KEY) ?? '[]');
      veteran = Array.isArray(tips) && tips.length > 0;
    } catch {
      veteran = false;
    }
  }
  return { v: PROFILE_VERSION, premierGeste: veteran };
}

export function loadProfile(store: SlotStore): Profile {
  try {
    const raw = store.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Profile> | null;
      // Un profil écrit par une version plus récente garde les champs que l'on connaît.
      if (p && typeof p === 'object' && typeof p.v === 'number' && p.v >= 1) return { v: PROFILE_VERSION, premierGeste: p.premierGeste === true };
    }
  } catch {
    /* profil illisible : on repart des indices laissés sur l'appareil */
  }
  return migrateV0(store);
}

/** Écrit le profil. Faux si le stockage refuse (sans gravité : la main reviendra au pire une fois). */
export function saveProfile(store: SlotStore, p: Profile): boolean {
  try {
    store.setItem(PROFILE_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
