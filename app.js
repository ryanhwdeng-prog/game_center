const canvas = document.querySelector('#gameCanvas');
const ctx = canvas.getContext('2d');
const menuView = document.querySelector('#menuView');
const gameView = document.querySelector('#gameView');
const canvasWrap = document.querySelector('.canvas-wrap');
const chessPanel = document.querySelector('#chessPanel');
const notesView = document.querySelector('#notesView');
const authView = document.querySelector('#authView');
const bearDashControls = document.querySelector('#bearDashControls');
const bearDashEditorTools = document.querySelector('#bearDashEditorTools');
const title = document.querySelector('#gameTitle');
const kicker = document.querySelector('#gameKicker');
const hint = document.querySelector('#gameHint');
const W = canvas.width, H = canvas.height;
let activeGame = null, raf = 0, last = 0;
let soundEnabled = true;
let audioContext = null, beatTimer = 0, beatStep = 0;
const keys = {};
const pointer = { x: W / 2, y: H / 2, down: false };
let authenticated = true;
let notesApp = null;

if (authView) authView.classList.add('hidden');
if (menuView) menuView.classList.remove('hidden');

document.querySelectorAll('[data-game]').forEach(card => card.addEventListener('click', () => startGame(card.dataset.game)));
document.querySelectorAll('[data-action="menu"]').forEach(button => button.addEventListener('click', showMenu));
document.querySelector('[data-action="sound"]').addEventListener('click', () => {
  const state = document.querySelector('#soundState');
  soundEnabled = !soundEnabled;
  state.textContent = soundEnabled ? 'ON' : 'OFF';
  if (soundEnabled) startBeat(); else stopBeat();
});
document.querySelector('#resetButton').addEventListener('click', () => { if (activeGame) activeGame.reset(); });
document.querySelector('#undoButton').addEventListener('click', () => {
  if (activeGame && typeof activeGame.undo === 'function') activeGame.undo();
});
document.querySelectorAll('[data-bear-mode]').forEach(button => button.addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.setMode(button.dataset.bearMode);
}));
document.querySelector('#bearDashSpeed').addEventListener('input', event => {
  if (activeGame instanceof BearDashGame) activeGame.setSpeed(Number(event.currentTarget.value));
});
document.querySelectorAll('[data-bear-level]').forEach(button => button.addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.selectCampaignLevel(Number(button.dataset.bearLevel));
}));
document.querySelectorAll('[data-bear-tool]').forEach(button => button.addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.selectTool(button.dataset.bearTool);
}));
document.querySelector('#bearDashClear').addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.clearLevel();
});
document.querySelector('#bearDashSave').addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.saveLevel();
});
document.querySelector('#bearDashLoadPlanner').addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.loadPlannerLevel();
});
document.querySelector('#bearDashPlay').addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.setMode('run');
});
document.querySelector('#bearDashNext').addEventListener('click', () => {
  if (activeGame instanceof BearDashGame) activeGame.selectCampaignLevel(activeGame.selectedCampaignLevel + 1);
});
window.addEventListener('keydown', event => {
  keys[event.key.toLowerCase()] = true;
  if (event.key === 'Escape' && activeGame) showMenu();
  if (activeGame && activeGame.mode === 'chess' && event.target instanceof HTMLInputElement) return;
  if (activeGame && typeof activeGame.handleKey === 'function') {
    if (activeGame.mode === 'guess' || activeGame.mode === 'edit') {
      const isTypingInPasswordGame = activeGame.mode === 'guess' || activeGame.activeField === 'newPassword' || activeGame.activeField === 'newTitle';
      if (event.key.toLowerCase() === 'r' && !isTypingInPasswordGame) {
        activeGame.reset();
      }
      activeGame.handleKey(event);
      return;
    }
    if (activeGame.handleKey(event)) return;
  }
  if (event.key.toLowerCase() === 'r' && activeGame) activeGame.reset();
});
window.addEventListener('keyup', event => { keys[event.key.toLowerCase()] = false; });
function locate(event) { const rect = canvas.getBoundingClientRect(); pointer.x = (event.clientX - rect.left) * W / rect.width; pointer.y = (event.clientY - rect.top) * H / rect.height; }
canvas.addEventListener('pointermove', locate);
canvas.addEventListener('pointerdown', event => { locate(event); pointer.down = true; if (activeGame && activeGame.pointerDown) activeGame.pointerDown(); });
window.addEventListener('pointerup', () => { pointer.down = false; if (activeGame && activeGame.pointerUp) activeGame.pointerUp(); });
function showMenu() { cancelAnimationFrame(raf); if (activeGame && typeof activeGame.dispose === 'function') activeGame.dispose(); activeGame = null; bearDashControls.classList.add('hidden'); bearDashEditorTools.classList.add('hidden'); chessPanel.classList.add('hidden'); canvasWrap.classList.remove('hidden'); gameView.classList.add('hidden'); notesView.classList.add('hidden'); menuView.classList.remove('hidden'); document.querySelector('#statusText').textContent = 'ARCADE ONLINE'; }
function startGame(name) {
  if (name === 'notes') {
    if (activeGame && typeof activeGame.dispose === 'function') activeGame.dispose();
    cancelAnimationFrame(raf); activeGame = null; bearDashControls.classList.add('hidden'); bearDashEditorTools.classList.add('hidden'); menuView.classList.add('hidden'); gameView.classList.add('hidden'); notesView.classList.remove('hidden');
    document.querySelector('#statusText').textContent = 'NOTES OPEN'; if (!notesApp) notesApp = new NotesApp(); notesApp.open(); return;
  }
  cancelAnimationFrame(raf);
  if (activeGame && typeof activeGame.dispose === 'function') activeGame.dispose();
  const selected = games[name];
  if (!selected) return;
  document.querySelector('#undoButton').classList.toggle('hidden', selected.mode !== 'chess');
  activeGame = new selected.game(); bearDashControls.classList.toggle('hidden', name !== 'beardash'); bearDashEditorTools.classList.add('hidden'); menuView.classList.add('hidden'); notesView.classList.add('hidden'); gameView.classList.remove('hidden');
  title.textContent = selected.title; kicker.textContent = selected.kicker; document.querySelector('#statusText').textContent = 'PLAYING';
  hint.textContent = selected.hint; hint.classList.remove('fade'); setTimeout(() => hint.classList.add('fade'), 3500);
  if (selected.mode === 'chess') {
    canvasWrap.classList.add('hidden'); chessPanel.classList.remove('hidden');
    if (soundEnabled) stopBeat();
    return;
  }
  chessPanel.classList.add('hidden'); canvasWrap.classList.remove('hidden');
  if (soundEnabled) startBeat(); last = performance.now(); loop(last);
}

const chessGlyphs = {
  white: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' },
  black: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }
};
const chessPieceNames = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'Pawn' };
const chessDirections = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
function chessInside(row, col) { return row >= 0 && row < 8 && col >= 0 && col < 8; }
function chessSquareName(row, col) { return `${'abcdefgh'[col]}${8 - row}`; }
function cloneChessBoard(board) { return board.map(row => row.map(piece => piece && { ...piece })); }

