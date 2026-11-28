# Mühle (Nine Men's Morris)

A classic German two-player strategy board game (**Mühle** / **Nine Men's Morris**) built with zero dependencies, featuring a handcrafted walnut-and-maple SVG board, an alpha-beta AI opponent, procedural wooden sound effects, and a bilingual English / Deutsch interface.

## Features

- **Authentic Mühle Rules**:
  - 3 concentric squares, 24 intersections (`a1`–`g7`), 9 stones per player.
  - All three phases: **Placing (*Setzphase*)**, **Moving (*Zugphase*)**, and toggleable **Flying (*Sprungphase*)** when down to 3 stones.
  - Mill detection (including *Doppelmühle*) with protected-mill capture rules and the all-in-mill exception.
  - Win detection (opponent reduced to 2 stones or completely blocked) and draw detection (threefold repetition and 50 moves without a capture).
- **Play vs AI or Local 2 Players**:
  - 3 AI difficulty levels (**Casual**, **Club**, **Master**) powered by iterative-deepening minimax with alpha-beta pruning.
  - Play as White or Black, with in-game **Hint** and **Undo** (`Ctrl+Z`).
- **Crafted UI & Audio**:
  - Interactive SVG wooden board with lathe-turned stones, smooth slide/fly animations, glowing mill beams, and move history in algebraic notation.
  - Procedural Web Audio wooden percussion and mill chime (muteable).
  - Instant **English / Deutsch** language switcher and built-in Rules modal.

## Getting Started

Open `index.html` directly in your browser, or run the built-in static server:

```bash
npm start
```

Then visit `http://127.0.0.1:4173`.

## Running Tests

```bash
npm test
```
