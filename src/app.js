/* ==========================================================================
   Mühle (Nine Men's Morris) — Interactive SVG Board & App Controller
   ========================================================================== */

(function () {
  'use strict';

  const Engine = window.MuhleEngine;
  const AI = window.MuhleAI;
  const Sound = window.MuhleSound;
  const { t } = window.MuhleI18n;

  const {
    EMPTY,
    WHITE,
    BLACK,
    NODES,
    EDGES,
    opponent,
    createInitialState,
    cloneState,
    getPlayerPhase,
    getAllActiveMills,
    getCapturableNodes,
    getDestinationsForPiece,
    applyAction
  } = Engine;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Board geometry inside 600x600 SVG viewBox
  const BOARD_PAD = 82;
  const BOARD_SPAN = 600 - BOARD_PAD * 2; // 436
  const GRID_STEP = BOARD_SPAN / 6;
  const PIECE_RADIUS = 22;

  function nodeCoords(id) {
    const n = NODES[id];
    return {
      cx: BOARD_PAD + n.x * GRID_STEP,
      cy: BOARD_PAD + n.y * GRID_STEP
    };
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  // Application state
  const app = {
    lang: 'en',
    mode: 'ai', // 'ai' | 'local'
    difficulty: 'medium', // 'easy' | 'medium' | 'hard'
    humanSide: WHITE, // Used in 'ai' mode
    flyingEnabled: true,
    showCoords: true,
    soundEnabled: true,

    state: createInitialState({ flyingEnabled: true }),
    undoStack: [],
    selectedNode: null,
    hoverNode: null,
    hint: null,
    aiBusy: false,
    aiTimer: null,
    animating: false,
    overlayDismissed: false,
    toastTimer: null
  };

  // DOM References
  const dom = {
    title: document.getElementById('app-title'),
    subtitle: document.getElementById('app-subtitle'),
    btnModeAi: document.getElementById('btn-mode-ai'),
    btnModeLocal: document.getElementById('btn-mode-local'),
    difficultyGroup: document.getElementById('difficulty-group'),
    diffBtns: Array.from(document.querySelectorAll('[data-diff]')),
    btnLang: document.getElementById('btn-lang'),
    btnSound: document.getElementById('btn-sound'),
    soundIcon: document.getElementById('sound-icon'),
    btnRules: document.getElementById('btn-rules'),

    cardWhite: document.getElementById('card-white'),
    cardBlack: document.getElementById('card-black'),
    whiteName: document.getElementById('white-name'),
    blackName: document.getElementById('black-name'),
    whiteRole: document.getElementById('white-role'),
    blackRole: document.getElementById('black-role'),
    whitePhase: document.getElementById('white-phase'),
    blackPhase: document.getElementById('black-phase'),
    whiteTray: document.getElementById('white-tray'),
    blackTray: document.getElementById('black-tray'),
    whiteUnplaced: document.getElementById('white-unplaced-count'),
    blackUnplaced: document.getElementById('black-unplaced-count'),
    whiteBoardCount: document.getElementById('white-board-count'),
    blackBoardCount: document.getElementById('black-board-count'),
    whiteCaptured: document.getElementById('white-captured-count'),
    blackCaptured: document.getElementById('black-captured-count'),

    lblWhiteReserve: document.getElementById('lbl-white-reserve'),
    lblBlackReserve: document.getElementById('lbl-black-reserve'),
    lblWhiteBoard: document.getElementById('lbl-white-board'),
    lblBlackBoard: document.getElementById('lbl-black-board'),
    lblWhiteCaptured: document.getElementById('lbl-white-captured'),
    lblBlackCaptured: document.getElementById('lbl-black-captured'),

    rowPlayAs: document.getElementById('row-play-as'),
    lblPlayAs: document.getElementById('lbl-play-as'),
    btnSideWhite: document.getElementById('btn-side-white'),
    btnSideBlack: document.getElementById('btn-side-black'),
    lblFlyingRule: document.getElementById('lbl-flying-rule'),
    chkFlying: document.getElementById('chk-flying'),
    lblCoords: document.getElementById('lbl-coords'),
    chkCoords: document.getElementById('chk-coords'),

    statusBanner: document.getElementById('status-banner'),
    statusDot: document.getElementById('status-dot'),
    statusText: document.getElementById('status-text'),
    millToast: document.getElementById('mill-toast'),

    layerBase: document.getElementById('layer-board-base'),
    layerCoords: document.getElementById('layer-coords'),
    layerLines: document.getElementById('layer-lines'),
    layerMills: document.getElementById('layer-mills'),
    layerLastMove: document.getElementById('layer-lastmove'),
    layerNodes: document.getElementById('layer-nodes'),
    layerPieces: document.getElementById('layer-pieces'),
    layerAnim: document.getElementById('layer-anim'),
    layerHints: document.getElementById('layer-hints'),
    layerHit: document.getElementById('layer-hit'),

    btnUndo: document.getElementById('btn-undo'),
    btnHint: document.getElementById('btn-hint'),
    btnNewGame: document.getElementById('btn-new-game'),
    lblUndo: document.getElementById('lbl-undo'),
    lblHint: document.getElementById('lbl-hint'),
    lblNewGame: document.getElementById('lbl-new-game'),
    hintBanner: document.getElementById('hint-banner'),

    lblMoveLog: document.getElementById('lbl-move-log'),
    moveCounter: document.getElementById('move-counter'),
    moveHistory: document.getElementById('move-history'),

    gameoverOverlay: document.getElementById('gameover-overlay'),
    gameoverCrest: document.getElementById('gameover-crest'),
    gameoverTitle: document.getElementById('gameover-title'),
    gameoverReason: document.getElementById('gameover-reason'),
    btnRematch: document.getElementById('btn-rematch'),
    btnSwapRematch: document.getElementById('btn-swap-rematch'),
    btnInspectBoard: document.getElementById('btn-inspect-board'),

    rulesModal: document.getElementById('rules-modal'),
    rulesModalTitle: document.getElementById('rules-modal-title'),
    rulesModalBody: document.getElementById('rules-modal-body'),
    btnCloseRules: document.getElementById('btn-close-rules'),
    btnCloseRulesFooter: document.getElementById('btn-close-rules-footer')
  };

  function isAiTurn() {
    return app.mode === 'ai' && app.state.winner === null && app.state.turn !== app.humanSide;
  }

  function playerLabel(player) {
    return player === WHITE ? t(app.lang, 'white') : t(app.lang, 'black');
  }

  function phaseLabel(phase) {
    if (phase === 'placing') return t(app.lang, 'phasePlacing');
    if (phase === 'flying') return t(app.lang, 'phaseFlying');
    return t(app.lang, 'phaseMoving');
  }

  function diffLabel(diff) {
    if (diff === 'easy') return t(app.lang, 'diffEasy');
    if (diff === 'hard') return t(app.lang, 'diffHard');
    return t(app.lang, 'diffMedium');
  }

  /* ========================================================================
     Static Wooden Board Drawing
     ======================================================================== */
  function buildStaticBoard() {
    dom.layerBase.innerHTML = '';
    dom.layerCoords.innerHTML = '';
    dom.layerLines.innerHTML = '';
    dom.layerHit.innerHTML = '';

    // Outer carved walnut board frame
    dom.layerBase.appendChild(
      svgEl('rect', {
        x: 0,
        y: 0,
        width: 600,
        height: 600,
        rx: 20,
        fill: 'url(#walnut-frame)'
      })
    );

    // Subtle inlaid brass border line
    dom.layerBase.appendChild(
      svgEl('rect', {
        x: 16,
        y: 16,
        width: 568,
        height: 568,
        rx: 13,
        fill: 'none',
        stroke: '#c9a15a',
        'stroke-opacity': 0.42,
        'stroke-width': 1.5
      })
    );

    // Inner recessed warm maple playing field
    dom.layerBase.appendChild(
      svgEl('rect', {
        x: 34,
        y: 34,
        width: 532,
        height: 532,
        rx: 10,
        fill: 'url(#wood-surface)',
        stroke: '#2a180c',
        'stroke-width': 2.2
      })
    );

    // Woodgrain overlay on maple surface
    dom.layerBase.appendChild(
      svgEl('rect', {
        x: 34,
        y: 34,
        width: 532,
        height: 532,
        rx: 10,
        fill: 'url(#wood-grain)',
        'pointer-events': 'none'
      })
    );

    // Subtle brass corner rivets
    const corners = [
      [25, 25],
      [575, 25],
      [25, 575],
      [575, 575]
    ];
    for (const [x, y] of corners) {
      dom.layerBase.appendChild(
        svgEl('circle', {
          cx: x,
          cy: y,
          r: 3.4,
          fill: '#d4ac63',
          stroke: '#3a2210',
          'stroke-width': 1
        })
      );
    }

    // Center subtle decorative emblem
    dom.layerBase.appendChild(
      svgEl('circle', {
        cx: 300,
        cy: 300,
        r: 20,
        fill: 'none',
        stroke: '#8a6034',
        'stroke-opacity': 0.22,
        'stroke-width': 1.4
      })
    );
    dom.layerBase.appendChild(
      svgEl('circle', {
        cx: 300,
        cy: 300,
        r: 4,
        fill: '#8a6034',
        'fill-opacity': 0.22
      })
    );

    // Algebraic coordinates along walnut margins (a-g, 1-7)
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const ranks = ['7', '6', '5', '4', '3', '2', '1'];
    for (let i = 0; i < 7; i++) {
      const pos = BOARD_PAD + i * GRID_STEP;
      const topFile = svgEl('text', { x: pos, y: 24, class: 'coord-text' });
      topFile.textContent = files[i];
      dom.layerCoords.appendChild(topFile);

      const botFile = svgEl('text', { x: pos, y: 576, class: 'coord-text' });
      botFile.textContent = files[i];
      dom.layerCoords.appendChild(botFile);

      const leftRank = svgEl('text', { x: 22, y: pos, class: 'coord-text' });
      leftRank.textContent = ranks[i];
      dom.layerCoords.appendChild(leftRank);

      const rightRank = svgEl('text', { x: 578, y: pos, class: 'coord-text' });
      rightRank.textContent = ranks[i];
      dom.layerCoords.appendChild(rightRank);
    }

    // Draw carved board grooves (highlight + dark channel)
    for (const [u, v] of EDGES) {
      const a = nodeCoords(u);
      const b = nodeCoords(v);
      dom.layerLines.appendChild(
        svgEl('line', {
          x1: a.cx,
          y1: a.cy + 1.4,
          x2: b.cx,
          y2: b.cy + 1.4,
          stroke: '#f4e0be',
          'stroke-opacity': 0.55,
          'stroke-width': 4.8,
          'stroke-linecap': 'round'
        })
      );
      dom.layerLines.appendChild(
        svgEl('line', {
          x1: a.cx,
          y1: a.cy,
          x2: b.cx,
          y2: b.cy,
          stroke: '#3a2415',
          'stroke-width': 4.2,
          'stroke-linecap': 'round'
        })
      );
    }

    // Invisible interactive hit targets for all 24 intersections
    for (let i = 0; i < 24; i++) {
      const { cx, cy } = nodeCoords(i);
      const hit = svgEl('circle', {
        cx,
        cy,
        r: 28,
        class: 'hit-node',
        'data-node': i,
        tabindex: 0,
        role: 'button',
        'aria-label': NODES[i].label
      });
      hit.addEventListener('click', () => handleNodeClick(i));
      hit.addEventListener('mouseenter', () => handleNodeHover(i));
      hit.addEventListener('mouseleave', () => handleNodeHover(null));
      hit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleNodeClick(i);
        }
      });
      dom.layerHit.appendChild(hit);
    }
  }

  /* ========================================================================
     Piece SVG Factory (Turned Wooden Stone)
     ======================================================================== */
  function createStoneGroup(player, cx, cy, options = {}) {
    const g = svgEl('g', {
      transform: `translate(${cx}, ${cy})`,
      filter: options.lifted ? 'url(#piece-lifted-shadow)' : 'url(#piece-shadow)',
      'pointer-events': 'none'
    });

    const isWhite = player === WHITE;
    const r = options.radius || PIECE_RADIUS;

    // Main disc
    g.appendChild(
      svgEl('circle', {
        cx: 0,
        cy: 0,
        r,
        fill: isWhite ? 'url(#piece-white-grad)' : 'url(#piece-black-grad)',
        stroke: isWhite ? '#b7976b' : '#4f3d33',
        'stroke-width': 1.5
      })
    );

    // Lathe-turned recessed concentric ring
    g.appendChild(
      svgEl('circle', {
        cx: 0,
        cy: 0,
        r: r * 0.68,
        fill: 'none',
        stroke: isWhite ? '#c6aa80' : '#4a3a30',
        'stroke-opacity': isWhite ? 0.65 : 0.75,
        'stroke-width': 1.4
      })
    );

    // Subtle inner bevel highlight
    g.appendChild(
      svgEl('circle', {
        cx: -r * 0.16,
        cy: -r * 0.18,
        r: r * 0.34,
        fill: isWhite ? '#ffffff' : '#856e5f',
        'fill-opacity': isWhite ? 0.34 : 0.16
      })
    );

    return g;
  }

  /* ========================================================================
     Rendering Dynamic Board & Panels
     ======================================================================== */
  function render() {
    const st = app.state;
    dom.layerCoords.style.display = app.showCoords ? '' : 'none';

    renderMillsLayer(st);
    renderLastMoveLayer(st);
    renderNodesLayer(st);
    renderPiecesLayer(st);
    renderHintsLayer();
    updateHitCursors(st);
    renderPanels(st);
    renderStatusBanner(st);
    renderHistory(st);
    renderGameOver(st);
  }

  function renderMillsLayer(st) {
    dom.layerMills.innerHTML = '';
    const activeMills = getAllActiveMills(st.board);
    const freshKeys = new Set(st.formedMills.map((m) => m.join(',')));

    for (const { mill } of activeMills) {
      const a = nodeCoords(mill[0]);
      const c = nodeCoords(mill[2]);
      const isFresh = st.pendingCapture && freshKeys.has(mill.join(','));
      dom.layerMills.appendChild(
        svgEl('line', {
          x1: a.cx,
          y1: a.cy,
          x2: c.cx,
          y2: c.cy,
          class: isFresh ? 'mill-beam fresh' : 'mill-beam'
        })
      );
    }
  }

  function renderLastMoveLayer(st) {
    dom.layerLastMove.innerHTML = '';
    const act = st.lastAction;
    if (!act) return;

    if (act.from !== undefined && act.from !== null) {
      const p = nodeCoords(act.from);
      dom.layerLastMove.appendChild(
        svgEl('circle', {
          cx: p.cx,
          cy: p.cy,
          r: 13,
          fill: 'rgba(232, 184, 91, 0.25)',
          stroke: '#d49b35',
          'stroke-width': 2,
          'stroke-dasharray': '4 3'
        })
      );
    }

    if (act.to !== undefined && act.to !== null) {
      const p = nodeCoords(act.to);
      dom.layerLastMove.appendChild(
        svgEl('circle', {
          cx: p.cx,
          cy: p.cy,
          r: PIECE_RADIUS + 5,
          fill: 'none',
          stroke: 'rgba(244, 198, 108, 0.6)',
          'stroke-width': 2.4
        })
      );
    }
  }

  function renderNodesLayer(st) {
    dom.layerNodes.innerHTML = '';
    const validDests =
      app.selectedNode !== null ? new Set(getDestinationsForPiece(st, app.selectedNode)) : new Set();

    const canPlaceHover =
      !app.aiBusy &&
      !app.animating &&
      !isAiTurn() &&
      st.winner === null &&
      !st.pendingCapture &&
      getPlayerPhase(st, st.turn) === 'placing';

    for (let i = 0; i < 24; i++) {
      const { cx, cy } = nodeCoords(i);

      // Carved intersection pit
      dom.layerNodes.appendChild(
        svgEl('circle', {
          cx,
          cy,
          r: 8.5,
          fill: '#3c2616',
          stroke: '#f0d8b2',
          'stroke-opacity': 0.5,
          'stroke-width': 1.4
        })
      );
      dom.layerNodes.appendChild(
        svgEl('circle', {
          cx,
          cy,
          r: 4.5,
          fill: '#23140a'
        })
      );

      // Valid move destination highlight
      if (validDests.has(i)) {
        dom.layerNodes.appendChild(
          svgEl('circle', {
            cx,
            cy,
            r: 15,
            class: 'dest-ring'
          })
        );
      }

      // Subtle ghost piece on hover during placing phase
      if (canPlaceHover && app.hoverNode === i && st.board[i] === EMPTY) {
        const ghost = createStoneGroup(st.turn, cx, cy, { radius: PIECE_RADIUS * 0.94 });
        ghost.setAttribute('class', 'ghost-stone visible');
        dom.layerNodes.appendChild(ghost);
      }
    }
  }

  function renderPiecesLayer(st) {
    dom.layerPieces.innerHTML = '';
    const capturable =
      st.pendingCapture && !isAiTurn() && !app.aiBusy ? new Set(getCapturableNodes(st)) : new Set();

    for (let i = 0; i < 24; i++) {
      const cell = st.board[i];
      if (cell === EMPTY) continue;
      if (app.hiddenAnimatedNode === i) continue;

      const { cx, cy } = nodeCoords(i);
      const isSelected = app.selectedNode === i;
      const offsetY = isSelected ? -4 : 0;

      if (isSelected) {
        dom.layerPieces.appendChild(
          svgEl('circle', {
            cx,
            cy: cy + offsetY,
            r: PIECE_RADIUS + 6,
            class: 'selected-ring'
          })
        );
      }

      const stone = createStoneGroup(cell, cx, cy + offsetY, { lifted: isSelected });
      dom.layerPieces.appendChild(stone);

      // Highlight capturable opponent stones
      if (capturable.has(i)) {
        dom.layerPieces.appendChild(
          svgEl('circle', {
            cx,
            cy,
            r: PIECE_RADIUS + 5.5,
            class: 'capture-ring'
          })
        );
      }
    }
  }

  function renderHintsLayer() {
    dom.layerHints.innerHTML = '';
    if (!app.hint) return;
    const m = app.hint;

    if (m.type === 'place') {
      const p = nodeCoords(m.to);
      dom.layerHints.appendChild(
        svgEl('circle', { cx: p.cx, cy: p.cy, r: 22, class: 'hint-ring' })
      );
    } else if (m.type === 'move') {
      const a = nodeCoords(m.from);
      const b = nodeCoords(m.to);
      dom.layerHints.appendChild(
        svgEl('line', { x1: a.cx, y1: a.cy, x2: b.cx, y2: b.cy, class: 'hint-arrow' })
      );
      dom.layerHints.appendChild(
        svgEl('circle', { cx: a.cx, cy: a.cy, r: PIECE_RADIUS + 5, class: 'hint-ring' })
      );
      dom.layerHints.appendChild(
        svgEl('circle', { cx: b.cx, cy: b.cy, r: 17, class: 'hint-ring' })
      );
    } else if (m.type === 'capture') {
      const p = nodeCoords(m.target);
      dom.layerHints.appendChild(
        svgEl('circle', { cx: p.cx, cy: p.cy, r: PIECE_RADIUS + 7, class: 'hint-ring' })
      );
    }
  }

  function updateHitCursors(st) {
    const interactive = st.winner === null && !isAiTurn() && !app.aiBusy && !app.animating;
    const capturable = st.pendingCapture ? new Set(getCapturableNodes(st)) : null;
    const opp = opponent(st.turn);

    const hits = dom.layerHit.children;
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      hit.classList.remove('disabled', 'protected');
      hit.removeAttribute('title');

      if (!interactive) {
        hit.classList.add('disabled');
        continue;
      }

      if (st.pendingCapture) {
        if (st.board[i] === opp && !capturable.has(i)) {
          hit.classList.add('protected');
        } else if (!capturable.has(i)) {
          hit.classList.add('disabled');
        }
      }
    }
  }

  function renderTray(container, totalUnplaced, colorClass) {
    container.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const pip = document.createElement('span');
      const used = i >= totalUnplaced;
      pip.className = `tray-pip ${colorClass}${used ? ' used' : ''}`;
      container.appendChild(pip);
    }
  }

  function renderPanels(st) {
    const wPhase = getPlayerPhase(st, WHITE);
    const bPhase = getPlayerPhase(st, BLACK);

    dom.whiteName.textContent = t(app.lang, 'white');
    dom.blackName.textContent = t(app.lang, 'black');

    if (app.mode === 'ai') {
      const aiTag = `${t(app.lang, 'ai')} · ${diffLabel(app.difficulty)}`;
      dom.whiteRole.textContent = app.humanSide === WHITE ? t(app.lang, 'you') : aiTag;
      dom.blackRole.textContent = app.humanSide === BLACK ? t(app.lang, 'you') : aiTag;
    } else {
      dom.whiteRole.textContent = 'P1';
      dom.blackRole.textContent = 'P2';
    }

    dom.whitePhase.textContent = phaseLabel(wPhase);
    dom.blackPhase.textContent = phaseLabel(bPhase);
    dom.whitePhase.classList.toggle('flying', wPhase === 'flying');
    dom.blackPhase.classList.toggle('flying', bPhase === 'flying');

    dom.cardWhite.classList.toggle('active', st.winner === null && st.turn === WHITE);
    dom.cardBlack.classList.toggle('active', st.winner === null && st.turn === BLACK);
    dom.cardWhite.classList.toggle('capturing', st.pendingCapture && st.turn === WHITE);
    dom.cardBlack.classList.toggle('capturing', st.pendingCapture && st.turn === BLACK);

    dom.whiteUnplaced.textContent = String(st.unplaced[WHITE]);
    dom.blackUnplaced.textContent = String(st.unplaced[BLACK]);
    dom.whiteBoardCount.textContent = String(st.onBoard[WHITE]);
    dom.blackBoardCount.textContent = String(st.onBoard[BLACK]);
    dom.whiteCaptured.textContent = String(st.captured[WHITE]);
    dom.blackCaptured.textContent = String(st.captured[BLACK]);

    renderTray(dom.whiteTray, st.unplaced[WHITE], 'white');
    renderTray(dom.blackTray, st.unplaced[BLACK], 'black');

    // Undo availability
    dom.btnUndo.disabled = app.undoStack.length === 0 || app.aiBusy || app.animating;
    dom.btnHint.disabled = st.winner !== null || isAiTurn() || app.aiBusy || app.animating;
  }

  function renderStatusBanner(st) {
    dom.statusBanner.classList.remove('capture-mode', 'victory-mode');
    dom.statusDot.className = 'status-dot';

    if (st.winner !== null) {
      dom.statusBanner.classList.add('victory-mode');
      if (st.winner === 'draw') {
        dom.statusDot.classList.add('white');
        dom.statusText.textContent = t(app.lang, 'drawTitle');
      } else {
        dom.statusDot.classList.add(st.winner === WHITE ? 'white' : 'black');
        dom.statusText.textContent = t(app.lang, 'winTitle', { player: playerLabel(st.winner) });
      }
      return;
    }

    if (app.aiBusy) {
      dom.statusDot.classList.add(st.turn === WHITE ? 'white' : 'black');
      dom.statusText.textContent = t(app.lang, 'aiThinking');
      return;
    }

    if (st.pendingCapture) {
      dom.statusBanner.classList.add('capture-mode');
      dom.statusDot.classList.add('capture');
      dom.statusText.textContent = t(app.lang, 'turnCapture', { player: playerLabel(st.turn) });
      return;
    }

    dom.statusDot.classList.add(st.turn === WHITE ? 'white' : 'black');
    const phase = getPlayerPhase(st, st.turn);
    const key = phase === 'placing' ? 'turnPlace' : phase === 'flying' ? 'turnFly' : 'turnMove';
    dom.statusText.textContent = t(app.lang, key, { player: playerLabel(st.turn) });
  }

  function renderHistory(st) {
    dom.moveCounter.textContent = String(st.history.length);
    if (st.history.length === 0) {
      dom.moveHistory.innerHTML = `<p class="empty-history">${t(app.lang, 'noMovesYet')}</p>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < st.history.length; i += 2) {
      const wMove = st.history[i];
      const bMove = st.history[i + 1];
      const row = document.createElement('div');
      row.className = 'history-row';

      const num = document.createElement('span');
      num.className = 'history-num';
      num.textContent = `${Math.floor(i / 2) + 1}.`;

      const wSpan = document.createElement('span');
      wSpan.className = `history-move${wMove.capture !== null ? ' has-capture' : ''}`;
      wSpan.textContent = wMove.notation;

      const bSpan = document.createElement('span');
      bSpan.className = `history-move${bMove && bMove.capture !== null ? ' has-capture' : ''}`;
      bSpan.textContent = bMove ? bMove.notation : '';

      row.append(num, wSpan, bSpan);
      frag.appendChild(row);
    }

    dom.moveHistory.innerHTML = '';
    dom.moveHistory.appendChild(frag);
    dom.moveHistory.scrollTop = dom.moveHistory.scrollHeight;
  }

  function renderGameOver(st) {
    if (st.winner === null || app.overlayDismissed) {
      dom.gameoverOverlay.classList.add('hidden');
      return;
    }

    dom.gameoverOverlay.classList.remove('hidden');
    dom.btnSwapRematch.classList.toggle('hidden', app.mode !== 'ai');

    if (st.winner === 'draw') {
      dom.gameoverCrest.className = 'gameover-crest stone-white';
      dom.gameoverTitle.textContent = t(app.lang, 'drawTitle');
      dom.gameoverReason.textContent =
        st.winReason === 'repetition' ? t(app.lang, 'drawRepetition') : t(app.lang, 'drawFifty');
    } else {
      const loser = opponent(st.winner);
      dom.gameoverCrest.className = `gameover-crest ${st.winner === WHITE ? 'stone-white' : 'stone-black'}`;
      dom.gameoverTitle.textContent = t(app.lang, 'winTitle', { player: playerLabel(st.winner) });
      const reasonKey =
        st.winReason === 'blocked'
          ? 'winBlocked'
          : st.winReason === 'resign'
          ? 'winResign'
          : 'winPieces';
      dom.gameoverReason.textContent = t(app.lang, reasonKey, { loser: playerLabel(loser) });
    }
  }

  /* ========================================================================
     Animations & Toast Feedback
     ======================================================================== */
  function showMillToast(isDouble) {
    dom.millToast.textContent = isDouble
      ? t(app.lang, 'doubleMillBanner')
      : t(app.lang, 'millBanner');
    dom.millToast.classList.add('show');
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(() => {
      dom.millToast.classList.remove('show');
    }, 1500);
  }

  function animatePieceMove(player, fromId, toId, flying, onComplete) {
    app.animating = true;
    app.hiddenAnimatedNode = toId;
    render();

    const start = nodeCoords(fromId);
    const end = nodeCoords(toId);
    const duration = flying ? 320 : 210;
    const t0 = performance.now();

    const stone = createStoneGroup(player, start.cx, start.cy, { lifted: flying });
    dom.layerAnim.innerHTML = '';
    dom.layerAnim.appendChild(stone);

    function step(now) {
      const raw = Math.min(1, (now - t0) / duration);
      // Smooth ease-out cubic
      const p = 1 - Math.pow(1 - raw, 3);
      const x = start.cx + (end.cx - start.cx) * p;
      const arcLift = flying ? Math.sin(raw * Math.PI) * 28 : Math.sin(raw * Math.PI) * 6;
      const y = start.cy + (end.cy - start.cy) * p - arcLift;
      const scale = flying ? 1 + Math.sin(raw * Math.PI) * 0.14 : 1;

      stone.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);

      if (raw < 1) {
        requestAnimationFrame(step);
      } else {
        dom.layerAnim.innerHTML = '';
        app.hiddenAnimatedNode = null;
        app.animating = false;
        onComplete();
      }
    }

    requestAnimationFrame(step);
  }

  /* ========================================================================
     Game Interactions
     ======================================================================== */
  function clearHint() {
    app.hint = null;
    dom.hintBanner.classList.add('hidden');
    dom.hintBanner.textContent = '';
  }

  function pushUndoSnapshot() {
    app.undoStack.push(cloneState(app.state));
    if (app.undoStack.length > 80) {
      app.undoStack.shift();
    }
  }

  function commitAction(action, { isHuman = true } = {}) {
    clearHint();
    const prevState = app.state;
    const actingPlayer = prevState.turn;

    if (isHuman && !prevState.pendingCapture) {
      pushUndoSnapshot();
    }

    const nextState = applyAction(prevState, action);
    app.state = nextState;
    app.selectedNode = null;

    const afterVisual = () => {
      if (action.type === 'place') {
        Sound.playPlace();
      } else if (action.type === 'move') {
        Sound.playMove(Boolean(nextState.lastAction && nextState.lastAction.flying));
      } else if (action.type === 'capture') {
        Sound.playCapture();
      }

      if (nextState.pendingCapture) {
        const isDouble = nextState.formedMills.length >= 2;
        Sound.playMill(isDouble);
        showMillToast(isDouble);
      }

      if (nextState.winner !== null) {
        app.overlayDismissed = false;
        if (nextState.winner !== 'draw') {
          Sound.playVictory();
        }
      }

      render();
      maybeScheduleAI();
    };

    if (action.type === 'move') {
      const isFly = Boolean(nextState.lastAction && nextState.lastAction.flying);
      animatePieceMove(actingPlayer, action.from, action.to, isFly, afterVisual);
    } else {
      afterVisual();
    }
  }

  function handleNodeHover(nodeId) {
    if (app.hoverNode === nodeId) return;
    app.hoverNode = nodeId;
    if (
      !app.aiBusy &&
      !app.animating &&
      !isAiTurn() &&
      app.state.winner === null &&
      !app.state.pendingCapture &&
      getPlayerPhase(app.state, app.state.turn) === 'placing'
    ) {
      renderNodesLayer(app.state);
    }
  }

  function handleNodeClick(nodeId) {
    const st = app.state;
    if (st.winner !== null || isAiTurn() || app.aiBusy || app.animating) return;

    // 1. Capture mode
    if (st.pendingCapture) {
      const capturable = getCapturableNodes(st);
      if (capturable.includes(nodeId)) {
        commitAction({ type: 'capture', target: nodeId }, { isHuman: true });
      } else {
        Sound.playInvalid();
        if (st.board[nodeId] === opponent(st.turn)) {
          dom.hintBanner.textContent = t(app.lang, 'protectedHint');
          dom.hintBanner.classList.remove('hidden');
        }
      }
      return;
    }

    const phase = getPlayerPhase(st, st.turn);

    // 2. Placing phase
    if (phase === 'placing') {
      if (st.board[nodeId] === EMPTY) {
        commitAction({ type: 'place', to: nodeId }, { isHuman: true });
      } else {
        Sound.playInvalid();
      }
      return;
    }

    // 3. Moving / Flying phase
    if (st.board[nodeId] === st.turn) {
      if (app.selectedNode === nodeId) {
        app.selectedNode = null;
      } else {
        const dests = getDestinationsForPiece(st, nodeId);
        if (dests.length > 0) {
          app.selectedNode = nodeId;
          Sound.playSelect();
        } else {
          Sound.playInvalid();
        }
      }
      render();
      return;
    }

    if (app.selectedNode !== null && st.board[nodeId] === EMPTY) {
      const dests = getDestinationsForPiece(st, app.selectedNode);
      if (dests.includes(nodeId)) {
        commitAction({ type: 'move', from: app.selectedNode, to: nodeId }, { isHuman: true });
      } else {
        Sound.playInvalid();
      }
    }
  }

  /* ========================================================================
     AI Scheduling
     ======================================================================== */
  function cancelAI() {
    clearTimeout(app.aiTimer);
    app.aiTimer = null;
    app.aiBusy = false;
  }

  function maybeScheduleAI() {
    if (!isAiTurn() || app.animating) return;
    if (app.aiBusy) return;

    app.aiBusy = true;
    renderStatusBanner(app.state);
    renderPanels(app.state);

    const delay = app.state.pendingCapture ? 460 : 380;
    app.aiTimer = setTimeout(() => {
      app.aiTimer = null;
      if (!isAiTurn()) {
        app.aiBusy = false;
        render();
        return;
      }

      const result = AI.chooseMove(app.state, app.difficulty);
      app.aiBusy = false;

      if (!result || !result.move) {
        render();
        return;
      }

      const move = result.move;
      if (move.type === 'capture') {
        commitAction({ type: 'capture', target: move.target }, { isHuman: false });
      } else {
        // Perform the base place/move first; if a mill forms, maybeScheduleAI will naturally
        // trigger the capture step after a brief readable beat so the player sees the mill!
        commitAction(
          { type: move.type, from: move.from, to: move.to },
          { isHuman: false }
        );
      }
    }, delay);
  }

  /* ========================================================================
     Controls: New Game, Undo, Hint, Mode, Language, Rules Modal
     ======================================================================== */
  function startNewGame() {
    cancelAI();
    app.animating = false;
    app.hiddenAnimatedNode = null;
    dom.layerAnim.innerHTML = '';
    app.state = createInitialState({ flyingEnabled: app.flyingEnabled });
    app.undoStack = [];
    app.selectedNode = null;
    app.overlayDismissed = false;
    clearHint();
    render();
    maybeScheduleAI();
  }

  function handleUndo() {
    if (app.undoStack.length === 0 || app.aiBusy || app.animating) return;
    cancelAI();
    clearHint();
    app.selectedNode = null;
    app.overlayDismissed = false;
    app.state = app.undoStack.pop();
    Sound.playSelect();
    render();
  }

  function handleHint() {
    if (app.state.winner !== null || isAiTurn() || app.aiBusy || app.animating) return;
    const result = AI.chooseMove(app.state, 'hard');
    if (!result || !result.move) return;

    const m = result.move;
    app.hint = m;
    Sound.playSelect();

    if (m.type === 'place') {
      dom.hintBanner.textContent = t(app.lang, 'hintPlace', { to: NODES[m.to].label });
    } else if (m.type === 'move') {
      dom.hintBanner.textContent = t(app.lang, 'hintMove', {
        from: NODES[m.from].label,
        to: NODES[m.to].label
      });
    } else if (m.type === 'capture') {
      dom.hintBanner.textContent = t(app.lang, 'hintCapture', { target: NODES[m.target].label });
    }

    dom.hintBanner.classList.remove('hidden');
    renderHintsLayer();
  }

  function applyTranslations() {
    const lang = app.lang;
    document.documentElement.lang = lang;
    dom.title.textContent = t(lang, 'title');
    dom.subtitle.textContent = t(lang, 'subtitle');

    dom.btnModeAi.textContent = t(lang, 'modeAi');
    dom.btnModeLocal.textContent = t(lang, 'modeLocal');
    dom.diffBtns.forEach((btn) => {
      const d = btn.getAttribute('data-diff');
      btn.textContent = diffLabel(d);
    });

    dom.btnLang.textContent = lang === 'en' ? 'DE' : 'EN';
    dom.btnRules.textContent = t(lang, 'rules');
    dom.btnSound.title = app.soundEnabled ? t(lang, 'soundOn') : t(lang, 'soundOff');

    dom.lblWhiteReserve.textContent = t(lang, 'reserve');
    dom.lblBlackReserve.textContent = t(lang, 'reserve');
    dom.lblWhiteBoard.textContent = t(lang, 'onBoard');
    dom.lblBlackBoard.textContent = t(lang, 'onBoard');
    dom.lblWhiteCaptured.textContent = t(lang, 'captured');
    dom.lblBlackCaptured.textContent = t(lang, 'captured');

    dom.lblPlayAs.textContent = t(lang, 'playAs');
    dom.btnSideWhite.textContent = t(lang, 'white');
    dom.btnSideBlack.textContent = t(lang, 'black');
    dom.lblFlyingRule.textContent = t(lang, 'flyingRule');
    dom.lblCoords.textContent = t(lang, 'showCoords');

    dom.lblUndo.textContent = t(lang, 'undo');
    dom.lblHint.textContent = t(lang, 'hint');
    dom.lblNewGame.textContent = t(lang, 'newGame');
    dom.lblMoveLog.textContent = t(lang, 'moveLog');

    dom.btnRematch.textContent = t(lang, 'rematch');
    dom.btnSwapRematch.textContent = t(lang, 'swapSides');
    dom.btnInspectBoard.textContent = t(lang, 'viewBoard');

    // Rules modal content
    dom.rulesModalTitle.textContent = t(lang, 'rulesTitle');
    dom.btnCloseRulesFooter.textContent = t(lang, 'close');
    const phases = t(lang, 'rulesPhases');
    dom.rulesModalBody.innerHTML = `
      <p>${t(lang, 'rulesIntro')}</p>
      <div class="rules-phase-list">
        ${phases
          .map(
            (p) => `
          <div class="rules-phase-item">
            <strong>${p.name}</strong>
            <span>${p.desc}</span>
          </div>`
          )
          .join('')}
      </div>
      <h3>${t(lang, 'rulesMillTitle')}</h3>
      <p>${t(lang, 'rulesMillDesc')}</p>
      <h3>${t(lang, 'rulesWinTitle')}</h3>
      <p>${t(lang, 'rulesWinDesc')}</p>
    `;
  }

  function bindEvents() {
    dom.btnModeAi.addEventListener('click', () => {
      if (app.mode === 'ai') return;
      app.mode = 'ai';
      dom.btnModeAi.classList.add('active');
      dom.btnModeLocal.classList.remove('active');
      dom.difficultyGroup.classList.remove('hidden');
      dom.rowPlayAs.classList.remove('hidden');
      startNewGame();
    });

    dom.btnModeLocal.addEventListener('click', () => {
      if (app.mode === 'local') return;
      app.mode = 'local';
      dom.btnModeLocal.classList.add('active');
      dom.btnModeAi.classList.remove('active');
      dom.difficultyGroup.classList.add('hidden');
      dom.rowPlayAs.classList.add('hidden');
      startNewGame();
    });

    dom.diffBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        app.difficulty = btn.getAttribute('data-diff');
        dom.diffBtns.forEach((b) => b.classList.toggle('active', b === btn));
        render();
      });
    });

    dom.btnSideWhite.addEventListener('click', () => {
      if (app.humanSide === WHITE) return;
      app.humanSide = WHITE;
      dom.btnSideWhite.classList.add('active');
      dom.btnSideBlack.classList.remove('active');
      startNewGame();
    });

    dom.btnSideBlack.addEventListener('click', () => {
      if (app.humanSide === BLACK) return;
      app.humanSide = BLACK;
      dom.btnSideBlack.classList.add('active');
      dom.btnSideWhite.classList.remove('active');
      startNewGame();
    });

    dom.chkFlying.addEventListener('change', () => {
      app.flyingEnabled = dom.chkFlying.checked;
      app.state.flyingEnabled = app.flyingEnabled;
      render();
    });

    dom.chkCoords.addEventListener('change', () => {
      app.showCoords = dom.chkCoords.checked;
      render();
    });

    dom.btnLang.addEventListener('click', () => {
      app.lang = app.lang === 'en' ? 'de' : 'en';
      applyTranslations();
      render();
    });

    dom.btnSound.addEventListener('click', () => {
      app.soundEnabled = !app.soundEnabled;
      Sound.setEnabled(app.soundEnabled);
      dom.soundIcon.textContent = app.soundEnabled ? '🔊' : '🔇';
      dom.btnSound.title = app.soundEnabled ? t(app.lang, 'soundOn') : t(app.lang, 'soundOff');
    });

    dom.btnUndo.addEventListener('click', handleUndo);
    dom.btnHint.addEventListener('click', handleHint);
    dom.btnNewGame.addEventListener('click', startNewGame);

    dom.btnRematch.addEventListener('click', startNewGame);
    dom.btnSwapRematch.addEventListener('click', () => {
      app.humanSide = opponent(app.humanSide);
      dom.btnSideWhite.classList.toggle('active', app.humanSide === WHITE);
      dom.btnSideBlack.classList.toggle('active', app.humanSide === BLACK);
      startNewGame();
    });
    dom.btnInspectBoard.addEventListener('click', () => {
      app.overlayDismissed = true;
      renderGameOver(app.state);
    });

    // Rules modal
    const openRules = () => dom.rulesModal.classList.remove('hidden');
    const closeRules = () => dom.rulesModal.classList.add('hidden');
    dom.btnRules.addEventListener('click', openRules);
    dom.btnCloseRules.addEventListener('click', closeRules);
    dom.btnCloseRulesFooter.addEventListener('click', closeRules);
    dom.rulesModal.addEventListener('click', (e) => {
      if (e.target === dom.rulesModal) closeRules();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.rulesModal.classList.contains('hidden')) {
          closeRules();
        } else if (app.selectedNode !== null) {
          app.selectedNode = null;
          render();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    });
  }

  // Bootstrap
  buildStaticBoard();
  bindEvents();
  applyTranslations();
  render();
})();
