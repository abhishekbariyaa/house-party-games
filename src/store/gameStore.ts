import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { 
  GameType, 
  Player, 
  PlayerIntentPayload, 
  RoomPhase, 
  RoomState,
  ChameleonGameState,
  WavelengthGameState,
  FakinItGameState,
  HotTakesGameState,
  ReactionBadge
} from '../types/game';
import promptsData from '../data/prompts.json';
import { soundFX } from '../utils/audio';
import { networkManager } from '../utils/network';
import { secureRooms, type Snapshot } from '../utils/secureRooms';
import { GAME_LIMITS, roundPauseReason, uniqueMostVoted, updateRoundPause } from '../utils/gameRules';

export type AppScreen = 'HOME' | 'GAME_DETAIL' | 'SETUP' | 'LOBBY' | 'PLAYING';

// Each tab needs its own player identity, including when local storage is shared.
function getTabPlayerId(): string {
  try {
    const existing = sessionStorage.getItem('houseparty-player-id');
    if (existing) return existing;
    const id = 'player-' + Math.random().toString(36).substring(2, 12);
    sessionStorage.setItem('houseparty-player-id', id);
    return id;
  } catch {
    return 'player-' + Math.random().toString(36).substring(2, 12);
  }
}

const tabPlayerId = getTabPlayerId();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

interface GameStore {
  // Navigation
  appScreen: AppScreen;
  selectedGameType: GameType | null;
  setupMode: 'CREATE' | 'JOIN';
  joinError: string | null;
  lastJoinCode: string;
  hostDisconnected: boolean;
  networkError: string | null;
  navigateTo: (screen: AppScreen) => void;
  selectGameForDetail: (game: GameType) => void;
  setSetupMode: (mode: 'CREATE' | 'JOIN') => void;
  goHome: () => void;

  // Identity & Client state
  localPlayer: Player;
  room: RoomState | null;
  devPerspectiveId: string | null;
  isDevSimActive: boolean;
  soundEnabled: boolean;
  hapticsEnabled: boolean;

  // Actions
  setSoundEnabled: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setLocalPlayerName: (name: string) => void;
  setLocalPlayerAvatar: (avatar: string) => void;
  setLocalPlayerColor: (color: string) => void;
  
  createRoom: (hostName: string, avatar?: string, color?: string) => void | Promise<void>;
  joinRoom: (roomCode: string, guestName: string, avatar?: string, color?: string) => void | Promise<void>;
  leaveRoom: () => void;
  reconnectRoom: () => void;
  reconcilePresence: (players: Partial<Player>[]) => void;
  checkHostPresence: (players: Partial<Player>[]) => void;
  
  // Dev Mode Sandbox
  toggleDevSim: () => void;
  setDevPerspective: (playerId: string | null) => void;
  simulateBotAction: (botId: string, action: string, data?: any) => void;

  // In-Game Intents
  dispatchIntent: (action: PlayerIntentPayload['action'], data?: any) => void;
  handleIncomingIntent: (intent: PlayerIntentPayload) => void;
  syncRoomState: (state: RoomState) => void;

  // Host Controls
  startGame: (game: GameType) => void;
  advancePhase: (phase: RoomPhase) => void;
  extendTimer: (seconds?: number) => void;
  addCustomNoun: (noun: string) => void;
  toggleAFK: (playerId?: string) => void;
  cashOutReceipt: () => void;
  resetToLobby: () => void;
  calculateScores: (updatedRoom?: RoomState) => void;
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      // Navigation state
      appScreen: 'HOME' as AppScreen,
      selectedGameType: null as GameType | null,
      setupMode: 'CREATE' as 'CREATE' | 'JOIN',
      joinError: null,
      lastJoinCode: '',
      hostDisconnected: false,
      networkError: null,

      navigateTo: (screen) => set({ appScreen: screen }),

      selectGameForDetail: (game) => set({ selectedGameType: game, appScreen: 'GAME_DETAIL' }),

      setSetupMode: (mode) => set({ setupMode: mode, joinError: null }),

      goHome: () => {
        if (secureRooms.enabled) secureRooms.leave();
        else networkManager.leaveRoom();
        set({ appScreen: 'HOME', room: null, selectedGameType: null, devPerspectiveId: null, isDevSimActive: false, hostDisconnected: false, networkError: null });
      },

      localPlayer: {
        id: tabPlayerId,
        name: 'PLAYER 1',
        avatar: '👾',
        color: '#00F0FF',
        isHost: false,
        isConnected: true,
        isAFK: false,
        score: 0,
        stats: { bluffsWon: 0, correctVotes: 0, timesFooled: 0 },
      },
      room: null,
      devPerspectiveId: null,
      isDevSimActive: false,
      soundEnabled: true,
      hapticsEnabled: true,

      setSoundEnabled: (enabled) => {
        soundFX.soundEnabled = enabled;
        set({ soundEnabled: enabled });
      },

      setHapticsEnabled: (enabled) => {
        soundFX.hapticsEnabled = enabled;
        set({ hapticsEnabled: enabled });
      },

      setLocalPlayerName: (name) => {
        set((state) => ({ localPlayer: { ...state.localPlayer, name } }));
      },

      setLocalPlayerAvatar: (avatar) => {
        set((state) => ({ localPlayer: { ...state.localPlayer, avatar } }));
      },