class ChessGame {
  constructor() {
    this.mode = 'chess';
    ChessGame.bindEvents();
    this.playMode = document.querySelector('#chessMode').value;
    this.aiMode = this.playMode === 'ai';
    this.onlineMode = this.playMode === 'online';
    this.aiColor = 'black';
    this.aiSkill = Number(document.querySelector('#chessSkill').value);
    this.engineWorker = null;
    this.engineState = this.aiMode ? 'loading' : 'idle';
    this.engineBusy = false;
    this.engineRequest = null;
    this.queuedEngineRequest = null;
    this.engineFailed = false;
    this.engineError = '';
    this.onlineSocket = null;
    this.onlineRoomCode = '';
    this.onlineToken = '';
    this.onlineColor = '';
    this.onlineConnecting = false;
    this.onlineReady = false;
    this.onlineOpponentPresent = false;
    this.onlineMovePending = false;
    if (this.aiMode) this.initializeEngine();
    this.resetPosition();
  }
  static bindEvents() {
    if (ChessGame.bound) return;
    ChessGame.bound = true;
    document.querySelector('#chessBoard').addEventListener('click', event => {
      const square = event.target.closest('[data-row]');
      if (square && activeGame && activeGame.mode === 'chess') activeGame.chooseSquare(Number(square.dataset.row), Number(square.dataset.col));
    });
    document.querySelector('#chessPromotion').addEventListener('click', event => {
      const choice = event.target.closest('[data-promotion]');
      if (choice && activeGame && activeGame.mode === 'chess') activeGame.finishPromotion(choice.dataset.promotion);
    });
    document.querySelector('#chessNewGame').addEventListener('click', () => {
      if (activeGame && activeGame.mode === 'chess') activeGame.reset();
    });
    document.querySelector('#chessHintButton').addEventListener('click', () => {
      if (activeGame && activeGame.mode === 'chess') activeGame.requestHint();
    });
    document.querySelector('#chessMode').addEventListener('change', event => {
      if (activeGame && activeGame.mode === 'chess') activeGame.setOpponentMode(event.currentTarget.value);
    });
    document.querySelector('#chessCreateRoom').addEventListener('click', () => {
      if (activeGame && activeGame.mode === 'chess') activeGame.connectOnline('create');
    });
    document.querySelector('#chessJoinRoom').addEventListener('click', () => {
      if (activeGame && activeGame.mode === 'chess') {
        activeGame.connectOnline('join', document.querySelector('#chessJoinCode').value.trim().toUpperCase());
      }
    });
    document.querySelector('#chessReconnectRoom').addEventListener('click', () => {
      if (activeGame && activeGame.mode === 'chess') activeGame.reconnectOnline();
    });
    document.querySelector('#chessLeaveRoom').addEventListener('click', () => {
      if (activeGame && activeGame.mode === 'chess') activeGame.leaveOnlineRoom();
    });
    document.querySelector('#chessJoinCode').addEventListener('input', event => {
      event.currentTarget.value = event.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });
    document.querySelector('#chessSkill').addEventListener('input', event => {
      const value = Number(event.currentTarget.value);
      document.querySelector('#chessSkillValue').value = `${value} / 20`;
      if (activeGame && activeGame.mode === 'chess') activeGame.aiSkill = value;
    });
    ['whitePlayerName', 'blackPlayerName'].forEach(id => document.querySelector(`#${id}`).addEventListener('input', () => {
      if (activeGame && activeGame.mode === 'chess') activeGame.renderStatus();
    }));
  }
  reset() {
    if (this.onlineMode) {
      if (!this.onlineReady || !this.onlineSocket || this.onlineSocket.readyState !== WebSocket.OPEN) {
        document.querySelector('#chessOnlineStatus').textContent = 'Connect to a room before requesting a rematch.';
        return;
      }
      this.sendOnline({ type: 'rematch' });
      document.querySelector('#chessOnlineStatus').textContent = 'Rematch requested. Waiting for the other player.';
      return;
    }
    this.cancelEngineRequests();
    if (this.aiMode && this.engineFailed) {
      if (this.engineWorker) this.engineWorker.terminate();
      this.engineWorker = null;
      this.engineState = 'loading';
      this.engineFailed = false;
      this.engineError = '';
      this.engineBusy = false;
      this.engineRequest = null;
      this.queuedEngineRequest = null;
      this.initializeEngine();
    }
    this.resetPosition();
  }
  resetPosition() {
    this.cancelEngineRequests();
    const backRank = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    this.board = [
      backRank.map(type => ({ type, color: 'black' })),
      Array.from({ length: 8 }, () => ({ type: 'P', color: 'black' })),
      ...Array.from({ length: 4 }, () => Array(8).fill(null)),
      Array.from({ length: 8 }, () => ({ type: 'P', color: 'white' })),
      backRank.map(type => ({ type, color: 'white' }))
    ];
    this.turn = 'white';
    this.castling = { white: { K: true, Q: true }, black: { K: true, Q: true } };
    this.enPassant = null;
    this.selected = null;
    this.legalTargets = [];
    this.history = [];
    this.undoStack = [];
    this.uciHistory = [];
    this.lastMove = null;
    this.result = null;
    this.pendingPromotion = null;
    this.hintMove = null;
    this.onlineMovePending = false;
    document.querySelector('#chessHintMessage').textContent = '';
    document.querySelector('#chessEngineStatus').textContent = !this.aiMode
      ? 'Local 2-player mode'
      : this.engineFailed
      ? `Stockfish failed to start: ${this.engineError}`
      : this.engineState === 'ready' ? 'Stockfish ready' : 'Loading Stockfish…';
    document.querySelector('#chessAiControls').classList.toggle('hidden', !this.aiMode);
    document.querySelector('#chessOnlineControls').classList.toggle('hidden', !this.onlineMode);
    document.querySelector('#blackPlayerName').previousElementSibling.textContent = this.aiMode
      ? 'BLACK / STOCKFISH'
      : 'BLACK PLAYER';
    this.updateOnlineControls();
    document.querySelector('#chessPromotion').classList.add('hidden');
    document.querySelector('#chessResult').classList.add('hidden');
    this.render();
  }
  initializeEngine() {
    try {
      this.engineWorker = new Worker(new URL('chess-engine/stockfish-19-lite-single.js', document.baseURI));
      this.engineWorker.onmessage = event => this.handleEngineMessage(String(event.data));
      this.engineWorker.onerror = event => {
        this.engineFailed = true;
        this.engineState = 'failed';
        this.engineError = event.message || 'worker error';
        this.engineBusy = false;
        this.engineRequest = null;
        this.queuedEngineRequest = null;
        document.querySelector('#chessEngineStatus').textContent = `Stockfish failed to load: ${this.engineError}`;
        this.renderControls();
      };
      this.engineWorker.postMessage('uci');
    } catch (error) {
      this.engineFailed = true;
      this.engineState = 'failed';
      this.engineError = error.message || String(error);
      document.querySelector('#chessEngineStatus').textContent = `Stockfish failed to start: ${this.engineError}`;
      this.renderControls();
    }
  }
  dispose() {
    const hadOnlineRoom = Boolean(this.onlineRoomCode || this.onlineSocket);
    this.cancelEngineRequests();
    if (this.engineWorker) this.engineWorker.terminate();
    this.engineWorker = null;
    if (this.onlineSocket) {
      if (this.onlineSocket.readyState === WebSocket.OPEN) {
        this.onlineSocket.send(JSON.stringify({ type: 'leave' }));
      }
      this.onlineSocket.close();
      this.onlineSocket = null;
    }
    this.onlineRoomCode = '';
    this.onlineToken = '';
    this.onlineColor = '';
    this.onlineConnecting = false;
    this.onlineReady = false;
    this.onlineOpponentPresent = false;
    if (hadOnlineRoom) this.clearSavedOnlineRoom();
  }
  leaveOnlineRoom() {
    if (this.onlineSocket) {
      if (this.onlineSocket.readyState === WebSocket.OPEN) {
        this.onlineSocket.send(JSON.stringify({ type: 'leave' }));
      }
      this.onlineSocket.close();
    }
    this.onlineSocket = null;
    this.onlineRoomCode = '';
    this.onlineToken = '';
    this.onlineColor = '';
    this.onlineConnecting = false;
    this.onlineReady = false;
    this.onlineOpponentPresent = false;
    this.onlineMovePending = false;
    this.clearSavedOnlineRoom();
    this.resetPosition();
    document.querySelector('#chessOnlineStatus').textContent = 'You left the room. Create a room or enter a code to join a friend.';
  }
  setOpponentMode(mode) {
    if (mode === this.playMode) return;
    const useAI = mode === 'ai';
    const blackName = document.querySelector('#blackPlayerName');
    if (blackName.value === (useAI ? 'Player 2' : 'Stockfish AI')) blackName.value = useAI ? 'Stockfish AI' : 'Player 2';
    this.dispose();
    this.playMode = mode;
    this.aiMode = useAI;
    this.onlineMode = mode === 'online';
    this.engineState = useAI ? 'loading' : 'idle';
    this.engineFailed = false;
    this.engineError = '';
    this.engineBusy = false;
    this.engineRequest = null;
    this.queuedEngineRequest = null;
    this.onlineRoomCode = '';
    this.onlineToken = '';
    this.onlineColor = '';
    this.onlineReady = false;
    this.onlineOpponentPresent = false;
    this.onlineMovePending = false;
    if (useAI) this.initializeEngine();
    this.resetPosition();
  }
  connectOnline(action, code = '', token = '') {
    if (!this.onlineMode || this.onlineConnecting || (this.onlineSocket && this.onlineSocket.readyState < WebSocket.CLOSING)) return;
    if (location.protocol === 'file:') {
      document.querySelector('#chessOnlineStatus').textContent = 'Online play needs the page served over HTTP or HTTPS. Start scores_server.py, then open its local website URL.';
      return;
    }
    const endpoint = document.querySelector('meta[name="chess-websocket-url"]').content.trim();
    const socketUrl = endpoint || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.hostname}:8766`;
    const name = document.querySelector('#onlinePlayerName').value.trim();
    this.onlineConnecting = true;
    document.querySelector('#chessOnlineStatus').textContent = action === 'create'
      ? 'Connecting to create a room…'
      : action === 'reconnect' ? 'Reconnecting to your room…' : 'Connecting to join the room…';
    this.updateOnlineControls();
    let socket;
    try {
      socket = new WebSocket(socketUrl);
    } catch (error) {
      this.onlineConnecting = false;
      document.querySelector('#chessOnlineStatus').textContent = `Could not start the online connection: ${error.message}`;
      this.updateOnlineControls();
      return;
    }
    this.onlineSocket = socket;
    socket.addEventListener('open', () => {
      if (this.onlineSocket !== socket) return;
      socket.send(JSON.stringify({ type: action, name, code, token }));
    });
    socket.addEventListener('message', event => {
      if (this.onlineSocket !== socket) return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        document.querySelector('#chessOnlineStatus').textContent = `Invalid server response: ${error.message}`;
        return;
      }
      this.handleOnlineMessage(message);
    });
    socket.addEventListener('error', () => {
      if (this.onlineSocket === socket) {
        document.querySelector('#chessOnlineStatus').textContent = 'Could not reach the online game server. Check its URL, that it supports WebSockets, and that ALLOWED_ORIGINS includes this website.';
      }
    });
    socket.addEventListener('close', () => {
      if (this.onlineSocket !== socket) return;
      this.onlineConnecting = false;
      this.onlineReady = false;
      this.onlineOpponentPresent = false;
      this.onlineMovePending = false;
      const status = document.querySelector('#chessOnlineStatus');
      if (this.onlineRoomCode) status.textContent = 'Disconnected. Reconnect to continue this room.';
      else if (!status.textContent.startsWith('Could not reach')) status.textContent = 'Disconnected from the online game server.';
      this.updateOnlineControls();
      this.render();
    });
  }
  reconnectOnline() {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem('game-center-chess-online') || 'null');
    } catch (error) {
      document.querySelector('#chessOnlineStatus').textContent = `Could not read saved room details: ${error.message}`;
      return;
    }
    if (!saved || typeof saved.code !== 'string' || typeof saved.token !== 'string') {
      document.querySelector('#chessOnlineStatus').textContent = 'No saved room to reconnect to.';
      this.updateOnlineControls();
      return;
    }
    this.onlineRoomCode = saved.code;
    this.onlineToken = saved.token;
    if (typeof saved.name === 'string') document.querySelector('#onlinePlayerName').value = saved.name;
    this.connectOnline('join', saved.code, saved.token);
  }
  handleOnlineMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'error') {
      this.onlineConnecting = false;
      this.onlineMovePending = false;
      document.querySelector('#chessOnlineStatus').textContent = message.message || 'The server rejected that request.';
      if (!this.onlineReady && this.onlineSocket) {
        this.onlineSocket.close();
        this.onlineSocket = null;
      }
      this.updateOnlineControls();
      this.render();
    } else if (message.type === 'room_state') {
      this.onlineConnecting = false;
      this.onlineReady = true;
      this.onlineRoomCode = message.code;
      this.onlineToken = message.token;
      this.onlineColor = message.color;
      this.onlineOpponentPresent = message.connected === true;
      this.onlineMovePending = false;
      const players = message.players || {};
      document.querySelector('#whitePlayerName').value = players.white?.name || 'Waiting for player';
      document.querySelector('#blackPlayerName').value = players.black?.name || 'Waiting for player';
      try {
        sessionStorage.setItem('game-center-chess-online', JSON.stringify({
          code: this.onlineRoomCode,
          token: this.onlineToken,
          name: document.querySelector('#onlinePlayerName').value.trim()
        }));
      } catch (error) {
        document.querySelector('#chessOnlineStatus').textContent = `Room connected, but reconnect details could not be saved: ${error.message}`;
      }
      this.applyOnlineState(message);
      document.querySelector('#chessOnlineStatus').textContent = this.onlineOpponentPresent
        ? `Room ${this.onlineRoomCode} · ${this.playerName(this.onlineColor)} is ${this.onlineColor}.`
        : `Room ${this.onlineRoomCode} created. Waiting for an opponent.`;
      this.updateOnlineControls();
    } else if (message.type === 'opponent_disconnected') {
      this.onlineOpponentPresent = false;
      document.querySelector('#chessOnlineStatus').textContent = `${message.name || 'Your opponent'} disconnected. Waiting for them to reconnect.`;
      this.updateOnlineControls();
      this.render();
    } else if (message.type === 'rematch_pending') {
      document.querySelector('#chessOnlineStatus').textContent = `${message.name || 'A player'} requested a rematch. Press REMATCH to agree.`;
    } else if (message.type === 'left') {
      document.querySelector('#chessOnlineStatus').textContent = 'You left the room.';
    }
  }
  applyOnlineState(message) {
    const moves = Array.isArray(message.moves) ? message.moves : [];
    let commonMoves = 0;
    while (commonMoves < this.uciHistory.length && commonMoves < moves.length &&
      this.uciHistory[commonMoves] === moves[commonMoves]) commonMoves++;
    if (commonMoves !== this.uciHistory.length) {
      this.resetPosition();
      commonMoves = 0;
    }
    for (let index = commonMoves; index < moves.length; index++) {
      const moveText = moves[index];
      const move = this.findLegalEngineMove(moveText);
      if (!move) {
        document.querySelector('#chessOnlineStatus').textContent = `Server sent an invalid move (${moveText}). Please reconnect.`;
        return;
      }
      this.makeMove(move, moveText.length > 4 ? moveText[4].toUpperCase() : 'Q');
    }
    this.result = message.result?.type === 'checkmate'
      ? { type: 'checkmate', winner: message.result.winner }
      : message.result?.type === 'draw' ? { type: 'draw' } : null;
    this.onlineMovePending = false;
    this.render();
  }
  submitOnlineMove(move, promotion = 'Q') {
    if (!this.onlineReady || !this.onlineOpponentPresent || this.onlineColor !== this.turn || this.onlineMovePending) return;
    const piece = this.board[move.fromRow][move.fromCol];
    if (!piece) return;
    const uci = `${chessSquareName(move.fromRow, move.fromCol)}${chessSquareName(move.toRow, move.toCol)}${piece.type === 'P' && (move.toRow === 0 || move.toRow === 7) ? promotion.toLowerCase() : ''}`;
    if (!this.sendOnline({ type: 'move', uci })) return;
    this.onlineMovePending = true;
    this.selected = null;
    this.legalTargets = [];
    document.querySelector('#chessOnlineStatus').textContent = 'Move sent. Waiting for the server…';
    this.render();
  }
  sendOnline(message) {
    if (!this.onlineSocket || this.onlineSocket.readyState !== WebSocket.OPEN) {
      document.querySelector('#chessOnlineStatus').textContent = 'Not connected to the online game server.';
      return false;
    }
    this.onlineSocket.send(JSON.stringify(message));
    return true;
  }
  updateOnlineControls() {
    const hasRoom = Boolean(this.onlineRoomCode);
    document.querySelector('#chessOnlineControls').classList.toggle('hidden', !this.onlineMode);
    document.querySelector('#chessOnlineLobby').classList.toggle('hidden', hasRoom);
    document.querySelector('#chessOnlineRoom').classList.toggle('hidden', !hasRoom);
    document.querySelector('#chessOnlineRoomCode').textContent = this.onlineRoomCode || '';
    let savedCode = '';
    if (this.onlineMode && !hasRoom) {
      try {
        const saved = JSON.parse(sessionStorage.getItem('game-center-chess-online') || 'null');
        if (saved && typeof saved.code === 'string' && typeof saved.token === 'string') savedCode = saved.code;
      } catch (error) {
        document.querySelector('#chessOnlineStatus').textContent = `Could not read saved room details: ${error.message}`;
      }
    }
    const canReconnect = hasRoom || Boolean(savedCode);
    document.querySelector('#chessReconnectRoom').textContent = hasRoom ? 'RECONNECT' : `RECONNECT TO ${savedCode}`;
    document.querySelector('#chessReconnectRoom').classList.toggle('hidden', !canReconnect || this.onlineReady || this.onlineConnecting);
    document.querySelector('#chessLeaveRoom').classList.toggle('hidden', !hasRoom);
    document.querySelector('#undoButton').disabled = this.onlineMode || this.undoStack.length === 0;
    document.querySelector('#whitePlayerName').disabled = this.onlineMode;
    document.querySelector('#blackPlayerName').disabled = this.onlineMode;
    document.querySelector('#undoButton').disabled = this.onlineMode || this.undoStack.length === 0;
    document.querySelector('#resetButton').textContent = this.onlineMode ? 'REMATCH' : 'RESET R';
    document.querySelector('#chessCreateRoom').disabled = this.onlineConnecting;
    document.querySelector('#chessJoinRoom').disabled = this.onlineConnecting;
    document.querySelector('#chessReconnectRoom').disabled = this.onlineConnecting;
  }
  clearSavedOnlineRoom() {
    try {
      sessionStorage.removeItem('game-center-chess-online');
    } catch (error) {
      document.querySelector('#chessOnlineStatus').textContent = `Could not clear saved room details: ${error.message}`;
    }
  }
  handleEngineMessage(line) {
    if (line === 'uciok') {
      this.engineState = 'checking';
      this.engineWorker.postMessage('isready');
    } else if (line === 'readyok') {
      this.engineState = 'ready';
      document.querySelector('#chessEngineStatus').textContent = 'Stockfish ready';
      this.dispatchEngineRequest();
      this.renderControls();
    } else if (line.startsWith('bestmove ')) {
      const request = this.engineRequest;
      this.engineRequest = null;
      this.engineBusy = false;
      if (request && !request.cancelled && !this.engineFailed) this.completeEngineRequest(request, line.split(/\s+/)[1]);
      this.dispatchEngineRequest();
      this.renderControls();
    }
  }
  dispatchEngineRequest() {
    if (this.engineState !== 'ready' || this.engineBusy || !this.queuedEngineRequest || this.engineFailed) return;
    const request = this.queuedEngineRequest;
    this.queuedEngineRequest = null;
    this.engineRequest = request;
    this.engineBusy = true;
    const skill = request.type === 'hint' ? 20 : this.aiSkill;
    this.engineWorker.postMessage(`setoption name Skill Level value ${skill}`);
    this.engineWorker.postMessage(`position startpos${this.uciHistory.length ? ` moves ${this.uciHistory.join(' ')}` : ''}`);
    this.engineWorker.postMessage(`go depth ${request.type === 'hint' ? 18 : 12}`);
    document.querySelector('#chessEngineStatus').textContent = request.type === 'hint' ? 'Finding a strong hint…' : 'Stockfish is thinking…';
    this.renderControls();
  }
  requestEngineMove(type) {
    if (this.engineFailed) return;
    this.queuedEngineRequest = { type, cancelled: false };
    this.dispatchEngineRequest();
    this.renderControls();
  }
  cancelEngineRequests() {
    this.queuedEngineRequest = null;
    if (this.engineRequest && !this.engineRequest.cancelled) {
      this.engineRequest.cancelled = true;
      if (this.engineBusy && this.engineWorker) this.engineWorker.postMessage('stop');
    }
  }
  completeEngineRequest(request, moveText) {
    if (moveText === '(none)' || moveText === '0000') {
      if (request.type === 'ai') {
        this.engineFailed = true;
        document.querySelector('#chessEngineStatus').textContent = 'Stockfish did not return a move. Undo or reset the game to continue.';
      }
      return;
    }
    const move = this.findLegalEngineMove(moveText);
    if (!move) {
      this.engineFailed = true;
      document.querySelector('#chessEngineStatus').textContent = `Stockfish returned an invalid move (${moveText}). Please reset the game.`;
      return;
    }
    if (request.type === 'hint') {
      this.hintMove = move;
      document.querySelector('#chessHintMessage').textContent = `Hint: ${chessSquareName(move.fromRow, move.fromCol)} to ${chessSquareName(move.toRow, move.toCol)} (${chessPieceNames[this.board[move.fromRow][move.fromCol].type]})`;
      this.renderBoard();
    } else if (this.turn === this.aiColor && !this.result) {
      this.makeMove(move, moveText.length > 4 ? moveText[4].toUpperCase() : 'Q');
    }
    document.querySelector('#chessEngineStatus').textContent = request.type === 'hint' ? 'Hint ready · Stockfish skill 20' : 'Stockfish ready';
  }
  findLegalEngineMove(moveText) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(moveText)) return null;
    const fromCol = 'abcdefgh'.indexOf(moveText[0]);
    const fromRow = 8 - Number(moveText[1]);
    const toCol = 'abcdefgh'.indexOf(moveText[2]);
    const toRow = 8 - Number(moveText[3]);
    return this.legalMovesFrom(fromRow, fromCol).find(move => move.toRow === toRow && move.toCol === toCol) || null;
  }
  requestHint() {
    if (!this.aiMode || this.turn !== 'white' || this.result || this.engineRequest || this.queuedEngineRequest || this.pendingPromotion) return;
    this.hintMove = null;
    document.querySelector('#chessHintMessage').textContent = '';
    this.requestEngineMove('hint');
  }
  playerName(color) {
    const input = document.querySelector(color === 'white' ? '#whitePlayerName' : '#blackPlayerName');
    return input.value.trim() || (color === 'white' ? 'Player 1' : 'Player 2');
  }
  undo() {
    if (!this.undoStack.length) return;
    this.cancelEngineRequests();
    let previous;
    do {
      previous = this.undoStack.pop();
      this.board = previous.board;
      this.turn = previous.turn;
      this.castling = previous.castling;
      this.enPassant = previous.enPassant;
      this.history.length = previous.historyLength;
      this.uciHistory.length = previous.uciHistoryLength;
      this.lastMove = previous.lastMove;
    } while (this.aiMode && this.undoStack.length && this.turn !== 'white');
    this.result = null;
    this.selected = null;
    this.legalTargets = [];
    this.pendingPromotion = null;
    document.querySelector('#chessPromotion').classList.add('hidden');
    document.querySelector('#chessResult').classList.add('hidden');
    document.querySelector('#chessHintMessage').textContent = '';
    document.querySelector('#chessEngineStatus').textContent = this.engineFailed
      ? 'Stockfish is unavailable. Reset the game to retry.'
      : 'Stockfish ready';
    this.render();
  }
  isSquareAttacked(row, col, byColor, board = this.board) {
    const pawnRow = row + (byColor === 'white' ? 1 : -1);
    for (const pawnCol of [col - 1, col + 1]) {
      if (chessInside(pawnRow, pawnCol) && board[pawnRow][pawnCol]?.color === byColor && board[pawnRow][pawnCol].type === 'P') return true;
    }
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      const piece = chessInside(row + dr, col + dc) && board[row + dr][col + dc];
      if (piece?.color === byColor && piece.type === 'N') return true;
    }
    for (const [dr, dc] of chessDirections) {
      let distance = 1;
      while (chessInside(row + dr * distance, col + dc * distance)) {
        const piece = board[row + dr * distance][col + dc * distance];
        if (piece) {
          if (piece.color === byColor) {
            if (piece.type === 'K' && distance === 1) return true;
            const diagonal = dr !== 0 && dc !== 0;
            if (piece.type === 'Q' || (diagonal ? piece.type === 'B' : piece.type === 'R')) return true;
          }
          break;
        }
        distance++;
      }
    }
    return false;
  }
  isInCheck(color, board = this.board) {
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      if (board[row][col]?.type === 'K' && board[row][col].color === color) return this.isSquareAttacked(row, col, color === 'white' ? 'black' : 'white', board);
    }
    return true;
  }
  pseudoMoves(row, col) {
    const piece = this.board[row][col];
    if (!piece) return [];
    const moves = [];
    const add = (toRow, toCol, extra = {}) => {
      if (!chessInside(toRow, toCol)) return;
      const target = this.board[toRow][toCol];
      if (!target || target.color !== piece.color) moves.push({ fromRow: row, fromCol: col, toRow, toCol, ...extra });
    };
    if (piece.type === 'P') {
      const direction = piece.color === 'white' ? -1 : 1;
      const startRow = piece.color === 'white' ? 6 : 1;
      if (chessInside(row + direction, col) && !this.board[row + direction][col]) {
        add(row + direction, col);
        if (row === startRow && !this.board[row + direction * 2][col]) add(row + direction * 2, col, { doublePawn: true });
      }
      for (const dc of [-1, 1]) {
        const targetRow = row + direction, targetCol = col + dc;
        if (!chessInside(targetRow, targetCol)) continue;
        if (this.board[targetRow][targetCol]?.color === (piece.color === 'white' ? 'black' : 'white')) add(targetRow, targetCol);
        else if (this.enPassant && this.enPassant.row === targetRow && this.enPassant.col === targetCol) add(targetRow, targetCol, { enPassant: true });
      }
    } else if (piece.type === 'N') {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) add(row + dr, col + dc);
    } else if (piece.type === 'K') {
      for (const [dr, dc] of chessDirections) add(row + dr, col + dc);
      const homeRow = piece.color === 'white' ? 7 : 0;
      const enemy = piece.color === 'white' ? 'black' : 'white';
      if (row === homeRow && col === 4 && !this.isSquareAttacked(row, col, enemy)) {
        if (this.castling[piece.color].K && !this.board[homeRow][5] && !this.board[homeRow][6] &&
            this.board[homeRow][7]?.type === 'R' && this.board[homeRow][7].color === piece.color &&
            !this.isSquareAttacked(homeRow, 5, enemy) && !this.isSquareAttacked(homeRow, 6, enemy)) add(homeRow, 6, { castle: 'K' });
        if (this.castling[piece.color].Q && !this.board[homeRow][1] && !this.board[homeRow][2] && !this.board[homeRow][3] &&
            this.board[homeRow][0]?.type === 'R' && this.board[homeRow][0].color === piece.color &&
            !this.isSquareAttacked(homeRow, 3, enemy) && !this.isSquareAttacked(homeRow, 2, enemy)) add(homeRow, 2, { castle: 'Q' });
      }
    } else {
      const directions = piece.type === 'R' ? chessDirections.slice(0, 4) : piece.type === 'B' ? chessDirections.slice(4) : chessDirections;
      for (const [dr, dc] of directions) {
        for (let distance = 1; distance < 8; distance++) {
          const targetRow = row + dr * distance, targetCol = col + dc * distance;
          if (!chessInside(targetRow, targetCol)) break;
          if (this.board[targetRow][targetCol]?.color === piece.color) break;
          add(targetRow, targetCol);
          if (this.board[targetRow][targetCol]) break;
        }
      }
    }
    return moves;
  }
  applyToBoard(board, move, promotion = 'Q') {
    const piece = board[move.fromRow][move.fromCol];
    board[move.fromRow][move.fromCol] = null;
    if (move.enPassant) board[move.fromRow][move.toCol] = null;
    if (move.castle) {
      const homeRow = move.fromRow;
      const rookFrom = move.castle === 'K' ? 7 : 0, rookTo = move.castle === 'K' ? 5 : 3;
      board[homeRow][rookTo] = board[homeRow][rookFrom];
      board[homeRow][rookFrom] = null;
    }
    board[move.toRow][move.toCol] = piece.type === 'P' && (move.toRow === 0 || move.toRow === 7)
      ? { type: promotion, color: piece.color }
      : piece;
  }
  legalMovesFrom(row, col) {
    const piece = this.board[row][col];
    if (!piece) return [];
    return this.pseudoMoves(row, col).filter(move => {
      const board = cloneChessBoard(this.board);
      this.applyToBoard(board, move);
      return !this.isInCheck(piece.color, board);
    });
  }
  legalMovesFor(color) {
    const moves = [];
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      if (this.board[row][col]?.color === color) moves.push(...this.legalMovesFrom(row, col));
    }
    return moves;
  }
  chooseSquare(row, col) {
    if (this.result || this.pendingPromotion ||
      (this.aiMode && (this.turn !== 'white' || this.engineRequest || this.queuedEngineRequest)) ||
      (this.onlineMode && (!this.onlineReady || !this.onlineOpponentPresent || this.onlineColor !== this.turn || this.onlineMovePending))) return;
    this.hintMove = null;
    document.querySelector('#chessHintMessage').textContent = '';
    const piece = this.board[row][col];
    const target = this.legalTargets.find(move => move.toRow === row && move.toCol === col);
    if (this.selected && target) {
      if (this.board[this.selected.row][this.selected.col].type === 'P' && (row === 0 || row === 7)) {
        this.pendingPromotion = target;
        this.showPromotionChoices();
      } else if (this.onlineMode) this.submitOnlineMove(target);
      else this.makeMove(target);
      return;
    }
    if (piece?.color === this.turn) {
      this.selected = { row, col };
      this.legalTargets = this.legalMovesFrom(row, col);
    } else {
      this.selected = null;
      this.legalTargets = [];
    }
    this.renderBoard();
  }
  showPromotionChoices() {
    const panel = document.querySelector('#chessPromotion');
    panel.replaceChildren();
    ['Q', 'R', 'B', 'N'].forEach(type => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.promotion = type;
      button.textContent = `${chessGlyphs[this.turn][type]} ${chessPieceNames[type]}`;
      panel.append(button);
    });
    panel.classList.remove('hidden');
  }
  finishPromotion(type) {
    if (!this.pendingPromotion) return;
    const move = this.pendingPromotion;
    this.pendingPromotion = null;
    document.querySelector('#chessPromotion').classList.add('hidden');
    if (this.onlineMode) this.submitOnlineMove(move, type);
    else this.makeMove(move, type);
  }
  makeMove(move, promotion = 'Q') {
    const piece = this.board[move.fromRow][move.fromCol];
    const captured = move.enPassant ? this.board[move.fromRow][move.toCol] : this.board[move.toRow][move.toCol];
    this.undoStack.push({
      board: cloneChessBoard(this.board),
      turn: this.turn,
      castling: { white: { ...this.castling.white }, black: { ...this.castling.black } },
      enPassant: this.enPassant && { ...this.enPassant },
      historyLength: this.history.length,
      uciHistoryLength: this.uciHistory.length,
      lastMove: this.lastMove && { ...this.lastMove }
    });
    this.lastMove = {
      fromRow: move.fromRow,
      fromCol: move.fromCol,
      toRow: move.toRow,
      toCol: move.toCol
    };
    const legal = this.legalMovesFor(this.turn);
    const alternatives = legal.filter(candidate =>
      (candidate.fromRow !== move.fromRow || candidate.fromCol !== move.fromCol) &&
      candidate.toRow === move.toRow && candidate.toCol === move.toCol &&
      this.board[candidate.fromRow][candidate.fromCol]?.type === piece.type);
    let notation = '';
    if (move.castle) notation = move.castle === 'K' ? 'O-O' : 'O-O-O';
    else {
      notation = piece.type === 'P' ? '' : piece.type;
      if (alternatives.length) {
        if (!alternatives.some(candidate => candidate.fromCol === move.fromCol)) notation += 'abcdefgh'[move.fromCol];
        else if (!alternatives.some(candidate => candidate.fromRow === move.fromRow)) notation += String(8 - move.fromRow);
        else notation += chessSquareName(move.fromRow, move.fromCol);
      }
      if (captured) notation += piece.type === 'P' ? `${'abcdefgh'[move.fromCol]}x` : 'x';
      notation += chessSquareName(move.toRow, move.toCol);
      if (piece.type === 'P' && (move.toRow === 0 || move.toRow === 7)) notation += `=${promotion}`;
    }
    this.board[move.fromRow][move.fromCol] = null;
    if (move.enPassant) this.board[move.fromRow][move.toCol] = null;
    if (move.castle) {
      const homeRow = move.fromRow, rookFrom = move.castle === 'K' ? 7 : 0, rookTo = move.castle === 'K' ? 5 : 3;
      this.board[homeRow][rookTo] = this.board[homeRow][rookFrom];
      this.board[homeRow][rookFrom] = null;
    }
    this.board[move.toRow][move.toCol] = piece.type === 'P' && (move.toRow === 0 || move.toRow === 7)
      ? { type: promotion, color: piece.color }
      : piece;
    if (piece.type === 'K') this.castling[piece.color] = { K: false, Q: false };
    const rookHomeRow = piece.color === 'white' ? 7 : 0;
    if (piece.type === 'R' && move.fromRow === rookHomeRow && move.fromCol === 0) this.castling[piece.color].Q = false;
    if (piece.type === 'R' && move.fromRow === rookHomeRow && move.fromCol === 7) this.castling[piece.color].K = false;
    if (captured?.type === 'R' && move.toRow === (captured.color === 'white' ? 7 : 0)) {
      if (move.toCol === 0) this.castling[captured.color].Q = false;
      if (move.toCol === 7) this.castling[captured.color].K = false;
    }
    this.enPassant = piece.type === 'P' && Math.abs(move.toRow - move.fromRow) === 2
      ? { row: (move.toRow + move.fromRow) / 2, col: move.fromCol }
      : null;
    this.uciHistory.push(`${chessSquareName(move.fromRow, move.fromCol)}${chessSquareName(move.toRow, move.toCol)}${piece.type === 'P' && (move.toRow === 0 || move.toRow === 7) ? promotion.toLowerCase() : ''}`);
    this.turn = this.turn === 'white' ? 'black' : 'white';
    const check = this.isInCheck(this.turn);
    const replies = this.legalMovesFor(this.turn);
    if (check) notation += replies.length ? '+' : '#';
    this.history.push(notation);
    this.selected = null;
    this.legalTargets = [];
    if (!replies.length) this.result = check ? { type: 'checkmate', winner: piece.color } : { type: 'stalemate' };
    this.render();
    if (this.aiMode && !this.result && this.turn === this.aiColor) this.requestEngineMove('ai');
  }
  render() {
    this.renderBoard();
    this.renderStatus();
    this.renderHistory();
    this.renderResult();
    document.querySelector('#undoButton').disabled = this.undoStack.length === 0;
    this.renderControls();
  }
  renderControls() {
    const waiting = Boolean(this.engineRequest || this.queuedEngineRequest);
    document.querySelector('#chessAiControls').classList.toggle('hidden', !this.aiMode);
    document.querySelector('#chessHintButton').disabled = !this.aiMode || this.engineState !== 'ready' || this.engineFailed ||
      waiting || this.turn !== 'white' || Boolean(this.result) || Boolean(this.pendingPromotion);
    document.querySelector('#chessSkill').disabled = !this.aiMode || this.engineFailed;
    this.updateOnlineControls();
  }
  renderBoard() {
    const boardElement = document.querySelector('#chessBoard');
    const checkedKing = this.isInCheck(this.turn) ? this.board.flatMap((rank, row) => rank.map((piece, col) =>
      piece?.type === 'K' && piece.color === this.turn ? { row, col } : null)).find(Boolean) : null;
    boardElement.replaceChildren();
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const piece = this.board[row][col];
      const square = document.createElement('button');
      square.type = 'button';
      square.className = `chess-square ${(row + col) % 2 ? 'dark-square' : 'light-square'}`;
      square.dataset.row = row; square.dataset.col = col;
      if ((this.lastMove?.fromRow === row && this.lastMove?.fromCol === col) ||
          (this.lastMove?.toRow === row && this.lastMove?.toCol === col)) {
        square.classList.add('last-move-square');
      }
      if (this.selected?.row === row && this.selected?.col === col) square.classList.add('selected-square');
      const targetMove = this.legalTargets.find(move => move.toRow === row && move.toCol === col);
      if (targetMove) square.classList.add(piece || targetMove.enPassant ? 'capture-square' : 'legal-square');
      if (this.hintMove?.fromRow === row && this.hintMove?.fromCol === col) square.classList.add('hint-from-square');
      if (this.hintMove?.toRow === row && this.hintMove?.toCol === col) square.classList.add('hint-to-square');
      if (checkedKing?.row === row && checkedKing?.col === col) square.classList.add('checked-square');
      const coordinate = document.createElement('span');
      coordinate.className = 'square-coordinate';
      if (row === 7) coordinate.textContent = 'abcdefgh'[col];
      if (col === 0) coordinate.textContent += `${8 - row}`;
      square.setAttribute('aria-label', `${chessSquareName(row, col)}${piece ? `, ${piece.color} ${chessPieceNames[piece.type]}` : ''}${targetMove ? ', legal move' : ''}`);
      if (piece) {
        const glyph = document.createElement('span');
        glyph.className = `chess-piece ${piece.color}-piece`;
        glyph.setAttribute('aria-hidden', 'true');
        glyph.textContent = chessGlyphs[piece.color][piece.type];
        square.append(glyph);
      }
      square.append(coordinate);
      boardElement.append(square);
    }
  }
  renderStatus() {
    const turnElement = document.querySelector('#chessTurn');
    if (this.result) {
      turnElement.textContent = this.result.type === 'draw' || this.result.type === 'stalemate' ? 'The game is a draw' : 'Checkmate';
      return;
    }
    if (this.onlineMode) {
      if (!this.onlineRoomCode || !this.onlineReady) {
        turnElement.textContent = 'Create or join a room to play online.';
      } else if (!this.onlineOpponentPresent) {
        turnElement.textContent = `${this.playerName(this.onlineColor)} is ${this.onlineColor}. Waiting for an opponent.`;
      } else if (this.onlineMovePending) {
        turnElement.textContent = 'Move sent · Waiting for the server…';
      } else if (this.turn === this.onlineColor) {
        turnElement.textContent = `Your turn · ${this.turn === 'white' ? 'White' : 'Black'}`;
      } else {
        turnElement.textContent = `${this.playerName(this.turn)} to move · Waiting`;
      }
      return;
    }
    if (this.aiMode && this.turn === this.aiColor) {
      turnElement.textContent = this.engineFailed
        ? 'Stockfish is unavailable. Undo your move or reset the game.'
        : 'Stockfish is thinking…';
      return;
    }
    turnElement.textContent = `${this.playerName(this.turn)} to move · ${this.turn === 'white' ? 'White' : 'Black'}${this.isInCheck(this.turn) ? ' · CHECK' : ''}`;
  }
  renderHistory() {
    const list = document.querySelector('#chessMoveList');
    list.replaceChildren();
    if (!this.history.length) {
      const empty = document.createElement('p');
      empty.className = 'chess-empty-history';
      empty.textContent = 'Moves will appear here as you play.';
      list.append(empty);
      return;
    }
    for (let index = 0; index < this.history.length; index += 2) {
      const row = document.createElement('div');
      row.className = 'chess-move-row';
      const number = document.createElement('span');
      number.className = 'move-number'; number.textContent = `${Math.floor(index / 2) + 1}.`;
      const whiteMove = document.createElement('span');
      whiteMove.textContent = this.history[index];
      const blackMove = document.createElement('span');
      blackMove.textContent = this.history[index + 1] || '';
      row.append(number, whiteMove, blackMove);
      list.append(row);
    }
    list.scrollTop = list.scrollHeight;
  }
  renderResult() {
    const panel = document.querySelector('#chessResult');
    panel.classList.toggle('hidden', !this.result);
    if (!this.result) return;
    const isDraw = this.result.type === 'stalemate' || this.result.type === 'draw';
    document.querySelector('#chessResultTitle').textContent = isDraw
      ? 'Draw!'
      : `${this.playerName(this.result.winner)} wins!`;
    document.querySelector('#chessResultDetail').textContent = this.result.type === 'stalemate'
      ? 'The game ended in stalemate.'
      : this.result.type === 'draw' ? 'The game ended in a draw.'
      : `Checkmate — ${this.result.winner === 'white' ? 'White' : 'Black'} has won the game.`;
  }
}
ChessGame.bound = false;

class PlaygroundGame {
  constructor() { this.reset(); }
  reset() { this.time = 0; this.swing = 0; }
  pointerDown() { this.swing += 0.45; }
  update(dt, time) {
    this.time += dt;
    const target = (pointer.x / W - 0.5) * 1.4;
    this.swing += (target - this.swing) * 0.08;
    if (time % 2 > 1.8) this.swing += Math.sin(time * 4) * 0.012;
  }
  draw(c, time) {
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#bfe9ff'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f9d564'; c.beginPath(); c.arc(820, 120, 60, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,.9)';
    c.beginPath(); c.arc(180, 140, 26, 0, Math.PI * 2); c.arc(214, 132, 32, 0, Math.PI * 2); c.arc(256, 138, 22, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(360, 150, 24, 0, Math.PI * 2); c.arc(392, 142, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#d5f5af'; c.fillRect(0, 450, W, H - 450);
    c.fillStyle = '#e6c38f'; c.fillRect(0, 430, W, 20);
    c.fillStyle = '#f5d49f'; c.fillRect(118, 415, 64, 86);
    c.fillStyle = '#7e4e38'; c.fillRect(92, 420, 18, 60);
    c.fillStyle = '#7e4e38'; c.fillRect(198, 420, 18, 60);
    c.fillStyle = '#c9e8ff'; c.fillRect(236, 430, 160, 16);
    c.fillStyle = '#3a6c8d'; c.fillRect(260, 420, 18, 76); c.fillRect(344, 420, 18, 76);
    c.strokeStyle = '#7e4e38'; c.lineWidth = 8; c.beginPath(); c.moveTo(144, 420); c.lineTo(144, 300); c.lineTo(212, 300); c.stroke();
    c.fillStyle = '#ff7b67'; c.fillRect(418, 305, 130, 110);
    c.fillStyle = '#ffd98a'; c.fillRect(440, 328, 80, 12);
    c.fillStyle = '#ff9a7e'; c.beginPath(); c.moveTo(420, 305); c.lineTo(550, 305); c.lineTo(420, 420); c.closePath(); c.fill();
    c.fillStyle = '#d05f4c'; c.fillRect(168, 242, 142, 10);
    c.strokeStyle = '#8c5d42'; c.lineWidth = 6; c.beginPath(); c.moveTo(210, 245); c.lineTo(210, 360); c.moveTo(280, 245); c.lineTo(280, 360); c.stroke();
    c.lineWidth = 4; c.beginPath(); c.moveTo(210, 245); c.lineTo(246, 214); c.lineTo(280, 245); c.moveTo(246, 214); c.lineTo(246, 360); c.stroke();
    c.strokeStyle = '#af744d'; c.lineWidth = 8; c.beginPath(); c.moveTo(248, 360); c.lineTo(246, 402); c.stroke();
    c.fillStyle = '#f8d8a6'; c.beginPath(); c.arc(246, 230, 15, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f4b57d'; c.fillRect(228, 244, 36, 20);
    c.fillStyle = '#ffc260'; c.fillRect(234, 226, 8, 14); c.fillRect(252, 226, 8, 14);
    c.save();
    c.translate(560, 282);
    c.rotate(this.swing * 0.9);
    c.fillStyle = '#f7d7c3'; c.fillRect(-5, -2, 10, 96);
    c.fillStyle = '#c84f4f'; c.fillRect(-50, 84, 100, 12);
    c.fillStyle = '#f7d7c3'; c.beginPath(); c.arc(0, 78, 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#415d7f'; c.fillRect(-20, 100, 40, 65);
    c.restore();
    c.fillStyle = '#f7d7c3'; c.beginPath(); c.arc(630, 285, 16, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c84f4f'; c.fillRect(600, 300, 60, 14);
    c.strokeStyle = '#687d76'; c.lineWidth = 4; c.beginPath(); c.moveTo(610, 332); c.lineTo(610, 390); c.moveTo(640, 332); c.lineTo(640, 390); c.stroke();
    c.fillStyle = '#7b6bbf'; c.fillRect(665, 355, 110, 60);
    c.fillStyle = '#f8efc7'; c.fillRect(690, 372, 22, 18); c.fillRect(726, 372, 22, 18); c.fillRect(762, 372, 22, 18);
    c.fillStyle = '#e7a54a'; c.fillRect(678, 390, 28, 32); c.fillRect(742, 390, 28, 32);
    c.fillStyle = '#ff7f50'; c.fillRect(425, 420, 28, 28); c.fillRect(472, 420, 28, 28); c.fillRect(520, 420, 28, 28);
    c.textAlign = 'left'; c.fillStyle = '#203d58'; c.font = '700 30px Space Grotesk'; c.fillText('PLAYGROUND', 30, 62);
    c.fillStyle = '#4d5d66'; c.font = '500 13px DM Mono'; c.fillText('SWINGS • SLIDE • CLIMB • SANDPIT', 30, 85);
    c.textAlign = 'right'; c.fillStyle = '#203d58'; c.font = '500 13px DM Mono'; c.fillText('MOVE • CLICK TO BOUNCE', W - 28, H - 28);
  }
}

function loop(now) { if (!activeGame) return; const dt = Math.min((now - last) / 1000, .033); last = now; activeGame.update(dt, now / 1000); if (activeGame.leaderboardOpen || activeGame.nameEntry || activeGame.finished) hint.classList.add('fade'); activeGame.draw(ctx, now / 1000); raf = requestAnimationFrame(loop); }
function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
function vector(x, y) { return { x, y }; }
function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function lerp(a, b, amount) { return vector(a.x + (b.x - a.x) * amount, a.y + (b.y - a.y) * amount); }
function roundedRect(c, x, y, width, height, radius, fill, stroke) { c.beginPath(); c.roundRect(x, y, width, height, radius); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.stroke(); } }
function startBeat() { if (beatTimer || !soundEnabled) return; if (!audioContext) audioContext = new AudioContext(); if (audioContext.state === 'suspended') audioContext.resume(); beatStep = 0; const tick = () => { if (!soundEnabled) return; const now = audioContext.currentTime; const oscillator = audioContext.createOscillator(); const gain = audioContext.createGain(); const frequency = [55, 55, 65.4, 49, 55, 73.4, 65.4, 49][beatStep % 8]; oscillator.type = beatStep % 4 === 2 ? 'square' : 'sine'; oscillator.frequency.setValueAtTime(frequency, now); gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(beatStep % 2 ? .035 : .11, now + .012); gain.gain.exponentialRampToValueAtTime(.0001, now + .22); oscillator.connect(gain).connect(audioContext.destination); oscillator.start(now); oscillator.stop(now + .24); beatStep++; beatTimer = setTimeout(tick, 312); }; tick(); }
function stopBeat() { clearTimeout(beatTimer); beatTimer = 0; }

class CatGame {
  constructor() { this.reset(); }
  reset() { this.left = vector(330, 355); this.right = vector(670, 355); this.leftVelocity = vector(0, 0); this.rightVelocity = vector(0, 0); this.dragging = null; this.best = 1; this.wobble = 0; }
  pointerDown() { if (distance(pointer, this.left) < 105 || distance(pointer, this.right) < 105) { this.dragging = distance(pointer, this.left) < distance(pointer, this.right) ? 'left' : 'right'; this.wobble = 1; } }
  pointerUp() { if (this.dragging) { const point = this[this.dragging]; const home = this.dragging === 'left' ? vector(330, 355) : vector(670, 355); const velocity = this[`${this.dragging}Velocity`]; velocity.x += (home.x - point.x) * 2.5; velocity.y += (home.y - point.y) * 2.5; } this.dragging = null; }
  update(dt) { for (const [name, home] of [['left', vector(330, 355)], ['right', vector(670, 355)]]) { const point = this[name]; const velocity = this[`${name}Velocity`]; if (this.dragging === name) { point.x = clamp(pointer.x, 80, 920); point.y = clamp(pointer.y, 150, H - 115); velocity.x = velocity.y = 0; } else { velocity.x += (home.x - point.x) * 30 * dt; velocity.y += (home.y - point.y) * 30 * dt; velocity.x *= Math.pow(.84, dt * 60); velocity.y *= Math.pow(.84, dt * 60); point.x += velocity.x * dt; point.y += velocity.y * dt; } } this.wobble = Math.max(0, this.wobble - dt * 2.5); this.best = Math.max(this.best, this.ratio()); }
  ratio() { return distance(this.left, this.right) / 340; }
  draw(c, time) { c.fillStyle = '#272446'; c.fillRect(0, 0, W, H); for (let index = 0; index < 22; index++) { const barHeight = 22 + (Math.sin(time * 5 + index * .7) + 1) * 22; c.fillStyle = `hsl(${260 + index * 3}deg ${35 + index % 4 * 8}% ${35 + index * 2}%)`; c.fillRect(18 + index * 46, H - barHeight, 28, barHeight); } c.fillStyle = '#73e1db'; c.font = '700 43px Space Grotesk'; c.textAlign = 'center'; c.fillText('STRETCHY CAT RAP', W / 2, 65); c.fillStyle = '#fff7ff'; c.font = '600 20px Space Grotesk'; c.fillText('Grab either end • Pull • Release • BOING!', W / 2, 105); c.textAlign = 'left'; c.fillStyle = '#f482a1'; c.font = '700 23px Space Grotesk'; c.fillText(`STRETCH  ${this.ratio().toFixed(2)}x`, 25, 31); c.fillStyle = '#fff7ff'; c.font = '16px DM Mono'; c.fillText(`BEST ${this.best.toFixed(2)}x`, 28, 57); drawCat(c, this.left, this.right, this.dragging, time, this.wobble); c.textAlign = 'right'; c.fillText(`[M] MUSIC ${soundEnabled ? 'ON' : 'OFF'}  •  [R] RESET  •  [ESC] MENU`, W - 20, H - 18); c.textAlign = 'center'; c.fillStyle = '#ffda97'; c.font = '16px DM Mono'; c.fillText(['Pull that cat, let it snap!', 'Long cat groove with a springy back!', 'Stretch left, stretch right!', 'Feline flow all through the night!'][Math.floor(time / 2) % 4], W / 2, H - 51); }
}

function drawCat(c, left, right, dragging, time, wobble) {
  const axis = vector(right.x - left.x, right.y - left.y); const length = Math.max(1, distance(left, right)); const direction = vector(axis.x / length, axis.y / length); const normal = vector(-direction.y, direction.x); const width = clamp(116 / Math.sqrt(Math.max(.6, length / 340)), 70, 135);
  const bounce = Math.sin(time * 8) * 3 * wobble; left = vector(left.x + normal.x * bounce, left.y + normal.y * bounce); right = vector(right.x - normal.x * bounce, right.y - normal.y * bounce);
  c.fillStyle = '#181329'; c.beginPath(); c.ellipse((left.x + right.x) / 2, Math.max(left.y, right.y) + width * .62, Math.max(180, length * .92), 12, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#e0a459'; c.lineWidth = 22; c.lineCap = 'round'; for (const fraction of [.18, .82]) { const hip = lerp(left, right, fraction); c.beginPath(); c.moveTo(hip.x + normal.x * width * .16, hip.y + normal.y * width * .16); c.lineTo(hip.x + direction.x * (fraction - .5) * 25, hip.y + direction.y * (fraction - .5) * 25 + width * .82); c.stroke(); c.beginPath(); c.arc(hip.x + direction.x * (fraction - .5) * 25, hip.y + direction.y * (fraction - .5) * 25 + width * .82, 16, 0, 7); c.fill(); }
  c.strokeStyle = '#ffda97'; c.lineWidth = width; c.beginPath(); c.moveTo(left.x, left.y); c.lineTo(right.x, right.y); c.stroke(); c.fillStyle = '#ffda97'; c.beginPath(); c.arc(left.x, left.y, width / 2, 0, 7); c.arc(right.x, right.y, width / 2, 0, 7); c.fill();
  c.strokeStyle = '#e0a459'; c.lineWidth = Math.max(7, width / 12); for (const fraction of [.3, .47, .64]) { const point = lerp(left, right, fraction); c.beginPath(); c.moveTo(point.x - normal.x * width * .46, point.y - normal.y * width * .46); c.lineTo(point.x - normal.x * width * .15, point.y - normal.y * width * .15); c.stroke(); }
  const tailBase = vector(left.x - direction.x * width * .28, left.y - direction.y * width * .28); c.strokeStyle = '#e0a459'; c.lineWidth = 22; c.beginPath(); c.moveTo(tailBase.x, tailBase.y); c.bezierCurveTo(tailBase.x - direction.x * 90 + normal.x * 25, tailBase.y - direction.y * 90 + normal.y * 25, tailBase.x - direction.x * 105 - normal.x * 125, tailBase.y - direction.y * 105 - normal.y * 125, tailBase.x - direction.x * 35 - normal.x * 135, tailBase.y - direction.y * 35 - normal.y * 135); c.stroke(); c.strokeStyle = '#ffda97'; c.lineWidth = 13; c.beginPath(); c.moveTo(tailBase.x, tailBase.y); c.bezierCurveTo(tailBase.x - direction.x * 90 + normal.x * 25, tailBase.y - direction.y * 90 + normal.y * 25, tailBase.x - direction.x * 105 - normal.x * 125, tailBase.y - direction.y * 105 - normal.y * 125, tailBase.x - direction.x * 35 - normal.x * 135, tailBase.y - direction.y * 35 - normal.y * 135); c.stroke();
  const head = vector(right.x + direction.x * width * .16, right.y + direction.y * width * .16); c.fillStyle = '#ffda97'; c.beginPath(); c.arc(head.x, head.y, width * .56, 0, 7); c.fill(); c.fillStyle = '#e0a459'; for (const sign of [-1, 1]) { c.beginPath(); c.moveTo(head.x - direction.x * width * .55 + normal.x * sign * width * .4, head.y - direction.y * width * .55 + normal.y * sign * width * .4); c.lineTo(head.x - direction.x * width * .05 + normal.x * sign * width * .28, head.y - direction.y * width * .05 + normal.y * sign * width * .28); c.lineTo(head.x - direction.x * width * .05 - normal.x * sign * width * .2, head.y - direction.y * width * .05 - normal.y * sign * width * .2); c.fill(); }
  c.fillStyle = '#302238'; for (const sign of [-1, 1]) { c.beginPath(); c.arc(head.x + direction.x * width * .2 + normal.x * sign * width * .2, head.y + direction.y * width * .2 + normal.y * sign * width * .2, 5, 0, 7); c.fill(); } c.fillStyle = '#f482a1'; c.beginPath(); c.arc(head.x + direction.x * width * .42, head.y + direction.y * width * .42, 7, 0, 7); c.fill();
  if (dragging) { const held = dragging === 'left' ? left : right; c.strokeStyle = '#73e1db'; c.lineWidth = 4; c.beginPath(); c.arc(held.x, held.y, width / 2 + 13, 0, 7); c.stroke(); }
}

class PopBalloonGame {
  constructor() { this.reset(); }
  reset() { this.score = 0; this.streak = 0; this.best = 0; this.elapsed = 0; this.pop = 0; this.particles = []; this.spawn(); }
  spawn() { this.balloon = vector(150 + Math.random() * 700, 180 + Math.random() * 390); this.radius = 58 + Math.random() * 18; this.color = ['#f85f79', '#ff936e', '#f5cb5c', '#5ce0d0'][this.score % 4]; }
  pointerDown() { if (distance(pointer, this.balloon) <= this.radius + 24) { this.score++; this.streak++; this.best = Math.max(this.best, this.streak); this.pop = 1; for (let index = 0; index < 18; index++) { const angle = Math.random() * Math.PI * 2; this.particles.push({ x: this.balloon.x, y: this.balloon.y, vx: Math.cos(angle) * (90 + Math.random() * 180), vy: Math.sin(angle) * (90 + Math.random() * 180), life: 1, color: this.color }); } this.spawn(); } else { this.streak = 0; } }
  update(dt) { this.elapsed += dt; this.pop = Math.max(0, this.pop - dt * 4); this.particles = this.particles.filter(particle => { particle.life -= dt * 1.8; particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.vy += 240 * dt; return particle.life > 0; }); }
  draw(c, time) { c.fillStyle = '#25384d'; c.fillRect(0, 0, W, H); c.fillStyle = '#f7d58a'; c.beginPath(); c.arc(810, 112, 56, 0, 7); c.fill(); for (let index = 0; index < 16; index++) { c.fillStyle = index % 2 ? '#36556a' : '#304b61'; c.fillRect(index * 72, 600 + Math.sin(time * 1.5 + index) * 12, 46, 100); } c.textAlign = 'left'; c.fillStyle = '#fff7df'; c.font = '700 24px Space Grotesk'; c.fillText(`POPS  ${String(this.score).padStart(2, '0')}`, 26, 42); c.fillStyle = '#f5cb5c'; c.font = '500 16px DM Mono'; c.fillText(`STREAK  ${this.streak}   BEST  ${this.best}`, 28, 69); c.textAlign = 'center'; c.fillStyle = '#fff7df'; c.font = '700 43px Space Grotesk'; c.fillText('POP THE BALLOON', W / 2, 69); c.font = '500 18px Space Grotesk'; c.fillText('Tap the balloon before it drifts away', W / 2, 104); drawBalloon(c, this.balloon, this.radius + Math.sin(time * 4) * 3, this.color); this.particles.forEach(particle => { c.globalAlpha = particle.life; c.fillStyle = particle.color; c.fillRect(particle.x, particle.y, 8, 8); }); c.globalAlpha = 1; c.textAlign = 'right'; c.fillStyle = '#d6e4e8'; c.font = '500 15px DM Mono'; c.fillText('[TAP] POP  •  [R] RESET  •  [ESC] MENU', W - 22, H - 20); }
}

function drawBalloon(c, point, radius, color) { c.save(); c.translate(point.x, point.y); c.fillStyle = color; c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 18; c.beginPath(); c.ellipse(0, 0, radius * .82, radius, -.1, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.34)'; c.beginPath(); c.ellipse(-radius * .3, -radius * .35, radius * .13, radius * .28, -.4, 0, Math.PI * 2); c.fill(); c.fillStyle = color; c.beginPath(); c.moveTo(-8, radius * .92); c.lineTo(8, radius * .92); c.lineTo(0, radius * 1.1); c.fill(); c.strokeStyle = '#e8d8d0'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, radius * 1.08); c.bezierCurveTo(16, radius * 1.5, -16, radius * 1.75, 0, radius * 2.05); c.stroke(); c.restore(); }

class GuessPasswordGame {
  constructor() {
    this.key = 'guess-my-password-state';
    this.cheat = '2217_540612';
    this.state = this.loadState();
    this.guess = '';
    this.newPassword = '';
    this.newTitle = this.state.title;
    this.mode = 'guess';
    this.activeField = 'guess';
    this.message = 'ENTER THE PASSWORD TO UNLOCK CHANGES.';
  }
  loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) || '{}');
      return {
        password: saved.password || '0000',
        title: saved.title || 'Guess My Password'
      };
    } catch (error) {
      return { password: '0000', title: 'Guess My Password' };
    }
  }
  saveState() {
    localStorage.setItem(this.key, JSON.stringify(this.state));
  }
  handleKey(event) {
    if (!event.key || event.key === 'Escape') return;
    if (event.key === 'Enter') {
      this.submit();
      return;
    }
    if (event.key === 'Tab') {
      if (this.mode === 'edit') {
        this.activeField = this.activeField === 'newPassword' ? 'newTitle' : 'newPassword';
      }
      return;
    }
    if (event.key === 'Backspace') {
      if (this.mode === 'guess') {
        this.guess = this.guess.slice(0, -1);
      } else if (this.activeField === 'newPassword') {
        this.newPassword = this.newPassword.slice(0, -1);
      } else {
        this.newTitle = this.newTitle.slice(0, -1);
      }
      return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.mode === 'guess') {
      this.guess += event.key;
    } else if (this.activeField === 'newPassword') {
      this.newPassword += event.key;
    } else {
      this.newTitle += event.key;
    }
  }
  submit() {
    if (this.mode === 'guess') {
      const guess = this.guess.trim();
      if (guess === this.state.password || guess === this.cheat) {
        this.mode = 'edit';
        this.activeField = 'newPassword';
        this.guess = '';
        this.newPassword = '';
        this.newTitle = this.state.title;
        this.message = 'PASSWORD ACCEPTED. CHOOSE A NEW PASSWORD AND TITLE.';
        return;
      }
      this.guess = '';
      this.message = 'INCORRECT PASSWORD. TRY AGAIN OR USE THE CHEAT CODE.';
      return;
    }
    const nextPassword = this.newPassword.trim();
    const nextTitle = (this.newTitle || this.state.title).trim();
    if (!nextPassword || nextPassword === this.cheat) {
      this.message = 'THE CHEAT CODE CANNOT BE YOUR NEW PASSWORD.';
      return;
    }
    this.state.password = nextPassword;
    this.state.title = nextTitle || this.state.title;
    this.saveState();
    this.mode = 'guess';
    this.activeField = 'guess';
    this.guess = '';
    this.newPassword = '';
    this.newTitle = this.state.title;
    this.message = 'PASSWORD AND TITLE SAVED.';
  }
  reset() {
    this.guess = '';
    this.newPassword = '';
    this.newTitle = this.state.title;
    this.mode = 'guess';
    this.activeField = 'guess';
    this.message = 'ENTER THE PASSWORD TO UNLOCK CHANGES.';
  }
  update() {}
  draw(c) {
    c.fillStyle = '#1b1235';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff5d6';
    c.font = '700 52px Space Grotesk';
    c.textAlign = 'center';
    c.fillText(this.state.title, W / 2, 82);

    c.fillStyle = '#91d5ff';
    c.font = '500 18px Space Grotesk';
    c.fillText('SECRET CODE / RENAME LOCK', W / 2, 118);

    c.fillStyle = '#2a2242';
    c.fillRect(110, 160, 780, 360);
    c.strokeStyle = '#7bc0ff';
    c.strokeRect(110, 160, 780, 360);

    c.fillStyle = '#dfe9ff';
    c.font = '600 24px Space Grotesk';
    c.textAlign = 'left';
    c.fillText(this.mode === 'guess' ? 'ENTER PASSWORD' : 'NEW PASSWORD', 145, 210);

    const guessBox = { x: 145, y: 225, w: 710, h: 54 };
    c.fillStyle = '#141827';
    c.fillRect(guessBox.x, guessBox.y, guessBox.w, guessBox.h);
    c.strokeStyle = this.mode === 'guess' && this.activeField === 'guess' ? '#90f0a2' : '#7bc0ff';
    c.strokeRect(guessBox.x, guessBox.y, guessBox.w, guessBox.h);
    c.fillStyle = '#f4f8ff';
    c.font = '700 28px DM Mono';
    c.fillText(this.mode === 'guess' ? this.guess : this.newPassword, 165, 260);

    if (this.mode === 'edit') {
      c.fillStyle = '#dfe9ff';
      c.font = '600 24px Space Grotesk';
      c.fillText('NEW GAME NAME', 145, 320);
      const nameBox = { x: 145, y: 335, w: 710, h: 54 };
      c.fillStyle = '#141827';
      c.fillRect(nameBox.x, nameBox.y, nameBox.w, nameBox.h);
      c.strokeStyle = this.activeField === 'newTitle' ? '#90f0a2' : '#7bc0ff';
      c.strokeRect(nameBox.x, nameBox.y, nameBox.w, nameBox.h);
      c.fillStyle = '#f4f8ff';
      c.font = '700 25px DM Mono';
      c.fillText(this.newTitle, 165, 370);
    }

    c.fillStyle = '#dfe9ff';
    c.font = '600 22px Space Grotesk';
    c.fillText(this.message, 145, 520);

    c.fillStyle = '#90f0a2';
    c.fillRect(690, 540, 165, 52);
    c.fillStyle = '#183124';
    c.font = '700 24px Space Grotesk';
    c.textAlign = 'center';
    c.fillText(this.mode === 'guess' ? 'TRY' : 'SAVE', 772, 575);
    c.textAlign = 'left';
  }
  pointerDown() {
    const saveButton = { x: 690, y: 540, w: 165, h: 52 };
    if (pointer.x >= saveButton.x && pointer.x <= saveButton.x + saveButton.w && pointer.y >= saveButton.y && pointer.y <= saveButton.y + saveButton.h) {
      this.submit();
      return;
    }

    if (this.mode === 'guess') {
      const guessBox = { x: 145, y: 225, w: 710, h: 54 };
      if (pointer.x >= guessBox.x && pointer.x <= guessBox.x + guessBox.w && pointer.y >= guessBox.y && pointer.y <= guessBox.y + guessBox.h) {
        this.activeField = 'guess';
      }
      return;
    }

    const newPasswordBox = { x: 145, y: 225, w: 710, h: 54 };
    const newTitleBox = { x: 145, y: 335, w: 710, h: 54 };

    if (pointer.x >= newPasswordBox.x && pointer.x <= newPasswordBox.x + newPasswordBox.w && pointer.y >= newPasswordBox.y && pointer.y <= newPasswordBox.y + newPasswordBox.h) {
      this.activeField = 'newPassword';
      return;
    }

    if (pointer.x >= newTitleBox.x && pointer.x <= newTitleBox.x + newTitleBox.w && pointer.y >= newTitleBox.y && pointer.y <= newTitleBox.y + newTitleBox.h) {
      this.activeField = 'newTitle';
    }
  }
}

class BoondoggleGame {
  constructor() { this.reset(); }
  reset() {
    this.board = [
      ['B', 'L', 'O', 'O'],
      ['R', 'O', 'O', 'M'],
      ['G', 'L', 'O', 'W'],
      ['S', 'T', 'A', 'R']
    ];
    this.pegPositions = [];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        this.pegPositions.push({
          x: 195 + col * 165,
          y: 180 + row * 135,
          row,
          col,
          index: row * 4 + col
        });
      }
    }
    this.selected = [];
    this.word = '';
    this.message = 'PULL STRING • CLICK ADJACENT PEGS';
    this.score = 0;
    this.found = new Set();
    this.timeLeft = 60;
    this.flash = 0;
    this.sparks = Array.from({ length: 18 }, () => ({
      x: 220 + Math.random() * 560,
      y: 220 + Math.random() * 300,
      r: 2 + Math.random() * 4,
      a: Math.random() * Math.PI * 2,
      v: 0.5 + Math.random() * 1.1
    }));
  }
  handleKey(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      this.submit();
      return true;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      if (this.selected.length) {
        this.selected.pop();
        this.word = this.currentWord();
      }
      this.message = this.selected.length ? `STRING • ${this.word.toUpperCase()}` : 'PULL STRING • CLICK ADJACENT PEGS';
      return true;
    }
    return false;
  }
  currentWord() {
    return this.selected.map(index => this.board[Math.floor(index / 4)][index % 4]).join('');
  }
  validWords() {
    return new Set(['BLOOM', 'LOOM', 'ROOM', 'GLOW', 'STAR', 'FLOW', 'SLOW', 'BOLT', 'ROAM', 'BOOM', 'ART', 'RAT', 'TAR', 'ARM', 'BAR', 'GOAL', 'WARM', 'BLOWS', 'GLOAT', 'STORM']);
  }
  isAdjacent(indexA, indexB) {
    const rowA = Math.floor(indexA / 4);
    const colA = indexA % 4;
    const rowB = Math.floor(indexB / 4);
    const colB = indexB % 4;
    return Math.abs(rowA - rowB) <= 1 && Math.abs(colA - colB) <= 1;
  }
  getPegAtPointer() {
    for (const peg of this.pegPositions) {
      const distanceToPeg = Math.hypot(pointer.x - peg.x, pointer.y - peg.y);
      if (distanceToPeg < 34) return peg.index;
    }
    return null;
  }
  pointerDown() {
    const index = this.getPegAtPointer();
    if (index === null) return;
    if (this.selected.includes(index)) {
      if (this.selected[this.selected.length - 1] === index) {
        this.selected.pop();
      }
      this.word = this.currentWord();
      this.message = this.selected.length ? `STRING • ${this.word.toUpperCase()}` : 'PULL STRING • CLICK ADJACENT PEGS';
      return;
    }
    if (!this.selected.length) {
      this.selected = [index];
      this.word = this.currentWord();
      this.message = `STRING • ${this.word.toUpperCase()}`;
      return;
    }
    const last = this.selected[this.selected.length - 1];
    if (!this.isAdjacent(last, index)) {
      this.selected = [index];
      this.word = this.currentWord();
      this.message = `NEW STRING • ${this.word.toUpperCase()}`;
      return;
    }
    this.selected.push(index);
    this.word = this.currentWord();
    this.message = `STRING • ${this.word.toUpperCase()}`;
  }
  submit() {
    const candidate = this.word.toUpperCase();
    if (candidate.length < 3) {
      this.message = 'NEED 3 LETTERS OR MORE';
      return;
    }
    if (!this.validWords().has(candidate)) {
      this.message = `${candidate} ISN'T ON THE STRING LIST`; this.flash = 1; this.selected = []; this.word = ''; return;
    }
    if (this.found.has(candidate)) {
      this.message = `${candidate} IS ALREADY WOVEN`; this.selected = []; this.word = ''; return;
    }
    this.found.add(candidate);
    const base = Math.max(6, candidate.length * 4);
    this.score += base;
    this.message = `${candidate} • +${base} POINTS`; this.flash = 1; this.selected = []; this.word = '';
  }
  update(dt) {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.flash = Math.max(0, this.flash - dt * 1.8);
    for (const spark of this.sparks) {
      spark.a += spark.v * dt * 2.8;
      spark.x += Math.cos(spark.a) * 7 * dt * 60;
      spark.y += Math.sin(spark.a) * 5 * dt * 60;
      if (spark.x < 120 || spark.x > 900 || spark.y < 120 || spark.y > 620) {
        spark.x = 180 + Math.random() * 640;
        spark.y = 160 + Math.random() * 360;
      }
    }
  }
  draw(c, time) {
    c.fillStyle = '#0f1325'; c.fillRect(0, 0, W, H);
    const gloss = c.createLinearGradient(0, 0, 0, H);
    gloss.addColorStop(0, '#1d2345');
    gloss.addColorStop(0.55, '#182c3f');
    gloss.addColorStop(1, '#121d2d');
    c.fillStyle = gloss; c.fillRect(0, 0, W, H);

    for (const spark of this.sparks) {
      c.fillStyle = `hsla(${205 + spark.r * 16}deg 90% 75% / 0.75)`;
      c.beginPath(); c.arc(spark.x, spark.y, spark.r, 0, Math.PI * 2); c.fill();
    }

    roundedRect(c, 26, 26, 220, 86, 20, 'rgba(21, 30, 51, 0.72)', 'rgba(191, 216, 255, 0.45)');
    c.fillStyle = '#f6f1d4'; c.font = '700 42px Space Grotesk'; c.textAlign = 'left'; c.fillText('BOONDOGGLE', 42, 74);
    c.fillStyle = '#bfdcff'; c.font = '600 14px DM Mono'; c.fillText('PLASTIC STRING / WORD LOOP', 44, 97);

    roundedRect(c, 760, 28, 200, 86, 20, 'rgba(255, 220, 136, 0.12)', 'rgba(255, 222, 168, 0.42)');
    c.fillStyle = '#f8d677'; c.font = '600 12px DM Mono'; c.fillText('SCORE', 786, 54);
    c.fillStyle = '#fff8de'; c.font = '700 34px Space Grotesk'; c.fillText(String(this.score).padStart(3, '0'), 786, 90);

    roundedRect(c, 392, 28, 190, 86, 20, 'rgba(143, 220, 210, 0.10)', 'rgba(138, 229, 206, 0.42)');
    c.fillStyle = '#abe2d4'; c.font = '600 12px DM Mono'; c.fillText('TIMER', 426, 54);
    c.fillStyle = '#ebfff9'; c.font = '700 34px Space Grotesk'; c.fillText(`${Math.ceil(this.timeLeft)}s`, 426, 90);

    c.save();
    c.translate(0, 0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let index = 0; index < this.selected.length - 1; index++) {
      const pegA = this.pegPositions[this.selected[index]];
      const pegB = this.pegPositions[this.selected[index + 1]];
      const glow = index % 2 === 0 ? '#ffc857' : '#8fe7ff';
      c.strokeStyle = 'rgba(255,255,255,0.15)';
      c.lineWidth = 30;
      c.beginPath(); c.moveTo(pegA.x, pegA.y); c.lineTo(pegB.x, pegB.y); c.stroke();
      c.strokeStyle = glow;
      c.lineWidth = 16;
      c.beginPath(); c.moveTo(pegA.x, pegA.y); c.lineTo(pegB.x, pegB.y); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.8)';
      c.lineWidth = 5;
      c.beginPath(); c.moveTo(pegA.x, pegA.y); c.lineTo(pegB.x, pegB.y); c.stroke();
    }
    c.restore();

    for (const peg of this.pegPositions) {
      const isSelected = this.selected.includes(peg.index);
      c.fillStyle = isSelected ? '#f7dc85' : '#dfe8ff';
      c.strokeStyle = isSelected ? '#fff2b7' : 'rgba(180, 208, 255, 0.7)';
      c.lineWidth = isSelected ? 5 : 3;
      c.beginPath(); c.arc(peg.x, peg.y, 28, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = isSelected ? '#2d3468' : '#1f2d4f';
      c.font = '700 28px Space Grotesk'; c.textAlign = 'center';
      c.fillText(this.board[peg.row][peg.col], peg.x, peg.y + 10);
    }

    roundedRect(c, 120, 603, 760, 70, 18, 'rgba(15, 20, 33, 0.82)', 'rgba(160, 210, 255, 0.45)');
    c.fillStyle = '#eef7ff'; c.font = '600 22px Space Grotesk'; c.textAlign = 'left';
    c.fillText(this.message, 146, 647);

    c.fillStyle = '#d7f9ff'; c.font = '500 15px DM Mono'; c.fillText('FOUND', 720, 624);
    c.fillStyle = '#f4ead1'; c.font = '600 16px DM Mono';
    const found = Array.from(this.found).slice(-6);
    c.fillText(found.length ? found.join(' • ') : 'NONE YET', 720, 648);

    c.textAlign = 'right'; c.fillStyle = '#d7ebff'; c.font = '500 14px DM Mono'; c.fillText('[ENTER] LOCK • [BACKSPACE] UNDO • [R] SHUFFLE', W - 32, H - 26);

    if (this.timeLeft <= 0) {
      c.fillStyle = 'rgba(8,11,18,.72)'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#fff4be'; c.font = '700 52px Space Grotesk'; c.textAlign = 'center'; c.fillText('ROUND OVER', W / 2, 310);
      c.fillStyle = '#dfeefc'; c.font = '600 20px Space Grotesk'; c.fillText(`FINAL SCORE • ${this.score}`, W / 2, 350);
      c.fillStyle = '#9ed8ff'; c.font = '500 15px DM Mono'; c.fillText('PRESS R TO PULL A NEW STRING BOARD', W / 2, 390);
    }
  }
}

