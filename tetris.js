'use strict';

// ── Constants ───────────────────────────────────────────────────────────────

const COLS = 10;
const ROWS = 20;
const BLOCK = 30; // px per cell

const COLORS = [
  null,
  '#00cfcf', // I – cyan
  '#2020e0', // J – blue
  '#e07010', // L – orange
  '#e0e020', // O – yellow
  '#20c040', // S – green
  '#c020c0', // T – purple
  '#e02020', // Z – red
];

const PIECES = [
  null,
  // I
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  // J
  [[2,0,0],[2,2,2],[0,0,0]],
  // L
  [[0,0,3],[3,3,3],[0,0,0]],
  // O
  [[4,4],[4,4]],
  // S
  [[0,5,5],[5,5,0],[0,0,0]],
  // T
  [[0,6,0],[6,6,6],[0,0,0]],
  // Z
  [[7,7,0],[0,7,7],[0,0,0]],
];

const POINTS = [0, 100, 300, 500, 800];
const SPEEDS = [800, 700, 600, 500, 400, 300, 220, 160, 110, 70, 50];

// ── Canvas setup ─────────────────────────────────────────────────────────────

const canvas = document.getElementById('tetris');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-piece');
const nextCtx = nextCanvas.getContext('2d');

// ── Game state ───────────────────────────────────────────────────────────────

let board, piece, nextPiece;
let score, level, lines;
let gameRunning, gamePaused, gameOver;
let dropTimer, dropInterval;
let lastTime = 0;
let animFrame;

// ── Board helpers ─────────────────────────────────────────────────────────────

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function rotate(matrix) {
  const N = matrix.length;
  return matrix.map((row, r) => row.map((_, c) => matrix[N - 1 - c][r]));
}

function isValid(b, p, offsetX = 0, offsetY = 0) {
  for (let r = 0; r < p.matrix.length; r++) {
    for (let c = 0; c < p.matrix[r].length; c++) {
      if (!p.matrix[r][c]) continue;
      const newX = p.x + c + offsetX;
      const newY = p.y + r + offsetY;
      if (newX < 0 || newX >= COLS || newY >= ROWS) return false;
      if (newY >= 0 && b[newY][newX]) return false;
    }
  }
  return true;
}

function mergePiece() {
  piece.matrix.forEach((row, r) => {
    row.forEach((val, c) => {
      if (val) board[piece.y + r][piece.x + c] = val;
    });
  });
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(cell => cell !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++; // re-check same row index
    }
  }
  if (cleared > 0) {
    lines += cleared;
    score += POINTS[cleared] * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = SPEEDS[Math.min(level - 1, SPEEDS.length - 1)];
    updateUI();
  }
}

// ── Piece factory ─────────────────────────────────────────────────────────────

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const matrix = PIECES[type].map(row => [...row]);
  return {
    type,
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: 0,
  };
}

function spawnPiece() {
  piece = nextPiece || randomPiece();
  nextPiece = randomPiece();
  drawNext();

  if (!isValid(board, piece)) {
    endGame();
  }
}

// ── Input handling ────────────────────────────────────────────────────────────

document.addEventListener('keydown', e => {
  if (!gameRunning || gameOver) {
    if (e.key === 'Enter' || e.key === ' ') startGame();
    return;
  }

  if (e.key === 'p' || e.key === 'P') {
    togglePause();
    return;
  }

  if (gamePaused) return;

  switch (e.key) {
    case 'ArrowLeft':
      if (isValid(board, piece, -1, 0)) piece.x--;
      break;
    case 'ArrowRight':
      if (isValid(board, piece, 1, 0)) piece.x++;
      break;
    case 'ArrowDown':
      if (isValid(board, piece, 0, 1)) { piece.y++; score++; }
      else lockPiece();
      break;
    case 'ArrowUp': {
      const rotated = rotate(piece.matrix);
      const old = piece.matrix;
      piece.matrix = rotated;
      // wall kick
      if (!isValid(board, piece)) {
        if (isValid(board, piece, 1, 0)) piece.x++;
        else if (isValid(board, piece, -1, 0)) piece.x--;
        else piece.matrix = old;
      }
      break;
    }
    case ' ':
      hardDrop();
      e.preventDefault();
      break;
  }

  draw();
});

// ── Game logic ────────────────────────────────────────────────────────────────

function hardDrop() {
  let drop = 0;
  while (isValid(board, piece, 0, 1)) { piece.y++; drop++; }
  score += drop * 2;
  lockPiece();
}

