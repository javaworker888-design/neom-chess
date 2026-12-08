(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const icons = {
    w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
    b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }
  };
  const values = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20000 };
  const musicPresets = {
    "-1": { name: "Original ambient", interval: 8000, filter: 980, wave: "triangle", chords: [
      [130.81, 164.81, 196.00, 261.63], [110.00, 164.81, 220.00, 261.63],
      [87.31, 174.61, 220.00, 261.63], [98.00, 146.83, 196.00, 246.94]
    ] },
    "-2": { name: "Neom Pack 01 · Aurora Drift", interval: 6200, filter: 1250, wave: "sine", chords: [
      [130.81, 164.81, 196.00, 246.94], [110.00, 164.81, 196.00, 261.63],
      [87.31, 130.81, 196.00, 246.94], [98.00, 146.83, 196.00, 246.94]
    ] },
    "-3": { name: "Neom Pack 02 · Night Signal", interval: 5400, filter: 760, wave: "triangle", chords: [
      [73.42, 110.00, 146.83, 174.61], [87.31, 130.81, 164.81, 207.65],
      [65.41, 98.00, 130.81, 164.81], [82.41, 123.47, 164.81, 196.00]
    ] },
    "-4": { name: "Neom Pack 03 · Endgame Glow", interval: 7200, filter: 1450, wave: "sine", chords: [
      [98.00, 146.83, 196.00, 293.66], [130.81, 164.81, 220.00, 329.63],
      [110.00, 164.81, 220.00, 293.66], [87.31, 146.83, 196.00, 261.63]
    ] }
  };
  const musicLibrary = {
    client: null, user: null, isAdmin: false, tracks: [],
    siteSettings: { uploads_enabled: true, announcement: "" }
  };
  const saved = readSaved();
  const settings = Object.assign({
    effects: true, sounds: true, music: true, musicPreferenceSet: false, reducedMotion: false,
    highContrast: false, effectsIntensity: 68, soundVolume: 62, musicVolume: 28, theme: "aurora",
    musicTrack: -2, pieceStyle: "classic",
    botLevel: "medium", botDelay: 320, gameTimeChoice: 0, gameTimeMinutes: 15
  }, saved.settings || {});
  if (!settings.musicPreferenceSet) settings.music = true;
  if (!["easy", "medium", "hard"].includes(settings.botLevel)) settings.botLevel = "medium";
  if (![120, 320, 700, 1200].includes(Number(settings.botDelay))) settings.botDelay = 320;
  if (![0, 300, 600, 1800, "custom"].includes(settings.gameTimeChoice)) settings.gameTimeChoice = 0;
  if (!musicPresets[String(settings.musicTrack)]) settings.musicTrack = -2;
  if (!["classic", "neon", "silver", "gold"].includes(settings.pieceStyle)) settings.pieceStyle = "classic";
  settings.gameTimeMinutes = Math.max(1, Math.min(180, Number(settings.gameTimeMinutes) || 15));
  const initialPosition = createInitialPosition();
  const game = {
    ...clonePosition(initialPosition), history: [], future: [], repetition: new Map(),
    selected: null, selectable: [], flipped: false, reviewIndex: null,
    mode: "local", aiLevel: settings.botLevel, names: saved.names || { w: "Alex", b: "Jordan" },
    baseTime: 0, clocks: { w: 0, b: 0 }, lastTick: Date.now(),
    paused: false, ended: false, timer: null, aiTimer: null, audioContext: null, musicUrl: null,
    musicTracks: [], sharedMusicTracks: [], musicIndex: settings.musicTrack, musicNodes: [], musicGain: null, musicTimer: null,
    musicName: musicPresets[String(settings.musicTrack)].name
  };
  game.repetition.set(positionKey(game), 1);
  let timeChoice = settings.gameTimeChoice;
  let modalResolve = null;
  let reviewPosition = 0;

  function readSaved() {
    try { return JSON.parse(localStorage.getItem("neom-chess") || "{}"); }
    catch { return {}; }
  }
  function persist() {
    try { localStorage.setItem("neom-chess", JSON.stringify({ settings, names: game.names })); }
    catch { /* Storage can be unavailable in private browsing. */ }
  }
  function createInitialPosition() {
    const board = Array.from({ length: 64 }, () => null);
    const back = ["r", "n", "b", "q", "k", "b", "n", "r"];
    for (let x = 0; x < 8; x++) {
      board[x] = { type: back[x], color: "b" };
      board[8 + x] = { type: "p", color: "b" };
      board[48 + x] = { type: "p", color: "w" };
      board[56 + x] = { type: back[x], color: "w" };
    }
    return { board, turn: "w", castling: { wk: true, wq: true, bk: true, bq: true }, ep: null, halfmove: 0, fullmove: 1 };
  }
  function clonePosition(position) {
    return {
      board: position.board.map(piece => piece ? { ...piece } : null),
      turn: position.turn, castling: { ...position.castling },
      ep: position.ep === null ? null : position.ep, halfmove: position.halfmove, fullmove: position.fullmove
    };
  }
  function fileOf(square) { return square % 8; }
  function rankOf(square) { return Math.floor(square / 8); }
  function squareName(square) { return "abcdefgh"[fileOf(square)] + (8 - rankOf(square)); }
  function squareFromName(name) { return (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]); }
  function other(color) { return color === "w" ? "b" : "w"; }
  function keyOf(color, type) { return `${color}${type}`; }
  function positionKey(position) {
    const ep = position.ep !== null && legalMoves(position).some(move => move.enPassant) ? position.ep : "-";
    return `${position.board.map(p => p ? keyOf(p.color, p.type) : ".").join("")}|${position.turn}|${Object.keys(position.castling).filter(k => position.castling[k]).join("")}|${ep}`;
  }
  function kingSquare(position, color) { return position.board.findIndex(p => p && p.type === "k" && p.color === color); }

  function attacked(position, target, byColor) {
    const x = fileOf(target), y = rankOf(target), board = position.board;
    const pawnY = y + (byColor === "w" ? 1 : -1);
    for (const dx of [-1, 1]) {
      const px = x + dx;
      if (px >= 0 && px < 8 && pawnY >= 0 && pawnY < 8) {
        const p = board[pawnY * 8 + px];
        if (p && p.color === byColor && p.type === "p") return true;
      }
    }
    for (const [dx, dy] of [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) {
        const p = board[ny * 8 + nx];
        if (p && p.color === byColor && p.type === "n") return true;
      }
    }
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      let nx = x + dx, ny = y + dy, distance = 1;
      while (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) {
        const p = board[ny * 8 + nx];
        if (p) {
          if (p.color === byColor &&
            (p.type === "q" || (distance === 1 && p.type === "k") ||
             (Math.abs(dx) !== Math.abs(dy) && p.type === "r") ||
             (Math.abs(dx) === Math.abs(dy) && p.type === "b"))) return true;
          break;
        }
        nx += dx; ny += dy; distance++;
      }
    }
    return false;
  }
  function inCheck(position, color = position.turn) {
    const king = kingSquare(position, color);
    return king >= 0 && attacked(position, king, other(color));
  }
  function pushMove(moves, from, to, extras = {}) { moves.push({ from, to, ...extras }); }

  function pseudoMoves(position, color = position.turn) {
    const moves = [], board = position.board;
    for (let from = 0; from < 64; from++) {
      const piece = board[from];
      if (!piece || piece.color !== color) continue;
      const x = fileOf(from), y = rankOf(from);
      if (piece.type === "p") {
        const dir = color === "w" ? -1 : 1, start = color === "w" ? 6 : 1;
        const oneY = y + dir;
        if (oneY >= 0 && oneY < 8 && !board[oneY * 8 + x]) {
          pushMove(moves, from, oneY * 8 + x);
          const twoY = y + 2 * dir;
          if (y === start && !board[twoY * 8 + x]) pushMove(moves, from, twoY * 8 + x, { doublePawn: true });
        }
        for (const dx of [-1, 1]) {
          const nx = x + dx, ny = y + dir;
          if (nx < 0 || nx > 7 || ny < 0 || ny > 7) continue;
          const to = ny * 8 + nx, target = board[to];
          if ((target && target.color !== color) || to === position.ep) pushMove(moves, from, to, { enPassant: !target && to === position.ep });
        }
      } else if (piece.type === "n" || piece.type === "k") {
        const jumps = piece.type === "n"
          ? [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]]
          : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        for (const [dx, dy] of jumps) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) {
            const target = board[ny * 8 + nx];
            if (!target || target.color !== color) pushMove(moves, from, ny * 8 + nx);
          }
        }
        if (piece.type === "k" && !inCheck(position, color)) {
          const rank = color === "w" ? 7 : 0, rights = position.castling;
          if (rights[color + "k"] && board[rank * 8 + 5] === null && board[rank * 8 + 6] === null &&
              board[rank * 8 + 7]?.type === "r" && board[rank * 8 + 7]?.color === color &&
              !attacked(position, rank * 8 + 5, other(color)) && !attacked(position, rank * 8 + 6, other(color)))
            pushMove(moves, from, rank * 8 + 6, { castle: "k" });
          if (rights[color + "q"] && board[rank * 8 + 1] === null && board[rank * 8 + 2] === null && board[rank * 8 + 3] === null &&
              board[rank * 8] !== null && board[rank * 8]?.type === "r" && board[rank * 8]?.color === color &&
              !attacked(position, rank * 8 + 3, other(color)) && !attacked(position, rank * 8 + 2, other(color)))
            pushMove(moves, from, rank * 8 + 2, { castle: "q" });
        }
      } else {
        const dirs = piece.type === "b" ? [[1,1],[1,-1],[-1,1],[-1,-1]]
          : piece.type === "r" ? [[1,0],[-1,0],[0,1],[0,-1]]
          : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        for (const [dx, dy] of dirs) {
          let nx = x + dx, ny = y + dy;
          while (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) {
            const to = ny * 8 + nx, target = board[to];
            if (!target) pushMove(moves, from, to);
            else { if (target.color !== color) pushMove(moves, from, to); break; }
            nx += dx; ny += dy;
          }
        }
      }
    }
    return moves;
  }
  function applyMove(position, move, promotion = "q") {
    const board = position.board, piece = board[move.from], captured = move.enPassant ? board[move.to + (piece.color === "w" ? 8 : -8)] : board[move.to];
    const actual = { ...move, promotion: move.promotion || (piece.type === "p" && (rankOf(move.to) === 0 || rankOf(move.to) === 7) ? promotion : null) };
    board[move.from] = null;
    if (move.enPassant) board[move.to + (piece.color === "w" ? 8 : -8)] = null;
    board[move.to] = { ...piece, type: actual.promotion || piece.type };
    if (move.castle) {
      const rank = piece.color === "w" ? 7 : 0;
      const rookFrom = rank * 8 + (move.castle === "k" ? 7 : 0), rookTo = rank * 8 + (move.castle === "k" ? 5 : 3);
      board[rookTo] = board[rookFrom]; board[rookFrom] = null;
    }
    if (piece.type === "k") {
      position.castling[piece.color + "k"] = false;
      position.castling[piece.color + "q"] = false;
    }
    if (piece.type === "r") {
      if (move.from === 63) position.castling.wk = false;
      if (move.from === 56) position.castling.wq = false;
      if (move.from === 7) position.castling.bk = false;
      if (move.from === 0) position.castling.bq = false;
    }
    if (captured?.type === "r") {
      if (move.to === 63) position.castling.wk = false;
      if (move.to === 56) position.castling.wq = false;
      if (move.to === 7) position.castling.bk = false;
      if (move.to === 0) position.castling.bq = false;
    }
    position.ep = move.doublePawn ? (move.from + move.to) / 2 : null;
    position.halfmove = piece.type === "p" || captured ? 0 : position.halfmove + 1;
    if (piece.color === "b") position.fullmove++;
    position.turn = other(piece.color);
    actual.capture = captured ? { ...captured } : null;
    actual.movedPiece = { ...piece };
    return actual;
  }
  function legalMoves(position, color = position.turn) {
    return pseudoMoves(position, color).filter(move => {
      const next = clonePosition(position);
      applyMove(next, move);
      return !inCheck(next, color);
    });
  }
  function insufficientMaterial(position) {
    const pieces = position.board.filter(Boolean);
    if (pieces.some(p => ["p", "r", "q"].includes(p.type))) return false;
    const minors = pieces.filter(p => p.type === "b" || p.type === "n");
    if (minors.length <= 1) return true;
    if (minors.every(p => p.type === "b")) {
      const colors = position.board.map((p, i) => p?.type === "b" ? (fileOf(i) + rankOf(i)) % 2 : null).filter(v => v !== null);
      return colors.every(c => c === colors[0]);
    }
    return false;
  }
  function repetitionCount(position) { return game.repetition.get(positionKey(position)) || 0; }
  function getResult(position) {
    const moves = legalMoves(position), check = inCheck(position);
    if (!moves.length) return check ? { type: "checkmate", winner: other(position.turn) } : { type: "stalemate" };
    if (insufficientMaterial(position)) return { type: "insufficient" };
    if (position.halfmove >= 100) return { type: "fifty" };
    if (repetitionCount(position) >= 3) return { type: "repetition" };
    return null;
  }
  function sanFor(position, move, legal) {
    const piece = position.board[move.from], target = position.board[move.to];
    const capture = Boolean(target) || Boolean(move.enPassant);
    if (move.castle) return move.castle === "k" ? "O-O" : "O-O-O";
    let san = piece.type === "p" ? "" : piece.type.toUpperCase();
    if (piece.type !== "p") {
      const rivals = legal.filter(m => m.to === move.to && m.from !== move.from && position.board[m.from]?.type === piece.type);
      if (rivals.length) {
        const sameFile = rivals.some(m => fileOf(m.from) === fileOf(move.from));
        const sameRank = rivals.some(m => rankOf(m.from) === rankOf(move.from));
        san += !sameFile ? "abcdefgh"[fileOf(move.from)] : !sameRank ? String(8 - rankOf(move.from)) : squareName(move.from);
      }
    } else if (capture) san += "abcdefgh"[fileOf(move.from)];
    if (capture) san += "x";
    san += squareName(move.to);
    if (piece.type === "p" && (rankOf(move.to) === 0 || rankOf(move.to) === 7)) san += `=${(move.promotion || "q").toUpperCase()}`;
    return san;
  }
  function rateMove(position, chosen, legal) {
    const color = position.turn;
    const evaluations = legal.map(move => {
      return { move, score: estimateMove(position, move, color) };
    }).sort((a, b) => b.score - a.score);
    const selected = evaluations.find(item => item.move.from === chosen.from && item.move.to === chosen.to);
    const loss = Math.max(0, evaluations[0].score - selected.score);
    const after = clonePosition(position);
    applyMove(after, chosen);
    const piece = position.board[chosen.from];
    const sacrifice = !position.board[chosen.to] && !chosen.enPassant && piece.type !== "p" && piece.type !== "k" &&
      attacked(after, chosen.to, other(color));
    let name;
    if (selected.score >= 10000 || (sacrifice && loss <= 20)) name = "Brilliant";
    else if (evaluations.length > 1 && loss <= 5 && evaluations[0].score - evaluations[1].score >= 100) name = "Great";
    else if (loss <= 10) name = "Best";
    else if (loss <= 30) name = "Excellent";
    else if (loss <= 80) name = "Good";
    else if (loss <= 150) name = "Inaccuracy";
    else if (loss <= 300) name = "Mistake";
    else name = "Blunder";
    return { name, loss: Math.round(loss) };
  }
  function estimateMove(position, move, color) {
    const after = clonePosition(position);
    applyMove(after, move);
    const replies = legalMoves(after), opponent = other(color);
    if (!replies.length) return inCheck(after, opponent) ? 30000 : 0;
    let worst = evaluate(after, color) + (inCheck(after, opponent) ? 25 : 0);
    for (const reply of replies) {
      const capture = Boolean(after.board[reply.to]) || reply.enPassant;
      const response = clonePosition(after);
      applyMove(response, reply);
      const givesCheck = inCheck(response, color);
      if (!capture && !givesCheck && !inCheck(after, opponent)) continue;
      let score = evaluate(response, color);
      if (capture || givesCheck) {
        const continuations = legalMoves(response);
        if (!continuations.length) return givesCheck ? -30000 : 0;
        const recaptures = continuations.filter(candidate =>
          candidate.to === reply.to && response.board[reply.to]?.color === opponent
        );
        if (recaptures.length) {
          score = Math.max(...recaptures.map(candidate => {
            const recapture = clonePosition(response);
            applyMove(recapture, candidate);
            return evaluate(recapture, color);
          }));
        }
      }
      worst = Math.min(worst, score);
    }
    return worst;
  }
  function takeSnapshot() { return clonePosition(game); }
  function recordMove(move, promotion) {
    if (!syncClock()) return false;
    const before = takeSnapshot(), legal = legalMoves(game);
    const matched = legal.find(m => m.from === move.from && m.to === move.to);
    if (!matched) return false;
    const moving = game.board[matched.from], wasCapture = Boolean(game.board[matched.to]) || matched.enPassant;
    if (moving.type === "p" && (rankOf(matched.to) === 0 || rankOf(matched.to) === 7))
      matched.promotion = promotion || "q";
    const san = sanFor(game, matched, legal);
    const quality = rateMove(game, matched, legal);
    const applied = applyMove(game, matched, promotion);
    const key = positionKey(game);
    game.repetition.set(key, (game.repetition.get(key) || 0) + 1);
    const result = getResult(game);
    const fullSan = result?.type === "checkmate" ? san + "#" : inCheck(game) ? san + "+" : san;
    const record = { san: fullSan, quality, move: applied, before, after: takeSnapshot(), capture: applied.capture, special: matched.castle ? "castle" : matched.enPassant ? "en-passant" : matched.promotion ? "promotion" : null };
    game.history.push(record); game.future = []; game.selected = null; game.selectable = []; game.reviewIndex = null;
    if (game.baseTime) game.clocks[moving.color] = Math.max(0, game.clocks[moving.color]);
    if (!result) playMoveSound(record);
    animateMove(record, result);
    renderAll();
    if (result) finishGame(result);
    else if (game.mode === "ai" && game.turn === "b") scheduleAiMove();
    persist();
    return true;
  }
  function makeAiMove() {
    game.aiTimer = null;
    if (game.ended || game.paused || game.turn !== "b") return;
    const moves = legalMoves(game);
    if (!moves.length) return;
    let choice;
    if (game.aiLevel === "easy") {
      const ordered = moves.map(m => ({ m, score: (game.board[m.to] ? values[game.board[m.to].type] : 0) + Math.random() * 180 }))
        .sort((a,b) => b.score - a.score);
      choice = ordered[Math.floor(Math.random() * Math.min(4, ordered.length))].m;
    } else if (game.aiLevel === "medium") {
      choice = moves.map(m => {
        const p = clonePosition(game); applyMove(p, m);
        const center = 7 - (Math.abs(3.5 - fileOf(m.to)) + Math.abs(3.5 - rankOf(m.to)));
        return { m, score: evaluate(p, "b") + (game.board[m.to] ? values[game.board[m.to].type] * .65 : 0) + center * 4 + Math.random() * 8 };
      }).sort((a,b) => b.score-a.score)[0].m;
    } else {
      let best = -Infinity;
      const ordered = moves.sort((a,b) => (game.board[b.to] ? values[game.board[b.to].type] : 0) - (game.board[a.to] ? values[game.board[a.to].type] : 0));
      for (const move of ordered) {
        const p = clonePosition(game); applyMove(p, move);
        const score = minimax(p, 2, -Infinity, Infinity, false);
        if (score > best) { best = score; choice = move; }
      }
    }
    if (choice) recordMove(choice, "q");
  }
  function evaluate(position, perspective) {
    let score = 0;
    for (let i = 0; i < 64; i++) {
      const p = position.board[i]; if (!p) continue;
      const advance = p.color === "w" ? 6 - rankOf(i) : rankOf(i) - 1;
      const center = 7 - (Math.abs(3.5 - fileOf(i)) + Math.abs(3.5 - rankOf(i)));
      const positional = p.type === "p" ? advance * 7 : ["n","b"].includes(p.type) ? center * 5 : p.type === "k" ? -center * 2 : 0;
      score += (p.color === "b" ? 1 : -1) * (values[p.type] + positional);
    }
    for (const color of ["w", "b"]) {
      const king = kingSquare(position, color);
      if (king < 0) continue;
      const x = fileOf(king), y = rankOf(king), shieldRank = y + (color === "w" ? -1 : 1);
      for (const dx of [-1, 1]) {
        const sx = x + dx;
        if (sx >= 0 && sx < 8 && shieldRank >= 0 && shieldRank < 8) {
          const shield = position.board[shieldRank * 8 + sx];
          if (!shield || shield.type !== "p" || shield.color !== color)
            score += color === "w" ? 40 : -40;
        }
      }
    }
    return perspective === "b" ? score : -score;
  }
  function minimax(position, depth, alpha, beta, maximizing) {
    const moves = legalMoves(position);
    const check = inCheck(position);
    if (!moves.length) return check ? (maximizing ? -30000 : 30000) : 0;
    if (depth === 0) return evaluate(position, "b");
    if (position.halfmove >= 100 || insufficientMaterial(position)) return 0;
    if (maximizing) {
      let best = -Infinity;
      for (const move of moves) {
        const next = clonePosition(position); applyMove(next, move);
        best = Math.max(best, minimax(next, depth - 1, alpha, beta, false)); alpha = Math.max(alpha, best);
        if (beta <= alpha) break;
      }
      return best;
    }
    let best = Infinity;
    for (const move of moves) {
      const next = clonePosition(position); applyMove(next, move);
      best = Math.min(best, minimax(next, depth - 1, alpha, beta, true)); beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  function renderBoard(position = game) {
    const board = $("#chessboard"), selected = game.selected;
    const focusedSquare = document.activeElement?.closest?.(".square");
    const focusIndex = focusedSquare ? Number(focusedSquare.dataset.square) : selected ?? 60;
    board.parentElement.querySelector(".paused-overlay")?.remove();
    board.replaceChildren();
    const rows = game.flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
    const cols = game.flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
    const last = game.reviewIndex === null && game.history.length ? game.history[game.history.length - 1].move : null;
    const checkedKing = inCheck(position) ? kingSquare(position, position.turn) : -1;
    for (const y of rows) for (const x of cols) {
      const index = y * 8 + x, piece = position.board[index], square = document.createElement("button");
      square.type = "button"; square.className = `square ${(x + y) % 2 ? "dark" : "light"}`;
      square.dataset.square = index; square.setAttribute("role", "gridcell");
      square.setAttribute("aria-label", `${squareName(index)}${piece ? ` ${piece.color === "w" ? "white" : "black"} ${piece.type === "n" ? "knight" : ({ k:"king",q:"queen",r:"rook",b:"bishop",p:"pawn" }[piece.type])}` : ""}`);
      square.tabIndex = index === focusIndex ? 0 : -1;
      if (selected === index && game.reviewIndex === null) square.classList.add("selected");
      if (last && (index === last.from || index === last.to)) square.classList.add("last-move");
      if (index === checkedKing) square.classList.add("check-square");
      const legal = game.reviewIndex === null && game.selectable.find(m => m.to === index);
      if (legal) square.classList.add("legal");
      if (piece) {
        const span = document.createElement("span");
        span.className = `piece ${piece.color === "w" ? "white" : "black"}`;
        span.textContent = icons[piece.color][piece.type];
        span.setAttribute("aria-hidden", "true");
        square.append(span);
      } else if (legal) {
        const dot = document.createElement("span"); dot.className = "move-dot"; square.append(dot);
      }
      board.append(square);
    }
    if (focusedSquare) board.querySelector(`[data-square="${focusIndex}"]`)?.focus({ preventScroll: true });
    if (game.paused && game.reviewIndex === null) {
      const overlay = document.createElement("div"); overlay.className = "paused-overlay"; overlay.textContent = "PAUSED";
      board.parentElement.append(overlay);
    }
    const labels = $("#rank-labels"), files = $("#file-labels");
    labels.replaceChildren(); files.replaceChildren();
    (game.flipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1]).forEach(n => { const el = document.createElement("span"); el.textContent = n; labels.append(el); });
    (game.flipped ? [..."hgfedcba"] : [..."abcdefgh"]).forEach(n => { const el = document.createElement("span"); el.textContent = n; files.append(el); });
  }
  function renderMoveList() {
    const list = $("#move-list"); list.replaceChildren();
    if (!game.history.length) {
      const empty = document.createElement("div"); empty.className = "empty-moves";
      empty.innerHTML = "<span>✦</span><strong>The board is yours.</strong><small>Make a move to begin your story.</small>";
      list.append(empty);
    } else {
      for (let i = 0; i < game.history.length; i += 2) {
        const row = document.createElement("div"); row.className = "move-row";
        const number = document.createElement("span"); number.className = "move-number"; number.textContent = `${i / 2 + 1}.`; row.append(number);
        for (let j = i; j < Math.min(i + 2, game.history.length); j++) {
          const entry = document.createElement("span"); entry.className = "move-entry";
          entry.dataset.review = j + 1;
          if (game.reviewIndex === j + 1) entry.classList.add("current");
          const san = document.createElement("span"); san.className = "move-san";
          san.textContent = game.history[j].san;
          const quality = document.createElement("span");
          quality.className = `quality-label quality-${game.history[j].quality.name.toLowerCase()}`;
          quality.textContent = game.history[j].quality.name.toUpperCase();
          quality.title = `${game.history[j].quality.name} · local estimate, ${game.history[j].quality.loss} centipawns below the top move`;
          quality.setAttribute("aria-label", `${game.history[j].quality.name} move`);
          entry.append(san, quality); row.append(entry);
        }
        list.append(row);
      }
      list.scrollTop = list.scrollHeight;
    }
    $("#history-count").textContent = String(game.history.length);
    $("#move-count-label").textContent = `MOVE ${String(Math.floor(game.history.length / 2) + 1).padStart(2, "0")}`;
    $("#undo-button").disabled = game.history.length === 0;
    $("#redo-button").disabled = game.future.length === 0;
    $("#undo-button").style.opacity = $("#undo-button").disabled ? ".4" : "1";
    $("#redo-button").style.opacity = $("#redo-button").disabled ? ".4" : "1";
  }
  function renderPlayers() {
    $("#white-player-name").textContent = game.names.w;
    $("#black-player-name").textContent = playerName("b");
    $("#white-player-caption").classList.toggle("active-turn", game.turn === "w" && !game.ended);
    $("#black-player-caption").classList.toggle("active-turn", game.turn === "b" && !game.ended);
    $("#white-player-caption").textContent = game.turn === "w" && !game.ended ? "WHITE · TO PLAY" : "WHITE";
    $("#black-player-caption").textContent = game.turn === "b" && !game.ended ? "BLACK · TO PLAY" : "BLACK";
    const captured = { w: [], b: [] };
    for (const item of game.history) if (item.capture) captured[item.move.movedPiece.color].push(item.capture);
    for (const color of ["w", "b"]) {
      const target = $(`#${color === "w" ? "white" : "black"}-captured`); target.replaceChildren();
      for (const piece of captured[color]) {
        const span = document.createElement("span"); span.className = `captured-piece ${piece.color === "w" ? "lost" : "won"}`;
        span.textContent = icons[piece.color][piece.type]; span.title = `${piece.color === "w" ? "White" : "Black"} ${piece.type}`; target.append(span);
      }
    }
    $("#turn-label").textContent = game.ended ? "GAME COMPLETE" : `${game.turn === "w" ? "WHITE" : "BLACK"} TO MOVE`;
    $("#check-banner").classList.toggle("hidden", !inCheck(game) || game.ended);
    $("#game-status-mini").innerHTML = `${game.ended ? "COMPLETE" : game.paused ? "PAUSED" : inCheck(game) ? "CHECK" : "IN PLAY"} <i></i>`;
    $("#pause-button").innerHTML = game.paused ? "▶ <span>RESUME</span>" : "Ⅱ <span>PAUSE</span>";
    for (const color of ["w", "b"]) {
      const el = $(`#${color === "w" ? "white" : "black"}-clock`);
      el.textContent = game.baseTime ? formatTime(game.clocks[color]) : "--:--";
      el.classList.toggle("active", game.baseTime > 0 && game.turn === color && !game.paused && !game.ended);
      el.classList.toggle("low", game.baseTime > 0 && game.clocks[color] <= 20);
    }
    $("#turn-banner").classList.toggle("hidden", game.ended);
  }
  function renderReview() {
    $("#review-position").textContent = reviewPosition === 0 ? "START" : `${Math.ceil(reviewPosition / 2)} · ${reviewPosition % 2 ? "WHITE" : "BLACK"}`;
    const empty = $(".review-empty"); if (empty) empty.classList.toggle("hidden", game.history.length > 0);
    const controls = $(".review-controls"); controls.classList.toggle("hidden", game.history.length === 0);
  }
  function renderAll() {
    document.body.classList.toggle("effects-off", !settings.effects);
    document.body.classList.toggle("theme-violet", settings.theme === "violet");
    document.body.classList.toggle("theme-classic", settings.theme === "classic");
    document.body.dataset.pieceStyle = settings.pieceStyle;
    document.body.classList.toggle("high-contrast", settings.highContrast);
    document.body.classList.toggle("reduced-motion", settings.reducedMotion);
    renderBoard(game.reviewIndex === null ? game : positionAt(game.reviewIndex));
    renderMoveList(); renderPlayers(); renderReview();
    $("#board-hint").textContent = game.paused ? "GAME PAUSED" : game.reviewIndex !== null ? "REVIEWING POSITION" : game.selected !== null ? "CHOOSE A HIGHLIGHTED SQUARE" : "SELECT A PIECE TO SEE ITS MOVES";
  }
  function positionAt(index) {
    if (index <= 0) return clonePosition(initialPosition);
    return clonePosition(game.history[Math.min(index, game.history.length) - 1].after);
  }
  function formatTime(seconds) { return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`; }
  function playerName(color) { return game.mode === "ai" && color === "b" ? "Neom" : game.names[color]; }
  function setStatus(text) { $("#game-status-mini").innerHTML = `${text} <i></i>`; }
  function toggleTab(tab) {
    $$(".side-tab").forEach(button => button.classList.toggle("active", button.dataset.tab === tab));
    $("#moves-panel").classList.toggle("hidden", tab !== "moves");
    $("#review-panel").classList.toggle("hidden", tab !== "review");
    if (tab === "review") { reviewPosition = game.reviewIndex ?? game.history.length; renderReview(); }
  }

  function handleSquareClick(index) {
    if (game.ended || game.paused || game.reviewIndex !== null || (game.mode === "ai" && game.turn === "b")) return;
    const piece = game.board[index], currentMoves = legalMoves(game);
    if (game.selected !== null) {
      const candidate = game.selectable.find(m => m.to === index);
      if (candidate) {
        if (game.board[game.selected]?.type === "p" && (rankOf(index) === 0 || rankOf(index) === 7)) {
          openPromotion(game.board[game.selected].color).then(type => { if (type) recordMove(candidate, type); });
        } else recordMove(candidate);
        return;
      }
    }
    if (piece && piece.color === game.turn) {
      game.selected = index; game.selectable = currentMoves.filter(m => m.from === index);
      playSound("select"); renderAll();
    } else {
      game.selected = null; game.selectable = []; renderAll();
    }
  }
  function undoMove() {
    if (!game.history.length) return;
    clearTimeout(game.aiTimer); game.aiTimer = null;
    const last = game.history.at(-1);
    if (game.mode === "ai" && last.move.movedPiece.color === "b" && game.history.length >= 2) {
      const ai = game.history.pop(), human = game.history.pop();
      game.future.unshift(ai); game.future.unshift(human);
      Object.assign(game, clonePosition(human.before));
    } else {
      const record = game.history.pop();
      game.future.unshift(record); Object.assign(game, clonePosition(record.before));
    }
    game.selected = null; game.selectable = []; game.reviewIndex = null; game.ended = false;
    rebuildRepetition(); playSound("undo"); renderAll();
  }
  function redoMove() {
    const applyRedo = () => {
      const record = game.future.shift(); if (!record) return;
      Object.assign(game, clonePosition(record.after)); game.history.push(record);
      const key = positionKey(game); game.repetition.set(key, (game.repetition.get(key) || 0) + 1);
    };
    applyRedo();
    if (game.mode === "ai" && game.turn === "b" && game.future[0]?.move.movedPiece.color === "b") {
      applyRedo();
    }
    game.selected = null; game.reviewIndex = null;
    const result = getResult(game); renderAll(); playSound("move");
    if (result) finishGame(result);
  }
  function rebuildRepetition() {
    game.repetition = new Map([[positionKey(initialPosition), 1]]);
    for (const record of game.history) {
      const key = positionKey(record.after); game.repetition.set(key, (game.repetition.get(key) || 0) + 1);
    }
  }
  function setReview(index) {
    reviewPosition = Math.max(0, Math.min(game.history.length, index));
    game.reviewIndex = reviewPosition === game.history.length ? null : reviewPosition;
    if (reviewPosition === 0) game.reviewIndex = 0;
    renderAll();
  }

  function beginGame(event) {
    event?.preventDefault();
    game.names.w = $("#white-name").value.trim() || "White";
    game.names.b = $("#black-name").value.trim() || "Black";
    game.mode = $("#play-mode").value; game.aiLevel = settings.botLevel = $("#ai-level").value;
    if (timeChoice === "custom") {
      settings.gameTimeMinutes = Math.max(1, Math.min(180, Number($("#custom-minutes").value) || settings.gameTimeMinutes));
    }
    game.baseTime = timeChoice === "custom" ? settings.gameTimeMinutes * 60 : Number(timeChoice);
    game.clocks = { w: game.baseTime, b: game.baseTime };
    Object.assign(game, clonePosition(initialPosition));
    game.history = []; game.future = []; game.repetition = new Map([[positionKey(game), 1]]);
    game.selected = null; game.selectable = []; game.reviewIndex = null;
    game.flipped = false; game.paused = false; game.ended = false; game.lastTick = Date.now();
    settings.theme = $("#setup-theme").value;
    persist();
    $("#setup-screen").classList.add("hidden"); $("#game-screen").classList.remove("hidden");
    $("#game-mode-label").textContent = game.mode === "ai" ? `VS NEOM · ${game.aiLevel.toUpperCase()}` : "LOCAL TABLE";
    renderAll(); playSound("new"); startClock();
    if (settings.music) playMusic();
  }
  function startClock() {
    clearInterval(game.timer); game.lastTick = Date.now();
    game.timer = setInterval(() => {
      if (syncClock()) renderPlayers();
    }, 200);
  }
  function syncClock() {
    const now = Date.now(), delta = (now - game.lastTick) / 1000;
    game.lastTick = now;
    if (!game.baseTime || game.paused || game.ended) return true;
    game.clocks[game.turn] = Math.max(0, game.clocks[game.turn] - delta);
    if (game.clocks[game.turn] <= 0) {
      finishGame({ type: "timeout", winner: other(game.turn) });
      return false;
    }
    return true;
  }
  function finishGame(result) {
    if (game.ended) return;
    game.ended = true; game.selected = null; game.selectable = []; renderAll();
    playSound(result.winner ? "checkmate" : "draw");
    const title = result.winner ? `${playerName(result.winner)} wins` : result.type === "checkmate" ? "Checkmate" : "A draw";
    const details = {
      checkmate: "The king has nowhere left to go. A decisive finish.",
      stalemate: "No legal moves remain, and the king is not in check.",
      insufficient: "There isn’t enough material left to force checkmate.",
      fifty: "The fifty-move rule has been reached without a pawn move or capture.",
      repetition: "The same position appeared three times. The game is drawn.",
      timeout: `${playerName(other(result.winner))}'s clock ran out.`
    }[result.type] || "The game is complete.";
    openModal(`<div class="modal-kicker">GAME COMPLETE</div><div class="result-icon">${result.winner ? "♔" : "◇"}</div><h2>${escapeHtml(title)}</h2><p>${details}</p><div class="result-detail">${game.history.length ? `${game.history.length} half-moves played` : "A fresh board awaits."}</div>`,
      [{ label: "Review game", action: "review", secondary: true }, { label: "New game", action: "new", primary: true }], "wide");
  }
  function escapeHtml(text) { return String(text).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }

  function openModal(content, actions = [{ label: "Close", action: "close", secondary: true }], size = "") {
    const root = $("#modal-root");
    root.innerHTML = `<div class="modal-backdrop" role="presentation"><section class="modal ${size}" role="dialog" aria-modal="true">${content}<div class="modal-actions">${actions.map(a => `<button class="${a.primary ? "primary-button" : a.danger ? "danger-button" : "secondary-button"}" data-action="${a.action}">${a.label}</button>`).join("")}</div></section></div>`;
    return new Promise(resolve => {
      modalResolve = resolve;
      root.querySelectorAll("[data-action]").forEach(button => button.addEventListener("click", () => {
        const action = button.dataset.action; root.replaceChildren(); modalResolve = null; resolve(action);
        if (action === "review") { game.ended = true; toggleTab("review"); setReview(game.history.length); }
        if (action === "new") confirmNewGame();
        if (action === "continue") { game.paused = false; startClock(); renderAll(); }
        if (action === "confirm-resign") finishGame({ type: "resignation", winner: other(game.turn) });
      }));
      root.querySelector(".modal-backdrop").addEventListener("click", e => {
        if (e.target.classList.contains("modal-backdrop")) { root.replaceChildren(); resolve("close"); }
      });
    });
  }
  function confirmNewGame() {
    openModal('<div class="modal-kicker">RESET THE BOARD</div><h2>Start a new game?</h2><p>The current game and move history will be cleared.</p>',
      [{ label: "Keep playing", action: "close", secondary: true }, { label: "Start over", action: "new-confirm", danger: true }]).then(action => {
        if (action === "new-confirm") {
          game.ended = false; $("#game-screen").classList.add("hidden"); $("#setup-screen").classList.remove("hidden");
          $("#white-name").value = game.names.w; $("#black-name").value = game.names.b;
          $("#play-mode").value = game.mode; $("#play-mode").dispatchEvent(new Event("change"));
          $("#ai-level").value = game.aiLevel; $("#setup-theme").value = settings.theme;
        }
      });
  }
  function openPromotion(color) {
    const root = $("#modal-root");
    root.innerHTML = `<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true"><div class="modal-kicker">A NEW FORM</div><h2>Promote your pawn</h2><p>Choose the piece your pawn will become.</p><div class="promotion-options">${["q","r","b","n"].map(type => `<button class="promotion-choice" data-promotion="${type}" aria-label="Promote to ${type}">${icons[color][type]}</button>`).join("")}</div></section></div>`;
    return new Promise(resolve => {
      const finish = value => { root.replaceChildren(); resolve(value); };
      root.querySelectorAll("[data-promotion]").forEach(button => button.addEventListener("click", () => finish(button.dataset.promotion)));
      root.querySelector(".modal-backdrop").addEventListener("click", e => {
        if (e.target.classList.contains("modal-backdrop")) finish(null);
      });
      root.querySelector(".modal").addEventListener("keydown", e => { if (e.key === "Escape") finish(null); });
    });
  }
  function openSettings() {
    openModal(`<div class="modal-kicker">YOUR EXPERIENCE</div><h2>Preferences</h2>
      <div class="settings-grid">
        <section class="settings-panel" aria-labelledby="music-panel-title">
          <h3 id="music-panel-title">♫ MUSIC</h3>
          ${settingSwitch("music", "Background music", "Toggle anytime with the ♫ button in the header", settings.music)}
          <div class="setting-row"><div>Music volume</div><div class="setting-control"><input id="music-volume" type="range" min="0" max="100" value="${settings.musicVolume}" aria-label="Music volume"></div></div>
          <div class="setting-row"><div>Playlist<small>Three originals, shared tracks, or local files</small><label class="music-upload-label" for="music-upload">＋ ADD MUSIC FILES</label></div><div class="setting-control"><select id="music-track-select" aria-label="Select background music">${musicTrackOptionsHtml()}</select><span id="music-name" class="music-name" aria-live="polite">${escapeHtml(musicStatusText())}</span></div></div>
          <button type="button" class="music-library-open" id="settings-community-music">COMMUNITY MUSIC · UPLOAD &amp; REVIEW</button>
        </section>
        <section class="settings-panel" aria-labelledby="bot-panel-title">
          <h3 id="bot-panel-title">♟ CHESS BOT</h3>
          <div class="setting-row"><div>Bot mastery<small>Applies now and to future bot games</small></div><div class="setting-control"><select id="bot-mastery" aria-label="Bot mastery"><option value="easy">Beginner</option><option value="medium">Club</option><option value="hard">Expert</option></select></div></div>
          <div class="setting-row"><div>Bot reply speed<small>How quickly Neom makes its move</small></div><div class="setting-control"><select id="bot-pace" aria-label="Bot reply speed"><option value="120">Fast</option><option value="320">Quick</option><option value="700">Thoughtful</option><option value="1200">Relaxed</option></select></div></div>
          <div class="setting-row"><div>Game clock<small>Applies to the next game</small></div><div class="setting-control"><select id="game-time-choice" aria-label="Next game clock"><option value="0">Untimed</option><option value="300">5 minutes</option><option value="600">10 minutes</option><option value="1800">30 minutes</option><option value="custom">Custom</option></select><div class="settings-custom-time hidden" id="settings-custom-time"><input id="settings-custom-minutes" type="number" min="1" max="180" value="${settings.gameTimeMinutes}" aria-label="Custom minutes per player"><span>min / player</span></div></div></div>
        </section>
        <section class="settings-panel" aria-labelledby="experience-panel-title">
          <h3 id="experience-panel-title">✦ EXPERIENCE</h3>
          ${settingSwitch("effects", "Move effects", "Destination glow, trails and particles", settings.effects)}
          <div class="setting-row"><div>Effects intensity<small>Control the visual energy</small></div><div class="setting-control"><input id="effects-intensity" type="range" min="0" max="100" value="${settings.effectsIntensity}" aria-label="Effects intensity"></div></div>
          ${settingSwitch("sounds", "Sound effects", "Generated locally in your browser", settings.sounds)}
          <div class="setting-row"><div>Effects volume</div><div class="setting-control"><input id="sound-volume" type="range" min="0" max="100" value="${settings.soundVolume}" aria-label="Effects volume"></div></div>
          <div class="setting-row"><div>Theme</div><div class="setting-control"><select id="theme-setting" aria-label="Theme"><option value="aurora">Aurora</option><option value="violet">Violet</option><option value="classic">Ivory</option></select></div></div>
          <div class="setting-row"><div>Chess piece style<small>Change the look, not the rules</small></div><div class="setting-control"><select id="piece-style-setting" aria-label="Chess piece style"><option value="classic">Classic</option><option value="neon">Neon glow</option><option value="silver">Silver</option><option value="gold">Gold</option></select></div></div>
          <div class="setting-row"><div>High contrast<small>Stronger square contrast</small></div><input class="toggle" type="checkbox" data-setting="highContrast" ${settings.highContrast ? "checked" : ""}></div>
          <div class="setting-row"><div>Reduced motion<small>Limit animated transitions</small></div><input class="toggle" type="checkbox" data-setting="reducedMotion" ${settings.reducedMotion ? "checked" : ""}></div>
        </section>
      </div>`,
      [{ label: "Done", action: "close", primary: true }], "wide").then(() => persist());
    const root = $("#modal-root");
    $("#theme-setting").value = settings.theme;
    $("#piece-style-setting").value = settings.pieceStyle;
    $("#bot-mastery").value = game.aiLevel;
    $("#bot-pace").value = String(settings.botDelay);
    $("#game-time-choice").value = String(timeChoice);
    $("#settings-custom-time").classList.toggle("hidden", timeChoice !== "custom");
    syncMusicTrackSelectors();
    $$("[data-setting]", root).forEach(input => input.addEventListener("change", () => {
      settings[input.dataset.setting] = input.checked; persist(); renderAll();
      if (input.dataset.setting === "music") {
        settings.musicPreferenceSet = true;
        persist(); syncMusicToggle();
        if (settings.music) playMusic(); else stopMusic();
      }
    }));
    $("#effects-intensity").addEventListener("input", e => { settings.effectsIntensity = Number(e.target.value); persist(); });
    $("#sound-volume").addEventListener("input", e => { settings.soundVolume = Number(e.target.value); persist(); });
    $("#music-volume").addEventListener("input", e => { settings.musicVolume = Number(e.target.value); setMusicVolume(settings.musicVolume); persist(); });
    $("#theme-setting").addEventListener("change", e => { settings.theme = e.target.value; persist(); renderAll(); });
    $("#piece-style-setting").addEventListener("change", e => {
      settings.pieceStyle = e.target.value; $("#setup-piece-style").value = settings.pieceStyle; persist(); renderAll();
    });
    $("#music-track-select").addEventListener("change", e => setMusicTrack(Number(e.target.value)));
    $("#settings-community-music").addEventListener("click", openMusicLibrary);
    $("#bot-mastery").addEventListener("change", e => {
      game.aiLevel = settings.botLevel = e.target.value;
      $("#ai-level").value = game.aiLevel;
      if (game.mode === "ai") $("#game-mode-label").textContent = `VS NEOM · ${game.aiLevel.toUpperCase()}`;
      persist();
    });
    $("#bot-pace").addEventListener("change", e => {
      settings.botDelay = Number(e.target.value); persist(); scheduleAiMove();
    });
    $("#game-time-choice").addEventListener("change", e => {
      applyTimeChoice(e.target.value);
      $("#settings-custom-time").classList.toggle("hidden", timeChoice !== "custom");
    });
    $("#settings-custom-minutes").addEventListener("change", e => {
      settings.gameTimeMinutes = Math.max(1, Math.min(180, Number(e.target.value) || 15));
      e.target.value = String(settings.gameTimeMinutes);
      $("#custom-minutes").value = e.target.value;
      persist();
    });
    $(".modal").addEventListener("keydown", e => { if (e.key === "Escape") $("#modal-root").replaceChildren(); });
  }
  function settingSwitch(key, title, description, checked) {
    return `<div class="setting-row"><div>${title}<small>${description}</small></div><input class="toggle" type="checkbox" data-setting="${key}" ${checked ? "checked" : ""}></div>`;
  }
  function musicTrackOptionsHtml() {
    return ["-2", "-3", "-4", "-1"].map(id =>
      `<option value="${id}">${escapeHtml(musicPresets[id].name)}</option>`
    ).join("") + game.musicTracks.map((track, index) =>
      `<option value="${index}">${escapeHtml(track.name)}</option>`
    ).join("") + game.sharedMusicTracks.map((track, index) =>
      `<option value="${2000 + index}">${escapeHtml(track.title)} · community</option>`
    ).join("");
  }
  function openMusicLibrary() {
    openModal(`<div class="modal-kicker">COMMUNITY MUSIC</div><h2>Share cleared tracks</h2>
      <p>Tracks stay private during review. Only submit music you own or have explicit permission to make publicly available. Approved tracks are playable by visitors, who may be able to copy the audio.</p>
      <div id="music-library-notice" class="music-library-notice" role="status" aria-live="polite">Connecting to the library…</div>
      <a class="music-setup-link" href="https://github.com/javaworker888-design/neom-chess/blob/main/SUPABASE_SETUP.md" target="_blank" rel="noopener noreferrer">One-time setup guide ↗</a>
      <a class="music-setup-link hidden" id="music-admin-link" href="admin/">Owner console ↗</a>
      <p class="music-library-notice hidden" id="music-site-announcement"></p>
      <section id="music-auth-panel" class="music-library-section">
        <h3>Sign in to contribute</h3>
        <label class="music-form-field">EMAIL<input id="music-auth-email" type="email" autocomplete="email" required></label>
        <label class="music-form-field">PASSWORD<input id="music-auth-password" type="password" autocomplete="current-password" minlength="8" required></label>
        <div class="music-library-actions"><button type="button" class="secondary-button" id="music-sign-in">Sign in</button><button type="button" class="secondary-button" id="music-sign-up">Create account</button></div>
      </section>
      <section id="music-account-panel" class="music-library-section hidden">
        <div class="music-account-row"><span id="music-account-label"></span><button type="button" class="secondary-button" id="music-sign-out">Sign out</button></div>
        <form id="community-track-form" class="hidden">
          <h3>Submit a track for review</h3>
          <label class="music-form-field">TRACK TITLE<input name="title" maxlength="100" required></label>
          <label class="music-form-field">ARTIST / CREATOR<input name="artist" maxlength="100"></label>
          <label class="music-form-field">YOUR FIRST INITIAL<input name="initial" maxlength="1" minlength="1" autocomplete="off" required></label>
          <label class="music-form-field">LICENSE TYPE<select name="licenseName" required><option value="">Choose license or permission</option><option>Original — I own the recording and composition</option><option>Creative Commons license</option><option>Written permission from the rights holder</option><option>Other explicit redistribution license</option></select></label>
          <label class="music-form-field">LICENSE / PERMISSION REFERENCE<textarea name="licenseReference" minlength="12" maxlength="1000" required placeholder="Link to the license or describe written permission for public streaming"></textarea></label>
          <p class="music-library-muted">A YouTube or streaming-page link alone is not permission to re-upload or stream music here.</p>
          <label class="music-form-field">AUDIO FILE · MAX 20 MB<input name="audioFile" type="file" accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm,audio/aac,audio/flac" required></label>
          <label class="music-rights-check"><input name="rightsConfirmed" type="checkbox" required><span>I have rights to make this exact recording and its underlying composition available for public streaming, and the details above are accurate.</span></label>
          <button type="submit" class="primary-button">Submit for admin review</button>
        </form>
        <p id="music-submission-help" class="music-library-muted hidden">Uploads stay private until a moderator checks the license and approves them.</p>
      </section>
      <section class="music-library-section"><h3>Approved community tracks</h3><div id="music-library-approved" class="music-track-list"></div></section>
      <section id="music-my-submissions" class="music-library-section hidden"><h3>Your pending submissions</h3><div id="music-library-mine" class="music-track-list"></div></section>
      <section id="music-admin-review" class="music-library-section hidden"><h3>Admin review queue</h3><p class="music-library-muted">Verify the rights and license reference before approving. Remove submissions that cannot be verified.</p><div id="music-library-review" class="music-track-list"></div></section>`,
      [{ label: "Done", action: "close", primary: true }], "wide");
    const root = $("#modal-root .modal");
    $("#music-sign-in").addEventListener("click", () => authenticateMusicContributor("sign-in", root));
    $("#music-sign-up").addEventListener("click", () => authenticateMusicContributor("sign-up", root));
    $("#music-sign-out").addEventListener("click", async () => {
      const { error } = await musicLibrary.client.auth.signOut();
      if (error) setMusicLibraryNotice(root, error.message, true);
      else await refreshMusicLibrary(root, "Signed out.");
    });
    $("#community-track-form").addEventListener("submit", event => submitCommunityTrack(event, root));
    root.addEventListener("click", event => {
      const play = event.target.closest("[data-community-play]");
      if (play) {
        const index = game.sharedMusicTracks.findIndex(track => track.id === play.dataset.communityPlay);
        if (index >= 0) {
          setMusicTrack(2000 + index);
          $("#modal-root [data-action='close']")?.click();
        }
        return;
      }
      const approve = event.target.closest("[data-community-approve]");
      if (approve) reviewCommunityTrack(approve.dataset.communityApprove, "approve", root);
      const remove = event.target.closest("[data-community-remove]");
      if (remove) reviewCommunityTrack(remove.dataset.communityRemove, "remove", root);
    });
    refreshMusicLibrary(root);
  }
  function setMusicLibraryNotice(root, message, isError = false) {
    const notice = $("#music-library-notice", root);
    if (!notice) return;
    notice.textContent = message;
    notice.classList.toggle("error", isError);
  }
  async function initializeMusicLibrary() {
    const config = window.NEOM_SUPABASE_CONFIG;
    if (!config?.url || !config?.publishableKey || !window.supabase?.createClient) return;
    musicLibrary.client = window.supabase.createClient(config.url, config.publishableKey);
    musicLibrary.client.auth.onAuthStateChange((_event, session) => {
      musicLibrary.user = session?.user || null;
      refreshMusicLibrary($("#modal-root .modal"));
    });
    await refreshMusicLibrary();
  }
  async function authenticateMusicContributor(action, root) {
    if (!musicLibrary.client) {
      setMusicLibraryNotice(root, "Community music is not configured yet.", true);
      return;
    }
    const email = $("#music-auth-email", root).value.trim();
    const password = $("#music-auth-password", root).value;
    if (!email || password.length < 8) {
      setMusicLibraryNotice(root, "Enter a valid email and a password of at least 8 characters.", true);
      return;
    }
    setMusicLibraryNotice(root, action === "sign-up" ? "Creating account…" : "Signing in…");
    const result = action === "sign-up"
      ? await musicLibrary.client.auth.signUp({
        email, password, options: { emailRedirectTo: "https://javaworker888-design.github.io/neom-chess/" }
      })
      : await musicLibrary.client.auth.signInWithPassword({ email, password });
    if (result.error) {
      setMusicLibraryNotice(root, result.error.message, true);
      return;
    }
    if (action === "sign-up" && !result.data.session) {
      setMusicLibraryNotice(root, "Check your email to confirm your account, then sign in here.");
      return;
    }
    await refreshMusicLibrary(root, action === "sign-up" ? "Account created." : "Signed in.");
  }
  async function refreshMusicLibrary(root = null, noticeMessage = "") {
    if (!musicLibrary.client) {
      setMusicLibraryNotice(root, "Community uploads are not configured. Local music and built-in tracks still work.");
      return;
    }
    if (root?.isConnected) setMusicLibraryNotice(root, "Loading community library…");
    try {
      const { data: sessionData, error: sessionError } = await musicLibrary.client.auth.getSession();
      if (sessionError) throw sessionError;
      musicLibrary.user = sessionData.session?.user || null;
      musicLibrary.isAdmin = false;
      if (musicLibrary.user) {
        const { data: adminResult, error: adminError } = await musicLibrary.client.rpc("is_neom_music_admin");
        if (adminError) throw adminError;
        musicLibrary.isAdmin = adminResult === true;
      }
      const { data: approvedData, error: approvedError } = await musicLibrary.client.from("neom_approved_music_tracks")
        .select("id,title,artist,contributor_initial,license_name,license_reference,storage_path,created_at")
        .order("created_at", { ascending: false }).limit(100);
      if (approvedError) throw approvedError;
      const { data: settingsData, error: settingsError } = await musicLibrary.client
        .from("neom_public_site_settings").select("uploads_enabled,announcement").eq("id", 1).single();
      if (settingsError) throw settingsError;
      musicLibrary.siteSettings = settingsData;
      let privateTracks = [];
      if (musicLibrary.user) {
        let query = musicLibrary.client.from("neom_music_tracks")
          .select("id,title,artist,contributor_initial,license_name,license_reference,storage_path,uploader_id,status,created_at")
          .order("created_at", { ascending: false }).limit(100);
        if (!musicLibrary.isAdmin) query = query.eq("uploader_id", musicLibrary.user.id).eq("status", "pending");
        const { data, error } = await query;
        if (error) throw error;
        privateTracks = data || [];
      }
      const rows = musicLibrary.isAdmin
        ? privateTracks
        : [...(approvedData || []).map(track => ({ ...track, status: "approved" })), ...privateTracks];
      const tracks = await Promise.all(rows.map(async track => {
        if (track.status !== "approved" && !musicLibrary.isAdmin) return { ...track, signedUrl: "" };
        const { data: signed, error: signedError } = await musicLibrary.client.storage
          .from("neom-music").createSignedUrl(track.storage_path, 3600);
        return { ...track, signedUrl: signedError ? "" : signed.signedUrl };
      }));
      musicLibrary.tracks = tracks;
      game.sharedMusicTracks = tracks.filter(track => track.status === "approved" && track.signedUrl);
      syncMusicTrackSelectors();
      if (root?.isConnected) renderMusicLibrary(root, noticeMessage || "Library is up to date.");
    } catch (error) {
      if (root?.isConnected) {
        const message = error.message?.includes("neom_music_tracks")
          || error.message?.includes("neom_approved_music_tracks")
          || error.message?.includes("neom_site_settings")
          || error.message?.includes("neom_public_site_settings")
          || error.message?.includes("schema cache")
          ? "Database setup is still needed. Run supabase/music-library.sql in your Supabase SQL Editor."
          : `Could not load the shared library: ${error.message || "Unknown error"}`;
        renderMusicLibrary(root, message, true);
      }
    }
  }
  function renderMusicLibrary(root, noticeMessage, isError = false) {
    const isSignedIn = Boolean(musicLibrary.user);
    $("#music-auth-panel", root).classList.toggle("hidden", isSignedIn);
    $("#music-account-panel", root).classList.toggle("hidden", !isSignedIn);
    $("#music-account-label", root).textContent = isSignedIn ? `Signed in · ${musicLibrary.user.email}` : "";
    $("#community-track-form", root).classList.toggle("hidden", !isSignedIn);
    $("#music-submission-help", root).classList.toggle("hidden", !isSignedIn);
    $("#music-admin-review", root).classList.toggle("hidden", !musicLibrary.isAdmin);
    $("#music-admin-link", root).classList.toggle("hidden", !musicLibrary.isAdmin);
    const announcement = $("#music-site-announcement", root);
    announcement.textContent = musicLibrary.siteSettings.announcement || "";
    announcement.classList.toggle("hidden", !announcement.textContent);
    const submitButton = $("#community-track-form [type='submit']", root);
    submitButton.disabled = !musicLibrary.siteSettings.uploads_enabled;
    submitButton.title = musicLibrary.siteSettings.uploads_enabled ? "" : "New submissions are temporarily paused.";
    if (!musicLibrary.siteSettings.uploads_enabled) {
      submitButton.textContent = "Submissions are paused";
    } else {
      submitButton.textContent = "Submit for admin review";
    }
    setMusicLibraryNotice(root, noticeMessage, isError);
    const approved = musicLibrary.tracks.filter(track => track.status === "approved");
    const approvedList = $("#music-library-approved", root);
    approvedList.innerHTML = approved.length ? approved.map(track =>
      `<article class="music-track-row"><div><b>${escapeHtml(track.title)}</b><small>${escapeHtml(track.artist || "Independent creator")} · ${escapeHtml(track.license_name)} · added by ${escapeHtml(track.contributor_initial)} · ${escapeHtml(formatTrackDate(track.created_at))}</small></div><div class="music-library-actions"><button type="button" class="secondary-button" data-community-play="${escapeHtml(track.id)}" ${track.signedUrl ? "" : "disabled"}>Play</button>${musicLibrary.isAdmin ? `<button type="button" class="danger-button" data-community-remove="${escapeHtml(track.id)}">Remove</button>` : ""}</div></article>`
    ).join("") : '<p class="music-library-muted">No approved community tracks yet.</p>';
    const mine = musicLibrary.user
      ? musicLibrary.tracks.filter(track => track.status === "pending" && track.uploader_id === musicLibrary.user.id)
      : [];
    $("#music-my-submissions", root).classList.toggle("hidden", mine.length === 0);
    $("#music-library-mine", root).innerHTML = mine.map(track =>
      `<article class="music-track-row"><div><b>${escapeHtml(track.title)}</b><small>Pending moderator review · ${escapeHtml(track.license_name)} · ${escapeHtml(formatTrackDate(track.created_at))}</small></div><span class="music-track-pending">PENDING</span></article>`
    ).join("");
    const pending = musicLibrary.isAdmin ? musicLibrary.tracks.filter(track => track.status === "pending") : [];
    $("#music-library-review", root).innerHTML = pending.length ? pending.map(track =>
      `<article class="music-review-row"><div><b>${escapeHtml(track.title)}${track.artist ? ` · ${escapeHtml(track.artist)}` : ""}</b><small>Contributor ${escapeHtml(track.contributor_initial)} · ${escapeHtml(track.license_name)} · ${escapeHtml(formatTrackDate(track.created_at))}</small><small>${escapeHtml(track.license_reference)}</small>${track.signedUrl ? `<audio class="community-preview" controls preload="none" src="${escapeHtml(track.signedUrl)}" aria-label="Preview ${escapeHtml(track.title)}"></audio>` : ""}</div><div class="music-library-actions"><button type="button" class="secondary-button" data-community-approve="${escapeHtml(track.id)}">Approve</button><button type="button" class="danger-button" data-community-remove="${escapeHtml(track.id)}">Remove</button></div></article>`
    ).join("") : '<p class="music-library-muted">No pending submissions.</p>';
  }
  function formatTrackDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "date unavailable" : date.toLocaleDateString();
  }
  async function submitCommunityTrack(event, root) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("audioFile");
    const maxSize = 20 * 1024 * 1024;
    const allowedTypes = ["audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/webm", "audio/aac", "audio/flac"];
    if (!(file instanceof File) || !file.size || file.size > maxSize || !allowedTypes.includes(file.type)) {
      setMusicLibraryNotice(root, "Choose a supported audio file smaller than 20 MB.", true);
      return;
    }
    if (!musicLibrary.user || fields.get("rightsConfirmed") !== "on") {
      setMusicLibraryNotice(root, "Sign in and confirm your public-streaming rights before submitting.", true);
      return;
    }
    if (!musicLibrary.siteSettings.uploads_enabled) {
      setMusicLibraryNotice(root, "New community music submissions are paused by the site owner.", true);
      return;
    }
    const extension = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "audio";
    const storagePath = `${musicLibrary.user.id}/${crypto.randomUUID()}.${extension}`;
    setMusicLibraryNotice(root, "Uploading privately for review…");
    const { error: uploadError } = await musicLibrary.client.storage.from("neom-music")
      .upload(storagePath, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      setMusicLibraryNotice(root, uploadError.message, true);
      return;
    }
    const { error: insertError } = await musicLibrary.client.from("neom_music_tracks").insert({
      title: String(fields.get("title")).trim(),
      artist: String(fields.get("artist") || "").trim(),
      contributor_initial: String(fields.get("initial")).trim().slice(0, 1),
      license_name: String(fields.get("licenseName")).trim(),
      license_reference: String(fields.get("licenseReference")).trim(),
      rights_confirmed: true,
      storage_path: storagePath,
      uploader_id: musicLibrary.user.id,
      status: "pending"
    });
    if (insertError) {
      const { error: cleanupError } = await musicLibrary.client.storage.from("neom-music").remove([storagePath]);
      setMusicLibraryNotice(root, cleanupError
        ? `${insertError.message} Uploaded file cleanup also failed: ${cleanupError.message}`
        : insertError.message, true);
      return;
    }
    form.reset();
    await refreshMusicLibrary(root, "Submitted privately. It will appear to everyone only after admin approval.");
  }
  async function reviewCommunityTrack(trackId, action, root) {
    const track = musicLibrary.tracks.find(item => item.id === trackId);
    if (!track || !musicLibrary.isAdmin || (action === "approve" && track.status !== "pending")) return;
    setMusicLibraryNotice(root, action === "approve" ? "Approving track…" : "Removing track…");
    if (action === "approve") {
      const { error } = await musicLibrary.client.from("neom_music_tracks").update({
        status: "approved", reviewed_at: new Date().toISOString(), reviewed_by: musicLibrary.user.id
      }).eq("id", trackId);
      if (error) {
        setMusicLibraryNotice(root, error.message, true);
        return;
      }
    } else {
      const { error: storageError } = await musicLibrary.client.storage.from("neom-music").remove([track.storage_path]);
      if (storageError) {
        setMusicLibraryNotice(root, storageError.message, true);
        return;
      }
      const { error } = await musicLibrary.client.from("neom_music_tracks").delete().eq("id", trackId);
      if (error) {
        setMusicLibraryNotice(root, `Stored audio was removed, but the record could not be deleted: ${error.message}`, true);
        return;
      }
    }
    await refreshMusicLibrary(root, action === "approve" ? "Track approved and now available to visitors." : "Track and stored audio removed.");
  }
  function openHelp() {
    openModal(`<div class="modal-kicker">THE ESSENTIALS</div><h2>How to play</h2><p>White moves first. Take turns moving one piece; capture your opponent’s king only by delivering checkmate.</p>
      <div class="help-list">
        <div class="help-item"><span class="help-icon">♙</span><span><b>Pawns</b> move forward one square, two from their starting rank, and capture diagonally. Reach the far edge to promote.</span></div>
        <div class="help-item"><span class="help-icon">♘</span><span><b>Knights</b> move in an L-shape and can jump over other pieces.</span></div>
        <div class="help-item"><span class="help-icon">♗</span><span><b>Bishops</b> slide any number of squares diagonally.</span></div>
        <div class="help-item"><span class="help-icon">♖</span><span><b>Rooks</b> slide horizontally or vertically.</span></div>
        <div class="help-item"><span class="help-icon">♕</span><span><b>Queens</b> combine the movement of a rook and bishop.</span></div>
        <div class="help-item"><span class="help-icon">♔</span><span><b>Kings</b> move one square in any direction. Castling is allowed when the path is safe.</span></div>
        <div class="help-item"><span class="help-icon">◇</span><span>Choose a piece to reveal legal moves. You cannot leave your king in check. Use undo, redo or Review to revisit play.</span></div>
      </div>`,
      [{ label: "Got it", action: "close", primary: true }], "wide");
  }

  function playSound(kind) {
    if (!settings.sounds) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!game.audioContext) game.audioContext = new AudioCtx();
      if (game.audioContext.state === "suspended") game.audioContext.resume().catch(() => {});
      const ctx = game.audioContext, now = ctx.currentTime, volume = settings.soundVolume / 100 * .12;
      const patterns = {
        select: [[660,.045,"sine",0]], move: [[390,.055,"sine",0],[280,.045,"triangle",.04]],
        capture: [[240,.1,"triangle",0],[150,.13,"sine",.07]], castle: [[440,.08,"sine",0],[587,.1,"sine",.08]],
        check: [[740,.12,"triangle",0],[530,.15,"sine",.08]], checkmate: [[523,.13,"sine",0],[392,.13,"sine",.14],[261,.28,"triangle",.28]],
        draw: [[415,.12,"sine",0],[311,.18,"triangle",.12]], promotion: [[440,.07,"sine",0],[587,.09,"sine",.07],[784,.14,"sine",.15]],
        new: [[330,.07,"sine",0],[440,.1,"sine",.08]], undo: [[330,.06,"triangle",0],[220,.1,"sine",.05]]
      };
      for (const [frequency, duration, type, delay] of patterns[kind] || patterns.move) {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = type; osc.frequency.setValueAtTime(frequency, now + delay);
        gain.gain.setValueAtTime(.0001, now + delay);
        gain.gain.exponentialRampToValueAtTime(Math.max(.0002, volume), now + delay + .012);
        gain.gain.exponentialRampToValueAtTime(.0001, now + delay + duration);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + delay); osc.stop(now + delay + duration + .02);
      }
    } catch { /* Audio is an enhancement; gameplay never depends on it. */ }
  }
  function playMoveSound(record, result) {
    if (result?.type === "checkmate") playSound("checkmate");
    else if (result) playSound("draw");
    else if (record.special === "promotion") playSound("promotion");
    else if (record.special === "castle") playSound("castle");
    else if (inCheck(game)) playSound("check");
    else if (record.capture) playSound("capture");
    else playSound("move");
  }
  function playMusic() {
    if (!settings.music) return;
    if (!game.musicUrl) {
      $("#background-music").pause();
      const available = startAmbientMusic();
      showMusicStatus(available ? `Playing · ${game.musicName || "original ambient music"}` : "Ambient music unavailable in this browser");
      return;
    }
    stopAmbientMusic();
    const url = game.musicUrl, audio = $("#background-music"); audio.volume = settings.musicVolume / 100;
    audio.play().then(() => {
      if (settings.music && game.musicUrl === url) showMusicStatus(`Playing · ${game.musicName}`);
    }).catch(() => {
      if (settings.music && game.musicUrl === url) {
        const available = startAmbientMusic();
        showMusicStatus(available ? "File unavailable · playing ambient music" : "Custom file and ambient audio unavailable");
      }
    });
  }
  function startAmbientMusic() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      if (!game.audioContext) game.audioContext = new AudioCtx();
      const ctx = game.audioContext;
      if (ctx.state === "suspended") ctx.resume().catch(() => {
        if (settings.music) showMusicStatus("Tap to enable audio playback");
      });
      if (game.musicTimer) return true;
      const preset = musicPresets[String(game.musicIndex)] || musicPresets["-1"];
      const output = ctx.createGain(), filter = ctx.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.value = preset.filter; filter.Q.value = .45;
      output.gain.setValueAtTime(0, ctx.currentTime);
      output.gain.setTargetAtTime(settings.musicVolume / 100 * .32, ctx.currentTime, 1.4);
      output.connect(filter); filter.connect(ctx.destination); game.musicGain = output;
      const chords = preset.chords;
      let chordIndex = 0;
      const playChord = () => {
        const now = ctx.currentTime;
        game.musicNodes.forEach(node => {
          node.gain.gain.cancelScheduledValues(now);
          node.gain.gain.setTargetAtTime(0, now, .45);
          try { node.osc.stop(now + 2.2); } catch { /* It may already be stopping. */ }
        });
        game.musicNodes = chords[chordIndex].map((frequency, index) => {
          const osc = ctx.createOscillator(), gain = ctx.createGain();
          osc.type = index === 0 ? preset.wave : "sine";
          osc.frequency.value = frequency; osc.detune.value = index === 3 ? 3 : 0;
          gain.gain.setValueAtTime(.0001, now);
          gain.gain.setTargetAtTime(.075, now, 1.1);
          osc.connect(gain); gain.connect(output); osc.start(now);
          return { osc, gain };
        });
        chordIndex = (chordIndex + 1) % chords.length;
      };
      playChord();
      game.musicTimer = window.setInterval(playChord, preset.interval);
      return true;
    } catch {
      showMusicStatus("Ambient music is unavailable in this browser");
      return false;
    }
  }
  function stopAmbientMusic() {
    if (game.musicTimer) window.clearInterval(game.musicTimer);
    game.musicTimer = null;
    const ctx = game.audioContext, now = ctx?.currentTime ?? 0;
    game.musicNodes.forEach(node => {
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setTargetAtTime(0, now, .12);
      try { node.osc.stop(now + .6); } catch { /* It may already be stopping. */ }
    });
    game.musicNodes = [];
    if (game.musicGain && ctx) {
      game.musicGain.gain.cancelScheduledValues(now);
      game.musicGain.gain.setTargetAtTime(0, now, .12);
      const output = game.musicGain; game.musicGain = null;
      window.setTimeout(() => { try { output.disconnect(); } catch { /* Already disconnected. */ } }, 900);
    }
  }
  function stopMusic() {
    $("#background-music").pause();
    stopAmbientMusic();
    showMusicStatus(musicStatusText(true));
  }
  function musicStatusText(paused = false) {
    const audio = $("#background-music");
    const playing = Boolean(game.musicTimer || (audio && !audio.paused && !audio.ended));
    const state = paused ? "Paused" : playing ? "Playing" : "Ready";
    return game.musicName
      ? `${state} · ${game.musicName}`
      : settings.music && !paused ? "Playing · original ambient music" : "Original ambient music · ready";
  }
  function showMusicStatus(text) {
    for (const selector of ["#music-name", "#setup-music-status"]) {
      const status = $(selector);
      if (status) status.textContent = text;
    }
  }
  function setMusicTrack(index) {
    index = Number(index);
    if (index < 0 && !musicPresets[String(index)]) index = -2;
    const sharedTrack = index >= 2000 ? game.sharedMusicTracks[index - 2000] : null;
    const track = index >= 2000
      ? sharedTrack
      : index >= 0 ? game.musicTracks[index] : null;
    if (index >= 0 && !track) index = -2;
    stopAmbientMusic();
    game.musicIndex = index;
    game.musicUrl = track?.signedUrl || track?.url || null;
    game.musicName = track?.title || track?.name || musicPresets[String(index)].name;
    if (index < 0) {
      settings.musicTrack = index;
      persist();
    }
    const audio = $("#background-music");
    audio.pause();
    if (game.musicUrl) audio.src = game.musicUrl;
    else { audio.removeAttribute("src"); audio.load(); }
    syncMusicTrackSelectors();
    showMusicStatus(musicStatusText());
    if (settings.music) playMusic();
  }
  function handleMusicUpload(event) {
    const files = [...(event.target.files || [])];
    if (!files.length) return;
    if (files.length > 3) {
      showMusicStatus("Choose 3 files or fewer");
      event.target.value = "";
      return;
    }
    stopMusic();
    game.musicTracks.forEach(track => URL.revokeObjectURL(track.url));
    game.musicTracks = files.map(file => ({ name: file.name, url: URL.createObjectURL(file) }));
    event.target.value = "";
    syncMusicTrackSelectors();
    setMusicTrack(0);
  }
  function setMusicVolume(value) {
    const volume = Number(value) / 100;
    $("#background-music").volume = volume;
    const ctx = game.audioContext;
    if (game.musicGain && ctx) {
      game.musicGain.gain.cancelScheduledValues(ctx.currentTime);
      game.musicGain.gain.setTargetAtTime(volume * .32, ctx.currentTime, .08);
    }
  }
  function syncMusicToggle() {
    const button = $("#music-toggle");
    button.classList.toggle("active", settings.music);
    button.setAttribute("aria-pressed", String(settings.music));
    button.title = settings.music ? "Mute background music" : "Play background music";
    button.setAttribute("aria-label", button.title);
    const setupButton = $("#setup-music-toggle");
    if (setupButton) {
      setupButton.classList.toggle("active", settings.music);
      setupButton.setAttribute("aria-pressed", String(settings.music));
      setupButton.textContent = settings.music ? "♫ MUSIC ON" : "♫ MUSIC OFF";
    }
  }
  function toggleMusic() {
    settings.music = !settings.music;
    settings.musicPreferenceSet = true;
    persist();
    syncMusicToggle();
    if (settings.music) playMusic(); else stopMusic();
  }
  function syncMusicTrackSelectors() {
    for (const selector of ["#setup-music-track", "#music-track-select"]) {
      const select = $(selector);
      if (!select) continue;
      select.replaceChildren();
      for (const id of ["-2", "-3", "-4", "-1"]) {
        select.add(new Option(musicPresets[id].name, id));
      }
      game.musicTracks.forEach((track, index) => select.add(new Option(track.name, String(index))));
      game.sharedMusicTracks.forEach((track, index) =>
        select.add(new Option(`${track.title} · community`, String(2000 + index)))
      );
      select.value = String(game.musicIndex);
    }
  }
  function applyTimeChoice(choice) {
    timeChoice = choice === "custom" ? "custom" : Number(choice);
    settings.gameTimeChoice = timeChoice;
    $$(".time-chip").forEach(button => button.classList.toggle("active", button.dataset.time === String(timeChoice)));
    $("#custom-time").classList.toggle("hidden", timeChoice !== "custom");
    $("#custom-minutes").value = settings.gameTimeMinutes;
    const select = $("#game-time-choice");
    if (select) {
      select.value = String(timeChoice);
      $("#settings-custom-time").classList.toggle("hidden", timeChoice !== "custom");
    }
    persist();
  }
  function scheduleAiMove() {
    clearTimeout(game.aiTimer);
    if (game.ended || game.paused || game.mode !== "ai" || game.turn !== "b") return;
    setStatus("NEOM IS THINKING");
    game.aiTimer = window.setTimeout(makeAiMove, Number(settings.botDelay) || 320);
  }

  function animateMove(record, result) {
    if (!settings.effects || settings.reducedMotion || settings.effectsIntensity === 0) return;
    const from = $("#chessboard").querySelector(`[data-square="${record.move.from}"]`);
    const to = $("#chessboard").querySelector(`[data-square="${record.move.to}"]`);
    if (!to) return;
    to.classList.add("recent-destination");
    if (record.special || result || inCheck(game)) to.classList.add("dramatic-destination");
    const rect = to.getBoundingClientRect();
    if (record.capture) {
      const ghost = document.createElement("span"); ghost.className = "captured-ghost";
      ghost.textContent = icons[record.capture.color][record.capture.type];
      const captureSquare = record.move.enPassant ? record.move.to + (record.move.movedPiece.color === "w" ? 8 : -8) : record.move.to;
      const target = $("#chessboard").querySelector(`[data-square="${captureSquare}"]`), captureRect = target?.getBoundingClientRect() || rect;
      ghost.style.left = `${captureRect.left}px`; ghost.style.top = `${captureRect.top}px`; ghost.style.width = `${captureRect.width}px`; ghost.style.height = `${captureRect.height}px`;
      $("#effects-layer").append(ghost); setTimeout(() => ghost.remove(), 600);
      if (record.capture.type === "q" || record.capture.type === "r") $("#chessboard").classList.add("shake");
      setTimeout(() => $("#chessboard").classList.remove("shake"), 350);
    }
    if (from && to) {
      const piece = document.createElement("span"), start = from.getBoundingClientRect();
      piece.className = `flying-piece ${record.move.movedPiece.color === "w" ? "white" : "black"}`;
      piece.textContent = icons[record.move.movedPiece.color][record.move.promotion || record.move.movedPiece.type];
      piece.style.left = `${start.left}px`; piece.style.top = `${start.top}px`;
      piece.style.width = `${start.width}px`; piece.style.height = `${start.height}px`;
      piece.style.fontSize = getComputedStyle(from.querySelector(".piece") || to).fontSize;
      $("#effects-layer").append(piece);
      if (from.querySelector(".piece")) from.querySelector(".piece").style.opacity = "0";
      to.querySelector(".piece") && (to.querySelector(".piece").style.opacity = "0");
      requestAnimationFrame(() => {
        const dx = rect.left - start.left, dy = rect.top - start.top;
        piece.style.transform = `translate(${dx}px,${dy}px) scale(${1.03 + settings.effectsIntensity / 1000}) rotate(${dx > 0 ? 5 : -5}deg)`;
      });
      setTimeout(() => { piece.remove(); renderBoard(game.reviewIndex === null ? game : positionAt(game.reviewIndex)); }, 370);
    }
    if (settings.effectsIntensity > 25) {
      const count = Math.round((4 + settings.effectsIntensity / 10) * (record.special || result || inCheck(game) ? 1.8 : 1));
      for (let i = 0; i < count; i++) {
        const particle = document.createElement("i"); particle.className = "particle";
        particle.style.left = `${rect.left + rect.width * (.3 + Math.random() * .4)}px`;
        particle.style.top = `${rect.top + rect.height * (.3 + Math.random() * .4)}px`;
        particle.style.setProperty("--dx", `${(Math.random() - .5) * 65}px`);
        particle.style.setProperty("--dy", `${(Math.random() - .5) * 65}px`);
        $("#effects-layer").append(particle); setTimeout(() => particle.remove(), 700);
      }
    }
  }

  $("#setup-form").addEventListener("submit", beginGame);
  $("#setup-piece-style").addEventListener("change", e => {
    settings.pieceStyle = e.target.value; persist(); renderAll();
  });
  $("#setup-music-track").addEventListener("change", e => setMusicTrack(Number(e.target.value)));
  $("#setup-music-toggle").addEventListener("click", toggleMusic);
  $("#setup-community-music").addEventListener("click", openMusicLibrary);
  $("#music-upload").addEventListener("change", handleMusicUpload);
  $$(".time-chip").forEach(button => button.addEventListener("click", () => {
    applyTimeChoice(button.dataset.time);
  }));
  $("#play-mode").addEventListener("change", e => $("#ai-options").classList.toggle("hidden", e.target.value !== "ai"));
  $("#chessboard").addEventListener("click", e => {
    const square = e.target.closest(".square"); if (square) handleSquareClick(Number(square.dataset.square));
  });
  $("#chessboard").addEventListener("keydown", e => {
    const square = e.target.closest(".square"); if (!square) return;
    const i = Number(square.dataset.square), x = fileOf(i), y = rankOf(i);
    const deltas = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
    if (deltas[e.key] !== undefined) {
      e.preventDefault(); const next = i + deltas[e.key];
      if (next >= 0 && next < 64 && !(Math.abs(fileOf(next) - x) > 1)) {
        const target = $(`#chessboard [data-square="${next}"]`); target?.focus();
      }
    }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleSquareClick(i); }
  });
  $("#undo-button").addEventListener("click", undoMove);
  $("#redo-button").addEventListener("click", redoMove);
  $("#flip-button").addEventListener("click", () => { game.flipped = !game.flipped; renderAll(); });
  $("#pause-button").addEventListener("click", () => {
    if (game.ended) return;
    if (!game.paused && !syncClock()) return;
    game.paused = !game.paused; game.lastTick = Date.now(); renderAll();
    if (!game.paused && game.mode === "ai" && game.turn === "b") scheduleAiMove();
  });
  $("#new-game-button").addEventListener("click", confirmNewGame);
  $("#home-button").addEventListener("click", e => { e.preventDefault(); confirmNewGame(); });
  $("#resign-button").addEventListener("click", () => {
    if (!game.ended) openModal('<div class="modal-kicker">LEAVE THE TABLE</div><h2>Resign this game?</h2><p>Your opponent will be awarded the win.</p>',
      [{ label: "Keep playing", action: "close", secondary: true }, { label: "Resign", action: "confirm-resign", danger: true }]);
  });
  $("#settings-button").addEventListener("click", openSettings);
  $("#settings-shortcut").addEventListener("click", openSettings);
  $("#help-button").addEventListener("click", openHelp);
  $("#music-toggle").addEventListener("click", toggleMusic);
  $$(".side-tab").forEach(button => button.addEventListener("click", () => toggleTab(button.dataset.tab)));
  $("#move-list").addEventListener("click", e => {
    const san = e.target.closest("[data-review]"); if (san) { toggleTab("review"); setReview(Number(san.dataset.review)); }
  });
  $("#review-start").addEventListener("click", () => setReview(0));
  $("#review-prev").addEventListener("click", () => setReview((game.reviewIndex ?? game.history.length) - 1));
  $("#review-next").addEventListener("click", () => setReview((game.reviewIndex ?? game.history.length) + 1));
  $("#review-end").addEventListener("click", () => setReview(game.history.length));
  setMusicVolume(settings.musicVolume);
  $("#white-name").value = game.names.w; $("#black-name").value = game.names.b;
  $("#ai-level").value = settings.botLevel;
  $("#setup-piece-style").value = settings.pieceStyle;
  $("#setup-theme").value = settings.theme;
  applyTimeChoice(timeChoice);
  syncMusicTrackSelectors();
  showMusicStatus(musicStatusText());
  syncMusicToggle();
  renderAll(); startClock();
  initializeMusicLibrary();
})();