      setLocalPlayerColor: (color) => {
        set((state) => ({ localPlayer: { ...state.localPlayer, color } }));
      },

      createRoom: (hostName, avatar, color) => {
        if (secureRooms.enabled) {
          const state = get();
          if (!state.selectedGameType) return;
          return secureRooms.create(state.selectedGameType, { name: hostName, avatar: avatar || state.localPlayer.avatar, color: color || state.localPlayer.color })
            .then(attachSecureRoom).catch((error: Error) => { set({ joinError: error.message }); });
        }
        const roomCode = generateRoomCode();
        const hostPlayer: Player = {
          ...get().localPlayer,
          name: hostName.trim() || 'HOST',
          avatar: avatar || get().localPlayer.avatar || '👾',
          color: color || get().localPlayer.color || '#00F0FF',
          isHost: true,
          isConnected: true,
          isAFK: false,
        };

        const initialRoom: RoomState = {
          roomCode,
          plannedGame: get().selectedGameType || undefined,
          players: [hostPlayer],
          activeGame: 'LOBBY',
          phase: 'LOBBY',
          roundNumber: 0,
          timerEndAt: null,
          customNouns: [],
          gameState: null,
        };

        soundFX.coinChime();

        set({
          localPlayer: hostPlayer,
          room: initialRoom,
          devPerspectiveId: null,
          appScreen: 'LOBBY',
        });

        // Initialize networking
        networkManager.joinRoom(
          roomCode,
          hostPlayer,
          (state) => get().syncRoomState(state),
          (intent) => get().handleIncomingIntent(intent),
          (presences) => get().reconcilePresence(presences),
          () => { const room = get().room; if (room) networkManager.broadcastState(room); }
        );

        networkManager.broadcastState(initialRoom);
      },

      joinRoom: (roomCode, guestName, avatar, color) => {
        if (secureRooms.enabled) {
          const player = get().localPlayer;
          return secureRooms.join(roomCode, { name: guestName, avatar: avatar || player.avatar, color: color || player.color })
            .then(attachSecureRoom).catch((error: Error) => { set({ joinError: error.message }); });
        }
        const normalizedCode = roomCode.trim().toUpperCase();
        const guestPlayer: Player = {
          ...get().localPlayer,
          name: guestName.trim() || 'GUEST',
          avatar: avatar || get().localPlayer.avatar || '🕹️',
          color: color || get().localPlayer.color || '#FFC700',
          isHost: false,
          isConnected: true,
          isAFK: false,
        };

        soundFX.coinChime();

        set({
          joinError: null,
          hostDisconnected: false,
          lastJoinCode: normalizedCode,
          localPlayer: guestPlayer,
          room: {
            roomCode: normalizedCode,
            players: [guestPlayer],
            activeGame: 'LOBBY',
            phase: 'LOBBY',
            roundNumber: 0,
            timerEndAt: null,
            customNouns: [],
            gameState: null,
          },
          devPerspectiveId: null,
          appScreen: 'LOBBY',
        });

        networkManager.joinRoom(
          normalizedCode,
          guestPlayer,
          (state) => get().syncRoomState(state),
          (intent) => get().handleIncomingIntent(intent),
          (players) => get().checkHostPresence(players),
          () => networkManager.sendIntent({ playerId: guestPlayer.id, action: 'JOIN_ROOM', data: guestPlayer })
        );
        // A room only exists for this guest once the host has acknowledged the join.
        window.setTimeout(() => {
          const current = get();
          if (current.room?.roomCode === normalizedCode && !current.localPlayer.isHost &&
              !current.room.players.some((p) => p.isHost)) {
            networkManager.leaveRoom();
            set({ room: null, appScreen: 'SETUP', setupMode: 'JOIN', joinError: 'Could not find the host. Check the code and connection, then try again.' });
          }
        }, 12000);
      },

      leaveRoom: () => {
        if (secureRooms.enabled) { secureRooms.leave(); set({ room: null, appScreen: 'HOME', networkError: null }); return; }
        networkManager.leaveRoom();
        set({ room: null, devPerspectiveId: null, isDevSimActive: false, appScreen: 'HOME' });
      },

      reconcilePresence: (presences) => {
        const { room, localPlayer } = get();
        if (!room || !localPlayer.isHost) return;
        const updated = updateRoundPause({ ...room, players: room.players.map((p) => ({
          ...p, isConnected: p.id === localPlayer.id || presences.some((pr) => pr.id === p.id)
        })) });
        if (updated.players.every((p, i) => p.isConnected === room.players[i].isConnected)) return;
        set({ room: updated });
        networkManager.broadcastState(updated);
      },

      checkHostPresence: (presences) => {
        const { room, localPlayer } = get();
        const host = room?.players.find((p) => p.isHost);
        if (!host || localPlayer.isHost) return;
        set({ hostDisconnected: !presences.some((p) => p.id === host.id) });
      },

      reconnectRoom: () => {
        const { room, localPlayer } = get();
        if (!room) return;
        if (secureRooms.enabled) {
          void secureRooms.restore(room.roomCode).then(attachSecureRoom).catch((error: Error) =>
            set({ room: null, appScreen: 'HOME', networkError: error.message, hostDisconnected: false }));
          return;
        }
        networkManager.joinRoom(room.roomCode, localPlayer,
          (state) => get().syncRoomState(state),
          (intent) => get().handleIncomingIntent(intent),
          localPlayer.isHost ? (players) => get().reconcilePresence(players) : (players) => get().checkHostPresence(players),
          () => {
            if (localPlayer.isHost) networkManager.broadcastState(get().room || room);
            else networkManager.sendIntent({ playerId: localPlayer.id, action: 'JOIN_ROOM', data: localPlayer });
          });
      },

