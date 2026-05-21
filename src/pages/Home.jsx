import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { getPlayerId, getPlayerName, setPlayerName as savePlayerName } from '../utils/player';
import { v4 as uuidv4 } from 'uuid';

export default function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Load player name from local storage or set random default
    setName(getPlayerName());
  }, []);

  const handleNameChange = (e) => {
    const newName = e.target.value;
    setName(newName);
    savePlayerName(newName);
  };

  const handleCreateRoom = async () => {
    if (!name.trim()) {
      setError('Please enter a player name first.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const roomId = uuidv4().substring(0, 8); // nice 8-char unique ID
      const playerId = getPlayerId();
      
      const roomRef = doc(db, 'rooms', roomId);
      await setDoc(roomRef, {
        roomId,
        status: 'waiting',
        players: {
          white: {
            id: playerId,
            name: name.trim(),
          },
          black: null
        },
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        history: [],
        turn: 'w',
        winner: null,
        winnerColor: null,
        drawReason: null,
        createdAt: serverTimestamp(),
        lastActive: serverTimestamp()
      });

      navigate(`/room/${roomId}`);
    } catch (err) {
      console.error('Error creating room:', err);
      setError('Failed to create room. Please check your Firebase Firestore rules or config.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a player name first.');
      return;
    }
    if (!joinInput.trim()) {
      setError('Please enter a Room ID or paste a room link.');
      return;
    }

    setError('');
    
    // Parse roomId from input (handles complete URLs like http://localhost:5173/room/abc or raw "abc")
    let targetRoomId = joinInput.trim();
    try {
      if (targetRoomId.includes('/room/')) {
        const parts = targetRoomId.split('/room/');
        targetRoomId = parts[parts.length - 1].split('?')[0]; // strip query params if any
      }
    } catch (err) {
      console.error('Error parsing room link:', err);
    }

    if (!targetRoomId) {
      setError('Invalid Room ID or link.');
      return;
    }

    navigate(`/room/${targetRoomId}`);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-4 py-12 select-none">
      <div className="w-full max-w-md p-8 glass-panel rounded-2xl border border-slate-800 animate-float relative overflow-hidden">
        
        {/* Decorative ambient background inside card */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-purple-500/10 rounded-full blur-3xl pointer-events-none"></div>

        {/* Hero image and titles */}
        <div className="text-center mb-8 relative">
          <div className="w-40 h-40 mx-auto mb-4 rounded-xl overflow-hidden shadow-2xl border border-slate-700 bg-slate-900 flex items-center justify-center">
            <img 
              src="/chess_hero.png" 
              alt="Multiplayer Chess Hero" 
              className="w-full h-full object-cover opacity-90 transition-transform duration-700 hover:scale-110" 
            />
          </div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white mb-2">
            CHESS <span className="bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent text-glow-primary">6630A</span>
          </h1>
          <p className="text-slate-400 text-sm">Real-time Multiplayer Chess Arena</p>
        </div>

        {/* Error message toast */}
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-red-950/40 border border-red-500/30 text-red-400 text-sm animate-pulse">
            {error}
          </div>
        )}

        <div className="space-y-6 relative">
          {/* Player Name Input */}
          <div>
            <label htmlFor="playerName" className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
              Player Name
            </label>
            <div className="relative">
              <input
                type="text"
                id="playerName"
                placeholder="Enter player name..."
                value={name}
                onChange={handleNameChange}
                maxLength={20}
                className="w-full px-4 py-3 bg-slate-950/80 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors shadow-inner"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)] animate-pulse"></span>
            </div>
          </div>

          <div className="border-t border-slate-800/80 my-6"></div>

          {/* Create Game Button */}
          <div>
            <button
              onClick={handleCreateRoom}
              disabled={loading}
              className="w-full py-3.5 px-6 rounded-xl font-display font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 active:scale-[0.98] transition-all shadow-[0_4px_20px_rgba(99,102,241,0.25)] hover:shadow-[0_4px_25px_rgba(99,102,241,0.4)] flex items-center justify-center cursor-pointer"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Create New Arena
                </>
              )}
            </button>
          </div>

          {/* Join Game Form */}
          <form onSubmit={handleJoinRoom} className="space-y-3">
            <label htmlFor="joinRoom" className="block text-slate-300 text-xs font-semibold uppercase tracking-wider">
              Or Join Existing Arena
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                id="joinRoom"
                placeholder="Enter Room ID or URL..."
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                className="flex-1 px-4 py-3 bg-slate-950/80 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-colors text-sm"
              />
              <button
                type="submit"
                className="px-5 py-3 rounded-xl font-display font-semibold text-white bg-slate-900 border border-slate-700 hover:bg-slate-800 hover:border-slate-600 transition-colors active:scale-[0.98] cursor-pointer"
              >
                Join
              </button>
            </div>
          </form>
        </div>

        {/* Footer info */}
        <div className="mt-8 text-center text-xs text-slate-500">
          Syncs automatically in real time via Firestore.
        </div>
      </div>
    </div>
  );
}