class RunAwayGame {
  constructor() { this.reset(); }
  reset() { this.mouse = vector(220, 390); this.cat = vector(780, 300); this.elapsed = 0; this.best = 0; this.over = false; this.dragging = false; }
  pointerDown() { if (!this.over && distance(pointer, this.mouse) < 90) this.dragging = true; }
  pointerUp() { this.dragging = false; }
  update(dt) {
    if (this.over) return;
    if (this.dragging) {
      this.mouse.x = clamp(pointer.x, 64, W - 64);
      this.mouse.y = clamp(pointer.y, 125, H - 72);
    }
    const chase = vector(this.mouse.x - this.cat.x, this.mouse.y - this.cat.y);
    const chaseDistance = Math.max(1, distance(this.mouse, this.cat));
    const catSpeed = 92;
    this.cat.x += chase.x / chaseDistance * catSpeed * dt;
    this.cat.y += chase.y / chaseDistance * catSpeed * dt;
    this.elapsed += dt;
    this.best = Math.max(this.best, this.elapsed);
    if (distance(this.mouse, this.cat) < 58) this.over = true;
  }
  draw(c, time) {
    c.fillStyle = '#183c3a'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(128, 221, 179, .18)'; c.lineWidth = 2;
    for (let x = 0; x <= W; x += 50) { c.beginPath(); c.moveTo(x, 96); c.lineTo(x, H); c.stroke(); }
    for (let y = 110; y <= H; y += 50) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.fillStyle = '#eaffd0'; c.font = '700 39px Space Grotesk'; c.textAlign = 'center'; c.fillText('RUN AWAY FROM THE CAT', W / 2, 62);
    c.fillStyle = '#8be0b5'; c.font = '500 17px DM Mono'; c.fillText('KEEP THE MOUSE MOVING', W / 2, 91);
    c.textAlign = 'left'; c.fillStyle = '#f8e7a2'; c.font = '700 22px Space Grotesk'; c.fillText(`TIME  ${this.elapsed.toFixed(1)}s`, 25, 40);
    c.fillStyle = '#d4f3dc'; c.font = '15px DM Mono'; c.fillText(`BEST  ${this.best.toFixed(1)}s`, 27, 67);
    drawChaseCat(c, this.cat, time); drawMouse(c, this.mouse, this.dragging, time);
    c.textAlign = 'right'; c.fillStyle = '#d4f3dc'; c.font = '15px DM Mono'; c.fillText('[HOLD + DRAG] MOVE  •  [R] RESET  •  [ESC] MENU', W - 22, H - 20);
    if (this.over) {
      c.fillStyle = 'rgba(8, 25, 25, .82)'; c.fillRect(0, 0, W, H); roundedRect(c, 245, 235, 510, 240, 18, '#351f35', '#ff9a76');
      c.textAlign = 'center'; c.fillStyle = '#fff4d6'; c.font = '700 54px Space Grotesk'; c.fillText('CAUGHT!', W / 2, 325); c.font = '20px Space Grotesk'; c.fillText(`You lasted ${this.elapsed.toFixed(1)} seconds.`, W / 2, 373); c.font = '500 14px DM Mono'; c.fillText('PRESS R OR USE RESET TO RUN AGAIN', W / 2, 425);
    }
  }
}

