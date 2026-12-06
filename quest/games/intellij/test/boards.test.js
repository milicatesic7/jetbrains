const test = require('node:test');
const assert = require('node:assert/strict');
const { createBoards } = require('../game');

test('seeded normal boards are shared and have the specified dimensions and tile counts', () => {
  const first = createBoards('shared-room-seed');
  const second = createBoards('shared-room-seed');
  assert.deepEqual(first, second);
  assert.deepEqual(first.map(({ columns, rows, tiles }) => [columns, rows, tiles.length]), [
    [4, 4, 16],
    [4, 5, 20],
    [5, 5, 25],
  ]);

  first.forEach((board, index) => {
    const duplicates = board.tiles.filter((tile) => tile.kind === 'duplicate');
    const unused = board.tiles.filter((tile) => tile.kind === 'unused');
    const anchors = board.tiles.filter((tile) => tile.kind === 'anchor');
    assert.equal(duplicates.length, (index + 3) * 2);
    assert.equal(unused.length, index === 2 ? 5 : 4);
    assert.equal(anchors.length, board.tiles.length - duplicates.length - unused.length);
    const pairCounts = new Map();
    duplicates.forEach((tile) => pairCounts.set(tile.pairId, (pairCounts.get(tile.pairId) || 0) + 1));
    assert.ok(Array.from(pairCounts.values()).every((count) => count === 2));
  });
});

test('fast mode uses three 3 by 3 boards with two duplicate pairs per round', () => {
  const boards = createBoards('fast-seed', true);
  assert.deepEqual(boards.map(({ columns, rows, tiles }) => [columns, rows, tiles.length]), [
    [3, 3, 9],
    [3, 3, 9],
    [3, 3, 9],
  ]);
  for (const board of boards) {
    assert.equal(board.tiles.filter((tile) => tile.kind === 'duplicate').length, 4);
    assert.equal(board.tiles.filter((tile) => tile.kind === 'unused').length, 2);
    assert.equal(board.tiles.filter((tile) => tile.kind === 'anchor').length, 3);
  }
});