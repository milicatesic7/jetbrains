import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, loadProgress, completeIsland, getIslandState, getCompletedCount, resetProgress } from './progress.js';

test('recovers from corrupt storage, enforces order, and preserves results on replay', async () => {
  const entries = new Map([[KEY, '{broken']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  } });
  const first = loadProgress();
  assert.equal(getCompletedCount(first), 1);
  assert.equal(getIslandState('webstorm', first), 'LOCKED');
  assert.equal(getIslandState('future', first), 'COMING_SOON');
  assert.equal(completeIsland('webstorm', {}).completedIslands.length, 0);
  assert.equal(completeIsland('future', {}).completedIslands.length, 0);
  assert.equal(getIslandState('webstorm', completeIsland('pycharm', { score: 5 })), 'AVAILABLE');
  const finished = completeIsland('webstorm', { seconds: 10 });
  assert.equal(getCompletedCount(finished), 3);
  completeIsland('pycharm', { score: 1 });
  const reopened = await import('./progress.js?reopened');
  assert.equal(reopened.loadProgress().passportId, first.passportId);
  assert.equal(reopened.loadProgress().results.pycharm.score, 5);
  assert.deepEqual(reopened.loadProgress().completedIslands, ['pycharm', 'webstorm']);

  entries.set('unrelated', 'keep');
  const reset = resetProgress();
  assert.equal(reset.passportId, first.passportId);
  assert.equal(getCompletedCount(reset), 1);
  assert.deepEqual(reset.results, {});
  assert.equal(getIslandState('pycharm', reset), 'AVAILABLE');
  assert.equal(getIslandState('webstorm', reset), 'LOCKED');
  assert.equal(getIslandState('future', reset), 'COMING_SOON');
  assert.deepEqual(reopened.loadProgress(true), reset);
  assert.equal(entries.get('unrelated'), 'keep');
});

test('unlocks IntelliJ only after WebStorm and records the final result without replacing an existing passport result', async () => {
  const entries = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  } });
  const progress = await import('./progress.js?fourth-island');
  let passport = progress.loadProgress();
  assert.equal(progress.getIslandState('intellij', passport), 'LOCKED');
  passport = progress.completeIsland('pycharm', { score: 9 });
  assert.equal(progress.getIslandState('intellij', passport), 'LOCKED');
  passport = progress.completeIsland('webstorm', { seconds: 20 });
  assert.equal(progress.getIslandState('intellij', passport), 'AVAILABLE');
  passport = progress.completeIsland('intellij', { standings: [{ playerId: 'p1', totalSeconds: 30 }] });
  assert.equal(progress.getIslandState('intellij', passport), 'COMPLETED');
  assert.equal(progress.getCompletedCount(passport), 4);
  assert.equal(passport.results.intellij.standings[0].totalSeconds, 30);
  const replay = progress.completeIsland('intellij', { standings: [] });
  assert.equal(replay.results.intellij.standings[0].totalSeconds, 30);
  assert.deepEqual(replay.completedIslands, ['pycharm', 'webstorm', 'intellij']);
});

test('keeps progress in memory when browser storage throws', async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('blocked'); } });
  const progress = await import('./progress.js?blocked');
  const first = progress.loadProgress();
  progress.completeIsland('pycharm', { score: 5 });
  assert.equal(progress.loadProgress().passportId, first.passportId);
  assert.equal(progress.getCompletedCount(progress.loadProgress()), 2);
});
