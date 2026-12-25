// Mesure l'économie de lumière sur neuf campagnes complètes et écrit docs/ECONOMIE_LUMIERE.md.
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const STYLES = ['prudent', 'novice', 'économe'], NAMES = { exploration: 'Exploration', expedition: 'Expédition', eclipse: 'Éclipse' };
const [difficulty, style] = process.argv.slice(2);
if (difficulty) {
  const { play } = await import('./tests/helpers/player.mjs');
  const { game, report, time } = play(difficulty, { style });
  console.log(JSON.stringify({ difficulty, style, report, time, ending: game.profile.endings[0], trust: game.aziz.trust, corruption: game.aziz.corruption, errors: game.stats.puzzleErrors, deaths: game.stats.deaths, hits: game.stats.hits, burnt: game.stats.rayKills }));
} else {
  const self = fileURLToPath(import.meta.url), runs = [];
  // Trois campagnes à la fois : assez pour finir vite, sans saturer la machine.
  for (const name of Object.keys(NAMES)) runs.push(...await Promise.all(STYLES.map(async item => JSON.parse((await promisify(execFile)(process.execPath, [self, name, item])).stdout))));
  const chapters = runs[0].report.map(item => item.chapter), text = ['# Économie de lumière mesurée', '',
    'Document produit par `node scripts-economy.mjs` : neuf campagnes entières jouées par le joueur automatique, avec les vraies règles et des tirages fixes. Il prouve les marges, pas le plaisir ; une personne prend plus de temps et plus de coups. À relancer après tout changement de règle : aucun test ne compare ce fichier.', '',
    '- **Prudent** : lampe allumée, miroirs lus en Balayage, appels dès 45 % de veille.', '- **Novice** : court, tourne les miroirs à l’aveugle, n’appelle qu’une fois Aziz endormi.', '- **Économe** : éteint la lampe dans le rayon ou loin des menaces.', '',
    '## Campagnes', '', '| Difficulté | Style | Durée | Morts | Coups | Erreurs | Menaces défaites par le rayon | Confiance | Corruption | Fin |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---|'];
  const ENDINGS = { true_dawn: 'L’Aube véritable', guardian: 'Le Gardien', false_light: 'La Fausse lumière', eternal_sleep: 'Le Sommeil éternel' };
  for (const run of runs) text.push(`| ${NAMES[run.difficulty]} | ${run.style} | ${Math.round(run.time / 60)} min | ${run.deaths} | ${run.hits} | ${run.errors} | ${run.burnt} | ${Math.round(run.trust)} | ${Math.round(run.corruption)} | ${ENDINGS[run.ending]} |`);
  for (const [title, key] of [['Huile : réserve la plus basse, en %', 'lowBattery'], ['Veille d’Aziz : niveau le plus bas, en %', 'lowWake'], ['Appels à Aziz', 'calls'], ['Plaques de magnésium brûlées', 'burnt']]) {
    text.push('', `## ${title}`, '', `| Difficulté | Style | ${chapters.map((name, index) => ['I', 'II', 'III', 'IV', 'V', 'VI'][index]).join(' | ')} |`, `|---|---|${'---:|'.repeat(chapters.length)}`);
    for (const run of runs) text.push(`| ${NAMES[run.difficulty]} | ${run.style} | ${run.report.map(item => item[key]).join(' | ')} |`);
  }
  text.push('', '## Règles réglées depuis ces mesures', '',
    '- Lampe : 0,36 % d’huile par seconde au lieu de 0,44. Avant, un joueur prudent passait une à trois minutes sans huile au Trône, en Expédition comme en Éclipse.',
    '- Appel : il coûte de 0,2 à 2 points de confiance selon le repos d’Aziz ; sous 28 % de veille, il en rapporte 0,9. Avant, le prix fixe était de 0,35.',
    '- Signal en rythme et réveil à temps : leur gain diminue quand la confiance monte. Avant, elle finissait entre 89 et 100, quoi qu’on fasse.',
    '- Magnésium : il réveille aussi Aziz et, tiré dans le rayon, frappe tout ce que le rayon touche. Avant, les plaques s’accumulaient sans servir jusqu’au Trône.', '');
  await writeFile(new URL('docs/ECONOMIE_LUMIERE.md', import.meta.url), text.join('\n'));
}