class NotesApp {
  constructor() {
    this.storageKey = 'game-center-notes';
    this.notes = this.load();
    this.activeId = this.notes[0] ? this.notes[0].id : null;
    this.search = document.querySelector('#notesSearch');
    this.list = document.querySelector('#notesList');
    this.titleInput = document.querySelector('#noteTitleInput');
    this.bodyInput = document.querySelector('#noteBodyInput');
    this.colorInput = document.querySelector('#noteColor');
    this.status = document.querySelector('#saveStatus');
    this.bindEvents();
  }
  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch (error) {}
    return [{ id: crypto.randomUUID(), title: 'Welcome to Notes', body: 'A quiet place for bright ideas.\n\nStart typing here, then pin anything you want to keep close.', color: '#f6d36f', pinned: true, updated: Date.now() }];
  }
  bindEvents() {
    document.querySelector('#newNoteButton').addEventListener('click', () => this.create());
    document.querySelector('#pinnedFilter').addEventListener('click', event => { event.currentTarget.setAttribute('aria-pressed', event.currentTarget.getAttribute('aria-pressed') !== 'true'); this.renderList(); });
    document.querySelector('#pinNoteButton').addEventListener('click', () => this.togglePin());
    document.querySelector('#deleteNoteButton').addEventListener('click', () => this.remove());
    document.querySelector('#exportNoteButton').addEventListener('click', () => this.exportNote());
    this.search.addEventListener('input', () => this.renderList());
    this.titleInput.addEventListener('input', () => this.updateActive());
    this.bodyInput.addEventListener('input', () => this.updateActive());
    this.colorInput.addEventListener('input', () => this.updateActive());
    document.addEventListener('keydown', event => {
      if (!notesView.classList.contains('hidden')) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); this.create(); }
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') { event.preventDefault(); this.togglePin(); }
      }
    });
  }
  open() { this.renderList(); this.select(this.activeId || (this.notes[0] ? this.notes[0].id : null)); }
  active() { return this.notes.find(note => note.id === this.activeId); }
  create() { const note = { id: crypto.randomUUID(), title: 'Untitled note', body: '', color: '#b9e3d0', pinned: false, updated: Date.now() }; this.notes.unshift(note); this.activeId = note.id; this.persist(); this.renderList(); this.select(note.id); this.titleInput.focus(); this.titleInput.select(); }
  select(id) { const note = this.notes.find(item => item.id === id); if (!note) return; this.activeId = id; this.titleInput.value = note.title; this.bodyInput.value = note.body; this.colorInput.value = note.color; document.querySelector('#pinNoteButton').textContent = note.pinned ? '★ PINNED' : '☆ PIN'; document.querySelector('#pinNoteButton').setAttribute('aria-pressed', note.pinned); document.querySelector('#noteMeta').textContent = `UPDATED ${new Date(note.updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).toUpperCase()}`; this.renderList(); }
  updateActive() { const note = this.active(); if (!note) return; note.title = this.titleInput.value || 'Untitled note'; note.body = this.bodyInput.value; note.color = this.colorInput.value; note.updated = Date.now(); this.persist(); this.renderList(); document.querySelector('#noteMeta').textContent = 'SAVING...'; clearTimeout(this.saveLabelTimer); this.saveLabelTimer = setTimeout(() => { document.querySelector('#noteMeta').textContent = `UPDATED ${new Date(note.updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).toUpperCase()}`; }, 450); }
  togglePin() { const note = this.active(); if (!note) return; note.pinned = !note.pinned; note.updated = Date.now(); this.persist(); this.select(note.id); }
  remove() { if (!this.active() || !confirm('Delete this note?')) return; this.notes = this.notes.filter(note => note.id !== this.activeId); if (!this.notes.length) this.create(); else { this.activeId = this.notes[0].id; this.renderList(); this.select(this.activeId); } this.persist(); }
  persist() { localStorage.setItem(this.storageKey, JSON.stringify(this.notes)); this.status.textContent = 'ALL CHANGES SAVED'; }
  renderList() { const query = this.search.value.trim().toLowerCase(); const pinnedOnly = document.querySelector('#pinnedFilter').getAttribute('aria-pressed') === 'true'; const visible = this.notes.filter(note => (!pinnedOnly || note.pinned) && (!query || `${note.title} ${note.body}`.toLowerCase().includes(query))); document.querySelector('#notesCount').textContent = `${visible.length} ${visible.length === 1 ? 'NOTE' : 'NOTES'}`; this.list.innerHTML = visible.map(note => `<button class="note-list-item ${note.id === this.activeId ? 'selected' : ''}" data-note-id="${note.id}" style="--note-accent:${note.color}" type="button"><span class="note-item-top"><strong>${this.escape(note.title || 'Untitled note')}</strong><span>${note.pinned ? '★' : ''}</span></span><span>${this.escape(note.body.replace(/\s+/g, ' ').trim().slice(0, 72) || 'No text yet')}</span><small>${this.relative(note.updated)}</small></button>`).join('') || '<p class="empty-notes">No notes match that search.</p>'; this.list.querySelectorAll('[data-note-id]').forEach(item => item.addEventListener('click', () => this.select(item.dataset.noteId))); }
  relative(timestamp) { const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000)); return minutes < 1 ? 'JUST NOW' : minutes < 60 ? `${minutes}M AGO` : `${Math.round(minutes / 60)}H AGO`; }
  escape(value) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character])); }
  exportNote() { const note = this.active(); if (!note) return; const blob = new Blob([`${note.title}\n\n${note.body}`], { type: 'text/plain' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `${note.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'note'}.txt`; link.click(); URL.revokeObjectURL(link.href); }
}

class OrbitGardenGame {
  constructor() { this.reset(); }
  reset() {
    this.sun = vector(W / 2, 370); this.moon = vector(W / 2 + 220, 370); this.target = vector(this.moon.x, this.moon.y); this.flowers = []; this.particles = []; this.score = 0; this.combo = 0; this.best = 0; this.energy = 100; this.elapsed = 0; this.pulse = 0; this.flare = 0; this.flareWarning = 0; this.flareAngle = 0; this.spawnTimer = 0; this.lost = false;
    for (let index = 0; index < 8; index++) this.spawnFlower();
  }
  spawnFlower() { const angle = Math.random() * Math.PI * 2; const radius = 105 + Math.random() * 240; this.flowers.push({ x: this.sun.x + Math.cos(angle) * radius, y: this.sun.y + Math.sin(angle) * radius, radius: 8 + Math.random() * 5, phase: Math.random() * 7 }); }
  pointerDown() { this.pulse = 1; this.energy = Math.max(0, this.energy - 8); }
  update(dt, time) {
    if (this.lost) return;
    this.elapsed += dt; this.target = vector(clamp(pointer.x, 45, W - 45), clamp(pointer.y, 125, H - 65)); this.moon.x += (this.target.x - this.moon.x) * Math.min(1, dt * 8); this.moon.y += (this.target.y - this.moon.y) * Math.min(1, dt * 8); this.pulse = Math.max(0, this.pulse - dt * 2.8); this.energy = Math.min(100, this.energy + dt * 2.2); this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.flowers.length < 12) { this.spawnFlower(); this.spawnTimer = 2.2; }
    this.flare = Math.max(0, this.flare - dt); if (this.flareWarning > 0) { this.flareWarning -= dt; if (this.flareWarning <= 0) this.flare = 1.8; } if (this.elapsed > 5 && Math.floor(this.elapsed / 7) !== Math.floor((this.elapsed - dt) / 7)) { this.flareWarning = 1.5; this.flare = 0; this.flareAngle = Math.random() * Math.PI * 2; }
    this.flowers = this.flowers.filter(flower => { const hit = distance(this.moon, flower) < 30; if (hit) { this.score++; this.combo++; this.best = Math.max(this.best, this.combo); this.bloom(flower, time); return false; } if (distance(this.moon, flower) > 370) this.combo = 0; return true; });
    const moonAngle = Math.atan2(this.moon.y - this.sun.y, this.moon.x - this.sun.x); const angleDelta = Math.atan2(Math.sin(moonAngle - this.flareAngle), Math.cos(moonAngle - this.flareAngle)); if (this.flare > 0 && Math.abs(angleDelta) < .25 && distance(this.moon, this.sun) < 330) { this.energy = Math.max(0, this.energy - dt * 35); this.combo = 0; }
    if (this.energy <= 0) this.lost = true; this.particles = this.particles.filter(particle => { particle.life -= dt * 1.6; particle.x += particle.vx * dt; particle.y += particle.vy * dt; return particle.life > 0; });
  }
  bloom(flower, time) { for (let index = 0; index < 12; index++) { const angle = index / 12 * Math.PI * 2; this.particles.push({ x: flower.x, y: flower.y, vx: Math.cos(angle) * (30 + Math.random() * 70), vy: Math.sin(angle) * (30 + Math.random() * 70), life: 1, color: `hsl(${(time * 50 + index * 25) % 360} 75% 67%)` }); } }
  draw(c, time) {
    c.fillStyle = '#0d1b2a'; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(88,159,170,.12)'; for (let index = 0; index < 40; index++) { const x = (index * 173) % W; const y = (index * 97) % H; c.beginPath(); c.arc(x, y, 1 + index % 3, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = 'rgba(161,230,214,.25)'; c.lineWidth = 2; for (const radius of [130, 225, 315]) { c.beginPath(); c.arc(this.sun.x, this.sun.y, radius, 0, Math.PI * 2); c.stroke(); }
    c.fillStyle = '#f6d36f'; c.shadowColor = '#f6d36f'; c.shadowBlur = 40 + Math.sin(time * 3) * 8; c.beginPath(); c.arc(this.sun.x, this.sun.y, 52 + Math.sin(time * 2) * 3, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
    this.flowers.forEach(flower => { c.save(); c.translate(flower.x, flower.y); c.rotate(time + flower.phase); c.fillStyle = '#a1e6d6'; c.beginPath(); for (let petal = 0; petal < 6; petal++) { c.rotate(Math.PI / 3); c.ellipse(0, flower.radius * .9, flower.radius * .45, flower.radius, 0, 0, Math.PI * 2); } c.fill(); c.fillStyle = '#fff4bd'; c.beginPath(); c.arc(0, 0, flower.radius * .35, 0, Math.PI * 2); c.fill(); c.restore(); });
    if (this.flareWarning > 0 || this.flare > 0) { c.save(); c.translate(this.sun.x, this.sun.y); c.rotate(this.flareAngle); c.strokeStyle = this.flareWarning > 0 ? `rgba(255,218,111,${.55 + Math.sin(time * 16) * .25})` : `rgba(255,136,102,${this.flare / 2})`; c.lineWidth = this.flareWarning > 0 ? 5 : 16; if (this.flareWarning > 0) c.setLineDash([14, 12]); c.beginPath(); c.moveTo(68, 0); c.lineTo(330, 0); c.stroke(); c.setLineDash([]); c.restore(); }
    this.particles.forEach(particle => { c.globalAlpha = particle.life; c.fillStyle = particle.color; c.beginPath(); c.arc(particle.x, particle.y, 4, 0, Math.PI * 2); c.fill(); }); c.globalAlpha = 1;
    if (this.pulse > 0) { c.strokeStyle = `rgba(246,211,111,${this.pulse})`; c.lineWidth = 4; c.beginPath(); c.arc(this.moon.x, this.moon.y, 28 + (1 - this.pulse) * 70, 0, Math.PI * 2); c.stroke(); }
    c.save(); c.translate(this.moon.x, this.moon.y); c.rotate(time * 2); c.fillStyle = '#b9f3e3'; c.shadowColor = '#a1e6d6'; c.shadowBlur = 18; c.beginPath(); c.moveTo(0, -17); c.lineTo(14, 0); c.lineTo(0, 17); c.lineTo(-14, 0); c.closePath(); c.fill(); c.restore();
    c.textAlign = 'left'; c.fillStyle = '#f4f0e7'; c.font = '700 29px Space Grotesk'; c.fillText('ORBIT GARDEN', 25, 40); c.fillStyle = '#a1e6d6'; c.font = '14px DM Mono'; c.fillText(`BLOOMS  ${String(this.score).padStart(2, '0')}   COMBO  x${this.combo}`, 28, 68); c.textAlign = 'right'; c.fillStyle = '#f4f0e7'; c.fillText(`SUN ENERGY  ${Math.ceil(this.energy)}%`, W - 24, 39); c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(W - 220, 53, 195, 9); c.fillStyle = '#f6d36f'; c.fillRect(W - 220, 53, 195 * this.energy / 100, 9); c.fillStyle = '#d7e9df'; c.font = '14px DM Mono'; c.fillText('[MOVE] GUIDE MOON  •  [TAP] PULSE  •  [R] RESET', W - 22, H - 20); c.textAlign = 'center'; c.fillStyle = this.flareWarning > 0 ? '#ffda6e' : '#fff4bd'; c.font = '16px Space Grotesk'; c.fillText(this.flareWarning > 0 ? 'WARNING: SOLAR FLARE INCOMING' : this.flare > 0 ? 'SOLAR FLARE! DODGE THE ORANGE RAY' : 'COLLECT THE BLOOMS • KEEP THE SUN ALIVE', W / 2, 102);
    if (this.lost) { c.fillStyle = 'rgba(7,19,31,.86)'; c.fillRect(0, 0, W, H); roundedRect(c, 235, 245, 530, 220, 18, '#402438', '#ff9c7a'); c.fillStyle = '#fff4bd'; c.font = '700 52px Space Grotesk'; c.fillText('SUNLIGHT LOST', W / 2, 332); c.fillStyle = '#f5d8d0'; c.font = '18px DM Mono'; c.fillText(`The flare reached the sun after ${this.score} blooms.`, W / 2, 375); c.font = '14px DM Mono'; c.fillText('PRESS R OR USE RESET TO TRY AGAIN', W / 2, 422); }
  }
}

class DrawingGame {
  constructor() { this.reset(); }
  reset() { this.strokes = []; this.activeStroke = null; this.color = '#17211d'; this.size = 10; this.rainbow = false; this.mirror = false; this.totalPoints = 0; }
  pointerDown() {
    const tool = this.toolAt(pointer.x, pointer.y);
    if (tool) { this.useTool(tool); return; }
    if (pointer.y < 92) return;
    this.activeStroke = { color: this.color, size: this.size, points: [] };
    this.addPoint(pointer.x, pointer.y);
  }
  pointerUp() { if (this.activeStroke && this.activeStroke.points && this.activeStroke.points.length > 1) this.strokes.push(this.activeStroke); this.activeStroke = null; }
  update() { if (this.activeStroke && pointer.down) this.addPoint(pointer.x, pointer.y); }
  addPoint(x, y) {
    if (y < 92) return;
    const point = { x: clamp(x, 18, W - 18), y: clamp(y, 102, H - 18) };
    const points = this.activeStroke.points;
    if (!points.length || distance(point, points[points.length - 1]) > 2) { points.push(point); this.totalPoints++; }
  }
  toolAt(x, y) {
    if (y < 72 && x >= 24 && x <= 238) return 'color';
    if (y < 72 && x >= 258 && x <= 365) return 'sizeDown';
    if (y < 72 && x >= 370 && x <= 477) return 'sizeUp';
    if (y < 72 && x >= 490 && x <= 610) return 'rainbow';
    if (y < 72 && x >= 625 && x <= 735) return 'mirror';
    if (y < 72 && x >= 748 && x <= 839) return 'undo';
    if (y < 72 && x >= 852 && x <= 978) return 'clear';
    return null;
  }
  useTool(tool) {
    if (tool === 'color') this.color = ['#17211d', '#ef6351', '#4c6fff', '#f2b134', '#38a169'][this.strokes.length % 5];
    if (tool === 'sizeDown') this.size = clamp(this.size - 3, 3, 36);
    if (tool === 'sizeUp') this.size = clamp(this.size + 3, 3, 36);
    if (tool === 'rainbow') this.rainbow = !this.rainbow;
    if (tool === 'mirror') this.mirror = !this.mirror;
    if (tool === 'undo') { this.strokes.pop(); this.totalPoints = this.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0); }
    if (tool === 'clear') this.reset();
  }
  draw(c, time) {
    c.fillStyle = '#f7f4ec'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.fillRect(0, 88, W, H - 88);
    c.strokeStyle = '#e8e2d7'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 88); c.lineTo(W, 88); c.stroke();
    c.fillStyle = '#17211d'; c.font = '700 22px Space Grotesk'; c.textAlign = 'left'; c.fillText('DRAWING GAME', 24, 31); c.fillStyle = '#758078'; c.font = '12px DM Mono'; c.fillText(`${this.totalPoints} INK POINTS`, 25, 55);
    this.button(c, 258, 16, 101, 42, 'SIZE −', this.size <= 3); this.button(c, 370, 16, 101, 42, 'SIZE +', this.size >= 36); this.button(c, 490, 16, 113, 42, this.rainbow ? 'RAINBOW ON' : 'RAINBOW', this.rainbow); this.button(c, 625, 16, 105, 42, this.mirror ? 'MIRROR ON' : 'MIRROR', this.mirror); this.button(c, 748, 16, 91, 42, 'UNDO', false); this.button(c, 852, 16, 126, 42, 'CLEAR PAGE', false);
    c.fillStyle = this.color; c.beginPath(); c.arc(226, 37, this.size / 2 + 6, 0, Math.PI * 2); c.fill(); [...this.strokes, ...(this.activeStroke ? [this.activeStroke] : [])].forEach(stroke => this.drawStroke(c, stroke, time));
    c.fillStyle = 'rgba(23,33,29,.5)'; c.font = '12px DM Mono'; c.textAlign = 'center'; c.fillText(this.mirror ? 'MIRROR MODE ACTIVE' : 'MAKE A MARK • THEN MAKE ANOTHER', W / 2, H - 14); c.textAlign = 'left';
  }
  button(c, x, y, width, height, label, active) { roundedRect(c, x, y, width, height, 4, active ? '#d8ef63' : '#fff', '#d9d3c7'); c.fillStyle = '#17211d'; c.font = '11px DM Mono'; c.textAlign = 'center'; c.fillText(label, x + width / 2, y + 26); }
  drawStroke(c, stroke, time) {
    const points = stroke.points; if (points.length < 1) return;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = stroke.size; c.strokeStyle = this.rainbow ? `hsl(${(time * 80 + points[0].x) % 360} 75% 52%)` : stroke.color; c.beginPath(); c.moveTo(points[0].x, points[0].y); points.slice(1).forEach(point => c.lineTo(point.x, point.y)); c.stroke();
    if (this.mirror && points[0].x !== W / 2) { c.beginPath(); c.moveTo(W - points[0].x, points[0].y); points.slice(1).forEach(point => c.lineTo(W - point.x, point.y)); c.stroke(); } c.restore();
  }
}