      toggleDevSim: () => {
        const state = get();
        const currentRoom = state.room;
        if (!currentRoom) return;

        if (state.isDevSimActive) {
          // Remove bots
          const realPlayers = currentRoom.players.filter((p) => !p.id.startsWith('bot-'));
          const updatedRoom = { ...currentRoom, players: realPlayers };
          set({ room: updatedRoom, isDevSimActive: false, devPerspectiveId: null });
          if (state.localPlayer.isHost) networkManager.broadcastState(updatedRoom);
        } else {
          // Add 3 virtual bots: ROHIT, ADITYA, SURAJ
          const bots: Player[] = [
            {
              id: 'bot-rohit',
              name: 'ROHIT',
              avatar: '🦊',
              color: '#FF3366',
              isHost: false,
              isConnected: true,
              isAFK: false,
              score: 250,
              stats: { bluffsWon: 1, correctVotes: 2, timesFooled: 1 },
            },
            {
              id: 'bot-aditya',
              name: 'ADITYA',
              avatar: '🤖',
              color: '#00E676',
              isHost: false,
              isConnected: true,
              isAFK: false,
              score: 300,
              stats: { bluffsWon: 2, correctVotes: 1, timesFooled: 0 },
            },
            {
              id: 'bot-suraj',
              name: 'SURAJ',
              avatar: '🍕',
              color: '#B537F2',
              isHost: false,
              isConnected: true,
              isAFK: false,
              score: 150,
              stats: { bluffsWon: 0, correctVotes: 1, timesFooled: 2 },
            },
          ];

          // Ensure no duplicates
          const existingIds = new Set(currentRoom.players.map((p) => p.id));
          const newBots = bots.filter((b) => !existingIds.has(b.id));
          const updatedPlayers = [...currentRoom.players, ...newBots];
          const updatedRoom = { ...currentRoom, players: updatedPlayers };

          soundFX.relayClick();
          set({ room: updatedRoom, isDevSimActive: true });
          if (state.localPlayer.isHost) networkManager.broadcastState(updatedRoom);
        }
      },

      setDevPerspective: (playerId) => {
        soundFX.relayClick();
        set({ devPerspectiveId: playerId });
      },

      simulateBotAction: (botId, action, data) => {
        get().handleIncomingIntent({
          playerId: botId,
          action: action as any,
          data,
        });
      },

      dispatchIntent: (action, data) => {
        if (secureRooms.enabled) {
          if (action !== 'CHAMELEON_GUESS_WORD' || data !== 'TIMEOUT_NONE') secureRooms.send('intent', { intent: action, data });
          return;
        }
        const state = get();
        const activePerspectiveId = state.devPerspectiveId || state.localPlayer.id;
        const payload: PlayerIntentPayload = {
          playerId: activePerspectiveId,
          action,
          data,
        };

        if (state.localPlayer.isHost) {
          get().handleIncomingIntent(payload);
        } else {
          networkManager.sendIntent(payload);
        }
      },

      syncRoomState: (newState) => {
        const state = get();
        if (state.localPlayer.isHost || state.room?.roomCode !== newState.roomCode ||
            !newState.players.some((p) => p.id === state.localPlayer.id)) return;
        set({ room: newState, selectedGameType: newState.plannedGame || state.selectedGameType,
          localPlayer: newState.players.find((p) => p.id === state.localPlayer.id) || state.localPlayer });
      },

