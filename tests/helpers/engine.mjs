import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Charge les vrais scripts du jeu, dans l'ordre de la page, sans les menus ni le démarrage (interface.js).
const read = names => Promise.all(names.map(async name => [name, await readFile(new URL(`../../src/${name}.js`, import.meta.url), 'utf8')]));
const base = await read(['texts', 'data', 'mechanics', 'visuals', 'atmosphere']);
const engine = await read(['profile', 'storage', 'audio', 'input', 'game']);

export function loadEngine(context, beforeEngine = () => {}) {
  const run = ([name, source]) => vm.runInContext(source, context, { filename: `src/${name}.js` });
  vm.runInContext('globalThis.window = globalThis;', context);
  base.forEach(run);
  beforeEngine(context);
  engine.forEach(run);
  return { Texts: context.AZIZ_TEXTS, Data: context.AZIZ_DATA, Mechanics: context.AZIZ_MECHANICS, Visuals: context.AZIZ_VISUALS, Atmosphere: context.AZIZ_ATMOSPHERE,
    ...context.AZIZ_PROFILE, ...context.AZIZ_STORAGE, ...context.AZIZ_AUDIO, ...context.AZIZ_INPUT, ...context.AZIZ_GAME };
}