function drawMouse(c, point, dragging, time) {
  c.save(); c.translate(point.x, point.y); c.rotate(Math.sin(time * 5) * .04); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 33, 43, 11, 0, 0, 7); c.fill();
  c.fillStyle = '#e8edf0'; c.beginPath(); c.ellipse(0, 0, 34, 27, 0, 0, 7); c.fill(); c.fillStyle = '#f39c9c'; c.beginPath(); c.arc(-20, -21, 14, 0, 7); c.arc(20, -21, 14, 0, 7); c.fill(); c.fillStyle = '#26353d'; c.beginPath(); c.arc(13, -5, 4, 0, 7); c.fill(); c.fillStyle = '#ef8a8a'; c.beginPath(); c.arc(32, 3, 6, 0, 7); c.fill(); c.strokeStyle = '#f39c9c'; c.lineWidth = 3; c.beginPath(); c.moveTo(-27, 12); c.bezierCurveTo(-78, 42, -78, -10, -46, 8); c.stroke();
  if (dragging) { c.strokeStyle = '#f8e7a2'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 47, 0, 7); c.stroke(); } c.restore();
}

function drawChaseCat(c, point, time) {
  c.save(); c.translate(point.x, point.y); c.rotate(Math.sin(time * 8) * .05); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 38, 48, 12, 0, 0, 7); c.fill(); c.fillStyle = '#ef8354'; c.beginPath(); c.ellipse(0, 0, 42, 34, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(-31, -20); c.lineTo(-36, -59); c.lineTo(-7, -35); c.moveTo(31, -20); c.lineTo(36, -59); c.lineTo(7, -35); c.fill(); c.fillStyle = '#452738'; c.beginPath(); c.arc(-15, -5, 5, 0, 7); c.arc(15, -5, 5, 0, 7); c.fill(); c.fillStyle = '#f7b267'; c.beginPath(); c.arc(0, 8, 6, 0, 7); c.fill(); c.strokeStyle = '#ef8354'; c.lineWidth = 10; c.beginPath(); c.arc(-30, 0, 48, 3.8, 5.6); c.stroke(); c.restore();
}

class BearGame {
  constructor() { this.image = new Image(); this.image.src = 'bear/bear.jpg'; this.reset(); }
  reset() { this.bear = vector(W / 2, 340); this.velocity = vector(0, 0); this.day = 0; this.elapsed = 0; this.nextStrike = 3 + Math.random() * 3; this.strike = 0; this.shock = 0; this.shockTimer = 8; this.targetX = W / 2; this.over = false; this.won = false; }
  update(dt, time) { if (this.over || this.won) return; this.elapsed += dt; this.day = Math.min(6, Math.floor(this.elapsed / 6)); this.nextStrike -= dt; if (this.nextStrike <= 0) { this.strike = 1.5; this.nextStrike = 3 + Math.random() * 3; this.targetX = 120 + Math.random() * 760; } if (this.strike > 0) { this.strike -= dt; if (this.strike < .35 && Math.abs(this.bear.x - this.targetX) < 90) this.over = true; } this.shockTimer -= dt; if (this.shockTimer <= 0 && this.shock <= 0) this.shock = 2.3; if (this.shock > 0) { this.shock -= dt; if (this.shock <= 0) this.shockTimer = 8 + Math.random() * 6; } const wind = vector((keys.a ? -1 : 0) + (keys.d ? 1 : 0), (keys.w ? -1 : 0) + (keys.s ? 1 : 0));
      const danger = this.strike > 0 ? (this.targetX - this.bear.x) : 0;
      this.velocity.x += (pointer.x - this.bear.x) * 10 * dt + wind.x * 2400 * dt + (Math.abs(danger) < 250 ? -Math.sign(danger) * 6000 * dt : 0);
      this.velocity.y += (pointer.y - this.bear.y) * 10 * dt + wind.y * 2400 * dt + 1600 * dt;
      this.velocity.x *= .985;
      this.velocity.y *= .985;
      this.velocity.x = clamp(this.velocity.x, -1000, 1000);
      this.velocity.y = clamp(this.velocity.y, -1000, 1000);
      this.bear.x += this.velocity.x * dt;
      this.bear.y += this.velocity.y * dt;
      if (this.bear.y > 625) { this.bear.y = 625; this.velocity.y *= -.18; this.velocity.x *= .86; }
      this.bear.x = clamp(this.bear.x, 70, 930);
      if (this.day === 6) this.won = true;
    }
    draw(c, time) { const shake = this.shock > 0 ? vector(Math.sin(time * 49) * 7, Math.sin(time * 67) * 5) : vector(0, 0); c.save(); c.translate(shake.x, shake.y); c.fillStyle = this.strike > 0 ? '#69798d' : '#a5d8e8'; c.fillRect(0, 0, W, H); c.fillStyle = '#67ae69'; c.fillRect(0, 560, W, 140); c.fillStyle = '#42875e'; c.beginPath(); c.arc(220, 610, 280, Math.PI, 7); c.arc(760, 640, 360, Math.PI, 7); c.fill(); c.fillStyle = '#fff'; c.font = '600 17px Space Grotesk'; c.textAlign = 'center'; c.fillText('KEEP THE BEAR MOVING', W / 2, 116); drawDays(c, this.day); if (this.shock > 0) { c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = '700 28px Space Grotesk'; c.fillText('EARTHQUAKE!', W - 140, 116); } if (this.strike > 0) { c.strokeStyle = '#fff06a'; c.lineWidth = 12; c.shadowColor = '#fff'; c.shadowBlur = 22; c.beginPath(); c.moveTo(this.targetX, 75); c.lineTo(this.targetX - 35, 190); c.lineTo(this.targetX + 25, 300); c.lineTo(this.targetX - 20, 430); c.lineTo(this.targetX, 625); c.stroke(); c.shadowBlur = 0; } drawBear(c, this.bear, this.image); if (windDirection()) { drawWind(c, time); } c.restore(); c.fillStyle = '#17211d'; c.textAlign = 'left'; c.font = '500 16px DM Mono'; c.fillText(`DAY ${['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'][this.day]}`, 25, 675); c.textAlign = 'right'; c.fillText('[WASD] WIND  •  [R] RESET', W - 22, 675); if (this.over || this.won) { c.fillStyle = 'rgba(18,22,31,.83)'; c.fillRect(0, 0, W, H); roundedRect(c, 250, 245, 500, 230, 18, this.won ? '#185b43' : '#281f2a', this.won ? '#8ff09a' : '#ff715b'); c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '700 57px Space Grotesk'; c.fillText(this.won ? 'YOU WIN!' : 'GAME OVER', 500, 325); c.font = '20px Space Grotesk'; c.fillText(this.won ? 'The bear reached Sunday.' : 'The bear was hit by lightning.', 500, 372); c.font = '500 14px DM Mono'; c.fillText('PRESS R OR USE RESET TO PLAY AGAIN', 500, 425); } }
}

function windDirection() { return (keys.w || keys.a || keys.s || keys.d) ? vector((keys.a ? -1 : 0) + (keys.d ? 1 : 0), (keys.w ? -1 : 0) + (keys.s ? 1 : 0)) : null; }
function drawWind(c, time) { const wind = windDirection(); c.save(); c.strokeStyle = 'rgba(235,250,255,.62)'; c.lineWidth = 4; for (let index = 0; index < 18; index++) { const x = (index * 157 + time * 430 * wind.x) % (W + 200) - 100; const y = (index * 83 + time * 430 * wind.y) % (H + 200) - 100; const length = 45 + index % 4 * 12; c.beginPath(); c.moveTo(x, y); c.lineTo(x - wind.x * length, y - wind.y * length); c.stroke(); } c.fillStyle = '#235578'; c.font = '700 22px Space Grotesk'; c.textAlign = 'left'; c.fillText(`WIND ${wind.y < 0 ? 'UP' : wind.y > 0 ? 'DOWN' : ''}${wind.x ? (wind.y ? ' + ' : '') + (wind.x < 0 ? 'LEFT' : 'RIGHT') : ''}`, 24, 116); c.restore(); }

function drawDays(c, active) { const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']; roundedRect(c, 20, 18, 960, 59, 12, 'rgba(25,35,55,.78)'); days.forEach((day, index) => { const x = 31 + index * 135; roundedRect(c, x, 26, 126, 43, 8, index === active ? '#ffe04e' : '#eff3f5'); c.fillStyle = index === active ? '#17211d' : '#34414b'; c.font = '700 16px Space Grotesk'; c.textAlign = 'center'; c.fillText(day, x + 63, 53); if (index === 4 && index === active) { c.fillStyle = '#8f5c00'; c.font = '10px DM Mono'; c.fillText('THUNDER', x + 63, 65); } }); }
function drawBear(c, point, image) { if (image.complete && image.naturalWidth) { c.drawImage(image, point.x - 82, point.y - 112, 165, 165); return; } c.fillStyle = '#6d4738'; c.beginPath(); c.arc(point.x, point.y, 62, 0, 7); c.fill(); c.fillStyle = '#f8d5a4'; c.beginPath(); c.arc(point.x, point.y + 8, 40, 0, 7); c.fill(); c.fillStyle = '#17211d'; c.beginPath(); c.arc(point.x - 20, point.y - 10, 6, 0, 7); c.arc(point.x + 20, point.y - 10, 6, 0, 7); c.fill(); }

class RainbowLoomGame {
  constructor() {
    this.colors = ['#ff5d8f', '#ffb84d', '#f8e66a', '#57d8b2', '#62a9ff', '#b78cff'];
    this.colorNames = ['PINK', 'TANGERINE', 'LEMON', 'MINT', 'SKY', 'VIOLET'];
    this.patternPairs = [[0, 1], [1, 8], [8, 9], [9, 16], [16, 17], [17, 10], [10, 11], [11, 4]];
    this.reset();
  }
  reset() { this.bands = []; this.dragStart = null; this.particles = []; this.level = 1; this.best = 0; this.message = 'WEAVE THE SHOWN PATTERN'; this.selectedColor = 0; this.freePlay = false; this.makePattern(); }
  makePattern() { this.pattern = this.patternPairs.map((pair, index) => ({ a: pair[0], b: pair[1], color: (index + this.level - 1) % this.colors.length })); this.bands = []; this.message = 'WEAVE THE SHOWN PATTERN'; }
  peg(index) { return { x: 110 + (index % 7) * 88, y: 220 + Math.floor(index / 7) * 140 }; }
  pegAt(x, y) { for (let index = 0; index < 21; index++) if (distance({ x, y }, this.peg(index)) < 30) return index; return -1; }
  pointerDown() {
    for (let index = 0; index < this.colors.length; index++) {
      const x = 755 + index % 3 * 68, y = 458 + Math.floor(index / 3) * 48;
      if (distance(pointer, { x, y }) < 22) { this.selectedColor = index; return; }
    }
    if (pointer.x > 735 && pointer.y > 515 && pointer.y < 570) {
      if (pointer.x < 850) { this.freePlay = !this.freePlay; this.message = this.freePlay ? 'FREE WEAVE: MAKE YOUR OWN DESIGN' : 'WEAVE THE SHOWN PATTERN'; }
      else this.undo();
      return;
    }
    if (pointer.x > 735 && pointer.y >= 575 && pointer.y <= 635) { this.clearBands(); return; }
    const peg = this.pegAt(pointer.x, pointer.y);
    if (peg !== -1) this.dragStart = peg;
  }
  pointerUp() {
    if (this.dragStart === null) return;
    const end = this.pegAt(pointer.x, pointer.y), start = this.dragStart; this.dragStart = null;
    if (end === -1 || end === start) return;
    if (this.freePlay) { this.addBand(start, end, this.selectedColor); this.message = 'NICE LOOP! PICK A COLOR AND KEEP WEAVING'; return; }
    const next = this.pattern[this.bands.length]; if (!next) return;
    const matches = (start === next.a && end === next.b) || (start === next.b && end === next.a);
    if (!matches || this.selectedColor !== next.color) { this.message = !matches ? 'TRY THE NEXT PAIR OF PEGS IN THE PATTERN' : `NEXT BAND IS ${this.colorNames[next.color]}`; return; }
    this.addBand(start, end, this.selectedColor);
    this.message = this.bands.length === this.pattern.length ? 'BRACELET COMPLETE! BEAUTIFUL WEAVING!' : 'PERFECT MATCH! KEEP THE RHYTHM';
    if (this.bands.length === this.pattern.length) { this.best = Math.max(this.best, this.level); this.burst(640, 370); this.level++; setTimeout(() => { if (activeGame === this) this.makePattern(); }, 1100); }
  }
  addBand(a, b, color) { this.bands.push({ a, b, color }); }
  undo() { if (this.bands.length) this.bands.pop(); this.message = 'LAST BAND UNDONE'; }
  clearBands() { this.bands = []; this.message = this.freePlay ? 'BOARD CLEARED — START A NEW DESIGN' : 'PATTERN RESET — TRY AGAIN'; }
  burst(x, y) { for (let i = 0; i < 48; i++) { const angle = Math.random() * Math.PI * 2, speed = 60 + Math.random() * 220; this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color: this.colors[i % this.colors.length] }); } }
  update(dt) { this.particles = this.particles.filter(p => { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 100 * dt; return p.life > 0; }); }
  drawBand(c, band, alpha = 1) {
    const a = this.peg(band.a), b = this.peg(band.b), dx = b.x - a.x, dy = b.y - a.y, length = Math.max(1, Math.hypot(dx, dy));
    c.save(); c.globalAlpha = alpha; c.strokeStyle = this.colors[band.color]; c.lineWidth = 13; c.lineCap = 'round'; c.shadowColor = this.colors[band.color]; c.shadowBlur = 13;
    c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo((a.x + b.x) / 2 - dy / length * 18, (a.y + b.y) / 2 + dx / length * 18, b.x, b.y); c.stroke();
    c.shadowBlur = 0; c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.moveTo(a.x, a.y - 2); c.quadraticCurveTo((a.x + b.x) / 2 - dy / length * 18, (a.y + b.y) / 2 + dx / length * 18 - 2, b.x, b.y - 2); c.stroke(); c.restore();
  }
  draw(c, time) {
    c.fillStyle = '#17233b'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 45; i++) { c.fillStyle = `rgba(255,255,255,${.12 + (i % 3) * .06})`; c.beginPath(); c.arc((i * 193) % W, (i * 97) % H, 1 + i % 2, 0, Math.PI * 2); c.fill(); }
    c.textAlign = 'left'; c.fillStyle = '#fff2cf'; c.font = '700 34px Space Grotesk'; c.fillText('RAINBOW LOOM LAB', 34, 52); c.fillStyle = '#a8c7e8'; c.font = '14px DM Mono'; c.fillText('STRETCH • LOOP • CREATE', 37, 78); c.fillStyle = '#f9d46b'; c.font = '600 16px DM Mono'; c.fillText(`LEVEL ${String(this.level).padStart(2, '0')}   BEST ${String(this.best).padStart(2, '0')}`, 34, 112);
    roundedRect(c, 54, 155, 625, 435, 25, '#243450', '#405577'); c.strokeStyle = 'rgba(194,220,255,.12)'; c.lineWidth = 1;
    for (let row = 0; row < 3; row++) { c.beginPath(); c.moveTo(110, 220 + row * 140); c.lineTo(638, 220 + row * 140); c.stroke(); }
    for (const band of this.bands) this.drawBand(c, band);
    if (this.dragStart !== null && pointer.down) { const end = this.pegAt(pointer.x, pointer.y); if (end !== -1 && end !== this.dragStart) this.drawBand(c, { a: this.dragStart, b: end, color: this.selectedColor }, .65); }
    for (let i = 0; i < 21; i++) { const p = this.peg(i); c.fillStyle = '#101a2a'; c.beginPath(); c.arc(p.x, p.y, 20, 0, Math.PI * 2); c.fill(); c.fillStyle = '#b6c8dc'; c.beginPath(); c.arc(p.x, p.y, 11, 0, Math.PI * 2); c.fill(); c.fillStyle = '#72869e'; c.beginPath(); c.arc(p.x - 3, p.y - 4, 3, 0, Math.PI * 2); c.fill(); if (this.dragStart === i) { c.strokeStyle = '#fff2cf'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 27 + Math.sin(time * 9) * 2, 0, Math.PI * 2); c.stroke(); } }
    roundedRect(c, 710, 145, 260, 465, 20, '#f8f3e8', '#fff'); c.fillStyle = '#17233b'; c.font = '700 21px Space Grotesk'; c.fillText(this.freePlay ? 'FREE WEAVE' : 'PATTERN CARD', 735, 183); c.fillStyle = '#778291'; c.font = '12px DM Mono'; c.fillText(this.freePlay ? 'YOUR COLORS, YOUR DESIGN' : `COPY THE ORDER • ${this.bands.length}/${this.pattern.length}`, 736, 205);
    if (!this.freePlay) this.pattern.forEach((band, index) => { const y = 242 + index * 34, done = index < this.bands.length, current = index === this.bands.length; c.strokeStyle = done ? '#75c9a7' : '#d8dce2'; c.lineWidth = 6; c.beginPath(); c.moveTo(755, y); c.lineTo(800, y); c.stroke(); c.fillStyle = this.colors[band.color]; c.beginPath(); c.arc(777, y, 7, 0, Math.PI * 2); c.fill(); c.fillStyle = current ? '#17233b' : '#818b97'; c.font = `${current ? '700' : '500'} 12px DM Mono`; c.fillText(`${String(index + 1).padStart(2, '0')}  PEG ${band.a + 1} → ${band.b + 1}`, 818, y + 4); if (done) { c.fillStyle = '#3a9c78'; c.font = '700 14px Space Grotesk'; c.fillText('✓', 940, y + 5); } });
    c.fillStyle = '#17233b'; c.font = '700 13px DM Mono'; c.fillText('CHOOSE A BAND COLOR', 735, 426);
    this.colors.forEach((color, index) => { const x = 755 + index % 3 * 68, y = 458 + Math.floor(index / 3) * 48; c.fillStyle = color; c.beginPath(); c.arc(x, y, 15, 0, Math.PI * 2); c.fill(); if (index === this.selectedColor) { c.strokeStyle = '#17233b'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 21, 0, Math.PI * 2); c.stroke(); } });
    roundedRect(c, 735, 532, 112, 38, 7, this.freePlay ? '#c8f2dd' : '#e4e9f3', '#cfd5df'); c.fillStyle = '#17233b'; c.font = '600 11px DM Mono'; c.textAlign = 'center'; c.fillText(this.freePlay ? '★ FREE ON' : 'FREE WEAVE', 791, 556); roundedRect(c, 858, 532, 88, 38, 7, '#fff', '#cfd5df'); c.fillStyle = '#17233b'; c.fillText('↶ UNDO', 902, 556); roundedRect(c, 735, 578, 211, 38, 7, '#17233b', '#17233b'); c.fillStyle = '#fff2cf'; c.fillText('CLEAR BOARD', 840, 602);
    c.textAlign = 'left'; c.fillStyle = '#fff2cf'; c.font = '500 14px DM Mono'; c.fillText(this.message, 57, 643); c.textAlign = 'right'; c.fillStyle = '#a8c7e8'; c.font = '12px DM Mono'; c.fillText('[R] RESET  •  [ESC] MENU', W - 25, 677);
    this.particles.forEach(p => { c.globalAlpha = p.life; c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, 3 + p.life * 4, 0, Math.PI * 2); c.fill(); }); c.globalAlpha = 1;
  }
}

