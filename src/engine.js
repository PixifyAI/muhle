/* ==========================================================================
   Mühle (Nine Men's Morris) — Core Rules Engine
   Pure, deterministic state machine usable in both browser and Node.js.
   ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MuhleEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EMPTY = 0;
  const WHITE = 1;
  const BLACK = 2;

  const PIECES_PER_PLAYER = 9;
  const DRAW_HALF_MOVE_LIMIT = 100; // 50 full moves without a capture (after placing)

  /**
   * 24 intersections arranged in 3 concentric rings (Outer=0, Middle=1, Inner=2),
   * 8 nodes clockwise per ring starting from top-left.
   * Grid coordinates x,y are in 0..6 (6x6 grid with 7 lines).
   */
  const NODES = [
    // Ring 0 (Outer)
    { id: 0, ring: 0, pos: 0, x: 0, y: 0, label: 'a7' },
    { id: 1, ring: 0, pos: 1, x: 3, y: 0, label: 'd7' },
    { id: 2, ring: 0, pos: 2, x: 6, y: 0, label: 'g7' },
    { id: 3, ring: 0, pos: 3, x: 6, y: 3, label: 'g4' },
    { id: 4, ring: 0, pos: 4, x: 6, y: 6, label: 'g1' },
    { id: 5, ring: 0, pos: 5, x: 3, y: 6, label: 'd1' },
    { id: 6, ring: 0, pos: 6, x: 0, y: 6, label: 'a1' },
    { id: 7, ring: 0, pos: 7, x: 0, y: 3, label: 'a4' },

    // Ring 1 (Middle)
    { id: 8, ring: 1, pos: 0, x: 1, y: 1, label: 'b6' },
    { id: 9, ring: 1, pos: 1, x: 3, y: 1, label: 'd6' },
    { id: 10, ring: 1, pos: 2, x: 5, y: 1, label: 'f6' },
    { id: 11, ring: 1, pos: 3, x: 5, y: 3, label: 'f4' },
    { id: 12, ring: 1, pos: 4, x: 5, y: 5, label: 'f2' },
    { id: 13, ring: 1, pos: 5, x: 3, y: 5, label: 'd2' },
    { id: 14, ring: 1, pos: 6, x: 1, y: 5, label: 'b2' },
    { id: 15, ring: 1, pos: 7, x: 1, y: 3, label: 'b4' },

    // Ring 2 (Inner)
    { id: 16, ring: 2, pos: 0, x: 2, y: 2, label: 'c5' },
    { id: 17, ring: 2, pos: 1, x: 3, y: 2, label: 'd5' },
    { id: 18, ring: 2, pos: 2, x: 4, y: 2, label: 'e5' },
    { id: 19, ring: 2, pos: 3, x: 4, y: 3, label: 'e4' },
    { id: 20, ring: 2, pos: 4, x: 4, y: 4, label: 'e3' },
    { id: 21, ring: 2, pos: 5, x: 3, y: 4, label: 'd3' },
    { id: 22, ring: 2, pos: 6, x: 2, y: 4, label: 'c3' },
    { id: 23, ring: 2, pos: 7, x: 2, y: 3, label: 'c4' }
  ];

  // Adjacency list for each of the 24 intersections
  const ADJACENCY = [
    // Ring 0
    [1, 7],        // 0: a7
    [0, 2, 9],     // 1: d7
    [1, 3],        // 2: g7
    [2, 4, 11],    // 3: g4
    [3, 5],        // 4: g1
    [4, 6, 13],    // 5: d1
    [5, 7],        // 6: a1
    [6, 0, 15],    // 7: a4

    // Ring 1
    [9, 15],           // 8: b6
    [8, 10, 1, 17],    // 9: d6
    [9, 11],           // 10: f6
    [10, 12, 3, 19],   // 11: f4
    [11, 13],          // 12: f2
    [12, 14, 5, 21],   // 13: d2
    [13, 15],          // 14: b2
    [14, 8, 7, 23],    // 15: b4

    // Ring 2
    [17, 23],      // 16: c5
    [16, 18, 9],   // 17: d5
    [17, 19],      // 18: e5
    [18, 20, 11],  // 19: e4
    [19, 21],      // 20: e3
    [20, 22, 13],  // 21: d3
    [21, 23],      // 22: c3
    [22, 16, 15]   // 23: c4
  ];

  // All 16 possible mills (3 consecutive intersections along a line)
  const MILLS = [
    // Outer ring
    [0, 1, 2],
    [2, 3, 4],
    [4, 5, 6],
    [6, 7, 0],
    // Middle ring
    [8, 9, 10],
    [10, 11, 12],
    [12, 13, 14],
    [14, 15, 8],
    // Inner ring
    [16, 17, 18],
    [18, 19, 20],
    [20, 21, 22],
    [22, 23, 16],
    // 4 Spokes
    [1, 9, 17],
    [3, 11, 19],
    [5, 13, 21],
    [7, 15, 23]
  ];

  // Precomputed lookup: for each node id, the 2 mills containing it
  const NODE_MILLS = Array.from({ length: 24 }, (_, id) =>
    MILLS.filter((mill) => mill.includes(id))
  );

  // All undirected edges for drawing the board lines
  const EDGES = [];
  for (let i = 0; i < 24; i++) {
    for (const j of ADJACENCY[i]) {
      if (i < j) EDGES.push([i, j]);
    }
  }

  function opponent(player) {
    return player === WHITE ? BLACK : WHITE;
  }

  function createInitialState(options = {}) {
    const flyingEnabled = options.flyingEnabled !== undefined ? Boolean(options.flyingEnabled) : true;
    const state = {
      board: new Array(24).fill(EMPTY),
      turn: WHITE,
      unplaced: { [WHITE]: PIECES_PER_PLAYER, [BLACK]: PIECES_PER_PLAYER },
      onBoard: { [WHITE]: 0, [BLACK]: 0 },
      captured: { [WHITE]: 0, [BLACK]: 0 }, // number of opponent pieces captured by each player
      pendingCapture: false,
      formedMills: [], // mills newly formed on the action that triggered pendingCapture
      flyingEnabled,
      halfMovesSinceCapture: 0,
      moveCount: 0,
      positionCounts: {},
      winner: null, // WHITE, BLACK, or 'draw'
      winReason: null, // 'pieces', 'blocked', 'repetition', 'fifty-move', 'resign'
      lastAction: null,
      history: []
    };
    const key = positionKey(state);
    state.positionCounts[key] = 1;
    return state;
  }

  function cloneState(state) {
    return {
      board: state.board.slice(),
      turn: state.turn,
      unplaced: { [WHITE]: state.unplaced[WHITE], [BLACK]: state.unplaced[BLACK] },
      onBoard: { [WHITE]: state.onBoard[WHITE], [BLACK]: state.onBoard[BLACK] },
      captured: { [WHITE]: state.captured[WHITE], [BLACK]: state.captured[BLACK] },
      pendingCapture: state.pendingCapture,
      formedMills: state.formedMills.map((m) => m.slice()),
      flyingEnabled: state.flyingEnabled,
      halfMovesSinceCapture: state.halfMovesSinceCapture,
      moveCount: state.moveCount,
      positionCounts: Object.assign({}, state.positionCounts),
      winner: state.winner,
      winReason: state.winReason,
      lastAction: state.lastAction ? Object.assign({}, state.lastAction) : null,
      history: state.history.slice()
    };
  }

  /**
   * Compact state key for threefold repetition detection (only active after placing phase).
   */
  function positionKey(state) {
    return `${state.turn}|${state.unplaced[WHITE]},${state.unplaced[BLACK]}|${state.board.join('')}`;
  }

  /**
   * Phase of a given player: 'placing', 'moving', or 'flying'.
   */
  function getPlayerPhase(state, player) {
    if (state.unplaced[player] > 0) return 'placing';
    if (state.flyingEnabled && state.onBoard[player] === 3) return 'flying';
    return 'moving';
  }

  /**
   * Returns all mills that include `nodeId` and are completely filled by `player`.
   */
  function getMillsAtNode(board, nodeId, player) {
    const result = [];
    const candidateMills = NODE_MILLS[nodeId];
    for (let i = 0; i < candidateMills.length; i++) {
      const m = candidateMills[i];
      if (board[m[0]] === player && board[m[1]] === player && board[m[2]] === player) {
        result.push(m);
      }
    }
    return result;
  }

  function isNodeInMill(board, nodeId, player) {
    return getMillsAtNode(board, nodeId, player).length > 0;
  }

  /**
   * Returns all active mills currently on the board for a player (or both if player omitted).
   */
  function getAllActiveMills(board, player) {
    const active = [];
    for (let i = 0; i < MILLS.length; i++) {
      const m = MILLS[i];
      const p = board[m[0]];
      if (p !== EMPTY && (!player || p === player) && board[m[1]] === p && board[m[2]] === p) {
        active.push({ mill: m, player: p });
      }
    }
    return active;
  }

  /**
   * Returns array of node IDs of opponent pieces that can legally be captured.
   * Rule: Pieces in a mill are protected unless ALL opponent pieces on the board are in mills.
   */
  function getCapturableNodes(state, capturingPlayer = state.turn) {
    const opp = opponent(capturingPlayer);
    const nonMill = [];
    const inMill = [];
    for (let i = 0; i < 24; i++) {
      if (state.board[i] === opp) {
        if (isNodeInMill(state.board, i, opp)) {
          inMill.push(i);
        } else {
          nonMill.push(i);
        }
      }
    }
    return nonMill.length > 0 ? nonMill : inMill;
  }

  /**
   * Legal destinations for moving a specific piece belonging to `player`.
   */
  function getDestinationsForPiece(state, fromNode) {
    if (state.winner !== null || state.pendingCapture) return [];
    const player = state.turn;
    if (state.board[fromNode] !== player) return [];
    const phase = getPlayerPhase(state, player);
    if (phase === 'placing') return [];

    if (phase === 'flying') {
      const dests = [];
      for (let i = 0; i < 24; i++) {
        if (state.board[i] === EMPTY) dests.push(i);
      }
      return dests;
    }

    // Moving phase: adjacent empty intersections
    const adj = ADJACENCY[fromNode];
    const dests = [];
    for (let i = 0; i < adj.length; i++) {
      if (state.board[adj[i]] === EMPTY) dests.push(adj[i]);
    }
    return dests;
  }

  /**
   * Does `player` have at least one legal move (assuming it is their turn and not pendingCapture)?
   */
  function hasAnyLegalMove(state, player) {
    const phase = getPlayerPhase(state, player);
    if (phase === 'placing') {
      return state.board.includes(EMPTY);
    }
    if (phase === 'flying') {
      return state.onBoard[player] >= 3 && state.board.includes(EMPTY);
    }
    for (let i = 0; i < 24; i++) {
      if (state.board[i] === player) {
        const adj = ADJACENCY[i];
        for (let j = 0; j < adj.length; j++) {
          if (state.board[adj[j]] === EMPTY) return true;
        }
      }
    }
    return false;
  }

  /**
   * Returns list of atomic legal actions for the current state:
   * - { type: 'place', to }
   * - { type: 'move', from, to }
   * - { type: 'capture', target }
   */
  function getLegalActions(state) {
    if (state.winner !== null) return [];

    if (state.pendingCapture) {
      return getCapturableNodes(state, state.turn).map((target) => ({
        type: 'capture',
        target
      }));
    }

    const player = state.turn;
    const phase = getPlayerPhase(state, player);
    const actions = [];

    if (phase === 'placing') {
      for (let i = 0; i < 24; i++) {
        if (state.board[i] === EMPTY) {
          actions.push({ type: 'place', to: i });
        }
      }
      return actions;
    }

    if (phase === 'flying') {
      const empties = [];
      for (let i = 0; i < 24; i++) {
        if (state.board[i] === EMPTY) empties.push(i);
      }
      for (let from = 0; from < 24; from++) {
        if (state.board[from] === player) {
          for (let j = 0; j < empties.length; j++) {
            actions.push({ type: 'move', from, to: empties[j], flying: true });
          }
        }
      }
      return actions;
    }

    for (let from = 0; from < 24; from++) {
      if (state.board[from] === player) {
        const adj = ADJACENCY[from];
        for (let j = 0; j < adj.length; j++) {
          const to = adj[j];
          if (state.board[to] === EMPTY) {
            actions.push({ type: 'move', from, to, flying: false });
          }
        }
      }
    }
    return actions;
  }

  /**
   * Returns combined full-turn moves (useful for AI search):
   * { type: 'place'|'move', from?, to, capture?: number | null }
   */
  function getTurnMoves(state) {
    if (state.winner !== null) return [];
    if (state.pendingCapture) {
      return getCapturableNodes(state, state.turn).map((target) => ({
        type: 'capture',
        target
      }));
    }

    const baseActions = getLegalActions(state);
    const player = state.turn;
    const moves = [];

    for (let i = 0; i < baseActions.length; i++) {
      const act = baseActions[i];
      // Temporarily test mill formation on board without full state clone
      if (act.type === 'place') {
        state.board[act.to] = player;
      } else {
        state.board[act.from] = EMPTY;
        state.board[act.to] = player;
      }

      const formed = getMillsAtNode(state.board, act.to, player);
      if (formed.length > 0) {
        const targets = getCapturableNodes(state, player);
        if (targets.length > 0) {
          for (let k = 0; k < targets.length; k++) {
            moves.push({
              type: act.type,
              from: act.from,
              to: act.to,
              flying: act.flying,
              capture: targets[k]
            });
          }
        } else {
          moves.push({ type: act.type, from: act.from, to: act.to, flying: act.flying, capture: null });
        }
      } else {
        moves.push({ type: act.type, from: act.from, to: act.to, flying: act.flying, capture: null });
      }

      // Restore board
      if (act.type === 'place') {
        state.board[act.to] = EMPTY;
      } else {
        state.board[act.to] = EMPTY;
        state.board[act.from] = player;
      }
    }

    return moves;
  }

  function finishTurn(next, actionRecord, didCapture) {
    const prevPlayer = next.turn;
    const nextPlayer = opponent(prevPlayer);

    next.pendingCapture = false;
    next.turn = nextPlayer;
    next.moveCount += 1;

    // 50-move draw counter applies once both players are out of the placing phase
    if (next.unplaced[WHITE] === 0 && next.unplaced[BLACK] === 0) {
      if (didCapture) {
        next.halfMovesSinceCapture = 0;
      } else {
        next.halfMovesSinceCapture += 1;
      }
    } else {
      next.halfMovesSinceCapture = 0;
    }

    // Check loss conditions for nextPlayer
    if (next.unplaced[nextPlayer] === 0 && next.onBoard[nextPlayer] < 3) {
      next.winner = prevPlayer;
      next.winReason = 'pieces';
    } else if (next.unplaced[nextPlayer] === 0 && !hasAnyLegalMove(next, nextPlayer)) {
      next.winner = prevPlayer;
      next.winReason = 'blocked';
    } else if (next.unplaced[WHITE] === 0 && next.unplaced[BLACK] === 0) {
      // Check draw conditions
      const key = positionKey(next);
      next.positionCounts[key] = (next.positionCounts[key] || 0) + 1;
      if (next.positionCounts[key] >= 3) {
        next.winner = 'draw';
        next.winReason = 'repetition';
      } else if (next.halfMovesSinceCapture >= DRAW_HALF_MOVE_LIMIT) {
        next.winner = 'draw';
        next.winReason = 'fifty-move';
      }
    }

    next.lastAction = actionRecord;
    return next;
  }

  /**
   * Apply an atomic action ({ type: 'place', to } | { type: 'move', from, to } | { type: 'capture', target })
   * Returns a brand-new immutable state. Throws on illegal action.
   */
  function applyAction(state, action) {
    if (state.winner !== null) {
      throw new Error('Game has already ended.');
    }

    const next = cloneState(state);
    const player = next.turn;

    if (action.type === 'capture') {
      if (!next.pendingCapture) {
        throw new Error('No capture is pending.');
      }
      const capturable = getCapturableNodes(next, player);
      if (!capturable.includes(action.target)) {
        throw new Error(`Node ${action.target} is not a legal capture target.`);
      }

      const opp = opponent(player);
      next.board[action.target] = EMPTY;
      next.onBoard[opp] -= 1;
      next.captured[player] += 1;

      // Update the most recent history entry with the capture notation
      const lastEntry = next.history[next.history.length - 1];
      if (lastEntry && lastEntry.player === player && lastEntry.capture === null) {
        const updatedEntry = Object.assign({}, lastEntry, {
          capture: action.target,
          notation: `${lastEntry.notation} ×${NODES[action.target].label}`
        });
        next.history[next.history.length - 1] = updatedEntry;
      }

      const record = {
        type: 'capture',
        player,
        target: action.target,
        formedMills: next.formedMills.map((m) => m.slice())
      };

      return finishTurn(next, record, true);
    }

    if (next.pendingCapture) {
      throw new Error('Must capture an opponent piece before making another move.');
    }

    const phase = getPlayerPhase(next, player);

    if (action.type === 'place') {
      if (phase !== 'placing') {
        throw new Error('Player has no pieces left to place.');
      }
      if (action.to < 0 || action.to >= 24 || next.board[action.to] !== EMPTY) {
        throw new Error(`Intersection ${action.to} is not empty.`);
      }

      next.board[action.to] = player;
      next.unplaced[player] -= 1;
      next.onBoard[player] += 1;

      const formed = getMillsAtNode(next.board, action.to, player);
      const notation = NODES[action.to].label;
      next.history.push({
        turnNumber: Math.floor(next.moveCount / 2) + 1,
        player,
        type: 'place',
        from: null,
        to: action.to,
        capture: null,
        millsFormed: formed.length,
        notation
      });

      const record = {
        type: 'place',
        player,
        to: action.to,
        formedMills: formed.map((m) => m.slice())
      };

      if (formed.length > 0 && getCapturableNodes(next, player).length > 0) {
        next.pendingCapture = true;
        next.formedMills = formed.map((m) => m.slice());
        next.lastAction = record;
        return next;
      }

      next.formedMills = [];
      return finishTurn(next, record, false);
    }

    if (action.type === 'move') {
      if (phase === 'placing') {
        throw new Error('Cannot move pieces while still in the placing phase.');
      }
      const { from, to } = action;
      if (from < 0 || from >= 24 || to < 0 || to >= 24) {
        throw new Error('Invalid node index.');
      }
      if (next.board[from] !== player) {
        throw new Error(`Intersection ${from} does not contain player's piece.`);
      }
      if (next.board[to] !== EMPTY) {
        throw new Error(`Destination ${to} is not empty.`);
      }
      if (phase === 'moving' && !ADJACENCY[from].includes(to)) {
        throw new Error(`Cannot move from ${from} to non-adjacent ${to}.`);
      }

      next.board[from] = EMPTY;
      next.board[to] = player;

      const formed = getMillsAtNode(next.board, to, player);
      const isFly = phase === 'flying' && !ADJACENCY[from].includes(to);
      const sep = isFly ? '↷' : '–';
      const notation = `${NODES[from].label}${sep}${NODES[to].label}`;

      next.history.push({
        turnNumber: Math.floor(next.moveCount / 2) + 1,
        player,
        type: 'move',
        from,
        to,
        flying: isFly,
        capture: null,
        millsFormed: formed.length,
        notation
      });

      const record = {
        type: 'move',
        player,
        from,
        to,
        flying: isFly,
        formedMills: formed.map((m) => m.slice())
      };

      if (formed.length > 0 && getCapturableNodes(next, player).length > 0) {
        next.pendingCapture = true;
        next.formedMills = formed.map((m) => m.slice());
        next.lastAction = record;
        return next;
      }

      next.formedMills = [];
      return finishTurn(next, record, false);
    }

    throw new Error(`Unknown action type: ${action.type}`);
  }

  /**
   * Apply a full-turn move (place/move + optional capture) in one call.
   */
  function applyTurnMove(state, move) {
    if (move.type === 'capture') {
      return applyAction(state, { type: 'capture', target: move.target });
    }
    let next = applyAction(state, { type: move.type, from: move.from, to: move.to });
    if (next.pendingCapture && move.capture !== null && move.capture !== undefined) {
      next = applyAction(next, { type: 'capture', target: move.capture });
    }
    return next;
  }

  function resign(state, player = state.turn) {
    if (state.winner !== null) return state;
    const next = cloneState(state);
    next.winner = opponent(player);
    next.winReason = 'resign';
    next.pendingCapture = false;
    return next;
  }

  return {
    EMPTY,
    WHITE,
    BLACK,
    PIECES_PER_PLAYER,
    DRAW_HALF_MOVE_LIMIT,
    NODES,
    ADJACENCY,
    MILLS,
    NODE_MILLS,
    EDGES,
    opponent,
    createInitialState,
    cloneState,
    positionKey,
    getPlayerPhase,
    getMillsAtNode,
    isNodeInMill,
    getAllActiveMills,
    getCapturableNodes,
    getDestinationsForPiece,
    hasAnyLegalMove,
    getLegalActions,
    getTurnMoves,
    applyAction,
    applyTurnMove,
    resign
  };
});
