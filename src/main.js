import { createGame } from './game.js';

const canvas = document.getElementById('game-canvas');
if (!canvas) {
  throw new Error('Missing #game-canvas element.');
}

const game = createGame(canvas);
game.start();