class AmazonCartGame {
  constructor() {
    this.products = [
      { name: 'Pocket Speaker', category: 'tech', price: 24, icon: '♫', color: '#7b9cff' },
      { name: 'Cloud Pillow', category: 'home', price: 18, icon: '☁', color: '#9edbd0' },
      { name: 'Desk Plant', category: 'home', price: 12, icon: '✿', color: '#86bd83' },
      { name: 'Pixel Camera', category: 'tech', price: 35, icon: '▣', color: '#f6bd60' },
      { name: 'Cozy Socks', category: 'fun', price: 9, icon: '≋', color: '#f28c9b' },
      { name: 'Mystery Mug', category: 'fun', price: 16, icon: '☕', color: '#c1a3df' }
    ];
    this.records = [];
    this.recordsError = false;
    this.recordsPromise = this.loadRecords();
    try {
      this.lastPlayerName = localStorage.getItem('amazon-cart-player-name') || '';
    } catch (error) {
      this.lastPlayerName = '';
    }
    this.boardSort = 'score';
    this.reset();
  }
  reset() {
    this.cart = Array(this.products.length).fill(0);
    this.wishlist = new Set();
    this.category = 'all';
    this.coupon = false;
    this.timeLeft = 45;
    this.elapsed = 0;
    this.score = 0;
    this.message = 'BUILD A SMART CART • YOUR BUDGET IS $120';
    this.finished = false;
    this.receipt = null;
    this.pendingRecord = null;
    this.nameDraft = this.lastPlayerName;
    this.nameEntry = false;
    this.leaderboardOpen = false;
    this.dealIndex = Math.floor(Math.random() * this.products.length);
  }
  normalizeRecord(record) {
    return { ...record, count: (record.item_count !== null && typeof record.item_count !== 'undefined') ? record.item_count : ((record.count !== null && typeof record.count !== 'undefined') ? record.count : 0), date: (record.date !== null && typeof record.date !== 'undefined') ? record.date : Date.parse(record.created_at) };
  }
  async loadRecords() {
    try {
      let response = await fetch('/api/scores?limit=500');
      if (!response.ok) throw new Error('Score database unavailable');
      let result = await response.json();
      this.records = result.scores.map(record => this.normalizeRecord(record));
      const migrated = localStorage.getItem('amazon-cart-scores-migrated') === 'true';
      if (!migrated) {
        const oldRecords = JSON.parse(localStorage.getItem('amazon-cart-leaderboard') || '[]');
        if (Array.isArray(oldRecords)) {
          for (const record of oldRecords) {
            if (typeof record.name !== 'string' || !Number.isFinite(record.seconds) || !Number.isFinite(record.score)) continue;
            const saved = await fetch('/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(record) });
            if (!saved.ok) throw new Error('Could not migrate saved scores');
          }
        }
        localStorage.setItem('amazon-cart-scores-migrated', 'true');
        response = await fetch('/api/scores?limit=500');
        if (!response.ok) throw new Error('Score database unavailable');
        result = await response.json();
        this.records = result.scores.map(record => this.normalizeRecord(record));
      }
      this.recordsError = false;
    } catch (error) {
      this.recordsError = true;
      this.message = 'DATABASE OFFLINE — RUN scores_server.py TO LOAD THE LEADERBOARD';
    }
  }
  handleKey(event) {
    if (this.nameEntry) {
      if (event.key === 'Enter') this.saveRecord();
      else if (event.key === 'Backspace') this.nameDraft = this.nameDraft.slice(0, -1);
      else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && this.nameDraft.length < 16) this.nameDraft += event.key;
      return true;
    }
    if (this.leaderboardOpen) {
      if (event.key.toLowerCase() === 'l') this.leaderboardOpen = false;
      return true;
    }
    if (event.key.toLowerCase() === 'l') { this.leaderboardOpen = true; return true; }
    return false;
  }
  async saveRecord() {
    if (!this.pendingRecord) return;
    const name = this.nameDraft.trim().slice(0, 16) || 'SHOPPER';
    this.nameEntry = false;
    try {
      const response = await fetch('/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...this.pendingRecord, name })
      });
      if (!response.ok) throw new Error('Could not save score');
      const result = await response.json();
      this.records.push(this.normalizeRecord(result.score));
      this.lastPlayerName = name;
      try {
        localStorage.setItem('amazon-cart-player-name', name);
      } catch (error) {}
      this.leaderboardOpen = true;
    } catch (error) {
      this.nameEntry = true;
      this.message = 'DATABASE OFFLINE — SCORE NOT SAVED. START scores_server.py AND RETRY';
    }
  }
  startRecordEntry() {
    const count = this.cart.reduce((sum, quantity) => sum + quantity, 0);
    const savings = this.subtotal() - this.total();
    const score = Math.round(this.total() + savings * 2 + Math.ceil(this.timeLeft) * 2 + count * 15);
    this.score = score;
    this.pendingRecord = { seconds: Math.round(this.elapsed), score, count, savings, total: this.total() };
    this.nameDraft = this.lastPlayerName;
    this.nameEntry = true;
    this.finished = true;
  }
  subtotal() { return this.cart.reduce((sum, quantity, index) => sum + quantity * this.products[index].price, 0); }
  dealSavings() { return this.cart[this.dealIndex] * this.products[this.dealIndex].price * .25; }
  total() { const afterDeal = this.subtotal() - this.dealSavings(); return Math.max(0, afterDeal - (this.coupon ? afterDeal * .15 : 0)); }
  visibleProducts() { return this.products.map((product, index) => ({ product, index })).filter(({ product }) => this.category === 'all' || product.category === this.category); }
  pointerDown() {
    if (this.nameEntry) {
      if (pointer.x >= 390 && pointer.x <= 610 && pointer.y >= 458 && pointer.y <= 510) this.saveRecord();
      return;
    }
    if (this.leaderboardOpen) {
      if (pointer.x >= 714 && pointer.x <= 850 && pointer.y >= 574 && pointer.y <= 615) this.leaderboardOpen = false;
      else if (pointer.y >= 170 && pointer.y <= 210) {
        if (pointer.x >= 185 && pointer.x <= 425) this.boardSort = 'score';
        if (pointer.x >= 445 && pointer.x <= 685) this.boardSort = 'seconds';
      }
      return;
    }
    if (this.finished) {
      if (pointer.y >= 458 && pointer.y <= 510) {
        if (pointer.x >= 280 && pointer.x <= 495) this.leaderboardOpen = true;
        else if (pointer.x >= 505 && pointer.x <= 720) this.reset();
      }
      return;
    }
    if (pointer.x >= 625 && pointer.x <= 805 && pointer.y >= 19 && pointer.y <= 69) { this.leaderboardOpen = true; return; }
    const categories = ['all', 'home', 'tech', 'fun'];
    for (let index = 0; index < categories.length; index++) {
      const x = 30 + index * 93;
      if (pointer.x >= x && pointer.x <= x + 82 && pointer.y >= 112 && pointer.y <= 145) { this.category = categories[index]; return; }
    }
    for (const { index } of this.visibleProducts()) {
      const position = this.productPosition(index);
      if (pointer.x >= position.x && pointer.x <= position.x + position.w && pointer.y >= position.y && pointer.y <= position.y + position.h) {
        if (pointer.x > position.x + position.w - 43 && pointer.y < position.y + 52) {
          this.wishlist.has(index) ? this.wishlist.delete(index) : this.wishlist.add(index);
          this.message = this.wishlist.has(index) ? `${this.products[index].name.toUpperCase()} SAVED TO YOUR WISHLIST` : 'REMOVED FROM YOUR WISHLIST';
          return;
        }
        this.add(index);
        return;
      }
    }
    if (pointer.x >= 714 && pointer.x <= 958 && pointer.y >= 188 && pointer.y <= 316) {
      const row = Math.round((pointer.y - 205) / 29);
      const items = this.cart.map((quantity, index) => ({ quantity, index })).filter(item => item.quantity > 0);
      const item = items[row];
      if (item) {
        if (pointer.x > 911) this.add(item.index);
        else if (pointer.x > 875) this.cart[item.index] = Math.max(0, this.cart[item.index] - 1);
        else this.cart[item.index] = 0;
      }
      return;
    }
    if (pointer.x >= 715 && pointer.x <= 954 && pointer.y >= 410 && pointer.y <= 447) {
      this.coupon = !this.coupon;
      this.message = this.coupon ? 'NICE! A-Z15 COUPON APPLIED — 15% OFF' : 'COUPON REMOVED';
      return;
    }
    if (pointer.x >= 715 && pointer.x <= 954 && pointer.y >= 548 && pointer.y <= 601) this.checkout();
  }
  productPosition(index) {
    const visible = this.visibleProducts().findIndex(item => item.index === index);
    const col = visible % 3, row = Math.floor(visible / 3);
    return { x: 30 + col * 207, y: 169 + row * 221, w: 190, h: 202 };
  }
  add(index) {
    const nextCart = [...this.cart]; nextCart[index]++;
    const nextSubtotal = nextCart.reduce((sum, quantity, itemIndex) => sum + quantity * this.products[itemIndex].price, 0);
    const nextDeal = nextCart[this.dealIndex] * this.products[this.dealIndex].price * .25;
    const discounted = nextSubtotal - nextDeal;
    if (discounted - (this.coupon ? discounted * .15 : 0) > 120) { this.message = 'BUDGET ALERT! REMOVE AN ITEM OR APPLY YOUR COUPON'; return; }
    this.cart = nextCart;
    this.message = index === this.dealIndex ? 'LIGHTNING DEAL! THIS ITEM IS 25% OFF' : `${this.products[index].name.toUpperCase()} ADDED TO YOUR CART`;
  }
  checkout() {
    const count = this.cart.reduce((sum, quantity) => sum + quantity, 0);
    if (!count) { this.message = 'YOUR CART IS EMPTY — PICK A FEW TREATS FIRST'; return; }
    const savings = this.subtotal() - this.total();
    this.receipt = { count, savings, total: this.total() };
    this.startRecordEntry();
  }
  update(dt) {
    if (this.finished) return;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft === 0) { this.message = 'DEAL DASH OVER! SAVE YOUR SHOPPING TIME'; this.startRecordEntry(); }
  }
  draw(c, time) {
    c.fillStyle = '#eef3f7'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#172b3a'; c.fillRect(0, 0, W, 88);
    c.fillStyle = '#fff'; c.font = '700 30px Space Grotesk'; c.textAlign = 'left'; c.fillText('a→z', 29, 43);
    c.fillStyle = '#b9e8ff'; c.font = '500 12px DM Mono'; c.fillText('PRETEND MARKET', 31, 64);
    roundedRect(c, 150, 20, 460, 44, 8, '#fff', '#d6e2e9'); c.fillStyle = '#84939d'; c.font = '15px Space Grotesk'; c.fillText('Search the pretend store...', 168, 47);
    roundedRect(c, 625, 22, 180, 42, 7, '#24475a', '#527186'); c.fillStyle = '#fff2bf'; c.font = '600 11px DM Mono'; c.textAlign = 'center'; c.fillText(`🏆  TOP SHOPPERS  ${this.records.length ? `· ${this.records.length}` : ''}`, 715, 48);
    c.fillStyle = '#fff'; c.font = '500 13px DM Mono'; c.textAlign = 'right'; c.fillText(`DEAL DASH  ${Math.ceil(this.timeLeft)}s`, 958, 35); c.fillStyle = '#f7c85d'; c.fillText('BUDGET  $120', 958, 60);
    const categories = [['all', 'ALL'], ['home', 'HOME'], ['tech', 'TECH'], ['fun', 'FUN']];
    categories.forEach(([key, label], index) => { const x = 30 + index * 93; roundedRect(c, x, 112, 82, 33, 7, this.category === key ? '#172b3a' : '#fff', '#d5dfe5'); c.fillStyle = this.category === key ? '#fff' : '#52616b'; c.font = '600 11px DM Mono'; c.textAlign = 'center'; c.fillText(label, x + 41, 133); });
    const products = this.visibleProducts();
    products.forEach(({ product, index }) => {
      const box = this.productPosition(index), hovered = pointer.x >= box.x && pointer.x <= box.x + box.w && pointer.y >= box.y && pointer.y <= box.y + box.h;
      roundedRect(c, box.x, box.y, box.w, box.h, 11, hovered ? '#fff' : '#fbfdff', '#dce5e9');
      roundedRect(c, box.x + 10, box.y + 10, box.w - 20, 91, 8, product.color);
      c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(box.x + 145, box.y + 55, 36, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.font = '54px Space Grotesk'; c.textAlign = 'center'; c.fillText(product.icon, box.x + 95, box.y + 73);
      if (index === this.dealIndex) { roundedRect(c, box.x + 16, box.y + 17, 83, 23, 5, '#ffdf79'); c.fillStyle = '#533d10'; c.font = '700 10px DM Mono'; c.fillText('⚡ 25% DEAL', box.x + 57, box.y + 33); }
      c.textAlign = 'left'; c.fillStyle = '#243540'; c.font = '600 16px Space Grotesk'; c.fillText(product.name, box.x + 14, box.y + 126);
      c.fillStyle = '#64747c'; c.font = '12px DM Mono'; c.fillText(product.category.toUpperCase(), box.x + 14, box.y + 147);
      c.fillStyle = '#243540'; c.font = '700 17px Space Grotesk'; c.fillText(`$${product.price.toFixed(2)}`, box.x + 14, box.y + 180);
      roundedRect(c, box.x + 105, box.y + 157, 72, 31, 6, '#ffd814', '#f0c400'); c.fillStyle = '#172b3a'; c.font = '700 10px DM Mono'; c.textAlign = 'center'; c.fillText(this.cart[index] ? `ADD +${this.cart[index]}` : 'ADD +', box.x + 141, box.y + 177);
      c.fillStyle = this.wishlist.has(index) ? '#e85b68' : '#fff'; c.strokeStyle = '#b8c5cc'; c.lineWidth = 1.5; c.beginPath(); c.arc(box.x + box.w - 24, box.y + 27, 13, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = this.wishlist.has(index) ? '#e85b68' : '#52616b'; c.font = '15px Space Grotesk'; c.fillText(this.wishlist.has(index) ? '♥' : '♡', box.x + box.w - 24, box.y + 32);
    });
    roundedRect(c, 682, 108, 286, 508, 13, '#fff', '#dce5e9');
    c.textAlign = 'left'; c.fillStyle = '#243540'; c.font = '700 21px Space Grotesk'; c.fillText('Your cart', 704, 143);
    const itemCount = this.cart.reduce((sum, quantity) => sum + quantity, 0);
    c.fillStyle = '#788890'; c.font = '12px DM Mono'; c.fillText(`${itemCount} ${itemCount === 1 ? 'ITEM' : 'ITEMS'} • ${this.wishlist.size} WISHLISTED`, 705, 164);
    c.strokeStyle = '#e7edf0'; c.beginPath(); c.moveTo(702, 179); c.lineTo(948, 179); c.stroke();
    const cartItems = this.cart.map((quantity, index) => ({ quantity, index })).filter(item => item.quantity > 0);
    if (!cartItems.length) { c.textAlign = 'center'; c.fillStyle = '#9aa7ac'; c.font = '14px Space Grotesk'; c.fillText('Your cart is taking a nap.', 825, 237); c.font = '27px Space Grotesk'; c.fillText('🛒', 825, 278); }
    cartItems.slice(0, 4).forEach(({ quantity, index }, row) => { const y = 205 + row * 29; c.textAlign = 'left'; c.fillStyle = '#3c4d56'; c.font = '12px Space Grotesk'; c.fillText(`${this.products[index].name}  ×${quantity}`, 706, y); c.textAlign = 'right'; c.fillStyle = '#75848a'; c.font = '11px DM Mono'; c.fillText('−', 895, y); c.fillText('+', 935, y); c.fillStyle = '#30434c'; c.fillText(`$${(this.products[index].price * quantity).toFixed(0)}`, 872, y); });
    c.strokeStyle = '#e7edf0'; c.beginPath(); c.moveTo(702, 327); c.lineTo(948, 327); c.stroke();
    c.textAlign = 'left'; c.fillStyle = '#728087'; c.font = '12px DM Mono'; c.fillText('SUBTOTAL', 706, 350); c.textAlign = 'right'; c.fillStyle = '#30434c'; c.fillText(`$${this.subtotal().toFixed(2)}`, 944, 350);
    c.textAlign = 'left'; c.fillStyle = '#2a9a76'; c.fillText('DEAL SAVINGS', 706, 373); c.textAlign = 'right'; c.fillText(`−$${this.dealSavings().toFixed(2)}`, 944, 373);
    roundedRect(c, 704, 394, 242, 38, 6, this.coupon ? '#dff4e9' : '#f4f7f8', '#dce5e9'); c.textAlign = 'left'; c.fillStyle = this.coupon ? '#23805f' : '#53646d'; c.font = '600 11px DM Mono'; c.fillText(this.coupon ? '✓  COUPON APPLIED' : '＋  A-Z15 COUPON', 717, 418); c.textAlign = 'right'; c.fillStyle = '#75848a'; c.font = '11px DM Mono'; c.fillText(this.coupon ? '−15%' : 'TAP TO SAVE', 933, 418);
    c.textAlign = 'left'; c.fillStyle = '#243540'; c.font = '600 14px Space Grotesk'; c.fillText('ESTIMATED TOTAL', 706, 473); c.textAlign = 'right'; c.font = '700 20px Space Grotesk'; c.fillText(`$${this.total().toFixed(2)}`, 944, 474);
    c.textAlign = 'left'; c.fillStyle = '#87959b'; c.font = '11px DM Mono'; c.fillText(`YOU SAVE $${(this.subtotal() - this.total()).toFixed(2)}`, 706, 496);
    roundedRect(c, 704, 548, 242, 48, 7, '#ffd814', '#f0c400'); c.fillStyle = '#172b3a'; c.textAlign = 'center'; c.font = '700 13px DM Mono'; c.fillText('CHECK OUT  →', 825, 578);
    c.textAlign = 'left'; c.fillStyle = '#566771'; c.font = '12px DM Mono'; c.fillText(this.message, 30, 637);
    c.textAlign = 'right'; c.fillStyle = '#829098'; c.font = '11px DM Mono'; c.fillText('[R] RESET  •  [L] LEADERBOARD', 958, 676);
    if (this.nameEntry) this.drawNameEntry(c);
    else if (this.leaderboardOpen) this.drawLeaderboard(c);
    else if (this.finished) this.drawFinished(c);
  }
  drawNameEntry(c) {
    c.fillStyle = 'rgba(15,31,43,.78)'; c.fillRect(0, 0, W, H); roundedRect(c, 285, 178, 430, 350, 18, '#fffdf8', '#ffd814');
    c.textAlign = 'center'; c.fillStyle = '#172b3a'; c.font = '700 34px Space Grotesk'; c.fillText(this.receipt ? 'NICE HAUL!' : 'DEAL DASH COMPLETE', W / 2, 238);
    c.fillStyle = '#62727a'; c.font = '15px Space Grotesk'; c.fillText(`You shopped for ${this.pendingRecord.seconds} seconds`, W / 2, 276);
    c.fillStyle = '#268765'; c.font = '600 14px Space Grotesk'; c.fillText(`${this.pendingRecord.count} items  •  $${this.pendingRecord.savings.toFixed(2)} saved  •  ${this.pendingRecord.score} points`, W / 2, 307);
    c.textAlign = 'left'; c.fillStyle = '#718087'; c.font = '11px DM Mono'; c.fillText('TYPE YOUR SHOPPER NAME', 330, 355);
    roundedRect(c, 325, 371, 350, 54, 8, '#f2f6f7', '#cad7dc'); c.textAlign = 'center'; c.fillStyle = this.nameDraft ? '#203540' : '#9ba9ae'; c.font = '600 22px Space Grotesk'; c.fillText(this.nameDraft || 'SHOPPER', W / 2, 406);
    c.fillStyle = '#95a2a7'; c.font = '11px DM Mono'; c.fillText('UP TO 16 CHARACTERS  •  ENTER TO SAVE', W / 2, 446);
    roundedRect(c, 390, 458, 220, 52, 8, '#ffd814', '#f0c400'); c.fillStyle = '#172b3a'; c.font = '700 13px DM Mono'; c.fillText('SAVE MY SCORE', W / 2, 490);
  }
  drawLeaderboard(c) {
    c.fillStyle = 'rgba(13,28,39,.84)'; c.fillRect(0, 0, W, H); roundedRect(c, 130, 60, 740, 575, 18, '#f7fafb', '#ffd65a');
    c.textAlign = 'left'; c.fillStyle = '#193546'; c.font = '700 34px Space Grotesk'; c.fillText('TOP SHOPPERS', 170, 111);
    if (this.recordsError) { c.fillStyle = '#b4493c'; c.font = '12px DM Mono'; c.fillText('DATABASE OFFLINE • START THE GAME SERVER TO LOAD SAVED RUNS', 172, 139); }
    const totalSeconds = this.records.reduce((sum, record) => sum + record.seconds, 0);
    const totalTime = `${Math.floor(totalSeconds / 60)}m ${totalSeconds % 60}s`;
    c.fillStyle = '#74848c'; c.font = '12px DM Mono'; c.fillText(`${this.records.length} SAVED RUNS  •  ${totalTime} TOTAL SHOP TIME  •  PERMANENT DATABASE`, 172, 139);
    roundedRect(c, 180, 161, 495, 38, 7, '#193546', '#d2dde1'); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 11px DM Mono'; c.fillText('⚡  FASTEST SHOPPERS FIRST', 427, 185);
    c.textAlign = 'left'; c.fillStyle = '#98a5aa'; c.font = '10px DM Mono'; c.fillText('RANK', 176, 226); c.fillText('SHOPPER', 235, 226); c.fillText('CART SCORE', 570, 226); c.fillText('TIME SHOPPED', 712, 226);
    const sorted = [...this.records].sort((a, b) => a.seconds - b.seconds || b.score - a.score).slice(0, 7);
    if (!sorted.length) { c.textAlign = 'center'; c.fillStyle = '#62747d'; c.font = '18px Space Grotesk'; c.fillText('No runs saved yet. Make the first great haul!', W / 2, 360); c.font = '38px Space Grotesk'; c.fillText('🛍️', W / 2, 315); }
    sorted.forEach((record, index) => {
      const y = 239 + index * 45; roundedRect(c, 165, y, 670, 39, 7, index === 0 ? '#fff4cc' : index % 2 ? '#edf3f5' : '#f2f6f7');
      c.textAlign = 'center'; c.fillStyle = index === 0 ? '#a67615' : '#89979d'; c.font = '700 16px Space Grotesk'; c.fillText(['♛', '②', '③'][index] || String(index + 1).padStart(2, '0'), 195, y + 25);
      c.textAlign = 'left'; c.fillStyle = '#263e49'; c.font = `${index === 0 ? '700' : '600'} 15px Space Grotesk`; c.fillText(record.name.slice(0, 16), 235, y + 18);
      c.fillStyle = '#829098'; c.font = '10px DM Mono'; c.fillText(`${record.count} ITEMS  ·  ${new Date(record.date || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' }).toUpperCase()}`, 235, y + 32);
      c.textAlign = 'right'; c.fillStyle = '#233a46'; c.font = '700 15px DM Mono'; c.fillText(`${record.score}`, 642, y + 25); c.fillStyle = '#268765'; c.fillText(`${record.seconds}s`, 806, y + 25);
    });
    c.textAlign = 'left'; c.fillStyle = '#8a999f'; c.font = '10px DM Mono'; c.fillText('SHOP AGAIN TO ADD ANOTHER RUN  •  SAVED IN SQLITE DATABASE', 170, 612);
    roundedRect(c, 714, 585, 136, 34, 6, '#193546', '#193546'); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 10px DM Mono'; c.fillText('BACK TO STORE', 782, 607);
  }
  drawFinished(c) {
    c.fillStyle = 'rgba(15,31,43,.76)'; c.fillRect(0, 0, W, H); roundedRect(c, 265, 180, 470, 340, 18, '#fffdf8', '#ffd814');
    c.textAlign = 'center'; c.fillStyle = '#172b3a'; c.font = '700 37px Space Grotesk'; c.fillText(this.receipt ? 'ORDER PLACED!' : 'DEAL DASH ENDED', W / 2, 242);
    if (this.receipt) { c.fillStyle = '#52636c'; c.font = '16px Space Grotesk'; c.fillText(`${this.receipt.count} goodies • Total $${this.receipt.total.toFixed(2)}`, W / 2, 292); c.fillStyle = '#268765'; c.fillText(`You saved $${this.receipt.savings.toFixed(2)} and earned`, W / 2, 327); c.fillStyle = '#172b3a'; c.font = '700 31px Space Grotesk'; c.fillText(`${this.score} CART POINTS`, W / 2, 373); c.fillStyle = '#9b7434'; c.font = '15px Space Grotesk'; c.fillText(this.score >= 200 ? 'Deal master status: unlocked ✨' : 'Nice haul! Try stacking deals next time.', W / 2, 410); }
    else { c.fillStyle = '#52636c'; c.font = '16px Space Grotesk'; c.fillText(`You shopped for ${(this.pendingRecord && typeof this.pendingRecord.seconds !== 'undefined') ? this.pendingRecord.seconds : 0} seconds.`, W / 2, 302); } 
    roundedRect(c, 280, 458, 215, 52, 8, '#e8f0f3', '#cbd8de'); c.fillStyle = '#193546'; c.font = '700 11px DM Mono'; c.fillText('VIEW LEADERBOARD', 387, 490);
    roundedRect(c, 505, 458, 215, 52, 8, '#ffd814', '#f0c400'); c.fillStyle = '#172b3a'; c.fillText('SHOP AGAIN', 612, 490);
  }
}

class WordSearchGame {
  constructor() {
    this.level = null;
    this.reset();
  }
  reset() {
    if (this.level) {
      this.startLevel(this.level);
      return;
    }
    this.grid = [];
    this.words = [];
    this.found = new Set();
    this.foundPaths = [];
    this.wordPaths = new Map();
    this.selectedStart = null;
    this.clueWord = null;
    this.wordPage = 0;
    this.gridCanvas = null;
    this.viewRow = 0;
    this.viewCol = 0;
    this.message = 'CHOOSE A DIFFICULTY TO BEGIN';
  }
  startLevel(level) {
    const wordLists = {
      easy: ['APPLE', 'PEACH'],
      mid: ['PLANET', 'COMET', 'GALAXY', 'ORBIT'],
      hard: ['PLANET', 'COMET', 'GALAXY', 'ORBIT', 'NEBULA', 'METEOR', 'ROCKET', 'STARS', 'MOON', 'ASTRONAUT', 'SATURN', 'VENUS'],
      impossible: ['PLANET', 'COMET', 'GALAXY', 'ORBIT', 'NEBULA', 'METEOR', 'ROCKET', 'STARS', 'MOON', 'ASTRONAUT', 'SATURN', 'VENUS', 'MERCURY', 'JUPITER', 'NEPTUNE', 'URANUS', 'PLUTO', 'COSMOS', 'TELESCOPE', 'ASTEROID', 'ECLIPSE', 'CRATER', 'GRAVITY', 'LAUNCH', 'SPACESHIP', 'STARSHIP', 'ALIEN', 'ASTRAL', 'LUNAR', 'SOLAR', 'UNIVERSE', 'CONSTELLATION', 'SUPERNOVA', 'BLACKHOLE', 'MILKYWAY', 'ANDROMEDA', 'POLARIS', 'SIRIUS', 'LIGHTYEAR', 'ORION', 'CASSIOPEIA', 'AURORA', 'SATELLITE', 'ROVER', 'LANDER', 'MODULE', 'SHUTTLE', 'CAPSULE', 'ENGINE', 'THRUSTER', 'FUEL', 'MISSION', 'DISCOVERY', 'EXPLORER', 'OBSERVATORY', 'ASTRONOMY', 'MOONLIGHT', 'SUNRISE', 'SUNSET', 'DAYLIGHT', 'RADIATION', 'VACUUM', 'GALACTIC', 'CELESTIAL', 'PLANETARY', 'INTERSTELLAR', 'INTERPLANETARY', 'COSMONAUT', 'SPACEMAN', 'SPACETIME', 'WORMHOLE', 'QUASAR', 'PULSAR', 'DARKMATTER', 'DARKENERGY', 'REDGIANT', 'WHITEDWARF', 'NEUTRONSTAR', 'EVENTHORIZON', 'TITAN', 'EUROPA', 'GANYMEDE', 'CALLISTO', 'PHOBOS', 'DEIMOS', 'TRITON', 'CHARON', 'CERES', 'VESTA', 'ERIS', 'HAUMEA', 'MAKEMAKE', 'KUIPER', 'OORTCLOUD', 'ZODIAC', 'EQUINOX', 'SOLSTICE', 'BIGBANG', 'STARLIGHT', 'SPACECRAFT']
    };
    this.level = level;
    this.words = wordLists[level];
    this.size = { easy: 5, mid: 6, hard: 10, impossible: 100 }[level];
    this.found = new Set();
    this.foundPaths = [];
    this.wordPaths = new Map();
    this.selectedStart = null;
    this.clueWord = null;
    this.wordPage = 0;
    this.gridCanvas = null;
    this.viewRow = 0;
    this.viewCol = 0;
    this.message = 'TAP THE FIRST AND LAST LETTER OF A WORD';
    this.createGrid();
  }
  createGrid() {
    const size = this.size;
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    let solution = null;
    for (let attempt = 0; attempt < 12 && !solution; attempt++) {
      const grid = Array.from({ length: size }, () => Array(size).fill(''));
      const placements = new Map();
      let success = true;
      for (const word of this.words) {
        let placed = false;
        for (let tries = 0; tries < (size === 100 ? 1000 : 250) && !placed; tries++) {
          const [dx, dy] = directions[Math.floor(Math.random() * directions.length)];
          const x = Math.floor(Math.random() * size);
          const y = Math.floor(Math.random() * size);
          const endX = x + dx * (word.length - 1);
          const endY = y + dy * (word.length - 1);
          if (endX < 0 || endX >= size || endY < 0 || endY >= size) continue;
          let fits = true;
          for (let index = 0; index < word.length; index++) {
            const existing = grid[y + dy * index][x + dx * index];
            if (existing && existing !== word[index]) { fits = false; break; }
          }
          if (!fits) continue;
          for (let index = 0; index < word.length; index++) grid[y + dy * index][x + dx * index] = word[index];
          placements.set(word, { start: { row: y, col: x }, end: { row: endY, col: endX } });
          placed = true;
        }
        if (!placed) { success = false; break; }
      }
      if (success) solution = { grid, placements };
    }
    if (!solution) {
      const grid = Array.from({ length: size }, () => Array(size).fill(''));
      const placements = new Map();
      this.words.forEach((word, index) => {
        const row = index % size;
        const vertical = index >= size;
        const col = vertical ? (index * 7) % Math.max(1, size - word.length + 1) : 0;
        for (let letter = 0; letter < word.length; letter++) grid[row + (vertical ? letter : 0)][col + (vertical ? 0 : letter)] = word[letter];
        placements.set(word, { start: { row, col }, end: { row: row + (vertical ? word.length - 1 : 0), col: col + (vertical ? 0 : word.length - 1) } });
      });
      solution = { grid, placements };
    }
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (!solution.grid[row][col]) solution.grid[row][col] = String.fromCharCode(65 + Math.floor(Math.random() * 26));
      }
    }
    this.grid = solution.grid;
    this.wordPaths = solution.placements;
    if (this.level === 'impossible') this.renderImpossibleViewport();
  }
  renderImpossibleViewport() {
    const cell = 29, windowSize = 20;
    this.gridCanvas = document.createElement('canvas');
    this.gridCanvas.width = cell * windowSize;
    this.gridCanvas.height = cell * windowSize;
    const gridContext = this.gridCanvas.getContext('2d');
    gridContext.fillStyle = '#fffdf8'; gridContext.fillRect(0, 0, this.gridCanvas.width, this.gridCanvas.height);
    gridContext.strokeStyle = 'rgba(36, 53, 44, .18)'; gridContext.lineWidth = 1;
    gridContext.font = '600 17px Space Grotesk, sans-serif'; gridContext.textAlign = 'center'; gridContext.textBaseline = 'middle'; gridContext.fillStyle = '#24352c';
    for (let row = 0; row < windowSize; row++) {
      for (let col = 0; col < windowSize; col++) {
        const x = col * cell, y = row * cell;
        gridContext.strokeRect(x, y, cell, cell);
        gridContext.fillText(this.grid[this.viewRow + row][this.viewCol + col], x + cell / 2, y + cell / 2);
      }
    }
  }
  boardRect() {
    if (this.level === 'impossible') return { left: 20, top: 91, cell: 29 };
    const cell = this.level === 'easy' ? 56 : this.level === 'mid' ? 52 : 46;
    return { left: (W - cell * this.size) / 2, top: this.level === 'hard' ? 106 : 150, cell };
  }
  cellAt(x, y) {
    const { left, top, cell } = this.boardRect();
    const col = Math.floor((x - left) / cell), row = Math.floor((y - top) / cell);
    if (this.level === 'impossible') {
      return col >= 0 && col < 20 && row >= 0 && row < 20 ? { row: row + this.viewRow, col: col + this.viewCol } : null;
    }
    return col >= 0 && col < this.size && row >= 0 && row < this.size ? { row, col } : null;
  }
  giveClue() {
    const word = this.words.find(candidate => !this.found.has(candidate));
    if (!word) return;
    this.clueWord = word;
    const { start, end } = this.wordPaths.get(word);
    if (this.level === 'impossible') {
      this.viewRow = clamp(Math.min(start.row, end.row) - 4, 0, this.size - 20);
      this.viewCol = clamp(Math.min(start.col, end.col) - 4, 0, this.size - 20);
      this.wordPage = Math.floor(this.words.indexOf(word) / 20);
      this.selectedStart = null;
      this.renderImpossibleViewport();
    }
    const row = Math.sign(end.row - start.row), col = Math.sign(end.col - start.col);
    const direction = row === 0 ? (col > 0 ? 'RIGHT' : 'LEFT') : col === 0 ? (row > 0 ? 'DOWN' : 'UP') : row === col ? (row > 0 ? 'DOWN-RIGHT' : 'UP-LEFT') : (row > 0 ? 'DOWN-LEFT' : 'UP-RIGHT');
    this.message = `CLUE: ${word} STARTS AT ROW ${start.row + 1}, COLUMN ${start.col + 1} • ${direction}`;
  }
  pointerDown() {
    if (!this.level) {
      const choices = ['easy', 'mid', 'hard', 'impossible'];
      const positions = [{ x: 112, y: 302 }, { x: 372, y: 302 }, { x: 112, y: 448 }, { x: 372, y: 448 }];
      for (let index = 0; index < choices.length; index++) {
        const { x, y } = positions[index];
        if (pointer.x >= x && pointer.x <= x + 232 && pointer.y >= y && pointer.y <= y + 125) {
          this.startLevel(choices[index]);
          return;
        }
      }
      return;
    }
    if (pointer.x >= 820 && pointer.x <= 970 && pointer.y >= 20 && pointer.y <= 75) {
      this.giveClue();
      return;
    }
    if (this.level === 'impossible' && pointer.y >= 572 && pointer.y <= 612) {
      if (pointer.x >= 620 && pointer.x <= 707) this.viewRow = Math.max(0, this.viewRow - 12);
      if (pointer.x >= 710 && pointer.x <= 797) this.viewRow = Math.min(this.size - 20, this.viewRow + 12);
      if (pointer.x >= 800 && pointer.x <= 887) this.viewCol = Math.max(0, this.viewCol - 12);
      if (pointer.x >= 890 && pointer.x <= 977) this.viewCol = Math.min(this.size - 20, this.viewCol + 12);
      this.renderImpossibleViewport();
      return;
    }
    if (this.level === 'impossible' && pointer.y >= 642 && pointer.y <= 680) {
      if (pointer.x >= 620 && pointer.x <= 743) this.wordPage = Math.max(0, this.wordPage - 1);
      if (pointer.x >= 767 && pointer.x <= 970) this.wordPage = Math.min(Math.ceil(this.words.length / 20) - 1, this.wordPage + 1);
      return;
    }
    const cell = this.cellAt(pointer.x, pointer.y);
    if (!cell || this.found.size === this.words.length) return;
    if (!this.selectedStart) {
      this.selectedStart = cell;
      this.message = 'NOW TAP THE LAST LETTER';
      return;
    }
    if (cell.row === this.selectedStart.row && cell.col === this.selectedStart.col) {
      this.selectedStart = null;
      this.message = 'SELECTION CLEARED • CHOOSE A FIRST LETTER';
      return;
    }
    this.checkSelection(this.selectedStart, cell);
    this.selectedStart = null;
  }
  checkSelection(start, end) {
    const rowDiff = end.row - start.row, colDiff = end.col - start.col;
    const steps = Math.max(Math.abs(rowDiff), Math.abs(colDiff));
    if (rowDiff !== 0 && colDiff !== 0 && Math.abs(rowDiff) !== Math.abs(colDiff)) {
      this.message = 'CHOOSE LETTERS IN A STRAIGHT LINE';
      return;
    }
    const rowStep = Math.sign(rowDiff), colStep = Math.sign(colDiff);
    let letters = '';
    for (let index = 0; index <= steps; index++) letters += this.grid[start.row + rowStep * index][start.col + colStep * index];
    const match = this.words.find(word => !this.found.has(word) && (word === letters || word === [...letters].reverse().join('')));
    if (!match) {
      this.message = 'NO WORD THERE • TRY ANOTHER PAIR';
      return;
    }
    this.found.add(match);
    this.foundPaths.push({ start, end, word: match });
    this.clueWord = null;
    this.message = this.found.size === this.words.length ? 'PUZZLE COMPLETE! YOU FOUND EVERY WORD!' : `${match} FOUND • ${this.words.length - this.found.size} LEFT`;
  }
  update() {}
  draw(c) {
    c.fillStyle = '#f4f0e7'; c.fillRect(0, 0, W, H);
    c.textAlign = 'left'; c.fillStyle = '#17211d'; c.font = '700 34px Space Grotesk'; c.fillText('WORD SEARCH', 36, 48);
    c.fillStyle = '#748078'; c.font = '13px DM Mono'; c.fillText('FIND THE HIDDEN WORDS • NO TIMER', 39, 75);
    if (!this.level) {
      c.textAlign = 'center'; c.fillStyle = '#17211d'; c.font = '600 29px Space Grotesk'; c.fillText('Choose your difficulty', W / 2, 225);
      c.fillStyle = '#758078'; c.font = '15px Space Grotesk'; c.fillText('Pick a level to build your letter grid', W / 2, 257);
      const choices = [{ name: 'EASY', count: 2, size: '5 × 5', color: '#d9f0d2' }, { name: 'MID', count: 4, size: '6 × 6', color: '#d8e9f2' }, { name: 'HARD', count: 12, size: '10 × 10', color: '#f4d8d0' }, { name: 'IMPOSSIBLE', count: 100, size: '100 × 100', color: '#ddd5f1' }];
      choices.forEach((choice, index) => {
        const x = index % 2 ? 372 : 112, y = index < 2 ? 302 : 448;
        roundedRect(c, x, y, 232, 125, 9, choice.color, '#cfc9bc');
        c.fillStyle = '#17211d'; c.font = '700 24px Space Grotesk'; c.fillText(choice.name, x + 116, y + 34);
        c.fillStyle = '#59645d'; c.font = '13px DM Mono'; c.fillText(`${choice.count} WORD${choice.count > 1 ? 'S' : ''} • ${choice.size}`, x + 116, y + 63);
        c.fillStyle = '#748078'; c.font = '12px Space Grotesk'; c.fillText('TAP TO PLAY', x + 116, y + 96);
      });
      c.fillStyle = '#748078'; c.font = '13px DM Mono'; c.fillText('WORDS CAN HIDE HORIZONTALLY, VERTICALLY, OR DIAGONALLY', W / 2, 620);
      return;
    }
    c.textAlign = 'right'; c.fillStyle = '#69736c'; c.font = '13px DM Mono'; c.fillText(`${this.level.toUpperCase()}  •  ${this.found.size}/${this.words.length} FOUND`, 800, 47);
    roundedRect(c, 830, 22, 140, 43, 6, '#d8ef63', '#aebe54'); c.textAlign = 'center'; c.fillStyle = '#17211d'; c.font = '700 12px DM Mono'; c.fillText('GIVE A CLUE', 900, 49);
    c.textAlign = 'center'; c.fillStyle = '#526057'; c.font = this.level === 'impossible' ? '11px DM Mono' : '13px Space Grotesk'; c.fillText(this.message, this.level === 'impossible' ? 345 : W / 2, 96, this.level === 'impossible' ? 620 : 900);

    const { left, top, cell } = this.boardRect();
    const visibleSize = this.level === 'impossible' ? 20 : this.size;
    roundedRect(c, left - 5, top - 5, cell * visibleSize + 10, cell * visibleSize + 10, 8, '#fffdf8', '#d8d1c5');
    if (this.gridCanvas) c.drawImage(this.gridCanvas, left, top, cell * visibleSize, cell * visibleSize);
    if (this.level !== 'impossible') {
      for (let row = 0; row < this.size; row++) {
        for (let col = 0; col < this.size; col++) {
          c.fillStyle = '#fffdf8'; c.fillRect(left + col * cell + 1, top + row * cell + 1, cell - 2, cell - 2);
        }
      }
    }
    for (const path of this.foundPaths) {
      if (this.level === 'impossible' && [path.start.row, path.end.row].some(row => row < this.viewRow || row >= this.viewRow + visibleSize) || this.level === 'impossible' && [path.start.col, path.end.col].some(col => col < this.viewCol || col >= this.viewCol + visibleSize)) continue;
      const a = { x: left + (path.start.col - this.viewCol) * cell + cell / 2, y: top + (path.start.row - this.viewRow) * cell + cell / 2 };
      const b = { x: left + (path.end.col - this.viewCol) * cell + cell / 2, y: top + (path.end.row - this.viewRow) * cell + cell / 2 };
      c.strokeStyle = 'rgba(101, 174, 128, .34)'; c.lineWidth = Math.max(3, cell * .66); c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    if (this.clueWord && !this.found.has(this.clueWord)) {
      const clue = this.wordPaths.get(this.clueWord).start;
      c.strokeStyle = '#ff715b'; c.lineWidth = Math.max(2, cell * .08); c.beginPath(); c.arc(left + (clue.col - this.viewCol) * cell + cell / 2, top + (clue.row - this.viewRow) * cell + cell / 2, Math.max(7, cell * .38), 0, Math.PI * 2); c.stroke();
    }
    if (this.selectedStart) {
      const x = left + (this.selectedStart.col - this.viewCol) * cell + cell / 2, y = top + (this.selectedStart.row - this.viewRow) * cell + cell / 2;
      c.strokeStyle = '#d49c22'; c.lineWidth = Math.max(2, cell * .08); c.beginPath(); c.arc(x, y, Math.max(7, cell * .38), 0, Math.PI * 2); c.stroke();
    }
    if (!this.gridCanvas) {
      for (let row = 0; row < this.size; row++) {
        for (let col = 0; col < this.size; col++) {
          const x = left + col * cell, y = top + row * cell;
          c.fillStyle = '#24352c'; c.font = '600 23px Space Grotesk'; c.textAlign = 'center'; c.fillText(this.grid[row][col], x + cell / 2, y + cell * .68);
        }
      }
    }
    if (this.level === 'impossible') {
      c.textAlign = 'left'; c.fillStyle = '#17211d'; c.font = '700 12px DM Mono'; c.fillText(`100 × 100 BOARD • ROWS ${this.viewRow + 1}-${this.viewRow + 20}`, 620, 120);
      c.fillStyle = '#68736b'; c.font = '11px DM Mono'; c.fillText(`COLUMNS ${this.viewCol + 1}-${this.viewCol + 20}`, 620, 138);
      this.words.slice(this.wordPage * 20, (this.wordPage + 1) * 20).forEach((word, index) => {
        const done = this.found.has(word), clue = this.clueWord === word;
        c.fillStyle = done ? '#43825a' : clue ? '#cf5545' : '#68736b'; c.font = `${done ? '600' : '500'} 12px DM Mono`;
        c.fillText(`${done ? '✓' : '○'} ${word}`, 622, 163 + index * 19);
      });
      for (const [x, label] of [[620, '↑ ROW'], [710, '↓ ROW'], [800, '← COL'], [890, 'COL →']]) {
        roundedRect(c, x, 572, 87, 40, 5, '#fffdf8', '#cfc9bc'); c.fillStyle = '#17211d'; c.textAlign = 'center'; c.font = '10px DM Mono'; c.fillText(label, x + 43, 597);
      }
      roundedRect(c, 620, 642, 123, 34, 5, '#fffdf8', '#cfc9bc'); c.fillStyle = '#17211d'; c.textAlign = 'center'; c.font = '11px DM Mono'; c.fillText('← PREV LIST', 681, 664);
      roundedRect(c, 767, 642, 143, 34, 5, '#fffdf8', '#cfc9bc'); c.fillStyle = '#17211d'; c.fillText('NEXT LIST →', 838, 664);
    } else {
      c.textAlign = 'left'; c.fillStyle = '#17211d'; c.font = '700 14px DM Mono'; c.fillText('WORDS TO FIND', 38, 613);
      this.words.forEach((word, index) => {
        const col = Math.floor(index / 4), row = index % 4;
        const x = 40 + col * 315, y = 640 + row * 17;
        const done = this.found.has(word);
        c.fillStyle = done ? '#43825a' : this.clueWord === word ? '#cf5545' : '#68736b'; c.font = `${done ? '600' : '500'} 13px DM Mono`;
        c.fillText(`${done ? '✓' : '○'}  ${word}`, x, y);
      });
    }
    c.textAlign = 'right'; c.fillStyle = '#92988e'; c.font = '11px DM Mono'; c.fillText('[R] NEW PUZZLE  •  [ESC] MENU', 962, this.level === 'impossible' ? 695 : 683);
  }
}

