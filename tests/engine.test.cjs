'use strict';

const assert = require('assert');
const Engine = require('../src/engine.js');
const AI = require('../src/ai.js');

const {
  EMPTY,
  WHITE,
  BLACK,
  NODES,
  ADJACENCY,
  MILLS,
  NODE_MILLS,
  EDGES,
  createInitialState,
  getPlayerPhase,
  getCapturableNodes,
  getDestinationsForPiece,
  getLegalActions,
  applyAction,
  applyTurnMove
} = Engine;

let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('Running Mühle Engine & AI Tests...\n');

test('Board topology: 24 nodes, 16 mills, symmetric adjacency, 32 undirected edges', () => {
  assert.strictEqual(NODES.length, 24);
  assert.strictEqual(MILLS.length, 16);
  assert.strictEqual(EDGES.length, 32);

  for (let i = 0; i < 24; i++) {
    assert.strictEqual(NODES[i].id, i);
    assert.strictEqual(NODE_MILLS[i].length, 2, `Node ${i} should belong to exactly 2 mills`);
    for (const neighbor of ADJACENCY[i]) {
      assert.ok(
        ADJACENCY[neighbor].includes(i),
        `Adjacency must be symmetric between ${i} and ${neighbor}`
      );
    }
  }
});

test('Placing phase: alternating turns, decrementing unplaced, incrementing onBoard', () => {
  let st = createInitialState();
  assert.strictEqual(st.turn, WHITE);
  assert.strictEqual(getPlayerPhase(st, WHITE), 'placing');

  st = applyAction(st, { type: 'place', to: 9 }); // White d6
  assert.strictEqual(st.turn, BLACK);
  assert.strictEqual(st.unplaced[WHITE], 8);
  assert.strictEqual(st.onBoard[WHITE], 1);
  assert.strictEqual(st.board[9], WHITE);

  assert.throws(() => applyAction(st, { type: 'place', to: 9 }), /not empty/);
});

test('Forming a mill triggers pendingCapture and protects pieces inside opponent mills', () => {
  let st = createInitialState();
  // White forms outer top mill [0, 1, 2]; Black forms middle bottom mill [12, 13, 14] + loose piece at 11
  st = applyAction(st, { type: 'place', to: 0 });  // W
  st = applyAction(st, { type: 'place', to: 12 }); // B
  st = applyAction(st, { type: 'place', to: 1 });  // W
  st = applyAction(st, { type: 'place', to: 13 }); // B
  st = applyAction(st, { type: 'place', to: 8 });  // W
  st = applyAction(st, { type: 'place', to: 14 }); // B completes mill [12,13,14]!

  assert.strictEqual(st.pendingCapture, true);
  assert.strictEqual(st.turn, BLACK);
  // Black captures White's piece at 8
  st = applyAction(st, { type: 'capture', target: 8 });
  assert.strictEqual(st.pendingCapture, false);
  assert.strictEqual(st.board[8], EMPTY);
  assert.strictEqual(st.captured[BLACK], 1);

  // White places at 9, Black places loose stone at 11
  st = applyAction(st, { type: 'place', to: 9 });  // W
  st = applyAction(st, { type: 'place', to: 11 }); // B (loose stone outside mill)

  // White completes mill [0,1,2]
  st = applyAction(st, { type: 'place', to: 2 });  // W
  assert.strictEqual(st.pendingCapture, true);

  const capturable = getCapturableNodes(st, WHITE);
  assert.deepStrictEqual(capturable, [11], 'Only non-mill piece (11) should be capturable');
  assert.throws(() => applyAction(st, { type: 'capture', target: 12 }), /not a legal capture/);

  st = applyAction(st, { type: 'capture', target: 11 });
  assert.strictEqual(st.board[11], EMPTY);
  assert.strictEqual(st.turn, BLACK);
});

test('All-in-mill capture exception: may capture from opponent mill if all opponent pieces are in mills', () => {
  let st = createInitialState();
  st.board[0] = WHITE;
  st.board[1] = WHITE;
  st.board[12] = BLACK;
  st.board[13] = BLACK;
  st.board[14] = BLACK;
  st.onBoard[WHITE] = 2;
  st.onBoard[BLACK] = 3;
  st.unplaced[WHITE] = 4;
  st.unplaced[BLACK] = 4;

  st = applyAction(st, { type: 'place', to: 2 }); // White completes [0,1,2]
  assert.strictEqual(st.pendingCapture, true);
  const capturable = getCapturableNodes(st, WHITE).sort((a, b) => a - b);
  assert.deepStrictEqual(capturable, [12, 13, 14]);
});

test('Moving and Flying phases respect adjacency and 3-piece flying rule', () => {
  let st = createInitialState({ flyingEnabled: true });
  st.unplaced[WHITE] = 0;
  st.unplaced[BLACK] = 0;
  st.board[0] = WHITE;
  st.board[2] = WHITE;
  st.board[4] = WHITE;
  st.board[6] = WHITE;
  st.board[16] = BLACK;
  st.board[18] = BLACK;
  st.board[20] = BLACK;
  st.onBoard[WHITE] = 4;
  st.onBoard[BLACK] = 3;

  assert.strictEqual(getPlayerPhase(st, WHITE), 'moving');
  assert.strictEqual(getPlayerPhase(st, BLACK), 'flying');

  // White has 4 pieces -> adjacent only
  assert.deepStrictEqual(getDestinationsForPiece(st, 0).sort((a, b) => a - b), [1, 7]);
  assert.throws(() => applyAction(st, { type: 'move', from: 0, to: 9 }), /non-adjacent/);

  st = applyAction(st, { type: 'move', from: 0, to: 1 });
  assert.strictEqual(st.turn, BLACK);

  // Black has 3 pieces -> can fly to any of the 17 empty nodes
  const blackDests = getDestinationsForPiece(st, 16);
  assert.strictEqual(blackDests.length, 17);
  st = applyAction(st, { type: 'move', from: 16, to: 10 });
  assert.strictEqual(st.board[10], BLACK);
  assert.strictEqual(st.lastAction.flying, true);
});

