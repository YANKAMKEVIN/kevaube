import { describe, expect, it } from 'vitest';
import { Bot } from '../src/core/bot';
import { MIGRATIONS, SaveError, checksum, deleteSlot, deserialize, loadFromSlot, migrate, saveToSlot, serialize, slotInfo } from '../src/core/save';
import { SAVE_VERSION, step } from '../src/core/sim';
import { memStore, runDays, world } from './helpers';

describe('sauvegarde', () => {
  it('aller-retour sans perte', () => {
    const w = world({ seed: 12 });
    runDays(w, 8, new Bot());
    const raw = serialize(w, 0);
    const back = deserialize(raw);
    expect(serialize(back, 0)).toBe(raw);
    expect(back.s.colonists.length).toBe(w.s.colonists.length);
    expect(back.occ.some((v) => v > 0)).toBe(true);
  });

  it('la partie reprend à l’identique après un chargement', () => {
    const a = world({ seed: 3 });
    runDays(a, 5, new Bot());
    const b = deserialize(serialize(a, 0));
    const ba = new Bot();
    const bb = new Bot();
    for (let i = 0; i < 3000; i++) {
      ba.think(a);
      step(a);
      bb.think(b);
      step(b);
    }
    expect(serialize(b, 0)).toBe(serialize(a, 0));
  });

  it('détecte une corruption par la somme de contrôle', () => {
    const raw = serialize(world(), 0);
    const bad = raw.replace('"villageName":"Test"', '"villageName":"Tost"');
    expect(() => deserialize(bad)).toThrow(SaveError);
  });

  it('refuse un fichier étranger, tronqué ou d’une version future', () => {
    expect(() => deserialize('pas du json')).toThrow(SaveError);
    expect(() => deserialize('{"app":"autre","data":{}}')).toThrow(SaveError);
    const raw = serialize(world(), 0);
    expect(() => deserialize(raw.slice(0, raw.length / 2))).toThrow(SaveError);
    const env = JSON.parse(raw);
    env.v = SAVE_VERSION + 1;
    expect(() => deserialize(JSON.stringify(env))).toThrow(/récente/);
  });

  it('migre une sauvegarde v1', () => {
    const w = world();
    w.s.wolves.push({ id: 999, x: 1, y: 1, hp: 3, path: [], target: 0, flee: 0, until: 0 });
    const env = JSON.parse(serialize(w, 0));
    const d = env.data;
    delete d.reserveBuilders;
    delete d.priority;
    delete d.knowledgeBank;
    delete d.snow;
    delete d.wolves[0].until;
    delete d.unreach;
    env.v = 1;
    env.sum = checksum(JSON.stringify(d));
    const back = deserialize(JSON.stringify(env));
    expect(back.s.version).toBe(SAVE_VERSION);
    expect(back.s.reserveBuilders).toBe(2);
    expect(back.s.snow).toBe(0);
    expect(back.s.wolves[0]!.until).toBeGreaterThan(0);
    expect(back.s.unreach).toEqual([]);
  });

  it('chaque version a sa migration', () => {
    for (let v = 1; v < SAVE_VERSION; v++) expect(MIGRATIONS[v]).toBeTypeOf('function');
    expect(() => migrate({}, 0)).toThrow(SaveError);
  });

  it('nettoie les données incohérentes', () => {
    const w = world();
    const env = JSON.parse(serialize(w, 0));
    env.data.stock.wood = -50;
    env.data.stock.stone = 'beaucoup';
    env.data.buildings.push({ type: 'licorne', x: 1, y: 1 });
    env.data.research.done.push('magie');
    env.sum = checksum(JSON.stringify(env.data));
    const back = deserialize(JSON.stringify(env));
    expect(back.s.stock.wood).toBe(0);
    expect(back.s.stock.stone).toBe(0);
    expect(back.s.buildings.every((b) => b.type !== ('licorne' as never))).toBe(true);
    expect(back.s.research.done).not.toContain('magie');
  });
});

describe('emplacements', () => {
  it('écrit, décrit, charge et efface', () => {
    const st = memStore();
    const w = world({ villageName: 'Brumeval' });
    saveToSlot(st, '1', w);
    expect(slotInfo(st, '1')!.village).toBe('Brumeval');
    expect(loadFromSlot(st, '1')!.world.s.villageName).toBe('Brumeval');
    deleteSlot(st, '1');
    expect(loadFromSlot(st, '1')).toBeNull();
    expect(slotInfo(st, '1')).toBeNull();
  });

  it('bascule sur la copie de secours si la sauvegarde est abîmée', () => {
    const st = memStore();
    const w = world({ villageName: 'Premier' });
    saveToSlot(st, 'auto', w);
    w.s.villageName = 'Second';
    saveToSlot(st, 'auto', w);
    st.setItem('kevaube.save.auto', '{"app":"kevaube"... coupé');
    const res = loadFromSlot(st, 'auto')!;
    expect(res.fromBackup).toBe(true);
    expect(res.world.s.villageName).toBe('Premier');
  });

  it('renvoie null quand tout est illisible', () => {
    const st = memStore();
    st.setItem('kevaube.save.2', 'x');
    st.setItem('kevaube.save.2.bak', 'y');
    expect(loadFromSlot(st, '2')).toBeNull();
    st.setItem('kevaube.save.2.meta', '{oups');
    expect(slotInfo(st, '2')).toBeNull();
  });
});