      handleIncomingIntent: (intent) => {
        const state = get();
        if (!state.localPlayer.isHost || !state.room) return;

        let room = { ...state.room };
        const { playerId, action, data } = intent;
        const sender = room.players.find((p) => p.id === playerId && p.isConnected && (!p.isAFK || action === 'TOGGLE_AFK'));
        if (action !== 'JOIN_ROOM' && !sender) return;
        if (room.activeGame !== 'LOBBY' && action !== 'JOIN_ROOM' && !room.roundPlayerIds?.includes(playerId)) return;
        if (roundPauseReason(room) && action !== 'JOIN_ROOM') return;
        if (action === 'TOGGLE_AFK' && room.activeGame !== 'LOBBY') return;
        if (action === 'MARK_READY' && (room.phase !== 'DEAL' || !room.roundPlayerIds?.includes(playerId))) return;
        if (action.startsWith('HOST_') || action === 'FAKIN_IT_TRIGGER_COUNTDOWN') {
          if (playerId !== state.localPlayer.id) return;
        }
        if (action === 'SUBMIT_VOTE') {
          if (room.phase !== 'VOTING' || room.gameState?.votes?.[playerId]) return;
          if (room.activeGame === 'HOT_TAKES') {
            if (playerId === room.gameState?.speakerId || !['TRUTH', 'BLUFF'].includes(data)) return;
          } else if (!room.roundPlayerIds?.includes(data)) return;
        }
        if (action === 'CHAMELEON_END_SPEAKER_TURN' &&
            (room.phase !== 'ACTION' || room.gameState?.speakerOrder?.[room.gameState.currentSpeakerIndex] !== playerId)) return;
        if (action === 'CHAMELEON_GUESS_WORD' &&
            (room.phase !== 'REVEAL' || !room.gameState?.chameleonCaught || room.gameState?.chameleonGuess ||
             (playerId !== room.gameState?.chameleonId && !(playerId === state.localPlayer.id && data === 'TIMEOUT_NONE')) ||
             (data !== 'TIMEOUT_NONE' && !room.gameState.words.includes(data)))) return;
        if (action === 'WAVELENGTH_SUBMIT_CLUE' &&
            (room.phase !== 'ACTION' || playerId !== room.gameState?.psychicId || typeof data !== 'string' || !data.trim())) return;
        if ((action === 'WAVELENGTH_TUNE_VALUE' || action === 'LOCK_DIAL') &&
            (room.phase !== 'VOTING' || playerId === room.gameState?.psychicId || room.gameState?.lockedGuesses?.[playerId] || !Number.isFinite(Number(data)))) return;
        if (action === 'FAKIN_IT_TRIGGER_COUNTDOWN' && room.phase !== 'DEAL') return;
        if (action === 'FAKIN_IT_TRIGGER_COUNTDOWN' && !room.roundPlayerIds?.every((id) => room.roundReadyIds?.includes(id))) return;

        switch (action) {
          case 'MARK_READY': {
            room.roundReadyIds = [...new Set([...(room.roundReadyIds || []), playerId])];
            break;
          }
          case 'JOIN_ROOM': {
            if (!data || data.id !== playerId || typeof data.name !== 'string') return;
            if (!room.players.some((p) => p.id === playerId)) {
              const maxPlayers = GAME_LIMITS[room.plannedGame || 'LOBBY']?.[1] || 12;
              if (room.activeGame !== 'LOBBY' || room.players.filter((p) => p.isConnected).length >= maxPlayers) return;
              room.players = [...room.players, { ...data, isHost: false, isConnected: true, isAFK: false, score: 0,
                stats: { bluffsWon: 0, correctVotes: 0, timesFooled: 0 } }];
            } else {
              room.players = room.players.map((p) => p.id === playerId ? { ...p, isConnected: true } : p);
            }
            break;
          }
          case 'ADD_CUSTOM_NOUN': {
            if (typeof data === 'string' && data.trim()) {
              const cleanNoun = data.trim();
              if (!room.customNouns.includes(cleanNoun)) {
                room.customNouns = [...room.customNouns, cleanNoun];
                soundFX.coinChime();
              }
            }
            break;
          }

          case 'TOGGLE_AFK': {
            // If data is a new player object, register them into the roster
            if (data && data.id && !room.players.some((p) => p.id === data.id)) {
              room.players = [...room.players, data];
            } else {
              room.players = room.players.map((p) => 
                p.id === playerId ? { ...p, isAFK: !p.isAFK } : p
              );
            }
            break;
          }

          case 'SUBMIT_VOTE': {
            if (room.activeGame === 'CHAMELEON' && room.gameState) {
              const gs = { ...room.gameState } as ChameleonGameState;
              gs.votes = { ...gs.votes, [playerId]: data };
              room.gameState = gs;

              // Check if all active non-AFK players voted
              const activeVoters = room.players.filter((p) => !p.isAFK && p.isConnected);
              const voteCount = Object.keys(gs.votes).length;
              if (voteCount >= activeVoters.length) {
                const mostVotedPlayerId = uniqueMostVoted(gs.votes);
                gs.voteTie = mostVotedPlayerId === null;
                const chameleonCaught = mostVotedPlayerId === gs.chameleonId;
                gs.chameleonCaught = chameleonCaught;
                room.gameState = gs;
                room.phase = 'REVEAL';

                if (chameleonCaught) {
                  // Give Chameleon 15s timer to guess
                  room.timerEndAt = Date.now() + 15000;
                } else {
                  // Chameleon escaped immediately!
                  gs.escapeWon = true;
                  soundFX.buzzer();
                  get().calculateScores(room);
                  return;
                }
              }
            } else if (room.activeGame === 'FAKIN_IT' && room.gameState) {
              const gs = { ...room.gameState } as FakinItGameState;
              gs.votes = { ...gs.votes, [playerId]: data };
              room.gameState = gs;

              const activeVoters = room.players.filter((p) => !p.isAFK && p.isConnected);
              if (Object.keys(gs.votes).length >= activeVoters.length) {
                const mostVotedPlayerId = uniqueMostVoted(gs.votes);
                gs.voteTie = mostVotedPlayerId === null;
                gs.fakerCaught = mostVotedPlayerId === gs.fakerId;
                room.gameState = gs;
                room.phase = 'REVEAL';
                get().calculateScores(room);
                return;
              }
            } else if (room.activeGame === 'HOT_TAKES' && room.gameState) {
              const gs = { ...room.gameState } as HotTakesGameState;
              gs.votes = { ...gs.votes, [playerId]: data }; // 'TRUTH' or 'BLUFF'
              room.gameState = gs;

              // Non-speaker active players
              const voters = room.players.filter((p) => !p.isAFK && p.isConnected && p.id !== gs.speakerId);
              if (Object.keys(gs.votes).length >= voters.length) {
                room.phase = 'REVEAL';
                get().calculateScores(room);
                return;
              }
            }
            break;
          }

          case 'CHAMELEON_END_SPEAKER_TURN': {
            if (room.activeGame === 'CHAMELEON' && room.gameState) {
              const gs = { ...room.gameState } as ChameleonGameState;
              if (gs.currentSpeakerIndex + 1 < gs.speakerOrder.length) {
                gs.currentSpeakerIndex += 1;
                soundFX.relayClick();
              } else {
                // All spoken, move to voting!
                room.phase = 'VOTING';
                soundFX.countdownBeep(true);
              }
              room.gameState = gs;
            }
            break;
          }

          case 'CHAMELEON_GUESS_WORD': {
            if (room.activeGame === 'CHAMELEON' && room.gameState) {
              const gs = { ...room.gameState } as ChameleonGameState;
              const guessedWord = data as string;
              gs.chameleonGuess = guessedWord;
              gs.chameleonGuessSuccess = guessedWord.toLowerCase().trim() === gs.targetWord.toLowerCase().trim();
              room.gameState = gs;
              room.timerEndAt = null;
              get().calculateScores(room);
              return;
            }
            break;
          }

          case 'WAVELENGTH_SUBMIT_CLUE': {
            if (room.activeGame === 'WAVELENGTH' && room.gameState) {
              const gs = { ...room.gameState } as WavelengthGameState;
              gs.clue = (data as string).trim();
              room.gameState = gs;
              room.phase = 'VOTING'; // Tuning phase
              room.timerEndAt = Date.now() + 60000;
              soundFX.coinChime();
            }
            break;
          }

          case 'WAVELENGTH_TUNE_VALUE': {
            if (room.activeGame === 'WAVELENGTH' && room.gameState) {
              const gs = { ...room.gameState } as WavelengthGameState;
              gs.guesses[playerId] = Math.max(0, Math.min(100, Math.round(Number(data))));
              room.gameState = gs;
            }
            break;
          }

          case 'LOCK_DIAL': {
            if (room.activeGame === 'WAVELENGTH' && room.gameState) {
              const gs = { ...room.gameState } as WavelengthGameState;
              const val = Math.max(0, Math.min(100, Math.round(Number(data ?? gs.guesses[playerId] ?? 50))));
              gs.guesses[playerId] = val;
              gs.lockedGuesses[playerId] = true;
              room.gameState = gs;
              soundFX.relayClick();

              // Check if all non-psychic players locked
              const guessers = room.players.filter((p) => !p.isAFK && p.isConnected && p.id !== gs.psychicId);
              const lockedCount = guessers.filter((p) => gs.lockedGuesses[p.id]).length;
              if (lockedCount >= guessers.length) {
                room.phase = 'REVEAL';
                room.timerEndAt = null;
                get().calculateScores(room);
                return;
              }
            }
            break;
          }

          case 'FAKIN_IT_TRIGGER_COUNTDOWN': {
            if (room.activeGame === 'FAKIN_IT' && room.gameState) {
              const gs = { ...room.gameState } as FakinItGameState;
              gs.countdownTriggered = true;
              gs.countdownEndAt = Date.now() + 3500;
              room.gameState = gs;
              room.phase = 'ACTION';
              soundFX.countdownBeep(true);
            }
            break;
          }

          case 'HOT_TAKES_SEND_REACTION': {
            if (room.activeGame === 'HOT_TAKES' && room.gameState) {
              const gs = { ...room.gameState } as HotTakesGameState;
              const sender = room.players.find((p) => p.id === playerId);
              const badgeType = data.badge as 'SUS' | 'SPICY' | 'CAP';
              const emojiMap = { SUS: '🚨', SPICY: '🔥', CAP: '🧢' };

              const newBadge: ReactionBadge = {
                id: Math.random().toString(36).substring(2, 8),
                senderId: playerId,
                senderName: sender?.name || 'GUEST',
                badge: badgeType,
                emoji: emojiMap[badgeType],
                x: Math.floor(Math.random() * 70) + 15,
                timestamp: Date.now(),
              };

              gs.reactions = [...gs.reactions.slice(-15), newBadge];
              room.gameState = gs;
              soundFX.rotaryTick();
            }
            break;
          }

          case 'HOST_ADVANCE_PHASE': {
            get().advancePhase(data as RoomPhase);
            return;
          }

          case 'HOST_SET_GAME': {
            get().startGame(data as GameType);
            return;
          }

          case 'HOST_EXTEND_TIMER': {
            const addMs = (data || 30) * 1000;
            room.timerEndAt = (room.timerEndAt || Date.now()) + addMs;
            soundFX.relayClick();
            break;
          }
        }

        room = updateRoundPause(room);
        set({ room });
        networkManager.broadcastState(room);
      },

