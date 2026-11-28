/* ==========================================================================
   Mühle (Nine Men's Morris) — Bilingual Strings (English / Deutsch)
   ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MuhleI18n = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STRINGS = {
    en: {
      title: 'Mühle',
      subtitle: "Nine Men's Morris",
      white: 'White',
      black: 'Black',
      you: 'You',
      ai: 'AI',
      friend: 'Friend',
      modeAi: 'vs AI',
      modeLocal: '2 Players',
      modeOnline: 'Online',
      diffEasy: 'Casual',
      diffMedium: 'Club',
      diffHard: 'Master',
      phasePlacing: 'Placing',
      phaseMoving: 'Moving',
      phaseFlying: 'Flying',
      reserve: 'In Hand',
      onBoard: 'On Board',
      captured: 'Captured',
      turnPlace: '{player} to place a piece',
      turnMove: '{player} to move a piece',
      turnFly: '{player} may fly any piece to any empty spot',
      turnCapture: 'Mühle! {player} must remove an opponent piece',
      aiThinking: 'AI is thinking…',
      protectedHint: 'Protected — part of a mill',
      undo: 'Undo',
      hint: 'Hint',
      resign: 'Resign',
      newGame: 'New Game',
      rules: 'Rules',
      soundOn: 'Sound On',
      soundOff: 'Muted',
      playAs: 'Play as',
      flyingRule: 'Flying at 3 pieces',
      showCoords: 'Coordinates',
      moveLog: 'Move History',
      noMovesYet: 'Place your first stone on any intersection.',
      hintPlace: 'Suggested: Place on {to}',
      hintMove: 'Suggested: Move {from} → {to}',
      hintCapture: 'Suggested: Capture {target}',
      doubleMillBanner: 'Double Mühle!',
      millBanner: 'Mühle!',
      winTitle: '{player} Wins!',
      drawTitle: 'Draw!',
      winPieces: '{loser} has fewer than 3 pieces remaining.',
      winBlocked: '{loser} has no legal moves left.',
      winResign: '{loser} resigned.',
      drawRepetition: 'Threefold position repetition.',
      drawFifty: '50 moves without a capture.',
      rematch: 'Play Again',
      viewBoard: 'Inspect Board',
      swapSides: 'Swap Sides',
      // Online multiplayer
      onlineTitle: 'Play with a Friend',
      onlineHint: 'Create a room and share the code or link with your friend.',
      createRoom: 'Create Room',
      orJoin: 'or join with a code',
      codePlaceholder: 'Enter code (e.g. K7M-4Q2)',
      joinRoom: 'Join',
      roomCodeLabel: 'Room Code',
      copyCode: 'Copy Code',
      copyLink: 'Copy Invite Link',
      copied: 'Copied!',
      leaveRoom: 'Leave Room',
      statusIdle: 'Create or join a room to play online',
      statusConnecting: 'Connecting to room…',
      statusWaiting: 'Waiting for friend to join room {code}…',
      statusConnected: 'Connected',
      statusDisconnected: 'Friend disconnected from the room',
      onlineYourTurn: 'Your turn — {detail}',
      onlineOppTurn: 'Waiting for {player}…',
      rematchSent: 'Rematch request sent…',
      rematchIncoming: 'Friend wants a rematch!',
      acceptRematch: 'Accept',
      rulesTitle: 'How to Play Mühle (Nine Men’s Morris)',
      rulesIntro:
        'Mühle is a classic German two-player strategy game played on three concentric squares with 24 intersections. Each player starts with 9 stones.',
      rulesPhases: [
        {
          name: '1. Placing (Setzphase)',
          desc: 'Players take turns placing one stone on any empty intersection until all 9 stones per player are placed.'
        },
        {
          name: '2. Moving (Zugphase)',
          desc: 'Slide one of your stones along a line to an adjacent empty intersection.'
        },
        {
          name: '3. Flying (Sprungphase)',
          desc: 'When reduced to exactly 3 stones (with Flying enabled), your stones may jump to any empty intersection on the board.'
        }
      ],
      rulesMillTitle: 'Forming a Mill (Mühle) & Capturing',
      rulesMillDesc:
        'Align 3 of your stones in a straight row along any board line to form a mill. Immediately remove one of your opponent’s stones from the board. Stones currently inside an opponent’s mill are protected and cannot be removed unless every opponent stone is part of a mill.',
      rulesWinTitle: 'Winning the Game',
      rulesWinDesc:
        'Win by reducing your opponent to 2 stones or by blocking all of their stones so they have no legal move. Threefold repetition or 50 moves without a capture ends in a draw.',
      close: 'Close'
    },
    de: {
      title: 'Mühle',
      subtitle: 'Das klassische Strategiespiel',
      white: 'Weiß',
      black: 'Schwarz',
      you: 'Du',
      ai: 'KI',
      friend: 'Freund',
      modeAi: 'gegen KI',
      modeLocal: '2 Spieler',
      modeOnline: 'Online',
      diffEasy: 'Leicht',
      diffMedium: 'Mittel',
      diffHard: 'Meister',
      phasePlacing: 'Setzphase',
      phaseMoving: 'Zugphase',
      phaseFlying: 'Sprungphase',
      reserve: 'Auf der Hand',
      onBoard: 'Auf dem Brett',
      captured: 'Geschlagen',
      turnPlace: '{player} setzt einen Stein',
      turnMove: '{player} zieht einen Stein',
      turnFly: '{player} darf beliebig springen',
      turnCapture: 'Mühle! {player} schlägt einen gegnerischen Stein',
      aiThinking: 'KI überlegt…',
      protectedHint: 'Geschützt — Teil einer Mühle',
      undo: 'Zurück',
      hint: 'Tipp',
      resign: 'Aufgeben',
      newGame: 'Neues Spiel',
      rules: 'Regeln',
      soundOn: 'Ton an',
      soundOff: 'Stumm',
      playAs: 'Spiele als',
      flyingRule: 'Springen bei 3 Steinen',
      showCoords: 'Koordinaten',
      moveLog: 'Zugverlauf',
      noMovesYet: 'Setze den ersten Stein auf einen beliebigen Kreuzungspunkt.',
      hintPlace: 'Empfehlung: Setze auf {to}',
      hintMove: 'Empfehlung: Ziehe {from} → {to}',
      hintCapture: 'Empfehlung: Schlage {target}',
      doubleMillBanner: 'Doppelmühle!',
      millBanner: 'Mühle!',
      winTitle: '{player} gewinnt!',
      drawTitle: 'Unentschieden!',
      winPieces: '{loser} hat weniger als 3 Steine übrig.',
      winBlocked: '{loser} hat keinen gültigen Zug mehr.',
      winResign: '{loser} hat aufgegeben.',
      drawRepetition: 'Dreifache Stellungswiederholung.',
      drawFifty: '50 Züge ohne geschlagenen Stein.',
      rematch: 'Nochmal spielen',
      viewBoard: 'Brett ansehen',
      swapSides: 'Seiten tauschen',
      // Online multiplayer
      onlineTitle: 'Mit Freunden spielen',
      onlineHint: 'Erstelle einen Raum und teile den Code oder Einladungslink.',
      createRoom: 'Raum erstellen',
      orJoin: 'oder mit Code beitreten',
      codePlaceholder: 'Code eingeben (z.B. K7M-4Q2)',
      joinRoom: 'Beitreten',
      roomCodeLabel: 'Raumcode',
      copyCode: 'Code kopieren',
      copyLink: 'Link kopieren',
      copied: 'Kopiert!',
      leaveRoom: 'Raum verlassen',
      statusIdle: 'Erstelle oder tritt einem Online-Raum bei',
      statusConnecting: 'Verbinde mit Raum…',
      statusWaiting: 'Warte auf Freund in Raum {code}…',
      statusConnected: 'Verbunden',
      statusDisconnected: 'Freund hat den Raum verlassen',
      onlineYourTurn: 'Du bist dran — {detail}',
      onlineOppTurn: 'Warte auf {player}…',
      rematchSent: 'Revanche angefragt…',
      rematchIncoming: 'Freund möchte eine Revanche!',
      acceptRematch: 'Annehmen',
      rulesTitle: 'Spielregeln — Mühle',
      rulesIntro:
        'Mühle ist ein klassisches deutsches Strategiespiel für zwei Personen auf drei konzentrischen Quadraten mit 24 Punkten. Jeder Spieler beginnt mit 9 Steinen.',
      rulesPhases: [
        {
          name: '1. Setzphase',
          desc: 'Abwechselnd wird je ein Stein auf einen freien Kreuzungspunkt gesetzt, bis alle 9 Steine im Spiel sind.'
        },
        {
          name: '2. Zugphase',
          desc: 'Ein eigener Stein wird entlang einer Linie auf einen direkt benachbarten freien Punkt gezogen.'
        },
        {
          name: '3. Sprungphase',
          desc: 'Wer nur noch 3 Steine hat (bei aktivierter Sprungregel), darf mit jedem Stein auf jeden beliebigen freien Punkt springen.'
        }
      ],
      rulesMillTitle: 'Mühle & Schlagen',
      rulesMillDesc:
        'Drei eigene Steine in einer geraden Linie bilden eine Mühle. Dafür darf sofort ein gegnerischer Stein vom Brett genommen werden. Steine in einer gegnerischen Mühle sind geschützt — außer alle gegnerischen Steine stehen in Mühlen.',
      rulesWinTitle: 'Spielende',
      rulesWinDesc:
        'Es gewinnt, wer den Gegner auf 2 Steine reduziert oder alle gegnerischen Steine vollständig blockiert. Dreifache Wiederholung oder 50 Züge ohne Schlag enden unentschieden.',
      close: 'Schließen'
    }
  };

  function t(lang, key, vars) {
    const dict = STRINGS[lang] || STRINGS.en;
    let value = dict[key] !== undefined ? dict[key] : STRINGS.en[key];
    if (typeof value === 'string' && vars) {
      for (const k of Object.keys(vars)) {
        value = value.replace(new RegExp(`\\{${k}\\}`, 'g'), vars[k]);
      }
    }
    return value;
  }

  return { STRINGS, t };
});
