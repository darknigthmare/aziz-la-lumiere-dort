import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './helpers/player.mjs';

for (const difficulty of ['exploration', 'expedition', 'eclipse']) {
  test(`campagne complète jouable au clavier : ${difficulty}`, () => {
    const { game, report } = play(difficulty);
    assert.equal(game.mode, 'ending', `arrêt dans ${game.level.id} : ${JSON.stringify(report)}`);
    assert.equal(report.length, 6);
    assert.equal(game.profile.archives.length, 18);
    assert.equal(game.stats.deaths, 0);
  });
}

test('campagne complète d’un novice : miroirs à l’aveugle, appels tardifs, aucune impasse', () => {
  const { game, report } = play('expedition', { style: 'novice' });
  assert.equal(game.mode, 'ending', `arrêt dans ${game.level.id} : ${JSON.stringify(report)}`);
  assert.ok(game.stats.puzzleErrors > 0);
  assert.notEqual(game.profile.endings[0], 'true_dawn', 'les erreurs changent la fin');
  assert.ok(report.every(chapter => chapter.dark < 60), 'la lampe ne reste jamais vide une minute');
});
