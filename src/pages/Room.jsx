import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, onSnapshot, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { getPlayerId, getPlayerName } from '../utils/player';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';

export default function Room() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const playerId = getPlayerId();
  const playerName = getPlayerName();

  const [room, setRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  
  // Local chess instance - wrapped in a ref to avoid recreating it on every render,
  // which can lead to state sync issues
  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());

  useEffect(() => {
    if (!roomId) return;

    setLoading(true);
    const roomRef = doc(db, 'rooms', roomId);

    // Set up real-time listener
    const unsubscribe = onSnapshot(roomRef, async (snapshot) => {
      if (!snapshot.exists()) {
        setError('This arena does not exist or has been closed.');
        setLoading(false);
        return;
      }

      const data = snapshot.data();
      setRoom(data);
      setLoading(false);

      // Load FEN into the local chess engine
      try {
        chessRef.current.load(data.fen);
        setFen(data.fen);
      } catch (err) {
        console.error('Error loading FEN from Firestore:', err);
      }

      // Join room as Black if slot is empty and player is not White
      if (!data.players.black && data.players.white.id !== playerId) {
        try {
          await updateDoc(roomRef, {
            'players.black': {
              id: playerId,
              name: playerName
            },
            status: 'playing',
            lastActive: new Date()
          });
        } catch (err) {
          console.error('Error joining as Black:', err);
        }
      }
    }, (err) => {
      console.error('Firestore listener error:', err);
      setError('Connection to server lost. Please refresh.');
      setLoading(false);
    });

    return () => unsubscribe();
  }, [roomId, playerId, playerName]);

  // Determine player role & orientation
  let role = 'spectator';
  let boardOrientation = 'white';

  if (room) {
    if (room.players.white?.id === playerId) {
      role = 'white';
      boardOrientation = 'white';
    } else if (room.players.black?.id === playerId) {
      role = 'black';
      boardOrientation = 'black';
    }
  }

  // Handle Chess Moves
  const onDrop = (sourceSquare, targetSquare) => {
    if (!room || room.status !== 'playing') return false;

    // Check if it is this player's turn
    const activeColor = chessRef.current.turn(); // 'w' or 'b'
    if (activeColor === 'w' && role !== 'white') return false;
    if (activeColor === 'b' && role !== 'black') return false;

    try {
      // Validate and apply move locally
      const move = chessRef.current.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q' // auto-promote to queen for simplicity
      });

      if (!move) return false;

      // Update state locally first for responsive feeling
      const newFen = chessRef.current.fen();
      setFen(newFen);

      // Check game end conditions
      let newStatus = 'playing';
      let winner = null;
      let winnerColor = null;
      let drawReason = null;

      if (chessRef.current.isCheckmate()) {
        newStatus = 'checkmate';
        winner = role === 'white' ? room.players.white.name : room.players.black.name;
        winnerColor = activeColor;
      } else if (chessRef.current.isDraw()) {
        newStatus = 'draw';
        if (chessRef.current.isStalemate()) {
          drawReason = 'Stalemate';
        } else if (chessRef.current.isThreefoldRepetition()) {
          drawReason = 'Threefold Repetition';
        } else if (chessRef.current.isInsufficientMaterial()) {
          drawReason = 'Insufficient Material';
        } else {
          drawReason = 'Draw Agreement / 50-move rule';
        }
      }

      // Sync move with Firestore
      const roomRef = doc(db, 'rooms', roomId);
      updateDoc(roomRef, {
        fen: newFen,
        turn: chessRef.current.turn(),
        history: chessRef.current.history(),
        status: newStatus,
        winner,
        winnerColor,
        drawReason,
        lastActive: new Date()
      });

      return true;
    } catch (err) {
      console.warn('Illegal move attempted:', err);
      return false;
    }
  };

  // Copy invitation link to clipboard
  const handleCopyLink = () => {
    const inviteLink = window.location.href;
    navigator.clipboard.writeText(inviteLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Trigger resignation
  const handleResign = async () => {
    if (!room || room.status !== 'playing' || role === 'spectator') return;

    if (window.confirm('Are you sure you want to resign?')) {
      const opponentName = role === 'white' ? room.players.black?.name : room.players.white?.name;
      const opponentColor = role === 'white' ? 'b' : 'w';

      try {
        const roomRef = doc(db, 'rooms', roomId);
        await updateDoc(roomRef, {
          status: 'abandoned',
          winner: opponentName || 'Opponent',
          winnerColor: opponentColor,
          lastActive: new Date()
        });
      } catch (err) {
        console.error('Error resigning:', err);
      }
    }
  };

  // Reset/Rematch handler
  const handleRematch = async () => {
    if (!room || role === 'spectator') return;

    try {
      const roomRef = doc(db, 'rooms', roomId);
      await updateDoc(roomRef, {
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        history: [],
        turn: 'w',
        status: 'playing',
        winner: null,
        winnerColor: null,
        drawReason: null,
        lastActive: new Date()
      });
      
      // Reset local engine
      chessRef.current.reset();
      setFen(chessRef.current.fen());
    } catch (err) {
      console.error('Error requesting rematch:', err);
    }
  };

  // Parse moves history into pairs for rendering
  const getMovePairs = () => {
    if (!room || !room.history) return [];
    const pairs = [];
    for (let i = 0; i < room.history.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        white: room.history[i],
        black: room.history[i + 1] || ''
      });
    }
    return pairs;
  };

  // Loading Screen
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen text-slate-400">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="font-display font-medium text-lg">Entering Chess Arena...</p>
      </div>
    );
  }

  // Error Screen
  if (error || !room) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-4 text-center">
        <div className="max-w-md p-8 glass-panel rounded-2xl border border-red-500/20">
          <div className="w-16 h-16 bg-red-950/40 border border-red-500/30 rounded-full flex items-center justify-center mx-auto mb-6 text-red-500">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Arena Entry Failed</h2>
          <p className="text-slate-400 mb-6">{error || 'An unexpected error occurred.'}</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded-xl text-white font-medium transition-colors cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  const isMyTurn = (room.status === 'playing') && (
    (chessRef.current.turn() === 'w' && role === 'white') ||
    (chessRef.current.turn() === 'b' && role === 'black')
  );

  const inCheck = chessRef.current.inCheck();

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col justify-between">
      
      {/* Header bar */}
      <header className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-8 pb-6 border-b border-slate-800/80">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
          <div className="w-10 h-10 rounded-lg bg-indigo-600 flex items-center justify-center font-display font-black text-xl text-white shadow-[0_0_15px_rgba(99,102,241,0.5)]">
            ♟
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">CHESS 6630A</h1>
            <p className="text-xs text-slate-500">Room ID: {roomId}</p>
          </div>
        </div>

        {/* Live Arena Status indicator */}
        <div className="flex items-center gap-4">
          {room.status === 'waiting' ? (
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-amber-950/30 border border-amber-500/20 text-amber-400 text-sm animate-pulse">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Waiting for Opponent
            </div>
          ) : room.status === 'playing' ? (
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-950/30 border border-emerald-500/20 text-emerald-400 text-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              Match in Progress
            </div>
          ) : (
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-950/30 border border-indigo-500/20 text-indigo-400 text-sm">
              🏁 Match Completed
            </div>
          )}

          {/* Copy link button */}
          <button
            onClick={handleCopyLink}
            className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              copied 
                ? 'bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.4)]'
                : 'bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200'
            }`}
          >
            {copied ? (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Copied Link!
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                </svg>
                Invite Opponent
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Board and Sidebar Grid */}
      <main className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start mb-8">
        
        {/* Chessboard Column */}
        <div className="lg:col-span-2 flex flex-col items-center">
          
          {/* Opponent Card (Top) */}
          <div className={`w-full max-w-[560px] flex items-center justify-between p-3.5 mb-3 rounded-xl border transition-all ${
            (!isMyTurn && room.status === 'playing')
              ? 'glass-panel-glow border-indigo-500/30'
              : 'glass-panel border-slate-800/80'
          }`}>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-slate-900 rounded-lg flex items-center justify-center text-lg border border-slate-800">
                {boardOrientation === 'white' ? '👤' : '👑'}
              </div>
              <div>
                <span className="font-semibold text-white block">
                  {boardOrientation === 'white' 
                    ? (room.players.black?.name || 'Waiting for opponent...')
                    : room.players.white.name
                  }
                </span>
                <span className="text-xs text-slate-500">
                  {boardOrientation === 'white' ? 'Black Player' : 'White Player'}
                </span>
              </div>
            </div>
            
            {/* Active Turn Marker */}
            {!isMyTurn && room.status === 'playing' && (
              <span className="px-2.5 py-1 rounded bg-indigo-500/20 text-indigo-400 text-xs font-bold uppercase tracking-wider animate-pulse border border-indigo-500/30">
                Thinking...
              </span>
            )}
          </div>

          {/* Interactive Chessboard Container */}
          <div className={`w-full max-w-[560px] chessboard-container ${
            isMyTurn ? 'animate-pulse-glow border-indigo-500/40' : ''
          }`}>
            <Chessboard
              position={fen}
              onPieceDrop={onDrop}
              boardOrientation={boardOrientation}
              arePiecesDraggable={room.status === 'playing' && role !== 'spectator'}
              customBoardStyle={{
                borderRadius: '8px',
                boxShadow: '0 5px 15px rgba(0, 0, 0, 0.5)',
              }}
              customDarkSquareStyle={{ backgroundColor: '#2b3445' }}
              customLightSquareStyle={{ backgroundColor: '#ccd3db' }}
            />
          </div>

          {/* User Card (Bottom) */}
          <div className={`w-full max-w-[560px] flex items-center justify-between p-3.5 mt-3 rounded-xl border transition-all ${
            (isMyTurn && room.status === 'playing')
              ? 'glass-panel-glow border-indigo-500/30'
              : 'glass-panel border-slate-800/80'
          }`}>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-slate-900 rounded-lg flex items-center justify-center text-lg border border-slate-800">
                {boardOrientation === 'white' ? '👑' : '👤'}
              </div>
              <div>
                <span className="font-semibold text-white block">
                  {boardOrientation === 'white' ? room.players.white.name : (room.players.black?.name || 'Me')}
                </span>
                <span className="text-xs text-slate-500">
                  {boardOrientation === 'white' ? 'White (You)' : 'Black (You)'} {role === 'spectator' && ' (Spectating)'}
                </span>
              </div>
            </div>

            {/* Active Turn Marker */}
            {isMyTurn && room.status === 'playing' && (
              <span className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-400 text-xs font-bold uppercase tracking-wider animate-pulse border border-emerald-500/30">
                Your Turn
              </span>
            )}
          </div>
        </div>

        {/* Sidebar Info/PGN Column */}
        <div className="flex flex-col gap-6 h-full min-h-[500px]">
          
          {/* Game Stats & Messages Panel */}
          <div className="glass-panel rounded-2xl p-6 border border-slate-800 flex-1 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-white mb-4 border-b border-slate-800 pb-2">Arena Log</h2>
              
              {/* Check and Status Banners */}
              <div className="space-y-4 mb-6">
                {inCheck && room.status === 'playing' && (
                  <div className="p-3 bg-red-950/40 border border-red-500/30 rounded-xl text-center text-red-500 font-bold uppercase tracking-widest text-sm animate-bounce">
                    ⚠️ IN CHECK
                  </div>
                )}

                {room.status === 'checkmate' && (
                  <div className="p-4 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-center">
                    <h3 className="text-emerald-400 font-bold text-lg mb-1">CHECKMATE!</h3>
                    <p className="text-slate-300 text-sm">👑 <b>{room.winner}</b> has won the match.</p>
                  </div>
                )}

                {room.status === 'draw' && (
                  <div className="p-4 bg-slate-900/80 border border-slate-700/50 rounded-xl text-center">
                    <h3 className="text-slate-300 font-bold text-lg mb-1">DRAW</h3>
                    <p className="text-slate-400 text-sm">🤝 Match concluded: <b>{room.drawReason}</b></p>
                  </div>
                )}

                {room.status === 'abandoned' && (
                  <div className="p-4 bg-amber-950/40 border border-amber-500/30 rounded-xl text-center">
                    <h3 className="text-amber-500 font-bold text-lg mb-1">RESIGNATION</h3>
                    <p className="text-slate-300 text-sm">🏳️ <b>{room.winner}</b> wins by resignation.</p>
                  </div>
                )}

                {room.status === 'waiting' && (
                  <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl text-center text-sm text-slate-400">
                    Share the invitation link with a friend to begin the duel.
                  </div>
                )}
              </div>

              {/* Move History Table */}
              <div className="flex-1">
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Move History</span>
                <div className="max-h-[220px] overflow-y-auto border border-slate-800/80 rounded-xl bg-slate-950/50 p-3">
                  {room.history && room.history.length > 0 ? (
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="text-xs text-slate-500 uppercase border-b border-slate-900">
                          <th className="py-1">#</th>
                          <th className="py-1">White</th>
                          <th className="py-1">Black</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono text-slate-300">
                        {getMovePairs().map((pair) => (
                          <tr key={pair.num} className="hover:bg-slate-900/40">
                            <td className="py-1 text-slate-600 font-semibold">{pair.num}.</td>
                            <td className="py-1">{pair.white}</td>
                            <td className="py-1">{pair.black}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="text-center py-8 text-xs text-slate-600 italic">
                      No moves played yet.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Action buttons footer */}
            <div className="mt-8 pt-4 border-t border-slate-800 flex flex-col gap-3">
              {room.status === 'playing' && role !== 'spectator' && (
                <button
                  onClick={handleResign}
                  className="w-full py-2.5 px-4 rounded-xl border border-red-500/30 hover:border-red-500/60 bg-red-950/10 hover:bg-red-950/30 text-red-400 font-semibold text-sm transition-all active:scale-[0.98] cursor-pointer"
                >
                  🏳️ Resign Match
                </button>
              )}

              {room.status !== 'playing' && room.status !== 'waiting' && role !== 'spectator' && (
                <button
                  onClick={handleRematch}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-semibold text-sm transition-all shadow-[0_4px_15px_rgba(99,102,241,0.25)] active:scale-[0.98] cursor-pointer"
                >
                  🔄 Play Again (Rematch)
                </button>
              )}

              <button
                onClick={() => {
                  if (room.status === 'playing' && role !== 'spectator') {
                    if (!window.confirm('Do you really want to leave? This will not end the match but you will leave the lobby.')) return;
                  }
                  navigate('/');
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-300 font-semibold text-sm transition-all active:scale-[0.98] cursor-pointer text-center"
              >
                🚪 Leave Arena
              </button>
            </div>

          </div>
          
        </div>
      </main>

      {/* Arena footer */}
      <footer className="text-center text-xs text-slate-600 py-4 border-t border-slate-900">
        Chess v6630a • Secure Realtime Sync • Developed by Antigravity AI
      </footer>
    </div>
  );
}
