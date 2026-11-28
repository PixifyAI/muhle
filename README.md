# Mühle (Nine Men's Morris)

A classic German two-player strategy board game (**Mühle** / **Nine Men's Morris**) built with zero build step, featuring a handcrafted walnut-and-maple SVG board, online multiplayer by room code, an alpha-beta AI opponent, procedural wooden sound effects, and a bilingual English / Deutsch interface.

## Features

- **Play Online with a Friend (Room Code or Invite Link)**:
  - Click **Online → Create Room** to generate a 6-character code (e.g. `K7M-4Q2`) and copyable invite link (`?room=K7M4Q2`).
  - Uses **WebRTC peer-to-peer (PeerJS)** so it works directly on **Vercel** static hosting with zero backend database needed, plus an automatic built-in HTTP/SSE room relay fallback when running `npm start` locally.
  - Real-time move sync, slide/fly animations, resign, and mutual rematch / side-swap support.
- **Authentic Mühle Rules**:
  - 3 concentric squares, 24 intersections (`a1`–`g7`), 9 stones per player.
  - All three phases: **Placing (*Setzphase*)**, **Moving (*Zugphase*)**, and toggleable **Flying (*Sprungphase*)** when down to 3 stones.
  - Mill detection (including *Doppelmühle*) with protected-mill capture rules and the all-in-mill exception.
  - Win detection (opponent reduced to 2 stones or completely blocked) and draw detection (threefold repetition and 50 moves without a capture).
- **Play vs AI or Local 2 Players**:
  - 3 AI difficulty levels (**Casual**, **Club**, **Master**) powered by iterative-deepening minimax with alpha-beta pruning.
  - Play as White or Black, with in-game **Hint** and **Undo** (`Ctrl+Z`).
- **Crafted UI & Audio**:
  - Interactive SVG wooden board with lathe-turned stones, smooth animations, glowing mill beams, and move history in algebraic notation.
  - Procedural Web Audio wooden percussion and mill chime (muteable).
  - Instant **English / Deutsch** language switcher and built-in Rules modal.

## Deploy to Vercel

Import this GitHub repository in Vercel and deploy directly — no build command or environment variables required (`vercel.json` is preconfigured).

## Local Development

```bash
npm start
```

Then visit `http://127.0.0.1:4173`.

## Running Tests

```bash
npm test
```