      startGame: (gameType) => {
        if (secureRooms.enabled) { secureRooms.send('start', { game: gameType }); return; }
        const state = get();
        if (!state.localPlayer.isHost || !state.room) return;

        const currentPlayers = state.room.players.filter((p) => !p.isAFK && p.isConnected);
        const limits = GAME_LIMITS[gameType];
        if (!limits || currentPlayers.length < limits[0] || currentPlayers.length > limits[1]) return;

        soundFX.victoryFanfare();

        let initialGameState: any = null;
        let initialPhase: RoomPhase = 'DEAL';
        let timerEndAt: number | null = null;

        if (gameType === 'CHAMELEON') {
          // Select category and 16 words
          const catIndex = Math.floor(Math.random() * promptsData.chameleon.length);
          const chosenCat = promptsData.chameleon[catIndex];
          let words = [...chosenCat.words];

          // Inject custom noun if available
          if (state.room.customNouns.length > 0 && Math.random() > 0.4) {
            const randNoun = state.room.customNouns[Math.floor(Math.random() * state.room.customNouns.length)];
            const replaceIdx = Math.floor(Math.random() * words.length);
            words[replaceIdx] = randNoun;
          }

          const targetWord = words[Math.floor(Math.random() * words.length)];
          const chameleonPlayer = currentPlayers[Math.floor(Math.random() * currentPlayers.length)];

          // Randomized speaker turn order
          const speakerOrder = [...currentPlayers.map((p) => p.id)].sort(() => Math.random() - 0.5);

          initialGameState = {
            category: chosenCat.category,
            words,
            targetWord,
            chameleonId: chameleonPlayer.id,
            speakerOrder,
            currentSpeakerIndex: 0,
            votes: {},
            chameleonCaught: false,
            chameleonGuess: null,
            chameleonGuessSuccess: null,
            escapeWon: false,
          } as ChameleonGameState;

          initialPhase = 'DEAL';
        } else if (gameType === 'WAVELENGTH') {
          const specIndex = Math.floor(Math.random() * promptsData.wavelength.length);
          const spectrum = promptsData.wavelength[specIndex] as [string, string];
          const psychic = currentPlayers[Math.floor(Math.random() * currentPlayers.length)];
          const targetValue = Math.floor(Math.random() * 81) + 10; // 10 to 90

          initialGameState = {
            spectrum,
            psychicId: psychic.id,
            targetValue,
            clue: '',
            guesses: {},
            lockedGuesses: {},
          } as WavelengthGameState;

          initialPhase = 'ACTION';
        } else if (gameType === 'FAKIN_IT') {
          const faker = currentPlayers[Math.floor(Math.random() * currentPlayers.length)];
          const promptItem = promptsData.fakinIt[Math.floor(Math.random() * promptsData.fakinIt.length)];

          initialGameState = {
            fakerId: faker.id,
            taskType: promptItem.type as any,
            realPrompt: promptItem.prompt,
            countdownTriggered: false,
            countdownEndAt: null,
            votes: {},
          } as FakinItGameState;

          initialPhase = 'DEAL';
        } else if (gameType === 'HOT_TAKES') {
          const speaker = currentPlayers[Math.floor(Math.random() * currentPlayers.length)];
          let statement = promptsData.hotTakes[Math.floor(Math.random() * promptsData.hotTakes.length)];

          // Inject custom noun if available
          if (state.room.customNouns.length > 0 && Math.random() > 0.4) {
            const noun = state.room.customNouns[Math.floor(Math.random() * state.room.customNouns.length)];
            statement = `"${noun}" is massively overrated and nobody should ever bring it up again.`;
          }

          const directive = Math.random() > 0.5 ? 'TRUTH' : 'DEVIL';

          initialGameState = {
            speakerId: speaker.id,
            statement,
            directive,
            reactions: [],
            votes: {},
          } as HotTakesGameState;

          initialPhase = 'DEAL';
        }

        const updatedRoom: RoomState = {
          ...state.room,
          activeGame: gameType,
          phase: initialPhase,
          roundNumber: state.room.roundNumber + 1,
          roundPlayerIds: currentPlayers.map((p) => p.id),
          roundReadyIds: [],
          pausedAt: null,
          timerEndAt,
          gameState: initialGameState,
        };

        set({ room: updatedRoom, appScreen: 'PLAYING' });
        networkManager.broadcastState(updatedRoom);
      },

