// Dessine docs/RESEAUX_LUMINEUX.md à partir des plans et des règles du jeu.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

export async function network() {
  const context = vm.createContext({});
  vm.runInContext('globalThis.window = globalThis;', context);
  for (const name of ['data', 'mechanics', 'atmosphere']) vm.runInContext(await readFile(new URL(`src/${name}.js`, import.meta.url), 'utf8'), context);
  const { AZIZ_DATA: Data, AZIZ_MECHANICS: Mechanics, AZIZ_ATMOSPHERE: Atmosphere } = context;
  const text = ['# Réseaux lumineux des six chapitres', '',
    'Document produit par `node scripts-network.mjs`. Contient la solution des énigmes.', '',
    '`#` mur · `O` colonne ou décor · `~` bassin · `@` départ · `S` voûte ouverte, source du rayon · `·` rayon · `V` herse d’ombre · chiffres : mécanismes dans l’ordre du rayon · `X` sortie · `!` menace', ''];
  for (const level of Data.CHAPTERS) {
    const hole = Atmosphere.createRoof(level).holes[0], source = { x: Math.floor(hole.x) + .5, y: Math.floor(hole.y) + .5 };
    const { chain, legs } = Mechanics.planBeam(level, source);
    const map = level.grid.map((row, y) => [...row].map((cell, x) => cell === 1 ? '#' : cell ? 'O' : level.water[y][x] ? '~' : ' '));
    const put = (point, mark) => { map[Math.floor(point.y)][Math.floor(point.x)] = mark; };
    const crosses = (leg, point) => leg.some((end, index) => index && Mechanics.segmentDistance(point.x, point.y, leg[index - 1], end) < .3);
    for (const leg of legs) leg.slice(1).forEach((to, index) => {
      const from = leg[index], length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      for (let at = 0; at <= length; at++) put({ x: from.x + (to.x - from.x) * at / length, y: from.y + (to.y - from.y) * at / length }, '·');
    });
    const steps = chain.map(id => level.objects.find(object => object.id === id));
    for (const enemy of level.enemies) put(enemy, '!');
    for (const gate of level.gates) put(gate, 'V');
    put(source, 'S'); put(level.start, '@'); put(level.exit, 'X');
    steps.forEach((object, index) => put(object, String(index + 1)));
    text.push(`## ${level.title}`, '', '```text', ...map.map(row => row.join('')), '```', '');
    steps.forEach((object, index) => text.push(`${index + 1}. ${object.label}`));
    text.push('', ...level.gates.map(gate => {
      const step = legs.findIndex(leg => crosses(leg, gate));
      return `- Herse en ${Math.floor(gate.x)}, ${Math.floor(gate.y)} : s’ouvre après ${steps[step - 1].label}.`;
    }), '');
  }
  return text.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await writeFile(new URL('docs/RESEAUX_LUMINEUX.md', import.meta.url), await network());
