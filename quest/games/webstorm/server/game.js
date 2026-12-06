const BLOCK_TEMPLATES = [
  { id: 'header', label: 'Header', type: 'header' },
  { id: 'navigation', label: 'Nav', type: 'navigation' },
  { id: 'hero', label: 'Hero', type: 'hero' },
  { id: 'feature', label: 'Feature', type: 'feature' },
  { id: 'card-one', label: 'Card', type: 'card' },
  { id: 'sidebar', label: 'Sidebar', type: 'sidebar' },
  { id: 'action', label: 'Button', type: 'action' },
  { id: 'card-two', label: 'Card', type: 'card-alt' },
  { id: 'content', label: 'Content', type: 'content' },
  { id: 'footer', label: 'Footer', type: 'footer' },
];

const ROUND_NAMES = ['Component Basics', 'Responsive Grid', 'Full App Deploy'];
export const ROUND_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const ROUND_LAYOUTS = [
  [
    { id: 'header', column: 0, row: 0, columnSpan: 4, rowSpan: 1 },
    { id: 'navigation', column: 0, row: 1, columnSpan: 1, rowSpan: 2 },
    { id: 'hero', column: 1, row: 1, columnSpan: 3, rowSpan: 2 },
    { id: 'footer', column: 0, row: 3, columnSpan: 4, rowSpan: 1 },
  ],
  [
    { id: 'header', column: 0, row: 0, columnSpan: 4, rowSpan: 1 },
    { id: 'navigation', column: 0, row: 1, columnSpan: 1, rowSpan: 3 },
    { id: 'hero', column: 1, row: 1, columnSpan: 3, rowSpan: 1 },
    { id: 'sidebar', column: 1, row: 2, columnSpan: 1, rowSpan: 2 },
    { id: 'feature', column: 2, row: 2, columnSpan: 1, rowSpan: 2 },
    { id: 'footer', column: 3, row: 2, columnSpan: 1, rowSpan: 2 },
  ],
  [
    { id: 'header', column: 0, row: 0, columnSpan: 4, rowSpan: 1 },
    { id: 'hero', column: 0, row: 1, columnSpan: 2, rowSpan: 2 },
    { id: 'sidebar', column: 2, row: 1, columnSpan: 1, rowSpan: 2 },
    { id: 'feature', column: 3, row: 1, columnSpan: 1, rowSpan: 1 },
    { id: 'action', column: 3, row: 2, columnSpan: 1, rowSpan: 1 },
    { id: 'footer', column: 0, row: 3, columnSpan: 2, rowSpan: 1 },
    { id: 'card-one', column: 2, row: 3, columnSpan: 1, rowSpan: 1 },
    { id: 'card-two', column: 3, row: 3, columnSpan: 1, rowSpan: 1 },
  ],
];

function seededRandom(seed) {
  let state = 2166136261;
  for (const character of seed) {
    state ^= character.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }

  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(values, random) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function generateRounds(seed) {
  return ROUND_LAYOUTS.map((layout, roundIndex) => {
    const blocks = shuffled(layout, seededRandom(`${seed}:${roundIndex}`)).map((layoutBlock) => {
      const { id, column, row, columnSpan, rowSpan } = layoutBlock;
      const block = BLOCK_TEMPLATES.find((template) => template.id === id);
      return {
        ...block,
        slot: row * 4 + column,
        columnSpan,
        rowSpan,
      };
    });

    return {
      id: roundIndex + 1,
      name: ROUND_NAMES[roundIndex],
      blocks,
    };
  });
}

export function isCorrectPlacement(round, blockId, slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 16) return false;
  const block = round.blocks.find((roundBlock) => roundBlock.id === blockId);
  if (!block || block.slot !== slot) return false;
  return (slot % 4) + block.columnSpan <= 4
    && Math.floor(slot / 4) + block.rowSpan <= 4;
}

export function isCompleteSolution(round, solution) {
  if (!solution || typeof solution !== 'object' || Array.isArray(solution)) return false;
  const entries = Object.entries(solution);
  if (entries.length !== round.blocks.length) return false;

  return round.blocks.every((block) => solution[block.id] === block.slot)
    && entries.every(([blockId]) => round.blocks.some((block) => block.id === blockId));
}