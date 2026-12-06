import assert from 'node:assert/strict';
import test from 'node:test';
import { generateRounds, isCompleteSolution, isCorrectPlacement } from './game.js';

function assertPageIsTiled(round) {
  const coverage = Array(16).fill(0);
  for (const block of round.blocks) {
    const column = block.slot % 4;
    const row = Math.floor(block.slot / 4);
    assert.ok(Number.isInteger(block.columnSpan) && block.columnSpan > 0);
    assert.ok(Number.isInteger(block.rowSpan) && block.rowSpan > 0);
    assert.ok(column + block.columnSpan <= 4);
    assert.ok(row + block.rowSpan <= 4);
    for (let y = row; y < row + block.rowSpan; y += 1) {
      for (let x = column; x < column + block.columnSpan; x += 1) {
        coverage[y * 4 + x] += 1;
      }
    }
  }
  assert.deepEqual(coverage, Array(16).fill(1), `${round.name} should fill the whole page without gaps or overlaps`);
}

test('generates the three standard round sizes from one deterministic seed', () => {
  const rounds = generateRounds('room-seed');

  assert.deepEqual(rounds.map((round) => round.blocks.length), [4, 6, 8]);
  assert.deepEqual(rounds, generateRounds('room-seed'));
  assert.notDeepEqual(rounds, generateRounds('another-seed'));
  assert.ok(rounds.every((round) => round.blocks.some((block) => block.columnSpan > 1 || block.rowSpan > 1)));
  rounds.forEach(assertPageIsTiled);
});

test('uses increasingly varied block dimensions', () => {
  const dimensions = generateRounds('difficulty-seed').map(({ blocks }) =>
    new Set(blocks.map(({ columnSpan, rowSpan }) => columnSpan + 'x' + rowSpan)).size);
  assert.ok(dimensions[0] < dimensions[1] && dimensions[1] < dimensions[2]);
});

test('validates placements and complete solutions against server layouts', () => {
  const [round] = generateRounds('validation-seed');
  const solution = Object.fromEntries(round.blocks.map((block) => [block.id, block.slot]));
  const first = round.blocks[0];

  assert.equal(isCorrectPlacement(round, first.id, first.slot), true);
  assert.equal(isCorrectPlacement(round, first.id, (first.slot + 1) % 16), false);
  assert.equal(isCorrectPlacement(round, 'unknown-block', first.slot), false);
  assert.equal(isCompleteSolution(round, solution), true);
  assert.equal(isCompleteSolution(round, { ...solution, [first.id]: (first.slot + 1) % 16 }), false);
  assert.equal(isCompleteSolution(round, { ...solution, extra: 0 }), false);
});