      advancePhase: (nextPhase) => {
        if (secureRooms.enabled) {
          const room = get().room;
          if ((room?.activeGame === 'CHAMELEON' && room.phase === 'DEAL' && nextPhase === 'ACTION') ||
              (room?.activeGame === 'HOT_TAKES' && room.phase === 'DEAL' && nextPhase === 'ACTION') ||
              (room?.activeGame === 'FAKIN_IT' && room.phase === 'DISCUSSION' && nextPhase === 'VOTING')) {
            secureRooms.send('advance', { phase: nextPhase });
          }
          return;
        }
        const state = get();
        if (!state.localPlayer.isHost || !state.room) return;
        if (roundPauseReason(state.room)) return;
        const transitions: Partial<Record<GameType, Partial<Record<RoomPhase, RoomPhase>>>> = {
          CHAMELEON: { DEAL: 'ACTION' },
          FAKIN_IT: { ACTION: 'DISCUSSION', DISCUSSION: 'VOTING' },
          HOT_TAKES: { DEAL: 'ACTION', ACTION: 'VOTING' },
          WAVELENGTH: { VOTING: 'REVEAL' },
        };
        if (transitions[state.room.activeGame]?.[state.room.phase] !== nextPhase) return;
        if (state.room.phase === 'DEAL' && !state.room.roundPlayerIds?.every((id) => state.room!.roundReadyIds?.includes(id))) return;

        let timerEndAt = state.room.timerEndAt;
        if (nextPhase === 'DISCUSSION') {
          timerEndAt = Date.now() + 45000;
        } else if (nextPhase === 'ACTION' && state.room.activeGame === 'HOT_TAKES') {
          timerEndAt = Date.now() + 45000;
        } else if (nextPhase === 'VOTING' || nextPhase === 'REVEAL') {
          timerEndAt = null;
        }

        const updatedRoom = {
          ...state.room,
          phase: nextPhase,
          timerEndAt,
        };

        if (nextPhase === 'REVEAL') {
          get().calculateScores(updatedRoom);
          return;
        }

        soundFX.relayClick();
        set({ room: updatedRoom });
        networkManager.broadcastState(updatedRoom);
      },