function lockPiece() {
  mergePiece();
  clearLines();
  spawnPiece();
  dropTimer = 0;
}

function gameLoop(timestamp) {
  if (!gameRunning || gamePaused) {
    lastTime = timestamp;
    animFrame = requestAnimationFrame(gameLoop);
    return;
  }

  const delta = timestamp - lastTime;
  lastTime = timestamp;
  dropTimer += delta;

  if (dropTimer >= dropInterval) {
    dropTimer = 0;
    if (isValid(board, piece, 0, 1)) {
      piece.y++;
    } else {
      lockPiece();
    }
  }

  draw();
  if (gameRunning) animFrame = requestAnimationFrame(gameLoop);
}

function startGame() {
  board = createBoard();
  score = 0; level = 1; lines = 0;
  dropInterval = SPEEDS[0];
  dropTimer = 0;
  gameOver = false;
  gamePaused = false;
  gameRunning = true;

  nextPiece = randomPiece();
  spawnPiece();
  updateUI();
  hideOverlay();

  cancelAnimationFrame(animFrame);
  lastTime = performance.now();
  animFrame = requestAnimationFrame(gameLoop);
}

function endGame() {
  gameRunning = false;
  gameOver = true;
  showOverlay('GAME OVER', `Score: ${score}<br>Level: ${level}<br><br>Enter / Space zum Neustart`);
}

function togglePause() {
  if (!gameRunning) return;
  gamePaused = !gamePaused;
  if (gamePaused) {
    showOverlay('PAUSE', 'P zum Weiterspielen');
  } else {
    hideOverlay();
  }
}

// ── Drawing ───────────────────────────────────────────────────────────────────

function drawBlock(context, x, y, colorIndex, size = BLOCK) {
  const color = COLORS[colorIndex];
  const px = x * size;
  const py = y * size;

  // main fill
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);

  // highlight
  context.fillStyle = 'rgba(255,255,255,0.25)';
  context.fillRect(px + 1, py + 1, size - 2, 4);
  context.fillRect(px + 1, py + 1, 4, size - 2);

  // shadow
  context.fillStyle = 'rgba(0,0,0,0.3)';
  context.fillRect(px + 1, py + size - 5, size - 2, 4);
  context.fillRect(px + size - 5, py + 1, 4, size - 2);
}

function drawGhost() {
  const ghost = { ...piece, matrix: piece.matrix };
  while (isValid(board, ghost, 0, 1)) ghost.y++;

  ghost.matrix.forEach((row, r) => {
    row.forEach((val, c) => {
      if (!val) return;
      const px = (ghost.x + c) * BLOCK;
      const py = (ghost.y + r) * BLOCK;
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1, py + 1, BLOCK - 2, BLOCK - 2);
    });
  });
}

function draw() {
  // clear
  ctx.fillStyle = '#0d0d1f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 0.5;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      ctx.strokeRect(c * BLOCK, r * BLOCK, BLOCK, BLOCK);
    }
  }

  // board
  board.forEach((row, r) => {
    row.forEach((val, c) => {
      if (val) drawBlock(ctx, c, r, val);
    });
  });

  if (piece) {
    drawGhost();
    piece.matrix.forEach((row, r) => {
      row.forEach((val, c) => {
        if (val) drawBlock(ctx, piece.x + c, piece.y + r, val);
      });
    });
  }
}

function drawNext() {
  nextCtx.fillStyle = '#12122a';
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);

  if (!nextPiece) return;

  const size = 24;
  const m = nextPiece.matrix;
  const offX = Math.floor((nextCanvas.width / size - m[0].length) / 2);
  const offY = Math.floor((nextCanvas.height / size - m.length) / 2);

  m.forEach((row, r) => {
    row.forEach((val, c) => {
      if (val) drawBlock(nextCtx, offX + c, offY + r, val, size);
    });
  });
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function updateUI() {
  document.getElementById('score').textContent = score;
  document.getElementById('level').textContent = level;
  document.getElementById('lines').textContent = lines;
}

function showOverlay(title, msg) {
  document.getElementById('overlay-title').textContent = title;
  document.getElementById('overlay-message').innerHTML = msg;
  document.getElementById('overlay').classList.remove('hidden');
}

function hideOverlay() {
  document.getElementById('overlay').classList.add('hidden');
}

// ── Init ──────────────────────────────────────────────────────────────────────

showOverlay('TETRIS', 'Drücke Enter oder Space<br>zum Starten');
draw();
