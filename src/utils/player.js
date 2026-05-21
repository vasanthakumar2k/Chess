import { v4 as uuidv4 } from 'uuid';

const DEFAULT_CHESS_NAMES = [
  'Grandmaster Pawn',
  'Rook Raider',
  'Knight Errant',
  'Bishop Blazer',
  'Queen\'s Gambit',
  'King\'s Shield',
  'En Passant Enthusiast',
  'Castling Expert',
  'Zugzwang Survivor',
  'Fianchetto Fanatic'
];

export const getPlayerId = () => {
  let playerId = localStorage.getItem('chess_player_id');
  if (!playerId) {
    playerId = uuidv4();
    localStorage.setItem('chess_player_id', playerId);
  }
  return playerId;
};

export const getPlayerName = () => {
  let name = localStorage.getItem('chess_player_name');
  if (!name) {
    const randomIndex = Math.floor(Math.random() * DEFAULT_CHESS_NAMES.length);
    name = DEFAULT_CHESS_NAMES[randomIndex];
    localStorage.setItem('chess_player_name', name);
  }
  return name;
};

export const setPlayerName = (name) => {
  if (name && name.trim()) {
    localStorage.setItem('chess_player_name', name.trim());
  }
};