      extendTimer: (seconds = 30) => {
        if (secureRooms.enabled) { secureRooms.send('extend'); return; }
        const state = get();
        if (!state.localPlayer.isHost || !state.room) return;

        const currentEnd = state.room.timerEndAt || Date.now();
        const updatedRoom = {
          ...state.room,
          timerEndAt: currentEnd + seconds * 1000,
        };

        soundFX.relayClick();
        set({ room: updatedRoom });
        networkManager.broadcastState(updatedRoom);
      },

      addCustomNoun: (noun) => {
        get().dispatchIntent('ADD_CUSTOM_NOUN', noun);
      },

      toggleAFK: (playerId) => {
        get().dispatchIntent('TOGGLE_AFK', playerId);
      },

      cashOutReceipt: () => {
        if (secureRooms.enabled) { secureRooms.send('cashout'); return; }
        const state = get();
        if (!state.localPlayer.isHost || !state.room) return;

        soundFX.victoryFanfare();
        const updatedRoom = {
          ...state.room,
          activeGame: 'RECEIPT' as GameType,
          phase: 'SCOREBOARD' as RoomPhase,
        };

        set({ room: updatedRoom });
        networkManager.broadcastState(updatedRoom);
      },

      resetToLobby: () => {
        if (secureRooms.enabled) { secureRooms.send('reset'); return; }
        const state = get();
        if (!state.localPlayer.isHost || !state.room) return;

        soundFX.coinChime();
        const updatedRoom = {
          ...state.room,
          activeGame: 'LOBBY' as GameType,
          phase: 'LOBBY' as RoomPhase,
          gameState: null,
          roundPlayerIds: [],
          roundReadyIds: [],
          pausedAt: null,
          timerEndAt: null,
        };

        set({ room: updatedRoom, appScreen: 'LOBBY' });
        networkManager.broadcastState(updatedRoom);
      },

