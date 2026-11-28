/* ==========================================================================
   Mühle (Nine Men's Morris) — Alpha-Beta AI Engine
   Supports 3 difficulty levels ('easy', 'medium', 'hard') + Hint calculation.
   ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.MuhleAI = factory(root.MuhleEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Engine) {
  'use strict';

  const {
    EMPTY,
    WHITE,
    BLACK,
    ADJACENCY,
    MILLS,
    NODE_MILLS,
    opponent,
    getPlayerPhase,
    getMillsAtNode,
    getTurnMoves,
    applyTurnMove
  } = Engine;

  // Strategic intersection weights: 4-way hubs (middle ring midpoints) > 3-way T-junctions > corners
  const NODE_WEIGHTS = [
    1, 3, 1, 3, 1, 3, 1, 3,   // Outer ring
    2, 5, 2, 5, 2, 5, 2, 5,   // Middle ring (9, 11, 13, 15 are 4-way hubs)
    1, 3, 1, 3, 1, 3, 1, 3    // Inner ring
  ];

  const DIFFICULTY_CONFIG = {
    easy: { depth: 2, noise: 38, timeBudgetMs: 120 },
    medium: { depth: 3, noise: 8, timeBudgetMs: 320 },
    hard: { depth: 4, noise: 0, timeBudgetMs: 850 }
  };

  /**
   * Static board evaluation from `perspective` player's viewpoint.
   */
  function evaluate(state, perspective) {
    const opp = opponent(perspective);

    if (state.winner !== null) {
      if (state.winner === 'draw') return 0;
      return state.winner === perspective ? 100000 : -100000;
    }

    const board = state.board;
    const myPhase = getPlayerPhase(state, perspective);
    const oppPhase = getPlayerPhase(state, opp);

    const myTotal = state.onBoard[perspective] + state.unplaced[perspective];
    const oppTotal = state.onBoard[opp] + state.unplaced[opp];

    let score = 0;

    // 1. Material advantage (decisive in Mühle)
    score += (myTotal - oppTotal) * 260;

    // 2. Mill structure: formed mills, open (2-in-a-row + empty) mills, blocked threats
    let myMills = 0;
    let oppMills = 0;
    let myTwoPiece = 0;
    let oppTwoPiece = 0;
    const myTwoNodes = new Uint8Array(24);
    const oppTwoNodes = new Uint8Array(24);
    const myMillNodes = new Uint8Array(24);
    const oppMillNodes = new Uint8Array(24);

    for (let i = 0; i < MILLS.length; i++) {
      const m = MILLS[i];
      const a = board[m[0]];
      const b = board[m[1]];
      const c = board[m[2]];

      let myCount = 0;
      let oppCount = 0;
      if (a === perspective) myCount++;
      else if (a === opp) oppCount++;
      if (b === perspective) myCount++;
      else if (b === opp) oppCount++;
      if (c === perspective) myCount++;
      else if (c === opp) oppCount++;

      if (myCount === 3) {
        myMills++;
        myMillNodes[m[0]]++;
        myMillNodes[m[1]]++;
        myMillNodes[m[2]]++;
      } else if (oppCount === 3) {
        oppMills++;
        oppMillNodes[m[0]]++;
        oppMillNodes[m[1]]++;
        oppMillNodes[m[2]]++;
      } else if (myCount === 2 && oppCount === 0) {
        myTwoPiece++;
        const emptyIdx = a === EMPTY ? m[0] : b === EMPTY ? m[1] : m[2];
        myTwoNodes[emptyIdx]++;
        // Check if we can actually slide into emptyIdx on next move (or place/fly)
        if (myPhase === 'placing' || myPhase === 'flying') {
          score += 24;
        } else {
          const adj = ADJACENCY[emptyIdx];
          for (let k = 0; k < adj.length; k++) {
            const n = adj[k];
            if (board[n] === perspective && n !== m[0] && n !== m[1] && n !== m[2]) {
              score += 36; // Immediately closable mill!
              break;
            }
          }
        }
      } else if (oppCount === 2 && myCount === 0) {
        oppTwoPiece++;
        const emptyIdx = a === EMPTY ? m[0] : b === EMPTY ? m[1] : m[2];
        oppTwoNodes[emptyIdx]++;
        if (oppPhase === 'placing' || oppPhase === 'flying') {
          score -= 24;
        } else {
          const adj = ADJACENCY[emptyIdx];
          for (let k = 0; k < adj.length; k++) {
            const n = adj[k];
            if (board[n] === opp && n !== m[0] && n !== m[1] && n !== m[2]) {
              score -= 36;
              break;
            }
          }
        }
      }
    }

    score += (myMills - oppMills) * 85;
    score += (myTwoPiece - oppTwoPiece) * 32;

    // 3. Double-threat forks (two open mills sharing an empty intersection -> unstoppable in placing/flying)
    for (let i = 0; i < 24; i++) {
      if (myTwoNodes[i] >= 2) score += 65;
      if (oppTwoNodes[i] >= 2) score -= 65;
    }

    // 4. Mobility, blocked pieces, Zwickmühle (swing-mill) & positional control
    let myMobility = 0;
    let oppMobility = 0;
    let myBlocked = 0;
    let oppBlocked = 0;
    let myPos = 0;
    let oppPos = 0;

    for (let i = 0; i < 24; i++) {
      const cell = board[i];
      if (cell === EMPTY) continue;

      const adj = ADJACENCY[i];
      let freeAdj = 0;
      for (let j = 0; j < adj.length; j++) {
        if (board[adj[j]] === EMPTY) freeAdj++;
      }

      if (cell === perspective) {
        myPos += NODE_WEIGHTS[i];
        myMobility += freeAdj;
        if (freeAdj === 0) myBlocked++;
        // Bonus for a piece in a formed mill that has an open neighbor (potential swing mill)
        if (myMillNodes[i] > 0 && freeAdj > 0) {
          score += 18;
        }
      } else {
        oppPos += NODE_WEIGHTS[i];
        oppMobility += freeAdj;
        if (freeAdj === 0) oppBlocked++;
        if (oppMillNodes[i] > 0 && freeAdj > 0) {
          score -= 18;
        }
      }
    }

    const posWeight = myPhase === 'placing' ? 9 : 4;
    score += (myPos - oppPos) * posWeight;
    score += (myMobility - oppMobility) * (myPhase === 'moving' ? 14 : 7);
    score += (oppBlocked - myBlocked) * (myPhase === 'moving' ? 28 : 10);

    // Extra bonus for having the turn (tempo)
    score += state.turn === perspective ? 10 : -10;

    return score;
  }

  /**
   * Fast move ordering heuristic for strong alpha-beta cutoffs.
   */
  function scoreMoveForOrdering(state, move) {
    let s = 0;
    const player = state.turn;
    const opp = opponent(player);

    if (move.capture !== null && move.capture !== undefined) {
      s += 1000 + NODE_WEIGHTS[move.capture] * 10;
      // Prefer capturing a piece that is part of an opponent's 2-in-a-row threat
      const mills = NODE_MILLS[move.capture];
      for (let i = 0; i < mills.length; i++) {
        const m = mills[i];
        let oppC = 0;
        let empC = 0;
        for (let k = 0; k < 3; k++) {
          if (state.board[m[k]] === opp) oppC++;
          else if (state.board[m[k]] === EMPTY) empC++;
        }
        if (oppC === 2 && empC === 1) s += 200;
      }
    }

    if (move.to !== undefined) {
      s += NODE_WEIGHTS[move.to] * 12;
      // Blocking an opponent's immediate 2-in-a-row mill
      const mills = NODE_MILLS[move.to];
      for (let i = 0; i < mills.length; i++) {
        const m = mills[i];
        let oppC = 0;
        let myC = 0;
        for (let k = 0; k < 3; k++) {
          if (m[k] === move.to || m[k] === move.from) continue;
          if (state.board[m[k]] === opp) oppC++;
          else if (state.board[m[k]] === player) myC++;
        }
        if (oppC === 2) s += 350;
        if (myC === 1 && oppC === 0) s += 40;
      }
    }

    return s;
  }

  function alphaBeta(state, depth, alpha, beta, perspective, deadline, stats) {
    stats.nodes++;

    if (depth === 0 || state.winner !== null) {
      const val = evaluate(state, perspective);
      // Prefer faster wins, slower losses
      if (val >= 90000) return val + depth * 100;
      if (val <= -90000) return val - depth * 100;
      return val;
    }

    if (stats.nodes % 256 === 0 && Date.now() >= deadline) {
      stats.timedOut = true;
      return evaluate(state, perspective);
    }

    const moves = getTurnMoves(state);
    if (moves.length === 0) {
      return evaluate(state, perspective);
    }

    // Order moves for sharper pruning
    moves.sort((a, b) => scoreMoveForOrdering(state, b) - scoreMoveForOrdering(state, a));

    // In flying phase, branching factor can explode (3 * 18 = 54+); trim low-priority moves at deep plies
    const maxBranches = moves.length > 28 && depth <= 2 ? 22 : moves.length;

    const maximizing = state.turn === perspective;

    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < maxBranches; i++) {
        const next = applyTurnMove(state, moves[i]);
        const val = alphaBeta(next, depth - 1, alpha, beta, perspective, deadline, stats);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta || stats.timedOut) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < maxBranches; i++) {
        const next = applyTurnMove(state, moves[i]);
        const val = alphaBeta(next, depth - 1, alpha, beta, perspective, deadline, stats);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta || stats.timedOut) break;
      }
      return best;
    }
  }

  /**
   * Choose the best full-turn move for `state.turn` at the given difficulty.
   * Returns { move, score, depth, nodes } or null if game over.
   */
  function chooseMove(state, difficulty = 'medium') {
    if (state.winner !== null) return null;

    const config = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.medium;
    const perspective = state.turn;
    const moves = getTurnMoves(state);
    if (moves.length === 0) return null;
    if (moves.length === 1) {
      return { move: moves[0], score: 0, depth: 0, nodes: 1 };
    }

    // Initial move ordering
    moves.sort((a, b) => scoreMoveForOrdering(state, b) - scoreMoveForOrdering(state, a));

    // Adaptive depth: during midgame moving with few pieces, we can search deeper safely
    let targetDepth = config.depth;
    if (difficulty === 'hard' && moves.length <= 16) {
      targetDepth = 5;
    }
    if (moves.length > 35 && targetDepth > 3) {
      targetDepth = 3;
    }

    const startTime = Date.now();
    const deadline = startTime + config.timeBudgetMs;

    let bestMove = moves[0];
    let bestScore = -Infinity;
    let completedDepth = 1;
    let totalNodes = 0;

    // Iterative deepening from depth 1..targetDepth
    for (let d = 1; d <= targetDepth; d++) {
      const stats = { nodes: 0, timedOut: false };
      let iterBestMove = moves[0];
      let iterBestScore = -Infinity;
      let alpha = -Infinity;
      const beta = Infinity;

      const scoredMoves = [];

      for (let i = 0; i < moves.length; i++) {
        const move = moves[i];
        const next = applyTurnMove(state, move);
        let val = alphaBeta(next, d - 1, alpha, beta, perspective, deadline, stats);

        if (stats.timedOut && d > 1) break;

        if (config.noise > 0 && d === targetDepth) {
          val += (Math.random() - 0.5) * 2 * config.noise;
        }

        scoredMoves.push({ move, val });

        if (val > iterBestScore) {
          iterBestScore = val;
          iterBestMove = move;
        }
        if (val > alpha) alpha = val;
      }

      totalNodes += stats.nodes;

      if (!stats.timedOut || d === 1) {
        bestMove = iterBestMove;
        bestScore = iterBestScore;
        completedDepth = d;
        // Re-order root moves by score for next iteration
        scoredMoves.sort((a, b) => b.val - a.val);
        for (let i = 0; i < scoredMoves.length; i++) {
          moves[i] = scoredMoves[i].move;
        }
        // Early stop if forced win detected
        if (bestScore >= 90000) break;
      } else {
        break;
      }

      if (Date.now() >= deadline) break;
    }

    return {
      move: bestMove,
      score: bestScore,
      depth: completedDepth,
      nodes: totalNodes
    };
  }

  return {
    DIFFICULTY_CONFIG,
    evaluate,
    chooseMove
  };
});