class BearDashGame {
  constructor() {
    this.image = new Image();
    this.image.src = 'bear/bear-cursor.png';
    this.cellSize = 40;
    this.gridLeft = 80;
    this.gridTop = 240;
    this.gridColumns = 21;
    this.gridRows = 7;
    this.groundY = 520;
    this.selectedTool = 'spike';
    this.mode = 'run';
    this.message = 'Jump over the obstacles and collect berries.';
    this.berries = 0;
    this.speedMultiplier = this.loadSpeed();
    this.campaignLevels = this.makeCampaignLevels();
    this.unlockedCampaignLevel = this.loadCampaignProgress();
    this.loadLevel();
    this.selectedCampaignLevel = 1;
    this.levelSource = 'campaign';
    this.level = this.copyPieces(this.campaignLevels[0].pieces);
    this.resetRun();
    this.updateControls();
  }
  makeCampaignLevels() {
    return [
      {
        name: 'Sunny Start',
        pieces: [
          ...[3, 6, 9, 13, 16, 19].map(col => ({ col, row: 0, type: 'spike' })),
          { col: 11, row: 0, type: 'block' },
          { col: 4, row: 2, type: 'berry' }, { col: 7, row: 3, type: 'berry' },
          { col: 14, row: 2, type: 'berry' }, { col: 20, row: 2, type: 'berry' }
        ]
      },
      {
        name: 'Pinecone Pass',
        pieces: [
          ...[3, 7, 12, 16, 20].map(col => ({ col, row: 0, type: 'spike' })),
          { col: 9, row: 0, type: 'block' }, { col: 18, row: 1, type: 'block' },
          { col: 5, row: 2, type: 'berry' }, { col: 10, row: 3, type: 'berry' },
          { col: 14, row: 2, type: 'berry' }, { col: 19, row: 3, type: 'berry' }
        ]
      },
      {
        name: 'Honey Hill',
        pieces: [
          ...[3, 7, 11, 15, 19].map(col => ({ col, row: 0, type: 'spike' })),
          { col: 9, row: 0, type: 'block' }, { col: 17, row: 1, type: 'block' },
          { col: 4, row: 3, type: 'berry' }, { col: 8, row: 2, type: 'berry' },
          { col: 13, row: 3, type: 'berry' }, { col: 18, row: 2, type: 'berry' }
        ]
      }
    ];
  }
  copyPieces(pieces) { return pieces.map(piece => ({ ...piece })); }
  loadCampaignProgress() {
    const saved = Number(localStorage.getItem('bear-dash-campaign-v1'));
    return Number.isInteger(saved) ? clamp(saved, 1, this.campaignLevels.length) : 1;
  }
  loadSpeed() {
    const saved = localStorage.getItem('bear-dash-speed-v1');
    const multiplier = Number(saved);
    return saved !== null && Number.isFinite(multiplier) ? clamp(multiplier, 0.6, 1.5) : 1;
  }
  setSpeed(multiplier) {
    if (!Number.isFinite(multiplier)) return;
    this.speedMultiplier = clamp(multiplier, 0.6, 1.5);
    document.querySelector('#bearDashSpeedValue').value = `${this.speedMultiplier.toFixed(1)}×`;
    document.querySelector('#bearDashSpeedValue').textContent = `${this.speedMultiplier.toFixed(1)}×`;
    try {
      localStorage.setItem('bear-dash-speed-v1', String(this.speedMultiplier));
    } catch (error) {
      this.message = 'Speed changed, but could not be saved in this browser.';
      this.updateControls();
    }
  }
  defaultLevel() {
    return [
      ...[3, 6, 9, 13, 16, 19].map(col => ({ col, row: 0, type: 'spike' })),
      { col: 11, row: 0, type: 'block' },
      { col: 4, row: 2, type: 'berry' },
      { col: 7, row: 3, type: 'berry' },
      { col: 14, row: 2, type: 'berry' },
      { col: 20, row: 2, type: 'berry' }
    ];
  }
  loadLevel() {
    const saved = localStorage.getItem('bear-dash-level-v1');
    if (saved === null) {
      this.customLevel = this.defaultLevel();
      return;
    }
    try {
      const parsed = JSON.parse(saved);
      if (!this.isValidLevel(parsed)) throw new Error('Invalid level data');
      this.customLevel = parsed;
    } catch (error) {
      this.customLevel = this.defaultLevel();
      this.message = 'Saved level could not be read; loaded the starter course instead.';
    }
  }
  isValidLevel(pieces) {
    return Array.isArray(pieces) && !pieces.some(piece =>
      !piece || !Number.isInteger(piece.col) || piece.col < 0 || piece.col >= this.gridColumns ||
      !Number.isInteger(piece.row) || piece.row < 0 || piece.row >= this.gridRows ||
      !['spike', 'block', 'berry'].includes(piece.type)
    );
  }
  resetRun() {
    this.distance = 0;
    this.jumpHeight = 0;
    this.jumpVelocity = 0;
    this.ducking = false;
    this.berries = 0;
    this.over = false;
    this.won = false;
    this.runTime = 0;
    this.collected = new Set();
  }
  reset() {
    this.resetRun();
    if (this.mode === 'run') this.message = 'Ready! Tap, click, or press SPACE to jump.';
  }
  setMode(mode) {
    if (mode !== 'run' && mode !== 'build') return;
    if (mode === 'build') {
      this.level = this.copyPieces(this.customLevel);
      this.levelSource = 'custom';
    } else if (this.mode === 'build') {
      this.customLevel = this.copyPieces(this.level);
      this.levelSource = 'custom';
    }
    this.mode = mode;
    this.resetRun();
    this.message = mode === 'build'
      ? 'Place pieces on the grid to make your own course.'
      : 'Jump over the obstacles and collect berries.';
    this.updateControls();
  }
  selectTool(tool) {
    if (!['spike', 'block', 'berry', 'erase'].includes(tool)) return;
    this.selectedTool = tool;
    document.querySelectorAll('[data-bear-tool]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.bearTool === tool));
    });
  }
  updateControls() {
    bearDashEditorTools.classList.toggle('hidden', this.mode !== 'build');
    document.querySelector('#bearDashCampaign').classList.toggle('hidden', this.mode !== 'run');
    document.querySelector('#bearDashSpeed').value = String(this.speedMultiplier);
    document.querySelector('#bearDashSpeedValue').value = `${this.speedMultiplier.toFixed(1)}×`;
    document.querySelector('#bearDashSpeedValue').textContent = `${this.speedMultiplier.toFixed(1)}×`;
    document.querySelectorAll('[data-bear-mode]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.bearMode === this.mode));
    });
    document.querySelectorAll('[data-bear-level]').forEach(button => {
      const level = Number(button.dataset.bearLevel);
      button.disabled = level > this.unlockedCampaignLevel;
      button.setAttribute('aria-pressed', String(this.levelSource === 'campaign' && level === this.selectedCampaignLevel));
    });
    document.querySelector('#bearDashNext').classList.toggle('hidden', !this.won || this.levelSource !== 'campaign' || this.selectedCampaignLevel >= this.campaignLevels.length);
    document.querySelector('#bearDashMessage').textContent = this.message;
  }
  selectCampaignLevel(level) {
    if (!Number.isInteger(level) || level < 1 || level > this.unlockedCampaignLevel || level > this.campaignLevels.length) return;
    this.mode = 'run';
    this.levelSource = 'campaign';
    this.selectedCampaignLevel = level;
    this.level = this.copyPieces(this.campaignLevels[level - 1].pieces);
    this.resetRun();
    this.message = `Level ${String(level).padStart(2, '0')}: ${this.campaignLevels[level - 1].name}. Good luck!`;
    this.updateControls();
  }
  clearLevel() {
    this.level = [];
    this.resetRun();
    this.saveLevel();
    this.message = 'Empty level! Choose a piece and click the grid to start building.';
    this.updateControls();
  }
  saveLevel() {
    this.customLevel = this.copyPieces(this.level);
    try {
      localStorage.setItem('bear-dash-level-v1', JSON.stringify(this.level));
      this.message = 'Level saved in this browser.';
    } catch (error) {
      this.message = 'Could not save your level in this browser.';
    }
    this.updateControls();
  }
  async loadPlannerLevel() {
    try {
      const response = await fetch('bear-dash-level.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('Planner level is not available in Game Center yet.');
      const pieces = await response.json();
      if (!this.isValidLevel(pieces)) throw new Error('Planner level data is invalid.');
      this.level = this.copyPieces(pieces);
      this.customLevel = this.copyPieces(pieces);
      this.levelSource = 'custom';
      try {
        localStorage.setItem('bear-dash-level-v1', JSON.stringify(pieces));
        this.message = 'Planner level loaded and saved in this browser.';
      } catch (error) {
        this.message = 'Planner level loaded, but could not be saved in this browser.';
      }
    } catch (error) {
      this.message = error.message || 'Could not load the planner level from Game Center.';
    }
    this.updateControls();
  }
  pointerDown() {
    if (this.mode === 'build') {
      const col = Math.floor((pointer.x - this.gridLeft) / this.cellSize);
      const visualRow = Math.floor((pointer.y - this.gridTop) / this.cellSize);
      if (col < 0 || col >= this.gridColumns || visualRow < 0 || visualRow >= this.gridRows) return;
      const row = this.gridRows - 1 - visualRow;
      const index = this.level.findIndex(piece => piece.col === col && piece.row === row);
      if (this.selectedTool === 'erase') {
        if (index !== -1) this.level.splice(index, 1);
      } else if (index !== -1) {
        if (this.level[index].type === this.selectedTool) this.level.splice(index, 1);
        else this.level[index] = { col, row, type: this.selectedTool };
      } else {
        this.level.push({ col, row, type: this.selectedTool });
      }
      this.message = 'Click more squares to shape your course, then press PLAY MY LEVEL.';
      this.saveLevel();
      return;
    }
    if (this.over || this.won) {
      this.resetRun();
      this.message = 'Run it back! Tap, click, or press SPACE to jump.';
      this.updateControls();
      return;
    }
    if (this.jumpHeight <= 0) this.jumpVelocity = 760;
  }
  handleKey(event) {
    if (event.code === 'Space' || event.key === 'ArrowUp' || event.key.toLowerCase() === 'w') {
      event.preventDefault();
      if (this.mode === 'run') this.pointerDown();
      return true;
    }
    if (event.key === 'ArrowDown' || event.key.toLowerCase() === 's') {
      event.preventDefault();
      return true;
    }
    return false;
  }
  update(dt) {
    this.ducking = this.mode === 'run' && !this.over && !this.won && Boolean(keys.arrowdown || keys.s);
    if (this.mode !== 'run' || this.over || this.won) return;
    this.runTime += dt;
    this.distance += 310 * this.speedMultiplier * dt;
    if (this.jumpHeight > 0 || this.jumpVelocity > 0) {
      this.jumpVelocity -= 1900 * dt;
      this.jumpHeight += this.jumpVelocity * dt;
      if (this.jumpHeight <= 0) {
        this.jumpHeight = 0;
        this.jumpVelocity = 0;
      }
    }
    const bearWorldX = this.distance + 260;
    for (const piece of this.level) {
      const pieceWorldX = (piece.col + 2) * 175;
      const dx = pieceWorldX - bearWorldX;
      if (piece.type === 'berry' && !this.collected.has(piece)) {
        const berryY = this.groundY - (piece.row + 1) * this.cellSize - 18;
        if (Math.abs(dx) < 38 && Math.abs(berryY - (this.groundY - 38 - this.jumpHeight)) < 66) {
          this.collected.add(piece);
          this.berries++;
        }
      }
      if (piece.type === 'berry' || Math.abs(dx) > 36) continue;
      const obstacleHeight = piece.type === 'spike' ? 45 : (piece.row + 1) * this.cellSize;
      if (this.jumpHeight < obstacleHeight) {
        this.over = true;
        this.message = 'Whoops! Tap, click, or press SPACE to try again.';
        this.updateControls();
        return;
      }
    }
    const levelDistance = (this.gridColumns + 3) * 175;
    if (this.distance > levelDistance) {
      this.won = true;
      let progressSaved = true;
      if (this.levelSource === 'campaign' && this.selectedCampaignLevel === this.unlockedCampaignLevel && this.unlockedCampaignLevel < this.campaignLevels.length) {
        this.unlockedCampaignLevel++;
        try {
          localStorage.setItem('bear-dash-campaign-v1', String(this.unlockedCampaignLevel));
        } catch (error) {
          progressSaved = false;
        }
      }
      const berryResult = `You found ${this.berries} ${this.berries === 1 ? 'berry' : 'berries'}.`;
      this.message = !progressSaved
        ? 'Level complete, but progress could not be saved in this browser.'
        : this.levelSource === 'campaign' && this.selectedCampaignLevel === this.campaignLevels.length
          ? `Trail complete! ${berryResult}`
          : `Level complete! ${berryResult}`;
      this.updateControls();
    }
  }
  draw(c, time) {
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#9edcf0'); sky.addColorStop(1, '#e8f7e9');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(820, 142, 56, 0, Math.PI * 2); c.fill();
    for (let i = 0; i < 6; i++) {
      const cloudX = (i * 225 - this.distance * .13) % (W + 180);
      this.drawCloud(c, cloudX < -100 ? cloudX + W + 180 : cloudX, 120 + (i % 3) * 48);
    }
    c.fillStyle = '#a4d39a'; c.beginPath(); c.moveTo(0, 425); c.quadraticCurveTo(180, 315, 380, 425); c.quadraticCurveTo(620, 320, 820, 425); c.quadraticCurveTo(925, 375, 1000, 415); c.lineTo(1000, H); c.lineTo(0, H); c.fill();
    c.fillStyle = '#538b57'; c.fillRect(0, this.groundY, W, H - this.groundY);
    c.fillStyle = '#8bc278'; c.fillRect(0, this.groundY, W, 14);
    for (let i = 0; i < 26; i++) {
      const x = (i * 57 - this.distance * 1.15) % (W + 40);
      c.fillStyle = i % 2 ? '#6ca766' : '#a9d788';
      c.fillRect(x < -20 ? x + W + 40 : x, this.groundY + 36 + i % 3 * 24, 5, 3);
    }
    if (this.mode === 'build') this.drawEditor(c, time);
    else this.drawRun(c, time);
  }
  drawCloud(c, x, y) {
    c.fillStyle = 'rgba(255,255,255,.8)';
    c.beginPath(); c.arc(x, y, 22, 0, Math.PI * 2); c.arc(x + 27, y - 10, 28, 0, Math.PI * 2); c.arc(x + 57, y, 20, 0, Math.PI * 2); c.fill();
  }
  drawBear(c, x, y, time, size = 68, ducking = false) {
    c.save();
    c.translate(x, y + Math.sin(time * 10) * 2);
    c.fillStyle = 'rgba(31,65,41,.2)'; c.beginPath(); c.ellipse(0, size * .48, size * .38, 9, 0, 0, Math.PI * 2); c.fill();
    if (this.image.complete && this.image.naturalWidth) {
      const height = size * (ducking ? .78 : 1.08);
      c.drawImage(this.image, 0, 0, this.image.naturalWidth, this.image.naturalHeight, -size * .54, ducking ? -size * .4 : -size * .54, size * 1.08, height);
    } else {
      if (ducking) c.scale(1, .78);
      c.font = `${size}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🐻', 0, 0);
    }
    c.restore();
  }
  drawRun(c, time) {
    const bearX = 260;
    for (const piece of this.level) {
      if (piece.type === 'berry' && this.collected.has(piece)) continue;
      const x = (piece.col + 2) * 175 - this.distance;
      if (x < -60 || x > W + 60) continue;
      if (piece.type === 'spike') {
        c.fillStyle = '#a75d43'; c.beginPath(); c.moveTo(x - 24, this.groundY); c.lineTo(x, this.groundY - 53); c.lineTo(x + 24, this.groundY); c.closePath(); c.fill();
        c.fillStyle = '#e69765'; c.beginPath(); c.moveTo(x - 9, this.groundY - 31); c.lineTo(x, this.groundY - 53); c.lineTo(x + 8, this.groundY - 31); c.fill();
      } else if (piece.type === 'block') {
        const height = (piece.row + 1) * this.cellSize;
        roundedRect(c, x - 24, this.groundY - height, 48, height, 7, '#c7814f', '#895639');
        c.strokeStyle = 'rgba(255,237,182,.42)'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 15, this.groundY - height + 12); c.lineTo(x + 15, this.groundY - height + 12); c.stroke();
      } else {
        const y = this.groundY - (piece.row + 1) * this.cellSize - 18;
        c.fillStyle = '#75aa4e'; c.beginPath(); c.ellipse(x - 4, y - 11, 6, 3, -.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#e34d71'; c.beginPath(); c.arc(x, y, 12, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#fff0b0'; c.beginPath(); c.arc(x - 3, y - 3, 3, 0, Math.PI * 2); c.fill();
      }
    }
    const jumpY = this.groundY - (this.ducking && this.jumpHeight === 0 ? 27 : 44) - this.jumpHeight;
    this.drawBear(c, bearX, jumpY, time, 68, this.ducking && this.jumpHeight === 0);
    c.fillStyle = '#294f3e'; c.font = '700 17px Space Grotesk'; c.textAlign = 'left'; c.fillText('BEAR DASH', 30, 48);
    c.fillStyle = '#fff'; c.font = '500 13px DM Mono';
    const levelLabel = this.levelSource === 'campaign'
      ? `LEVEL ${String(this.selectedCampaignLevel).padStart(2, '0')} · ${this.campaignLevels[this.selectedCampaignLevel - 1].name.toUpperCase()}`
      : 'YOUR CUSTOM COURSE';
    c.fillText(levelLabel, 31, 73);
    c.fillText(`BERRIES ${this.berries} / ${this.level.filter(piece => piece.type === 'berry').length}`, 31, 96);
    const maxDistance = (this.gridColumns + 3) * 175;
    roundedRect(c, 690, 28, 275, 16, 8, 'rgba(255,255,255,.65)');
    roundedRect(c, 690, 28, 275 * clamp(this.distance / maxDistance, 0, 1), 16, 8, '#5d9c69');
    if (this.over || this.won) {
      c.fillStyle = 'rgba(31,61,45,.58)'; c.fillRect(0, 0, W, H);
      roundedRect(c, 295, 226, 410, 225, 22, this.won ? '#fbf2ce' : '#fff8eb', '#fff');
      c.textAlign = 'center'; c.fillStyle = '#315f42'; c.font = '700 43px Space Grotesk'; c.fillText(this.won ? 'YOU DID IT!' : 'OH, BEAR!', W / 2, 302);
      c.fillStyle = '#596f5a'; c.font = '500 17px Space Grotesk'; c.fillText(this.won ? `Berries collected: ${this.berries}` : 'Tap, click, or press SPACE to try again', W / 2, 348);
      c.font = '500 12px DM Mono'; c.fillText(this.won ? 'BUILD ANOTHER LEVEL OR RUN IT AGAIN' : 'YOU CAN DO IT!', W / 2, 395);
    }
    c.fillStyle = 'rgba(32,71,48,.85)'; c.textAlign = 'right'; c.font = '500 12px DM Mono'; c.fillText('[SPACE/↑] JUMP  •  HOLD [↓] DUCK  •  [R] RESET', W - 25, H - 19);
  }
  drawEditor(c, time) {
    c.fillStyle = '#294f3e'; c.font = '700 25px Space Grotesk'; c.textAlign = 'left'; c.fillText('BUILD YOUR BEAR COURSE', 80, 57);
    c.fillStyle = '#59735c'; c.font = '13px DM Mono'; c.fillText('PICK A TOOL BELOW, THEN CLICK A SQUARE', 82, 83);
    c.fillStyle = 'rgba(255,255,255,.34)'; c.fillRect(this.gridLeft, this.gridTop, this.gridColumns * this.cellSize, this.gridRows * this.cellSize);
    for (let col = 0; col <= this.gridColumns; col++) {
      c.strokeStyle = 'rgba(53,91,62,.24)'; c.lineWidth = 1; c.beginPath(); c.moveTo(this.gridLeft + col * this.cellSize, this.gridTop); c.lineTo(this.gridLeft + col * this.cellSize, this.gridTop + this.gridRows * this.cellSize); c.stroke();
    }
    for (let row = 0; row <= this.gridRows; row++) {
      c.beginPath(); c.moveTo(this.gridLeft, this.gridTop + row * this.cellSize); c.lineTo(this.gridLeft + this.gridColumns * this.cellSize, this.gridTop + row * this.cellSize); c.stroke();
    }
    this.level.forEach(piece => {
      const visualRow = this.gridRows - 1 - piece.row;
      const x = this.gridLeft + piece.col * this.cellSize + this.cellSize / 2;
      const y = this.gridTop + visualRow * this.cellSize + this.cellSize / 2;
      if (piece.type === 'spike') {
        c.fillStyle = '#a75d43'; c.beginPath(); c.moveTo(x - 15, y + 15); c.lineTo(x, y - 15); c.lineTo(x + 15, y + 15); c.closePath(); c.fill();
      } else if (piece.type === 'block') {
        roundedRect(c, x - 15, y - 15, 30, 30, 5, '#c7814f', '#895639');
      } else {
        c.fillStyle = '#e34d71'; c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#fff0b0'; c.beginPath(); c.arc(x - 3, y - 3, 3, 0, Math.PI * 2); c.fill();
      }
    });
    this.drawBear(c, 43, 493, time, 42);
    c.fillStyle = '#294f3e'; c.font = '500 11px DM Mono'; c.textAlign = 'left'; c.fillText('START', 22, 548);
    c.textAlign = 'right'; c.fillText('FINISH →', 975, 548);
    c.fillStyle = 'rgba(32,71,48,.85)'; c.textAlign = 'right'; c.font = '500 12px DM Mono'; c.fillText('EMPTY LEVEL? ADD A SPIKE OR BERRY TO BEGIN', W - 25, H - 19);
  }
}

const games = {
  bear: { game: BearGame, title: 'Cursor Bear', kicker: 'A WEATHER SURVIVAL GAME', hint: 'MOVE WITH THE CURSOR • WASD WIND' },
  beardash: { game: BearDashGame, title: 'Bear Dash', kicker: 'A BEAR-SIZED RHYTHM RUNNER', hint: 'SPACE / ↑ JUMP • HOLD ↓ TO DUCK • BUILD A LEVEL OF YOUR OWN' },
  cat: { game: CatGame, title: 'Stretchy Cat Rap', kicker: 'A SPRINGY MUSIC TOY', hint: 'DRAG EITHER END OF THE CAT' },
  balloon: { game: PopBalloonGame, title: 'Pop the Balloon', kicker: 'A TAP-TO-POP ARCADE GAME', hint: 'TAP THE BALLOON TO POP IT' },
  guess: { game: GuessPasswordGame, title: 'Guess My Password', kicker: 'A SECRET CODE PUZZLE', hint: 'ENTER THE PASSWORD TO UNLOCK THE UPDATE FORM' },
  boondoggle: { game: BoondoggleGame, title: 'Boondoggle', kicker: 'A PLASTIC STRING WORD GAME', hint: 'CLICK NEIGHBORING PEGS • PULL STRING • PRESS ENTER TO LOCK IT' },
  runaway: { game: RunAwayGame, title: 'Run Away From the Cat', kicker: 'A QUICK REFLEX CHASE', hint: 'HOLD THE MOUSE AND DRAG IT AWAY FROM THE CAT' },
  drawing: { game: DrawingGame, title: 'Drawing Game', kicker: 'A CREATIVE DOODLE STUDIO', hint: 'HOLD + DRAG TO DRAW • CLICK THE TOOLS TO PLAY' },
  orbit: { game: OrbitGardenGame, title: 'Orbit Garden', kicker: 'A COSMIC GARDENING TOY', hint: 'MOVE THE MOON • TAP TO SEND AN ORBIT PULSE' },
  loom: { game: RainbowLoomGame, title: 'Rainbow Loom Lab', kicker: 'A COLORFUL BAND-WEAVING CHALLENGE', hint: 'PICK A COLOR • DRAG BETWEEN PEGS TO WEAVE A MATCH' },
  amazon: { game: AmazonCartGame, title: 'Amazon Shopping Cart', kicker: 'A PRETEND SHOPPING SPREE', hint: 'ADD DEALS • APPLY A-Z15 • CHECK OUT BEFORE TIME RUNS OUT • PRESS L FOR LEADERBOARD' },
  wordsearch: { game: WordSearchGame, title: 'Word Search', kicker: 'A CALM LETTER-HUNT PUZZLE', hint: 'CHOOSE A LEVEL • TAP THE FIRST AND LAST LETTER OF EACH WORD' },
  playground: { game: PlaygroundGame, title: 'Playground', kicker: 'A SUNNY RECESS BREAK', hint: 'MOVE THE POINTER • CLICK TO BOUNCE ON THE SWING' },
  chess: { game: ChessGame, mode: 'chess', title: 'Chess', kicker: 'A CLASSIC TWO-PLAYER STRATEGY GAME', hint: 'CHOOSE STOCKFISH, LOCAL, OR ONLINE PLAY' }
};