      calculateScores: (updatedRoom) => {
        const state = get();
        if (!state.room || !state.localPlayer.isHost) return;

        const room = { ...(updatedRoom || state.room) };
        if (room.gameState?.roundScores) return;
        const { activeGame, gameState } = room;
        const roundScores: Record<string, number> = {};

        if (activeGame === 'CHAMELEON') {
          const gs = gameState as ChameleonGameState;
          const chameleonCaught = gs.chameleonCaught;
          const guessSuccess = gs.chameleonGuessSuccess;

          if (!chameleonCaught || gs.escapeWon) {
            // Chameleon escaped completely
            roundScores[gs.chameleonId] = 200;
          } else if (guessSuccess) {
            // Caught but stole win via sudden death
            roundScores[gs.chameleonId] = 150;
          } else {
            // Innocents win
            room.players.forEach((p) => {
              if (p.id !== gs.chameleonId && room.roundPlayerIds?.includes(p.id)) {
                roundScores[p.id] = 100;
              }
            });
          }

          // Update player stats
          room.players = room.players.map((p) => {
            if (!room.roundPlayerIds?.includes(p.id)) return p;
            const addPts = roundScores[p.id] || 0;
            const isChameleon = p.id === gs.chameleonId;
            const wonBluff = isChameleon && (!chameleonCaught || guessSuccess === true);
            const votedCorrectly = gs.votes[p.id] === gs.chameleonId;
            const fooled = !isChameleon && !votedCorrectly;

            return {
              ...p,
              score: p.score + addPts,
              stats: {
                bluffsWon: p.stats.bluffsWon + (wonBluff ? 1 : 0),
                correctVotes: p.stats.correctVotes + (votedCorrectly ? 1 : 0),
                timesFooled: p.stats.timesFooled + (fooled ? 1 : 0),
              },
            };
          });

          gs.roundScores = roundScores;
          room.gameState = gs;
        } else if (activeGame === 'WAVELENGTH') {
          const gs = gameState as WavelengthGameState;
          const target = gs.targetValue;
          let totalDiff = 0;
          let guessCount = 0;

          // Score each guesser
          room.players.forEach((p) => {
            if (p.id !== gs.psychicId && room.roundPlayerIds?.includes(p.id) && gs.lockedGuesses[p.id]) {
              const guess = gs.guesses[p.id];
              const diff = Math.abs(guess - target);
              totalDiff += diff;
              guessCount++;

              let pts = 0;
              if (diff <= 4) pts = 400; // BULLSEYE!
              else if (diff <= 10) pts = 300;
              else if (diff <= 18) pts = 150;

              roundScores[p.id] = pts;
            }
          });

          // Operator bonus if room average within ±12
          const avgDiff = guessCount > 0 ? totalDiff / guessCount : 999;
          if (guessCount === (room.roundPlayerIds?.length || 0) - 1 && avgDiff <= 12) {
            roundScores[gs.psychicId] = 200;
          }

          room.players = room.players.map((p) => {
            if (!room.roundPlayerIds?.includes(p.id)) return p;
            const addPts = roundScores[p.id] || 0;
            return {
              ...p,
              score: p.score + addPts,
              stats: {
                ...p.stats,
                correctVotes: p.stats.correctVotes + (addPts >= 300 ? 1 : 0),
              },
            };
          });

          gs.roundScores = roundScores;
          room.gameState = gs;
        } else if (activeGame === 'FAKIN_IT') {
          const gs = gameState as FakinItGameState;
          const fakerCaught = gs.fakerCaught;

          if (fakerCaught) {
            room.players.forEach((p) => {
              if (p.id !== gs.fakerId && room.roundPlayerIds?.includes(p.id)) {
                roundScores[p.id] = 100;
              }
            });
          } else {
            roundScores[gs.fakerId] = 250;
          }

          room.players = room.players.map((p) => {
            if (!room.roundPlayerIds?.includes(p.id)) return p;
            const addPts = roundScores[p.id] || 0;
            const isFaker = p.id === gs.fakerId;
            const wonBluff = isFaker && !fakerCaught;
            const votedCorrectly = gs.votes[p.id] === gs.fakerId;
            const fooled = !isFaker && !votedCorrectly;

            return {
              ...p,
              score: p.score + addPts,
              stats: {
                bluffsWon: p.stats.bluffsWon + (wonBluff ? 1 : 0),
                correctVotes: p.stats.correctVotes + (votedCorrectly ? 1 : 0),
                timesFooled: p.stats.timesFooled + (fooled ? 1 : 0),
              },
            };
          });

          gs.roundScores = roundScores;
          room.gameState = gs;
        } else if (activeGame === 'HOT_TAKES') {
          const gs = gameState as HotTakesGameState;
          const trueDirective = gs.directive; // 'TRUTH' or 'DEVIL'
          const correctDirectiveGuess = trueDirective === 'TRUTH' ? 'TRUTH' : 'BLUFF';

          let fooledCount = 0;
          room.players.forEach((p) => {
            if (p.id !== gs.speakerId && room.roundPlayerIds?.includes(p.id)) {
              const vote = gs.votes[p.id];
              if (vote === correctDirectiveGuess) {
                roundScores[p.id] = 100;
              } else {
                fooledCount++;
              }
            }
          });

          // Speaker earns 100 per fooled player
          const speakerPts = fooledCount * 100;
          roundScores[gs.speakerId] = speakerPts;
          gs.speakerPoints = speakerPts;

          room.players = room.players.map((p) => {
            if (!room.roundPlayerIds?.includes(p.id)) return p;
            const addPts = roundScores[p.id] || 0;
            const isSpeaker = p.id === gs.speakerId;
            const wonBluff = isSpeaker && fooledCount > 0;
            const votedCorrectly = gs.votes[p.id] === correctDirectiveGuess;
            const fooled = !isSpeaker && !votedCorrectly;

            return {
              ...p,
              score: p.score + addPts,
              stats: {
                bluffsWon: p.stats.bluffsWon + (wonBluff ? 1 : 0),
                correctVotes: p.stats.correctVotes + (votedCorrectly ? 1 : 0),
                timesFooled: p.stats.timesFooled + (fooled ? 1 : 0),
              },
            };
          });

          gs.roundScores = roundScores;
          room.gameState = gs;
        }

        soundFX.victoryFanfare();
        room.phase = 'REVEAL';
        set({ room, localPlayer: room.players.find((p) => p.id === state.localPlayer.id) || state.localPlayer });
        networkManager.broadcastState(room);
      },
    }),
    {
      name: 'houseparty-arcade-store',
      storage: createJSONStorage(() => sessionStorage),
      merge: (persisted, current) => {
        const saved = persisted as Partial<GameStore> | undefined;
        if (!saved) return current;
        if (saved.localPlayer?.id !== tabPlayerId) {
          return { ...current, soundEnabled: saved.soundEnabled ?? true, hapticsEnabled: saved.hapticsEnabled ?? true };
        }
        return { ...current, ...saved };
      },
      partialize: (state) => ({
        localPlayer: state.localPlayer,
        room: state.room,
        soundEnabled: state.soundEnabled,
        hapticsEnabled: state.hapticsEnabled,
        selectedGameType: state.selectedGameType,
        // Restore appScreen based on room existence
        appScreen: state.room
          ? (state.room.activeGame !== 'LOBBY' ? 'PLAYING' : 'LOBBY')
          : 'HOME',
      }),
    }
  )
);

function attachSecureRoom(snapshot: Snapshot) {
  const apply = ({ room, playerId }: Snapshot) => {
    const localPlayer = room.players.find(player => player.id === playerId);
    if (!localPlayer) return;
    try { sessionStorage.setItem('houseparty-player-id', playerId); } catch { /* Storage may be unavailable. */ }
    useGameStore.setState({ room, localPlayer, selectedGameType: room.plannedGame || null,
      appScreen: room.activeGame === 'LOBBY' ? 'LOBBY' : 'PLAYING', joinError: null,
      hostDisconnected: !localPlayer.isHost && !room.players.some(p => p.isHost && p.isConnected) });
  };
  secureRooms.attach(snapshot, apply, networkError => useGameStore.setState({ networkError }));
}