test('Win by reducing opponent to 2 pieces', () => {
  let st = createInitialState({ flyingEnabled: true });
  st.unplaced[WHITE] = 0;
  st.unplaced[BLACK] = 0;
  st.board[0] = WHITE;
  st.board[1] = WHITE;
  st.board[3] = WHITE;
  st.board[8] = WHITE;
  st.board[16] = BLACK;
  st.board[18] = BLACK;
  st.board[20] = BLACK;
  st.onBoard[WHITE] = 4;
  st.onBoard[BLACK] = 3;

  // White slides 3 -> 2 forming mill [0,1,2]
  st = applyAction(st, { type: 'move', from: 3, to: 2 });
  assert.strictEqual(st.pendingCapture, true);
  st = applyAction(st, { type: 'capture', target: 16 });

  assert.strictEqual(st.winner, WHITE);
  assert.strictEqual(st.winReason, 'pieces');
});

test('Win by completely blocking opponent (no legal moves)', () => {
  let st = createInitialState({ flyingEnabled: false });
  st.unplaced[WHITE] = 0;
  st.unplaced[BLACK] = 0;
  // Trap Black at corners 0, 2, 4, 6 surrounded by White
  st.board[0] = BLACK;
  st.board[2] = BLACK;
  st.board[4] = BLACK;
  st.board[6] = BLACK;

  st.board[1] = WHITE;
  st.board[3] = WHITE;
  st.board[5] = WHITE;
  st.board[15] = WHITE; // will slide 15 -> 7 to seal Black completely!
  st.onBoard[BLACK] = 4;
  st.onBoard[WHITE] = 4;

  st = applyAction(st, { type: 'move', from: 15, to: 7 });
  assert.strictEqual(st.winner, WHITE);
  assert.strictEqual(st.winReason, 'blocked');
});

test('Threefold repetition triggers a draw', () => {
  let st = createInitialState({ flyingEnabled: true });
  st.unplaced[WHITE] = 0;
  st.unplaced[BLACK] = 0;
  st.board[0] = WHITE;
  st.board[2] = WHITE;
  st.board[4] = WHITE;
  st.board[6] = WHITE;
  st.board[16] = BLACK;
  st.board[18] = BLACK;
  st.board[20] = BLACK;
  st.board[22] = BLACK;
  st.onBoard[WHITE] = 4;
  st.onBoard[BLACK] = 4;
  st.positionCounts = { [Engine.positionKey(st)]: 1 };

  // Repeat 0<->1 and 16<->17 back and forth
  for (let cycle = 0; cycle < 2; cycle++) {
    st = applyAction(st, { type: 'move', from: 0, to: 1 });
    st = applyAction(st, { type: 'move', from: 16, to: 17 });
    st = applyAction(st, { type: 'move', from: 1, to: 0 });
    st = applyAction(st, { type: 'move', from: 17, to: 16 });
  }
  assert.strictEqual(st.winner, 'draw');
  assert.strictEqual(st.winReason, 'repetition');
});

test('AI takes immediate winning mill & plays full legal self-play match cleanly', () => {
  // 1. Tactical check: AI completes immediate mill and captures
  let tact = createInitialState();
  tact.board[0] = WHITE;
  tact.board[1] = WHITE;
  tact.board[8] = BLACK;
  tact.board[9] = BLACK;
  tact.onBoard[WHITE] = 2;
  tact.onBoard[BLACK] = 2;
  tact.unplaced[WHITE] = 7;
  tact.unplaced[BLACK] = 7;
  tact.turn = WHITE;

  const choice = AI.chooseMove(tact, 'hard');
  assert.ok(choice && choice.move, 'AI must return a move');
  assert.strictEqual(choice.move.to, 2, 'AI should complete immediate mill at node 2');
  assert.ok(choice.move.capture === 8 || choice.move.capture === 9);

  // 2. Full AI vs AI game (up to 60 turns) to ensure zero crashes or illegal moves
  let st = createInitialState({ flyingEnabled: true });
  let turns = 0;
  while (st.winner === null && turns < 60) {
    const res = AI.chooseMove(st, turns < 20 ? 'easy' : 'medium');
    assert.ok(res && res.move, `AI returned null on turn ${turns}`);
    st = applyTurnMove(st, res.move);
    assert.strictEqual(st.pendingCapture, false);
    turns++;
  }
  assert.ok(turns > 0);
  // Sanity check invariant: total pieces on board + unplaced + opponent captured === 9
  assert.strictEqual(st.onBoard[WHITE] + st.unplaced[WHITE] + st.captured[BLACK], 9);
  assert.strictEqual(st.onBoard[BLACK] + st.unplaced[BLACK] + st.captured[WHITE], 9);
});

console.log(`\nCompleted: ${passed} tests passed.`);
